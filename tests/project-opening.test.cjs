const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const bootstrap=fs.readFileSync("frontend/js/bootstrap.js","utf8"),collab=fs.readFileSync("frontend/js/collab.js","utf8"),html=fs.readFileSync("frontend/index.html","utf8"),css=fs.readFileSync("frontend/css/canvas-projects.css","utf8");
const id="a".repeat(48),doc={size:[1280,720],cur:0,pages:[{items:[]}]};
const tick=()=>new Promise(r=>setImmediate(r));

test("initial route marker precedes Welcome and keeps ordinary import routes unchanged",()=>{
  for(const [pathname,search,expected] of [["/canvas/project","?id="+id,"editor"],["/canvas/project","","library"],["/canvas/project","?id=","editor"],["/collab","?id="+id,"collab"],["/canvas","",""],["/report","","library"],["/report","?legacy=1",""],["/report","?project="+id,"editor"],["/table","?project="+id,"editor"]]){
    const classes=[],window={},root={dataset:{theme:"light"},classList:{add:c=>classes.push(c)}};
    vm.runInNewContext(bootstrap,{window,location:{pathname,search},document:{documentElement:root},localStorage:{getItem:()=>"dark"},URLSearchParams,setTimeout:()=>1,clearTimeout(){}});
    assert.equal(root.dataset.projectOpening||"",expected);
    assert.equal(root.dataset.theme,"dark");
    assert.equal(window.isCanvasCloudRoute,!!expected);
    if(expected){assert.deepEqual(classes,window.biProjectWorkspace?[]:["bi-collab"]);window.finishProjectOpening();assert.equal(root.dataset.projectOpening,undefined)}
  }
  assert(html.indexOf('/js/bootstrap.js')<html.indexOf('id="welcome"'));
  assert.match(css,/html\[data-project-opening\] #welcome\{display:none!important\}/);
  assert.match(css,/html\[data-project-opening\] #project-opening\{display:grid/);
});

function client({pathname="/canvas/project",search="?id="+id,session="session",meta={},rejectOpen=false}={}){
  const events=[],requests=[],nodes={};
  const node=tag=>({tag,children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},setAttribute(){}});
  for(const k of ["welcome","app","rgroups","tabs"])nodes[k]=node(k);
  let resolveOpen;
  const opened=new Promise(r=>{resolveOpen=r});
  const window={openCollabCanvas(d,files){events.push("canvas");assert.equal(d.pages.length,1);assert.equal(files.length,0);nodes.app.hidden=false;nodes.welcome.hidden=true},finishProjectOpening(){events.push("finish")},collabDoc:()=>doc,collabBusy:()=>false};
  const fetch=async(path,options)=>{requests.push({path,method:options.method});if(path.endsWith("/open")){await opened;return rejectOpen?{ok:false,status:404,json:async()=>({message:"ไม่พบโปรเจกต์"})}:{ok:true,json:async()=>({doc,files:[],revision:1,token:"session",title:"งานเดิม"})}}return {ok:true,json:async()=>meta}};
  const document={getElementById:k=>nodes[k],documentElement:{classList:{add(){}}},createElement:node,addEventListener(){},querySelector:()=>null};
  vm.runInNewContext(collab,{window,document,location:{pathname,search,replace:url=>events.push(url)},URLSearchParams,localStorage:{getItem:k=>k==="mbToken"?session:null},crypto:{getRandomValues:a=>a.fill(1)},fetch,addEventListener(){},setTimeout:()=>1,clearTimeout(){}});
  return {events,requests,nodes,resolveOpen};
}

test("owner loads project in one authenticated request, hides loader only after Canvas renders",async()=>{
  const c=client();await tick();assert.deepEqual(c.requests.map(r=>r.method),["POST"]);assert.match(c.requests[0].path,/canvas-projects\/a{48}\/open$/);
  assert.deepEqual(c.events,[]);c.resolveOpen();await tick();
  assert.deepEqual(c.events,["canvas","finish"]);assert.equal(c.nodes.welcome.hidden,true);
});

test("missing owner session, malformed ID and inaccessible project leave loader for proper gate",async()=>{
  for(const opts of [{session:null},{search:"?id="},{rejectOpen:true}]){
    const c=client(opts);c.resolveOpen();await tick();assert.deepEqual(c.events,["finish"]);
    assert.equal(c.nodes.welcome.hidden,false);assert.equal(c.nodes.welcome.children[0].children[0].tag,"h2");
  }
});

test("guest metadata still controls password and owner redirect",async()=>{
  const guest=client({pathname:"/collab",meta:{requiresPassword:true}});await tick();
  assert.deepEqual(guest.requests.map(r=>r.method),["GET"]);assert.deepEqual(guest.events,["finish"]);assert.equal(guest.nodes.welcome.children[0].children[0].textContent,"รหัสผ่านงานร่วมกัน");
  const owner=client({pathname:"/collab",meta:{ownerProjectId:id}});await tick();
  assert.deepEqual(owner.events,["/canvas/project?id="+id]);assert.deepEqual(owner.requests.map(r=>r.method),["GET"]);
});
