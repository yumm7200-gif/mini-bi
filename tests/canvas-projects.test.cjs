const assert=require("node:assert/strict"),fs=require("node:fs"),{test}=require("node:test");
const read=p=>fs.readFileSync(p,"utf8");
test("nested Canvas project route uses absolute assets and never hydrates personal files",()=>{
  const html=read("frontend/index.html");
  assert(html.includes('src="/js/canvas-projects.js"'));
  assert(!/<(?:script|link)[^>]+(?:src|href)="(?:js|css)\//.test(html));
  for(const path of ["frontend/js/cloud.js","frontend/js/core.js","frontend/js/model-dax.js","frontend/js/canvas-extra.js"])assert(read(path).includes('"/canvas/project"'));
  assert(read("frontend/login.html").includes("'/canvas/project?id='"));
});
test("named editor supports owner share, authenticated download and separate import",()=>{
  const canvas=read("frontend/js/canvas.js"),share=read("frontend/js/share.js"),editor=read("frontend/js/collab.js"),lib=read("frontend/js/canvas-projects.js"),auth=read("api/auth.js");
  assert(canvas.includes('projectId:window.canvasProjectId'));
  assert(canvas.includes('"Open file"'));
  assert(editor.includes('download:true'));assert(editor.includes('fileRevision'));
  assert(share.includes('input.projectId=projectId'));
  assert(lib.includes('accept:".minibi,.json,application/json"'));
  assert(lib.includes('await create(d,'));
  assert(auth.includes('req.params.name.startsWith(PROJECT_PREFIX)'));
});

test("welcome has one file picker and dispatches both data and project files from picker and drop",async()=>{
  const vm=require("node:vm"),html=read("frontend/index.html");
  assert(html.includes('id="wfileinput" accept=".csv,.xlsx,.xls,.minibi,.json"'));
  assert(!html.includes('id="wimport"'));
  assert(html.includes('id="wfile"'));
  const events=[],nodes={};
  for(const id of ["welcome","wdrop","wopen","wmsg","wfileinput","wfile","file","wdbload","dbload"])nodes[id]={click(){events.push(id)},classList:{add(){},remove(){}},contains(){return false},files:[]};
  nodes.file.onchange=async e=>events.push("data:"+e.target.files[0].name);
  const window={importCanvasProjectFile:async f=>events.push("project:"+f.name),openMySheets:()=>events.push("cloud")};
  vm.runInNewContext(read("frontend/js/welcome.js"),{$:id=>nodes[id],window});
  nodes.wfile.onclick();assert.deepEqual(events,["wfileinput"]);
  for(const name of ["sales.CSV","book.xlsx","legacy.xls","slides.minibi","export.JSON"]){
    nodes.wfileinput.files=[{name}];await nodes.wfileinput.onchange();
  }
  const drop=name=>nodes.wdrop.ondrop({preventDefault(){},dataTransfer:{files:[{name}]}});
  await drop("more.csv");await drop("team.minibi");await drop("unsupported.pdf");
  nodes.wopen.onclick();
  assert.deepEqual(events,["wfileinput","data:sales.CSV","data:book.xlsx","data:legacy.xls","project:slides.minibi","project:export.JSON","data:more.csv","project:team.minibi","cloud"]);
  assert.match(nodes.wmsg.textContent,/รองรับไฟล์/);
  assert(!read("frontend/js/canvas-projects.js").includes('button("Open file","open",window.openCanvasProjectFile)'));
});

test("project library shows empty state only after successful loading, and sorts/filter existing projects",async()=>{
  const vm=require("node:vm");
  function mockNode(tag){
    return {tag,children:[],attrs:{},hidden:false,value:"",classList:{add(){}},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},setAttribute(k,v){this.attrs[k]=v},addEventListener(){},remove(){}};
  }
  const makePage=async(projects,fail=false)=>{
    const nodes={welcome:mockNode("section"),app:mockNode("div"),rgroups:mockNode("div"),tabs:mockNode("div")},document={createElement:mockNode,createElementNS:(_,tag)=>mockNode(tag),getElementById:id=>nodes[id],documentElement:mockNode("html"),body:mockNode("body")};
    const window={},context={document,window,localStorage:{getItem:()=>"session"},location:{pathname:"/canvas/project",search:"",assign(){}},URLSearchParams,addEventListener(){},fetch:async()=>({ok:!fail,json:async()=>fail?{message:"Network error"}:{projects}})};
    vm.runInNewContext(read("frontend/js/canvas-projects.js"),context);
    const find=pred=>{const queue=[nodes.welcome];while(queue.length){const x=queue.shift();if(pred(x))return x;queue.push(...(x.children||[]))}};
    const empty=find(n=>n.className==="cp-empty"),status=find(n=>n.className==="cp-status");
    assert.equal(empty.hidden,true);assert.match(status.textContent,/กำลังโหลด/);
    await new Promise(resolve=>setImmediate(resolve));
    return {find,empty,status};
  };
  const empty=await makePage([]);assert.equal(empty.empty.hidden,false);assert.equal(empty.status.hidden,true);
  const failed=await makePage([],true);assert.equal(failed.empty.hidden,true);assert.equal(failed.status.textContent,"Network error");
  const page=await makePage([{id:"a",title:"Beta",updatedAt:"2026-01-01",pages:1},{id:"b",title:"Alpha",updatedAt:"2026-02-01",pages:2}]);
  const grid=page.find(n=>n.className==="cp-grid"),sort=page.find(n=>n.tag==="select"),search=page.find(n=>n.type==="search");
  const names=()=>grid.children.map(n=>n.children.find(c=>c.tag==="strong").textContent);
  assert.deepEqual(names(),["Alpha","Beta"]);sort.value="oldest";sort.onchange();assert.deepEqual(names(),["Beta","Alpha"]);
  sort.value="name";sort.onchange();assert.deepEqual(names(),["Alpha","Beta"]);
  search.value="beta";search.oninput();assert.deepEqual(names(),["Beta"]);
  search.value="missing";search.oninput();assert.equal(grid.children.length,0);assert.equal(page.empty.hidden,true);assert.match(page.status.textContent,/ไม่พบ/);
});
