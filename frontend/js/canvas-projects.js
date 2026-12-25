/* Named presentation projects, independent from Report files and legacy Canvas drafts. */
(()=>{
const API="https://mini-bi.onrender.com/api/canvas-projects",path="/canvas/project",kind="mini-bi-canvas-project-v1",idPattern=/^[a-f0-9]{48}$/;
const session=localStorage.getItem("mbToken");
const node=(tag,attrs={},...children)=>{const n=document.createElement(tag);Object.assign(n,attrs);n.append(...children);return n};
const icons={folder:"M3 7V5h7l2 3h9v12H3z",open:"M3 7V5h7l2 3h9v12H3zM3 13h18",plus:"M12 5v14M5 12h14",file:"M5 3h10l4 4v14H5zM14 3v5h5",back:"M20 12H4m7-7-7 7 7 7"};
const button=(label,key,fn)=>{const b=node("button",{type:"button",onclick:fn,className:"cp-button"}),svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("width","20");svg.setAttribute("height","20");svg.setAttribute("aria-hidden","true");svg.innerHTML='<path d="'+icons[key]+'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>';b.append(svg,node("span",{textContent:label}));return b};
async function request(suffix="",body){
  if(!session||session!==localStorage.getItem("mbToken"))throw Error("กรุณาเข้าสู่ระบบใหม่");
  const r=await fetch(API+suffix,{method:body===undefined?"GET":"POST",cache:"no-store",headers:{Authorization:"Bearer "+session,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await r.json().catch(()=>({}));if(session!==localStorage.getItem("mbToken"))throw Error("บัญชีเปลี่ยน กรุณาเข้าสู่ระบบใหม่");
  if(!r.ok)throw Error(data.message||"ไม่สามารถเปิดโปรเจกต์ได้");return data;
}
const editor=id=>path+"?id="+encodeURIComponent(id);
const blank=()=>({size:[1280,720],bg:"#ffffff",cur:0,pages:[{items:[]}]});
let busy=false;
async function create(payload,suggested,ask=true){
  if(busy)return;
  const title=ask?prompt("ตั้งชื่อโปรเจกต์งานนำเสนอ",suggested||"งานนำเสนอใหม่"):suggested;
  if(!title?.trim())return;
  busy=true;
  try{const p=await request("",{title:title.trim(),doc:payload.doc,files:payload.files||[]});if(!idPattern.test(p.id))throw Error("ไม่พบรหัสโปรเจกต์");location.assign(editor(p.id))}
  catch(e){alert(e.message)}finally{busy=false}
}
window.createCanvasProject=async(payload,title)=>{await window.flushCanvas?.();return create(payload,title)};
window.openProjectLibrary=async()=>{try{await window.flushCanvas?.();location.assign(path)}catch(e){alert(e.message)}};
window.openCanvasProjectFile=()=>{
  const input=node("input",{type:"file",accept:".minibi,.json,application/json",hidden:true});document.body.append(input);
  input.addEventListener("cancel",()=>input.remove(),{once:true});
  input.onchange=async()=>{const file=input.files[0];input.remove();if(!file)return;try{
    if(file.size>8*1024*1024)throw Error("ไฟล์ใหญ่เกิน 8 MB");
    const d=JSON.parse(await file.text());
    if(!d||!Array.isArray(d.doc?.pages)||!Array.isArray(d.files)||d.kind&&d.kind!==kind)throw Error("กรุณาเลือกไฟล์งาน Mini BI (.minibi หรือ .json)");
    if(window.canvasProjectOwner)await window.flushProjectCollab?.();else await window.flushCanvas?.();
    await create(d,d.title||file.name.replace(/\.(?:minibi|json)$/i,""));
  }catch(e){alert("เปิดไฟล์ไม่ได้: "+e.message)}};
  input.click();
};
if(location.pathname!==path){
  if(location.pathname!=="/collab"){const actions=document.querySelector("#welcome .wbtns");actions?.append(button("โปรเจกต์งานนำเสนอ","folder",window.openProjectLibrary),button("Open file","open",window.openCanvasProjectFile))}
  return;
}
if(new URLSearchParams(location.search).has("id"))return;
if(!session){location.replace("/login.html?project=list");return}
document.title="Mini BI — โปรเจกต์งานนำเสนอ";
document.documentElement.classList.add("bi-collab");
document.getElementById("app").hidden=true;
document.getElementById("rgroups").hidden=true;
document.getElementById("tabs").hidden=true;
addEventListener("storage",e=>{if(e.key==="mbToken"&&localStorage.getItem("mbToken")!==session){document.getElementById("welcome").replaceChildren();location.replace("/login.html?project=list")}});
const host=document.getElementById("welcome");host.hidden=false;
const css=node("style",{textContent:`
html.bi-collab #welcome:has(.cp-library){place-items:start center}
.cp-library{max-width:1200px;margin:24px auto;padding:0 20px;color:var(--ink);width:100%;box-sizing:border-box}
.cp-head{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:24px}
.cp-head h1{margin:0;font-size:26px}.cp-actions{display:flex;flex-wrap:wrap;gap:8px}
.cp-button{display:inline-flex;align-items:center;gap:7px;min-height:36px;white-space:nowrap}
.cp-button svg{width:20px;height:20px;flex:none}.cp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(248px,100%),1fr));gap:16px}
.cp-card{display:flex;flex-direction:column;gap:8px;padding:16px;border:1px solid var(--line);border-radius:10px;background:var(--card);text-align:left;cursor:pointer;color:var(--ink);min-width:0;overflow:hidden}
.cp-card:hover{border-color:var(--accent)}.cp-preview{height:110px;border:1px solid var(--line);border-radius:5px;background:var(--rail);display:grid;place-items:center;color:var(--mute)}
.cp-preview svg{width:42px;height:42px}.cp-card strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px}.cp-card small{color:var(--mute)}
.cp-search{display:flex;align-items:center;gap:12px;margin:0 0 16px;flex-wrap:wrap}.cp-search input{min-width:0;width:min(100%,320px)}.cp-empty{color:var(--mute);padding:24px 0}
`});document.head.append(css);
const header=node("div",{className:"cp-head"},node("h1",{textContent:"โปรเจกต์งานนำเสนอ"}),node("div",{className:"cp-actions"},button("กลับ Canvas","back",()=>location.assign("/canvas")),button("Open file","open",window.openCanvasProjectFile),button("สร้างโปรเจกต์","plus",()=>create({doc:blank(),files:[]},"งานนำเสนอใหม่"))));
const search=node("input",{type:"search",placeholder:"ค้นหาโปรเจกต์",ariaLabel:"ค้นหาโปรเจกต์"}),count=node("span",{role:"status"}),grid=node("div",{className:"cp-grid"}),status=node("p",{role:"status",className:"cp-empty",textContent:"กำลังโหลดโปรเจกต์…"});
host.replaceChildren(node("section",{className:"cp-library"},header,node("div",{className:"cp-search"},search,count),status,grid));
let projects=[];
function render(){
  const visible=projects.filter(p=>String(p.title).toLowerCase().includes(search.value.toLowerCase()));count.textContent=visible.length+" โปรเจกต์";grid.replaceChildren();
  for(const p of visible){
    const preview=node("div",{className:"cp-preview"}),svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");svg.innerHTML='<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 16V10m4 6V7m4 9v-4m4 4v-7" fill="none" stroke="currentColor" stroke-width="1.5"/>';preview.append(svg);
    const title=node("strong",{textContent:p.title||"งานนำเสนอ",title:p.title}),detail=node("small",{textContent:(p.pages||0)+" หน้า · "+new Date(p.updatedAt).toLocaleString("th-TH")});
    grid.append(node("button",{type:"button",className:"cp-card",onclick:()=>location.assign(editor(p.id))},preview,title,detail));
  }
  status.textContent=visible.length?"":projects.length?"ไม่พบโปรเจกต์ที่ค้นหา":"ยังไม่มีโปรเจกต์ เลือกสร้างโปรเจกต์ หรือเปิดงานจากไฟล์";
}
search.oninput=render;
request().then(r=>{projects=r.projects||[];render()}).catch(e=>status.textContent=e.message);
})();
