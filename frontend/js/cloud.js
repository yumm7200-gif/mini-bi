/* ล็อกอินและบันทึกงานขึ้นคลาวด์ */
(()=>{
if(window.isCanvasCloudRoute||(location.pathname==="/collab"||location.pathname==="/canvas/project"))return; // isolated, never restore/push personal projects here
const API="https://mini-bi.onrender.com",LS=localStorage,token=()=>LS.getItem("mbToken");
const raw=window.fetch.bind(window);
window.fetch=(u,o={})=>String(u).startsWith(API)&&token()?raw(u,{...o,headers:{...o.headers,Authorization:"Bearer "+token()}}):raw(u,o);
const call=async(path,method="GET",body)=>{const sent=token(),r=await raw(API+path,{method,headers:{"Content-Type":"application/json",Authorization:"Bearer "+sent},cache:"no-store",body:body&&JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));if(!r.ok){if(r.status===401&&sent&&sent===token()&&!path.startsWith("/api/auth")){LS.removeItem("mbToken");gate()}throw Object.assign(Error(j.message||"HTTP "+r.status),{status:r.status})}return j};
const idb=async(name,mode,fn)=>{const d=await db;return new Promise((ok,no)=>{const t=d.transaction(name,mode),q=fn(t.objectStore(name));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
const meta=()=>JSON.parse(LS.getItem("mbSync")||"{}"),setMeta=(n,m)=>LS.setItem("mbSync",JSON.stringify({...meta(),[n]:m}));
const wipe=async()=>{clearTimeout(timer);current="";await idb("files","readwrite",o=>o.clear());await idb("canvas","readwrite",o=>o.clear());["mini-bi-last","mbSync","mbOwner"].forEach(k=>LS.removeItem(k))};
const digest=async t=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t))),b=>b.toString(16).padStart(2,"0")).join("");
const RECOVERY_PREFIX="__mini_bi_recovery_v1__";
const CLOUD_PRESENTATION="__mini_bi_presentation_v1__",SHARED_KEY="\u0000mini-bi-combined";
const endpoint=n=>"/api/projects/"+encodeURIComponent(n);
const stableJSON=v=>JSON.stringify(v,(_,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const fileHash=(file,canvas)=>digest(stableJSON({canvas,file:{...file,time:0}}));
const oldHash=(file,canvas)=>digest(JSON.stringify({canvas,file:{...file,time:0}}));
const docHash=doc=>digest(stableJSON(doc??null));
const state=el("span",{role:"status"});
let busy=null,hydrated=false,restoreError="",navigating=false;
const sessionToken=token(),sessionUser=LS.getItem("mbUser")||"";
function checkSession(){if(token()!==sessionToken||(LS.getItem("mbUser")||"")!==sessionUser)throw Error("บัญชีเปลี่ยน กรุณาเข้าสู่ระบบใหม่")}
async function request(...args){checkSession();const r=await call(...args);checkSession();return r}
async function restore(){
  const local=await idb("files","readonly",o=>o.getAll()),localFiles=new Map(local.map(f=>[f.name,f]));
  const hadLocal=local.length>0,remote=(await request("/api/projects")).projects||[];let prefs=null;
  for(const p of remote){
    const n=p.name,m=meta()[n]||{};
    if(n.startsWith(RECOVERY_PREFIX))continue;
    if(n===CLOUD_PRESENTATION){
      const existing=await idb("canvas","readonly",o=>o.get(SHARED_KEY)),h=await docHash(existing?.doc);
      if(existing&&m.v===p.version)continue;
      const r=await request(endpoint(n)),d=r.data;
      if(d?.kind!=="mini-bi-presentation-v1"||d.doc!=null&&!Array.isArray(d.doc.pages))throw Error("ข้อมูลแดชบอร์ดรวมไม่สมบูรณ์");
      const rh=await docHash(d.doc);
      if(existing&&m.h!==h&&rh!==h)continue;
      checkSession();if(d.doc)await idb("canvas","readwrite",o=>o.put({name:SHARED_KEY,doc:d.doc}));else if(existing)await idb("canvas","readwrite",o=>o.delete(SHARED_KEY));
      setMeta(n,{v:r.version,h:rh});prefs=d;continue;
    }
    const f=localFiles.get(n),c=f?await idb("canvas","readonly",o=>o.get(n)):null,h=f?await fileHash(f,c):null;
    if(f&&m.v===p.version)continue;
    const r=await request(endpoint(n)),d=r.data;
    if(d?.file?.name!==n||!Array.isArray(d.file.rows))continue;
    const rh=await fileHash(d.file,d.canvas);
    if(f&&m.h!==h&&m.h!==await oldHash(f,c)&&rh!==h)continue;
    checkSession();await idb("files","readwrite",o=>o.put(d.file));
    if(d.canvas?.doc)await idb("canvas","readwrite",o=>o.put({name:n,doc:d.canvas.doc}));else await idb("canvas","readwrite",o=>o.delete(n));
    setMeta(n,{v:r.version,h:rh});localFiles.set(n,d.file);
  }
  if(!hadLocal&&localFiles.size){
    const target=localFiles.has(prefs?.lastFile)?prefs.lastFile:[...localFiles.keys()][0];LS.setItem("mini-bi-last",target);
    window.restoreCanvasBoardMode?.(prefs?.boardMode);
    const route=window.getRoute?.();
    if(!route||route==="welcome")window.setRoute?.(prefs?.route==="canvas"||prefs?.doc?"canvas":"report",prefs?.doc?"Canvas":"Report",false);
  }else if(prefs)window.restoreCanvasBoardMode?.(prefs.boardMode);
  if(new URLSearchParams(location.search).get("board")==="shared")window.restoreCanvasBoardMode?.("shared");
  hydrated=true;restoreError="";
}
// Compare the actual remote content before retrying a version conflict.
async function writeProject(n,data,h,m,interactive=false){
  const hashData=d=>n===CLOUD_PRESENTATION?docHash(d?.doc):fileHash(d.file,d.canvas);
  try{return await request(endpoint(n),"PUT",{data,version:m.v||0})}catch(e){
    if(e.status!==409)throw e;
    const remote=await request(endpoint(n));
    const rh=await hashData(remote.data);
    if(rh===h)return {version:remote.version};
    const previousMatches=rh===m.h||(n!==CLOUD_PRESENTATION&&m.h===await oldHash(remote.data.file,remote.data.canvas));
    if(previousMatches)return await request(endpoint(n),"PUT",{data,version:remote.version});
    if(!interactive)throw e;
    const label=n===CLOUD_PRESENTATION?"แดชบอร์ดรวม":n;
    if(!await BIDialog.confirm("พบงานคนละฉบับบนคลาวด์: "+label+"\n\nต้องการบันทึกงานในเครื่องเป็นฉบับหลักหรือไม่? ระบบจะเก็บฉบับบนคลาวด์เดิมเป็นไฟล์สำรองในงานของฉันก่อน และจะไม่เขียนทับหากสำรองไม่สำเร็จ\n\nกด ยกเลิก เพื่อรักษาทั้งสองฉบับไว้โดยไม่เปลี่ยนแปลง",{title:"งานบนคลาวด์ไม่ตรงกัน",confirmLabel:"สำรองและบันทึก",warning:true}))throw e;
    const backup={kind:"mini-bi-recovery-v1",originalName:n,version:remote.version,data:remote.data};
    const bh=await digest(stableJSON(backup));
    const backupName=RECOVERY_PREFIX+bh.slice(0,32)+" "+label.slice(0,110);
    try{await request(endpoint(backupName),"PUT",{data:backup,version:0})}
    catch(err){
      if(err.status!==409)throw err;
      const existing=await request(endpoint(backupName));
      if(await digest(stableJSON(existing.data))!==bh)throw err;
    }
    // CAS still guards against an edit that appeared while the backup was saved.
    return await request(endpoint(n),"PUT",{data,version:remote.version});
  }
}
let lastProblem="";
async function push(interactive=false){
  await window.mbCloudReady;if(!hydrated&&interactive)await restore();if(!hydrated)throw Error(restoreError||"กู้คืนงานไม่สำเร็จ กรุณาลองใหม่");
  checkSession();await window.flushCanvas?.();
  let ok=true,problem="";
  const fail=(n,e)=>{ok=false;problem=n+": "+e.message+(e.status===409?" (มีงานฉบับอื่นในคลาวด์ — เก็บฉบับในเครื่องไว้แล้ว)":"")};
  for(const file of await idb("files","readonly",o=>o.getAll())){
    const n=file.name;
    try{
      const canvas=await idb("canvas","readonly",o=>o.get(n)),data={file,canvas},h=await fileHash(file,canvas),m=meta()[n]||{};
      if(m.h===h)continue;
      if(m.h===await oldHash(file,canvas)){setMeta(n,{v:m.v,h});continue}
      const r=await writeProject(n,data,h,m,interactive);setMeta(n,{v:r.version,h});
    }catch(e){fail(n,e)}
  }
  try{
    const shared=await idb("canvas","readonly",o=>o.get(SHARED_KEY)),m=meta()[CLOUD_PRESENTATION]||{},doc=shared?.doc??null,h=await docHash(doc);
    if((doc||m.v)&&m.h!==h){
      const prefs=window.canvasCloudState?.()||{};
      const data={kind:"mini-bi-presentation-v1",doc,lastFile:prefs.lastFile||LS.getItem("mini-bi-last")||"",route:prefs.route||"report",boardMode:prefs.boardMode||"shared"};
      const r=await writeProject(CLOUD_PRESENTATION,data,h,m,interactive);setMeta(CLOUD_PRESENTATION,{v:r.version,h});
    }
  }catch(e){fail("แดชบอร์ดรวม",e)}
  lastProblem=problem;state.textContent=ok?"☁ บันทึกแล้ว":"☁ "+problem;return ok;
}
const sync=(interactive=false)=>busy||=(token()?push(interactive):Promise.resolve(false)).catch(e=>{lastProblem=e.message;state.textContent="☁ "+e.message;return false}).finally(()=>busy=null);
async function manualSync(){if(busy)await busy;return sync(true)}
window.mbSaveNow=async()=>{if(!await manualSync())throw Error(lastProblem||"ยังบันทึกงานขึ้นคลาวด์ไม่ได้");return true};
function gate(){location.replace("/login.html")}
async function flushForNavigation(){
  if(current){clearTimeout(timer);if(!await save())throw Error("บันทึกไฟล์ในเครื่องไม่สำเร็จ")}
  await window.flushCanvas?.();if(busy)await busy;
  if(!await sync(true))throw Error("ยังบันทึกงานขึ้นคลาวด์ไม่ได้ งานยังอยู่ในเครื่อง\n"+(lastProblem||"กรุณาลองใหม่"));
}
async function mine(){
  if(navigating)return;navigating=true;document.body.inert=true;
  try{await flushForNavigation();location.assign("/mysheet")}catch(e){if(await BIDialog.confirm(e.message+"\nเปิดงานของฉันเพื่อจัดการฉบับบนคลาวด์หรือไม่? ข้อมูลในเครื่องจะยังไม่ถูกลบ",{title:"บันทึกบนคลาวด์ยังไม่สำเร็จ",confirmLabel:"เปิดงานของฉัน",warning:true}))location.assign("/mysheet")}
  finally{navigating=false;document.body.inert=false}
}
async function logout(){
  if(navigating)return;navigating=true;document.body.inert=true;
  try{await flushForNavigation();await request("/api/auth/logout","POST");LS.removeItem("mbToken");await wipe();location.reload()}
  finally{navigating=false;document.body.inert=false}
}
if(!token())return gate();
const user=LS.getItem("mbUser")||"",owner=LS.getItem("mbOwner");
if(owner&&owner!==user){wipe().then(()=>{LS.setItem("mbOwner",user);location.replace("/")});return}
LS.setItem("mbOwner",user);
document.body.inert=true;
window.mbCloudReady=restore().catch(e=>{restoreError=e.message;state.textContent="☁ "+e.message}).finally(()=>{document.body.inert=false});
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
const cloud=railButton("ตรวจสอบการบันทึก",icons.cloud,()=>manualSync());
window.openMySheets=()=>{closeProfile();return mine()};
const projects=railButton("งานของฉัน",icons.folder,window.openMySheets);
const profile=railButton("โปรไฟล์ ("+user+")",icons.user,()=>toggleProfile());
profile.setAttribute("aria-expanded","false");profile.setAttribute("aria-controls","mbprofile");
const signout=railButton("ออกจากระบบ",icons.logout,()=>{closeProfile();logout().catch(e=>BIDialog.alert(e.message))});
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
paintStatus();sync();setInterval(()=>{if(!navigating)sync()},5000);
})();

