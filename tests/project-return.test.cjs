const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const read=p=>fs.readFileSync(p,"utf8"),library=read("frontend/js/canvas-projects.js"),bootstrap=read("frontend/js/bootstrap.js"),core=read("frontend/js/core.js"),collab=read("frontend/js/collab.js");
const id="a".repeat(48),other="b".repeat(48);
function back(search,remembered,user="alice"){
 const source=library.slice(library.indexOf("const returnTo="),library.indexOf("const editor="))+"\nresult=canvasBack();";
 const ctx={result:null,location:{search},path:"/canvas/project",idPattern:/^[a-f0-9]{48}$/,URLSearchParams,localStorage:{getItem:()=>user},sessionStorage:{getItem:()=>JSON.stringify(remembered)}};
 vm.runInNewContext(source,ctx);return ctx.result;
}
test("Back Canvas restores exact owner project rather than opening personal import route",()=>{
 assert.equal(back("?returnCanvas="+id,{user:"alice",id:other}),"/canvas/project?id="+id);
 assert.equal(back("",{user:"alice",id}),"/canvas/project?id="+id);
 assert.equal(back("?returnCanvas=legacy",{user:"alice",id}),"/canvas?from=projects");
 assert.equal(back("",{user:"bob",id}),"/canvas?from=projects");
 assert.equal(back("?returnCanvas=https://outside.example",null),"/canvas?from=projects");
 assert.match(collab,/location\.assign\(owner\?"\/canvas\/project\?returnCanvas="\+encodeURIComponent\(id\)/);
});
test("legacy return gets a loader before painting while retaining legacy cloud restore",()=>{
 const window={},root={dataset:{},classList:{add(){throw Error("legacy must not use collab styles")}}};
 vm.runInNewContext(bootstrap,{window,document:{documentElement:root},location:{pathname:"/canvas",search:"?from=projects"},URLSearchParams,localStorage:{getItem:()=>null},setTimeout:()=>1,clearTimeout(){}});
 assert.equal(window.biLegacyCanvasReturn,true);assert.equal(window.isCanvasCloudRoute,false);assert.equal(root.dataset.projectOpening,"legacy-canvas");window.finishProjectOpening();assert.equal(root.dataset.projectOpening,undefined);
});
test("return to empty or existing legacy Canvas waits for restore and editor, never shows import screen",async()=>{
 const slice=core.slice(core.indexOf('addEventListener("DOMContentLoaded",async()=>'),core.indexOf('$("export").onclick='));
 for(const withFile of [false,true]){
  let run,resolveRestore,resolveEditor;
  const events=[],nodes={app:{hidden:true},welcome:{hidden:false}},ready=new Promise(r=>resolveRestore=r),editor=new Promise(r=>resolveEditor=r);
  const window={biLegacyCanvasReturn:true,mbCloudReady:ready,getRoute:()=>"canvas",finishProjectOpening:()=>events.push("finish"),openView:async route=>{events.push(route);await editor}};
  vm.runInNewContext(slice,{window,location:{pathname:"/canvas"},current:"",localStorage:{getItem:()=>withFile?"old.csv":null},get:async()=>({name:"old.csv",rows:[{x:1}]}),load:async()=>{events.push("load");await editor},$:k=>nodes[k],addEventListener:(_,fn)=>run=fn,dispatchEvent:()=>events.push("resize"),Event:class{}});
  const p=run();assert.deepEqual(events,[]);resolveRestore();await new Promise(r=>setImmediate(r));
  assert.deepEqual(events,[withFile?"load":"canvas"]);if(!withFile)assert.equal(nodes.welcome.hidden,true);
  resolveEditor();await p;assert.deepEqual(events,[withFile?"load":"canvas","finish","resize"]);
 }
});
