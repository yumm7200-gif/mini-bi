/* Standalone read-only renderer. No editor, account state, source rows, or
   persistent password. Viewer filtering never changes the creator's document. */
(()=>{
"use strict";
const API="https://mini-bi.onrender.com",id=(location.pathname.match(/^\/view\/([a-f0-9]{48})\/?$/)||[])[1];
const $=id=>document.getElementById(id),el=(tag,attrs={},...children)=>{const n=document.createElement(tag);Object.assign(n,attrs);n.append(...children);return n},svg=(tag,attrs={})=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
const palette=["#118DFF","#12239E","#E66C37","#6B007B","#E044A7","#744EC2","#D9B300","#D64550","#01B8AA","#374649","#FD625E","#F2C80F"];
const shapes={triangle:"50% 0,100% 100%,0 100%",diamond:"50% 0,100% 50%,50% 100%,0 50%",pentagon:"50% 0,100% 38%,82% 100%,18% 100%,0 38%",hexagon:"25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%",star:"50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%",block:"0 25%,60% 25%,60% 0,100% 50%,60% 100%,60% 75%,0 75%"};
const fonts=["Sarabun","Kanit","Prompt","Noto Sans Thai","Mitr","Mali","Charm","Arial","Georgia","Courier New"];
const color=(v,f="#252423")=>typeof v==="string"&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)?v:f,number=(v,f=0,min=-100000,max=100000)=>typeof v==="number"&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):f;
const text=v=>v==null?"":String(v),fmt=v=>Number.isFinite(v)?v.toLocaleString("th-TH",{maximumFractionDigits:2}):"–",rate=v=>Number.isFinite(v)?fmt(v*100)+"%":"–";
const percent=(v,mode,ratio)=>mode==="actual"?ratio?rate(v):fmt(v):Number.isFinite(v)?fmt(v)+"%":"–";
const isPie=t=>["pie","doughnut","polarArea"].includes(t),horizontal=t=>["hbar","stackbar","stackbar100"].includes(t),stacked=t=>["stackcol","stackcol100","stackbar","stackbar100"].includes(t);
const themeButtons=[...document.querySelectorAll("[data-theme-choice]")];
function theme(t){if(t==="light"||t==="dark")document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;themeButtons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.themeChoice===t)))}
themeButtons.forEach(b=>b.onclick=()=>theme(b.dataset.themeChoice));theme("light");
let doc=null,meta=null,page=0,active=null,charts=[],expiryTimer=null,pollTimer=null,lockTimer=null,opening=false,filters=new Map(),filterToken="",slicerPending=new Map(),slicerCommitted=new Map();
const gate=$("sv-gate"),view=$("sv-view"),form=$("sv-password-form"),password=$("sv-password"),status=$("sv-password-status"),stage=$("sv-stage");
async function request(suffix="",body){
  const r=await fetch(API+"/api/share/"+id+suffix,{method:body===undefined?"GET":"POST",cache:"no-store",credentials:"omit",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),referrerPolicy:"no-referrer"}),j=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(Error(j.message||"เชื่อมต่อไม่สำเร็จ"),{status:r.status,retryAfter:j.retryAfter,remaining:j.attemptsRemaining});return j;
}
function dispose(){charts.forEach(c=>c.destroy());charts=[];stage.replaceChildren()}
function block(title,description,retry=false){liveRoom?.close();liveRoom=null;$("sv-live-status").hidden=true;$("sv-slicer-dialog")?.close();if(isFull())exitFull();viewerInk.reset();clearTimeout(expiryTimer);clearInterval(pollTimer);clearInterval(lockTimer);dispose();doc=null;meta=null;filterToken="";slicerPending.clear();slicerCommitted.clear();filters.clear();password.value="";password.disabled=false;$("sv-unlock").disabled=false;password.type="password";view.hidden=true;gate.hidden=false;form.hidden=true;$("sv-retry").hidden=!retry;$("sv-gate-title").textContent=title;$("sv-gate-description").textContent=description;document.title="Mini BI — ดูงานนำเสนอ"}
function unavailable(){block("ลิงก์ไม่สามารถเปิดได้","ลิงก์หมดอายุ ถูกปิด หรือไม่พบลิงก์ กรุณาติดต่อผู้ส่ง")}
async function init(){
  if(!id)return unavailable();
  block("กำลังตรวจสอบลิงก์","กรุณารอสักครู่");
  try{if(window.BILivePresentation?.hostMode){await open("");return}meta=await request();if(meta.mode==="edit"){location.replace("/collab?id="+id);return;}if(meta.requiresPassword){$("sv-gate-title").textContent="ลิงก์นี้ต้องใช้รหัสผ่าน";$("sv-gate-description").textContent="กรอกรหัสผ่านที่ได้รับจากผู้แชร์เพื่อเปิดพรีเซนต์";form.hidden=false;status.textContent="";password.focus()}else await open("")}
  catch(e){if([404,410].includes(e.status))unavailable();else block("เชื่อมต่อไม่ได้",e.message,true)}
}
function lockFor(seconds){clearInterval(lockTimer);const end=Date.now()+Math.max(1,seconds||600)*1000;const tick=()=>{const s=Math.max(0,Math.ceil((end-Date.now())/1000));$("sv-unlock").disabled=s>0;password.disabled=s>0;status.textContent=s?"ลองใหม่ได้ใน "+Math.floor(s/60)+" นาที "+s%60+" วินาที":"";if(!s)clearInterval(lockTimer)};tick();lockTimer=setInterval(tick,1000)}
async function open(p){
  if(opening)return;opening=true;$("sv-unlock").disabled=true;status.textContent="กำลังตรวจสอบ…";
  try{const response=window.BILivePresentation?.hostMode?await window.BILivePresentation.openHost(id):await request("/open",p?{password:p}:{});password.value="";password.type="password";$("sv-show-password").textContent="แสดง";if(response.snapshot?.version!==1||!Array.isArray(response.snapshot.pages)||!response.snapshot.pages.length||!Array.isArray(response.snapshot.size))throw Error("ข้อมูลพรีเซนต์ไม่สมบูรณ์");if(response.expiresAt&&new Date(response.expiresAt).getTime()<=Date.now())return unavailable();
    doc=response.snapshot;filterToken=response.filterToken||"";meta={...response};delete meta.snapshot;delete meta.filterToken;delete meta.liveToken;delete meta.hostSession;slicerPending.clear();slicerCommitted.clear();page=0;active=null;filters.clear();form.hidden=true;gate.hidden=true;view.hidden=false;$("sv-title").textContent=response.title||"งานนำเสนอ";document.title="Mini BI — "+$("sv-title").textContent;
    $("sv-expiry").textContent=response.expiresAt?"หมดอายุ "+new Date(response.expiresAt).toLocaleString("th-TH"):"ไม่กำหนดวันหมดอายุ";
    $("sv-pages").replaceChildren(...doc.pages.map((_,i)=>el("option",{value:String(i),textContent:"หน้า "+(i+1)+" / "+doc.pages.length})));
    if(response.live){if(!response.liveToken||!window.BILivePresentation||typeof WebSocket==="undefined")return block("Live ยังไม่พร้อมใช้งาน","กรุณาลองใหม่หรือติดต่อผู้นำเสนอ",true);
      $("sv-live-status").hidden=false;
      liveRoom=window.BILivePresentation.start({id,token:response.liveToken,session:response.hostSession,stage:()=>stage,page:()=>page,setPage:applyPage,controls:$("sv-live-controls"),status:$("sv-live-status"),toast:$("sv-live-toast"),onEnd:()=>block("จบการนำเสนอแล้ว","รอยขีดเขียนและสถานะห้องถูกล้างแล้ว",true),onRevoked:unavailable});
    }
    render();watch();
  }catch(e){password.value="";if([404,410].includes(e.status))unavailable();else if(window.BILivePresentation?.hostMode||doc&&meta?.live)block("เปิด Live ไม่สำเร็จ",e.message,true);else if(e.status===429&&meta?.requiresPassword){form.hidden=false;lockFor(e.retryAfter)}else if(meta?.requiresPassword){form.hidden=false;status.textContent=e.message+(Number.isInteger(e.remaining)?" · เหลือ "+e.remaining+" ครั้ง":"");password.focus()}else block("เปิดงานนำเสนอไม่ได้",e.message,true)}
  finally{opening=false;if(!password.disabled)$("sv-unlock").disabled=false}
}
form.onsubmit=e=>{e.preventDefault();if(password.value)open(password.value)};$("sv-show-password").onclick=()=>{password.type=password.type==="password"?"text":"password";$("sv-show-password").textContent=password.type==="password"?"แสดง":"ซ่อน"};$("sv-retry").onclick=init;
function watch(){
  clearTimeout(expiryTimer);clearInterval(pollTimer);
  const tick=()=>{if(!doc)return;if(meta.expiresAt){const ms=new Date(meta.expiresAt).getTime()-Date.now();if(ms<=0)return unavailable();expiryTimer=setTimeout(tick,Math.min(ms,2147483647))}};tick();
  if(doc&&!liveRoom)pollTimer=setInterval(checkLink,5000);
}
async function checkLink(){if(!doc)return;const before=doc;try{await request()}catch(e){if(doc===before&&[404,410].includes(e.status))unavailable()}}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!liveRoom)checkLink()});
function applyPage(i){if(!doc)return;page=Math.max(0,Math.min(doc.pages.length-1,Number(i)||0));active=null;render()}
function setPage(i){if(!doc)return;const next=Math.max(0,Math.min(doc.pages.length-1,Number(i)||0));if(liveRoom){liveRoom.next(next);return}applyPage(next)}
$("sv-prev").onclick=()=>setPage(page-1);$("sv-next").onclick=()=>setPage(page+1);$("sv-pages").onchange=e=>setPage(e.target.value);
// In full screen the controls float above the stage, so showing them does not
// resize the slide or change chart/text coordinates.
let fullFallback=false,toolsExpanded=false,liveRoom=null;
const viewerInk=window.createPresentationInk({stage:()=>stage,key:()=>page,controls:$("sv-ink-tools")});
const isFull=()=>document.fullscreenElement===view||fullFallback;
function setFullTools(expanded){
  toolsExpanded=!!expanded;
  view.classList.toggle("sv-tools-expanded",toolsExpanded);
  $("sv-fold").setAttribute("aria-expanded",String(toolsExpanded));
  $("sv-fold").textContent=toolsExpanded?"พับเครื่องมือ ▴":"แสดงเครื่องมือ ▾";
}
function syncFull(){
  const full=isFull();view.classList.toggle("sv-fullscreen",full);
  $("sv-full-controls").hidden=!full;
  $("sv-full").hidden=full;
  view.querySelector(".sv-full-theme").hidden=!full;
  $("sv-ink-tools").hidden=!full||!!liveRoom;if(liveRoom){viewerInk.detach();fit();liveRoom.mount()}else if(full){fit();viewerInk.mount()}else viewerInk.detach();
  setFullTools(false);requestAnimationFrame(fit);
}
async function exitFull(){fullFallback=false;if(document.fullscreenElement===view){try{await document.exitFullscreen()}catch{}}syncFull()}
$("sv-full").onclick=async()=>{if(isFull())return exitFull();try{if(!view.requestFullscreen)throw Error("fullscreen unsupported");await view.requestFullscreen()}catch{fullFallback=true}syncFull()};
$("sv-exit-full").onclick=exitFull;
$("sv-fold").onclick=()=>setFullTools(!toolsExpanded);
document.addEventListener("fullscreenchange",syncFull);
document.addEventListener("keydown",e=>{if(!doc)return;if(e.key==="Escape"&&fullFallback){e.preventDefault();exitFull();return}if(e.target.closest("input,select,button"))return;if(["ArrowRight","PageDown"].includes(e.key)){e.preventDefault();setPage(page+1)}else if(["ArrowLeft","PageUp"].includes(e.key)){e.preventDefault();setPage(page-1)}});
const current=()=>doc?.pages[page]?.items||[];
const chartItems=()=>current().filter(i=>i.t==="chart"&&Array.isArray(i.chart?.plot?.labels)&&i.chart.plot.labels.length);
function controls(){const items=chartItems();if(!items.some(i=>i.id===active))active=items[0]?.id||null;const category=$("sv-category-select"),it=items.find(i=>i.id===active);
  $("sv-chart-name").textContent=it?it.chart.title||"กราฟ":"ไม่มีกราฟ";
  category.replaceChildren(el("option",{value:"",textContent:"ทุกหมวดหมู่"}),...(it?.chart.plot.labels||[]).map((v,i)=>el("option",{value:String(i),textContent:text(v)||"(ว่าง)"})));
  category.disabled=!it;category.value=it&&filters.has(active)?String(filters.get(active)):"";$("sv-clear").disabled=!it||!filters.has(active);
  const selected=it&&filters.has(active)?it.chart.plot.labels[filters.get(active)]:null;$("sv-filter-state").textContent=selected!==null&&selected!==undefined?"กรองเฉพาะ "+it.chart.title+" · "+(text(selected)||"(ว่าง)")+" (ไม่เปลี่ยนกราฟอื่น)":"ดูอย่างเดียว · เลือกหมวดหมู่หรือคลิกจุดกราฟเพื่อกรองเฉพาะกราฟนั้น";
  stage.querySelectorAll(".sv-chart").forEach(n=>n.classList.toggle("sv-selected",n.dataset.id===active));
}
function chooseFilter(chartId,index,toggle=false){active=chartId;if(index==null||toggle&&filters.get(chartId)===index)filters.delete(chartId);else filters.set(chartId,index);render()}
$("sv-category-select").onchange=e=>chooseFilter(active,e.target.value===""?null:Number(e.target.value));$("sv-clear").onclick=()=>chooseFilter(active,null);
function fit(){if(!doc)return;const [W,H]=doc.size,space=$("sv-workspace"),k=Math.min(space.clientWidth/Math.max(W,1),space.clientHeight/Math.max(H,1),isFull()?Infinity:1.8);if(!(k>0))return;const box=$("sv-sizer");box.style.width=W*k+"px";box.style.height=H*k+"px";Object.assign(stage.style,{width:W+"px",height:H+"px",transform:"scale("+k+")",background:color(doc.bg,"#ffffff")})}
new ResizeObserver(fit).observe($("sv-workspace"));
function slicerItems(index=page){return doc?.pages[index]?.items.filter(i=>i.t==="slicer")||[]}
function slicerStatus(message){const n=$("sv-slicer-status");if(n)n.textContent=message}
async function applySlicers(changes){
  if(!doc||!filterToken)return;
  const before=doc,index=page,list=slicerItems(index),revision=Symbol();
  if(!slicerCommitted.has(index))slicerCommitted.set(index,list.map(i=>[i.id,i.slicer]));
  for(const it of list)if(changes.has(it.id))it.slicer=changes.get(it.id);
  slicerPending.set(index,revision);render();slicerStatus("กำลังกรองข้อมูล…");
  const selections=Object.fromEntries(list.map(i=>[i.id,{values:i.slicer.values,min:i.slicer.min,max:i.slicer.max}]));
  try{
    const result=await request("/filter",{token:filterToken,page:index,selections});
    if(doc!==before||slicerPending.get(index)!==revision)return;
    for(const update of result.updates||[]){const target=doc.pages[index].items.find(i=>i.id===update.id);if(!target)continue;
      if(update.chart&&target.chart){const old=target.chart.plot?.labels?.[filters.get(target.id)],next=update.chart.plot?.labels?.indexOf(old)??-1;if(filters.has(target.id)){if(next>=0)filters.set(target.id,next);else filters.delete(target.id)}target.chart=update.chart}
      if(update.kpi&&target.kpi)target.kpi=update.kpi;
    }
    slicerCommitted.set(index,list.map(i=>[i.id,i.slicer]));slicerPending.delete(index);if(page===index){render();slicerStatus("")}
  }catch(e){
    if(doc!==before||slicerPending.get(index)!==revision)return;
    if(e.status===410)return unavailable();if(e.status===401)return init();
    for(const [id,state] of slicerCommitted.get(index)||[]){const it=list.find(i=>i.id===id);if(it)it.slicer=state}
    slicerPending.delete(index);if(page===index){render();slicerStatus(e.message)}
  }
}
function openSlicerPanel(){
  const d=$("sv-slicer-dialog");if(!d)return;
  d.replaceChildren(el("h2",{textContent:"ตัวกรองบนหน้านี้"}),BISlicer.button("ล้างทั้งหมด","clear",()=>applySlicers(new Map(slicerItems().map(i=>[i.id,BISlicer.reset(i.slicer)])))),el("div",{id:"sv-slicer-panel-list"}),el("button",{type:"button",textContent:"ปิด",onclick:()=>d.close()}));
  renderSlicerPanel();if(!d.open)d.showModal();
}
function renderSlicerPanel(){const d=$("sv-slicer-panel-list");if(!d)return;d.replaceChildren(...slicerItems().map(i=>{const host=el("div");BISlicer.mount(host,i.slicer,i.options,next=>applySlicers(new Map([[i.id,next]])));return host}))}
$("sv-slicer-tools").onclick=openSlicerPanel;
function filteredPlot(item){
  const p=item.chart.plot,index=filters.get(item.id);if(index===undefined||!p.labels||index<0||index>=p.labels.length)return {...p,indices:p.labels.map((_,i)=>i)};
  const actual=p.actual.map(g=>({name:g.name,data:[g.data[index]??null]})),sets=p.sets.map(g=>({name:g.name,data:[g.data[index]??null]}));
  if(p.mode==="total"||p.mode==="max"){const values=actual.flatMap(g=>g.data.filter(Number.isFinite)),den=p.mode==="total"?values.reduce((a,b)=>a+b,0):Math.max(...values);sets.forEach((g,k)=>g.data=actual[k].data.map(v=>Number.isFinite(v)&&Number.isFinite(den)&&(p.mode==="max"?den>0:den!==0)?v/den*100:null))}
  return {...p,...(typeof BIAdvanced!=="undefined"?BIAdvanced.sliced(p,[index]):{}),labels:[p.labels[index]],sets,actual,indices:[index]};
}
const shares=(values,chart,index)=>{const list=values.map((v,i)=>chart.getDataVisibility(i)&&Number.isFinite(v)&&v>=0?v:null),sum=list.reduce((a,b)=>a+(b??0),0);return list.map(v=>v!==null&&sum>0?v/sum*100:null)};
const circularLabels={id:"viewerCircularLabels",afterDatasetsDraw(ch){if(!isPie(ch.config.type))return;const ctx=ch.ctx;ctx.save();try{ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="600 12px sans-serif";ctx.fillStyle="#fff";ctx.strokeStyle="#000a";ctx.lineWidth=2;const v=shares(ch.data.datasets[0]?.data||[],ch,0);ch.getDatasetMeta(0).data.forEach((arc,i)=>{if(!(v[i]>0)||!arc.getProps||arc.hidden)return;const a=arc.getProps(["x","y","startAngle","endAngle","outerRadius","innerRadius"],false),r=a.innerRadius+(a.outerRadius-a.innerRadius)*.62,t=v[i].toFixed(1)+"%";if(r*Math.abs(a.endAngle-a.startAngle)<ctx.measureText(t).width+5||a.outerRadius-a.innerRadius<15)return;const angle=(a.startAngle+a.endAngle)/2,x=a.x+r*Math.cos(angle),y=a.y+r*Math.sin(angle);ctx.strokeText(t,x,y);ctx.fillText(t,x,y)})}finally{ctx.restore()}}};
if(window.Chart){Chart.defaults.font.family="'Segoe UI','Leelawadee UI','Noto Sans Thai',system-ui,sans-serif";Chart.register(circularLabels)}
function table(host,c){const wrap=el("div",{className:"sv-data-table"}),t=el("table"),head=el("thead"),row=el("tr");for(const v of c.headers||[])row.append(el("th",{textContent:text(v)}));head.append(row);const body=el("tbody");for(const values of c.table||[]){const r=el("tr");for(const v of values)r.append(el("td",{textContent:text(v)}));body.append(r)}t.append(head,body);t.style.fontSize=number(c.fs,13,8,40)+"px";wrap.append(t);host.append(wrap)}
function renderChart(d,item){
  const c=item.chart||{},title=el("div",{className:"sv-chart-title",textContent:text(c.title)||"กราฟ"}),host=el("div",{className:"sv-plot"});d.classList.add("sv-chart");title.style.color=color(item.tc);title.style.fontSize=number(item.tfs,14,8,80)+"px";d.append(title,el("div",{className:"sv-source",textContent:text(c.file)}),host);
  if(c.error||!c.type){host.append(el("div",{className:"sv-message",textContent:c.error||"ไม่พบข้อมูลกราฟ"}));return}
  if(c.type==="card"){const value=el("div",{className:"sv-card-value",textContent:text(c.value)});value.style.fontSize=Math.max(18,Math.min(item.h*.35,item.w*.14))+"px";value.style.color=color(c.color,"#118dff");host.append(value);return}
  if(["table","rawtable"].includes(c.type)){if(!c.table?.length)host.textContent="ไม่พบข้อมูล";else table(host,c);return}if(!window.Chart||!c.plot){host.textContent="ไม่สามารถโหลดกราฟได้";return}
  const p=filteredPlot(item),type=horizontal(c.type)||stacked(c.type)||c.type==="bar"?"bar":c.type==="area"?"line":c.type,pie=isPie(c.type),soft=["area","radar"].includes(c.type),accent=color(c.color,"#118dff");
  if(!p.labels.length)return host.textContent="ไม่พบข้อมูล";
  if(typeof BIAdvanced!=="undefined"&&BIAdvanced.has(c.type)){
    const cv=el("canvas");host.append(cv);try{const chart=BIAdvanced.draw(cv,{type:c.type},p,{metric:c.metric,axis:c.axis,ratio:c.ratio,accent,paletteAccent:c.paletteAccent,onPoint:i=>chooseFilter(item.id,p.indices[i],true)});if(chart)charts.push(chart)}catch(e){host.textContent="วาดกราฟไม่ได้"}return;
  }
  if(!["bar","line","pie","doughnut","radar","polarArea"].includes(type))return host.textContent="ไม่รองรับกราฟชนิดนี้";
  if(pie&&p.sets.some(g=>g.data.some(v=>v<0)))return host.textContent="กราฟวงกลมไม่รองรับค่าติดลบ";
  const cv=el("canvas");host.append(cv);
  const dataset=p.sets.map((g,k)=>{const col=g.name===null?accent:(typeof BIAdvanced!=="undefined"?BIAdvanced.paletteColor(palette,k,c.paletteAccent):palette[k%palette.length]);return {label:g.name===null?c.metric:text(g.name)||"(ว่าง)",data:g.data,backgroundColor:pie?p.indices.map(i=>typeof BIAdvanced!=="undefined"?BIAdvanced.paletteColor(palette,i,c.paletteAccent):palette[i%palette.length]):soft?col+"55":col,borderColor:pie?"#fff":col,fill:soft,tension:.3}});
  for(const r of c.refs||[]){if(!dataset.length||r.type!=="line")continue;const nums=p.sets[0].data.filter(Number.isFinite),v=text(r.label).startsWith("ค่าเฉลี่ย")?(nums.length?nums.reduce((a,b)=>a+b,0)/nums.length:null):r.data?.[0];dataset.push({type:"line",label:text(r.label),data:p.labels.map(()=>v),borderColor:color(r.borderColor,"#d64550"),borderDash:[6,4],borderWidth:2,pointRadius:0,fill:false,order:-1})}
  const scales={};if(!["pie","doughnut"].includes(c.type))for(const axis of ["radar","polarArea"].includes(c.type)?["r"]:["x","y"]){
    scales[axis]={ticks:{color:"#252423",font:{weight:"500"},backdropColor:"transparent"},grid:{color:"#cbd5e1"},border:{color:"#94a3b8"},stacked:stacked(c.type)};if(axis==="r")Object.assign(scales[axis],{pointLabels:{color:"#252423"},angleLines:{color:"#cbd5e1"}});
    if(axis===(["radar","polarArea"].includes(c.type)?"r":horizontal(c.type)?"x":"y")&&(c.ratio||p.mode!=="actual"))scales[axis].ticks.callback=v=>percent(Number(v),p.mode,c.ratio)
  }
  try{const chart=new Chart(cv,{type,data:{labels:p.labels,datasets:dataset},options:{animation:false,maintainAspectRatio:false,indexAxis:horizontal(c.type)?"y":"x",color:"#252423",scales,plugins:{legend:{display:pie||p.sets[0]?.name!==null,labels:{color:"#252423"}},tooltip:{position:"nearest",callbacks:{label:x=>{const original=p.actual[x.datasetIndex]?.data[x.dataIndex],name=p.actual[x.datasetIndex]?.name,caption=[pie?x.label:"",name,c.metric].filter(Boolean).join(" · "),v=x.raw;return caption+": "+percent(v,p.mode,c.ratio)+(p.mode!=="actual"&&Number.isFinite(original)?" (ค่าจริง "+(c.ratio?rate(original):fmt(original))+")":"")},afterLabel:x=>{if(!pie)return "";const v=shares(x.dataset.data,x.chart,x.datasetIndex)[x.dataIndex];return Number.isFinite(v)?"ส่วนแบ่ง "+v.toFixed(1)+"%":""}}}},onClick:(_,hit)=>{if(hit.length&&hit[0].datasetIndex<p.sets.length)chooseFilter(item.id,p.indices[hit[0].index],true)}}});charts.push(chart)}catch(e){host.textContent="วาดกราฟไม่ได้"}
}
function renderKpi(d,item){
  const k=item.kpi||{},source=doc.pages.flatMap(p=>p.items).find(i=>i.id===k.sourceId&&i.chart&&(!k.chartId||i.chart.chartId===k.chartId)),index=source?filters.get(source.id):undefined,metric=["groups","aggregate","min","max"].indexOf(k.metric);let summary=k.value,detail=summary?.detail||"";
  if(index!==undefined){const exact=source.chart.summaries?.[index]?.[metric];if(exact){summary=exact;detail=exact.detail}else detail="ค่า ณ ตอนแชร์ · ไม่ได้รวมตัวกรอง Viewer"}
  const value=summary?typeof summary.value==="number"?summary.ratio?rate(summary.value):fmt(summary.value)+(summary.percent?"%":""):text(summary.value)||"–":"–";
  d.classList.add("sv-kpi");const accent=color(item.accent,"#118dff");d.style.borderLeftColor=accent;d.style.background=color(item.back,"#fff");d.style.color=color(item.color);const sourceName=el("small",{textContent:text(k.sourceTitle)});sourceName.style.color=accent;const strong=el("strong",{textContent:value});strong.style.color=typeof BICanvasTools!=="undefined"?color(BICanvasTools.kpiColor(item.colorRule,summary?.value,item.valueColor||accent),accent):color(item.valueColor,accent);strong.style.fontSize=number(item.fs,27,8,100)+"px";d.append(sourceName,el("small",{textContent:text(k.file)}),el("span",{className:"sv-kpi-label",textContent:text(k.label)}),strong);if(item.detail!==false)d.append(el("small",{textContent:text(k.method)}),el("small",{textContent:text(detail)}));
}
function object(it){
  const d=el("div",{className:"sv-object"});d.dataset.id=text(it.id);Object.assign(d.style,{left:number(it.x)+"px",top:number(it.y)+"px",width:number(it.w,0,0,10000)+"px",height:number(it.h,0,0,10000)+"px",opacity:number(it.op,1,0,1),fontFamily:fonts.includes(it.ff)?'"'+it.ff+'",sans-serif':""});
  if(it.t==="chart"){d.classList.add("sv-chart");d._render=()=>renderChart(d,it);d.tabIndex=0;d.onclick=()=>{active=it.id;controls()};d.onkeydown=e=>{if(e.key==="Enter")d.onclick()};return d}
  if(it.t==="kpi"){renderKpi(d,it);return d}
  if(it.t==="slicer"){d.classList.add("sv-slicer");const host=el("div");d.append(host);BISlicer.mount(host,it.slicer,it.options,next=>applySlicers(new Map([[it.id,next]])));return d}
  if(it.t==="image"){if(typeof it.image==="string"&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(it.image))d.append(el("img",{src:it.image,alt:"ภาพประกอบ",draggable:false}));return d}
  if(it.t==="text"){const t=el("div",{className:"sv-text",textContent:text(it.text)});Object.assign(t.style,{fontSize:number(it.fs||8,8,8,300)+"px",color:color(it.color),fontWeight:it.bold?"700":"400",fontStyle:it.italic?"italic":"normal",textDecoration:[it.under?"underline":"",it.strike?"line-through":""].filter(Boolean).join(" "),textAlign:["left","center","right","justify"].includes(it.align)?it.align:"left",lineHeight:number(it.lh||1.3,1.3,.8,3),letterSpacing:number(it.ls,0,-5,30)+"px",background:color(it.back,"transparent")});d.style.height="auto";d.style.minHeight=number(it.h,0,0,10000)+"px";d.append(t);return d}
  if(["rect","ellipse","poly"].includes(it.t)){d.style.background=it.nofill?"transparent":color(it.fill,"#118dff");if(it.t==="poly")d.style.clipPath=shapes[it.shape]||"";else{d.style.border=number(it.sw,0,0,40)+"px solid "+color(it.stroke);d.style.borderRadius=it.t==="ellipse"?"50%":number(it.r,0,0,100)+"px"}return d}
  if(["line","arrow","connector"].includes(it.t)){
    const connector=it.t==="connector",w=connector?doc.size[0]:number(it.w,0,0,10000),h=connector?doc.size[1]:number(it.h,0,0,10000),v=svg("svg",{width:w,height:Math.max(1,h),viewBox:"0 0 "+w+" "+Math.max(1,h)});v.style.overflow="visible";v.style.pointerEvents="none";
    if(connector)Object.assign(d.style,{left:"0px",top:"0px",width:w+"px",height:h+"px",pointerEvents:"none"});
    const markerId="sv-arrow-"+text(it.id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,100),stroke=color(it.stroke,"#2563eb"),mark=svg("marker",{id:markerId,viewBox:"0 0 10 10",refX:9,refY:5,markerWidth:5,markerHeight:5,orient:"auto-start-reverse"}),defs=svg("defs");mark.append(svg("path",{d:"M0 0L10 5L0 10Z",fill:stroke}));defs.append(mark);v.append(defs);
    const path=connector?typeof it.path==="string"&&/^[MLC0-9.,\s+eE-]+$/.test(it.path)?it.path:"":`M 0 ${it.flip?h:0} L ${w} ${it.flip?0:h}`,line=svg("path",{d:path,stroke,fill:"none","stroke-width":number(it.sw,2,0,40),"stroke-linecap":"round","stroke-linejoin":"round"});
    if(it.t==="arrow"||["end","both"].includes(it.arrow))line.setAttribute("marker-end","url(#"+markerId+")");if(["start","both"].includes(it.arrow))line.setAttribute("marker-start","url(#"+markerId+")");if(it.dash==="dash"||it.dash==="dot")line.setAttribute("stroke-dasharray",it.dash==="dash"?"10 6":"2 5");v.append(line);d.append(v);d.style.pointerEvents="none";return d
  }
  return d;
}
function render(){if(!doc)return;dispose();fit();for(const item of current()){try{const node=object(item);stage.append(node);node._render?.()}catch{}}$("sv-pages").value=String(page);$("sv-prev").disabled=page===0||!!liveRoom&&!liveRoom.host;$("sv-next").disabled=page>=doc.pages.length-1||!!liveRoom&&!liveRoom.host;$("sv-pages").disabled=!!liveRoom&&!liveRoom.host;fit();controls();$("sv-slicer-tools").hidden=!slicerItems().length;renderSlicerPanel();if(liveRoom)liveRoom.mount();else if(isFull())viewerInk.mount()}
init();
})();
