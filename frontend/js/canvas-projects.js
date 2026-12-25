/* Named presentation projects, independent from Report files and legacy Canvas drafts. */
(()=>{
const API="https://mini-bi.onrender.com/api/canvas-projects",path="/canvas/project",kind="mini-bi-canvas-project-v1",idPattern=/^[a-f0-9]{48}$/;
const session=localStorage.getItem("mbToken"),reportLibrary=!!window.biProjectLibrary;
const node=(tag,attrs={},...children)=>{const n=document.createElement(tag);Object.assign(n,attrs);n.append(...children);return n};
const icons={folder:"M3 7V5h7l2 3h9v12H3z",open:"M3 7V5h7l2 3h9v12H3zM3 13h18",plus:"M12 5v14M5 12h14",file:"M5 3h10l4 4v14H5zM14 3v5h5",back:"M20 12H4m7-7-7 7 7 7",pin:"M9 4h6l-1 6 4 4H6l4-4zM12 14v7",edit:"M4 16l12-12 4 4L8 20H4z"};
const button=(label,key,fn)=>{const b=node("button",{type:"button",onclick:fn,className:"cp-button"}),svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("width","20");svg.setAttribute("height","20");svg.setAttribute("aria-hidden","true");svg.innerHTML='<path d="'+icons[key]+'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>';b.append(svg,node("span",{textContent:label}));return b};
async function request(suffix="",body){
  if(!session||session!==localStorage.getItem("mbToken"))throw Error("กรุณาเข้าสู่ระบบใหม่");
  const r=await fetch(API+suffix,{method:body===undefined?"GET":"POST",cache:"no-store",headers:{Authorization:"Bearer "+session,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await r.json().catch(()=>({}));if(session!==localStorage.getItem("mbToken"))throw Error("บัญชีเปลี่ยน กรุณาเข้าสู่ระบบใหม่");
  if(!r.ok)throw Error(data.message||"ไม่สามารถเปิดโปรเจกต์ได้");return data;
}
const returnTo=new URLSearchParams(location.search).get("returnCanvas");
const canvasBack=()=>{
  // Explicit return targets are scoped and validated; never fall through to the import page.
  if(idPattern.test(returnTo||""))return path+"?id="+encodeURIComponent(returnTo);
  if(returnTo!=="legacy")try{const last=JSON.parse(sessionStorage.getItem("mini-bi-last-owner-canvas")||"null");if(last?.user===(localStorage.getItem("mbUser")||"")&&idPattern.test(last.id))return path+"?id="+encodeURIComponent(last.id)}catch{}
  return "/canvas?from=projects";
};
const editor=id=>reportLibrary?"/report?project="+encodeURIComponent(id):path+"?id="+encodeURIComponent(id);
const blank=()=>({size:[1280,720],bg:"#ffffff",cur:0,pages:[{items:[]}]});
let busy=false;
async function create(payload,suggested,{share=false,beforeSave}={}){
  if(busy)return false;
  busy=true;
  return new Promise(resolve=>{
    const dialog=node("dialog",{className:"share-dialog cp-save-dialog"});
    dialog.setAttribute("aria-labelledby","cp-save-heading");
    const heading=node("h2",{id:"cp-save-heading",textContent:share?"บันทึกเพื่อแก้ไขร่วมกัน":"บันทึกโปรเจกต์งานนำเสนอ"});
    const input=node("input",{id:"cp-project-title",type:"text",value:suggested||"งานนำเสนอใหม่",required:true,maxLength:160,autocomplete:"off"});
    const status=node("p",{className:"cp-dialog-status",role:"status",ariaLive:"polite"});
    const form=node("form"),cancel=node("button",{type:"button",textContent:"ยกเลิก",onclick:()=>dialog.close()}),save=node("button",{type:"submit",className:"cp-primary share-primary",textContent:share?"บันทึกและเปิดการแชร์":"บันทึกโปรเจกต์"});
    let saved=false;
    const close=node("button",{type:"button",className:"share-close",textContent:"×",ariaLabel:"ปิดหน้าต่าง",onclick:()=>dialog.close()});
    form.append(node("label",{htmlFor:input.id,textContent:"ชื่อโปรเจกต์"},input),status,node("div",{className:"cp-dialog-actions"},cancel,save));
    dialog.append(node("header",{},heading,close),node("p",{className:"share-caption",textContent:share?"บันทึกงานนี้เป็นโปรเจกต์ก่อน เพื่อให้เจ้าของและผู้ร่วมงานแก้ไขงานเดียวกันได้ งานเดิมจะไม่ถูกลบ":"ตั้งชื่อเพื่อเก็บงานและกลับมาแก้ไขต่อได้"}),form);
    dialog.addEventListener("keydown",e=>e.stopPropagation());
    dialog.addEventListener("cancel",e=>{if(save.disabled)e.preventDefault()});
    dialog.addEventListener("close",()=>{busy=false;dialog.remove();resolve(saved)},{once:true});
    form.onsubmit=async e=>{
      e.preventDefault();if(save.disabled)return;
      const title=input.value.trim();
      if(!title||title.length>160){status.textContent="กรุณากรอกชื่อโปรเจกต์ไม่เกิน 160 ตัวอักษร";input.focus();return}
      save.disabled=cancel.disabled=close.disabled=input.disabled=true;status.textContent="กำลังบันทึกโปรเจกต์…";
      try{
        await beforeSave?.();
        const p=await request("",{title,doc:payload.doc,files:payload.files||[]});
        if(!idPattern.test(p.id))throw Error("ไม่พบรหัสโปรเจกต์");
        saved=true;location.assign(editor(p.id)+(share?"&share=edit":""));dialog.close();
      }catch(e){saved=false;status.textContent=e.message||"บันทึกไม่สำเร็จ กรุณาลองใหม่";save.disabled=cancel.disabled=close.disabled=input.disabled=false}
    };
    document.body.append(dialog);dialog.showModal();input.focus();input.select();
  });
}
window.createCanvasProject=(payload,title,options={})=>{if(window.canvasProjectOwner&&window.canvasProjectId&&!options.asCopy)return window.flushProjectCollab?.().then(()=>true);return create(payload,title,{...options,beforeSave:()=>window.flushCanvas?.()})};
window.openProjectLibrary=async()=>{try{await window.flushCanvas?.();location.assign(path+(location.pathname==="/canvas"?"?returnCanvas=legacy":""))}catch(e){BIDialog.alert(e.message)}};
window.importCanvasProjectFile=async file=>{
  if(!file)return;
  if(file.size>8*1024*1024)throw Error("ไฟล์ใหญ่เกิน 8 MB");
  const d=JSON.parse(await file.text());
  if(!d||!Array.isArray(d.doc?.pages)||!Array.isArray(d.files)||d.kind&&d.kind!==kind)throw Error("กรุณาเลือกไฟล์งาน Mini BI (.minibi หรือ .json)");
  if(window.canvasProjectOwner)await window.flushProjectCollab?.();else await window.flushCanvas?.();
  await create(d,d.title||file.name.replace(/\.(?:minibi|json)$/i,""));
};
window.openCanvasProjectFile=()=>{
  const input=node("input",{type:"file",accept:".minibi,.json,application/json",hidden:true});document.body.append(input);
  input.addEventListener("cancel",()=>input.remove(),{once:true});
  input.onchange=async()=>{const file=input.files[0];input.remove();if(!file)return;try{await window.importCanvasProjectFile(file)}catch(e){BIDialog.alert("เปิดไฟล์ไม่ได้: "+e.message)}};
  input.click();
};
if(location.pathname!==path&&!reportLibrary){
  if(location.pathname!=="/collab"){const actions=document.querySelector("#welcome .wbtns");actions?.append(button("โปรเจกต์งานนำเสนอ","folder",window.openProjectLibrary))}
  return;
}
if(new URLSearchParams(location.search).has("id"))return;
if(!session){location.replace("/login.html?project="+(reportLibrary?"report":"list"));return}
document.title="Mini BI — โปรเจกต์งานนำเสนอ";
document.documentElement.classList.add("bi-collab");
document.getElementById("app").hidden=true;
document.getElementById("rgroups").hidden=true;
document.getElementById("tabs").hidden=true;
addEventListener("storage",e=>{if(e.key==="mbToken"&&localStorage.getItem("mbToken")!==session){document.getElementById("welcome").replaceChildren();location.replace("/login.html?project=list")}});
const host=document.getElementById("welcome");host.hidden=false;
const newProject=()=>create({doc:blank(),files:[]},reportLibrary?"โปรเจกต์ "+(projects.length+1):"งานนำเสนอใหม่");
const primary=(label,fn)=>{const b=button(label,"plus",fn);b.classList.add("cp-primary");return b};
const openProject=()=>window.openCanvasProjectFile();
const svgIcon=(content,viewBox="0 0 24 24")=>{const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox",viewBox);svg.setAttribute("aria-hidden","true");svg.innerHTML=content;return svg};
const searchIcon=svgIcon('<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>');
const sortIcon=svgIcon('<path d="M4 5h12M4 10h9M4 15h6M19 5v14m-4-4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>');
const header=node("header",{className:"cp-head"},node("div",{className:"cp-heading"},node("h1",{textContent:reportLibrary?"โปรเจกต์ของฉัน":"โปรเจกต์งานนำเสนอ"}),node("p",{textContent:reportLibrary?"เลือกโปรเจกต์เพื่อเปิด Report, Table และ Canvas ที่ใช้ข้อมูลชุดเดียวกัน":"จัดการแดชบอร์ด เปิดแก้ไขงานเดิม และแชร์งานนำเสนอ"})),node("div",{className:"cp-actions"},button(reportLibrary?"งานเดิม":"กลับ Canvas","back",()=>location.assign(reportLibrary?"/report?legacy=1":canvasBack())),button("เปิดไฟล์","open",openProject),primary("สร้างโปรเจกต์",newProject)));
const search=node("input",{type:"search",placeholder:"ค้นหาโปรเจกต์...",ariaLabel:"ค้นหาโปรเจกต์"}),count=node("span",{role:"status",className:"cp-count"}),sort=node("select",{ariaLabel:"เรียงตาม"});
for(const [value,textContent] of [["recent","เรียงตาม: แก้ไขล่าสุด"],["oldest","เรียงตาม: แก้ไขเก่าสุด"],["name","เรียงตาม: ชื่อ (ก–ฮ / A–Z)"],["name-desc","เรียงตาม: ชื่อย้อนกลับ"]])sort.append(node("option",{value,textContent}));
const grid=node("div",{className:"cp-grid"}),status=node("p",{role:"status",className:"cp-status",textContent:"กำลังโหลดโปรเจกต์…"});
const illustration=svgIcon('<ellipse cx="61" cy="60" rx="49" ry="46" fill="var(--cp-soft)" opacity=".9"/><path d="M17 25a5 5 0 0 1 5-5h25l8 7h42a5 5 0 0 1 5 5v53a5 5 0 0 1-5 5H22a5 5 0 0 1-5-5Z" fill="var(--cp-folder)" stroke="var(--cp-art-line)" stroke-width="1.6"/><path d="M17 33h85v48a5 5 0 0 1-5 5H22a5 5 0 0 1-5-5Z" fill="var(--card)" stroke="var(--cp-art-line)" stroke-width="1.5"/><path d="M34 47a11 11 0 1 0 12 11H34Z" fill="var(--cp-blue-soft)" stroke="var(--cp-art-line)" stroke-width="1.3"/><path d="M38 44v10h10a11 11 0 0 0-10-10Z" fill="var(--cp-folder)" stroke="var(--cp-art-line)" stroke-width="1.3"/><path d="M59 68h31M64 64V53h6v11m5 0V45h6v19m5 0V39h6v25" fill="var(--cp-blue-soft)" stroke="var(--cp-art-line)" stroke-width="1.4" stroke-linejoin="round"/><path d="M27 73h22m-22 5h16m16-5h34m-34 5h25" stroke="var(--cp-art-line)" stroke-width="1.2" opacity=".65"/><circle cx="100" cy="85" r="13" fill="var(--cp-folder)" stroke="var(--cp-art-line)" stroke-width="1.5"/><path d="M94 85h12m-6-6v12" stroke="var(--cp-art-line)" stroke-width="1.6" stroke-linecap="round"/>',"0 0 120 110");
const empty=node("section",{className:"cp-empty",hidden:true},node("div",{className:"cp-illustration"},illustration),node("h2",{textContent:"ยังไม่มีโปรเจกต์งานนำเสนอ"}),node("p",{textContent:"สร้างโปรเจกต์ใหม่ หรือเปิดไฟล์งาน Mini BI ที่ดาวน์โหลดไว้เพื่อกลับมาแก้ไขต่อ"}),node("div",{className:"cp-empty-actions"},primary("สร้างโปรเจกต์แรก",newProject),button("เปิดไฟล์งาน","open",openProject)));
host.replaceChildren(node("section",{className:"cp-library",ariaLabel:"โปรเจกต์งานนำเสนอ"},header,node("div",{className:"cp-toolbar"},node("label",{className:"cp-search"},searchIcon,search),node("div",{className:"cp-sort-group"},count,node("label",{className:"cp-sort"},sortIcon,sort))),status,empty,grid));
let projects=[],loaded=false,problem="";
const timestamp=p=>{const n=Date.parse(p.updatedAt);return Number.isFinite(n)?n:0};
function render(){
  if(!loaded){empty.hidden=true;grid.replaceChildren();count.textContent="— โปรเจกต์";status.hidden=false;status.textContent=problem||"กำลังโหลดโปรเจกต์…";return}
  const q=search.value.trim().toLocaleLowerCase("th"),visible=projects.filter(p=>String(p.title||"งานนำเสนอ").toLocaleLowerCase("th").includes(q));
  const compareName=(a,b)=>String(a.title||"").localeCompare(String(b.title||""),"th",{numeric:true,sensitivity:"base"});
  visible.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(sort.value==="oldest"?timestamp(a)-timestamp(b):sort.value==="name"?compareName(a,b):sort.value==="name-desc"?compareName(b,a):timestamp(b)-timestamp(a)));
  count.textContent=visible.length+" โปรเจกต์";grid.replaceChildren();
  for(const p of visible){
    const preview=node("div",{className:"cp-preview"},svgIcon('<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 16V10m4 6V7m4 9v-4m4 4v-7" fill="none" stroke="currentColor" stroke-width="1.5"/>'));
    const title=node("strong",{textContent:p.title||"งานนำเสนอ",title:p.title}),detail=node("small",{textContent:(p.pages||0)+" หน้า · "+new Date(p.updatedAt).toLocaleString("th-TH")});
    const card=node("button",{type:"button",className:"cp-card",onclick:()=>location.assign(editor(p.id))},preview,title,detail);
    if(!Array.isArray(p.files)){grid.append(card);continue}
    const wrap=node("article",{className:"cp-project-card"},card);
    const actions=node("div",{className:"cp-project-actions"});
    const rename=button("เปลี่ยนชื่อ","edit",async()=>{const next=await BIDialog.prompt("ชื่อโปรเจกต์",p.title,{title:"เปลี่ยนชื่อโปรเจกต์",confirmLabel:"บันทึก"});if(next===null||!next.trim())return;try{Object.assign(p,await request("/"+p.id+"/metadata",{title:next.trim()}));render()}catch(e){BIDialog.alert(e.message)}});
    const pin=button(p.pinned?"เลิกปักหมุด":"ปักหมุด","pin",async()=>{pin.disabled=true;try{Object.assign(p,await request("/"+p.id+"/metadata",{pinned:!p.pinned}));render()}catch(e){pin.disabled=false;BIDialog.alert(e.message)}});pin.setAttribute("aria-pressed",String(!!p.pinned));
    const files=node("details",{className:"cp-project-files"},node("summary",{textContent:p.files.length+" ไฟล์"}),...p.files.map(name=>node("div",{textContent:name,title:name})));
    actions.append(pin,rename,button(reportLibrary?"Canvas":"Report","open",()=>location.assign(reportLibrary?path+"?id="+p.id:"/report?project="+p.id)));
    wrap.append(actions,files);grid.append(wrap);
  }
  empty.hidden=projects.length>0||!!q;
  status.hidden=visible.length>0||!empty.hidden;status.textContent=status.hidden?"":"ไม่พบโปรเจกต์ที่ค้นหา";
}
search.oninput=render;sort.onchange=render;
render();window.finishProjectOpening?.();request().then(r=>{projects=Array.isArray(r.projects)?r.projects:[];loaded=true;render()}).catch(e=>{problem=e.message;render()});
})();
