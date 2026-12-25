// A single Render process owns each live room. Revisions are server-assigned;
// Neon is the durable authority, and a revision CAS prevents stale overwrites.
const crypto=require("node:crypto");
const delta=require("./collab-delta");
const SAVE_MS=10000,MAX_BYTES=8*1024*1024,MAX_MEMBERS=100;
const COLORS=["#2563eb","#a21caf","#087e6b","#b45309","#c24156","#6046c8","#0077a8","#536b24"];
const hash=s=>crypto.createHash("sha256").update(s).digest("hex");
const validId=s=>typeof s==="string"&&/^[a-f0-9]{48}$/.test(s);
const memberScope=(owner,id,tokenHash,clientId)=>hash((owner?"owner:":"edit:")+id+":"+tokenHash+":"+clientId);
const keyOf=(owner,project)=>String(owner)+":"+project;
function makeRoom(work,key){
  return {key,doc:work.doc,savedDoc:work.doc,revision:work.revision,savedRevision:work.revision,fileRevision:work.fileRevision||0,files:work.files||[],members:new Set(),journal:[],queue:Promise.resolve(),epoch:crypto.randomBytes(12).toString("hex"),pending:false,closed:false};
}
function chain(room,from){
  if(from===room.revision)return [];
  const out=[];let rev=from;
  for(const x of room.journal){if(x.from===rev){out.push(x);rev=x.to}}
  return rev===room.revision?out:null;
}
function roomUpdate(room,member,b,validate,changedObjects){
  const locked=new Set([...room.members].filter(m=>m!==member&&m.allowed!==false).flatMap(m=>m.selected));
  const ids=new Set(room.doc.pages.flatMap(p=>p.items.map(i=>i.id)));
  if(["canvas","report","table","model","dax","tmdl"].includes(b.view))member.view=b.view;
  if(Number.isSafeInteger(b.page)&&b.page>=0&&b.page<room.doc.pages.length)member.page=b.page;
  member.focus=[...new Set(Array.isArray(b.focus)?b.focus.filter(x=>ids.has(x)).slice(0,100):[])];
  member.selected=[...new Set(Array.isArray(b.selected)?b.selected.filter(x=>ids.has(x)&&!locked.has(x)).slice(0,100):[])];
  if(b.delta===undefined)return {};
  if(b.revision!==room.revision)return {reason:"version"};
  let next;try{next=delta.apply(room.doc,b.delta)}catch{return {reason:"invalid"}}
  if(!validate(next)||Buffer.byteLength(JSON.stringify(next))+Buffer.byteLength(JSON.stringify(room.files))+4096>MAX_BYTES)return {reason:"invalid"};
  if(changedObjects(room.doc,next).some(id=>locked.has(id)))return {reason:"locked"};
  if(!delta.same(room.doc,next)){
    const patch=delta.diff(room.doc,next);room.journal.push({from:room.revision,to:++room.revision,delta:patch});
    if(room.journal.length>64||room.journal.reduce((n,x)=>n+JSON.stringify(x).length,0)>MAX_BYTES)room.journal.splice(0,room.journal.length-1);
    room.doc=next;room.pending=true;
    return {acceptedDelta:true,changed:true};
  }
  return {acceptedDelta:true};
}
function createLiveCollab(db,{checkToken,validCollabDoc,changedObjects,jsonbMutation,projectPrefix,projectKind}){
  const rooms=new Map(),loading=new Map(),blocked=new Set(),sockets=new Set();
  const send=(m,p)=>{if(m.ws.readyState===1&&m.allowed){if(m.expiresAt&&new Date(m.expiresAt).getTime()<=Date.now()){closeMember(m);return}if(m.ws.bufferedAmount>MAX_BYTES){m.ws.close(1013,"slow");return}m.ws.send(JSON.stringify(p))}};
  const serial=(room,fn)=>{const run=room.queue.then(fn);room.queue=run.catch(()=>{});return run};
  function presence(room,receiver){
    // Only display metadata; never return account IDs, sessions or member scopes.
    const profile=m=>({name:m.name,color:m.color,owner:m.owner,view:m.view||"canvas",page:Math.min(m.page||0,room.doc.pages.length-1)});
    const peers=[...room.members].filter(m=>m!==receiver&&m.allowed).map(m=>({...profile(m),selected:m.focus,active:m.selected,preview:m.preview||[]}));
    return {online:peers.length+1,self:profile(receiver),locked:peers.flatMap(p=>p.active),peers,expiresAt:receiver.expiresAt};
  }
  function broadcastPresence(room){for(const m of room.members)send(m,{type:"presence",...presence(room,m)})}
  function closeMember(m,code=4410,message="access ended"){m.allowed=false;m.ws.close(code,message)}
  async function authorize(m){
    const {rows:[u]}=await db.query("SELECT s.user_id,u.username FROM app.sessions s JOIN app.users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()",[m.tokenHash]);
    if(!u||!checkToken(m.scope,m.token))return null;
    if(m.owner)return {user:u,project:m.id,owner:u.user_id,expiresAt:null};
    const {rows:[row]}=await db.query("SELECT owner_id,snapshot->>'projectId' AS project_id,expires_at FROM app.presentation_shares WHERE id=$1 AND snapshot->>'kind'='mini-bi-collab-v1' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())",[m.id]);
    if(!row||!validId(row.project_id))return null;
    return {user:u,project:row.project_id,owner:row.owner_id,expiresAt:row.expires_at};
  }
  async function getRoom(a){
    const key=keyOf(a.owner,a.project);if(blocked.has(key))throw Error("blocked");
    if(rooms.has(key))return rooms.get(key);
    if(!loading.has(key))loading.set(key,(async()=>{
      const {rows:[p]}=await db.query("SELECT data FROM app.projects WHERE user_id=$1 AND name=$2",[a.owner,projectPrefix+a.project]);
      if(p?.data?.kind!==projectKind||!validCollabDoc(p.data.doc)||blocked.has(key))throw Error("project unavailable");
      const room=makeRoom(p.data,key);room.owner=a.owner;room.project=a.project;rooms.set(key,room);return room;
    })().finally(()=>loading.delete(key)));
    return loading.get(key);
  }
  async function persist(room){
    if(!room.pending)return;
    const doc=room.doc,rev=room.revision,patch=delta.diff(room.savedDoc,doc);
    const args=[room.owner,projectPrefix+room.project,room.savedRevision],ops=delta.dbChanges(room.savedDoc,doc,patch);
    ops.push({path:["revision"],value:rev});
    const expr=jsonbMutation("data",args,ops,doc);
    const r=await db.query("UPDATE app.projects SET data="+expr+",version=version+1,updated_at=now() WHERE user_id=$1 AND name=$2 AND (data->>'revision')::bigint=$3 RETURNING name",args);
    if(!r.rows.length)throw Object.assign(Error("project revision changed"),{conflict:true});
    const fromSavedRevision=room.savedRevision;room.savedDoc=doc;room.savedRevision=rev;room.pending=false;
    for(const m of room.members)send(m,{type:"saved",fromSavedRevision,savedRevision:rev,savedDelta:patch});
  }
  function failed(room,e){
    for(const m of room.members)send(m,{type:"saveError",message:e.conflict?"มีฉบับใหม่บนคลาวด์ · กรุณาเชื่อมต่อใหม่":"บันทึกบน Neon ยังไม่สำเร็จ · จะลองใหม่"});
    if(e.conflict){room.closed=true;rooms.delete(room.key);for(const m of room.members)closeMember(m,4412,"revision changed")}
  }
  async function tick(room){
    if(room.closed)return;
    // Verify membership periodically; logout/revoke also disconnect immediately.
    for(const m of [...room.members]){
      try{const a=await authorize(m);if(!a||keyOf(a.owner,a.project)!==room.key){room.members.delete(m);closeMember(m)}}
      catch{room.members.delete(m);closeMember(m,1013,"auth unavailable")}
    }
    broadcastPresence(room);
    try{await persist(room)}catch(e){failed(room,e)}
    if(!room.members.size&&!room.pending){room.closed=true;rooms.delete(room.key)}
  }
  const timer=setInterval(()=>{for(const r of rooms.values())serial(r,()=>tick(r)).catch(()=>{})},SAVE_MS);timer.unref?.();
  async function accept(ws){
    if(sockets.size>=300){ws.close(1013,"busy");return}
    const m={ws,selected:[],focus:[],preview:[],allowed:false,room:null};sockets.add(m);
    let joining=false,windowStart=Date.now(),messages=0;const timeout=setTimeout(()=>{if(!m.allowed)ws.close(4401,"authentication required")},7000);
    ws.on("error",()=>{});
    ws.on("close",()=>{clearTimeout(timeout);sockets.delete(m);m.allowed=false;if(m.room){const r=m.room;serial(r,async()=>{r.members.delete(m);broadcastPresence(r);if(!r.members.size){try{await persist(r)}catch(e){failed(r,e)}if(!r.pending&&!r.members.size){r.closed=true;rooms.delete(r.key)}}}).catch(()=>{})}});
    ws.on("message",async(raw,isBinary)=>{
      if(Date.now()-windowStart>=1000){windowStart=Date.now();messages=0}
      if(++messages>40||isBinary){ws.close(1008,"message limit");return}
      let b;try{b=JSON.parse(raw.toString())}catch{ws.close(1008,"invalid JSON");return}
      if(!m.allowed){
        if(joining||b?.type!=="join"||!validId(b.id)||typeof b.owner!=="boolean"||!(/^[a-f0-9]{64}$/.test(b.session||""))||!(/^[a-f0-9]{32}$/.test(b.clientId||""))){ws.close(4401,"authentication required");return}
        joining=true;Object.assign(m,{id:b.id,owner:b.owner,token:b.token,tokenHash:hash(b.session)});m.scope=memberScope(m.owner,m.id,m.tokenHash,b.clientId);
        try{
          const a=await authorize(m);if(!a){closeMember(m);return}
          const r=await getRoom(a);
          await serial(r,async()=>{
            if(ws.readyState!==1||r.closed||blocked.has(r.key)||r.members.size>=MAX_MEMBERS){ws.close(1013,"room busy");return}
            m.room=r;m.view="canvas";m.page=0;m.name=String(a.user.username||"ผู้ร่วมงาน").slice(0,80);m.expiresAt=a.expiresAt;m.color=COLORS.find(c=>![...r.members].some(x=>x.color===c))||COLORS[r.members.size%COLORS.length];m.allowed=true;clearTimeout(timeout);r.members.add(m);
            send(m,{type:"joined",epoch:r.epoch,doc:r.doc,revision:r.revision,savedRevision:r.savedRevision,...(r.savedRevision!==r.revision?{savedDoc:r.savedDoc}:{}),fileRevision:r.fileRevision,files:r.files,...presence(r,m)});broadcastPresence(r);
          });
        }catch{ws.close(1013,"unable to join")}
        return;
      }
      const r=m.room;
      serial(r,async()=>{
        if(!m.allowed||r.closed||m.expiresAt&&new Date(m.expiresAt).getTime()<=Date.now()||!checkToken(m.scope,m.token)){closeMember(m);return}
        if(b.type==="preview"){
          // Transient drag/resize outline only; never enters the document or Neon.
          m.preview=Array.isArray(b.positions)?b.positions.filter(p=>p&&m.selected.includes(p.id)&&["x","y","w","h"].every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<=100000)&&p.w>=0&&p.h>=0).slice(0,100).map(({id,x,y,w,h})=>({id,x,y,w,h})):[];
          broadcastPresence(r);return;
        }
        if(b.type!=="sync"||!Number.isSafeInteger(b.requestId)||!Number.isSafeInteger(b.revision)){ws.close(1008,"invalid request");return}
        const before=JSON.stringify([m.selected,m.focus,m.preview,m.view,m.page]),result=roomUpdate(r,m,b,validCollabDoc,changedObjects);
        m.preview=result.changed?[]:m.preview.filter(p=>m.selected.includes(p.id));
        if(result.reason==="invalid"){send(m,{type:"reply",requestId:b.requestId,error:"ข้อมูลการเปลี่ยนแปลงไม่ถูกต้องหรือใหญ่เกินขนาด"});return}
        if(b.flush===true&&!result.reason){try{await persist(r)}catch(e){failed(r,e);send(m,{type:"reply",requestId:b.requestId,error:"ยังบันทึกไม่ได้"});return}}
        const response={type:"reply",requestId:b.requestId,revision:r.revision,savedRevision:r.savedRevision,epoch:r.epoch,fileRevision:r.fileRevision,deltaVersion:1,...presence(r,m),...(result.acceptedDelta?{acceptedDelta:true}:{}),...(result.reason?{reason:result.reason,message:"มีการแก้ไขจากสมาชิกอื่น"}:{})};
        if(b.durableFull)response.savedDoc=r.savedDoc;
        if(!result.acceptedDelta){const d=b.forceFull?null:chain(r,b.revision);if(d===null)response.doc=r.doc;else if(d.length)response.deltas=d}
        send(m,response);
        if(before!==JSON.stringify([m.selected,m.focus,m.preview,m.view,m.page]))broadcastPresence(r);
        if(result.changed)for(const peer of r.members)if(peer!==m)send(peer,{type:"changed",revision:r.revision,savedRevision:r.savedRevision});
      }).catch(()=>ws.close(1011,"room error"));
    });
  }
  function attach(server,origins){
    const {WebSocketServer}=require("ws");
    const wss=new WebSocketServer({noServer:true,maxPayload:MAX_BYTES,perMessageDeflate:false});
    server.on("upgrade",(req,socket,head)=>{
      if(req.url==="/api/live-presentation")return;
      if(req.url!=="/api/live-collab"||!origins.includes(req.headers.origin)){socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");socket.destroy();return}
      wss.handleUpgrade(req,socket,head,ws=>{ws.alive=true;ws.on("pong",()=>ws.alive=true);accept(ws)});
    });
    const heartbeat=setInterval(()=>{for(const m of sockets){if(!m.ws.alive){m.ws.terminate();continue}m.ws.alive=false;m.ws.ping()}},20000);heartbeat.unref?.();
  }
  return {
    attach,has:(owner,project)=>rooms.has(keyOf(owner,project))||loading.has(keyOf(owner,project))||blocked.has(keyOf(owner,project)),
    revoke:id=>{for(const m of sockets)if(!m.owner&&m.id===id)closeMember(m)},
    logout:tokenHash=>{for(const m of sockets)if(m.tokenHash===tokenHash)closeMember(m,4401,"logged out")},
    async pause(owner,project){
      const key=keyOf(owner,project);blocked.add(key);try{await loading.get(key);const r=rooms.get(key);if(r)await serial(r,async()=>{await persist(r);r.closed=true;rooms.delete(key);for(const m of r.members)closeMember(m,4412,"reload")})}catch(e){blocked.delete(key);throw e}return ()=>blocked.delete(key);
    },
    async shutdown(){clearInterval(timer);await Promise.allSettled([...rooms.values()].map(r=>serial(r,async()=>{try{await persist(r)}finally{for(const m of r.members)closeMember(m,1012,"restart")}})))}
  };
}
module.exports={createLiveCollab,makeRoom,roomUpdate,chain,memberScope,SAVE_MS};
