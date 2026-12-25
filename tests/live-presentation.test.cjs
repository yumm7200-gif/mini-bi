const {test}=require("node:test"),assert=require("node:assert/strict"),http=require("node:http"),crypto=require("node:crypto"),fs=require("node:fs");
const {WebSocket}=require(require.resolve("ws",{paths:[require("node:path").resolve(__dirname,"../api")]}));
const {createLivePresentation,makeRoom,connectViewer,disconnectViewer,roster,validMark}=require("../api/live-presentation");
const id="a".repeat(48),other="b".repeat(48),session="1".repeat(64),sessionHash=crypto.createHash("sha256").update(session).digest("hex"),origin="https://mini-bi.test";
const tokenFor=(id,host)=>host?"live-host:"+id+":"+sessionHash:"live-view:"+id;
test("anonymous ID numbering is monotonic, tab-safe, and reused on rejoin without exposing keys",()=>{
 const r=makeRoom(id,{owner_id:"secret",pages:3}),a={},b={},c={},d={},anotherTab={};
 const x="1".repeat(32),y="2".repeat(32),z="3".repeat(32),w="4".repeat(32);
 assert.deepEqual(connectViewer(r,x,a),{number:1,event:"joined"});
 assert.deepEqual(connectViewer(r,y,b),{number:2,event:"joined"});
 assert.deepEqual(connectViewer(r,z,c),{number:3,event:"joined"});
 assert.deepEqual(connectViewer(r,y,anotherTab),{number:2,event:null});
 assert.equal(disconnectViewer(b),null);assert.equal(disconnectViewer(anotherTab),2);
 assert.deepEqual(roster(r).map(v=>v.number),[1,3]);
 assert.deepEqual(connectViewer(r,w,d),{number:4,event:"joined"});
 assert.deepEqual(connectViewer(r,y,b),{number:2,event:"returned"});
 assert.deepEqual(roster(r).map(v=>v.number),[1,2,3,4]);assert(!JSON.stringify(roster(r)).includes(y));
 assert(!validMark(undefined));assert(!validMark({kind:"pen",points:[[2,0]]}));assert(!validMark({kind:"mark",points:[[0,0],[1,1]]}));assert(validMark({kind:"highlight",points:[[.1,.2],[.3,.4]]}));
});
test("real WebSockets enforce host permissions, rejoin numbers, page sync, ephemeral ink, hand, room end and revoke",{timeout:15000},async()=>{
 let revoked=false,reads=0;
 const db={async query(q,args){reads++;assert(!/^(INSERT|UPDATE|DELETE)/.test(q));if(q.startsWith("SELECT owner_id"))return {rows:revoked?[]:[{owner_id:"secret-owner",pages:3,expires_at:null}]};if(q.startsWith("SELECT user_id"))return {rows:args[0]===sessionHash?[{user_id:"secret-owner"}]:[]};throw Error(q)}};
 const room=createLivePresentation(db,{checkToken:(scope,t)=>scope===t}),server=http.createServer();room.attach(server,[origin]);await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const sockets=[];
 async function join({host=false,key="1".repeat(32),roomId=id,token=tokenFor(roomId,host)}={}){
  const ws=new WebSocket("ws://127.0.0.1:"+server.address().port+"/api/live-presentation",{origin});sockets.push(ws);
  const inbox=[],waiters=[];let closeCode=null;const closed=new Promise(r=>ws.on("close",c=>{closeCode=c;r(c)}));ws.on("message",raw=>{const m=JSON.parse(raw);inbox.push(m);for(const w of [...waiters])if(w.test(m)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(m)}});
  const wait=(type,p=()=>true)=>{const match=inbox.find(x=>x.type===type&&p(x));if(match)return Promise.resolve(match);return new Promise((resolve,reject)=>{const w={test:m=>m.type===type&&p(m),resolve,timer:setTimeout(()=>reject(Error("Missing "+type)),3000)};waiters.push(w)})};
  await new Promise((resolve,reject)=>{ws.once("open",resolve);ws.once("error",reject)});
  ws.send(JSON.stringify({type:"join",id:roomId,host,token,...(host?{session}:{viewerId:key})}));
  return {ws,inbox,wait,closed,send:b=>ws.send(JSON.stringify(b))};
 }
 try{
  const denied=await join({host:true,token:tokenFor(id,false)});assert.equal(await denied.closed,4401);
  const h=await join({host:true});assert.equal((await h.wait("joined")).host,true);
  const a=await join({key:"1".repeat(32)}),b=await join({key:"2".repeat(32)}),c=await join({key:"3".repeat(32)});
  assert.equal((await a.wait("joined")).number,1);assert.equal((await b.wait("joined")).number,2);assert.equal((await c.wait("joined")).number,3);
  await h.wait("state",m=>m.viewers.length===3);
  b.ws.close();await b.closed;await h.wait("notice",m=>m.event==="left"&&m.number===2);await h.wait("state",m=>m.viewers.map(v=>v.number).join()==="1,3");
  const d=await join({key:"4".repeat(32)});assert.equal((await d.wait("joined")).number,4);
  const back=await join({key:"2".repeat(32)});assert.equal((await back.wait("joined")).number,2);await h.wait("notice",m=>m.event==="returned"&&m.number===2);
  const foreign=await join({roomId:other,key:"2".repeat(32)});assert.equal((await foreign.wait("joined")).number,1);const malformed=await join({roomId:other,key:"3".repeat(32)});await malformed.wait("joined");malformed.ws.send("null");assert.equal(await malformed.closed,1008);
  a.send({type:"page",page:2});h.send({type:"page",page:1});await c.wait("state",m=>m.page===1);assert(!foreign.inbox.some(m=>m.page===1));
  a.send({type:"hand",up:true});await h.wait("state",m=>m.viewers.some(v=>v.number===1&&v.hand));
  a.send({type:"inkPreview",page:1,mark:{kind:"pen",points:[[.1,.2]]}});await h.wait("inkPreview",m=>m.number===1&&m.mark?.kind==="pen");
  a.send({type:"annotation",page:1,kind:"mark",points:[[.2,.3]],number:99,color:"#000000"});const marked=await h.wait("annotation",m=>m.mark.kind==="mark");assert.equal(marked.mark.number,1);assert.notEqual(marked.mark.color,"#000000");
  h.send({type:"tools",tools:{pen:false,mark:false,laser:false,hand:false}});await a.wait("state",m=>m.tools.mark===false);
  const baseline=h.inbox.filter(m=>m.type==="annotation").length;a.send({type:"annotation",page:1,kind:"mark",points:[[.4,.3]]});a.send({type:"end"});a.send({type:"clear",all:true});await new Promise(r=>setTimeout(r,80));assert.equal(h.inbox.filter(m=>m.type==="annotation").length,baseline);assert.equal(h.ws.readyState,WebSocket.OPEN);
  const reconnect=await join({key:"5".repeat(32)});const st=await reconnect.wait("joined");assert.equal(st.page,1);assert.equal(st.marks.length,1);
  h.send({type:"clear",all:true});await h.wait("state",m=>m.page===1&&m.marks.length===0);
  const serialized=JSON.stringify(h.inbox);assert(!serialized.includes(session));assert(!serialized.includes("secret-owner"));assert(!serialized.includes("2".repeat(32)));
  h.send({type:"end"});assert.equal(await h.closed,4421);assert.equal(await a.closed,4421);assert.equal(foreign.ws.readyState,WebSocket.OPEN);
  const restarted=await join({host:true});assert.equal((await restarted.wait("joined")).page,0);const newViewer=await join({key:"2".repeat(32)});assert.equal((await newViewer.wait("joined")).number,1);
  revoked=true;room.revoke(id);assert.equal(await newViewer.closed,4410);assert.equal(await restarted.closed,4410);assert(reads>0);
 }finally{room.shutdown();for(const ws of sockets)ws.terminate();await new Promise(r=>server.close(r))}
});
test("live UI is opt-in and viewer page navigation stays controlled by host",()=>{
 const html=fs.readFileSync("frontend/view.html","utf8"),ui=fs.readFileSync("frontend/js/share-view.js","utf8"),share=fs.readFileSync("frontend/js/share.js","utf8"),live=fs.readFileSync("frontend/js/live-presentation.js","utf8");
 assert(html.includes("/js/live-presentation.js?v=live-room-1"));assert(share.includes("input.livePresentation=true"));assert(share.includes("link+\"?host=1\""));
 assert(ui.includes("if(liveRoom){liveRoom.next(next);return}"));assert(live.includes("if(host)send({type:\"page\",page:i})"));assert(live.includes('const key="mini-bi-live-viewer:"+id'));
 assert(!live.includes("mbUser"));assert(fs.readFileSync("frontend/_headers","utf8").includes("connect-src https://mini-bi.onrender.com wss://mini-bi.onrender.com"));
});
test("viewer toolbar sends normalized mark coordinates and reuses anonymous browser identity",()=>{
 const vm=require("node:vm");
 class N{
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.clientWidth=1280;this.clientHeight=720}
  append(...items){for(const n of items){n.parent=this;this.children.push(n)}}replaceChildren(...items){this.children=[];this.append(...items)}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this)}
  setAttribute(k,v){this.attrs[k]=String(v)}querySelectorAll(t){return this.children.filter(n=>n.tag===t)}
  addEventListener(){}removeEventListener(){}getBoundingClientRect(){return {left:100,top:100,width:640,height:360}}
 }
 const sockets=[],store=new Map(),window={},stage=new N("stage"),controls=new N("controls"),status=new N("status"),toast=new N("toast");
 class Socket{constructor(){this.readyState=1;this.sent=[];sockets.push(this)}send(t){this.sent.push(JSON.parse(t))}close(){this.readyState=3}receive(m){this.onmessage({data:JSON.stringify(m)})}}
 const sandbox={window,location:{search:""},URLSearchParams,WebSocket:Socket,crypto:crypto.webcrypto,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},document:{createElement:t=>new N(t),createElementNS:(_,t)=>new N(t)},setTimeout:()=>1,clearTimeout(){}};
 vm.runInNewContext(fs.readFileSync("frontend/js/live-presentation.js","utf8"),sandbox);
 let page=0;const opts={id,token:"viewer-token",stage:()=>stage,page:()=>page,setPage:p=>{page=p},controls,status,toast,onEnd(){},onRevoked(){}};
 const client=window.BILivePresentation.start(opts),ws=sockets[0];ws.onopen();const anon=ws.sent[0].viewerId;assert.match(anon,/^[a-f0-9]{32}$/);assert.equal(ws.sent[0].session,undefined);
 ws.receive({type:"joined",number:2,page:0,hostOnline:true,started:true,viewers:[{number:2,hand:false}],marks:[],tools:{pen:true,mark:true,laser:true,hand:true},inkEpoch:0});
 client.mount();const mark=controls.children[0].children.find(n=>n.title==="มาร์กจุด");assert.equal(mark.disabled,false);mark.onclick();
 stage.children.at(-1).onpointerdown({button:0,clientX:260,clientY:190,pointerId:1,preventDefault(){},stopPropagation(){}});
 const sent=ws.sent.at(-1);assert.equal(sent.type,"annotation");assert.equal(sent.kind,"mark");assert.equal(sent.points[0][0],.25);assert.equal(sent.points[0][1],.25);
 client.next(2);assert.equal(ws.sent.at(-1).type,"annotation");
 ws.receive({type:"state",page:1,hostOnline:true,started:true,viewers:[{number:2,hand:false}],marks:[],tools:{pen:false,mark:false,laser:false,hand:true},inkEpoch:1});
 assert.equal(page,1);assert(mark.disabled);client.close();
 const second=window.BILivePresentation.start(opts);sockets[1].onopen();assert.equal(sockets[1].sent[0].viewerId,anon);second.close();
});
