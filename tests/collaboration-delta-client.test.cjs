const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const delta=require("../frontend/js/collab-delta"),source=fs.readFileSync("frontend/js/collab.js","utf8");
const base={size:[1280,720],cur:0,pages:[{items:[{t:"text",id:"a",text:"old"},{t:"rect",id:"b",x:20}]}]};
async function startClient(version){
 let doc=structuredClone(base),rev=1,clock=100000,serial=0,remote=null,editing=false;const requests=[],timers=new Map();
 const nodes={welcome:{},app:{},rgroups:{},tabs:{}},window={BICanvasDelta:delta,openCollabCanvas:d=>{doc=structuredClone(d)},collabDoc:()=>structuredClone(doc),collabApply:d=>{doc=structuredClone(d)},collabBusy:()=>editing,flushCanvas:async()=>{}};
 const document={getElementById:id=>nodes[id],documentElement:{classList:{add(){}}},addEventListener(){},querySelector:()=>null};
 class Clock extends Date{static now(){return clock}}
 const fetch=async(path,options)=>{
   if(!path.endsWith("/open")&&!path.endsWith("/sync"))return {ok:true,json:async()=>({requiresPassword:false})};
   if(path.endsWith("/open"))return {ok:true,json:async()=>({revision:1,doc:base,files:[],token:"session",online:1,...(version?{deltaVersion:1}:{})})};
   const b=JSON.parse(options.body);requests.push(b);let response={revision:rev,online:1};
   if(b.delta){rev++;response={...response,revision:rev,deltaVersion:1,acceptedDelta:true}}
   else if(b.doc){rev++;response.revision=rev}
   else if(remote){response={...response,revision:rev+1,deltaVersion:1,deltas:[{from:rev,to:rev+1,delta:remote}]};remote=null;rev++}
   return {ok:true,json:async()=>response};
 };
 const context={window,document,location:{pathname:"/collab",search:"?id="+"a".repeat(48)},URLSearchParams,localStorage:{getItem:k=>k==="mbToken"?"session":null},crypto:{getRandomValues:a=>a.fill(1)},fetch,Date:Clock,addEventListener(){},setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));
 return {requests,window,setEditing:v=>{editing=v},doc:()=>doc,edit(value){doc.pages[0].items[0].text=value;window.collabEdited()},advance:ms=>clock+=ms,setRemote:value=>{remote=value},async run(ms){const entry=[...timers.entries()].find(([,t])=>t.ms===ms);assert(entry);timers.delete(entry[0]);await entry[1].fn()}};
}
test("client negotiates delta, debounces for 600 ms, receives remote patch and preserves manual save",async()=>{
 const c=await startClient(true);c.edit("one");c.advance(300);c.edit("two");assert.equal(c.requests.length,0);c.advance(600);await c.run(600);
 assert.equal(c.requests.length,1);assert.equal(c.requests[0].doc,undefined);assert.equal(c.requests[0].delta.pages[0].items[0].change.set.text,"two");
 const after=structuredClone(c.doc());after.pages[0].items[1].x=99;c.setRemote(delta.diff(c.doc(),after));await c.run(1500);assert.equal(c.doc().pages[0].items[1].x,99);
 c.edit("manual");assert.equal(await c.window.saveProjectNow(),true);assert.equal(c.requests.at(-1).delta.pages[0].items[0].change.set.text,"manual");
});
test("old server keeps full-sync compatibility and manual save",async()=>{
 const c=await startClient(false);c.edit("old server");assert.equal(await c.window.saveProjectNow(),true);assert.equal(c.requests[0].delta,undefined);assert.equal(c.requests[0].doc.pages[0].items[0].text,"old server");
});

