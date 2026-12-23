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
function gate(){
  const u=el("input",{placeholder:"ชื่อผู้ใช้",autocomplete:"username",ariaLabel:"ชื่อผู้ใช้"}),p=el("input",{type:"password",placeholder:"รหัสผ่าน (8 ตัวขึ้นไป)",autocomplete:"current-password",ariaLabel:"รหัสผ่าน"}),msg=el("p",{role:"alert"});
  const go=async kind=>{msg.textContent="กำลังเชื่อมต่อ… ครั้งแรกอาจรอประมาณ 1 นาที";
    try{const r=await call("/api/auth/"+kind,"POST",{username:u.value,password:p.value}),owner=LS.getItem("mbOwner");
      if(owner&&owner!==r.username)await wipe();LS.setItem("mbOwner",r.username);LS.setItem("mbToken",r.token);LS.setItem("miniBiApi",API);location.reload()}
    catch(e){msg.textContent=e.message}};
  p.onkeydown=e=>{if(e.key==="Enter")go("login")};
  box("เข้าสู่ระบบ Mini BI",u,p,el("button",{className:"btn-primary",textContent:"เข้าสู่ระบบ",onclick:()=>go("login")}),el("button",{className:"btn-secondary",textContent:"สมัครสมาชิก",onclick:()=>go("register")}),msg).onkeydown=e=>e.stopPropagation()}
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
const bar=el("div",{id:"mbbar"});bar.style.cssText="position:fixed;right:8px;bottom:4px;z-index:60;display:flex;gap:8px;align-items:center";
bar.append(state,el("button",{className:"btn-secondary",textContent:"งานของฉัน",onclick:mine}),el("button",{className:"btn-subtle",textContent:"ออกจากระบบ ("+LS.getItem("mbOwner")+")",onclick:logout}));
document.body.append(bar);setInterval(sync,5000);
})();
