const {test}=require("node:test"),assert=require("node:assert/strict"),http=require("node:http"),crypto=require("node:crypto");
const {WebSocket}=require(require.resolve("ws",{paths:[require("node:path").resolve(__dirname,"../api")]}));
const {createLiveCollab,makeRoom,roomUpdate,chain,memberScope,SAVE_MS}=require("../api/live-collab");
const {validCollabDoc,changedObjects,jsonbMutation}=require("../api/shares");
const delta=require("../api/collab-delta");
const doc={size:[1280,720],cur:0,pages:[{items:[{t:"text",id:"a",text:"old"},{t:"rect",id:"b",x:0}]}]};
const project="a".repeat(48),share="b".repeat(48),cid="c".repeat(32),ownerSession="1".repeat(64),guestSession="2".repeat(64),origin="https://mini-bi.test";
const hash=s=>crypto.createHash("sha256").update(s).digest("hex");
test("live room separates selection from active locks and produces revision deltas",()=>{
 const room=makeRoom({doc,revision:1,files:[]},"room"),a={selected:[],focus:[]},b={selected:[],focus:[]};room.members.add(a);room.members.add(b);
 roomUpdate(room,a,{selected:[],focus:["a"],revision:1},validCollabDoc,changedObjects);
 assert.deepEqual(a.focus,["a"]);assert.deepEqual(a.selected,[]);
 const next=structuredClone(doc);next.pages[0].items[0].text="new";
 assert.equal(roomUpdate(room,b,{revision:1,delta:delta.diff(doc,next)},validCollabDoc,changedObjects).acceptedDelta,true);
 assert.equal(room.revision,2);assert.equal(room.savedRevision,1);assert.equal(room.pending,true);
 assert.equal(chain(room,1).length,1);
 roomUpdate(room,a,{selected:["b"],focus:["b"],revision:2},validCollabDoc,changedObjects);
 const other=structuredClone(next);other.pages[0].items[1].x=9;
 assert.equal(roomUpdate(room,b,{revision:2,delta:delta.diff(next,other)},validCollabDoc,changedObjects).reason,"locked");
 assert.equal(roomUpdate(room,b,{revision:1,delta:delta.diff(doc,next)},validCollabDoc,changedObjects).reason,"version");
 assert.equal(room.revision,2);
});
test("two authorized WebSocket clients see live delta, active frame and a single 10s database save; revocation closes only guest", {timeout:25000}, async()=>{
 let stored={kind:"project",doc:structuredClone(doc),files:[],revision:1},writes=0,revoked=false;
 const db={async query(sql,args){
   if(sql.startsWith("SELECT s.user_id")){const user=args[0]===hash(ownerSession)?{user_id:"owner",username:"owner"}:args[0]===hash(guestSession)?{user_id:"guest",username:"collaborator"}:null;return {rows:user?[user]:[]}}
   if(sql.startsWith("SELECT owner_id"))return {rows:revoked?[]:[{owner_id:"owner",project_id:project,expires_at:null}]};
   if(sql.startsWith("SELECT data FROM")){assert.equal(args[0],"owner");assert.equal(args[1],"prefix:"+project);return {rows:[{data:structuredClone(stored)}]}}
   if(sql.startsWith("UPDATE app.projects")){assert.equal(args[2],stored.revision);writes++;for(let i=3;i<args.length;i+=2){const path=args[i],value=JSON.parse(args[i+1]);let at=stored;for(const k of path.slice(0,-1))at=at[k];at[path.at(-1)]=value}return {rows:[{name:"ok"}]}}
   throw Error(sql)
 }};
 const live=createLiveCollab(db,{checkToken:(scope,t)=>scope===t,validCollabDoc,changedObjects,jsonbMutation,projectPrefix:"prefix:",projectKind:"project"});
 const server=http.createServer();live.attach(server,[origin]);await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const sockets=[],connect=async(owner,session,id,token=true,originOverride=origin)=>{
   const ws=new WebSocket("ws://127.0.0.1:"+server.address().port+"/api/live-collab",{origin:originOverride});sockets.push(ws);const inbox=[],waiters=[];
   ws.on("message",data=>{const m=JSON.parse(data.toString());inbox.push(m);for(const w of [...waiters])if(w.test(m)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(m)}});
   const wait=(type,fn=()=>true)=>{const match=inbox.find(x=>x.type===type&&fn(x));if(match)return Promise.resolve(match);return new Promise((resolve,reject)=>{const w={test:x=>x.type===type&&fn(x),resolve,timer:setTimeout(()=>reject(Error("Missing "+type)),15000)};waiters.push(w)})};
   await new Promise((resolve,reject)=>{ws.once("open",resolve);ws.once("error",reject)});
   ws.send(JSON.stringify({type:"join",owner,id,session,clientId:cid,token:token?memberScope(owner,id,hash(session),cid):"bad"}));
   return {ws,wait,send:b=>ws.send(JSON.stringify({type:"sync",...b}))};
 };
 try{
   const a=await connect(true,ownerSession,project),joined=await a.wait("joined");assert.equal(joined.revision,1);assert.deepEqual(joined.self,{name:"owner",color:"#2563eb",owner:true,view:"canvas",page:0});
   const b=await connect(false,guestSession,share);const guestJoined=await b.wait("joined");assert.equal(guestJoined.self.name,"collaborator");assert.equal(guestJoined.self.owner,false);assert.notEqual(guestJoined.self.color,joined.self.color);
   b.send({requestId:99,revision:1,selected:[],focus:[],view:"table",page:0});
   const roster=await a.wait("presence",m=>m.peers.some(p=>p.view==="table"));assert.equal(roster.peers[0].name,"collaborator");assert.equal(roster.peers[0].page,0);assert.equal(writes,0);assert.deepEqual(Object.keys(roster.peers[0]).sort(),["active","color","name","owner","page","preview","selected","view"]);
   b.send({requestId:1,revision:1,selected:["a"],focus:["a"],view:"canvas",page:0});
   const selected=await a.wait("presence",m=>m.locked.includes("a"));assert.equal(selected.peers[0].name,"collaborator");assert.deepEqual(selected.peers[0].selected,["a"]);assert(!JSON.stringify(selected).includes(guestSession));
   b.ws.send(JSON.stringify({type:"preview",positions:[{id:"a",x:42,y:20,w:100,h:50},{id:"b",x:1,y:1,w:10,h:10}]}));
   const ghost=await a.wait("presence",m=>m.peers.some(p=>p.preview?.length));
   assert.deepEqual(ghost.peers[0].preview,[{id:"a",x:42,y:20,w:100,h:50}]);assert.equal(writes,0);
   const next=structuredClone(doc);next.pages[0].items[0].text="live";
   b.send({requestId:2,revision:1,selected:["a"],focus:["a"],delta:delta.diff(doc,next)});
   const ack=await b.wait("reply",m=>m.requestId===2);assert.equal(ack.revision,2);assert.equal(ack.savedRevision,1);
   await a.wait("changed",m=>m.revision===2);a.send({requestId:3,revision:1,selected:[],focus:[]});
   const remote=await a.wait("reply",m=>m.requestId===3);assert.equal(delta.apply(doc,remote.deltas[0].delta).pages[0].items[0].text,"live");
   assert.equal(writes,0);assert.equal(SAVE_MS,10000);
   b.send({requestId:4,revision:2,selected:[],focus:["a"]});await b.wait("reply",m=>m.requestId===4);
   await a.wait("presence",m=>m.peers.some(p=>p.selected.includes("a"))&&!m.locked.includes("a"));
   await a.wait("saved",m=>m.savedRevision===2);assert.equal(stored.doc.pages[0].items[0].text,"live");assert.equal(writes,1);
   // An explicit save flushes without waiting for the next interval.
   const final=structuredClone(next);final.pages[0].items[1].x=44;
   a.send({requestId:5,revision:2,selected:[],focus:[],delta:delta.diff(next,final),flush:true});const saved=await a.wait("reply",m=>m.requestId===5);assert.equal(saved.savedRevision,3);assert.equal(writes,2);
   revoked=true;const closed=new Promise(r=>b.ws.once("close",r));live.revoke(share);assert.equal(await closed,4410);assert.equal(a.ws.readyState,WebSocket.OPEN);
   const invalid=await connect(false,guestSession,share,false);const denied=await new Promise(r=>invalid.ws.once("close",r));assert.equal(denied,4410);
 }finally{await live.shutdown();for(const ws of sockets)ws.terminate();await new Promise(r=>server.close(r))}
});
