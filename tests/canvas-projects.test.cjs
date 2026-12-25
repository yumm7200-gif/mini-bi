const assert=require("node:assert/strict"),fs=require("node:fs"),{test}=require("node:test");
const read=p=>fs.readFileSync(p,"utf8");
test("nested Canvas project route uses absolute assets and never hydrates personal files",()=>{
  const html=read("frontend/index.html");
  assert.match(html,/src="\/js\/canvas-projects\.js(?:\?[^"]*)?"/);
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

test("save project modal supports cancel, validation, retry and continuation to edit sharing",async()=>{
  const vm=require("node:vm"),requests=[],redirects=[],nodes=[];
  let fail=true,flushes=0;
  function mockNode(tag){
    const listeners={};
    const n={tag,children:[],value:"",disabled:false,open:false,append(...children){this.children.push(...children)},setAttribute(){},focus(){},select(){},showModal(){this.open=true},close(){this.open=false;listeners.close?.()},remove(){this.removed=true},addEventListener(type,fn){listeners[type]=fn}};
    nodes.push(n);return n;
  }
  const document={createElement:mockNode,body:mockNode("body"),querySelector:()=>null},window={flushCanvas:async()=>{flushes++}};
  vm.runInNewContext(read("frontend/js/canvas-projects.js"),{document,window,localStorage:{getItem:()=>"session"},location:{pathname:"/canvas",search:"",assign:url=>redirects.push(url)},URLSearchParams,fetch:async(url,options)=>{requests.push(JSON.parse(options.body));return {ok:!fail,json:async()=>fail?{message:"บันทึกไม่สำเร็จ"}:{id:"a".repeat(48)}}}});
  const payload={doc:{pages:[{items:[]}]},files:[]};
  const find=pred=>nodes.findLast(pred);
  let result=window.createCanvasProject(payload,"เดิม",{share:true});
  assert.equal(find(n=>n.tag==="dialog").open,true);
  assert.equal(await window.createCanvasProject(payload,"อีกงาน"),false);
  find(n=>n.textContent==="ยกเลิก").onclick();
  assert.equal(await result,false);assert.equal(requests.length,0);assert.equal(flushes,0);
  result=window.createCanvasProject(payload,"เดิม",{share:true});
  const input=find(n=>n.id==="cp-project-title"),form=find(n=>n.tag==="form"),status=find(n=>n.role==="status"),dialog=find(n=>n.tag==="dialog");
  const submit=()=>form.onsubmit({preventDefault(){}});
  input.value="   ";await submit();assert.equal(requests.length,0);assert.match(status.textContent,/กรุณากรอกชื่อ/);
  input.value="  งานร่วมกัน  ";await submit();assert.equal(dialog.open,true);assert.equal(input.disabled,false);assert.equal(status.textContent,"บันทึกไม่สำเร็จ");assert.equal(redirects.length,0);
  fail=false;await submit();assert.equal(await result,true);assert.equal(dialog.open,false);assert.equal(requests[1].title,"งานร่วมกัน");assert.deepEqual(requests[1].doc,payload.doc);assert.equal(flushes,2);
  assert.deepEqual(redirects,["/canvas/project?id="+"a".repeat(48)+"&share=edit"]);
  assert(!read("frontend/js/share.js").includes('confirm("ต้องบันทึก Canvas'));
  assert(read("frontend/js/share.js").includes('{share:true}'));
  assert(read("frontend/js/collab.js").includes('root.openProjectPresentationShare?.("edit")'));
});

test("sharing an existing owner project never creates another project or opens its guest link",async()=>{
  const vm=require("node:vm"),nodes=[],requests=[];
  function mockNode(tag){
    const n={tag,children:[],value:"",open:false,append(...c){this.children.push(...c)},replaceChildren(...c){this.children=c},setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false},focus(){},select(){}};nodes.push(n);return n
  }
  const pid="c".repeat(48),shared="d".repeat(48);let flushed=0,newProjects=0,approve=false,disclosure;
  const window={canvasProjectOwner:true,canvasProjectId:pid,flushProjectCollab:async()=>{flushed++},createCanvasProject:async()=>{newProjects++},collabFiles:()=>[{name:"sales.csv"}]};
  const location={pathname:"/canvas/project",origin:"https://mini-bi.example",assign(){throw Error("unexpected navigation")},replace(){throw Error("unexpected navigation")}};
  const document={createElement:mockNode,body:mockNode("body"),getElementById:()=>null};
  vm.runInNewContext(read("frontend/js/share.js"),{document,window,location,URL,localStorage:{getItem:()=>"session"},BIDialog:{confirm:async(message,options)=>{disclosure={message,options};return approve}},setTimeout:fn=>fn(),fetch:async(path,options)=>{if(options.method==="POST")requests.push(JSON.parse(options.body));return {ok:true,json:async()=>options.method==="POST"?{id:shared,mode:"edit",expiresAt:null}:{shares:[]}}}});
  window.openPresentationShare({title:"Saved project",build:()=>{},buildCollab:()=>{},initialMode:"edit"});
  const form=nodes.find(n=>n.tag==="form"),result=nodes.find(n=>n.className==="share-result");
  assert.equal(nodes.find(n=>n.ariaLabel==="ประเภทการแชร์").value,"edit");
  await form.onsubmit({preventDefault(){}});assert.equal(requests.length,0);assert.equal(disclosure.options.items[0],"sales.csv");assert(disclosure.message.includes("ข้อมูลทุกแถว"));
  approve=true;await form.onsubmit({preventDefault(){}});
  assert.equal(flushed,2);assert.equal(newProjects,0);assert.equal(requests.length,1);assert.equal(requests[0].projectId,pid);
  assert.equal(result.children[0].value,"https://mini-bi.example/collab?id="+shared);
  assert.equal(result.children.some(n=>n.tag==="a"),false);assert.equal(result.children.at(-1).textContent,"เสร็จสิ้น");
});
