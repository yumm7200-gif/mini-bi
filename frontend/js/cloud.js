/* ล็อกอินและบันทึกงานขึ้นคลาวด์ */
(()=>{
const API="https://mini-bi.onrender.com",LS=localStorage,token=()=>LS.getItem("mbToken");
const raw=window.fetch.bind(window);
window.fetch=(u,o={})=>String(u).startsWith(API)&&token()?raw(u,{...o,headers:{...o.headers,Authorization:"Bearer "+token()}}):raw(u,o);
const call=async(path,method="GET",body)=>{const r=await fetch(API+path,{method,headers:{"Content-Type":"application/json"},body:body&&JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));if(!r.ok){if(r.status===401&&token()&&!path.startsWith("/api/auth")){LS.removeItem("mbToken");gate()}throw Object.assign(Error(j.message||"HTTP "+r.status),{status:r.status})}return j};
const idb=async(name,mode,fn)=>{const d=await db;return new Promise((ok,no)=>{const t=d.transaction(name,mode),q=fn(t.objectStore(name));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
const meta=()=>JSON.parse(LS.getItem("mbSync")||"{}"),setMeta=(n,m)=>LS.setItem("mbSync",JSON.stringify({...meta(),[n]:m}));
const wipe=async()=>{clearTimeout(timer);current="";await idb("files","readwrite",o=>o.clear());await idb("canvas","readwrite",o=>o.clear());["mini-bi-last","mbSync","mbOwner"].forEach(k=>LS.removeItem(k))};
const digest=async t=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t))),b=>b.toString(16).padStart(2,"0")).join("");
const state=el("span",{role:"status"});
let busy=null;
async function push(){
  let ok=true,problem="";
  for(const file of await idb("files","readonly",o=>o.getAll())){
    const name=file.name;
    try{const canvas=await idb("canvas","readonly",o=>o.get(name)),data={file,canvas},h=await digest(JSON.stringify({canvas,file:{...file,time:0}})),m=meta()[name]||{};
      if(m.h===h)continue;
      const r=await call("/api/projects/"+encodeURIComponent(name),"PUT",{data,version:m.v||0});setMeta(name,{v:r.version,h})}
    catch(e){ok=false;problem=name+": "+e.message+(e.status===409?" (เปิดจาก งานของฉัน)":"")}}
  state.textContent=ok?"☁ บันทึกแล้ว":"☁ "+problem;return ok}
const sync=()=>busy||=(token()?push():Promise.resolve(false)).catch(e=>{state.textContent="☁ "+e.message;return false}).finally(()=>busy=null);
async function open_(name){
  const p=await call("/api/projects/"+encodeURIComponent(name));clearTimeout(timer);current="";
  await idb("files","readwrite",o=>o.put(p.data.file));
  await idb("canvas","readwrite",o=>p.data.canvas?o.put(p.data.canvas):o.delete(name));
  setMeta(name,{v:p.version});LS.setItem("mini-bi-last",name);location.assign("/report")}
const box=(title,...kids)=>{document.getElementById("mbbox")?.remove();const o=el("div",{id:"mbbox"}),c=el("div",{className:"wcard"});
  o.style.cssText="position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:var(--bg);overflow:auto";c.append(el("h2",{textContent:title}),...kids);o.append(c);document.body.append(o);return o};
function gate(){location.replace("/login.html")}
async function mine(){
  try{await sync();const {projects}=await call("/api/projects");
    const o=box("งานของฉัน",...(projects.length?projects.map(x=>{const r=el("div",{className:"wbtns"});
      r.append(el("button",{className:"btn-secondary",textContent:x.name+" · "+new Date(x.updated_at).toLocaleString("th-TH"),onclick:()=>open_(x.name).catch(e=>alert(e.message))}),
        el("button",{className:"btn-subtle",textContent:"ลบ",onclick:async()=>{if(confirm(`ลบ "${x.name}" ออกจากคลาวด์?`)){await call("/api/projects/"+encodeURIComponent(x.name),"DELETE");await idb("files","readwrite",o=>o.delete(x.name));await idb("canvas","readwrite",o=>o.delete(x.name));if(x.name===current){clearTimeout(timer);current="";LS.removeItem("mini-bi-last");location.reload();return}mine()}}}));return r}):[el("p",{textContent:"ยังไม่มีงานที่บันทึก"})]),
      el("button",{className:"btn-primary",textContent:"ปิด",onclick:()=>o.remove()}))}
  catch(e){alert(e.message)}}
async function logout(){
  if(current){clearTimeout(timer);await save()}
  if(!await sync()&&!confirm("มีงานที่ยังไม่ขึ้นคลาวด์ ถ้าออกจากระบบจะหายจากเครื่องนี้ ยืนยันหรือไม่"))return;
  await call("/api/auth/logout","POST").catch(()=>{});LS.removeItem("mbToken");await wipe();location.reload()}
if(!token())return gate();
const user=LS.getItem("mbUser")||"",owner=LS.getItem("mbOwner");
if(owner&&owner!==user){wipe().then(()=>{LS.setItem("mbOwner",user);location.replace("/")});return}
LS.setItem("mbOwner",user);
/* Account controls: use the same 48px icon rail as the view navigation. */
const css=el("style",{textContent:`
body.mb-sidebar-on{--mb-account-height:min(193px,40vh)}
body.mb-sidebar-on #tabs{bottom:calc(28px + var(--mb-account-height));overflow-y:auto;overflow-x:hidden;scrollbar-width:none}
body.mb-sidebar-on #tabs>*{flex-shrink:0}
#mbbar{position:fixed;left:0;bottom:28px;width:48px;height:var(--mb-account-height);z-index:21;box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;background:var(--rail);border-top:1px solid var(--line);border-right:1px solid var(--line);overflow:auto;scrollbar-width:none}
body:has(#app[hidden]) #mbbar{bottom:0}
#mbbar button{width:100%;height:48px;flex:0 0 48px;display:grid;place-items:center;padding:0;border:0;border-radius:0;background:transparent;color:var(--mute);position:relative}
#mbbar button:hover,#mbbar button[aria-expanded="true"]{background:var(--line);color:var(--ink)}
#mbbar button:focus-visible{outline:2px solid var(--accent);outline-offset:-3px}
#mbbar button[data-status="saved"]{color:var(--accent)}
#mbbar button[data-status="error"]{color:var(--color-danger,#c42b1c)}
#mbbar .mb-sr{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
#mbprofile{position:fixed;left:56px;z-index:60;min-width:200px;max-width:calc(100vw - 72px);padding:14px;box-sizing:border-box;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--ink);box-shadow:0 6px 20px #0002;overflow-wrap:anywhere}
#mbprofile[hidden]{display:none}
#mbprofile .mb-profile-head{display:flex;align-items:center;gap:10px;margin-bottom:12px}
#mbprofile .mb-avatar{width:36px;height:36px;flex:none;border-radius:50%;background:var(--rail);color:var(--ink);display:grid;place-items:center;font-weight:700}
#mbprofile small{display:block;color:var(--mute)}
#mbprofile button{width:100%;text-align:left}
html.hide-side #mbbar,html.hide-side #mbprofile,body.present #mbbar,body.present #mbprofile,body:has(#canvasview.cvp) #mbbar,body:has(#canvasview.cvp) #mbprofile{display:none}
`});document.head.append(css);document.body.classList.add("mb-sidebar-on");
const railIcon=d=>`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const icons={
  cloud:"M6 17a4 4 0 0 1-.7-7.9 6.5 6.5 0 0 1 12.5-1.3A4.7 4.7 0 0 1 19 17H6",
  saved:"M7 18H6a4 4 0 0 1-.7-7.9 6.5 6.5 0 0 1 12.5-1.3A4.7 4.7 0 0 1 19 18h-1M9 16l3 3 5-5",
  error:"M7 18H6a4 4 0 0 1-.7-7.9 6.5 6.5 0 0 1 12.5-1.3A4.7 4.7 0 0 1 19 18h-1M12 13v3m0 3h.01",
  folder:"M3 7V5h6l2 3h10v12H3V7z",
  user:"M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2",
  logout:"M10 17l5-5-5-5M15 12H3M13 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"
};
const railButton=(title,path,onclick)=>el("button",{type:"button",title,ariaLabel:title,innerHTML:railIcon(path),onclick});
const bar=el("aside",{id:"mbbar",ariaLabel:"บัญชีและงาน"});
const cloud=railButton("ตรวจสอบการบันทึก",icons.cloud,()=>sync());
const projects=railButton("งานของฉัน",icons.folder,()=>{closeProfile();mine()});
const profile=railButton("โปรไฟล์ ("+user+")",icons.user,()=>toggleProfile());
profile.setAttribute("aria-expanded","false");profile.setAttribute("aria-controls","mbprofile");
const signout=railButton("ออกจากระบบ",icons.logout,()=>{closeProfile();logout().catch(e=>alert(e.message))});
const panel=el("section",{id:"mbprofile",hidden:true,ariaLabel:"โปรไฟล์"});
const head=el("div",{className:"mb-profile-head"}),avatar=el("div",{className:"mb-avatar",textContent:user.slice(0,1).toUpperCase()||"?"}),info=el("div");
info.append(el("strong",{textContent:user||"ผู้ใช้"}),el("small",{textContent:"บัญชีของฉัน"}));head.append(avatar,info);
panel.append(head,el("button",{className:"btn-subtle",textContent:"ออกจากระบบ",onclick:()=>signout.click()}));
function closeProfile(){panel.hidden=true;profile.setAttribute("aria-expanded","false")}
function toggleProfile(){
  if(!panel.hidden)return closeProfile();
  panel.hidden=false;profile.setAttribute("aria-expanded","true");
  const r=profile.getBoundingClientRect();
  panel.style.top=Math.max(8,Math.min(r.top,innerHeight-panel.offsetHeight-8))+"px";
}
document.addEventListener("click",e=>{if(!panel.hidden&&!panel.contains(e.target)&&!profile.contains(e.target))closeProfile()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!panel.hidden){closeProfile();profile.focus()}});
addEventListener("resize",closeProfile);
state.className="mb-sr";state.setAttribute("aria-live","polite");
state.textContent="กำลังตรวจสอบการบันทึก";
const paintStatus=()=>{
  const t=state.textContent.trim(),mode=t==="☁ บันทึกแล้ว"?"saved":t.startsWith("☁ ")?"error":"cloud";
  cloud.dataset.status=mode;cloud.title=t+" (คลิกเพื่อตรวจสอบ)";cloud.setAttribute("aria-label",cloud.title);
  cloud.innerHTML=railIcon(icons[mode]);
};
new MutationObserver(paintStatus).observe(state,{childList:true,characterData:true,subtree:true});
bar.append(cloud,projects,profile,signout,state);document.body.append(bar,panel);
paintStatus();sync();setInterval(sync,5000);
})();
