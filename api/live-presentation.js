// A read-only broadcast room. The only durable object is the existing protected
// presentation snapshot. Presence, slide position and annotations never touch Neon.
const crypto=require("node:crypto");
const ID=/^[a-f0-9]{48}$/, ANON=/^[a-f0-9]{32}$/, SESSION=/^[a-f0-9]{64}$/;
const PATH="/api/live-presentation", MAX_ROOMS=24, MAX_VIEWERS=80, MAX_IDENTITIES=500, MAX_MARKS=180;
const COLORS=["#2563eb","#b91c67","#13805f","#b45309","#7648c7","#087b94","#b91c1c","#526a22"];
const hash=s=>crypto.createHash("sha256").update(s).digest("hex");
const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1);
const safePage=(p,n)=>Number.isInteger(p)&&p>=0&&p<n;
const validMark=b=>!!b&&["pen","highlight","mark"].includes(b.kind)&&Array.isArray(b.points)&&b.points.length>=1&&b.points.length<=(b.kind==="mark"?1:180)&&b.points.every(validPoint);
const initialTools=()=>({pen:true,mark:true,hand:true,laser:true});
function makeRoom(id,info){
 return {id,owner:info.owner_id,pages:Number(info.pages),expiresAt:info.expires_at,host:null,started:false,created:Date.now(),lastHost:Date.now(),viewers:new Map(),next:1,page:0,tools:initialTools(),marks:[],nextMark:1,inkEpoch:0,closed:false};
}
function connectViewer(room,key,member){
 let v=room.viewers.get(key);const back=!!v;
 if(!v){if(room.viewers.size>=MAX_IDENTITIES||[...room.viewers.values()].filter(x=>x.members.size).length>=MAX_VIEWERS)return null;v={number:room.next++,members:new Set(),hand:false};room.viewers.set(key,v)}
 const wasOnline=v.members.size>0;
 if(!wasOnline&&[...room.viewers.values()].filter(x=>x.members.size).length>=MAX_VIEWERS)return null;
 v.members.add(member);member.viewer=v;
 return {number:v.number,event:wasOnline?null:back?"returned":"joined"};
}
function disconnectViewer(member){
 const v=member.viewer;if(!v)return null;v.members.delete(member);if(v.members.size)return null;v.hand=false;return v.number;
}
const roster=r=>[...r.viewers.values()].filter(v=>v.members.size).map(v=>({number:v.number,hand:v.hand}));
const marksFor=r=>r.marks.filter(m=>m.page===r.page);
const memberColor=m=>m.host?"#dc2626":COLORS[(m.viewer.number-1)%COLORS.length];
function createLivePresentation(db,{checkToken}){
 const rooms=new Map(), clients=new Set(), revocations=new Map();
 const send=(m,b)=>{if(m?.ws.readyState===1){if(m.ws.bufferedAmount>512*1024){m.ws.close(1013,"slow connection");return}m.ws.send(JSON.stringify(b))}};
 const participants=r=>[...(r.host?[r.host]:[]),...[...r.viewers.values()].flatMap(v=>[...v.members])];
 const broadcast=(r,b)=>participants(r).forEach(m=>send(m,b));
 const state=r=>({type:"state",page:r.page,started:r.started,hostOnline:!!r.host,tools:r.tools,viewers:roster(r),marks:marksFor(r),inkEpoch:r.inkEpoch});
 const emitState=r=>broadcast(r,state(r));
 const notice=(r,event,number)=>send(r.host,{type:"notice",event,number,count:roster(r).length});
 function end(r,reason="ended",code=4421){
  if(r.closed)return;r.closed=true;rooms.delete(r.id);
  for(const m of participants(r)){send(m,{type:reason});m.ws.close(code,reason)}
  r.viewers.clear();r.marks=[];r.host=null;
 }
 async function info(id){
  const {rows:[p]}=await db.query("SELECT owner_id,expires_at,jsonb_array_length(snapshot->'pages') AS pages FROM app.presentation_shares WHERE id=$1 AND snapshot->>'livePresentation'='true' AND snapshot->>'kind' IS DISTINCT FROM 'mini-bi-collab-v1' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())",[id]);
  return p&&Number.isInteger(Number(p.pages))&&Number(p.pages)>0&&Number(p.pages)<=100?p:null;
 }
 async function hostOK(id,sessionHash,token,p){
  if(!checkToken("live-host:"+id+":"+sessionHash,token))return false;
  const {rows:[u]}=await db.query("SELECT user_id FROM app.sessions WHERE token_hash=$1 AND expires_at>now()",[sessionHash]);
  return !!u&&String(u.user_id)===String(p.owner_id);
 }
 function tokenOK(m){return checkToken(m.host?"live-host:"+m.room.id+":"+m.sessionHash:"live-view:"+m.room.id,m.token)}
 function disconnect(m){
  clients.delete(m);const r=m.room;if(!r||r.closed)return;
  if(m.host){if(r.host!==m)return;r.host=null;r.lastHost=Date.now();emitState(r)}
  else{const n=disconnectViewer(m);if(n!==null){broadcast(r,{type:"laser",number:n,point:null});broadcast(r,{type:"inkPreview",number:n,mark:null});notice(r,"left",n);emitState(r)}}
  m.room=null;
 }
 function accept(ws){
  if(clients.size>=240){ws.close(1013,"busy");return}
  const m={ws,room:null,joining:false,host:false,token:null,sessionHash:null,lastLaser:0,lastInk:0};
  clients.add(m);const timeout=setTimeout(()=>{if(!m.room)ws.close(4401,"authentication required")},7000);
  let start=Date.now(),messages=0;
  ws.on("error",()=>{});ws.on("close",()=>{clearTimeout(timeout);disconnect(m)});
  ws.on("message",async(raw,binary)=>{
   if(Date.now()-start>=1000){start=Date.now();messages=0}
   if(binary||++messages>30){ws.close(1008,"limit");return}
   let b;try{b=JSON.parse(raw.toString())}catch{ws.close(1008,"invalid");return}
   if(!b||typeof b!=="object"||Array.isArray(b)){ws.close(1008,"invalid");return}
   if(!m.room){
    if(m.joining||b?.type!=="join"||typeof b.id!=="string"||!ID.test(b.id)||typeof b.host!=="boolean"||typeof b.token!=="string"||(!b.host&&(typeof b.viewerId!=="string"||!ANON.test(b.viewerId)))||(b.host&&(typeof b.session!=="string"||!SESSION.test(b.session)))){ws.close(4401,"authentication required");return}
    m.joining=true;
    try{
     const sessionHash=b.host?hash(b.session):null;
     if(!checkToken(b.host?"live-host:"+b.id+":"+sessionHash:"live-view:"+b.id,b.token)){ws.close(4401,"authentication required");return}
     const p=await info(b.id);if(!p||revocations.has(b.id)){ws.close(4410,"link unavailable");return}
     if(b.host&&!await hostOK(b.id,sessionHash,b.token,p)){ws.close(4401,"authentication required");return}
     if(ws.readyState!==1)return;if(revocations.has(b.id)){ws.close(4410,"link unavailable");return}
     let r=rooms.get(b.id);if(!r){if(rooms.size>=MAX_ROOMS){ws.close(1013,"busy");return}r=makeRoom(b.id,p);rooms.set(b.id,r)}
     if(r.closed){ws.close(4410,"unavailable");return}
     m.host=b.host;m.token=b.token;m.sessionHash=sessionHash;m.room=r;
     if(m.host){const previous=r.host;r.host=m;r.started=true;r.lastHost=Date.now();previous?.ws.close(4422,"host replaced");send(m,{...state(r),type:"joined",host:true,number:0});}
     else{const joined=connectViewer(r,b.viewerId,m);if(!joined){m.room=null;ws.close(1013,"room full");return}
       send(m,{...state(r),type:"joined",host:false,number:joined.number});if(joined.event)notice(r,joined.event,joined.number)}
     clearTimeout(timeout);emitState(r);
    }catch{ws.close(1013,"unavailable")}
    return;
   }
   const r=m.room;
   if(r.closed||!tokenOK(m)||r.expiresAt&&Date.parse(r.expiresAt)<=Date.now()){ws.close(4410,"access ended");return}
   if(m.host&&r.host!==m){ws.close(4422,"host replaced");return}
   if(m.host&&b.type==="end"){end(r);return}
   if(m.host&&b.type==="page"&&safePage(b.page,r.pages)){r.page=b.page;emitState(r);return}
   if(m.host&&b.type==="tools"&&b.tools&&Object.keys(initialTools()).every(k=>typeof b.tools[k]==="boolean")){
    r.tools=Object.fromEntries(Object.keys(initialTools()).map(k=>[k,b.tools[k]]));if(!r.tools.hand)for(const v of r.viewers.values())v.hand=false;r.inkEpoch++;emitState(r);return
   }
   if(m.host&&b.type==="clear"){r.inkEpoch++;r.marks=b.all===true?[]:r.marks.filter(x=>x.page!==r.page);emitState(r);return}
   if(!r.host||!r.started)return;
   const n=m.host?0:m.viewer.number;
   if(b.type==="hand"&&!m.host&&r.tools.hand&&typeof b.up==="boolean"){if(m.viewer.hand!==b.up){m.viewer.hand=b.up;emitState(r)}return}
   if(b.type==="inkPreview"&&b.page===r.page&&(b.mark===null||validMark(b.mark)&&["pen","highlight"].includes(b.mark.kind)&&(m.host||r.tools.pen))){
    if(Date.now()-m.lastInk<90&&b.mark!==null)return;m.lastInk=Date.now();
    broadcast(r,{type:"inkPreview",number:n,page:r.page,mark:b.mark===null?null:{number:n,page:r.page,kind:b.mark.kind,color:memberColor(m),points:b.mark.points}});return
   }
   if(b.type==="annotation"&&b.page===r.page&&validMark(b)&&(m.host||r.tools[b.kind==="highlight"?"pen":b.kind])){
    if(r.marks.length>=MAX_MARKS){send(m,{type:"limit"});return}
    const mark={id:r.nextMark++,page:r.page,number:n,kind:b.kind,color:memberColor(m),points:b.points.map(p=>p.map(x=>Math.round(x*10000)/10000))};
    r.marks.push(mark);broadcast(r,{type:"annotation",mark});return;
   }
   if(b.type==="undo"&&(m.host||r.tools.pen||r.tools.mark)){
    const mark=r.marks.findLast(x=>x.page===r.page&&x.number===n);if(mark){r.marks=r.marks.filter(x=>x!==mark);emitState(r)}return
   }
   if(b.type==="laser"&&b.page===r.page&&(m.host||r.tools.laser)&&(b.point===null||validPoint(b.point))){
    if(Date.now()-m.lastLaser<65&&b.point!==null)return;m.lastLaser=Date.now();broadcast(r,{type:"laser",page:r.page,number:n,color:memberColor(m),point:b.point});return
   }
   // No snapshot writes, filter requests, source data, IDs or host actions are accepted from viewers.
  });
 }
 let ticking=false;
 async function tick(){
  if(ticking)return;ticking=true;
  try{for(const [id,at] of revocations)if(Date.now()-at>60000)revocations.delete(id);for(const r of [...rooms.values()]){
   if(r.closed)continue;
   if(r.expiresAt&&Date.parse(r.expiresAt)<=Date.now()){end(r,"revoked",4410);continue}
   if(!r.host&&Date.now()-r.lastHost>(r.started?120000:900000)){end(r);continue}
   try{const p=await info(r.id);if(!p){end(r,"revoked",4410);continue}
    const host=r.host;if(host&&!await hostOK(r.id,host.sessionHash,host.token,p)&&r.host===host)host.ws.close(4401,"session ended");
    for(const m of participants(r))if(!tokenOK(m))m.ws.close(4401,"session ended");
   }catch{end(r,"revoked",4410)}
  }}finally{ticking=false}
 }
 const timer=setInterval(tick,10000);timer.unref?.();
 let heartbeat=null;
 function attach(server,origins){
  const {WebSocketServer}=require("ws"),wss=new WebSocketServer({noServer:true,maxPayload:16384,perMessageDeflate:false});
  server.on("upgrade",(req,socket,head)=>{
   if(req.url!==PATH)return;
   if(!origins.includes(req.headers.origin)){socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");socket.destroy();return}
   wss.handleUpgrade(req,socket,head,ws=>{ws.alive=true;ws.on("pong",()=>ws.alive=true);accept(ws)});
  });
  heartbeat=setInterval(()=>{for(const m of clients){if(!m.ws.alive){m.ws.terminate();continue}m.ws.alive=false;m.ws.ping()}},20000);heartbeat.unref?.();
 }
 return {attach,revoke:id=>{revocations.set(id,Date.now());const r=rooms.get(id);if(r)end(r,"revoked",4410)},logout:tokenHash=>{for(const m of clients)if(m.host&&m.sessionHash===tokenHash)m.ws.close(4401,"session ended")},shutdown(){clearInterval(timer);clearInterval(heartbeat);for(const r of [...rooms.values()])end(r);for(const m of clients)m.ws.close(1012,"restart")}};
}
module.exports={createLivePresentation,makeRoom,connectViewer,disconnectViewer,roster,validMark,validPoint};