test("idle selection never locks a collaborator, edits lock only until saved",async()=>{
 const c=await startClient(true);c.window.collabSelection(["a"]);await c.run(160);assert.equal(c.requests.length,0);
 c.edit("changed");c.advance(600);await c.run(600);assert.deepEqual(c.requests[0].selected,["a"]);
 await c.run(1500);assert.deepEqual(c.requests.at(-1).selected,[]);
});
test("remote changes on a different object merge with pending local changes before sending",async()=>{
 const c=await startClient(true),remote=structuredClone(base);remote.pages[0].items[1].x=99;
 c.edit("queued");c.setRemote(delta.diff(base,remote));await c.run(1500);
 assert.equal(c.doc().pages[0].items[0].text,"queued");assert.equal(c.doc().pages[0].items[1].x,99);
 c.advance(600);await c.run(600);assert.equal(c.requests.at(-1).revision,2);
 assert.equal(c.requests.at(-1).delta.pages[0].items[0].change.set.text,"queued");
 assert.equal(c.doc().pages[0].items[1].x,99);
});

test("WebSocket negotiates live room, sends Delta Sync immediately, and distinguishes live ACK from durable save",async()=>{
 let doc=structuredClone(base),clock=100000,serial=0,ws,serverDoc=structuredClone(base),saved=structuredClone(base),rev=1,savedRev=1;const requests=[],http=[],timers=new Map();
 const nodes={welcome:{},app:{},rgroups:{},tabs:{}, "cv-collab-status":{textContent:""}},window={BICanvasDelta:delta,openCollabCanvas:d=>{doc=structuredClone(d)},collabDoc:()=>structuredClone(doc),collabApply:d=>{doc=structuredClone(d)},collabBusy:()=>false,flushCanvas:async()=>{}};
 const document={getElementById:id=>nodes[id],documentElement:{classList:{add(){}}},addEventListener(){},querySelector:()=>null};
 class Clock extends Date{static now(){return clock}}
 class FakeSocket{
   constructor(){ws=this;this.readyState=0;queueMicrotask(()=>{this.readyState=1;this.onopen()})}
   emit(m){this.onmessage({data:JSON.stringify(m)})}
   send(raw){const b=JSON.parse(raw);requests.push(b);queueMicrotask(()=>{
     if(b.type==="join"){this.emit({type:"joined",epoch:"room",doc:serverDoc,revision:rev,savedRevision:savedRev,files:[],online:2});return}
     let accepted=false;if(b.delta){serverDoc=delta.apply(serverDoc,b.delta);rev++;accepted=true}
     if(b.flush&&rev!==savedRev){const before=savedRev,p=delta.diff(saved,serverDoc);saved=serverDoc;savedRev=rev;this.emit({type:"saved",fromSavedRevision:before,savedRevision:savedRev,savedDelta:p})}
     this.emit({type:"reply",requestId:b.requestId,revision:rev,savedRevision:savedRev,deltaVersion:1,online:2,acceptedDelta:accepted});
   })}
   close(){this.readyState=3;this.onclose({code:1000})}
 }
 const fetch=async(path,options)=>{http.push(path);return {ok:true,json:async()=>path.endsWith("/open")?{doc:base,revision:1,token:"scope",files:[],deltaVersion:1,liveVersion:1}: {requiresPassword:false}}};
 const context={window,document,location:{pathname:"/collab",search:"?id="+"a".repeat(48)},URLSearchParams,localStorage:{getItem:k=>k==="mbToken"?"session":null},crypto:{getRandomValues:a=>a.fill(1)},fetch,WebSocket:FakeSocket,Date:Clock,addEventListener(){},setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));assert.equal(requests[0].type,"join");
 doc.pages[0].items[0].text="live edit";window.collabEdited();clock+=80;
 const send=[...timers.entries()].find(([,t])=>t.ms===80);assert(send);timers.delete(send[0]);await send[1].fn();await new Promise(r=>setImmediate(r));
 assert.equal(serverDoc.pages[0].items[0].text,"live edit");assert.equal(saved.pages[0].items[0].text,"old");assert.match(nodes["cv-collab-status"].textContent,/รอบันทึก/);
 assert.equal(await window.saveProjectNow(),true);assert.equal(saved.pages[0].items[0].text,"live edit");assert.match(nodes["cv-collab-status"].textContent,/บันทึกบนคลาวด์แล้ว/);
 assert.equal(http.filter(x=>x.endsWith("/sync")).length,0);
});
