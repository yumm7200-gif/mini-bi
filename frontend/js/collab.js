/* Collaboration state never enters personal IndexedDB or normal cloud sync. */
(function(root,factory){
  const util=factory();if(typeof module==="object"&&module.exports){module.exports=util;return}
  root.BICollab=util;
  const params=new URLSearchParams(location.search),owner=location.pathname==="/canvas/project",id=params.get("id");
  if(location.pathname!=="/collab"&&(!owner||!params.has("id")))return;
  const API="https://mini-bi.onrender.com/api/"+(owner?"canvas-projects/":"collab/");
  root.canvasProjectOwner=owner;root.canvasProjectId=owner?id:null;
  const session=localStorage.getItem("mbToken"),clientId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
  const gate=document.getElementById("welcome"),app=document.getElementById("app"),node=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
  const delta=root.BICanvasDelta;
  const SAVE_DELAY=600,ACTIVE_POLL=1500,IDLE_POLL=3000;
  let queued=false,queuedForce=false,retryAt=0,lockTimer=null,lastSelection=[];
  let liveMode=false,socket=null,liveReady=false,epoch=null,durableBase=null,durableRevision=0,reconnectTimer=null,requestSerial=0,livePeers=[],liveSendTimer=null,pendingRequests=new Map(),durableFull=false,pendingDurable=null,previewTimer=null,previewPositions=[];
  let debounce=null,activeSync=null,pointerDown=false,syncProblem="",draftProblem=false,recoveredRecord=null,lastSavedAt=0,recoveryPending=false,deltaEnabled=false,forceFull=false,saveDue=0,online=1;
  const recovery=owner?util.recoveryStore(localStorage,localStorage.getItem("mbUser")||"",id,clientId):null;
  let selfPeer=null,rosterKey="",roster=null,peerView="canvas",peerPage=0;
  let base=null,revision=0,fileRevision=0,token="",selected=[],locked=new Set(),timer=null,expiryTimer=null,busy=false,stopped=false,conflict=null,opening=false;
  const status=t=>{const n=document.getElementById("cv-collab-status");if(n)n.textContent=t};
  const accountOk=()=>!!session&&session===localStorage.getItem("mbToken");
  const current=()=>root.collabDoc?.();
  const changed=()=>base&&current()&&util.key(current())!==util.key(base);
  const editing=()=>pointerDown||root.collabBusy();
  const unsaved=()=>liveMode?durableBase&&current()&&util.key(util.clean(current()))!==util.key(durableBase):changed();
  const viewNames={canvas:"Canvas",report:"Report",table:"Table",model:"Model",dax:"DAX",tmdl:"TMDL"};
  function paintRoster(){
    if(stopped||!base)return;
    const host=document.getElementById("ribbon")?.querySelector?.("h1");if(!host)return;
    if(!roster){roster=node("details");roster.id="cv-presence-roster";roster.className="cv-presence-roster";roster.append(node("summary"),node("div"));host.append(roster)}
    const people=[selfPeer||{name:localStorage.getItem("mbUser")||"คุณ",owner,color:"#64748b",view:peerView,page:peerPage},...livePeers];
    const key=JSON.stringify([liveReady,online,people.map(p=>[p.name,p.color,p.owner,p.view,p.page])]);if(key===rosterKey)return;rosterKey=key;
    const [summary,list]=roster.children;summary.replaceChildren();
    for(const p of people.slice(0,3)){const chip=node("span",p.name);chip.className="cv-presence-chip";chip.title=p.name;chip.style.setProperty("--peer-color",/^#[0-9a-f]{6}$/i.test(p.color)?p.color:"#64748b");summary.append(chip)}
    summary.append(node("span",liveReady?"ออนไลน์ "+online+" คน":online>1?"ออนไลน์ "+online+" คน":"คุณ"));
    list.className="cv-presence-list";list.replaceChildren(node("strong","ผู้ร่วมงาน"));
    people.forEach((p,i)=>{const row=node("div"),dot=node("span"),info=node("div");row.className="cv-presence-person";dot.className="cv-presence-dot";dot.style.setProperty("--peer-color",/^#[0-9a-f]{6}$/i.test(p.color)?p.color:"#64748b");const title=node("strong",p.name+(i===0?" (คุณ)":"")),where=viewNames[p.view]||"Canvas";info.append(title,node("small",(p.owner?"เจ้าของ · ":"ผู้ร่วมแก้ไข · ")+where+(p.view==="canvas"&&Number.isInteger(p.page)?" · หน้า "+(p.page+1):"")));row.append(dot,info);list.append(row)});
    if(!liveReady&&online>1)list.append(node("small","รอการเชื่อมต่อเรียลไทม์เพื่อแสดงชื่อคนอื่น"));
  }
  root.collabPresenceLocation=(view,page)=>{
    const nextView=viewNames[view]?view:"canvas",nextPage=Number.isInteger(page)&&page>=0?page:peerPage;
    if(peerView===nextView&&peerPage===nextPage)return;
    peerView=nextView;peerPage=nextPage;if(nextView!=="canvas"){selected=[];pointerDown=false}
    if(selfPeer){selfPeer={...selfPeer,view:peerView,page:peerPage}}paintRoster();lockSoon();
  };
  function paintPeers(){
    const stage=document.getElementById("cvstage");if(!stage?.querySelectorAll)return;
    for(const n of stage.querySelectorAll(".cv-live-peer-frame"))n.remove();
    if(stage.closest(".cvp"))return;
    const items=new Map([...stage.children].filter(n=>n.dataset?.id).map(n=>[n.dataset.id,n]));
    for(const peer of livePeers)for(const id of peer.selected||[]){
      if(peer.view&&peer.view!=="canvas"||Number.isInteger(peer.page)&&peer.page!==peerPage)continue;
      const item=items.get(id);if(!item)continue;
      const active=peer.active?.includes(id),frame=node("span"),label=node("span",peer.name+(active?" · กำลังแก้ไข":""));frame.className="cv-live-peer-frame"+(active?" cv-live-peer-active":"");label.className="cv-live-peer-name";
      frame.style.setProperty("--peer-color",/^#[0-9a-f]{6}$/i.test(peer.color)?peer.color:"#2563eb");frame.append(label);
      const pos=active&&peer.preview?.find(p=>p.id===id);
      if(pos){frame.classList.add("cv-live-peer-preview");Object.assign(frame.style,{inset:"auto",left:pos.x+"px",top:pos.y+"px",width:pos.w+"px",height:pos.h+"px"});stage.append(frame)}else item.append(frame);
    }
  }
  root.collabPaintPresence=paintPeers;
  root.collabPreviewDrag=items=>{
    if(!liveReady||!pointerDown)return;
    previewPositions=items.filter(it=>["x","y","w","h"].every(k=>Number.isFinite(it[k]))).map(({id,x,y,w,h})=>({id,x,y,w,h}));
    if(!previewTimer)previewTimer=setTimeout(()=>{previewTimer=null;if(liveReady&&pointerDown)wsSend({type:"preview",positions:previewPositions})},80);
  };
  function wsSend(b){if(socket?.readyState===1)socket.send(JSON.stringify(b))}
  function clearRequests(){for(const p of pendingRequests.values()){clearTimeout(p.timer);p.reject(Error("การเชื่อมต่อแบบเรียลไทม์ขาดหาย"))}pendingRequests.clear()}
  function liveRequest(body,force){
    if(!liveReady)return Promise.reject(Error("กำลังเชื่อมต่อใหม่"));
    return new Promise((resolve,reject)=>{
      const requestId=++requestSerial,timer=setTimeout(()=>{pendingRequests.delete(requestId);reject(Error("เซิร์ฟเวอร์ตอบช้า"));socket?.close()},10000);
      pendingRequests.set(requestId,{resolve,reject,timer});wsSend({...body,type:"sync",requestId,flush:force,durableFull});
    });
  }
  function onDurable(r){
    const previousDurable=durableRevision;
    if(r.savedRevision>revision){if(r.savedDelta||r.savedDoc)pendingDurable=r;else durableFull=true;return}
    if(pendingDurable&&pendingDurable.savedRevision<=revision){const pending=pendingDurable;pendingDurable=null;if(pending.savedRevision>durableRevision)onDurable(pending)}
    if(r.savedRevision<durableRevision)return;
    if(r.savedDoc){durableBase=util.clean(r.savedDoc);durableRevision=r.savedRevision;durableFull=false}
    else if(r.savedDelta&&r.fromSavedRevision===durableRevision){try{durableBase=util.clean(delta.apply(durableBase,r.savedDelta));durableRevision=r.savedRevision}catch{durableFull=true}}
    else if(r.savedRevision===revision&&base){durableBase=base;durableRevision=r.savedRevision;durableFull=false}
    else if(r.savedRevision!==undefined&&r.savedRevision>durableRevision)durableFull=true;
    if(durableRevision===r.savedRevision){if(durableRevision>previousDurable)lastSavedAt=Date.now();if(recoveredRecord&&!unsaved()){try{recovery?.removeIfUnchanged(recoveredRecord);recoveredRecord=null}catch{}}savedStatus()}
  }
  function connectLive(){
    if(stopped||!liveMode||!accountOk())return;
    clearTimeout(reconnectTimer);if(socket&&socket.readyState<=1)return;
    liveReady=false;status("กำลังเชื่อมต่อแบบเรียลไทม์…");
    const ws=socket=new WebSocket("wss://mini-bi.onrender.com/api/live-collab");
    ws.onopen=()=>wsSend({type:"join",owner,id,clientId,token,session});
    ws.onmessage=e=>{
      if(ws!==socket||stopped||!accountOk())return;
      let r;try{r=JSON.parse(e.data)}catch{return}
      if(r.type==="joined"){
        const remote=util.clean(r.doc),latest=util.clean(current()),mergeBase=epoch&&epoch!==r.epoch?durableBase:base;
        const merged=util.merge(mergeBase||base,latest,remote);epoch=r.epoch;liveReady=true;base=remote;revision=r.revision;
        durableBase=util.clean(r.savedDoc||r.doc);durableRevision=r.savedRevision;durableFull=false;pendingDurable=null;
        fileRevision=r.fileRevision||0;if(Array.isArray(r.files))root.collabSetFiles?.(r.files);
        if(merged){if(util.key(latest)!==util.key(merged))root.collabApply(merged)}
        else if(!merged){conflict={doc:remote,revision:r.revision};status("การแก้ไขชนกัน · กดแก้ไขงานชนกัน")}
        presence(r);lockSoon();checkpoint();if(!conflict)savedStatus();schedulePoll();if(changed()&&!recoveryPending&&!conflict)root.collabEdited();return;
      }
      if(r.type==="presence"){presence(r);return}
      if(r.type==="changed"){if(liveReady)sync();return}
      if(r.type==="saved"){onDurable(r);return}
      if(r.type==="saveError"){status(r.message);return}
      if(r.type==="reply"){
        const p=pendingRequests.get(r.requestId);if(!p)return;pendingRequests.delete(r.requestId);clearTimeout(p.timer);
        if(r.error)p.reject(Error(r.error));else if(r.reason)p.reject(Object.assign(Error(r.message),{status:409,data:r}));else p.resolve(r);
      }
    };
    ws.onerror=()=>{};
    ws.onclose=e=>{
      if(ws!==socket)return;socket=null;liveReady=false;clearRequests();livePeers=[];selfPeer=null;online=1;paintPeers();paintRoster();checkpoint();
      if(stopped)return;if([4401,4410].includes(e.code))return stop("เซสชันหรือลิงก์แก้ไขสิ้นสุดแล้ว");
      status("การเชื่อมต่อขาดหาย · กำลังเชื่อมต่อใหม่");reconnectTimer=setTimeout(connectLive,1200);
    };
  }
  function checkpoint(){
    if(!recovery||!base||!accountOk()||stopped||(recoveryPending&&!recoveredRecord))return;
    try{if(unsaved()){recovery.write(liveMode&&durableBase?durableBase:base,util.clean(current()));draftProblem=false}else{recovery.clear();draftProblem=false}}
    catch{draftProblem=true}
  }
  function savedStatus(){
    checkpoint();
    status(unsaved()?(draftProblem?"รอบันทึก · พื้นที่กู้คืนในเครื่องไม่เพียงพอ":(liveMode?(changed()?"กำลังรอซิงก์…":"ซิงก์แล้ว · รอบันทึกบนคลาวด์ (10 วิ)"):"รอบันทึกบนคลาวด์…")):"บันทึกบนคลาวด์แล้ว · "+new Date(lastSavedAt||Date.now()).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",second:"2-digit"}));
  }
  function offerRecovery(files){
    if(!recovery)return false;
    let record;try{record=recovery.latest(base)}catch{return false}
    if(!record)return false;
    let merged=null;try{merged=util.merge(record.base,record.doc,base)}catch{}const dialog=node("dialog");dialog.className="share-dialog cp-save-dialog";
    const heading=node("h2","พบงานที่ยังไม่ได้บันทึก"),detail=node("p",merged?"พบฉบับกู้คืนในเบราว์เซอร์จากครั้งก่อน คุณสามารถกู้คืนการแก้ไขที่ยังไม่ถึงคลาวด์ได้":"ฉบับกู้คืนแก้ไขชนกับงานบนคลาวด์ เพื่อไม่ให้ทับงานของคนอื่น กรุณาดาวน์โหลดฉบับกู้คืนแล้วเปิดเป็นโปรเจกต์แยก");
    detail.className="share-caption";
    const actions=node("div");actions.className="cp-dialog-actions";
    const button=(label,fn,primary=false)=>{const b=node("button",label);b.type="button";if(primary)b.className="share-primary";b.onclick=fn;return b};
    const download=()=>{const href=URL.createObjectURL(new Blob([JSON.stringify({kind:"mini-bi-canvas-project-v1",version:1,title:(root.canvasProjectTitle||"งานนำเสนอ")+" (กู้คืน)",doc:record.doc,files})],{type:"application/json"})),a=node("a");a.href=href;a.download="mini-bi-recovery.minibi";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000)};
    actions.append(button("ดาวน์โหลดฉบับกู้คืน",download),button("ข้ามไว้ก่อน",()=>dialog.close()));
    if(merged)actions.append(button("กู้คืนงาน",()=>{if(!accountOk()||stopped)return;const next=util.merge(record.base,record.doc,base);if(!next){detail.textContent="งานบนคลาวด์เปลี่ยนแล้ว กรุณาดาวน์โหลดฉบับกู้คืน";return}recoveredRecord=record;root.collabApply(next);checkpoint();dialog.close();root.collabEdited()},true));
    dialog.append(heading,detail,actions);document.body.append(dialog);dialog.addEventListener("keydown",e=>e.stopPropagation());dialog.addEventListener("close",()=>{recoveryPending=false;dialog.remove();savedStatus()},{once:true});recoveryPending=true;dialog.showModal();return true;
  }
  function showGate(title,message){
    gate.hidden=false;gate.replaceChildren();const card=node("section");card.className="wcard";
    card.append(node("h2",title),node("p",message));gate.append(card);root.finishProjectOpening?.();return card;
  }
  function stop(message){
    stopped=true;clearTimeout(timer);clearTimeout(expiryTimer);clearTimeout(debounce);clearTimeout(lockTimer);clearTimeout(reconnectTimer);clearTimeout(liveSendTimer);clearTimeout(previewTimer);socket?.close();clearRequests();livePeers=[];selfPeer=null;roster?.remove();roster=null;paintPeers();token="";base=null;conflict=null;selected=[];locked.clear();root.collabClear?.();app.hidden=true;
    const card=showGate(owner?"ไม่สามารถเปิดโปรเจกต์":"ไม่สามารถเข้าถึงงานร่วมกัน",message);const a=node("a",owner?"กลับรายการโปรเจกต์":"กลับ Mini BI");a.href=owner?"/canvas/project":"/";card.append(a);
  }
  async function api(suffix,body){
    if(!accountOk())throw Object.assign(Error("กรุณาเข้าสู่ระบบใหม่"),{status:401});
    const r=await fetch(API+id+suffix,{method:body===undefined?"GET":"POST",cache:"no-store",referrerPolicy:"no-referrer",headers:{"Authorization":"Bearer "+session,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)}),data=await r.json().catch(()=>({}));
    if(!accountOk())throw Object.assign(Error("บัญชีเปลี่ยน"),{status:401});
    if(r.status===429)retryAt=Date.now()+Math.max(5000,(Number(r.headers?.get("Retry-After"))||0)*1000);
    if(!r.ok)throw Object.assign(Error(data.message||"เชื่อมต่อไม่สำเร็จ"),{status:r.status,data});return data;
  }
  function login(){
    const card=showGate(owner?"เข้าสู่ระบบเพื่อเปิดโปรเจกต์":"เข้าสู่ระบบเพื่อแก้ไขร่วมกัน",owner?"เข้าสู่ระบบด้วยบัญชีเจ้าของโปรเจกต์":"ใช้บัญชี Mini BI ของคุณเองเพื่อเปิดงานที่ได้รับแชร์");
    const a=node("a","เข้าสู่ระบบ");a.className="btn-primary";a.href="/login.html?"+(owner?"project":"collab")+"="+encodeURIComponent(id);card.append(a);
  }
  function expiry(at){clearTimeout(expiryTimer);if(!at)return;const ms=new Date(at).getTime()-Date.now();if(ms<=0)return stop("ลิงก์หมดอายุแล้ว");expiryTimer=setTimeout(()=>expiry(at),Math.min(ms,2147483647))}
  function presence(r){
    online=r.online||1;locked=new Set(r.locked||[]);const n=document.getElementById("cv-collab-online");if(n)n.textContent="● ออนไลน์ "+(r.online||1)+" คน";
    expiry(r.expiresAt);if(stopped)return;if(r.self)selfPeer=r.self;if(Array.isArray(r.peers)){livePeers=r.peers;paintPeers()}paintRoster()
  }
  async function start(password){
    if(opening)return;opening=true;
    try{
      const r=await api("/open",{clientId,password});token=r.token;revision=r.revision;fileRevision=r.fileRevision||0;base=util.clean(r.doc);root.canvasProjectTitle=r.title||"งานนำเสนอ";root.openCollabCanvas(base,r.files);root.finishProjectOpening?.();document.title="Mini BI — "+(r.title||"งานร่วมกัน");presence(r);lastSavedAt=Date.now();status("เปิดฉบับที่บันทึกบนคลาวด์แล้ว");
      const recovering=offerRecovery(r.files);if(!recovering)savedStatus();deltaEnabled=!!delta&&r.deltaVersion===1;liveMode=r.liveVersion===1&&typeof WebSocket!=="undefined"&&!!delta;durableBase=base;durableRevision=revision;if(liveMode)connectLive();schedulePoll();
      if(owner&&!recovering&&new URLSearchParams(location.search).get("share")==="edit"){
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
      if(owner)return await start("");
      const meta=await api("");if(/^[a-f0-9]{48}$/.test(meta.ownerProjectId||"")){location.replace("/canvas/project?id="+encodeURIComponent(meta.ownerProjectId));return}if(!meta.requiresPassword)return await start("");
      const card=showGate("รหัสผ่านงานร่วมกัน","กรอกรหัสผ่านจากเจ้าของลิงก์");
      const form=node("form"),input=node("input"),submit=node("button","เปิดงาน"),message=node("p");
      input.type="password";input.required=true;input.autocomplete="current-password";input.maxLength=128;submit.type="submit";message.setAttribute("role","status");form.append(input,submit,message);card.append(form);
      form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{await start(input.value);input.value=""}catch(err){input.value="";if(err.status===410)return stop(err.message);message.textContent=err.message}finally{submit.disabled=false}};
    }catch(e){if(e.status===401)return login();stop(e.message)}
  }
  const activeSelection=()=>peerView==="canvas"&&(editing()||changed())?selected:[];
  function lockSoon(){
    clearTimeout(lockTimer);if(stopped||!base)return;
    lockTimer=setTimeout(()=>{if(util.key(activeSelection())!==util.key(lastSelection)||liveMode)sync()},liveMode?30:160);
  }
  root.collabSelection=ids=>{selected=peerView==="canvas"?ids:[];lockSoon()};
  addEventListener("pointerdown",e=>{if(e.target.closest?.("#cvstage,#cvprops")){pointerDown=true;lockSoon()}},true);
  for(const type of ["pointerup","pointercancel","blur"])addEventListener(type,()=>{pointerDown=false;lockSoon()},true);
  root.collabLocked=id=>locked.has(id);
  root.collabEdited=()=>{checkpoint();if(!changed())return;if(liveMode){status("กำลังซิงก์ · รอบันทึกบนคลาวด์");saveDue=Date.now();if(!liveSendTimer)liveSendTimer=setTimeout(()=>{liveSendTimer=null;sync()},80);return;}status(draftProblem?"กำลังบันทึก · พื้นที่กู้คืนในเครื่องไม่เพียงพอ":"กำลังรอบันทึกบนคลาวด์…");saveDue=Date.now()+SAVE_DELAY;clearTimeout(debounce);debounce=setTimeout(()=>sync(),SAVE_DELAY)};
  function schedulePoll(){
    clearTimeout(timer);if(stopped)return;
    const delay=liveMode?5000:document.hidden?8000:(!owner||online>1?ACTIVE_POLL:IDLE_POLL);
    timer=setTimeout(async()=>{try{await sync()}finally{schedulePoll()}},Math.max(delay,retryAt-Date.now()));
  }
  function receivedDoc(r){
    if(r.doc){forceFull=false;return util.clean(r.doc)}
    if(!r.deltas)return null;
    try{
      let doc=base,rev=revision;
      for(const entry of r.deltas){if(entry.from!==rev||entry.to!==rev+1)throw Error("Invalid delta revision");doc=delta.apply(doc,entry.delta);rev=entry.to}
      if(rev!==r.revision)throw Error("Incomplete delta");forceFull=false;return util.clean(doc);
    }catch{forceFull=true;throw Error("รอข้อมูลฉบับเต็มเพื่อซิงก์ใหม่")}
  }
  function sync(force=false){
    if(stopped||Date.now()<retryAt||liveMode&&!liveReady)return Promise.resolve();
    if(activeSync){queued=true;queuedForce||=force;return activeSync}
    return activeSync=syncNow(force).finally(()=>{activeSync=null;if(queued&&!stopped){const nextForce=queuedForce;queued=queuedForce=false;setTimeout(()=>sync(nextForce),0)}});
  }
  async function syncNow(force=false){
    if(busy||stopped||!base)return;busy=true;syncProblem="";
    try{
      if(!accountOk())return stop("เซสชันเข้าสู่ระบบสิ้นสุด");
      const local=util.clean(current()),dirty=util.key(local)!==util.key(base);
      const body={clientId,token,revision,fileRevision,selected:activeSelection(),...(liveMode?{focus:peerView==="canvas"?selected:[],view:peerView,page:peerPage}:{}),...(deltaEnabled?{deltaVersion:1,...(forceFull?{forceFull:true}:{})}:{})};
      if(dirty&&!conflict&&!recoveryPending&&!pointerDown&&(liveMode||!document.querySelector("[contenteditable=true]"))&&(force||Date.now()>=saveDue)){
        if(deltaEnabled){const patch=delta.diff(base,local);if(delta.hasChanges(patch))body.delta=patch}else body.doc=local;
      }
      const sent=body.delta!==undefined||body.doc!==undefined;
      let r;try{r=await (liveMode?liveRequest(body,force):api("/sync",body));lastSelection=body.selected}catch(e){
        if(e.status!==409)throw e;r=e.data;lastSelection=body.selected;syncProblem=e.message;presence(r);applyFiles(r);
        if(r.reason==="live"){status(r.message);return}
        if(r.reason==="locked"){status("วัตถุกำลังถูกแก้ไขโดยสมาชิกอื่น · รอบันทึก");return}
        const remote=receivedDoc(r);if(!remote)throw Error("ไม่ได้รับข้อมูลล่าสุด");const latest=util.clean(current()),merged=util.merge(base,latest,remote);
        if(merged&&!editing()){base=remote;revision=r.revision;root.collabApply(merged);if(liveMode)onDurable(r);checkpoint();status("รวมการเปลี่ยนแปลงแล้ว · รอบันทึก");clearTimeout(debounce);debounce=setTimeout(()=>sync(),Math.max(200,saveDue-Date.now()));return}
        if(merged){status("มีการแก้ไขจากสมาชิกอื่น · คลิกพื้นที่ว่างเพื่อรวมงาน");return}
        conflict={doc:remote,revision:r.revision};status("การแก้ไขชนกัน · กดแก้ไขงานชนกัน");return;
      }
      const beforeOnline=online;presence(r);if(beforeOnline!==online)schedulePoll();
      if(stopped)return;applyFiles(r);
      if(conflict){const remote=receivedDoc(r);if(remote)conflict={doc:remote,revision:r.revision};return}
      if(body.delta!==undefined&&!r.acceptedDelta){if(r.deltaVersion!==1){deltaEnabled=false;status("กำลังปรับการเชื่อมต่อเพื่อบันทึกใหม่");clearTimeout(debounce);debounce=setTimeout(()=>sync(),250);return}throw Error("เซิร์ฟเวอร์ยังไม่ยืนยันการบันทึก")}
      if(sent){base=local;revision=r.revision;if(!liveMode)lastSavedAt=Date.now();if(recoveredRecord&&!liveMode){try{recovery?.removeIfUnchanged(recoveredRecord);recoveredRecord=null}catch{}}savedStatus()}
      else if(r.doc||r.deltas){
        const remote=receivedDoc(r);
        if(!editing()&&!recoveryPending){
          const latest=util.clean(current()),merged=util.merge(base,latest,remote);
          if(!merged){conflict={doc:remote,revision:r.revision};status("การแก้ไขชนกัน · กดแก้ไขงานชนกัน");return}
          base=remote;revision=r.revision;root.collabApply(merged);if(!liveMode)lastSavedAt=Date.now();savedStatus();
          if(changed()){clearTimeout(debounce);debounce=setTimeout(()=>sync(),Math.max(0,saveDue-Date.now()))}
        }else status("มีงานใหม่ · รอจนแก้ไขเสร็จเพื่ออัปเดต");
      }
      else if(dirty)status("รอบันทึก…"+(draftProblem?" · พื้นที่กู้คืนไม่เพียงพอ":""));else savedStatus();
      if(liveMode){onDurable(r);if(util.key(activeSelection())!==util.key(lastSelection))lockSoon();if(changed()&&!conflict&&!editing())root.collabEdited()}
    }catch(e){syncProblem=e.message;if([401,404,410].includes(e.status))stop(e.message);else{checkpoint();status("บันทึกคลาวด์ยังไม่สำเร็จ · "+e.message+(recovery&&!draftProblem&&changed()?" · มีฉบับกู้คืนในเครื่อง":""))}}finally{busy=false}
  }
  function applyFiles(r){if(Array.isArray(r.files)){fileRevision=r.fileRevision||0;root.collabSetFiles?.(r.files)}}
  root.flushProjectCollab=async()=>{
    if(stopped||!base)throw Error("ยังไม่ได้เปิดโปรเจกต์");
    document.querySelector("[contenteditable=true]")?.blur();await root.flushCanvas?.();checkpoint();await sync(true);if((changed()||unsaved())&&!conflict&&!stopped)await sync(true);if(changed()||unsaved()||conflict||stopped||syncProblem||liveMode&&!liveReady)throw Error(syncProblem||"ยังมีงานที่ไม่ได้บันทึก กรุณารอหรือแก้ไขงานชนกันก่อน");savedStatus();
  };
  root.saveProjectNow=async()=>{status("กำลังบันทึก…");try{await root.flushProjectCollab();return true}catch(e){status("ยังบันทึกไม่สำเร็จ · "+e.message);return false}};
  root.downloadCollab=async()=>{
    try{
      await root.flushProjectCollab();
      // Revalidate currently active access on the backend at download time.
      const r=await api("/sync",{clientId,token,revision,fileRevision,selected:[],download:true});if(!r.download)throw Error("ดาวน์โหลดไม่ได้");
      const href=URL.createObjectURL(new Blob([JSON.stringify(r.download)],{type:"application/json"})),a=node("a");a.href=href;a.download=(r.download.title||"mini-bi").replace(/[\\/:*?"<>|]/g,"_")+".minibi";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
    }catch(e){if([401,410].includes(e.status))stop(e.message);else BIDialog.alert(e.message)}
  };
  root.importProjectData=async files=>{
    if(!owner||stopped)return;
    try{
      await root.flushProjectCollab();
      const result=await cvImportFiles(files,true);if(!result.records.length)throw Error("ไม่พบข้อมูลที่นำเข้าได้");
      if(!await BIDialog.confirm("ผู้ที่มีลิงก์แก้ไขที่ยังใช้งานอยู่จะเข้าถึงข้อมูลทุกแถวของไฟล์ใหม่เหล่านี้ได้",{title:"เพิ่มข้อมูลในโปรเจกต์",items:result.records.map(f=>f.name),confirmLabel:"เพิ่มข้อมูล",warning:true})||stopped||!accountOk())return;
      await api("/files",{files:result.records});await sync();
      if(result.errors.length)BIDialog.alert("เปิดบางไฟล์ไม่ได้: "+result.errors.join(", "));
    }catch(e){BIDialog.alert(e.message)}
  };
  root.resolveCollab=async()=>{
    if(!conflict)return BIDialog.alert("ไม่พบการแก้ไขชนกัน");
    if(!await BIDialog.confirm("การแก้ไขในเครื่องที่ยังไม่บันทึกจะถูกแทนที่ ระบบจะดาวน์โหลดสำเนา JSON ก่อน",{title:"ใช้ฉบับล่าสุดบนคลาวด์",confirmLabel:"ใช้ฉบับล่าสุด",warning:true})||!conflict||stopped||!accountOk())return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(current())],{type:"application/json"})),a=node("a");a.href=url;a.download="mini-bi-unsaved-collab.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    base=conflict.doc;revision=conflict.revision;conflict=null;root.collabApply(base);checkpoint();status("โหลดงานล่าสุดแล้ว");
  };
  root.leaveCollab=async()=>{try{await root.flushProjectCollab()}catch{}if(unsaved()&&!await BIDialog.confirm("ยังมีงานที่ไม่ได้บันทึก ต้องการออกหรือไม่?",{title:"ออกจากงานร่วมกัน",confirmLabel:"ออกจากงาน",warning:true}))return;stopped=true;location.assign(owner?"/canvas/project?returnCanvas="+encodeURIComponent(id):"/")};
  addEventListener("beforeunload",e=>{if(!stopped&&unsaved()){checkpoint();e.preventDefault();e.returnValue=""}});
  addEventListener("storage",e=>{if(e.key==="mbToken"&&!accountOk())stop("บัญชีเปลี่ยนหรือออกจากระบบ")});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)checkpoint();schedulePoll();sync()});
  addEventListener("pagehide",checkpoint);addEventListener("online",()=>sync());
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
  function recoveryStore(storage,user,id,client){
    if(!user||!/^[a-f0-9]{48}$/.test(id||""))return null;
    const prefix="mini-bi-recovery-v1:"+encodeURIComponent(user)+":"+id+":",own=prefix+client;
    const valid=d=>d&&Array.isArray(d.pages)&&d.pages.length&&d.pages.every(p=>Array.isArray(p?.items)&&p.items.every(it=>it&&typeof it.id==="string"))&&Array.isArray(d.size);
    const remove=k=>{if(k.startsWith(prefix))storage.removeItem(k)};
    return {
      write(base,doc){if(same(base,doc))return remove(own);storage.setItem(own,JSON.stringify({base,doc,at:Date.now()}))},
      clear(){remove(own)},remove,
      removeIfUnchanged(record){if(!record.key.startsWith(prefix))return;const latest=JSON.parse(storage.getItem(record.key));if(latest?.at===record.at&&same(latest.doc,record.doc))remove(record.key)},
      latest(remote){
        const all=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(prefix))all.push(k)}
        const drafts=[];for(const k of all){try{const record=JSON.parse(storage.getItem(k));if(!valid(record?.doc)||!valid(record?.base))continue;if(same(record.doc,remote)){remove(k);continue}drafts.push({...record,key:k})}catch{}}
        return drafts.sort((a,b)=>b.at-a.at)[0]||null;
      }
    };
  }
  return {key,clean,merge,recoveryStore};
});
