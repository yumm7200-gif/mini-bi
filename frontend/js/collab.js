/* Collaboration state never enters personal IndexedDB or normal cloud sync. */
(function(root,factory){
  const util=factory();if(typeof module==="object"&&module.exports){module.exports=util;return}
  root.BICollab=util;
  const owner=location.pathname==="/canvas/project",id=new URLSearchParams(location.search).get("id");
  if(location.pathname!=="/collab"&&(!owner||!id))return;
  const API="https://mini-bi.onrender.com/api/"+(owner?"canvas-projects/":"collab/");
  root.canvasProjectOwner=owner;root.canvasProjectId=owner?id:null;
  const session=localStorage.getItem("mbToken"),clientId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
  const gate=document.getElementById("welcome"),app=document.getElementById("app"),node=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
  let debounce=null,activeSync=null,pointerDown=false,syncProblem="";
  let base=null,revision=0,fileRevision=0,token="",selected=[],locked=new Set(),timer=null,expiryTimer=null,busy=false,stopped=false,conflict=null,opening=false;
  const status=t=>{const n=document.getElementById("cv-collab-status");if(n)n.textContent=t};
  const accountOk=()=>!!session&&session===localStorage.getItem("mbToken");
  const current=()=>root.collabDoc?.();
  const changed=()=>base&&current()&&util.key(current())!==util.key(base);
  const editing=()=>pointerDown||root.collabBusy();
  function showGate(title,message){
    gate.hidden=false;gate.replaceChildren();const card=node("section");card.className="wcard";
    card.append(node("h2",title),node("p",message));gate.append(card);return card;
  }
  function stop(message){
    stopped=true;clearInterval(timer);clearTimeout(expiryTimer);clearTimeout(debounce);token="";base=null;conflict=null;selected=[];locked.clear();root.collabClear?.();app.hidden=true;
    const card=showGate("ไม่สามารถเข้าถึงงานร่วมกัน",message);const a=node("a","กลับ Mini BI");a.href=owner?"/canvas/project":"/";card.append(a);
  }
  async function api(suffix,body){
    if(!accountOk())throw Object.assign(Error("กรุณาเข้าสู่ระบบใหม่"),{status:401});
    const r=await fetch(API+id+suffix,{method:body===undefined?"GET":"POST",cache:"no-store",referrerPolicy:"no-referrer",headers:{"Authorization":"Bearer "+session,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)}),data=await r.json().catch(()=>({}));
    if(!accountOk())throw Object.assign(Error("บัญชีเปลี่ยน"),{status:401});
    if(!r.ok)throw Object.assign(Error(data.message||"เชื่อมต่อไม่สำเร็จ"),{status:r.status,data});return data;
  }
  function login(){
    const card=showGate("เข้าสู่ระบบเพื่อแก้ไขร่วมกัน","ใช้บัญชี Mini BI ของคุณเองเพื่อเปิดงานที่ได้รับแชร์");
    const a=node("a","เข้าสู่ระบบ");a.className="btn-primary";a.href="/login.html?"+(owner?"project":"collab")+"="+encodeURIComponent(id);card.append(a);
  }
  function expiry(at){clearTimeout(expiryTimer);if(!at)return;const ms=new Date(at).getTime()-Date.now();if(ms<=0)return stop("ลิงก์หมดอายุแล้ว");expiryTimer=setTimeout(()=>expiry(at),Math.min(ms,2147483647))}
  function presence(r){
    locked=new Set(r.locked||[]);const n=document.getElementById("cv-collab-online");if(n)n.textContent="● ออนไลน์ "+(r.online||1)+" คน";
    expiry(r.expiresAt);
  }
  async function start(password){
    if(opening)return;opening=true;
    try{
      const r=await api("/open",{clientId,password});token=r.token;revision=r.revision;fileRevision=r.fileRevision||0;base=util.clean(r.doc);root.canvasProjectTitle=r.title||"งานนำเสนอ";root.openCollabCanvas(base,r.files);document.title="Mini BI — "+(r.title||"งานร่วมกัน");presence(r);status("บันทึกบนคลาวด์แล้ว");timer=setInterval(sync,2500);
      if(owner&&new URLSearchParams(location.search).get("share")==="edit"){
        const next=new URL(location.href);next.searchParams.delete("share");history.replaceState(null,"",next.pathname+next.search+next.hash);
        root.openProjectPresentationShare?.("edit");
      }
    }finally{opening=false}
  }
  async function init(){
    document.documentElement.classList.add("bi-collab");document.getElementById("rgroups").hidden=true;document.getElementById("tabs").hidden=true;
    if(!/^[a-f0-9]{48}$/.test(id||""))return stop("ไม่พบลิงก์");
    if(!session)return login();
    try{
      const meta=await api("");if(!meta.requiresPassword)return await start("");
      const card=showGate("รหัสผ่านงานร่วมกัน","กรอกรหัสผ่านจากเจ้าของลิงก์");
      const form=node("form"),input=node("input"),submit=node("button","เปิดงาน"),message=node("p");
      input.type="password";input.required=true;input.autocomplete="current-password";input.maxLength=128;submit.type="submit";message.setAttribute("role","status");form.append(input,submit,message);card.append(form);
      form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{await start(input.value);input.value=""}catch(err){input.value="";if(err.status===410)return stop(err.message);message.textContent=err.message}finally{submit.disabled=false}};
    }catch(e){if(e.status===401)return login();stop(e.message)}
  }
  root.collabSelection=ids=>{selected=ids};
  addEventListener("pointerdown",e=>{if(e.target.closest?.("#cvstage"))pointerDown=true},true);
  for(const type of ["pointerup","pointercancel","blur"])addEventListener(type,()=>{pointerDown=false},true);
  root.collabLocked=id=>locked.has(id);
  root.collabEdited=()=>{status("กำลังรอบันทึกบนคลาวด์…");clearTimeout(debounce);debounce=setTimeout(sync,600)};
  function sync(){return activeSync||=(syncNow().finally(()=>activeSync=null))}
  async function syncNow(){
    if(busy||stopped||!base)return;busy=true;syncProblem="";
    try{
      if(!accountOk())return stop("เซสชันเข้าสู่ระบบสิ้นสุด");
      const local=util.clean(current()),dirty=util.key(local)!==util.key(base);
      const body={clientId,token,revision,fileRevision,selected};
      if(dirty&&!conflict&&!pointerDown&&!document.querySelector("[contenteditable=true]"))body.doc=local;
      let r;try{r=await api("/sync",body)}catch(e){
        if(e.status!==409)throw e;r=e.data;syncProblem=e.message;presence(r);applyFiles(r);
        if(r.reason==="locked"){status("วัตถุกำลังถูกแก้ไขโดยสมาชิกอื่น · รอบันทึก");return}
        const latest=util.clean(current()),merged=util.merge(base,latest,util.clean(r.doc));
        if(merged&&!editing()){base=util.clean(r.doc);revision=r.revision;root.collabApply(merged);status("รวมการเปลี่ยนแปลงแล้ว · รอบันทึก");return}
        if(merged){status("มีการแก้ไขจากสมาชิกอื่น · คลิกพื้นที่ว่างเพื่อรวมงาน");return}
        conflict={doc:util.clean(r.doc),revision:r.revision};status("การแก้ไขชนกัน · กดแก้ไขงานชนกัน");return;
      }
      presence(r);
      if(stopped)return;applyFiles(r);
      if(conflict){if(r.doc)conflict={doc:util.clean(r.doc),revision:r.revision};return}
      if(body.doc){base=local;revision=r.revision;status(changed()?"กำลังรอบันทึก…":"บันทึกบนคลาวด์แล้ว")}
      else if(r.doc){if(!editing()&&!changed()){base=util.clean(r.doc);revision=r.revision;root.collabApply(base);status("อัปเดตจากสมาชิกอื่นแล้ว")}else status("มีงานใหม่ · คลิกพื้นที่ว่างเพื่ออัปเดต")}
      else status(dirty?"รอบันทึก…":"บันทึกบนคลาวด์แล้ว");
    }catch(e){syncProblem=e.message;if([401,404,410].includes(e.status))stop(e.message);else status("บันทึกยังไม่สำเร็จ · "+e.message)}finally{busy=false}
  }
  function applyFiles(r){if(Array.isArray(r.files)){fileRevision=r.fileRevision||0;root.collabSetFiles?.(r.files)}}
  root.flushProjectCollab=async()=>{
    if(stopped||!base)throw Error("ยังไม่ได้เปิดโปรเจกต์");
    await root.flushCanvas?.();await sync();if(changed()||conflict||stopped||syncProblem)throw Error(syncProblem||"ยังมีงานที่ไม่ได้บันทึก กรุณารอหรือแก้ไขงานชนกันก่อน");
  };
  root.downloadCollab=async()=>{
    try{
      await root.flushProjectCollab();
      // Revalidate currently active access on the backend at download time.
      const r=await api("/sync",{clientId,token,revision,fileRevision,selected,download:true});if(!r.download)throw Error("ดาวน์โหลดไม่ได้");
      const href=URL.createObjectURL(new Blob([JSON.stringify(r.download)],{type:"application/json"})),a=node("a");a.href=href;a.download=(r.download.title||"mini-bi").replace(/[\\/:*?"<>|]/g,"_")+".minibi";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
    }catch(e){if([401,410].includes(e.status))stop(e.message);else alert(e.message)}
  };
  root.importProjectData=async files=>{
    if(!owner||stopped)return;
    try{
      await root.flushProjectCollab();
      const result=await cvImportFiles(files,true);if(!result.records.length)throw Error("ไม่พบข้อมูลที่นำเข้าได้");
      if(!confirm("เพิ่มข้อมูลเต็มของ "+result.records.map(f=>f.name).join(", ")+" ในโปรเจกต์นี้? ผู้ที่มีลิงก์แก้ไขที่ยังใช้งานอยู่จะเข้าถึงข้อมูลใหม่ได้"))return;
      await api("/files",{files:result.records});await sync();
      if(result.errors.length)alert("เปิดบางไฟล์ไม่ได้: "+result.errors.join(", "));
    }catch(e){alert(e.message)}
  };
  root.resolveCollab=()=>{
    if(!conflict)return alert("ไม่พบการแก้ไขชนกัน");
    if(!confirm("ใช้ฉบับล่าสุดบนคลาวด์หรือไม่? การแก้ไขในเครื่องที่ยังไม่บันทึกจะถูกแทนที่ (ดาวน์โหลดสำเนา JSON ก่อน)"))return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(current())],{type:"application/json"})),a=node("a");a.href=url;a.download="mini-bi-unsaved-collab.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    base=conflict.doc;revision=conflict.revision;conflict=null;root.collabApply(base);status("โหลดงานล่าสุดแล้ว");
  };
  root.leaveCollab=async()=>{await sync();if(changed()&&!confirm("ยังมีงานที่ไม่ได้บันทึก ต้องการออกหรือไม่?"))return;stopped=true;location.assign(owner?"/canvas/project":"/")};
  addEventListener("beforeunload",e=>{if(!stopped&&changed()){e.preventDefault();e.returnValue=""}});
  addEventListener("storage",e=>{if(e.key==="mbToken"&&!accountOk())stop("บัญชีเปลี่ยนหรือออกจากระบบ")});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)sync()});
  init();
})(typeof window!=="undefined"?window:globalThis,function(){
  const key=v=>JSON.stringify(v,(_,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  const clean=v=>({...v,cur:0});
  const same=(a,b)=>key(a)===key(b);
  const pick=(b,l,r)=>same(l,b)?{value:r}:same(r,b)||same(l,r)?{value:l}:null;
  // Merge independently changed objects; reject true overlaps or competing page structure.
  function merge(base,local,remote){
    if(same(local,base))return remote;if(same(remote,base)||same(local,remote))return local;
    if(base.pages.length!==local.pages.length||base.pages.length!==remote.pages.length)return null;
    const out={};for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
      if(k==="pages"||k==="cur")continue;const v=pick(base[k],local[k],remote[k]);if(!v)return null;if(v.value!==undefined)out[k]=v.value;
    }
    out.cur=0;out.pages=[];
    for(let i=0;i<base.pages.length;i++){
      const [b,l,r]=[base,local,remote].map(d=>d.pages[i]),strip=p=>Object.fromEntries(Object.entries(p).filter(([k])=>k!=="items")),page=pick(strip(b),strip(l),strip(r));if(!page)return null;
      const [bm,lm,rm]=[b,l,r].map(p=>new Map(p.items.map(it=>[it.id,it]))),items=new Map();
      for(const id of new Set([...bm.keys(),...lm.keys(),...rm.keys()])){const v=pick(bm.get(id),lm.get(id),rm.get(id));if(!v)return null;if(v.value!==undefined)items.set(id,v.value)}
      const order=pick([...bm.keys()],[...lm.keys()],[...rm.keys()]);if(!order)return null;
      out.pages.push({...page.value,items:order.value.filter(id=>items.has(id)).map(id=>items.get(id))});
    }
    return out;
  }
  return {key,clean,merge};
});
