/* Standalone live read-only player. Anonymous identity is per link/browser;
   no account storage is accessed by a viewer, and tokens never enter the URL. */
(()=>{
"use strict";
const API="https://mini-bi.onrender.com",WS="wss://mini-bi.onrender.com/api/live-presentation",NS="http://www.w3.org/2000/svg";
const hostMode=new URLSearchParams(location.search).get("host")==="1";
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
function anonymousId(id){
 const key="mini-bi-live-viewer:"+id;
 try{const known=localStorage.getItem(key);if(/^[a-f0-9]{32}$/.test(known||""))return known;const next=randomId();localStorage.setItem(key,next);return next}catch{return randomId()}
}
async function openHost(id){
 const session=localStorage.getItem("mbToken");if(!session)throw Error("กรุณาเข้าสู่ระบบด้วยบัญชีเจ้าของลิงก์ก่อน");
 const r=await fetch(API+"/api/shares/"+id+"/live-host",{cache:"no-store",credentials:"omit",headers:{Authorization:"Bearer "+session},referrerPolicy:"no-referrer"}),j=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(Error(j.message||"ไม่สามารถเปิดห้องในฐานะผู้นำเสนอได้"),{status:r.status});
 if(session!==localStorage.getItem("mbToken"))throw Error("บัญชีเปลี่ยน กรุณาเข้าสู่ระบบใหม่");
 return {...j,hostSession:session};
}
const node=(tag,text,props={})=>Object.assign(document.createElement(tag),text===undefined?props:{textContent:text,...props});
const svg=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
const iconPaths={cursor:"M5 3l14 8-6 2-3 7z",pen:"M4 20l4-1L19 8l-3-3L5 16z",highlight:"M5 17l9-12 5 4-9 12H5zM3 22h10",mark:"M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 9h.01",laser:"M12 3v4m0 10v4M3 12h4m10 0h4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",undo:"M9 4l-5 5 5 5M4 9h10a6 6 0 0 1 0 12",hand:"M7 13V6a2 2 0 0 1 4 0v5-7a2 2 0 0 1 4 0v7-5a2 2 0 0 1 4 0v9a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-3l-3-5a2 2 0 0 1 3-2z",clear:"M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14",end:"M4 4h16v16H4z"};
function control(label,key,fn){const b=node("button",undefined,{type:"button",onclick:fn,title:label});const s=svg("svg",{viewBox:"0 0 24 24",width:17,height:17,fill:"none",stroke:"currentColor","stroke-width":1.7,"stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"});s.append(svg("path",{d:iconPaths[key]}));b.append(s,node("span",label));return b}
function start({id,token,session,stage,page:currentPage,setPage,controls,status,toast,onEnd,onRevoked}){
 const host=!!session,viewerId=host?null:anonymousId(id);
 let ws=null,ready=false,stopped=false,retry=null,attempt=0,number=null,state={page:0,viewers:[],marks:[],tools:{pen:false,mark:false,hand:false,laser:false},hostOnline:false,started:false},mode="cursor",layer=null,W=1,H=1,active=null,activeLine=null,unbind=null,previews=new Map(),lasers=new Map(),toastTimer,lastLaser=0,lastInk=0;
 const btns=new Map(),switches=new Map(),toolbar=node("div",undefined,{className:"lp-tools"}),roster=node("details",undefined,{className:"lp-roster"}),summary=node("summary","ผู้ชม"),list=node("div",undefined,{className:"lp-roster-list"});roster.append(summary,list);
 const send=b=>{if(ready&&ws?.readyState===1){ws.send(JSON.stringify(b));return true}return false};
 const label=n=>n===0?"ผู้นำเสนอ":"ผู้ชม "+n;
 const colors=["#2563eb","#b91c67","#13805f","#b45309","#7648c7","#087b94","#b91c1c","#526a22"];
 const allowed=k=>ready&&state.hostOnline&&(host||!!state.tools[k==="highlight"?"pen":k]);
 const announce=t=>{toast.textContent=t;toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true},3000)};
 for(const [k,t] of [["cursor","เคอร์เซอร์"],["pen","ปากกา"],["highlight","ไฮไลต์"],["mark","มาร์กจุด"],["laser","เลเซอร์"]]){
  const b=control(t,k,()=>{cancelStroke();mode=k;updateMode()});btns.set(k,b);toolbar.append(b)
 }
 const undo=control("ลบรอยล่าสุดของฉัน","undo",()=>send({type:"undo"}));
 const hand=control("ยกมือ","hand",()=>send({type:"hand",up:!state.viewers.find(v=>v.number===number)?.hand}));
 toolbar.append(undo);
 if(!host)toolbar.append(hand);
 const hostControls=node("div",undefined,{className:"lp-host-tools"});
 if(host){
  for(const [k,t] of [["pen","ปากกา/ไฮไลต์"],["mark","มาร์กจุด"],["laser","เลเซอร์"],["hand","ยกมือ"]]){
   const input=node("input",undefined,{type:"checkbox",onchange:()=>send({type:"tools",tools:Object.fromEntries([...switches].map(([key,checkbox])=>[key,checkbox.checked]))})}),l=node("label");l.append(input,node("span","ผู้ชม: "+t));switches.set(k,input);hostControls.append(l)
  }
  hostControls.append(control("ล้างหน้านี้","clear",()=>send({type:"clear"})),control("ล้างทั้งหมด","clear",()=>send({type:"clear",all:true})),control("จบ Live","end",()=>{
   const d=node("dialog",undefined,{className:"lp-confirm"}),cancel=node("button","ยกเลิก",{type:"button",onclick:()=>d.close()}),end=node("button","จบการนำเสนอ",{type:"button",onclick:()=>{d.close();send({type:"end"})}});d.append(node("strong","จบการนำเสนอหรือไม่?"),node("p","รอยขีดเขียนและหมายเลขผู้ชมในห้องนี้จะถูกล้าง"),cancel,end);(controls.closest(".sv-view")||document.body).append(d);d.addEventListener("close",()=>d.remove(),{once:true});d.showModal()
  }));
 }
 controls.replaceChildren(toolbar,roster,...(host?[hostControls]:[]));controls.hidden=false;
 function updateMode(){
  if(mode!=="cursor"&&!allowed(mode)){cancelStroke();mode="cursor"}
  for(const [k,b] of btns){b.disabled=k!=="cursor"&&!allowed(k);b.setAttribute("aria-pressed",String(k===mode))}
  if(layer)layer.dataset.mode=["pen","highlight","mark"].includes(mode)?mode:"cursor";
  undo.disabled=!ready||!(host||state.tools.pen||state.tools.mark)||!state.marks.some(m=>m.number===number);
  hand.disabled=!allowed("hand");hand.setAttribute("aria-pressed",String(!!state.viewers.find(v=>v.number===number)?.hand));
  for(const [k,input] of switches){input.checked=!!state.tools[k];input.disabled=!ready}
  for(const b of hostControls.querySelectorAll("button"))b.disabled=!ready;
 }
 function updateStatus(){
  status.textContent=!ready?"กำลังเชื่อมต่อ Live…":!state.hostOnline?"รอผู้นำเสนอ · "+label(number):"LIVE · "+label(number)+" · ผู้ชม "+state.viewers.length+" คน";
  summary.textContent="ผู้ชม "+state.viewers.length+" คน"+(state.viewers.some(v=>v.hand)?" · ยกมือ "+state.viewers.filter(v=>v.hand).length:"");
  list.replaceChildren(...state.viewers.map(v=>node("div",label(v.number)+(v.number===number?" (คุณ)":"")+(v.hand?" · ยกมือ":""))));if(!state.viewers.length)list.append(node("div","ยังไม่มีผู้ชม"));
  updateMode()
 }
 function markNode(m){
  const g=svg("g"),c=/^#[0-9a-f]{6}$/i.test(m.color)?m.color:"#dc2626",p=m.points[0];
  if(m.kind==="mark"){
   const x=p[0]*W,y=p[1]*H;g.append(svg("circle",{cx:x,cy:y,r:9,fill:c,stroke:"#fff","stroke-width":2}));
   const name=svg("text",{x:x>W-110?x-13:x+13,y:Math.max(15,y-8),"text-anchor":x>W-110?"end":"start",fill:c,stroke:"#fff","stroke-width":3,"paint-order":"stroke",class:"lp-mark-label"});name.textContent=label(m.number);g.append(name)
  }else{
   const pts=m.points.length===1?[p,p]:m.points;g.append(svg("polyline",{points:pts.map(([x,y])=>x*W+","+y*H).join(" "),fill:"none",stroke:c,"stroke-width":m.kind==="highlight"?15:4,"stroke-opacity":m.kind==="highlight"?.36:1,"stroke-linejoin":"round","stroke-linecap":"round"}))
  }
  return g
 }
 function paint(){
  if(!layer)return;layer.replaceChildren(...state.marks.map(markNode));
  for(const [n,v] of previews)if(n!==number&&v.mark.page===currentPage())layer.append(markNode(v.mark));
  if(active){activeLine=markNode(active);layer.append(activeLine)}
  for(const [n,v] of lasers)if(v.page===currentPage()&&v.point){const [x,y]=v.point;layer.append(svg("circle",{cx:x*W,cy:y*H,r:6,fill:v.color,stroke:"#fff","stroke-width":2}))}
  updateMode()
 }
 function clearTransient(){for(const m of [previews,lasers]){for(const v of m.values())clearTimeout(v.timer);m.clear()}}
 function cancelStroke(){if(active){send({type:"inkPreview",page:active.page,mark:null});active=null;activeLine?.remove();activeLine=null}}
 function point(e){const r=layer.getBoundingClientRect(),clamp=x=>Math.max(0,Math.min(1,x));return [clamp((e.clientX-r.left)/Math.max(1,r.width)),clamp((e.clientY-r.top)/Math.max(1,r.height))]}
 function detach(){cancelStroke();unbind?.();unbind=null;layer?.remove();layer=null}
 function mount(){
  detach();const h=stage();if(!h)return;W=Math.max(1,h.clientWidth);H=Math.max(1,h.clientHeight);layer=svg("svg",{class:"lp-ink-overlay",viewBox:"0 0 "+W+" "+H,"aria-hidden":"true"});h.append(layer);paint();
  layer.onpointerdown=e=>{if(e.button!==0||!allowed(mode)||mode==="laser"||mode==="cursor"||active)return;e.preventDefault();e.stopPropagation();const p=point(e);
   if(mode==="mark"){send({type:"annotation",kind:"mark",page:currentPage(),points:[p]});return}
   active={kind:mode,page:currentPage(),points:[p],number,color:host?"#dc2626":colors[(number-1)%colors.length],pointer:e.pointerId};try{layer.setPointerCapture(e.pointerId)}catch{}paint()
  };
  layer.onpointermove=e=>{if(!active||active.pointer!==e.pointerId)return;e.preventDefault();if(active.points.length<180)active.points.push(point(e));activeLine?.replaceWith(activeLine=markNode(active));if(Date.now()-lastInk>100){lastInk=Date.now();send({type:"inkPreview",page:active.page,mark:{kind:active.kind,points:active.points}})}};
  layer.onpointerup=e=>{if(active?.pointer!==e.pointerId)return;const {kind,page,points}=active;send({type:"annotation",kind,page,points});cancelStroke();paint()};
  layer.onpointercancel=cancelStroke;layer.onlostpointercapture=cancelStroke;
  const move=e=>{if(mode==="laser"&&allowed("laser")&&Date.now()-lastLaser>80){lastLaser=Date.now();send({type:"laser",page:currentPage(),point:point(e)})}},leave=()=>{if(mode==="laser")send({type:"laser",page:currentPage(),point:null})};
  h.addEventListener("pointermove",move,true);h.addEventListener("pointerleave",leave,true);unbind=()=>{h.removeEventListener("pointermove",move,true);h.removeEventListener("pointerleave",leave,true)}
 }
 function transient(map,n,value){clearTimeout(map.get(n)?.timer);map.delete(n);if(value){value.timer=setTimeout(()=>{map.delete(n);paint()},1400);map.set(n,value)}paint()}
 function apply(m){
  const old=state.page,epoch=state.inkEpoch;state={inkEpoch:m.inkEpoch,page:m.page,started:m.started,hostOnline:m.hostOnline,viewers:m.viewers||[],tools:m.tools||state.tools,marks:m.marks||[]};
  if(old!==state.page||epoch!==state.inkEpoch||!state.hostOnline){clearTransient();cancelStroke()}
  if(currentPage()!==state.page)setPage(state.page);else paint();updateStatus()
 }
 function connect(){
  if(stopped)return;if(host&&localStorage.getItem("mbToken")!==session){close();onRevoked();return;}const sock=ws=new WebSocket(WS);ready=false;updateStatus();
  sock.onopen=()=>sock.send(JSON.stringify({type:"join",id,host,token,...(host?{session}:{viewerId})}));
  sock.onmessage=e=>{if(stopped||ws!==sock)return;let m;try{m=JSON.parse(e.data)}catch{return}
   if(m.type==="joined"){ready=true;attempt=0;number=m.number;apply(m)}
   else if(m.type==="state")apply(m);
   else if(m.type==="notice")announce(label(m.number)+(m.event==="returned"?" กลับเข้าร่วมการนำเสนอแล้ว":m.event==="left"?" ออกจากการนำเสนอแล้ว":" เข้าร่วมการนำเสนอแล้ว")+" · "+m.count+" คน");
   else if(m.type==="annotation"&&m.mark.page===currentPage()){clearTimeout(previews.get(m.mark.number)?.timer);previews.delete(m.mark.number);state.marks.push(m.mark);paint()}
   else if(m.type==="inkPreview")transient(previews,m.number,m.mark?{mark:m.mark}:null);
   else if(m.type==="laser")transient(lasers,m.number,m.point?{page:m.page,point:m.point,color:m.color}:null);
   else if(m.type==="limit")announce("รอยขีดเขียนเต็มแล้ว · ให้ผู้นำเสนอล้างบางส่วน");
   else if(m.type==="ended"){close();onEnd()}
   else if(m.type==="revoked"){close();onRevoked()}
  };
  sock.onerror=()=>{};sock.onclose=e=>{if(stopped||ws!==sock)return;ready=false;clearTransient();cancelStroke();updateStatus();if([4401,4410].includes(e.code)){close();onRevoked();return}if([4421,4422].includes(e.code)){close();onEnd();return}retry=setTimeout(connect,Math.min(7000,1000*++attempt))};
 }
 const accountChanged=e=>{if(host&&e.key==="mbToken"&&localStorage.getItem("mbToken")!==session){close();onRevoked()}};
 if(host)addEventListener("storage",accountChanged);
 function close(){if(host)removeEventListener("storage",accountChanged);stopped=true;ready=false;clearTimeout(retry);clearTimeout(toastTimer);clearTransient();detach();ws?.close();controls.hidden=true;status.textContent="";toast.hidden=true}
 connect();return {host,mount,close,connected:()=>ready,next:i=>{if(host)send({type:"page",page:i})}};
}
window.BILivePresentation={hostMode,openHost,start};
})();
