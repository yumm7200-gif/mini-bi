const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const source=fs.readFileSync("frontend/js/project-workspace.js","utf8"),id="a".repeat(48);
const {updateWorkspaceFiles}=require("../api/shares");
test("workspace file updates are isolated and non-destructive",()=>{
 const a={name:"a.csv",rows:[{n:1}]},b={name:"b.csv",rows:[{n:2}]},updated={...a,specs:[{chartId:"one"}]};
 assert.deepEqual(updateWorkspaceFiles([a,b],{action:"put",files:[updated]}),[updated,b]);
 assert.deepEqual(updateWorkspaceFiles([a,b],{action:"remove",name:a.name}),[b]);
 assert.equal(updateWorkspaceFiles([a,b],{action:"remove",name:"missing"}),null);
 assert.equal(updateWorkspaceFiles([a,b],{action:"put",files:[a,a]}),null);
 assert.equal(a.specs,undefined);
});
function mock(){
 const nodes={},requests=[],window={biProjectWorkspace:true,finishProjectOpening(){window.opened=true}},loc={pathname:"/report",search:"?project="+id,assign(){}};
 const node=tag=>({tag,children:[],namespaceURI:"svg",append(...n){this.children.push(...n)},prepend(...n){this.children.unshift(...n)},replaceChildren(...n){this.children=n},setAttribute(k,v){this[k]=v},querySelector(t){return this.children.find(n=>n.tag===t)},classList:{add(){},remove(){}},hidden:false});
 for(const id of ["rgroups","welcome","app"])nodes[id]=node(id);
 const document={documentElement:{classList:{add(){},remove(){}}},createElement:node,createElementNS:(ns,tag)=>node(tag)};
 let rev=0,token="owner",reject=false,stored=[{name:"sales.csv",rows:[{n:10}]}];
 const context={window,document,location:loc,URLSearchParams,localStorage:{getItem:k=>k==="mbToken"?token:k==="mbUser"?"u":null,setItem(){}},$:id=>nodes[id],current:"",raw:[],specs:[],timer:null,clearTimeout(){},addEventListener(){},fetch:async(url,o)=>{
   requests.push({url,body:o.body&&JSON.parse(o.body)});
   if(o.method==="GET")return {ok:true,json:async()=>({title:"My project",files:stored,revision:rev,pinned:false})};
   if(reject)return {ok:false,status:409,json:async()=>({message:"conflict"})};
   const body=JSON.parse(o.body);assert.equal(body.revision,rev);stored=updateWorkspaceFiles(stored,body);return {ok:true,json:async()=>({revision:++rev})};
 },load:async(rows,name)=>{context.current=name;context.raw=rows},save:async()=>true,BIDialog:{alert:async()=>{},confirm:async()=>true}};
 vm.runInNewContext(source,context);
 return {window,context,nodes,requests,conflict:()=>reject=true,logout:()=>token="other"};
}
test("Report opens only project files, commits changed file with revision, rejects stale save and changed account",async()=>{
 const c=mock();await new Promise(r=>setImmediate(r));assert(c.window.opened);assert.equal(c.context.current,"sales.csv");
 const store=c.window.projectFileStore;
 const all=await store("readonly",o=>o.getAll());assert.equal(all[0].name,"sales.csv");
 await store("readwrite",o=>o.put({...all[0],time:123}));assert.equal(c.requests.length,1); // time alone no write
 await store("readwrite",o=>o.put({...all[0],specs:[{chartId:"x"}]}));assert.equal(c.requests[1].body.revision,0);
 c.conflict();await assert.rejects(store("readwrite",o=>o.put({...all[0],specs:[{chartId:"y"}]})),/conflict/);
 assert.equal((await store("readonly",o=>o.get("sales.csv"))).specs[0].chartId,"x");
 c.logout();await assert.rejects(store("readonly",o=>o.getAll()),/บัญชีเปลี่ยน/);
});
