/* The named project is the shared container. Report files never enter the personal IndexedDB. */
(()=>{
const params=new URLSearchParams(location.search),scoped=!!window.biProjectWorkspace,ownerCanvas=location.pathname==="/canvas/project"&&params.has("id"),id=scoped?params.get("project"):params.get("id");
const validId=/^[a-f0-9]{48}$/;
const token=localStorage.getItem("mbToken"),user=localStorage.getItem("mbUser")||"";
const apiBase="https://mini-bi.onrender.com/api/canvas-projects/";
const node=(t,p={})=>Object.assign(document.createElement(t),p);
const icons={folder:"M3 7V5h7l2 3h9v12H3z",chevron:"M6 9l6 6 6-6",plus:"M12 5v14M5 12h14",trash:"M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",save:"M5 3h12l3 3v15H4V3zM8 3v6h8V3M8 21v-8h8v8",pin:"M9 4h6l-1 6 4 4H6l4-4zM12 14v7",edit:"M4 16l12-12 4 4L8 20H4z"};
const btn=(text,k,fn)=>{const b=node("button",{type:"button",className:"pw-button",onclick:fn,title:text,ariaLabel:text});const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");const path=document.createElementNS(svg.namespaceURI,"path");path.setAttribute("d",icons[k]);svg.append(path);b.append(svg,node("span",{textContent:text}));return b};
let files=[],revision=0,title="",pinned=false,pinButton,serial=Promise.resolve(),generation=0,savedGeneration=0,problem="",bar,list,caption,toggle,empty,status,selected="",input,working=false;
const clone=x=>JSON.parse(JSON.stringify(x));
const cmp=x=>JSON.stringify({...x,time:0});
const sameAccount=()=>!!token&&token===localStorage.getItem("mbToken")&&user===(localStorage.getItem("mbUser")||"");
async function request(path,body){
 if(!sameAccount())throw Error("บัญชีเปลี่ยน กรุณาเข้าสู่ระบบใหม่");
 const r=await fetch(apiBase+encodeURIComponent(id)+path,{method:body===undefined?"GET":"POST",cache:"no-store",headers:{Authorization:"Bearer "+token,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await r.json().catch(()=>({}));if(!sameAccount())throw Error("บัญชีเปลี่ยน");
 if(!r.ok)throw Object.assign(Error(data.message||"ไม่สามารถเปิดโปรเจกต์ได้"),{status:r.status});return data;
}
const setStatus=t=>{problem=t;if(status)status.textContent=t};
const queue=fn=>{const next=serial.catch(()=>{}).then(fn);serial=next;return next};
async function change(action,payload){
 const data=await request("/workspace",{action,revision,...payload});revision=data.revision;
 if(action==="put"){const incoming=new Map(payload.files.map(f=>[f.name,f]));files=files.map(f=>{const n=incoming.get(f.name);incoming.delete(f.name);return n||f});files.push(...incoming.values())}
 else files=files.filter(f=>f.name!==payload.name);
 render();
}
function saveGuard(){return generation!==savedGeneration}
window.projectReportGeneration=()=>generation;
window.projectReportDirty=()=>{if(scoped){generation++;setStatus("รอบันทึกอัตโนมัติ")}};
window.projectReportSaved=g=>{if(scoped){savedGeneration=Math.max(savedGeneration,g??generation);setStatus(saveGuard()?"รอบันทึกอัตโนมัติ":"บันทึกแล้ว")}};
window.projectReportFailed=e=>{if(scoped)setStatus("ยังไม่ได้บันทึก · "+e.message)};
if(scoped){
 window.projectFileStore=async(mode,fn)=>{
   if(!sameAccount())throw Error("บัญชีเปลี่ยน");
   let op;const result=fn({
     get:name=>({result:clone(files.find(f=>f.name===name)||null)}),
     getAll:()=>({result:clone(files)}),
     put:f=>{op={action:"put",files:[clone(f)]};return {result:f.name}},
     delete:name=>{op={action:"remove",name};return {result:undefined}}
   });
   if(mode==="readwrite"&&op)await queue(async()=>{
     if(op.action==="put"&&op.files.every(f=>files.some(x=>x.name===f.name&&cmp(x)===cmp(f))))return;
     await change(op.action,op.action==="put"?{files:op.files}:{name:op.name})
   });
   return result?.result;
 };
}
async function flush(){
 if(scoped&&current){clearTimeout(timer);if(!await save())throw Error(problem||"ยังบันทึก Report ไม่สำเร็จ")}
 if(scoped)await serial;
 else if(ownerCanvas)await window.flushProjectCollab?.();
}
async function navigate(url){try{await flush();location.assign(url)}catch(e){BIDialog.alert(e.message)}}
window.openWorkspaceCanvas=()=>navigate("/canvas/project?id="+encodeURIComponent(id));
if(ownerCanvas)window.openProjectWorkspaceView=slug=>{
 if(!validId.test(id||"")||!["report","table","model","dax","tmdl"].includes(slug))return;
 return navigate("/"+slug+"?project="+encodeURIComponent(id));
};
window.workspaceSendTable=async spec=>{try{await flush();sessionStorage.setItem("bi-project-table-handoff",JSON.stringify({user,id,spec}));location.assign("/canvas/project?id="+encodeURIComponent(id))}catch(e){BIDialog.alert(e.message)}};
async function selectFile(name){
 if(working)return;
 if(ownerCanvas){selected=name;window.selectCanvasProjectFile?.(name);render();return}
 working=true;try{await flush();const f=files.find(f=>f.name===name);if(!f)throw Error("ไม่พบไฟล์");await load(clone(f.rows),name);selected=name;document.documentElement.classList.remove("pw-empty");render()}catch(e){BIDialog.alert(e.message)}finally{working=false;render()}
}
async function refreshCanvasFiles(){
 const data=await request("/workspace");files=data.files;revision=data.revision;title=data.title;pinned=data.pinned;render();
}
async function addFiles(incoming){
 if(working||!incoming.length)return;
 if(ownerCanvas){working=true;render();try{await window.importProjectData?.(incoming)}finally{working=false;render()}return}
 working=true;try{await flush();const r=await cvImportFiles(incoming,true);if(!r.records.length)throw Error("ไม่พบข้อมูลที่นำเข้าได้");
 if(!await BIDialog.confirm("ผู้ที่มีลิงก์แก้ไขที่ยังใช้งานอยู่จะเข้าถึงข้อมูลทุกแถวของไฟล์ใหม่ได้",{title:"เพิ่มไฟล์ในโปรเจกต์",items:r.records.map(f=>f.name),confirmLabel:"เพิ่มไฟล์",warning:true}))return;
 await queue(()=>change("put",{files:r.records}));
 if(!current){const f=files[0];await load(clone(f.rows),f.name);selected=f.name;document.documentElement.classList.remove("pw-empty")}
 if(r.errors.length)BIDialog.alert("เปิดบางไฟล์ไม่ได้: "+r.errors.join(", "));
 }catch(e){BIDialog.alert(e.message)}finally{working=false;render()}
}
async function removeFile(name){
 if(working||!await BIDialog.confirm("ลบไฟล์ "+name+" ออกจากโปรเจกต์นี้หรือไม่? กราฟที่อ้างอิงไฟล์นี้จะแสดงว่าไม่พบข้อมูลต้นทาง งานอื่นจะไม่ถูกลบ",{title:"ลบไฟล์ในโปรเจกต์",confirmLabel:"ลบไฟล์",danger:true}))return;
 working=true;
 try{
   await flush();
   if(ownerCanvas)await refreshCanvasFiles();
   await queue(()=>change("remove",{name}));
   if(ownerCanvas){window.collabSetFiles?.(files);return}
   if(current===name){clearTimeout(timer);current="";raw=[];specs=[];savedGeneration=generation;selected="";if(files.length){await load(clone(files[0].rows),files[0].name);selected=files[0].name}else document.documentElement.classList.add("pw-empty")}
 }catch(e){BIDialog.alert(e.message)}finally{working=false;render()}
}
function render(){
 if(!bar)return;
 const names=files.map(f=>f.name),active=ownerCanvas?selected:current;
 caption.textContent=title+" · "+names.length+" ไฟล์";if(pinButton){pinButton.setAttribute("aria-pressed",String(pinned));pinButton.querySelector("span").textContent=pinned?"เลิกปักหมุด":"ปักหมุด";pinButton.title=pinned?"เลิกปักหมุด":"ปักหมุด"}
 list.replaceChildren(...names.map(name=>{
  const group=node("div",{className:"pw-file"}),b=node("button",{type:"button",className:"pw-file-name",title:name,textContent:name,onclick:()=>selectFile(name),disabled:working});b.setAttribute("aria-pressed",String(active===name));
  const del=btn("ลบไฟล์ "+name,"trash",()=>removeFile(name));del.classList.add("pw-remove");del.disabled=working;del.querySelector("span").hidden=true;group.append(b,del);return group
 }));
 if(!names.length)list.append(node("span",{textContent:"ยังไม่มีไฟล์ข้อมูล",className:"pw-muted"}));
}
async function meta(action){
 try{if(action==="title"){const next=await BIDialog.prompt("ชื่อโปรเจกต์",title,{title:"เปลี่ยนชื่อโปรเจกต์",confirmLabel:"บันทึก"});if(next===null||!next.trim())return;const r=await request("/metadata",{title:next.trim()});title=r.title;if(ownerCanvas){window.canvasProjectTitle=title;const label=$("cv-project-title");if(label)label.textContent=title}}
 else {const r=await request("/metadata",{pinned:!pinned});pinned=r.pinned}render();document.title="Mini BI — "+title;
 }catch(e){BIDialog.alert(e.message)}
}
function mount(){
 if(bar)return;
 bar=node("section",{id:"project-files-panel",ariaLabel:"ไฟล์ในโปรเจกต์"});const header=node("div",{className:"pw-header"});caption=node("strong",{className:"pw-caption"});
 list=node("div",{className:"pw-files",id:"project-files-list"});toggle=btn("พับไฟล์","chevron",()=>fold(list.hidden===false));toggle.setAttribute("aria-controls",list.id);
 const key="mini-bi-project-files-folded";function fold(on){list.hidden=on;toggle.setAttribute("aria-expanded",String(!on));toggle.querySelector("span").textContent=on?"แสดงไฟล์":"พับไฟล์";try{localStorage.setItem(key,on?"1":"0")}catch{}}
 input=node("input",{type:"file",multiple:true,accept:".csv,.xlsx,.xls",hidden:true});input.onchange=()=>{const f=[...input.files];input.value="";addFiles(f)};
 status=node("span",{className:"pw-status",role:"status"});
 pinButton=btn("ปักหมุด","pin",()=>meta("pin"));header.append(btn("โปรเจกต์ของฉัน","folder",()=>navigate(ownerCanvas?"/canvas/project?returnCanvas="+encodeURIComponent(id):"/report")),caption,btn("เปลี่ยนชื่อ","edit",()=>meta("title")),pinButton,toggle,btn("เพิ่มไฟล์","plus",()=>input.click()),input);
 if(ownerCanvas)header.append(btn("Report","folder",()=>navigate("/report?project="+id)),btn("Table","folder",()=>navigate("/table?project="+id)));
 else header.append(btn("บันทึก","save",()=>flush().catch(e=>BIDialog.alert(e.message))),btn("Canvas","folder",window.openWorkspaceCanvas));
 header.append(status);bar.append(header,list);$("app").prepend(bar);
 fold(localStorage.getItem(key)==="1");render();
}
window.projectCanvasFilesUpdated=next=>{if(ownerCanvas){files=clone(next||[]);title=window.canvasProjectTitle||title;mount();render()}};
window.mountProjectFiles=next=>{if(ownerCanvas){window.projectCanvasFilesUpdated(next);refreshCanvasFiles().catch(e=>setStatus(e.message))}};
if(ownerCanvas)return;
if(!scoped){
 if(!window.isCanvasCloudRoute){
   const list=$("report-file-tablist"),host=$("report-file-pages");if(list&&host){
    const toggle=btn("พับไฟล์","chevron",()=>{list.hidden=!list.hidden;toggle.setAttribute("aria-expanded",String(!list.hidden));toggle.querySelector("span").textContent=list.hidden?"แสดงไฟล์":"พับไฟล์";try{localStorage.setItem("mini-bi-legacy-report-fold",list.hidden?"1":"0")}catch{}});
    list.hidden=localStorage.getItem("mini-bi-legacy-report-fold")==="1";toggle.setAttribute("aria-expanded",String(!list.hidden));toggle.querySelector("span").textContent=list.hidden?"แสดงไฟล์":"พับไฟล์";host.prepend(toggle,btn("โปรเจกต์ของฉัน","folder",async()=>{try{if(current){clearTimeout(timer);if(!await save())throw Error("ยังบันทึกไฟล์ไม่สำเร็จ")}await window.flushCanvas?.();if(window.mbSaveNow)await window.mbSaveNow();location.assign("/report")}catch(e){BIDialog.alert(e.message)}}));
    host.append(btn("บันทึกเป็นโปรเจกต์","folder",async()=>{
      try{
        await window.mbCloudReady;if(current){clearTimeout(timer);if(!await save())throw Error("ยังบันทึกไฟล์ไม่สำเร็จ")}
        await window.flushCanvas?.();
        const records=await store("readonly",o=>o.getAll());
        const d=await db,shared=await new Promise((resolve,reject)=>{const tx=d.transaction("canvas","readonly"),q=tx.objectStore("canvas").get("\u0000mini-bi-combined");q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
        if(!records.length)throw Error("ยังไม่มีไฟล์ข้อมูล");
        if(!await BIDialog.confirm("คัดลอกไฟล์และแดชบอร์ดรวมเดิมเข้าโปรเจกต์ใหม่ โดยไม่ลบงานเดิม",{title:"สร้างโปรเจกต์จากงานเดิม",items:records.map(f=>f.name),confirmLabel:"สร้างโปรเจกต์"}))return;
        await window.createCanvasProject?.({doc:shared?.doc||{size:[1280,720],bg:"#ffffff",cur:0,pages:[{items:[]}]},files:records},"โปรเจกต์ใหม่",{asCopy:true});
      }catch(e){BIDialog.alert(e.message)}
    }))
   }
 }
 return
}
async function init(){
 document.documentElement.classList.add("pw-scoped");$("rgroups").hidden=true;
 if(!token){location.replace("/login.html?project="+(validId.test(id||"")?encodeURIComponent(id)+"&view=report":"report"));return}if(!validId.test(id||"")){fail("ไม่พบโปรเจกต์");return}
 try{
  const data=await request("/workspace");files=data.files;revision=data.revision;title=data.title;pinned=data.pinned;
  mount();$("welcome").hidden=true;$("app").hidden=false;
  if(files.length){await load(clone(files[0].rows),files[0].name);selected=files[0].name}else {document.documentElement.classList.add("pw-empty");window.openView?.(window.getRoute?.()||"report",false)}
  document.title="Mini BI — "+title;window.finishProjectOpening?.();
 }catch(e){if(e.status===401){location.replace("/login.html?project="+encodeURIComponent(id)+"&view=report");return}fail(e.message)}
}
function fail(message){$("app").hidden=true;$("welcome").hidden=false;const a=node("a",{textContent:"กลับรายการโปรเจกต์",href:"/report"});$("welcome").replaceChildren(node("h2",{textContent:message}),a);window.finishProjectOpening?.()}
addEventListener("beforeunload",e=>{if(saveGuard()){e.preventDefault();e.returnValue=""}});
addEventListener("storage",e=>{if(e.key==="mbToken"&&!sameAccount()){clearTimeout(timer);files=[];current="";raw=[];specs=[];fail("บัญชีเปลี่ยน กรุณาเข้าสู่ระบบใหม่")}});
init();
})();
