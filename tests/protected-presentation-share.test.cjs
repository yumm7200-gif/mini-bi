const assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module');
const {setupShares,DURATIONS,validPassword,hashPassword,passwordMatches,validSnapshot,metadata,active,failedAttempt}=require('../api/shares.js');
const src=fs.readFileSync('api/shares.js','utf8'),server=fs.readFileSync('api/server.js','utf8');
const snapshot={version:1,size:[1280,720],bg:'#fff',pages:[{items:[{t:'text',id:'hello',text:'Private presentation'}]}]};
const owner='owner1',records=new Map(),projects=new Map(),calls=[],routes=new Map();
let now=Date.now();
const safeMeta=r=>({live:r.snapshot?.livePresentation===true,mode:r.snapshot?.kind==="mini-bi-collab-v1"?"edit":"view",id:r.id,title:r.title,created_at:r.created_at,requires_password:r.requires_password,expires_at:r.expires_at,revoked_at:r.revoked_at});
function applySqlMutation(doc,q,args,start){
  const next=structuredClone(doc);
  for(let i=start;i<args.length;){
    const path=args[i],param=i+1;i++;
    const parent=path.slice(0,-1).reduce((v,k)=>v[k],next),key=path.at(-1);
    if(q.includes(" #- $"+param+"::text[]"))delete parent[key];
    else parent[key]=JSON.parse(args[i++]);
  }
  return next;
}
const db={query:async(q,args=[])=>{
  calls.push({q,args});const row=records.get(args[0]);
  if(q.startsWith('SELECT 1 FROM app.presentation_shares')||/^(BEGIN|COMMIT|ROLLBACK|SELECT pg_advisory)/.test(q))return {rows:[]};
  if(q.startsWith('SELECT count'))return {rows:[{n:0}]};
  const projectId=args[0]+":"+args[1],project=projects.get(projectId);
  if(q.startsWith("INSERT INTO app.projects")){projects.set(projectId,{data:JSON.parse(args[2]),version:1,updated_at:new Date(now)});return {rows:[]}}
  if(q.startsWith("SELECT name,data->>"))return {rows:[...projects].filter(([k])=>k.startsWith(args[0]+":"+args[1])).map(([k,v])=>({name:k.slice(String(args[0]).length+1),title:v.data.title,updated_at:v.updated_at,pages:v.data.doc.pages.length,pinned:!!v.pinned,files:v.data.files.map(f=>f.name)}))};
  if(q.startsWith("SELECT data->>'title'"))return {rows:project?[{title:project.data.title,files:project.data.files,revision:project.data.fileRevision||0,pinned:!!project.pinned}]:[]};
  if(q.startsWith("UPDATE app.projects SET data=CASE WHEN $3::text")){if(!project)return {rows:[]};if(args[2]!==null)project.data.title=args[2];if(args[3]!==null)project.pinned=args[3];return {rows:[{title:project.data.title,pinned:!!project.pinned}]}};
  if(q.startsWith("SELECT data->>'kind'"))return {rows:project?[{kind:project.data.kind}]:[]};
  if(q.startsWith("SELECT (data - 'doc' - 'files')")){if(!project)return {rows:[]};const data=structuredClone(project.data);if(data.revision===args[2]&&!args[4])delete data.doc;if((data.fileRevision||0)===args[3])delete data.files;return {rows:[{data,db_now:new Date(now)}]}}
  if(q.startsWith("SELECT octet_length((CASE WHEN")){const data={...project.data};delete data.presence;if(args[2])delete data.doc;return {rows:[{bytes:Buffer.byteLength(JSON.stringify(data))}]}}
  if(q.startsWith("SELECT data FROM app.projects")||q.startsWith("SELECT data,clock_timestamp() AS db_now FROM app.projects"))return {rows:project?[{data:structuredClone(project.data),db_now:new Date(now)}]:[]};
  if(q.startsWith("UPDATE app.projects SET data=")){if(!project)return {rows:[]};if(q.startsWith("UPDATE app.projects SET data=$3")){project.data=JSON.parse(args[2]);if(args[3]!==false)project.version++}else{project.data=applySqlMutation(project.data,q,args,3);if(args[2])project.version++}return {rows:[{name:args[1]}]}}
  if(q.startsWith("SELECT id FROM app.presentation_shares"))return {rows:row&&active(row,now)?[{id:row.id}]:[]};
  if(q.startsWith('INSERT INTO')){const [id,owner_id,title,serialized,requires_password,password_salt,password_hash,secs]=args,r={id,owner_id,title,snapshot:JSON.parse(serialized),requires_password,password_salt,password_hash,created_at:new Date(now),expires_at:secs===null?null:new Date(now+secs*1000),revoked_at:null,failed_attempts:0,attempt_started_at:null,locked_until:null};records.set(id,r);return {rows:[safeMeta(r)]}}
  if(q.includes('WHERE owner_id=$1 ORDER BY'))return {rows:[...records.values()].filter(r=>r.owner_id===args[0]).map(safeMeta)};
  if(q.startsWith('UPDATE')&&q.includes('revoked_at=COALESCE')){const r=records.get(args[1]);if(!r||r.owner_id!==args[0])return {rows:[]};r.revoked_at=new Date(now);if(r.snapshot?.kind!=="mini-bi-collab-v1")r.snapshot=null;r.password_salt=r.password_hash=null;return {rows:[safeMeta(r)]}}
  if(q.startsWith("UPDATE app.presentation_shares SET snapshot=")){if(!row||!active(row,now))return {rows:[]};row.snapshot=q.startsWith("UPDATE app.presentation_shares SET snapshot=$2")?JSON.parse(args[1]):applySqlMutation(row.snapshot,q,args,1);return {rows:[{id:row.id}]}}
  if(q.startsWith("SELECT title,snapshot"))return {rows:row?.owner_id===args[1]?[{title:row.title,snapshot:row.snapshot}]:[]};
  if(q.includes("AND owner_id=$2 AND snapshot->>'livePresentation'='true'"))return {rows:row&&active(row,now)&&row.owner_id===args[1]&&row.snapshot?.livePresentation===true?[{...safeMeta(row),snapshot:row.snapshot}]:[]};
  if(q.startsWith('SELECT snapshot'))return {rows:row&&active(row,now)?[{snapshot:row.snapshot}]:[]};
  if(q.includes('FOR UPDATE'))return {rows:row?[{...safeMeta(row),owner_id:row.owner_id,snapshot:structuredClone(row.snapshot),password_hash:row.password_hash,password_salt:row.password_salt,failed_attempts:row.failed_attempts,attempt_started_at:row.attempt_started_at,locked_until:row.locked_until,db_now:new Date(now)}]:[]};
  if(q.includes('clock_timestamp() AS db_now'))return {rows:row?[{...safeMeta(row),...(q.includes("AS project_id")?{owner_id:row.owner_id,project_id:row.snapshot?.projectId}:{}),db_now:new Date(now)}]:[]};
  if(q.includes('failed_attempts=$2')){Object.assign(row,{failed_attempts:args[1],attempt_started_at:args[2],locked_until:args[3]});return {rows:[]}}
  if(q.includes('failed_attempts=0')){Object.assign(row,{failed_attempts:0,attempt_started_at:null,locked_until:null});return {rows:[]}}
  throw Error(q)
},connect:async()=>({query:db.query,release(){}})};
const app={use(p,f){routes.set('guard '+p,f)},get(p,...f){routes.set('GET '+p,f.at(-1))},post(p,...f){routes.set('POST '+p,f.at(-1))},delete(p,...f){routes.set('DELETE '+p,f.at(-1))}};
const guard=()=>{};
const original=Module._load;Module._load=function(name,...args){if(name==='express')return {json:()=>()=>{}};return original.call(this,name,...args)};try{setupShares(app,db,guard,{presentation:{},has:()=>false,pause:async()=>()=>{},revoke(){}})}finally{Module._load=original}
async function invoke(method,route,{id,body,userId=owner}={}){const out={code:200,headers:{},body:null},res={set(k,v){out.headers[k]=v;return this},status(c){out.code=c;return this},json(b){out.body=b;return this}};await routes.get(method+' '+route)({params:{id},body,userId,tokenHash:"session-"+userId},res,e=>{throw e});return out}
(async()=>{
  assert.deepEqual(Object.keys(DURATIONS),['5m','10m','15m','30m','1h','5h','1d','3d','7d','15d','never']);assert.equal(DURATIONS['15d'],1296000);assert.equal(DURATIONS.never,null);
  assert(validSnapshot(snapshot));assert(!validSnapshot({version:1,pages:[],size:[1280,720]}));assert(!validPassword('short'));
  assert.equal(routes.get('guard /api/shares'),guard);assert(server.includes('projects|auth|shares?'));
  const secret='Shared-secret-123',create=await invoke('POST','/api/shares',{body:{title:'Confidential slide title',duration:'5m',requiresPassword:true,password:secret,snapshot}});
  assert.equal(create.code,201);const id=create.body.id,r=records.get(id);assert.equal(id.length,48);assert.equal(r.password_salt.length,32);assert.equal(r.password_hash.length,128);assert(!JSON.stringify(r).includes(secret));assert.equal(new Date(create.body.expiresAt).getTime()-now,300000);
  const meta=await invoke('GET','/api/share/:id',{id});assert.equal(meta.code,200);assert.equal(meta.body.requiresPassword,true);assert.equal(meta.body.title,undefined);assert(!('snapshot' in meta.body));assert(!('password_hash' in meta.body));assert.equal(meta.headers['Cache-Control'],'no-store, private');
  const ownerList=await invoke('GET','/api/shares',{userId:'someone_else'});assert.equal(ownerList.body.shares.length,0);
  const forbidden=await invoke('DELETE','/api/shares/:id',{id,userId:'someone_else'});assert.equal(forbidden.code,410);assert(!r.revoked_at);
  for(let i=0;i<5;i++){const n=calls.length,fail=await invoke('POST','/api/share/:id/open',{id,body:{password:'Wrong-password'}});assert.equal(fail.code,i<4?401:429);assert(!calls.slice(n).some(c=>c.q.startsWith('SELECT snapshot')));assert(!('snapshot' in fail.body))}
  const locked=await invoke('POST','/api/share/:id/open',{id,body:{password:secret}});assert.equal(locked.code,429);
  now+=600001; // The original 5-minute link must still expire during the lock.
  const expired=await invoke('POST','/api/share/:id/open',{id,body:{password:secret}});assert.equal(expired.code,410);assert(!('snapshot' in expired.body));
  const infinite=await invoke('POST','/api/shares',{body:{title:'Open until revoked',duration:'never',requiresPassword:true,password:secret,snapshot}});const id2=infinite.body.id;assert.equal(infinite.body.expiresAt,null);assert.notEqual(records.get(id2).password_salt,r.password_salt);
  const missing=await invoke('POST','/api/share/:id/open',{id:id2,body:{}});assert.equal(missing.code,401);
  const success=await invoke('POST','/api/share/:id/open',{id:id2,body:{password:secret}});assert.equal(success.code,200);assert.deepEqual(success.body.snapshot,snapshot);assert(!('password_hash' in success.body));assert.equal(records.get(id2).failed_attempts,0);
  const revoke=await invoke('DELETE','/api/shares/:id',{id:id2});assert.equal(revoke.code,200);assert.equal(records.get(id2).snapshot,null);assert.equal((await invoke('POST','/api/share/:id/open',{id:id2,body:{password:secret}})).code,410);
  const rejected=await invoke("POST","/api/shares",{body:{mode:"view",title:"Public",duration:"15d",requiresPassword:false,snapshot}});assert.equal(rejected.code,400);
  // Existing pre-change public links remain usable; seed a legacy row.
  const legacyId="a".repeat(48);records.set(legacyId,{...r,id:legacyId,snapshot,requires_password:false,password_salt:null,password_hash:null,expires_at:null,revoked_at:null});assert.equal((await invoke("POST","/api/share/:id/open",{id:legacyId,body:{}})).code,200);
  // Live is a password-protected read-only share with a separately authorized owner host.
  const live=await invoke("POST","/api/shares",{body:{title:"Live private",duration:"never",mode:"view",livePresentation:true,requiresPassword:true,password:secret,snapshot}}),lid=live.body.id;
  assert.equal(live.code,201);assert.equal(live.body.live,true);
  const liveMeta=await invoke("GET","/api/share/:id",{id:lid});assert.equal(liveMeta.body.title,undefined);assert(!liveMeta.body.liveToken);assert(!liveMeta.body.snapshot);
  const badLive=await invoke("POST","/api/share/:id/open",{id:lid,body:{password:"incorrect"}});assert.equal(badLive.code,401);assert(!badLive.body.liveToken);
  const liveView=await invoke("POST","/api/share/:id/open",{id:lid,body:{password:secret}});assert.equal(liveView.body.live,true);assert(liveView.body.liveToken);assert.deepEqual(liveView.body.snapshot,snapshot);
  const forbiddenHost=await invoke("GET","/api/shares/:id/live-host",{id:lid,userId:"not-owner"});assert.equal(forbiddenHost.code,410);
  const host=await invoke("GET","/api/shares/:id/live-host",{id:lid});assert.equal(host.code,200);assert(host.body.liveToken);assert.notEqual(host.body.liveToken,liveView.body.liveToken);assert.deepEqual(host.body.snapshot,snapshot);
  await invoke("DELETE","/api/shares/:id",{id:lid});assert.equal((await invoke("GET","/api/shares/:id/live-host",{id:lid})).code,410);
  const collab={doc:{size:[1280,720],cur:0,pages:[{items:[{t:"text",id:"x",text:"one"},{t:"rect",id:"y",x:20}]}]},files:[{name:"used.csv",rows:[{value:1}]}]};
  const edit=await invoke("POST","/api/shares",{body:{mode:"edit",title:"Team",duration:"never",requiresPassword:false,collab}});
  assert.equal(edit.code,201);const eid=edit.body.id;assert.equal(edit.body.mode,"edit");
  assert.equal((await invoke("POST","/api/share/:id/open",{id:eid,body:{}})).code,410);
  assert.equal(routes.get("guard /api/collab"),guard);
  const ca="a".repeat(32),cb="b".repeat(32);
  const a=await invoke("POST","/api/collab/:id/open",{id:eid,body:{clientId:ca},userId:"alice"}),b=await invoke("POST","/api/collab/:id/open",{id:eid,body:{clientId:cb},userId:"bob"});
  assert.equal(a.code,200);assert.equal(b.code,200);assert.equal(a.body.files[0].name,"used.csv");assert.equal(b.body.online,2);
  assert.equal((await invoke("POST","/api/collab/:id/sync",{id:eid,userId:"bob",body:{clientId:cb,token:a.body.token,revision:1}})).code,401);
  const bodyA={clientId:ca,token:a.body.token,revision:1,selected:["x"]},bodyB={clientId:cb,token:b.body.token,revision:1,selected:[]};
  assert.equal((await invoke("POST","/api/collab/:id/sync",{id:eid,body:bodyA,userId:"alice"})).code,200);
  const editDoc=structuredClone(collab.doc);editDoc.pages[0].items[0].text="two";
  const lockResult=await invoke("POST","/api/collab/:id/sync",{id:eid,body:{...bodyB,doc:editDoc},userId:"bob"});assert.equal(lockResult.code,409);assert.equal(lockResult.body.reason,"locked");
  const saved=await invoke("POST","/api/collab/:id/sync",{id:eid,body:{...bodyA,doc:editDoc},userId:"alice"});assert.equal(saved.code,200);assert.equal(saved.body.revision,2);
  const stale=await invoke("POST","/api/collab/:id/sync",{id:eid,body:{...bodyB,doc:editDoc},userId:"bob"});assert.equal(stale.code,409);assert.equal(stale.body.reason,"version");
  assert.equal((await invoke("GET","/api/shares/:id/archive",{id:eid,userId:"bob"})).code,410);
  await invoke("DELETE","/api/shares/:id",{id:eid});
  assert.equal((await invoke("POST","/api/collab/:id/sync",{id:eid,body:{...bodyA,revision:2},userId:"alice"})).code,410);
  const archive=await invoke("GET","/api/shares/:id/archive",{id:eid});assert.equal(archive.code,200);assert.equal(archive.body.doc.pages[0].items[0].text,"two");
  // Workspace siblings retain the same project and only the owner may manage them.
  const workspaceProject=await invoke("POST","/api/canvas-projects",{body:{title:"Workspace",...collab}});
  const wid=workspaceProject.body.id,wsroute="/api/canvas-projects/:id/workspace",mdroute="/api/canvas-projects/:id/metadata";
  const rename=await invoke("POST",mdroute,{id:wid,body:{title:"Renamed",pinned:true}});
  assert.equal(rename.body.title,"Renamed");assert.equal(rename.body.pinned,true);
  assert.equal((await invoke("POST",mdroute,{id:wid,userId:"bob",body:{title:"Not allowed"}})).code,410);
  const workspaceOpened=await invoke("GET",wsroute,{id:wid});assert.equal(workspaceOpened.body.title,"Renamed");assert.equal(workspaceOpened.body.revision,0);assert.equal(workspaceOpened.body.files[0].name,"used.csv");
  assert.equal((await invoke("GET",wsroute,{id:wid,userId:"bob"})).code,410);
  const put={action:"put",revision:0,files:[{name:"new.csv",rows:[{value:2}]}]};
  assert.equal((await invoke("POST",wsroute,{id:wid,userId:"bob",body:put})).code,410);
  assert.equal((await invoke("POST",wsroute,{id:wid,body:put})).body.revision,1);
  assert.equal((await invoke("POST",wsroute,{id:wid,body:put})).code,409);
  assert.equal((await invoke("POST",wsroute,{id:wid,body:{action:"remove",revision:1,name:"used.csv"}})).body.revision,2);
  const afterWorkspace=await invoke("GET",wsroute,{id:wid});assert.deepEqual(afterWorkspace.body.files.map(f=>f.name),["new.csv"]);
  assert.deepEqual(projects.get(owner+":"+require("../api/shares").PROJECT_PREFIX+wid).data.doc,collab.doc);
  projects.delete(owner+":"+require("../api/shares").PROJECT_PREFIX+wid);
  // Owner and every separately-issued edit link reference ONE project; no copies.
  const createdProject=await invoke("POST","/api/canvas-projects",{body:{title:"Quarterly deck",...collab}});
  assert.equal(createdProject.code,201);const pid=createdProject.body.id;
  assert.equal((await invoke("GET","/api/canvas-projects")).body.projects[0].id,pid);
  assert.equal((await invoke("GET","/api/canvas-projects",{userId:"bob"})).body.projects.length,0);
  assert.equal((await invoke("GET","/api/canvas-projects/:id",{id:pid,userId:"bob"})).code,410);
  const makeLink=userId=>invoke("POST","/api/shares",{userId,body:{mode:"edit",title:"Team live",duration:"never",requiresPassword:false,projectId:pid}});
  assert.equal((await makeLink("bob")).code,410);
  const link1=await makeLink(owner),link2=await makeLink(owner);
  assert.equal(link1.code,201);assert.equal(link2.code,201);
  assert.equal(records.get(link1.body.id).snapshot.doc,undefined);assert.equal(records.get(link1.body.id).snapshot.projectId,pid);
  const ownerMeta=await invoke("GET","/api/collab/:id",{id:link1.body.id}),guestMeta=await invoke("GET","/api/collab/:id",{id:link1.body.id,userId:"bob"});
  assert.equal(ownerMeta.body.ownerProjectId,pid);assert.equal(guestMeta.body.ownerProjectId,undefined);
  for(const meta of [ownerMeta,guestMeta]){assert.equal(meta.body.owner_id,undefined);assert.equal(meta.body.snapshot,undefined);assert.equal(meta.body.project_id,undefined)}
  assert.equal((await invoke("GET","/api/collab/:id",{id:eid})).code,410);
  const ownerOpen=await invoke("POST","/api/canvas-projects/:id/open",{id:pid,body:{clientId:ca}}),
    guestOpen=await invoke("POST","/api/collab/:id/open",{id:link1.body.id,userId:"bob",body:{clientId:cb}});
  assert.equal(ownerOpen.code,200);assert.equal(guestOpen.code,200);assert.equal(guestOpen.body.online,2);
  assert.equal((await invoke("POST","/api/canvas-projects/:id/open",{id:pid,userId:"bob",body:{clientId:cb}})).code,410);
  const guestBody={clientId:cb,token:guestOpen.body.token,revision:1,selected:[]};
  const ownerBody={clientId:ca,token:ownerOpen.body.token,revision:1,selected:[]};
  const guestDoc=structuredClone(collab.doc);guestDoc.pages[0].items[0].text="edited by guest";
  assert.equal((await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...guestBody,doc:guestDoc}})).body.revision,2);
  const ownerRead=await invoke("POST","/api/canvas-projects/:id/sync",{id:pid,body:ownerBody});
  assert.equal(ownerRead.body.doc.pages[0].items[0].text,"edited by guest");
  // Negotiated Delta Sync sends only changed fields to Neon and other clients.
  const delta=require("../api/collab-delta"),nextDoc=structuredClone(guestDoc);nextDoc.pages[0].items[1].x=99;
  assert.equal(ownerOpen.body.deltaVersion,1);
  const deltaOwner={...ownerBody,revision:2,deltaVersion:1},deltaGuest={...guestBody,revision:2,deltaVersion:1};
  const nCalls=calls.length,patch=delta.diff(guestDoc,nextDoc);
  const deltaSaved=await invoke("POST","/api/canvas-projects/:id/sync",{id:pid,body:{...deltaOwner,delta:patch}});
  assert.equal(deltaSaved.code,200);assert.equal(deltaSaved.body.acceptedDelta,true);assert.equal(deltaSaved.body.revision,3);
  const write=calls.slice(nCalls).find(c=>c.q.startsWith("UPDATE app.projects SET data="));
  assert(write.q.includes("jsonb_set"));assert(write.args.some(a=>Array.isArray(a)&&a.join(".")==="doc.pages.0.items.1.x"));
  assert(!JSON.stringify(write.args).includes("used.csv"));assert(!JSON.stringify(write.args).includes("edited by guest"));
  const remoteDelta=await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:deltaGuest});
  assert.equal(remoteDelta.body.doc,undefined);assert.equal(remoteDelta.body.files,undefined);assert.equal(remoteDelta.body.deltas.length,1);
  assert.deepEqual(delta.apply(guestDoc,remoteDelta.body.deltas[0].delta),nextDoc);
  const nIdle=calls.length;
  const idle=await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...deltaGuest,revision:3}});
  assert.equal(idle.body.revision,3);assert(!calls.slice(nIdle).some(c=>c.q.startsWith("UPDATE app.projects")));assert(calls.slice(nIdle).some(c=>c.q.startsWith("SELECT (data - 'doc' - 'files')")));
  const staleDelta=await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...deltaGuest,delta:patch}});
  assert.equal(staleDelta.code,409);assert.equal(staleDelta.body.reason,"version");assert.equal(staleDelta.body.deltas.length,1);
  const invalidDelta=await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...deltaGuest,revision:3,delta:{v:1,pages:[{index:0,items:[{id:"missing",remove:true}]}]}}});
  assert.equal(invalidDelta.code,400);
  const lockOwner=await invoke("POST","/api/canvas-projects/:id/sync",{id:pid,body:{...deltaOwner,revision:3,selected:["y"]}});assert.equal(lockOwner.code,200);
  const blocked=structuredClone(nextDoc);blocked.pages[0].items[1].x=101;
  const lockedDelta=await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...deltaGuest,revision:3,delta:delta.diff(nextDoc,blocked)}});
  assert.equal(lockedDelta.code,409);assert.equal(lockedDelta.body.reason,"locked");
  await invoke("POST","/api/canvas-projects/:id/sync",{id:pid,body:{...deltaOwner,revision:3,selected:[]}});
  const fallback=await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...deltaGuest,forceFull:true}});
  assert.equal(fallback.body.deltas,undefined);assert.deepEqual(fallback.body.doc,nextDoc);
  const secondGuest=await invoke("POST","/api/collab/:id/open",{id:link2.body.id,userId:"alice",body:{clientId:ca}});
  assert.equal(secondGuest.body.doc.pages[0].items[0].text,"edited by guest");
  const download=await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...guestBody,revision:3,download:true}});
  assert.equal(download.body.download.kind,"mini-bi-canvas-project-v1");assert.equal(download.body.download.doc.pages[0].items[0].text,"edited by guest");assert.equal(download.body.download.files[0].name,"used.csv");
  assert.equal((await invoke("POST","/api/canvas-projects/:id/files",{id:pid,userId:"bob",body:{files:[{name:"new.csv",rows:[{x:1}]}]}})).code,410);
  assert.equal((await invoke("POST","/api/canvas-projects/:id/files",{id:pid,body:{files:[{name:"new.csv",rows:[{x:1}]}]}})).code,200);
  const afterData=await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...guestBody,revision:3,fileRevision:0,deltaVersion:1}});
  assert.equal(afterData.body.files.length,2);assert.equal(afterData.body.revision,4);assert(afterData.body.doc);assert.equal(afterData.body.deltas,undefined);
  await invoke("DELETE","/api/shares/:id",{id:link1.body.id});
  assert.equal((await invoke("POST","/api/collab/:id/sync",{id:link1.body.id,userId:"bob",body:{...guestBody,revision:4,download:true}})).code,410);
  const ownerReopen=await invoke("POST","/api/canvas-projects/:id/open",{id:pid,body:{clientId:ca}});
  assert.equal(ownerReopen.body.doc.pages[0].items[0].text,"edited by guest");assert.equal(ownerReopen.body.files.length,2);
  assert.equal((await invoke("POST","/api/collab/:id/open",{id:link2.body.id,userId:"alice",body:{clientId:ca}})).code,200);
  const restored=await invoke("POST","/api/canvas-projects",{userId:"bob",body:download.body.download});assert.equal(restored.code,201);assert.notEqual(restored.body.id,pid);
  assert.equal((await invoke("GET","/api/canvas-projects",{userId:"bob"})).body.projects.length,1);
  console.log("PASS: owner and two links share durable project, owner isolation, download/import, attached data and revocation");
  const interactive={...snapshot,pages:[{items:[{id:"s",t:"slicer",slicer:{kind:"text",mode:"list",values:null},options:{values:["A","B"]}},{id:"c",t:"chart",chart:{type:"bar",metric:"ยอดขาย"}}]}],slicerPrivate:[[{id:"c",kind:"chart",slicerIds:["s"],spec:{type:"bar",agg:"sum",metric:"ยอดขาย"},rows:[[["A"],"A",null,10,null,null],[["B"],"B",null,20,null,null]]}]]};
  assert(validSnapshot(interactive));
  const protectedSlicer=await invoke("POST","/api/shares",{body:{title:"Slicer",duration:"never",requiresPassword:true,password:secret,snapshot:interactive}}),sid=protectedSlicer.body.id;
  assert.equal(protectedSlicer.code,201);
  const filter={page:0,selections:{s:{values:["A"]}}};
  assert.equal((await invoke("POST","/api/share/:id/filter",{id:sid,body:filter})).code,401);
  const opened=await invoke("POST","/api/share/:id/open",{id:sid,body:{password:secret}});
  assert.equal(opened.code,200);assert(opened.body.filterToken);assert(!("slicerPrivate" in opened.body.snapshot));
  const token=opened.body.filterToken;
  assert.equal((await invoke("POST","/api/share/:id/filter",{id:id2,body:{...filter,token}})).code,401);
  const filtered=await invoke("POST","/api/share/:id/filter",{id:sid,body:{...filter,token}});
  assert.equal(filtered.code,200);assert.deepEqual(filtered.body.updates[0].chart.plot.sets[0].data,[10]);assert(!JSON.stringify(filtered.body).includes("slicerPrivate"));
  assert.equal((await invoke("POST","/api/share/:id/filter",{id:sid,body:{...filter,token:token+"x"}})).code,401);
  await invoke("DELETE","/api/shares/:id",{id:sid});assert.equal((await invoke("POST","/api/share/:id/filter",{id:sid,body:{...filter,token}})).code,410);
  console.log('PASS: exact expiry choices, salted scrypt, metadata without protected title/snapshot, five-attempt lock, expiry during lock, owner-only revoke, public viewer');
})().catch(e=>{console.error(e);process.exitCode=1});
