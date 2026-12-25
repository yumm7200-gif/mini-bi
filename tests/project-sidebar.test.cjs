const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const read=p=>fs.readFileSync(p,"utf8"),canvas=read("frontend/js/canvas.js"),views=read("frontend/js/model-dax.js"),workspace=read("frontend/js/project-workspace.js"),css=read("frontend/css/canvas-ribbon.css");
const projectId="a".repeat(48);
const tab=label=>({dataset:{mobileLabel:label},setAttribute(k,v){this[k]=v}});
test("authenticated Canvas owner gets navigation even with zero source files; guest gets scoped navigation",()=>{
 const snippet=canvas.slice(canvas.indexOf("window.openCollabCanvas="),canvas.indexOf("window.collabFiles="));
 for(const owner of [true,false])for(const files of [[],[{name:"sales.csv"}]]){
  const nodes=Object.fromEntries(["app","welcome","report","canvasview","tabs","rgroups"].map(k=>[k,{hidden:true}]));
  nodes.tabs.children=["Report","Table","Canvas","Model","DAX","TMDL"].map(tab);
  const classes=[],window={canvasProjectOwner:owner,mountProjectFiles:()=>{}};
  const context={window,$:k=>nodes[k],document:{documentElement:{classList:{add:k=>classes.push(k)}}},collab:false,current:"",raw:[],specs:[],cvFiles:[],name:"",cv:null,S:null,M:new Set(),normalizeCanvasDoc:d=>d,resetHistory(){},stage:()=>true,ui(){},render(){},sessionStorage:{getItem:()=>null},JSON};
  vm.runInNewContext(snippet,context);window.openCollabCanvas({pages:[{items:[]}]},files);
  assert.equal(nodes.tabs.hidden,false);assert.equal(nodes.app.hidden,false);
  assert.equal(classes.includes("bi-project-owner"),owner);
  assert.equal(classes.includes("bi-project-guest"),!owner);
  assert.deepEqual(nodes.tabs.children.map(t=>t["aria-pressed"]),["false","false","true","false","false","false"]);
 }
 assert.match(css,/html\.bi-collab:not\(\.bi-project-owner\):not\(\.bi-project-guest\) #tabs/);
});
function routeContext({owner=false,scoped=false,current="",pathname="/report"}={}){
 const calls=[],nodes={app:{hidden:false},tabs:{children:["Report","Table","Canvas"].map(tab)},report:{},dataview:{},canvasview:{}};
 const window={canvasProjectOwner:owner,biProjectWorkspace:scoped,openProjectWorkspaceView:slug=>calls.push(["project",slug]),openWorkspaceCanvas:()=>calls.push(["canvas"])};
 const VIEWS=[["report",null,null,()=>calls.push(["render","report"]),"report","Report"],["dataview",null,null,()=>calls.push(["render","table"]),"table","Table"],["canvasview",null,null,()=>calls.push(["render","canvas"]),"canvas","Canvas"]];
 const source=views.slice(views.indexOf("const openView="),views.indexOf('$("tabs").append(...VIEWS'));
 vm.runInNewContext(source,{VIEWS,window,location:{pathname},current,$:k=>nodes[k],setRoute:slug=>calls.push(["route",slug])});
 return {window,nodes,calls};
}
test("owner sidebar uses project navigation, never legacy route/render",()=>{
 const c=routeContext({owner:true,pathname:"/canvas/project"});
 c.window.openView("report");c.window.openView("dataview");c.window.openView("canvasview");
 assert.deepEqual(c.calls,[["project","report"],["project","table"]]);
});
test("empty Report/Table preserves selected tab without rendering or creating files; data-filled and legacy routes still render",()=>{
 const c=routeContext({scoped:true});c.window.openView("dataview");assert.deepEqual(c.calls,[["route","table"]]);assert.equal(c.nodes.tabs.children[1]["aria-pressed"],true);
 c.window.openView("canvasview");assert.deepEqual(c.calls,[["route","table"],["canvas"]]);
 for(const c of [routeContext({scoped:true,current:"sales.csv"}),routeContext()]){c.window.openView("report");assert.deepEqual(c.calls,[["render","report"],["route","report"]])}
});
test("owner project navigation saves Canvas before leaving and never loses the project ID",async()=>{
 const events=[],window={flushProjectCollab:async()=>events.push("flush")};
 const context={window,location:{pathname:"/canvas/project",search:"?id="+projectId,assign:u=>events.push(u)},URLSearchParams,localStorage:{getItem:()=>null},BIDialog:{alert:e=>events.push(e)}};
 vm.runInNewContext(workspace,context);
 await window.openProjectWorkspaceView("table");assert.deepEqual(events,["flush","/table?project="+projectId]);
 window.flushProjectCollab=async()=>{throw Error("not saved")};await window.openProjectWorkspaceView("report");
 assert.deepEqual(events,["flush","/table?project="+projectId,"not saved"]);
 window.openProjectWorkspaceView("other");assert.equal(events.length,3);
});
