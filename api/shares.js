/* Public read-only presentation links. All credentials and snapshots remain
   server-side until a currently valid link has been opened successfully. */
const crypto = require("node:crypto");
const deltaSync=require("./collab-delta");
const {validPrivate,filterPage,publicSnapshot}=require("./slicer-share");
const sessionKey=process.env.SHARE_SESSION_SECRET||crypto.randomBytes(32);
function shareToken(id,expires){const end=Math.min(Date.now()+12*3600000,expires?new Date(expires).getTime():Infinity),body=Buffer.from(JSON.stringify([id,end])).toString("base64url");return body+"."+crypto.createHmac("sha256",sessionKey).update(body).digest("base64url")}
function checkToken(id,token){if(typeof token!=="string"||token.length>512)return false;try{const [body,signature,...rest]=token.split("."),expected=crypto.createHmac("sha256",sessionKey).update(body).digest(),got=Buffer.from(signature,"base64url");if(rest.length||got.length!==expected.length||!crypto.timingSafeEqual(got,expected))return false;const [target,end]=JSON.parse(Buffer.from(body,"base64url"));return target===id&&end>Date.now()}catch{return false}}
const { promisify } = require("node:util");
const scrypt = promisify(crypto.scrypt);
const DURATIONS = Object.freeze({"5m":300,"10m":600,"15m":900,"30m":1800,"1h":3600,"5h":18000,"1d":86400,"3d":259200,"7d":604800,"15d":1296000,"never":null});
const WINDOW_MS = 10*60*1000, MAX_FAILURES = 5;
const ID = /^[a-f0-9]{48}$/;
const validPassword = p => typeof p === "string" && p.length >= 6 && Buffer.byteLength(p,"utf8") <= 256;
const derive = (p,salt) => scrypt(p,Buffer.from(salt,"hex"),64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
async function hashPassword(p){const salt=crypto.randomBytes(16).toString("hex");return {salt,hash:(await derive(p,salt)).toString("hex")}}
async function passwordMatches(p,salt,hash){if(!validPassword(p)||!/^[a-f0-9]{32}$/.test(salt||"")||!/^[a-f0-9]{128}$/.test(hash||""))return false;return crypto.timingSafeEqual(await derive(p,salt),Buffer.from(hash,"hex"))}
const allowedTypes = new Set(["chart","kpi","text","rect","ellipse","poly","line","arrow","connector","image","slicer"]);
function validSnapshot(v){
  if(v?.version!==1||!Array.isArray(v.size)||v.size.length!==2||!v.size.every(n=>Number.isFinite(n)&&n>=1&&n<=10000)||!Array.isArray(v.pages)||!v.pages.length||v.pages.length>100)return false;
  let count=0;for(const page of v.pages){if(!Array.isArray(page?.items))return false;for(const item of page.items){if(!item||!allowedTypes.has(item.t)||typeof item.id!=="string"||item.id.length>100||++count>3000)return false;}}
  return validPrivate(v);
}
function active(row,now=Date.now()){return !!row&&!row.revoked_at&&(!row.expires_at||new Date(row.expires_at).getTime()>now)}
const collabKind="mini-bi-collab-v1";
const PROJECT_PREFIX="__mini_bi_canvas_project_v1__";
const projectKey=id=>PROJECT_PREFIX+id;
const projectKind="mini-bi-canvas-project-v1";
const projectTitle=t=>typeof t==="string"?t.trim().slice(0,160):"";
const validProjectId=id=>typeof id==="string"&&ID.test(id);
const projectExport=(data)=>({kind:projectKind,version:1,title:data.title,doc:data.doc,files:data.files});

function metadata(row){return {mode:row.mode==="edit"?"edit":"view",id:row.id,title:row.title,requiresPassword:row.requires_password,createdAt:row.created_at,expiresAt:row.expires_at,revokedAt:row.revoked_at,...(row.live===true?{live:true}:{})}}
function failedAttempt(row,now){const old=row.attempt_started_at?new Date(row.attempt_started_at).getTime():0,start=old&&now-old<WINDOW_MS?old:now,count=start===old?Number(row.failed_attempts||0)+1:1;return {start:new Date(start),count,lockedUntil:count>=MAX_FAILURES?new Date(now+WINDOW_MS):null}}
// Shared editor payloads are separate from public projection snapshots.
function safeTree(v,depth=0){
  if(depth>45)return false;
  if(v===null||typeof v==="boolean"||typeof v==="string")return true;
  if(typeof v==="number")return Number.isFinite(v);
  if(!v||typeof v!=="object")return false;
  return Object.entries(v).every(([k,x])=>!["__proto__","constructor","prototype"].includes(k)&&safeTree(x,depth+1));
}
function validCollabDoc(doc){
  if(!doc||!safeTree(doc)||!Array.isArray(doc.size)||doc.size.length!==2||!doc.size.every(n=>Number.isFinite(n)&&n>=1&&n<=10000)||!Array.isArray(doc.pages)||doc.pages.length<1||doc.pages.length>100)return false;
  let count=0;const ids=new Set();
  for(const page of doc.pages){
    if(!Array.isArray(page?.items))return false;
    for(const it of page.items){
      if(!it||!allowedTypes.has(it.t)||typeof it.id!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(it.id)||ids.has(it.id)||++count>3000)return false;
      ids.add(it.id);
      if(it.t==="image"&&(!it.src||!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(it.src)))return false;
      if(it.t==="chart"&&(!it.spec||typeof it.spec!=="object"))return false;
    }
  }
  return true;
}
function validCollab(v){return !!v&&validCollabDoc(v.doc)&&Array.isArray(v.files)&&v.files.length<=20&&v.files.every(f=>f&&typeof f.name==="string"&&f.name.length<=200&&Array.isArray(f.rows)&&safeTree(f))&&new Set(v.files.map(f=>f.name)).size===v.files.length}
function stable(v){return JSON.stringify(v,(_,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)}
function changedObjects(a,b){
  const map=d=>new Map(d.pages.flatMap((p,index)=>p.items.map((it,i)=>[it.id,stable([index,i,it])])));
  const x=map(a),y=map(b);return [...new Set([...x.keys(),...y.keys()])].filter(k=>x.get(k)!==y.get(k));
}
// Short-lived in-memory transport buffer, not user history. A cold instance or
// missing revision falls back to a full authorized snapshot.
function deltaJournal(){
  let records=[],bytes=0;
  const evict=()=>{const now=Date.now();while(records.length&&(records[0].at<now-90000||records.length>128||bytes>4*1024*1024)){bytes-=records.shift().bytes}};
  const timer=setInterval(evict,30000);timer.unref?.();
  return {
    add(scope,from,to,delta){const size=Buffer.byteLength(JSON.stringify(delta),"utf8");if(size>4*1024*1024)return;records.push({scope,from,to,delta,bytes:size,at:Date.now()});bytes+=size;evict()},
    chain(scope,from,to){evict();if(!Number.isSafeInteger(from)||from<1||from>=to)return null;const out=[];let size=0;while(from<to){const r=records.find(x=>x.scope===scope&&x.from===from&&x.to===from+1);if(!r)return null;size+=r.bytes;if(size>4*1024*1024)return null;out.push({from:r.from,to:r.to,delta:r.delta});from=r.to}return from===to?out:null}
  };
}
// Use parameterized JSONB paths; no raw path or value is interpolated into SQL.
// A structural change may replace one array; prevent a large number of nested
// jsonb_set calls by falling back to the document field (never source files).
function jsonbMutation(column,args,operations,doc){
  if(operations.length>16)operations=[{path:["doc"],value:doc},...operations.filter(op=>op.path[0]!=="doc")];
  let expression=column;
  for(const op of operations){
    args.push(op.path);const p="$"+args.length+"::text[]";
    if(op.remove)expression="("+expression+" #- "+p+")";
    else{args.push(JSON.stringify(op.value));expression="jsonb_set("+expression+","+p+",$"+args.length+"::jsonb,true)"}
  }
  return expression;
}
function makeLiveCollab(db){
  const co=require("./live-collab").createLiveCollab(db,{checkToken,validCollabDoc,changedObjects,jsonbMutation,projectPrefix:PROJECT_PREFIX,projectKind});
  const presentation=require("./live-presentation").createLivePresentation(db,{checkToken});
  return {...co,presentation,attach(server,origins){co.attach(server,origins);presentation.attach(server,origins)},revoke(id){co.revoke(id);presentation.revoke(id)},logout(tokenHash){co.logout(tokenHash);presentation.logout(tokenHash)},async shutdown(){presentation.shutdown();await co.shutdown()}};

}
function updateWorkspaceFiles(files,b){
  if(!Array.isArray(files))return null;
  if(b.action==="remove")return typeof b.name==="string"&&files.some(f=>f.name===b.name)?files.filter(f=>f.name!==b.name):null;
  if(b.action!=="put"||!Array.isArray(b.files)||!b.files.length||b.files.some(f=>!f||typeof f.name!=="string")||new Set(b.files.map(f=>f.name)).size!==b.files.length)return null;
  const incoming=new Map(b.files.map(f=>[f.name,f]));
  const next=files.map(f=>{const n=incoming.get(f.name);incoming.delete(f.name);return n||f});
  return [...next,...incoming.values()];
}
function setupShares(app,db,guard,live=null){
  let ready;const journal=deltaJournal();
  // The production runtime role has DML privileges only. The additive schema
  // migration in share-schema.sql runs once as the database owner.
  const ensure=()=>ready||=(db.query("SELECT 1 FROM app.presentation_shares LIMIT 0").catch(e=>{ready=null;throw e}));
  const route=f=>async(req,res,next)=>{res.set("Cache-Control","no-store, private");try{await ensure();await f(req,res)}catch(e){next(e)}};
  const unavailable=res=>res.status(410).json({message:"ลิงก์หมดอายุ ถูกปิด หรือไม่พบลิงก์"});
  const limited=(res,until,now)=>res.set("Retry-After",String(Math.max(1,Math.ceil((new Date(until).getTime()-now)/1000)))).status(429).json({message:"กรอกรหัสผิดหลายครั้ง กรุณารอ 10 นาที",retryAfter:Math.max(1,Math.ceil((new Date(until).getTime()-now)/1000))});
  const columns="id,title,requires_password,created_at,expires_at,revoked_at,CASE WHEN snapshot->>'kind'='mini-bi-collab-v1' THEN 'edit' ELSE 'view' END AS mode,COALESCE(snapshot->>'livePresentation'='true',false) AS live";
  const express=require("express");
  app.use("/api/canvas-projects",guard);
  app.get("/api/canvas-projects",route(async(req,res)=>{
    const {rows}=await db.query("SELECT name,data->>'title' AS title,updated_at,pinned,jsonb_array_length(data->'doc'->'pages') AS pages,COALESCE((SELECT jsonb_agg(f->>'name') FROM jsonb_array_elements(data->'files') f),'[]'::jsonb) AS files FROM app.projects WHERE user_id=$1 AND left(name,length($2))=$2 AND data->>'kind'=$3 ORDER BY pinned DESC,updated_at DESC",[req.userId,PROJECT_PREFIX,projectKind]);
    res.json({projects:rows.map(p=>({id:p.name.slice(PROJECT_PREFIX.length),title:p.title,updatedAt:p.updated_at,pages:p.pages,pinned:!!p.pinned,files:p.files||[]}))});
  }));
  app.post("/api/canvas-projects",express.json({limit:"8mb"}),route(async(req,res)=>{
    const b=req.body||{},title=projectTitle(b.title);
    if(!title||!validCollab(b))return res.status(400).json({message:"ชื่อหรือไฟล์โปรเจกต์ไม่ถูกต้อง"});
    const id=crypto.randomBytes(24).toString("hex"),data={kind:projectKind,title,doc:b.doc,files:b.files,revision:1,presence:{}};
    if(Buffer.byteLength(JSON.stringify(data),"utf8")>8*1024*1024)return res.status(413).json({message:"งานใหญ่เกิน 8 MB"});
    const client=await db.connect();
    try{
      await client.query("BEGIN");await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",["mini-bi-canvas-projects:"+String(req.userId)]);
      const {rows:[count]}=await client.query("SELECT count(*)::int AS n FROM app.projects WHERE user_id=$1 AND left(name,length($2))=$2",[req.userId,PROJECT_PREFIX]);
      if(count.n>=50){await client.query("ROLLBACK");return res.status(400).json({message:"เก็บได้สูงสุด 50 งานนำเสนอ"})}
      await client.query("INSERT INTO app.projects(user_id,name,data) VALUES($1,$2,$3)",[req.userId,projectKey(id),JSON.stringify(data)]);
      await client.query("COMMIT");res.status(201).json({id,title});
    }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}finally{client.release()}
  }));
  app.get("/api/canvas-projects/:id",route(async(req,res)=>{
    if(!validProjectId(req.params.id))return unavailable(res);
    const {rows:[p]}=await db.query("SELECT data->>'title' AS title FROM app.projects WHERE user_id=$1 AND name=$2 AND data->>'kind'=$3",[req.userId,projectKey(req.params.id),projectKind]);
    if(!p)return unavailable(res);res.json({title:p.title,requiresPassword:false});
  }));
  // Project metadata stays owner-scoped; renaming does not change the stable project/link ID.
  app.post("/api/canvas-projects/:id/metadata",express.json({limit:"2kb"}),route(async(req,res)=>{
    const id=req.params.id,b=req.body||{};
    if(!validProjectId(id)||(!Object.hasOwn(b,"title")&&!Object.hasOwn(b,"pinned"))||(Object.hasOwn(b,"title")&&!projectTitle(b.title))||(Object.hasOwn(b,"pinned")&&typeof b.pinned!=="boolean"))return res.status(400).json({message:"ชื่อหรือสถานะปักหมุดไม่ถูกต้อง"});
    const {rows:[p]}=await db.query("UPDATE app.projects SET data=CASE WHEN $3::text IS NULL THEN data ELSE jsonb_set(data,'{title}',to_jsonb($3::text)) END,pinned=COALESCE($4::boolean,pinned),updated_at=now() WHERE user_id=$1 AND name=$2 AND data->>'kind'=$5 RETURNING data->>'title' AS title,pinned",[req.userId,projectKey(id),Object.hasOwn(b,"title")?projectTitle(b.title):null,b.pinned??null,projectKind]);
    if(!p)return unavailable(res);res.json(p);
  }));
  app.get("/api/canvas-projects/:id/workspace",route(async(req,res)=>{
    if(!validProjectId(req.params.id))return unavailable(res);
    const {rows:[p]}=await db.query("SELECT data->>'title' AS title,data->'files' AS files,COALESCE((data->>'fileRevision')::bigint,0) AS revision,pinned FROM app.projects WHERE user_id=$1 AND name=$2 AND data->>'kind'=$3",[req.userId,projectKey(req.params.id),projectKind]);
    if(!p)return unavailable(res);res.json({...p,revision:Number(p.revision)});
  }));
  app.post("/api/canvas-projects/:id/workspace",express.json({limit:"8mb"}),route(async(req,res)=>{
    const id=req.params.id,b=req.body||{};
    if(!validProjectId(id)||!Number.isSafeInteger(b.revision)||b.revision<0||!["put","remove"].includes(b.action))return res.status(400).json({message:"ข้อมูลไฟล์ไม่ถูกต้อง"});
    const release=await live?.pause(req.userId,id);let client;
    try{
      client=await db.connect();await client.query("BEGIN");
      const {rows:[p]}=await client.query("SELECT data FROM app.projects WHERE user_id=$1 AND name=$2 FOR UPDATE",[req.userId,projectKey(id)]);
      const d=p?.data;if(d?.kind!==projectKind){await client.query("ROLLBACK");return unavailable(res)}
      if((d.fileRevision||0)!==b.revision){await client.query("ROLLBACK");return res.status(409).json({message:"ไฟล์ในโปรเจกต์เปลี่ยนจากอีกหน้าต่าง กรุณาบันทึกสำเนางานก่อนโหลดใหม่"})}
      const files=updateWorkspaceFiles(d.files,b);
      if(!files){await client.query("ROLLBACK");return res.status(400).json({message:"ไม่พบไฟล์ หรือไฟล์ไม่ถูกต้อง"})}
      const next={...d,files,revision:d.revision+1,fileRevision:(d.fileRevision||0)+1};
      if(!validCollab(next)||Buffer.byteLength(JSON.stringify(next),"utf8")>8*1024*1024){await client.query("ROLLBACK");return res.status(400).json({message:"ข้อมูลไม่ถูกต้อง หรือเกิน 20 ไฟล์ / 8 MB"})}
      await client.query("UPDATE app.projects SET data=$3,version=version+1,updated_at=now() WHERE user_id=$1 AND name=$2",[req.userId,projectKey(id),JSON.stringify(next)]);
      await client.query("COMMIT");res.json({revision:next.fileRevision});
    }catch(e){await client?.query("ROLLBACK").catch(()=>{});throw e}finally{client?.release();release?.()}
  }));
  app.post("/api/canvas-projects/:id/files",express.json({limit:"8mb"}),route(async(req,res)=>{
    const id=req.params.id,files=req.body?.files;
    if(!validProjectId(id)||!Array.isArray(files)||!files.length)return res.status(400).json({message:"ไฟล์ไม่ถูกต้อง"});
    const release=await live?.pause(req.userId,id);
    let client;
    try{
      client=await db.connect();await client.query("BEGIN");
      const {rows:[p]}=await client.query("SELECT data FROM app.projects WHERE user_id=$1 AND name=$2 FOR UPDATE",[req.userId,projectKey(id)]);
      const d=p?.data;if(d?.kind!==projectKind){await client.query("ROLLBACK");return unavailable(res)}
      const next={...d,files:[...d.files,...files],revision:d.revision+1,fileRevision:(d.fileRevision||0)+1};
      if(!validCollab(next)||Buffer.byteLength(JSON.stringify(next),"utf8")>8*1024*1024){await client.query("ROLLBACK");return res.status(400).json({message:"ไฟล์ซ้ำ ข้อมูลไม่ถูกต้อง หรือขนาดงานเกิน 8 MB"})}
      await client.query("UPDATE app.projects SET data=$3,version=version+1,updated_at=now() WHERE user_id=$1 AND name=$2",[req.userId,projectKey(id),JSON.stringify(next)]);
      await client.query("COMMIT");res.json({ok:true});
    }catch(e){await client?.query("ROLLBACK").catch(()=>{});throw e}finally{client?.release();release?.()}
  }));
  app.use("/api/shares",guard);
  app.get("/api/shares",route(async(req,res)=>{
    const {rows}=await db.query(`SELECT ${columns} FROM app.presentation_shares WHERE owner_id=$1 ORDER BY (revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())) DESC,created_at DESC LIMIT 100`,[String(req.userId)]);
    res.json({shares:rows.map(metadata)});
  }));
  app.post("/api/shares",express.json({limit:"8mb"}),route(async(req,res)=>{
    const b=req.body||{},title=typeof b.title==="string"?b.title.trim().slice(0,160):"";
    const mode=b.mode||"view";
    if(!title||!["view","edit"].includes(mode)||!Object.hasOwn(DURATIONS,b.duration)||typeof b.requiresPassword!=="boolean"||(mode==="view"?(!b.requiresPassword||!validSnapshot(b.snapshot)):!(validProjectId(b.projectId)||validCollab(b.collab)))||b.requiresPassword&&!validPassword(b.password))return res.status(400).json({message:"ชื่อ อายุลิงก์ รหัสผ่าน หรือข้อมูลพรีเซนต์ไม่ถูกต้อง"});
    if(b.livePresentation===true&&(mode!=="view"||!live?.presentation))return res.status(400).json({message:"Live Presentation ยังไม่พร้อมใช้งาน"});
    const viewSnapshot=mode==="view"?{...b.snapshot}:null;if(viewSnapshot){delete viewSnapshot.livePresentation;if(b.livePresentation===true)viewSnapshot.livePresentation=true}
    const credentials=b.requiresPassword?await hashPassword(b.password):{salt:null,hash:null};
    const id=crypto.randomBytes(24).toString("hex"),seconds=DURATIONS[b.duration];
    const client=await db.connect();
    try{
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",["mini-bi-shares:"+String(req.userId)]);
      const count=await client.query("SELECT count(*)::int AS n FROM app.presentation_shares WHERE owner_id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())",[String(req.userId)]);
      if(count.rows[0].n>=50){await client.query("ROLLBACK");return res.status(400).json({message:"มีลิงก์ที่เปิดใช้งานอยู่ 50 ลิงก์ กรุณาปิดลิงก์เก่าก่อน"})}
      if(mode==="edit"&&b.projectId!==undefined){
        if(!validProjectId(b.projectId)){await client.query("ROLLBACK");return unavailable(res)}
        const {rows:[p]}=await client.query("SELECT data->>'kind' AS kind FROM app.projects WHERE user_id=$1 AND name=$2",[req.userId,projectKey(b.projectId)]);
        if(p?.kind!==projectKind){await client.query("ROLLBACK");return unavailable(res)}
      }
      const {rows:[row]}=await client.query(`INSERT INTO app.presentation_shares(id,owner_id,title,snapshot,requires_password,password_salt,password_hash,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $8::integer IS NULL THEN NULL ELSE now()+make_interval(secs=>$8::integer) END) RETURNING ${columns}`,[id,String(req.userId),title,JSON.stringify(mode==="edit"?(b.projectId?{kind:collabKind,projectId:b.projectId}:{kind:collabKind,doc:b.collab.doc,files:b.collab.files,revision:1,presence:{}}):viewSnapshot),b.requiresPassword,credentials.salt,credentials.hash,seconds]);
      await client.query("COMMIT");res.status(201).json(metadata(row));
    }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}finally{client.release()}
  }));
  app.get("/api/shares/:id/live-host",route(async(req,res)=>{
    const id=req.params.id;if(!ID.test(id)||!live?.presentation)return unavailable(res);
    const {rows:[row]}=await db.query(`SELECT ${columns},snapshot FROM app.presentation_shares WHERE id=$1 AND owner_id=$2 AND snapshot->>'livePresentation'='true' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())`,[id,String(req.userId)]);
    if(!row?.snapshot||row.snapshot.kind===collabKind||row.snapshot.livePresentation!==true)return unavailable(res);
    const {livePresentation,...snapshot}=publicSnapshot(row.snapshot);
    res.json({...metadata(row),live:true,snapshot,liveToken:shareToken("live-host:"+id+":"+req.tokenHash,row.expires_at),...(row.snapshot.slicerPrivate?{filterToken:shareToken(id,row.expires_at)}:{})});
  }));
  app.delete("/api/shares/:id",route(async(req,res)=>{
    if(!ID.test(req.params.id))return unavailable(res);
    const {rows:[row]}=await db.query(`UPDATE app.presentation_shares SET revoked_at=COALESCE(revoked_at,now()),snapshot=CASE WHEN snapshot->>'kind'='mini-bi-collab-v1' THEN snapshot-'presence' ELSE NULL END,password_salt=NULL,password_hash=NULL WHERE owner_id=$1 AND id=$2 RETURNING ${columns}`,[String(req.userId),req.params.id]);
    if(row)live?.revoke(req.params.id);row?res.json(metadata(row)):unavailable(res);
  }));
  // Public metadata never includes a snapshot, salt, hash, owner, or attempt details.
  app.get("/api/share/:id",route(async(req,res)=>{
    if(!ID.test(req.params.id))return unavailable(res);
    const {rows:[row]}=await db.query(`SELECT ${columns},clock_timestamp() AS db_now FROM app.presentation_shares WHERE id=$1`,[req.params.id]);
    if(!active(row,row?new Date(row.db_now).getTime():Date.now()))return unavailable(res);
    const publicInfo=metadata(row);if(row.requires_password||row.mode==="edit")delete publicInfo.title;res.json(publicInfo);
  }));
  app.post("/api/share/:id/open",express.json({limit:"2kb"}),route(async(req,res)=>{
    if(!ID.test(req.params.id))return unavailable(res);
    const client=await db.connect();
    try{
      await client.query("BEGIN");
      // Row lock makes the failure cap atomic across concurrent API instances.
      const {rows:[row]}=await client.query(`SELECT ${columns},password_salt,password_hash,failed_attempts,attempt_started_at,locked_until,clock_timestamp() AS db_now FROM app.presentation_shares WHERE id=$1 FOR UPDATE`,[req.params.id]);
      const now=row?new Date(row.db_now).getTime():Date.now();
      if(!active(row,now)||row.mode==="edit"){await client.query("ROLLBACK");return unavailable(res)}
      if(row.requires_password){
        if(row.locked_until&&new Date(row.locked_until).getTime()>now){await client.query("ROLLBACK");return limited(res,row.locked_until,now)}
        if(!await passwordMatches(req.body?.password,row.password_salt,row.password_hash)){
          const f=failedAttempt(row,now);await client.query("UPDATE app.presentation_shares SET failed_attempts=$2,attempt_started_at=$3,locked_until=$4 WHERE id=$1",[row.id,f.count,f.start,f.lockedUntil]);await client.query("COMMIT");
          if(f.lockedUntil)return limited(res,f.lockedUntil,now);
          return res.status(401).json({message:"รหัสผ่านไม่ถูกต้อง",attemptsRemaining:MAX_FAILURES-f.count});
        }
        await client.query("UPDATE app.presentation_shares SET failed_attempts=0,attempt_started_at=NULL,locked_until=NULL WHERE id=$1",[row.id]);
      }
      // Snapshot selected only after verified password and fresh expiry check.
      const {rows:[data]}=await client.query("SELECT snapshot FROM app.presentation_shares WHERE id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp())",[row.id]);
      await client.query("COMMIT");if(!data?.snapshot||data.snapshot.kind===collabKind)return unavailable(res);
      const {livePresentation,...snapshot}=publicSnapshot(data.snapshot);
      res.json({...metadata(row),snapshot,...(data.snapshot.slicerPrivate?{filterToken:shareToken(row.id,row.expires_at)}:{}),...(livePresentation===true&&live?.presentation?{live:true,liveToken:shareToken("live-view:"+row.id,row.expires_at)}:{})});
    }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}finally{client.release()}
  }));
  // Collaboration uses the same private share record; all editing endpoints
  // are authenticated and recheck expiry/revocation while holding the row lock.
  app.use("/api/collab",guard);
  app.get("/api/collab/:id",route(async(req,res)=>{
    if(!ID.test(req.params.id))return unavailable(res);
    const {rows:[row]}=await db.query(`SELECT ${columns},owner_id,snapshot->>'projectId' AS project_id,clock_timestamp() AS db_now FROM app.presentation_shares WHERE id=$1`,[req.params.id]);
    if(!active(row,row?new Date(row.db_now).getTime():Date.now())||row.mode!=="edit")return unavailable(res);
    res.json({mode:"edit",requiresPassword:row.requires_password,expiresAt:row.expires_at,...(String(row.owner_id)===String(req.userId)&&validProjectId(row.project_id)?{ownerProjectId:row.project_id}:{})});
  }));
  const collaboration=async(req,res,open,owner=false)=>{
    const id=req.params.id,b=req.body||{},clientId=b.clientId;
    if(!ID.test(id)||typeof clientId!=="string"||!/^[a-f0-9]{32}$/.test(clientId))return unavailable(res);
    const scope=crypto.createHash("sha256").update((owner?"owner:":"edit:")+id+":"+req.tokenHash+":"+clientId).digest("hex");
    if(!open&&!checkToken(scope,b.token))return res.status(401).json({message:"เซสชันแก้ไขหมดอายุ กรุณาเปิดลิงก์ใหม่"});
    const client=await db.connect();
    try{
      await client.query("BEGIN");
      let row;
      if(owner)row={id,owner_id:req.userId,snapshot:{kind:collabKind,projectId:id},db_now:new Date(),expires_at:null};
      else {const r=await client.query(`SELECT ${columns},owner_id,snapshot,password_salt,password_hash,failed_attempts,attempt_started_at,locked_until,clock_timestamp() AS db_now FROM app.presentation_shares WHERE id=$1 FOR UPDATE`,[id]);row=r.rows[0]}
      let now=row?new Date(row.db_now).getTime():Date.now();
      if(!active(row,now)||row.snapshot?.kind!==collabKind){await client.query("ROLLBACK");return unavailable(res)}
      if(open&&row.requires_password){
        if(row.locked_until&&new Date(row.locked_until).getTime()>now){await client.query("ROLLBACK");return limited(res,row.locked_until,now)}
        if(!await passwordMatches(b.password,row.password_salt,row.password_hash)){
          const f=failedAttempt(row,now);await client.query("UPDATE app.presentation_shares SET failed_attempts=$2,attempt_started_at=$3,locked_until=$4 WHERE id=$1",[id,f.count,f.start,f.lockedUntil]);await client.query("COMMIT");
          return f.lockedUntil?limited(res,f.lockedUntil,now):res.status(401).json({message:"รหัสผ่านไม่ถูกต้อง",attemptsRemaining:MAX_FAILURES-f.count});
        }
        await client.query("UPDATE app.presentation_shares SET failed_attempts=0,attempt_started_at=NULL,locked_until=NULL WHERE id=$1",[id]);
      }
      // All links and the owner use the same locked project row. Old links retain their legacy isolated document.
      const bound=row.snapshot.projectId;
      // A WebSocket room is the writer while active. Old tabs can read or
      // download the durable revision, but cannot silently overwrite it.
      if(!open&&bound&&(b.delta!==undefined||b.doc!==undefined)&&live?.has(row.owner_id,bound)){await client.query("ROLLBACK");return res.status(409).json({reason:"live",message:"โปรดโหลดหน้าใหม่เพื่อแก้ไขร่วมกันแบบเรียลไทม์"})}
      let work=row.snapshot;
      if(bound){
        // Unchanged heartbeat reads just metadata and leases. Load the document
        // on changed revision, and source files only when their revision changes.
        const projected=!open&&b.download!==true;
        const query=projected
          ?"SELECT (data - 'doc' - 'files') || CASE WHEN $5::boolean OR (data->>'revision')::bigint IS DISTINCT FROM $3::bigint THEN jsonb_build_object('doc',data->'doc') ELSE '{}'::jsonb END || CASE WHEN COALESCE((data->>'fileRevision')::bigint,0) IS DISTINCT FROM $4::bigint THEN jsonb_build_object('files',data->'files') ELSE '{}'::jsonb END AS data,clock_timestamp() AS db_now FROM app.projects WHERE user_id=$1 AND name=$2 FOR UPDATE"
          :"SELECT data,clock_timestamp() AS db_now FROM app.projects WHERE user_id=$1 AND name=$2 FOR UPDATE";
        const args=[row.owner_id,projectKey(bound)];if(projected)args.push(Number.isSafeInteger(b.revision)?b.revision:null,Number.isSafeInteger(b.fileRevision)?b.fileRevision:0,b.doc!==undefined||b.delta!==undefined);
        const {rows:[p]}=await client.query(query,args);
        if(p?.data?.kind!==projectKind){await client.query("ROLLBACK");return unavailable(res)}
        work=p.data;now=new Date(p.db_now).getTime();
      }
      const oldPresence=work.presence||{},presence=Object.fromEntries(Object.entries(oldPresence).filter(([,p])=>p.until>now));
      const member=scope;
      if(!presence[member]&&Object.keys(presence).length>=100){await client.query("ROLLBACK");return res.status(429).json({message:"ห้องทำงานเต็ม"})}
      const selected=Array.isArray(b.selected)?b.selected.filter(x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(x)).slice(0,100):[];
      const locked=new Set(Object.entries(presence).filter(([k,p])=>k!==member&&Number(p.lockUntil??p.until)>now).flatMap(([,p])=>p.selected||[]));
      const from=work.revision,previousDoc=work.doc,patch=b.delta!==undefined,full=b.doc!==undefined,wantsDelta=b.deltaVersion===1;
      let conflict=null,edited=false,change=null;
      if(!open&&(patch||full)){
        if((patch&&full)||(patch&&(!wantsDelta||!safeTree(b.delta)))||(full&&!validCollabDoc(b.doc))){await client.query("ROLLBACK");return res.status(400).json({message:"ข้อมูล Canvas ไม่ถูกต้อง"})}
        if(b.revision!==work.revision)conflict="version";
        else{
          let next;
          try{next=patch?deltaSync.apply(work.doc,b.delta):b.doc}catch{await client.query("ROLLBACK");return res.status(400).json({message:"ข้อมูลการเปลี่ยนแปลง Canvas ไม่ถูกต้อง"})}
          if(!validCollabDoc(next)){await client.query("ROLLBACK");return res.status(400).json({message:"ข้อมูล Canvas ไม่ถูกต้อง"})}
          if(changedObjects(work.doc,next).some(id=>locked.has(id)))conflict="locked";
          else if(!deltaSync.same(work.doc,next)){change=deltaSync.diff(work.doc,next);work.doc=next;work.revision++;edited=true}
        }
      }
      const wanted=selected.filter(x=>!locked.has(x)),prior=presence[member];
      // Presence stays alive for 35s; object locks expire independently after 6s.
      if(!prior||!deltaSync.same(prior.selected,wanted)||prior.until-now<20000||(wanted.length&&Number(prior.lockUntil||0)-now<3000))presence[member]={selected:wanted,until:now+35000,lockUntil:wanted.length?now+6000:0};
      const presenceChanged=!deltaSync.same(oldPresence,presence);
      work.presence=presence;
      if(edited||presenceChanged){
        let size;
        if(bound&&(!work.doc||!work.files)){
          // Verify the remaining stored fields in Neon, using the new document
          // size when present, without transferring unchanged source rows.
          const {rows:[p]}=await client.query("SELECT octet_length((CASE WHEN $3::boolean THEN data - 'presence' - 'doc' ELSE data - 'presence' END)::text) AS bytes FROM app.projects WHERE user_id=$1 AND name=$2",[row.owner_id,projectKey(bound),!!work.doc]);
          size=Number(p?.bytes||0)+(work.doc?Buffer.byteLength(JSON.stringify(work.doc),"utf8")+8:0)+Buffer.byteLength(JSON.stringify(presence),"utf8")+16;
        }else size=Buffer.byteLength(JSON.stringify(work),"utf8");
        if(size>8*1024*1024){await client.query("ROLLBACK");return res.status(413).json({message:"งานร่วมกันใหญ่เกิน 8 MB"})}
      }
      const operations=[];
      if(edited){
        // Legacy clients still send full documents; diff them on the server.
        operations.push(...deltaSync.dbChanges(previousDoc,work.doc,change));
        // Old editors may persist a selected page; preserve their exact full document.
        if(full&&work.doc.cur!==0)operations.push(Object.hasOwn(work.doc,"cur")?{path:["doc","cur"],value:work.doc.cur}:{path:["doc","cur"],remove:true});
        operations.push({path:["revision"],value:work.revision});
      }
      if(presenceChanged)operations.push({path:["presence"],value:presence});
      if(bound){
        // Recheck revocation and expiry even when this heartbeat has no DB writes.
        if(!owner){const check=await client.query("SELECT id FROM app.presentation_shares WHERE id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp())",[id]);if(!check.rows.length){await client.query("ROLLBACK");return unavailable(res)}}
        if(operations.length){
          const args=[row.owner_id,projectKey(bound),edited],expression=jsonbMutation("data",args,operations,work.doc);
          const saved=await client.query("UPDATE app.projects SET data="+expression+",version=version+CASE WHEN $3 THEN 1 ELSE 0 END,updated_at=CASE WHEN $3 THEN now() ELSE updated_at END WHERE user_id=$1 AND name=$2 RETURNING name",args);
          if(!saved.rows.length){await client.query("ROLLBACK");return unavailable(res)}
        }
      }else{
        const check=await client.query("SELECT id FROM app.presentation_shares WHERE id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp())",[id]);if(!check.rows.length){await client.query("ROLLBACK");return unavailable(res)}
        if(operations.length){
          const args=[id],expression=jsonbMutation("snapshot",args,operations,work.doc);
          const saved=await client.query("UPDATE app.presentation_shares SET snapshot="+expression+" WHERE id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp()) RETURNING id",args);
          if(!saved.rows.length){await client.query("ROLLBACK");return unavailable(res)}
        }
      }
      await client.query("COMMIT");
      const journalKey=bound?"project:"+String(row.owner_id)+":"+bound:"share:"+id;
      if(edited)journal.add(journalKey,from,work.revision,change);
      const result={revision:work.revision,fileRevision:work.fileRevision||0,online:Object.keys(presence).length,locked:[...locked],expiresAt:row.expires_at,deltaVersion:1,...(patch&&!conflict&&!open?{acceptedDelta:true}:{})};
      if(open){if(bound&&live)result.liveVersion=1;result.doc=work.doc;result.files=work.files;result.title=work.title||row.title;result.token=shareToken(scope,row.expires_at)}
      else if(conflict||b.revision!==work.revision&&!patch&&!full){
        const chain=wantsDelta&&!b.forceFull?journal.chain(journalKey,b.revision,work.revision):null;
        if(chain)result.deltas=chain;else result.doc=work.doc;
      }
      if(!open&&(work.fileRevision||0)!==(b.fileRevision||0))result.files=work.files;
      if(b.download===true&&!conflict){result.download=projectExport({...work,title:work.title||row.title})}
      if(conflict)return res.status(409).json({...result,reason:conflict,message:conflict==="locked"?"วัตถุกำลังถูกแก้ไขโดยสมาชิกอื่น":"มีงานฉบับใหม่"});
      res.json(result);
    }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}finally{client.release()}
  };
  app.post("/api/canvas-projects/:id/open",express.json({limit:"2kb"}),route((req,res)=>collaboration(req,res,true,true)));
  app.post("/api/canvas-projects/:id/sync",express.json({limit:"8mb"}),route((req,res)=>collaboration(req,res,false,true)));
  app.post("/api/collab/:id/open",express.json({limit:"2kb"}),route((req,res)=>collaboration(req,res,true)));
  app.post("/api/collab/:id/sync",express.json({limit:"8mb"}),route((req,res)=>collaboration(req,res,false)));
  app.get("/api/shares/:id/archive",route(async(req,res)=>{
    if(!ID.test(req.params.id))return unavailable(res);
    const {rows:[row]}=await db.query("SELECT title,snapshot FROM app.presentation_shares WHERE id=$1 AND owner_id=$2",[req.params.id,String(req.userId)]);
    if(row?.snapshot?.kind!==collabKind)return unavailable(res);
    if(row.snapshot.projectId){
      const {rows:[p]}=await db.query("SELECT data FROM app.projects WHERE user_id=$1 AND name=$2",[req.userId,projectKey(row.snapshot.projectId)]);
      if(p?.data?.kind!==projectKind)return unavailable(res);
      return res.json(projectExport(p.data));
    }
    res.json({title:row.title,doc:row.snapshot.doc,files:row.snapshot.files});
  }));
  // The token is scoped to this opened share, never grants editor/project access,
  // and every query checks revocation and expiry again.
  app.post("/api/share/:id/filter",express.json({limit:"256kb"}),route(async(req,res)=>{
    const id=req.params.id,b=req.body||{};if(!ID.test(id))return unavailable(res);
    if(!checkToken(id,b.token))return res.status(401).json({message:"เซสชันหมดอายุ กรุณาเปิดลิงก์ใหม่"});
    const {rows:[row]}=await db.query("SELECT snapshot FROM app.presentation_shares WHERE id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp())",[id]);
    if(!row?.snapshot||row.snapshot.kind===collabKind)return unavailable(res);
    try{res.json({updates:filterPage(row.snapshot,b.page,b.selections)})}catch{return res.status(400).json({message:"ตัวกรอง Slicer ไม่ถูกต้องหรือไม่สามารถคำนวณได้"})}
  }));
}
module.exports={updateWorkspaceFiles,makeLiveCollab,deltaJournal,jsonbMutation,PROJECT_PREFIX,validCollab,validCollabDoc,changedObjects,setupShares,DURATIONS,validPassword,hashPassword,passwordMatches,validSnapshot,active,metadata,failedAttempt};
