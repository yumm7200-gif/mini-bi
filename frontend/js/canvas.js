(()=>{
const SZ=[[1280,720,"16:9 (1280×720)"],[1024,768,"4:3 (1024×768)"],[800,800,"1:1 (800×800)"],[720,1280,"9:16 (720×1280)"]],
 blank=()=>({size:[1280,720],bg:"#ffffff",pages:[{items:[]}],cur:0}),uid=()=>Math.random().toString(36).slice(2,9),
 PAL=["#118DFF","#12239E","#E66C37","#6B007B","#E044A7","#744EC2","#D9B300","#D64550","#01B8AA","#374649","#FD625E","#F2C80F"];
const M=new Set();let LY=false;
let cv=blank(),name="",S=null,K=1,P=false,T,dirty=false,selChart,kpiTargetStatus,selFile,selTable,selBoard,fi,railObserver,cvFiles=[],boardMode="shared",boardSeq=0,zoomFactor=1,panMode=false,copyBusy=false;
let canvasInk=null,ribbonCollapsed=false,smartGuides=true,presentStarted=0;
const V=()=>$("canvasview"),stage=()=>$("cvstage"),pg=()=>cv.pages[cv.cur].items,cur=()=>pg().find(i=>i.id===S);
const cdb=async(m,f)=>{const d=await db;return new Promise((ok,no)=>{const t=d.transaction("canvas",m),q=f(t.objectStore("canvas"));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
const SHARED_BOARD="\u0000mini-bi-combined";
// Each fresh application load starts in the combined workspace. The file Canvas remains selectable.
const boardKey=()=>collab?"collab":boardMode==="shared"?SHARED_BOARD:current;
let canvasWrite=null,collab=false;
async function put(){
  clearTimeout(T);if(collab){if(dirty){dirty=false;window.collabEdited?.()}return;}while(canvasWrite)await canvasWrite;
  if(!dirty||!name)return;
  const record={name,doc:JSON.parse(JSON.stringify(cv))};dirty=false;
  const write=cdb("readwrite",o=>o.put(record));canvasWrite=write;
  try{await write}catch(e){if(name===record.name)dirty=true;throw e}finally{if(canvasWrite===write)canvasWrite=null}
}
let undoStack=[],redoStack=[],historyLast="",historyComparable="",undoButton,redoButton,deletePageButton;
const historySnapshot=()=>JSON.stringify(cv);
const historyKey=()=>JSON.stringify({...cv,cur:0});
function updateHistoryButtons(){if(undoButton)undoButton.disabled=!undoStack.length;if(redoButton)redoButton.disabled=!redoStack.length}
function resetHistory(){undoStack=[];redoStack=[];historyLast=historySnapshot();historyComparable=historyKey();updateHistoryButtons()}
function historyPush(stack,snapshot){stack.push(snapshot);while(stack.length>25||stack.length>1&&stack.reduce((n,s)=>n+s.length,0)>10_000_000)stack.shift()}
function recordHistory(){const next=historySnapshot(),key=historyKey();if(historyLast&&key!==historyComparable){historyPush(undoStack,historyLast);redoStack=[]}historyLast=next;historyComparable=key;updateHistoryButtons()}
function historyStep(redo){if(P)return;const from=redo?redoStack:undoStack,to=redo?undoStack:redoStack;if(!from.length)return;historyPush(to,historySnapshot());cv=normalizeCanvasDoc(JSON.parse(from.pop()),boardMode==="file"?name:"");S=null;M.clear();historyLast=historySnapshot();historyComparable=historyKey();save(false);updateHistoryButtons();render()}
const save=(history=true)=>{if(history)recordHistory();if(collab){window.collabEdited?.();return}dirty=true;clearTimeout(T);T=setTimeout(()=>put().catch(e=>console.warn("Canvas local save failed",e)),400)};
window.flushCanvas=async()=>{do{await put()}while(name&&(dirty||canvasWrite))};
window.canvasCloudState=()=>({boardMode,lastFile:current,route:window.getRoute?.()||"welcome"});
window.restoreCanvasBoardMode=mode=>{if(mode==="shared"||mode==="file")boardMode=mode};
window.cdel=n=>{if(n===name){name="";dirty=false;clearTimeout(T)}cvFiles=cvFiles.filter(f=>f.name!==n);return cdb("readwrite",o=>o.delete(n)).catch(()=>{})};
const sourceFiles=()=>collab?cvFiles:current?[cvActiveFile(),...cvFiles.filter(f=>f.name!==current)]:cvFiles;
const pageSlicers=(page=cv.cur)=>(cv.pages[page]?.items||[]).filter(i=>i.t==="slicer"&&!i.hide).map(i=>i.slicer);
const sourceContext=(s,page=cv.cur,skipSlicers=false)=>{const slicers=pageSlicers(page);const src=s?.src||{file:current,table:""};if(!src.file)return null;const ctx=cvSourceContext(src,sourceFiles());return ctx?{...ctx,slicers,skipSlicers}:null};
function addCanvasSlicer(existing){const sources=tableChoices().map(([key,label])=>{const [file,table]=JSON.parse(key);return {source:{file,table},label}});if(!sources.length)return BIDialog.alert("นำเข้าไฟล์ก่อนเพิ่ม Slicer");const state=existing?.slicer||{source:selectedTable()||sources[0].source};BISlicer.configure({state,sources,context:src=>cvSourceContext(src,sourceFiles()),parseDate:day,parseNum:num,commit:next=>{if(existing){existing.slicer=next;save();render()}else add({t:"slicer",w:270,h:280,slicer:next})}})}
function openCanvasSlicerPanel(){const d=$("cv-slicer-panel");if(!d)return;const refresh=()=>{const host=d.querySelector(".cv-slicer-panel-list");host.replaceChildren(...pg().filter(i=>i.t==="slicer"&&!i.hide).map(it=>{const st=it.slicer,ctx=cvSourceContext(st.source,sourceFiles()),host=el("div");BISlicer.mount(host,st,ctx?.cols.includes(st.column)?BISlicer.options(ctx.rows,st,day,num):null,next=>{it.slicer=next;save();render();refresh()});return host}));if(!host.children.length)host.textContent="ไม่มี Slicer ในหน้านี้"};d.replaceChildren(el("h2",{textContent:"ตัวกรองบนหน้านี้"}),BISlicer.button("ล้างทั้งหมด","clear",()=>{clearCanvasSlicers();refresh()}),el("div",{className:"cv-slicer-panel-list"}),btn("ปิด",()=>d.close()));refresh();if(!d.open)d.showModal()}
function clearCanvasSlicers(){for(const it of pg())if(it.t==="slicer")it.slicer=BISlicer.reset(it.slicer);save();render()}
const fileCharts=file=>!collab&&file===current?specs:(sourceFiles().find(f=>f.name===file)?.specs||[]);
const sourceName=s=>s.src?s.src.file+(s.src.table?" › "+s.src.table:""):current;
const tableKey=(file,table)=>JSON.stringify([file,table||""]);
function tableChoices(){return sourceFiles().flatMap(f=>[[tableKey(f.name,""),f.name],...Object.keys(f.model?.t||{}).map(t=>[tableKey(f.name,t),f.name+" › "+t])])}
function reportChoice(file,id){return "report:"+JSON.stringify([file,id])}
function selectedTable(){try{const [file,table]=JSON.parse(selTable.value);return {file,table}}catch{return null}}

// Canvas links are presentation objects, not report filters. Anchors refer to
// canvas item IDs (not chartIds); free points and bends use page coordinates.
const PORT_SIDES=["top","right","bottom","left"];
const LINK_TYPES=[["straight","เส้นตรง"],["elbow","หักศอกแนวนอน"],["elbowV","หักศอกแนวตั้ง"],["curve","เส้นโค้ง"],["polyline","หลายจุดหักมุม"]];
const KPI_TYPES=[["groups","จำนวนกลุ่ม"],["aggregate","ค่าคำนวณหลัก"],["min","ต่ำสุด"],["max","สูงสุด"]];
const KPI_KEYS=KPI_TYPES.map(x=>x[0]);
const point=(x=0,y=0)=>({x,y}),copyPoint=p=>point(p?.x||0,p?.y||0);
const midpoint=(a,b)=>point((a.x+b.x)/2,(a.y+b.y)/2);
const canAnchor=i=>i&&!["connector","line","arrow"].includes(i.t);
const itemBounds=i=>({x:i.x||0,y:i.y||0,w:i.w||0,h:i.h||0});
function portPoint(i,side,bounds=itemBounds){
  const b=bounds(i),x=b.x,y=b.y,w=b.w,h=b.h;
  return side==="top"?point(x+w/2,y):side==="right"?point(x+w,y+h/2):side==="bottom"?point(x+w/2,y+h):point(x,y+h/2);
}
function endPoint(end,items,bounds=itemBounds){
  const target=items.find(i=>i.id===end?.anchor?.id);
  return canAnchor(target)&&PORT_SIDES.includes(end.anchor.side)?portPoint(target,end.anchor.side,bounds):copyPoint(end);
}
function connectorGeometry(it,items,bounds=itemBounds){
  const a=endPoint(it.start,items,bounds),b=endPoint(it.end,items,bounds),m=midpoint(a,b),handles=[{key:"start",...a},{key:"end",...b}];
  let points=[a,b],d="";
  if(it.route==="curve"){
    const sign=b.x>=a.x?1:-1,span=Math.max(40,Math.abs(b.x-a.x)*.45);
    const c=it.c1?point(a.x+it.c1.x,a.y+it.c1.y):point(a.x+span*sign,a.y);
    const e=it.c2?point(b.x+it.c2.x,b.y+it.c2.y):point(b.x-span*sign,b.y);
    handles.push({key:"c1",...c},{key:"c2",...e});
    d="M "+a.x+" "+a.y+" C "+c.x+" "+c.y+" "+e.x+" "+e.y+" "+b.x+" "+b.y;
  }else{
    if(it.route==="elbow"){
      const x=m.x+(it.bend||0);points=[a,point(x,a.y),point(x,b.y),b];handles.push({key:"bend",...point(x,m.y)});
    }else if(it.route==="elbowV"){
      const y=m.y+(it.bend||0);points=[a,point(a.x,y),point(b.x,y),b];handles.push({key:"bend",...point(m.x,y)});
    }else if(it.route==="polyline"){
      const via=Array.isArray(it.via)?it.via:[point(m.x,a.y),point(m.x,b.y)];
      points=[a,...via,b];via.forEach((p,i)=>handles.push({key:"via"+i,...p}));
    }
    d=points.map((p,i)=>(i?"L ":"M ")+p.x+" "+p.y).join(" ");
  }
  return {a,b,m,points,handles,d};
}
function snapPort(p,items,bounds=itemBounds,range=18){
  let best=null,dist=range;
  for(const it of items)if(canAnchor(it)&&!it.hide)for(const side of PORT_SIDES){
    const q=portPoint(it,side,bounds),d=Math.hypot(q.x-p.x,q.y-p.y);
    if(d<=dist){dist=d;best={...q,anchor:{id:it.id,side}}}
  }
  return best||copyPoint(p);
}
function moveConnector(it,original,dx,dy){
  for(const key of ["start","end"]){const e=original[key];if(e&&!e.anchor)it[key]=point(e.x+dx,e.y+dy)}
  if(Array.isArray(original.via))it.via=original.via.map(p=>point(p.x+dx,p.y+dy));
}
function detachLinks(items,removed,bounds=itemBounds){
  for(const it of items)if(it.t==="connector")for(const key of ["start","end"]){
    if(removed.has(it[key]?.anchor?.id))it[key]=endPoint(it[key],items,bounds);
  }
}
function clonePageItems(items){
  const ids=new Map(items.map(i=>[i.id,uid()])),groups=new Map(),out=JSON.parse(JSON.stringify(items));
  for(const i of out){i.id=ids.get(i.id);if(i.t==="slicer"&&i.slicer)i.slicer.id=i.id;if(i.t==="chart"&&i.spec)i.spec.chartId=newChartId();if(i.g){if(!groups.has(i.g))groups.set(i.g,uid());i.g=groups.get(i.g)}
    if(i.t==="connector")for(const k of ["start","end"]){const a=i[k]?.anchor;if(a){if(ids.has(a.id))a.id=ids.get(a.id);else delete i[k].anchor}}
    if(i.t==="kpi"&&i.source?.kind==="canvas"&&ids.has(i.source.id))i.source.id=ids.get(i.source.id);
  }
  // Refresh the copied KPI's chartId as well as its object/connector ID.
  for(const i of out)if(i.t==="kpi"&&i.source?.kind==="canvas"){
    const target=out.find(x=>x.id===i.source.id&&x.t==="chart"&&x.spec);
    if(target)i.source.chartId=target.spec.chartId;
  }
  return out;
}
function selectedCanvasKpiSource(items,selectedId){
  const it=items.find(i=>i.id===selectedId&&i.t==="chart"&&i.spec&&i.spec.type!=="rawtable");
  return it?{kind:"canvas",id:it.id,chartId:it.spec.chartId,...(it.spec.src?.file?{file:it.spec.src.file}:{})}:null;
}
function kpiSource(source,items,configs){
  if(source?.kind==="canvas"){const it=items.find(i=>i.id===source.id&&i.t==="chart"&&i.spec&&i.spec.type!=="rawtable"&&(!source.chartId||i.spec.chartId===source.chartId));return it?{spec:it.spec,title:it.spec.title||autoName(it.spec),item:it}:null}
  if(source?.kind!=="report")return null;
  const original=source?.file?fileCharts(source.file).find(s=>s.chartId===source.id):configs.get(source?.id);const spec=original&&source?.file?{...original,src:{file:source.file,table:"",report:true}}:original;return spec?{spec,title:spec.title||autoName(spec)}:null;
}
function kpiItemsFor(source,items,configs,page){
  const ref=kpiSource(source,items,configs);if(!ref||source?.kind==="canvas"&&source.chartId&&!ref.spec.src)return null;const ctx=ref.spec.src||typeof pageSlicers!=="undefined"?sourceContext(ref.spec,page):null;if(ref.spec.src&&!ctx)return null;const names=ctx?.cols||cols,meta=ctx?.model||model;if((ref.spec.type!=="card"&&!names.includes(ref.spec.x))||(ref.spec.agg!=="ratio"&&ref.spec.agg!=="count"&&!names.includes(ref.spec.y)&&!meta.m?.[ref.spec.y]))return null;
  const rows=data(ref.spec,ctx),plot=ref.spec.type==="card"?{labels:[metricLabel(ref.spec,meta)],sets:[{name:null,data:[calc(rows,ref.spec,undefined,ctx)]}],actual:[],mode:"actual"}:displayData(rows,ref.spec,ctx);
  if(["pie","doughnut","polarArea"].includes(ref.spec.type)&&[...plot.sets,...plot.actual].some(g=>g.data.some(v=>Number.isFinite(v)&&v<0)))plot.sets=plot.sets.map(g=>({...g,data:g.data.map(()=>null)}));
  // Table visuals display the first series; extrema must refer only to visible points.
  if(ref.item&&ref.spec.type==="table")plot.sets=plot.sets.slice(0,1);
  return {ref,summary:chartSummary(rows,ref.spec,plot,ctx),mode:plot.mode,method:metricLabel(ref.spec,meta),rowCount:rows.length};
}
function kpiValue(item){return typeof item?.value==="number"?(item.ratio?ratioFormat(item.value):valueFormat(item.value)+(item.percent&&Number.isFinite(item.value)?"%":"")):item?.value==null?"–":String(item.value)}
function sourceAccent(source){
  const key=(source?.file||"")+ (source?.id||""),i=[...key].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  return PAL[i%PAL.length];
}
const svgNode=(tag,attrs={})=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
const findNode=id=>stage()?.querySelector('[data-id="'+CSS.escape(id)+'"]');
function liveBounds(i){const n=findNode(i.id);return {x:i.x||0,y:i.y||0,w:n?.offsetWidth||i.w||0,h:n?.offsetHeight||i.h||0}}
function pagePoint(e){const r=stage().getBoundingClientRect();return point(Math.round((e.clientX-r.left)/K),Math.round((e.clientY-r.top)/K))}
function clearPorts(){stage()?.querySelector(".cv-ports")?.remove()}
function showPorts(active){
  clearPorts();const layer=el("div",{className:"cv-ports"});
  for(const it of pg())if(canAnchor(it)&&!it.hide)for(const side of PORT_SIDES){
    const p=portPoint(it,side,liveBounds),n=el("span",{className:"cv-port"+(active?.id===it.id&&active?.side===side?" hot":"")});
    n.style.left=p.x+"px";n.style.top=p.y+"px";layer.append(n);
  }stage().append(layer);
}
function refreshConnector(d,it){
  const g=connectorGeometry(it,pg(),liveBounds),[w,h]=cv.size;
  for(const [key,p] of [["start",g.a],["end",g.b]])if(it[key]?.anchor){it[key].x=p.x;it[key].y=p.y}
  d.style.width=w+"px";d.style.height=h+"px";d.style.left="0";d.style.top="0";
  const v=d._linkSvg;if(!v)return;v.setAttribute("viewBox","0 0 "+w+" "+h);
  const width=Math.max(1,Number(it.sw)||2),color=it.stroke||"#118dff";
  d._linkPath.setAttribute("d",g.d);d._hitPath.setAttribute("d",g.d);
  d._linkPath.setAttribute("stroke",color);d._linkPath.setAttribute("stroke-width",width);
  d._linkPath.setAttribute("stroke-dasharray",it.dash==="dash"?"10 6":it.dash==="dot"?"2 5":"none");
  d._hitPath.setAttribute("stroke-width",Math.max(15,width+10));d._arrow.setAttribute("fill",color);
  for(const [key,v] of [["marker-start",["start","both"].includes(it.arrow)],["marker-end",["end","both"].includes(it.arrow)]]){
    if(v)d._linkPath.setAttribute(key,"url(#cv-link-"+it.id+")");else d._linkPath.removeAttribute(key);
  }
  for(const p of g.handles){const n=d.querySelector('[data-link-handle="'+p.key+'"]');if(n){n.style.left=p.x+"px";n.style.top=p.y+"px";n.classList.toggle("attached",!!it[p.key]?.anchor)}}
}
function refreshConnectors(){if(!stage())return;for(const it of pg())if(it.t==="connector"){const n=findNode(it.id);if(n)refreshConnector(n,it)}}
function makeConnector(d,it){
  const svg=svgNode("svg",{class:"cv-link-svg","aria-hidden":"true"}),defs=svgNode("defs"),marker=svgNode("marker",{id:"cv-link-"+it.id,viewBox:"0 0 10 10",refX:9,refY:5,markerWidth:5,markerHeight:5,orient:"auto-start-reverse"});
  const arrow=svgNode("path",{d:"M 0 0 L 10 5 L 0 10 z"});marker.append(arrow);defs.append(marker);
  const line=svgNode("path",{class:"cv-link-visible",fill:"none","stroke-linecap":"round","stroke-linejoin":"round"}),hit=svgNode("path",{class:"cv-link-hit",fill:"none",stroke:"transparent","stroke-linecap":"round","stroke-linejoin":"round"});
  svg.append(defs,line,hit);d.append(svg);Object.assign(d,{_linkSvg:svg,_linkPath:line,_hitPath:hit,_arrow:arrow});
}
function connectorHandles(d,it){
  const g=connectorGeometry(it,pg(),liveBounds);
  for(const hp of g.handles){
    const n=el("div",{className:"h cv-link-handle"+(["start","end"].includes(hp.key)?" endpoint":" bend"),title:["start","end"].includes(hp.key)?"ลากปลายเส้นไปติดจุดเชื่อม หรือกด Shift เพื่อลากแนวตรง":"ลากเพื่อดัดเส้น"});
    n.dataset.linkHandle=hp.key;d.append(n);
    n.onpointerdown=e=>{
      e.stopPropagation();e.preventDefault();n.setPointerCapture(e.pointerId);
      const key=hp.key;
      if(it.route==="polyline"&&!Array.isArray(it.via))it.via=g.points.slice(1,-1).map(copyPoint);
      const move=m=>{
        let p=pagePoint(m),geo=connectorGeometry(it,pg(),liveBounds);
        if(key==="start"||key==="end"){
          if(m.shiftKey){const other=key==="start"?geo.b:geo.a;if(Math.abs(p.x-other.x)>Math.abs(p.y-other.y))p.y=other.y;else p.x=other.x}
          it[key]=snapPort(p,pg(),liveBounds,20/Math.max(K,.15));showPorts(it[key].anchor);
        }else if(key==="bend"){it.bend=it.route==="elbowV"?p.y-geo.m.y:p.x-geo.m.x}
        else if(key==="c1"||key==="c2"){const a=key==="c1"?geo.a:geo.b;it[key]=point(p.x-a.x,p.y-a.y)}
        else if(key.startsWith("via"))it.via[Number(key.slice(3))]=p;
        refreshConnector(d,it);
      };
      n.onpointermove=move;
      n.onpointerup=n.onpointercancel=()=>{n.onpointermove=n.onpointerup=n.onpointercancel=null;clearPorts();save();syncPages()};
    };
  }refreshConnector(d,it);
}
function makeKpi(d,it){
  const boardItems=cv.pages.flatMap(page=>page.items);
  const result=kpiItemsFor(it.source,boardItems,chartConfigs),index=KPI_KEYS.indexOf(it.metric),item=result?.summary[index];
  const label=it.title||item?.label||KPI_TYPES[index]?.[1]||"KPI",accent=it.accent||sourceAccent(it.source);
  d.style.setProperty("--kpi-accent",accent);d.style.background=it.back||"#ffffff";d.style.color=it.color||"#252423";d.style.fontFamily=cvFont(it.ff);
  const ref=result?.ref||kpiSource(it.source,boardItems,chartConfigs),filename=ref?(ref.spec.src?sourceName(ref.spec):it.source?.kind==="canvas"&&it.source.chartId?"ไม่ทราบไฟล์ต้นทาง":sourceName(ref.spec)):it.source?.file||"";
  const source=el("div",{className:"cv-kpi-source",textContent:ref?.title||"ไม่พบกราฟต้นทาง"});
  const file=el("div",{className:"cv-kpi-file",textContent:filename,title:filename});
  const title=el("div",{className:"cv-kpi-label",textContent:label}),value=el("strong",{className:"cv-kpi-value",textContent:kpiValue(item)});
  const period={day:"รายวัน",month:"รายเดือน",quarter:"รายไตรมาส",year:"รายปี"}[ref?.spec.bucket]||"";
  const pointDetail=[period,item?.detail].filter(Boolean).join(" · ");
  const method=result?result.method+(it.metric==="min"||it.metric==="max"?(result.mode==="actual"?" · จุดกราฟ":result.mode==="stack100"?" · สัดส่วน 100%":result.mode==="total"?" · % ของผลรวม":" · % ของค่าสูงสุด"):""):"";
  const detail=el("div",{className:"cv-kpi-detail",textContent:pointDetail||"เลือกกราฟต้นทางใหม่"});
  const how=el("div",{className:"cv-kpi-method",textContent:method});
  d.title=[ref?.title,filename,label,method,pointDetail].filter(Boolean).join("\n");
  value.style.fontSize=(it.fs||27)+"px";value.style.color=typeof BICanvasTools!=="undefined"?BICanvasTools.kpiColor(it.colorRule,item?.value,it.valueColor||accent):it.valueColor||accent;d.append(source,file,title,value);if(it.detail!==false)d.append(how,detail);
}
function linkSourceChoices(){
  return [...pg().filter(i=>i.t==="chart"&&i.spec&&i.spec.type!=="rawtable").map(i=>["canvas:"+i.id,"Canvas · "+(i.spec.title||autoName(i.spec))+" · "+sourceName(i.spec)]),...sourceFiles().flatMap(f=>fileCharts(f.name).filter(s=>s.type!=="rawtable").map(s=>[reportChoice(f.name,s.chartId),"Report · "+(s.title||autoName(s))+" · "+f.name]))];
}
const parseSource=value=>{const cut=value.indexOf(":");if(cut<0)return null;const kind=value.slice(0,cut),id=value.slice(cut+1);if(kind==="report"&&id.startsWith("[")){try{const [file,chart]=JSON.parse(id);return {kind,file,id:chart}}catch{}}return {kind,id}};
const sourceChoice=source=>source?.kind==="report"?reportChoice(source.file||current,source.id):source?.kind+":"+source?.id;
function newConnector(route,start,end,stroke="#2563eb"){
  return {t:"connector",id:uid(),route,start,end,stroke,sw:2.5,dash:"solid",arrow:"end",op:1};
}
function addLink(route){
  const n=pg().length%8*25,link=newConnector(route,point(60+n,80+n),point(290+n,route==="straight"?80+n:180+n));
  pg().push(link);M.clear();M.add(link.id);S=link.id;save();render();
}
function requestKpis(metrics){
  const selected=selectedCanvasKpiSource(pg(),S);
  if(selected)return addKpis(selected,metrics);
  openKpiSourcePicker(metrics);
}
function openKpiSourcePicker(metrics){
  if(document.getElementById("cv-kpi-picker")?.open)return;
  const choices=linkSourceChoices(),board=name,page=cv.cur,doc=cv;
  const dlg=el("dialog",{id:"cv-kpi-picker",className:"cv-kpi-picker"});
  dlg.setAttribute("aria-labelledby","cv-kpi-picker-title");
  const heading=el("h3",{id:"cv-kpi-picker-title",textContent:"เลือกกราฟต้นทางของ KPI"});
  const select=el("select",{ariaLabel:"กราฟต้นทาง"});
  select.append(el("option",{value:"",textContent:"— เลือกกราฟ —"}),...choices.map(([value,textContent])=>el("option",{value,textContent})));select.value="";
  const desc=el("p",{className:"cv-kpi-picker-detail",role:"status",textContent:choices.length?"เลือกกราฟ Canvas หน้านี้ หรือกราฟ Report จากไฟล์ที่ต้องการ":"ยังไม่พบกราฟต้นทาง กรุณาสร้างกราฟก่อน"});
  const confirm=btn("เพิ่ม KPI",()=>{if(name!==board||cv!==doc||cv.cur!==page)return dlg.close();const choice=parseSource(select.value);if(!choice)return;const source=choice.kind==="canvas"?selectedCanvasKpiSource(pg(),choice.id):choice;if(!source||!kpiSource(source,pg(),chartConfigs)){desc.textContent="ไม่พบกราฟต้นทาง กรุณาเลือกใหม่";return}dlg.close();addKpis(source,metrics)});
  confirm.disabled=true;
  select.onchange=()=>{const choice=parseSource(select.value),source=choice?.kind==="canvas"?selectedCanvasKpiSource(pg(),choice.id):choice;const ref=kpiSource(source,pg(),chartConfigs);confirm.disabled=!ref;desc.textContent=ref?ref.title+" · "+sourceName(ref.spec):"เลือกกราฟต้นทางก่อน"};
  const actions=el("div",{className:"cv-kpi-picker-actions"});actions.append(btn("ยกเลิก",()=>dlg.close()),confirm);
  dlg.append(heading,select,desc,actions);document.body.append(dlg);
  dlg.addEventListener("close",()=>dlg.remove(),{once:true});dlg.addEventListener("keydown",e=>e.stopPropagation());
  dlg.showModal();
}
function addKpis(source,metrics){
  // Capture a stable source, never consult the Ribbon's Report selection.
  if(source?.kind==="canvas"&&!source.chartId)source=selectedCanvasKpiSource(pg(),source.id);
  const ref=kpiSource(source,pg(),chartConfigs);if(!ref)return BIDialog.alert("เลือกกราฟต้นทางก่อน");
  if(!ref.spec.src||!sourceContext(ref.spec))return BIDialog.alert("ไม่พบไฟล์ต้นทางของกราฟนี้ กรุณาเปิดตั้งค่ากราฟและเลือกไฟล์ต้นทางก่อน");
  const [W,H]=cv.size,w=Math.min(256,Math.max(160,W*.31)),h=Math.min(150,Math.max(110,H*.22)),accent=sourceAccent(source),items=pg();
  const target=ref.item?liveBounds(ref.item):null,right=target&&target.x+target.w+w+42<=W,left=target&&!right&&target.x-w-42>=0;
  const across=target&&!right&&!left,baseX=target?(right?target.x+target.w+34:left?target.x-w-34:Math.max(12,Math.min(target.x,W-w-12))):Math.min(60+(items.length%6)*25,W-w-12);
  const colsAcross=Math.max(1,Math.floor((W-baseX)/(w+12))),nRows=across?Math.ceil(metrics.length/colsAcross):metrics.length,baseY=Math.max(8,Math.min(H-nRows*(h+12)-12,target?(across?target.y+target.h+32:target.y):30+(items.length%4)*25));
  let last=null;
  metrics.forEach((metric,i)=>{
    const x=Math.max(8,Math.min(W-w-8,baseX+(across?i%Math.max(1,Math.floor((W-baseX)/(w+12)))*(w+12):0))),y=Math.max(8,Math.min(H-h-8,baseY+(across?Math.floor(i/Math.max(1,Math.floor((W-baseX)/(w+12)))):i)*(h+12)));
    const k={t:"kpi",id:uid(),source:{...source},metric,x,y,w,h,accent,back:"#ffffff",color:"#252423",fs:27,detail:true,op:1};
    if(ref.item){
      const side=right?"right":left?"left":"bottom",endSide=right?"left":left?"right":"top";
      items.push(newConnector(across?"elbowV":"elbow",{...portPoint(ref.item,side,liveBounds),anchor:{id:ref.item.id,side}},{...portPoint(k,endSide),anchor:{id:k.id,side:endSide}},accent));
    }
    items.push(k);last=k;
  });
  M.clear();if(last){S=last.id;M.add(last.id)}save();render();
}

const autoName=s=>s.type==="rawtable"?"ตารางข้อมูล":`${s.agg==="ratio"?metricLabel(s):s.agg==="count"?"จำนวนแถว":s.y}${s.type==="card"?"":" ตาม "+s.x}`;
const cvDefaults=(rows,meta={},type="bar")=>({...recommendedVisualPreset(rows,meta,type),title:"",axisManual:false,aggManual:false});
function canvasChartScales(s,mode,ctx){
  const scales=chartScales(s,mode,ctx);
  if(["pie","doughnut"].includes(s.type))return scales;
  for(const axis of (["radar","polarArea"].includes(s.type)?["r"]:["x","y"])){
    const prev=scales[axis]||{};scales[axis]={...prev,ticks:{...prev.ticks,color:"#252423",font:{weight:"500"},backdropColor:"transparent"},grid:{...prev.grid,color:"#cbd5e1"},border:{...prev.border,color:"#94a3b8"},title:{...prev.title,color:"#334155"}};
    if(axis==="r")Object.assign(scales[axis],{pointLabels:{color:"#252423",font:{weight:"500"}},angleLines:{color:"#cbd5e1"}});
  }return scales;
}
function mkChart(c,spec,host){
  let s=spec,ctx=sourceContext(s);
  c.dataset.agg=s.agg;
  if(s.src&&!ctx){host.textContent="ไม่พบไฟล์ต้นทาง: "+sourceName(s);return null}
  if(!(ctx?.cols||cols).includes(s.x)||(s.agg!=="ratio"&&!(ctx?.cols||cols).includes(s.y)&&!(ctx?.model||model).m?.[s.y])){host.textContent="กราฟนี้ใช้คอลัมน์ที่ไม่มีในไฟล์นี้";return null}
  try{
    const rows=data(s,ctx),{labels,sets,actual,mode,warning}=displayData(rows,s,ctx),negative=[...sets,...actual].some(g=>g.data.some(v=>typeof v==="number"&&v<0));
    c.dataset.displayMode=mode;if(!labels.length){host.textContent="ไม่พบข้อมูลหลังกรอง";return null}
    if(warning&&sets.every(g=>g.data.every(v=>v===null))){host.textContent=warning;return null}
    const pie=["pie","doughnut","polarArea"].includes(s.type),color=s.hex||{green:"#01B8AA",blue:"#118DFF",purple:"#744EC2",orange:"#E66C37"}[s.color||"green"]||"#118DFF",
      type=[...HB,...ST,"bar"].includes(s.type)?"bar":s.type==="area"?"line":s.type,soft=s.type==="area"||s.type==="radar";
    if(typeof BIAdvanced!=="undefined"&&BIAdvanced.has(s.type)){
      return BIAdvanced.draw(c,s,advancedPlot(rows,s,ctx,{labels,sets,actual,mode,warning}),{metric:metricLabel(s,ctx?.model||model),axis:s.x,ratio:isRatioMetric(s,ctx?.rows||raw,ctx?.model||model),accent:color,paletteAccent:s.hex,onPoint:index=>{const v=labels[index];if(P&&v!==undefined&&toggleChartPoint(spec,v,ctx)){save();render()}}});
    }
    if(pie&&negative){host.textContent="กราฟวงกลมไม่รองรับค่าติดลบ กรุณาใช้กราฟแท่ง";return null}
    return new Chart(c,{type,data:{labels,datasets:sets.map((g,k)=>{const col=g.name===null?color:(typeof BIAdvanced!=="undefined"?BIAdvanced.paletteColor(PAL,k,s.hex):PAL[k%12]);
        return {label:g.name===null?(s.title||autoName(s)):g.name||"(ว่าง)",data:pie&&negative?g.data.map(()=>null):g.data,...(pie?{backgroundColor:labels.map((_,i)=>typeof BIAdvanced!=="undefined"?BIAdvanced.paletteColor(PAL,i,s.hex):PAL[i%12]),borderColor:"#fff"}:{backgroundColor:soft?col+"55":col,borderColor:col,fill:soft,tension:.3})}}).concat(refLines(s,sets,labels))},
      options:{maintainAspectRatio:false,animation:false,color:"#444",borderColor:"#e1dfdd",onClick:(e,hit)=>{if(P&&hit.length){if(hit[0].datasetIndex>=sets.length)return;const v=labels[hit[0].index];if(v!==undefined)setTimeout(()=>{if(P&&c.isConnected&&toggleChartPoint(spec,v,ctx)){save();render()} })}},
        indexAxis:HB.includes(s.type)?"y":"x",scales:canvasChartScales(s,mode,ctx),plugins:{legend:{display:pie||sets[0].name!==null,labels:{color:"#252423",font:{weight:"500"}}},subtitle:{display:!!warning,text:warning,color:"#252423"},tooltip:percentTooltip(mode,actual,s,ctx)}}});
  }catch(e){host.textContent="วาดกราฟไม่ได้: "+e.message;return null}
}
/* กราฟบนกระดาษ: พื้นหลัง ไฮไลท์แท่ง และรายละเอียดเมื่อชี้ */
Chart.register({id:"cvHover",
  beforeUpdate(ch){if(!ch.canvas.closest("#cvstage")||ch.config.type!=="bar"||ch.canvas.dataset.advanced)return;
    ch.canvas.style.pointerEvents="auto";ch.data.datasets.forEach(d=>{if(d.type&&d.type!=="bar")return;d.hoverBackgroundColor="#F2C80F";d.hoverBorderColor="#252423";d.hoverBorderWidth=2});
    const fmt=v=>v.toLocaleString("th-TH",{maximumFractionDigits:2}),t=ch.options.plugins.tooltip;
    t.callbacks.afterBody=items=>{const i=items[0];if(!i)return[];
      const all=i.dataset.data.filter(Number.isFinite),v=i.raw;if(!all.length||!Number.isFinite(v))return[];
      const sum=sumFinite(all),diff=v-sum/all.length,pct=ch.canvas.dataset.displayMode&&ch.canvas.dataset.displayMode!=="actual",out=["อันดับ "+(all.filter(x=>x>v).length+1)+" จาก "+all.length,(diff<0?"ต่ำกว่า":"สูงกว่า")+"ค่าเฉลี่ย "+fmt(Math.abs(diff))+(pct?" จุดเปอร์เซ็นต์":"")];
      if((!ch.canvas.dataset.displayMode||ch.canvas.dataset.displayMode==="actual")&&["sum","count"].includes(ch.canvas.dataset.agg)&&sum>0&&all.every(x=>x>=0))out.push("สัดส่วน "+fmt(v*100/sum)+"% ของทั้งหมด");
      return out}},
  beforeDraw(ch){if(!ch.canvas.closest("#cvstage,#cv-chart-preview"))return;const x=ch.ctx;x.save();x.globalCompositeOperation="destination-over";x.fillStyle="#f3f8fa";x.fillRect(0,0,ch.width,ch.height);x.restore()}
});
const geo=(d,it)=>{if(it.t==="connector"){refreshConnector(d,it);return}const s=d.style;s.left=it.x+"px";s.top=it.y+"px";s.width=it.w+"px";it.t==="text"?s.minHeight=it.h+"px":s.height=it.h+"px";
  const v=d.querySelector("svg");if(v){const y1=it.flip?it.h:0,y2=it.flip?0:it.h;v.setAttribute("width",it.w);v.setAttribute("height",Math.max(it.h,1));
    v.querySelectorAll("line").forEach(l=>{l.setAttribute("x1",0);l.setAttribute("x2",it.w);l.setAttribute("y1",y1);l.setAttribute("y2",y2)})}};
function resizeObject(o,key,dx,dy,type){
  let {x,y,w,h}=o;const horiz=key.includes("e")||key.includes("w"),vert=key.includes("n")||key.includes("s"),line=["line","arrow"].includes(type),minH=line?0:12;
  if(horiz){w=Math.max(12,o.w+(key.includes("e")?dx:-dx));if(key.includes("w"))x=o.x+o.w-w}
  if(type==="image"&&horiz){h=w*(o.h||1)/Math.max(1,o.w);if(key.includes("n"))y=o.y+o.h-h}
  else if(vert){h=Math.max(minH,o.h+(key.includes("s")?dy:-dy));if(key.includes("n"))y=o.y+o.h-h}
  return {x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h)};
}
const handles=(d,it)=>{if(it.t==="connector"){connectorHandles(d,it);return}
  const keys=["line","arrow"].includes(it.t)?["nw","se"]:it.t==="text"?["nw","n","ne","w","e","sw","s","se"]:["nw","ne","sw","se"];
  keys.forEach(k=>{
    const g=el("div",{className:"h "+k,title:it.t==="text"?"ลากเพื่อปรับกล่องข้อความ":"ลากเพื่อปรับขนาด"});
    g.onpointerdown=e=>{if(e.button!==0)return;e.stopPropagation();e.preventDefault();g.setPointerCapture(e.pointerId);
      const sx=e.clientX,sy=e.clientY,original={x:it.x,y:it.y,w:it.w,h:it.h},o={...original,h:it.t==="text"?d.offsetHeight:it.h};
      g.onpointermove=m=>{const next=resizeObject(o,k,(m.clientX-sx)/K,(m.clientY-sy)/K,it.t);Object.assign(it,next);geo(d,it);
        if(it.t==="text"){const content=Math.max(12,d.querySelector(".tx")?.scrollHeight||12),side=k==="w"||k==="e";it.h=side?content:Math.max(next.h,content);if(k.includes("n"))it.y=o.y+o.h-it.h;geo(d,it)}
        refreshConnectors();window.collabPreviewDrag?.([it])};
      const end=cancel=>{g.onpointermove=g.onpointerup=g.onpointercancel=g.onlostpointercapture=null;if(cancel){Object.assign(it,original);geo(d,it);refreshConnectors()}if(!cancel){if(it.t==="chart"&&it.spec.type==="card")upd(it);save();syncPages()}};
      g.onpointerup=()=>end(false);g.onpointercancel=g.onlostpointercapture=()=>end(true)};
    d.append(g)})};
function selectionRect(a,b){return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}}
function boundsOverlap(a,b){return a.x<=b.x+b.w&&a.x+a.w>=b.x&&a.y<=b.y+b.h&&a.y+a.h>=b.y}
function selectionMembers(items,ids){const set=new Set(ids),groups=new Set(items.filter(i=>set.has(i.id)&&i.g).map(i=>i.g));return items.filter(i=>set.has(i.id)||i.g&&groups.has(i.g)).map(i=>i.id)}
function marqueeIds(items,rect,bounds=itemBounds){
  return selectionMembers(items,items.filter(i=>{
    if(i.hide||i.lock)return false;
    if(i.t==="connector"){const g=connectorGeometry(i,items,bounds),p=g.points;return p.some((a,index)=>index>0&&boundsOverlap(rect,selectionRect(p[index-1],a)))||g.handles.some(a=>boundsOverlap(rect,{...a,w:0,h:0}))}
    return boundsOverlap(rect,bounds(i));
  }).map(i=>i.id));
}
function setCanvasSelection(ids,primary=null,refresh=true){
  const expanded=selectionMembers(pg(),ids);M.clear();for(const id of expanded)M.add(id);S=M.has(primary)?primary:[...M].at(-1)||null;
  stage().querySelectorAll(".cvi").forEach(n=>{n.classList.toggle("msel",M.has(n.dataset.id));n.classList.toggle("sel",n.dataset.id===S);n.querySelectorAll(".h").forEach(h=>h.remove())});
  const it=cur(),node=it&&findNode(it.id);if(node&&!it.lock&&M.size===1&&!P)handles(node,it);
  if(refresh)sync();
}
function startMarquee(e){
  const st=stage();if(e.target!==st||P||e.button!==0||panMode&&matchMedia("(max-width: 1000px)").matches)return;
  e.preventDefault();const start=pagePoint(e),initial=e.shiftKey||e.ctrlKey||e.metaKey?[...M]:[],original=[...M],primary=S;
  const box=el("div",{className:"cv-marquee"});st.append(box);st.setPointerCapture(e.pointerId);
  let dragged=false;
  const update=m=>{const pos=pagePoint(m),rect=selectionRect(start,pos);if(!dragged&&Math.hypot(rect.w,rect.h)*K<4)return;dragged=true;
    Object.assign(box.style,{left:rect.x+"px",top:rect.y+"px",width:rect.w+"px",height:rect.h+"px"});
    const selected=[...new Set([...initial,...marqueeIds(pg(),rect,liveBounds)])];if(selected.length!==M.size||selected.some(id=>!M.has(id)))setCanvasSelection(selected,null,false)};
  const finish=(m,cancel)=>{st.onpointermove=st.onpointerup=st.onpointercancel=st.onlostpointercapture=null;if(!cancel&&m)update(m);box.remove();
    if(cancel)setCanvasSelection(original,primary);else if(!dragged)setCanvasSelection(initial,primary);else sync()};
  st.onpointermove=update;st.onpointerup=m=>finish(m,false);st.onpointercancel=st.onlostpointercapture=()=>finish(null,true);
}
// Move IDs, not copies. Internal anchors remain attached; cross-slide endpoints
// become free at their last position. KPI links stay keyed by object/chart ID.
function movePageObjects(pages,from,to,ids,bounds=itemBounds){
  if(from===to||!pages[from]||!pages[to])return [];
  const items=pages[from].items,chosen=new Set(selectionMembers(items,ids)),moved=items.filter(i=>chosen.has(i.id));
  if(!moved.length||moved.some(i=>i.lock))return [];
  const stay=items.filter(i=>!chosen.has(i.id));
  for(const link of items.filter(i=>i.t==="connector"))for(const key of ["start","end"]){
    const a=link[key]?.anchor;if(a&&chosen.has(link.id)!==chosen.has(a.id))link[key]=endPoint(link[key],items,bounds);
  }
  pages[from].items=stay;pages[to].items.push(...moved);return moved.map(i=>i.id);
}
function moveSelectionToPage(index){
  const ids=movePageObjects(cv.pages,cv.cur,index,M.size?[...M]:[S],liveBounds);
  if(!ids.length)return false;cv.cur=index;M.clear();ids.forEach(id=>M.add(id));S=ids.at(-1);save();render();$("cvpages")?.querySelector("[aria-pressed=true]")?.scrollIntoView({block:"nearest",inline:"nearest"});return true;
}
function arrangeSelection(mode){
  const items=pg().filter(i=>M.has(i.id)||i.id===S),moves=BICanvasTools.align(items,mode);
  if(!moves.length)return BIDialog.alert("เลือกวัตถุอย่างน้อย 2 กลุ่ม (กระจายใช้ 3 กลุ่ม) ที่ไม่ล็อก ไม่ซ่อน และไม่มีเส้นเชื่อม");
  for(const m of moves){const it=items.find(i=>i.id===m.id);it.x=m.x;it.y=m.y}save();render();
}
const arrangeChoices=[["left","ชิดซ้าย","alignLeft"],["center","กึ่งกลางแนวนอน","alignCenter"],["right","ชิดขวา","alignRight"],["top","ชิดบน","alignTop"],["middle","กึ่งกลางแนวตั้ง","alignMiddle"],["bottom","ชิดล่าง","alignBottom"],["distX","กระจายแนวนอน","distributeX"],["distY","กระจายแนวตั้ง","distributeY"]];
function clearSmartGuides(){stage()?.querySelectorAll(".cv-smart-guide").forEach(n=>n.remove())}
function showSmartGuides(result){clearSmartGuides();for(const a of ["x","y"])if(Number.isFinite(result[a])){const n=el("div",{className:"cv-smart-guide "+a});n.style[a==="x"?"left":"top"]=result[a]+"px";stage().append(n)}}
function pageDropTarget(x,y){
  const rail=$("cvpages");if(!rail)return null;const r=rail.getBoundingClientRect();if(x<r.left||x>r.right||y<r.top||y>r.bottom)return null;
  return [...rail.querySelectorAll(".cv-page")].find(n=>{const b=n.getBoundingClientRect();return Number(n.dataset.pageIndex)!==cv.cur&&x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom})||null;
}
function highlightPageDrop(target){$("cvpages")?.querySelectorAll(".cv-drop-target").forEach(n=>n.classList.remove("cv-drop-target"));target?.classList.add("cv-drop-target")}
const down=(e,it,d)=>{
  if(P||panMode&&matchMedia("(max-width: 1000px)").matches||e.button>0||e.target.closest(".h,button,input,textarea,select,.bi-slicer-body")||d.querySelector("[contenteditable=true]"))return;
  e.preventDefault();if(e.ctrlKey||e.metaKey||e.shiftKey){toggle(it);return}
  if(M.has(it.id)){S=it.id;mark()}else pick(it.id);
  if(pg().some(i=>M.has(i.id)&&i.lock)||it.lock)return;d.setPointerCapture(e.pointerId);
  const sx=e.clientX,sy=e.clientY,move=pg().filter(i=>M.has(i.id)).map(i=>[i,i.t==="connector"?JSON.parse(JSON.stringify(i)):{x:i.x,y:i.y}]);let dragged=false;
  const restore=()=>{for(const [i,o] of move){Object.assign(i,JSON.parse(JSON.stringify(o)));const n=findNode(i.id);if(n)geo(n,i)}refreshConnectors()};
  const moveTo=m=>{if(!dragged&&Math.hypot(m.clientX-sx,m.clientY-sy)<4)return;dragged=true;
    const target=pageDropTarget(m.clientX,m.clientY);highlightPageDrop(target);if(target){clearSmartGuides();restore();return}
    let dx=(m.clientX-sx)/K,dy=(m.clientY-sy)/K;
    if(smartGuides&&typeof BICanvasTools!=="undefined"&&!m.altKey&&!move.some(([i])=>i.t==="connector")){
      const b=BICanvasTools.bounds(move.map(([i,o])=>({...liveBounds(i),x:o.x,y:o.y}))),other=pg().filter(i=>!M.has(i.id)&&!i.hide&&i.t!=="connector").map(liveBounds),[W,H]=cv.size;
      if(b){const match=BICanvasTools.snap(b,other,W,H,dx,dy,6/Math.max(K,.1));dx=match.dx;dy=match.dy;showSmartGuides(match)}
    }else clearSmartGuides();for(const [i,o] of move){if(i.t==="connector")moveConnector(i,o,dx,dy);else{i.x=Math.round(o.x+dx);i.y=Math.round(o.y+dy)}const n=findNode(i.id);if(n)geo(n,i)}refreshConnectors();window.collabPreviewDrag?.(move.map(([it])=>it))};
  const finish=(m,cancel)=>{d.onpointermove=d.onpointerup=d.onpointercancel=d.onlostpointercapture=null;const target=!cancel&&m&&dragged?pageDropTarget(m.clientX,m.clientY):null;highlightPageDrop(null);
    if(cancel){clearSmartGuides();restore();return}if(target){clearSmartGuides();restore();moveSelectionToPage(Number(target.dataset.pageIndex));return}if(!dragged)return;
    const r=stage().getBoundingClientRect();if(m.clientX<r.left||m.clientX>r.right||m.clientY<r.top||m.clientY>r.bottom){clearSmartGuides();restore();return}
    moveTo(m);clearSmartGuides();save();syncPages()};
  d.onpointermove=moveTo;d.onpointerup=m=>finish(m,false);d.onpointercancel=d.onlostpointercapture=()=>finish(null,true)};
const edit=(d,it)=>{const t=d.querySelector(".tx");d.querySelectorAll(".h").forEach(x=>x.remove());t.contentEditable="true";t.focus();getSelection().selectAllChildren(t);
  t.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.code==="KeyS"){e.preventDefault();t.blur();saveCanvasNow()}else if(e.key==="Escape")t.blur();e.stopPropagation()};
  t.oninput=()=>{if(collab){it.text=t.innerText;it.h=Math.max(it.h||12,t.scrollHeight||12);window.collabEdited?.()}};
  t.onblur=()=>{t.oninput=null;t.contentEditable="false";it.text=t.innerText;it.h=Math.max(it.h||12,t.scrollHeight||12);save();upd(it)}};
function mk(it){
  const d=el("div",{className:"cvi "+it.t}),s=d.style;d.dataset.id=it.id;s.opacity=it.op??1;
  if(it.t==="connector")makeConnector(d,it);
  else if(it.t==="kpi"){try{makeKpi(d,it)}catch(e){d.textContent="คำนวณ KPI ไม่ได้"}}
  else if(it.t==="slicer"){const state=it.slicer,ctx=cvSourceContext(state.source,sourceFiles()),host=el("div");d.append(host);BISlicer.mount(host,state,ctx?.cols.includes(state.column)?BISlicer.options(ctx.rows,state,day,num):null,next=>{it.slicer=next;save();render()},{edit:P?null:()=>addCanvasSlicer(it)})}
  else if(it.t==="text"){const t=el("div",{className:"tx",textContent:it.text});Object.assign(t.style,{fontFamily:cvFont(it.ff),fontSize:(it.fs||8)+"px",color:it.color,fontWeight:it.bold?700:400,fontStyle:it.italic?"italic":"normal",textDecoration:[it.under&&"underline",it.strike&&"line-through"].filter(Boolean).join(" ")||"none",textAlign:it.align,whiteSpace:"pre-wrap",wordBreak:"normal",overflowWrap:"anywhere",lineHeight:it.lh||1.3,letterSpacing:(it.ls||0)+"px",background:it.back||"transparent"});d.append(t)}
  else if(it.t==="rect"||it.t==="ellipse"){s.background=it.nofill?"transparent":it.fill;s.border=`${it.sw}px solid ${it.stroke}`;s.borderRadius=it.t==="ellipse"?"50%":(it.r||0)+"px"}
  else if(it.t==="poly"){const f=el("div");f.style.cssText="width:100%;height:100%";f.style.background=it.fill;f.style.clipPath=`polygon(${SHAPES[it.shape]})`;d.append(f)}
  else if(it.t==="line"||it.t==="arrow"){const a=it.t==="arrow";
    const ns="http://www.w3.org/2000/svg",make=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const [key,value] of Object.entries(attrs))n.setAttribute(key,String(value));return n};
    const svg=make("svg",{style:"position:absolute;left:0;top:0;overflow:visible"});if(a){const defs=make("defs",{}),marker=make("marker",{id:"m"+it.id,markerWidth:4,markerHeight:4,refX:3,refY:2,orient:"auto"});marker.append(make("path",{d:"M0,0L4,2L0,4z",fill:it.stroke}));defs.append(marker);svg.append(defs)}
    const line=make("line",{stroke:it.stroke,"stroke-width":it.sw,"stroke-linecap":"round"});if(a)line.setAttribute("marker-end","url(#m"+it.id+")");svg.append(line,make("line",{stroke:"transparent","stroke-width":Math.max(16,it.sw)}));d.append(svg)}

  else if(it.t==="image"){const i=el("img",{src:it.src,draggable:false});i.style.cssText="width:100%;height:100%;display:block;pointer-events:none";d.append(i)}
  else{const b=el("div",{className:"cvb"}),c=el("canvas");b.append(c);const h=el("div",{className:"cvt",textContent:it.spec.title||autoName(it.spec)});Object.assign(h.style,{fontFamily:cvFont(it.ff),fontSize:(it.tfs||14)+"px",color:it.tc||""});d.style.fontFamily=cvFont(it.ff);d.append(h);if(it.spec.src){const badge=el("div",{className:"cv-source-badge",textContent:sourceName(it.spec),title:sourceName(it.spec)});d.append(badge)}if(!P&&it.spec.type!=="rawtable"){const ctx=sourceContext(it.spec);if(ctx||!it.spec.src){const warn=el("div",{className:"visual-soft-warning cv-chart-warning",role:"status"});renderSoftWarning(warn,it.spec,visualWarnings(it.spec,data(it.spec,ctx),ctx).join(" · "),save);d.append(warn)}}d.append(b);
    d._go=["rawtable","card","table"].includes(it.spec.type)?async()=>{try{d._ch=await cvDraw(it,b,sourceContext(it.spec))}catch(e){b.textContent="วาดกราฟไม่ได้: "+e.message}}:()=>{d._ch=mkChart(c,it.spec,b)}}
  geo(d,it);if(it.hide)s.display="none";if(M.has(it.id)&&!P)d.classList.add("msel");d.onpointerdown=e=>{if(collab&&window.collabLocked?.(it.id))return;down(e,it,d)};d.ondblclick=()=>{if(P||collab&&window.collabLocked?.(it.id))return;if(it.t==="text")edit(d,it);else if(it.t==="chart")openChartPreview(it.spec,it)};
  d.oncontextmenu=e=>{if(P||collab&&window.collabLocked?.(it.id)||d.querySelector("[contenteditable=true]"))return;e.preventDefault();e.stopPropagation();if(!M.has(it.id))pick(it.id);else{S=it.id;mark()}menu(e.clientX,e.clientY,true)};
  if(it.id===S&&!P){d.classList.add("sel");if(!it.lock&&M.size<=1)handles(d,it)}
  return d}
function upd(it){const o=stage().querySelector(`[data-id="${it.id}"]`);if(!o)return;o._ch?.destroy();const n=mk(it);o.replaceWith(n);n._go?.();if(it.t==="chart")for(const k of pg().filter(i=>i.t==="kpi"&&i.source?.kind==="canvas"&&i.source.id===it.id)){const d=findNode(k.id);if(d)d.replaceWith(mk(k))}refreshConnectors();syncPages();window.collabPaintPresence?.()}
function pick(id){const t=pg().find(i=>i.id===id);setCanvasSelection(t?selectionMembers(pg(),[id]):[],id)}
// View-only zoom never changes slide coordinates or saved chart data.
function canvasZoomScale(W,H,aw,ah,presenting,factor){return presenting?Math.min(aw/W,ah/H):Math.min(1,aw/W)*factor}
function fit(){const [W,H]=cv.size,wrap=$("cvwrap"),compact=matchMedia("(max-width: 1000px)").matches,aw=P?Math.max(1,wrap.clientWidth):Math.max(1,wrap.clientWidth-(compact?12:26));K=canvasZoomScale(W,H,aw,P?Math.max(1,wrap.clientHeight):innerHeight,P,compact?zoomFactor:1);
  const z=$("cvsizer");z.style.width=W*K+"px";z.style.height=H*K+"px";stage().style.cssText=`width:${W}px;height:${H}px;transform:scale(${K});background:${cv.bg}`;const label=$("cv-zoom-value");if(label)label.textContent=Math.round(K*100)+"%";
}
function changeCanvasZoom(factor){const wrap=$("cvwrap");zoomFactor=Math.max(1,Math.min(6,factor));const x=(wrap.scrollLeft+wrap.clientWidth/2)/K,y=(wrap.scrollTop+wrap.clientHeight/2)/K;fit();wrap.scrollLeft=Math.max(0,x*K-wrap.clientWidth/2);wrap.scrollTop=Math.max(0,y*K-wrap.clientHeight/2)}
function render(){const st=stage();st.querySelectorAll(".chart").forEach(c=>c._ch?.destroy());st.replaceChildren(...pg().map(i=>{try{return mk(i)}catch(e){console.warn("Canvas item",i.id,e);const fallback=el("div",{className:"cvi cv-broken-item",textContent:"แสดงวัตถุไม่ได้: "+e.message});fallback.dataset.id=i.id;Object.assign(fallback.style,{left:(i.x||0)+"px",top:(i.y||0)+"px",width:(i.w||200)+"px",height:(i.h||100)+"px"});fallback.onpointerdown=()=>{S=i.id};return fallback}}));if(typeof BICanvasTools!=="undefined")for(const it of BICanvasTools.masterItems(cv.master,cv.size).reverse()){const d=mk(it);d.classList.add("cv-master-object");d.removeAttribute("data-id");d.onpointerdown=d.oncontextmenu=d.ondblclick=null;st.prepend(d)}
  st.querySelectorAll(".chart").forEach(c=>c._go?.());fit();refreshConnectors();sync();window.collabPaintPresence?.();if(P)canvasInk?.mount()}
const go=i=>{cv.cur=i;S=null;M.clear();save();render();$("cvpages")?.querySelector("[aria-pressed=true]")?.scrollIntoView({block:"nearest",inline:"nearest"})};
const add=it=>{if(it.t==="chart"&&it.spec){const used=new Set(cv.pages.flatMap(p=>p.items.filter(i=>i.t==="chart").map(i=>i.spec?.chartId)));if(!it.spec.chartId||used.has(it.spec.chartId))it.spec.chartId=newChartId()}M.clear();const n=pg().length%8*30;Object.assign(it,{id:uid(),x:60+n,y:60+n});pg().push(it);M.add(it.id);S=it.id;save();render()};
const orderItem=front=>{const items=pg(),it=cur();if(!it)return;const ids=new Set(M.size?[...M]:[it.id]),selected=items.filter(i=>ids.has(i.id)),rest=items.filter(i=>!ids.has(i.id));cv.pages[cv.cur].items=front?[...rest,...selected]:[...selected,...rest];save();render()};
const del=()=>{const it=cur(),ids=M.size?M:new Set(it?[it.id]:[]);if(pg().some(i=>ids.has(i.id)&&i.lock))return;const keep=pg().filter(i=>!ids.has(i.id));if(keep.length===pg().length)return;detachLinks(pg(),new Set(pg().filter(i=>!keep.includes(i)).map(i=>i.id)),liveBounds);cv.pages[cv.cur].items=keep;M.clear();S=null;save();render()};
const mates=t=>selectionMembers(pg(),[t.id]);
function mark(){setCanvasSelection([...M],S)}
function toggle(it){const ids=mates(it),on=M.has(it.id),next=new Set(M);ids.forEach(i=>on?next.delete(i):next.add(i));setCanvasSelection([...next],on?null:it.id)}
function grp(on){const ids=new Set(selectionMembers(pg(),M.size?[...M]:[S])),sel=pg().filter(i=>ids.has(i.id));if(!sel.length||on&&(sel.length<2||sel.some(i=>i.lock))||!on&&!sel.some(i=>i.g))return;const g=uid();
  if(on){const at=pg().indexOf(sel[sel.length-1])-sel.length+1,rest=pg().filter(i=>!ids.has(i.id));sel.forEach(i=>i.g=g);rest.splice(at,0,...sel);cv.pages[cv.cur].items=rest}else sel.forEach(i=>delete i.g);
  M.clear();sel.forEach(i=>M.add(i.id));save();render()}
function shift(dir){const a=pg(),sel=a.filter(i=>M.has(i.id));if(!sel.length)return;const rest=a.filter(i=>!M.has(i.id));let at=a.indexOf(sel[0])+dir;at=Math.max(0,Math.min(rest.length,at));
  const n=rest[dir>0?at-1:at];if(n?.g){const m=rest.filter(i=>i.g===n.g);at=dir>0?rest.indexOf(m[m.length-1])+1:rest.indexOf(m[0])}
  rest.splice(at,0,...sel);cv.pages[cv.cur].items=rest;save();render()}
const label=i=>i.name||(i.t==="text"?"ข้อความ: "+(i.text||"").slice(0,24):i.t==="chart"?"กราฟ: "+(i.spec?.title||(i.spec?autoName(i.spec):"ไม่พบการตั้งค่า")):i.t==="kpi"?"KPI: "+(i.title||KPI_TYPES.find(x=>x[0]===i.metric)?.[1]||"ค่า"):i.t==="slicer"?"Slicer: "+(i.slicer?.column||""):i.t==="connector"?"เส้นเชื่อม":i.t==="image"?"รูปภาพ":i.t==="line"?"เส้น":i.t==="arrow"?"ลูกศร":"รูปร่าง");
function layers(){const p=$("cvlayers");if(!p)return;p.hidden=!LY||P;if(p.hidden)return;
  const b=(text,title,fn)=>el("button",{textContent:text,title,onclick:fn});
  const layerIcon=(key,title,fn)=>{const n=ribbonButton(key,"",fn);n.title=title;n.setAttribute("aria-label",title);return n};
  const head=el("div",{className:"lyhead"});head.append(el("strong",{textContent:"เลเยอร์ (หน้าปัจจุบัน)"}),b("✕","ปิด",()=>{LY=false;layers()}));
  const tools=el("div",{className:"lytools"});tools.append(b("รวมกลุ่ม","เลือกตั้งแต่ 2 ชิ้น",()=>grp(true)),b("แยกกลุ่ม","แยกกลุ่มที่เลือก",()=>grp(false)),b("↑","เลื่อนขึ้น",()=>shift(1)),b("↓","เลื่อนลง",()=>shift(-1)));
  const rows=[];let last,n=0;const nums={};pg().forEach(i=>{if(i.g&&!nums[i.g])nums[i.g]=++n});
  [...pg()].reverse().forEach(i=>{
    if(i.g&&i.g!==last)rows.push(b("▾ กลุ่ม "+nums[i.g],"เลือกทั้งกลุ่ม",()=>{pick(i.id);render()}));last=i.g;
    const r=el("div",{className:"lyrow"+(M.has(i.id)?" on":"")+(i.g?" child":"")}),c=el("input",{type:"checkbox",checked:M.has(i.id),ariaLabel:"เลือก "+label(i)});
    c.onchange=()=>toggle(i);
    const t=el("span",{textContent:label(i),title:"ดับเบิลคลิกเพื่อเปลี่ยนชื่อ",onclick:()=>{if(S!==i.id){pick(i.id);render()}},ondblclick:()=>{const q=el("input",{value:label(i)});q.onkeydown=e=>{e.stopPropagation();if(e.key==="Enter")q.blur()};q.onblur=()=>{i.name=q.value.trim();save();layers()};t.replaceWith(q);q.focus()}});
    r.append(c,t,layerIcon(i.hide?"eyeOff":"eye",i.hide?"แสดง":"ซ่อน",()=>{i.hide=!i.hide;save();render()}),layerIcon(i.lock?"lock":"unlock",i.lock?"ปลดล็อก":"ล็อก",()=>{i.lock=!i.lock;save();render()}));rows.push(r)});
  p.replaceChildren(head,tools,...rows)}

function pagePreview(page){
  const [w,h]=cv.size,v=svgNode("svg",{viewBox:`0 0 ${w} ${h}`,class:"cv-page-preview","aria-hidden":"true"});
  v.append(svgNode("rect",{width:w,height:h,fill:cv.bg||"#fff"}));
  for(const i of page.items.filter(x=>!x.hide)){
    if(i.t==="connector"){v.append(svgNode("path",{d:connectorGeometry(i,page.items).d,fill:"none",stroke:i.stroke||"#118dff","stroke-width":Math.max(5,i.sw||2)}));continue}
    const x=i.x||0,y=i.y||0,iw=i.w||0,ih=i.h||0;
    if(i.t==="line"||i.t==="arrow"){v.append(svgNode("line",{x1:x,y1:y+(i.flip?ih:0),x2:x+iw,y2:y+(i.flip?0:ih),stroke:i.stroke||"#333","stroke-width":Math.max(4,i.sw||1)}));continue}
    if(i.t==="text"){const t=svgNode("text",{x,y:y+Math.min(ih||24,i.fs||18),fill:i.color||"#333","font-size":Math.max(16,i.fs||18)});t.textContent=(i.text||"").slice(0,32);v.append(t);continue}
    if(i.t==="ellipse"){v.append(svgNode("ellipse",{cx:x+iw/2,cy:y+ih/2,rx:iw/2,ry:ih/2,fill:i.nofill?"none":i.fill||"#118dff",stroke:i.stroke||"#777"}));continue}
    v.append(svgNode("rect",{x,y,width:iw,height:ih,rx:Math.min(10,ih/4),fill:i.t==="kpi"?i.back||"#fff":i.t==="chart"?"#fff":i.fill||"#e2e8f0",stroke:i.stroke||"#c5c9d2","stroke-width":3,opacity:i.op??1}));
    if(i.t==="chart"){for(let j=0;j<4;j++)v.append(svgNode("rect",{x:x+iw*(.12+j*.2),y:y+ih*(.8-(j%3+1)*.17),width:iw*.12,height:ih*(j%3+1)*.17,fill:"#84b4db"}))}
    if(i.t==="slicer"){for(let j=0;j<3;j++)v.append(svgNode("rect",{x:x+iw*.12,y:y+ih*(.2+j*.23),width:iw*.65,height:ih*.1,fill:"#84b4db"}))}
    if(i.t==="kpi"){v.append(svgNode("rect",{x,y,width:Math.min(10,iw),height:ih,fill:i.accent||sourceAccent(i.source)}));const t=svgNode("text",{x:x+iw*.12,y:y+ih*.58,"font-size":Math.max(14,ih*.27),fill:i.accent||"#2563eb"});t.textContent="KPI";v.append(t)}
  }return v;
}
function syncPages(){
  const q=$("cvpages");if(!q)return;
  const top=q.scrollTop,left=q.scrollLeft,head=el("div",{className:"cv-page-head"}),plus=btn("+",()=>{cv.pages.push({items:[]});go(cv.pages.length-1)});plus.title="เพิ่มหน้า";plus.setAttribute("aria-label","เพิ่มหน้ากระดาษ");
  head.append(el("strong",{textContent:"หน้ากระดาษ"}),plus);
  q.replaceChildren(head,...cv.pages.map((page,i)=>{
    const b=el("button",{className:"cv-page",onclick:()=>go(i),title:"หน้า "+(i+1)+" · ลากวัตถุมาวางเพื่อย้ายหน้า",type:"button"});b.dataset.pageIndex=String(i);b.setAttribute("aria-pressed",i===cv.cur);b.setAttribute("aria-label","หน้า "+(i+1));
    b.append(el("span",{className:"cv-page-number",textContent:String(i+1)}),pagePreview(page));return b;
  }));q.scrollTop=top;q.scrollLeft=left;
}
function updatePageDeleteButton(){
  if(!deletePageButton)return;
  const label="ลบหน้า "+(cv.cur+1);if(deletePageButton.textContent!==label)deletePageButton.replaceChildren(ribbonIcon("trash"),document.createTextNode(label));
  deletePageButton.title=label;deletePageButton.setAttribute("aria-label",label);deletePageButton.disabled=cv.pages.length<=1;
}
async function deleteCanvasPage(){
  if(cv.pages.length<=1)return;
  const doc=cv,index=cv.cur,page=cv.pages[index],seq=boardSeq,label="ลบหน้า "+(index+1);
  if(!await BIDialog.confirm("ต้องการลบหน้า "+(index+1)+" และวัตถุทั้งหมดในหน้านี้หรือไม่?",{title:label,confirmLabel:label,danger:true}))return;
  if(cv!==doc||boardSeq!==seq||cv.cur!==index||cv.pages[index]!==page||cv.pages.length<=1){await BIDialog.alert("หน้ากระดาษเปลี่ยนแล้ว กรุณาเลือกหน้าที่ต้องการลบอีกครั้ง");return}
  cv.pages.splice(index,1);go(Math.min(index,cv.pages.length-1));
}
function sync(){
  if(collab){window.collabSelection?.([...M]);if(!V().hidden)window.collabPresenceLocation?.("canvas",cv.cur)}
  layers();updateArrangeButtons();updatePageDeleteButton();
  if(!selTable)return;
  const previousTable=selTable.value,choices=tableChoices();selTable.replaceChildren(...choices.map(([value,textContent])=>el("option",{value,textContent})));selTable.value=choices.some(x=>x[0]===previousTable)?previousTable:choices.some(x=>x[0]===tableKey(current,""))?tableKey(current,""):(choices[0]?.[0]||"");selBoard.value=boardMode;selTable.title=selTable.selectedOptions[0]?.textContent||"";
  $("cvsize").value=SZ.findIndex(z=>z[0]===cv.size[0]&&z[1]===cv.size[1]);$("cvbg").value=cv.bg;$("cvclr").hidden=!pg().some(i=>i.t==="chart"&&i.spec&&chartPointFilter(i.spec,sourceContext(i.spec)));
  const target=selectedCanvasKpiSource(pg(),S),ref=kpiSource(target,pg(),chartConfigs);
  if(kpiTargetStatus){kpiTargetStatus.textContent=ref?ref.title+" · "+sourceName(ref.spec):"เลือกกราฟเมื่อเพิ่ม KPI";kpiTargetStatus.title=kpiTargetStatus.textContent}
  syncPages();
  const p=$("cvprops"),it=cur();p.replaceChildren();
  if(!it){p.textContent="ลากพื้นที่ว่างเพื่อเลือกหลายวัตถุ · คลิกขวาเพื่อจัดกลุ่ม · ลากวัตถุไปยังหน้ากระดาษด้านข้าง";return}
  if(M.size>1){const selected=pg().filter(i=>M.has(i.id)),locked=selected.some(i=>i.lock),g=ribbonButton("group","รวมกลุ่ม",()=>grp(true)),u=ribbonButton("ungroup","แยกกลุ่ม",()=>grp(false)),m=ribbonButton("movePage","ย้ายไปหน้า",openMovePage);g.disabled=locked;u.disabled=!selected.some(i=>i.g);m.disabled=locked||cv.pages.length<2;p.append(el("strong",{textContent:"เลือก "+M.size+" วัตถุ"}),g,u,m);return}
  const L=(t,n)=>{const l=el("label",{textContent:t+" "});l.append(n);p.append(l)},set=(k,v)=>{it[k]=v;upd(it);save()},
    inp=(k,type,ex={})=>{const i=el("input",{type,...ex,value:it[k]??""});i.oninput=()=>set(k,["number","range"].includes(type)?+i.value:i.value);return i};
  const choose=(list,val,fn)=>{const q=el("select");for(const [v,t] of list)q.append(el("option",{value:v,textContent:t}));q.value=val;q.onchange=()=>fn(q.value);return q},
    toggle=(text,on,fn,css,title)=>{const b=btn(text,()=>{fn();sync()});b.style.cssText=css;b.title=title;b.setAttribute("aria-label",title);b.setAttribute("aria-pressed",!!on);return b},
    font=()=>L("ฟอนต์",choose([["","ค่าเริ่มต้น"],...CV_FONTS.map(f=>[f,f])],it.ff||"",v=>set("ff",v)));
  if(it.t==="text"){font();L("ขนาด",inp("fs","number",{min:8,max:300}));L("สี",inp("color","color"));
    p.append(toggle("B",it.bold,()=>set("bold",!it.bold),"font-weight:700","ตัวหนา"),toggle("I",it.italic,()=>set("italic",!it.italic),"font-style:italic","ตัวเอียง"),
      toggle("U",it.under,()=>set("under",!it.under),"text-decoration:underline","ขีดเส้นใต้"),toggle("S",it.strike,()=>set("strike",!it.strike),"text-decoration:line-through","ขีดฆ่า"));
    for(const [v,t,n] of [["left","⇤","ชิดซ้าย"],["center","↔","กึ่งกลาง"],["right","⇥","ชิดขวา"],["justify","☰","ชิดซ้ายขวา"]])p.append(toggle(t,it.align===v,()=>set("align",v),"",n));
    L("ระยะบรรทัด",choose([1,1.15,1.3,1.5,2].map(v=>[v,v]),it.lh||1.3,v=>set("lh",+v)));L("ระยะอักษร",inp("ls","number",{min:-5,max:30,step:.5}));
    const bk=el("input",{type:"color",value:it.back||"#ffffff"});bk.oninput=()=>set("back",bk.value);L("พื้นข้อความ",bk);p.append(btn("ไม่มีพื้น",()=>set("back","")))}
  if(it.t==="slicer"){p.append(ribbonButton("slicer","ตั้งค่า Slicer",()=>addCanvasSlicer(it)),ribbonButton("clearSlicer","ล้างตัวกรอง",()=>{it.slicer=BISlicer.reset(it.slicer);save();render()}))}
  if(it.t==="chart"&&!it.spec){p.textContent="ไม่พบการตั้งค่าของกราฟเดิม";return}
  if(it.t==="chart"){const s=it.spec,re=(k,v)=>{s[k]=v;upd(it);save();sync()};
    p.append(btn("ตั้งค่ากราฟ / Filters",()=>openChartPreview(s,it)));
    const t=el("input",{type:"text",value:s.title||"",placeholder:autoName(s)});t.onchange=()=>re("title",t.value);L("ชื่อกราฟ",t);font();
    L("ขนาดชื่อ",inp("tfs","number",{min:8,max:80}));L("สีชื่อ",inp("tc","color"));
    if(s.type!=="rawtable"){
      const col=el("input",{type:"color",value:s.hex||{green:"#01b8aa",blue:"#118dff",orange:"#e66c37",purple:"#744ec2"}[s.color||"green"]||"#118dff"});
      const recolor=()=>{if(s.hex===col.value)return;s.hex=col.value;upd(it);save()};
      col.oninput=recolor;col.onchange=recolor;L("สีกราฟ",col);
    }
    if(s.type==="rawtable"){L("แถวต่อหน้า",choose([5,10,15,25,50,75,100].map(n=>[n,n]),s.rows,v=>{s.page=0;re("rows",+v)}));
      const pn=el("input",{type:"number",min:1,value:(s.page||0)+1});pn.onchange=()=>re("page",Math.max(0,(+pn.value||1)-1));L("หน้าข้อมูล",pn);
      L("ขนาดอักษร",choose([9,11,13,15,18,22].map(n=>[n,n]),s.fs||13,v=>re("fs",+v)))}
    else if(s.src){
      const ctx=sourceContext(s),types=[...TYPES,...CV_TYPES.filter(([k])=>!TYPES.some(([v])=>v===k))];
      L("ชนิด",choose(types,s.type,v=>re("type",v)));
      L("ตาราง",choose(tableChoices(),tableKey(s.src.file,s.src.table),v=>{const [file,table]=JSON.parse(v),src={file,table},c=cvSourceContext(src,sourceFiles());if(!c)return;it.spec={...s,...cvDefaults(c.rows,c.model,s.type),title:s.title,src,series:"",semanticColumns:[],ratioMeasure:null,dismissedWarning:null,pointFilter:null,canvasFilters:{search:"",fields:[]}};upd(it);save();sync()}));
      if(ctx){const names=ctx.cols.map(c=>columnOption(c,ctx.rows,ctx.model)),metrics=[...names,...Object.keys(ctx.model.m||{}).map(c=>[c,c+" (Measure)"])];
        L("แกน X",choose(names,s.x,v=>{s.pointFilter=null;s.axisManual=true;re("x",v)}));L("ค่า",choose(metrics,s.y,v=>{changeVisualMetric(s,v,ctx.rows,ctx.model);upd(it);save();sync()}));L("คำนวณ",choose(CV_AGG,s.agg,v=>{setAggregation(s,v,ctx.rows,ctx.model);upd(it);save();sync()}));
        L("แยกตาม",choose([["","ไม่แยก"],...names],s.series||"",v=>re("series",v)));
        if(typeof BIAdvanced!=="undefined"&&BIAdvanced.has(s.type))p.append(advancedVisualControls(s,ctx.rows,ctx.model,(key,value)=>{if(key==="comboField")s.comboAgg=recommendedAgg(value,ctx.rows,ctx.model,s);re(key,value)}));
        if(!isStack100(s))L("แสดงค่าเป็น",choose(displayModes,displayMode(s),v=>re("displayMode",v)));
      }else p.append(el("span",{textContent:"ไม่พบไฟล์ต้นทาง เลือกตารางใหม่ได้",role:"status"}));
    }
    else{
      L("ชนิด",choose(TYPES.map(([v,n])=>[v,n]),s.type,v=>re("type",v)));
      L("แยกตาม",choose([["","ไม่แยก"],...cols.filter(c=>vis(c)||c===s.series).map(c=>[c,c])],s.series||"",v=>re("series",v)));
      const msg=seriesWarning(s,data(s));if(msg)p.append(el("span",{textContent:msg,role:"status"}));
      if(!isStack100(s))L("แสดงค่าเป็น",choose(displayModes,displayMode(s),v=>re("displayMode",v)));
    }}
  if(it.t==="kpi"){
    const source=sourceChoice(it.source),options=linkSourceChoices(),all=cv.pages.flatMap(page=>page.items);
    if(!options.some(x=>x[0]===source)){const found=kpiSource(it.source,all,chartConfigs);options.push([source,found?"Canvas · "+found.title+" (หน้าอื่น)":"ไม่พบกราฟต้นทาง"])}
    L("กราฟต้นทาง",choose(options,source,v=>{const choice=parseSource(v);it.source=choice?.kind==="canvas"?selectedCanvasKpiSource(all,choice.id)||choice:choice;it.accent=sourceAccent(it.source);upd(it);save();sync()}));
    L("ตัวชี้วัด",choose(KPI_TYPES,it.metric,v=>{set("metric",v);sync()}));
    const title=el("input",{type:"text",value:it.title||"",placeholder:"ชื่ออัตโนมัติ"});title.onchange=()=>set("title",title.value);L("ชื่อ KPI",title);
    p.append(ribbonButton("condition","สีตามเงื่อนไข",()=>customCanvasDialog("สี KPI ตามเงื่อนไข",(body,label)=>{
      const old=it.colorRule||{},enabled=label("เปิดใช้",el("input",{type:"checkbox",checked:!!old.enabled})),threshold=label("เกณฑ์ (ค่าจริง; 0.15 = 15% สำหรับอัตราส่วน)",el("input",{type:"number",step:"any",value:old.threshold??0})),high=label("สีเมื่อถึงเกณฑ์",el("input",{type:"color",value:old.high||"#07883d"})),low=label("สีเมื่อไม่ถึงเกณฑ์",el("input",{type:"color",value:old.low||"#d64550"}));
      return ()=>{if(threshold.value===""||!Number.isFinite(Number(threshold.value)))return false;it.colorRule={enabled:enabled.checked,threshold:Number(threshold.value),high:high.value,low:low.value};save();upd(it)}
    })));
    font();L("สีประจำกล่อง",inp("accent","color"));L("พื้น",inp("back","color"));L("สีข้อความ",inp("color","color"));L("ขนาดตัวเลข",inp("fs","number",{min:12,max:100}));
    const detail=el("input",{type:"checkbox",checked:it.detail!==false});detail.onchange=()=>set("detail",detail.checked);L("รายละเอียด",detail);
  }
  if(it.t==="connector"){
    L("รูปเส้น",choose(LINK_TYPES,it.route,v=>{set("route",v);sync()}));L("สี",inp("stroke","color"));L("ความหนา",inp("sw","number",{min:1,max:20,step:.5}));
    L("ลายเส้น",choose([["solid","ทึบ"],["dash","ประ"],["dot","จุด"]],it.dash||"solid",v=>set("dash",v)));
    L("หัวลูกศร",choose([["none","ไม่มี"],["start","ต้น"],["end","ปลาย"],["both","ทั้งสอง"]],it.arrow||"none",v=>set("arrow",v)));
    p.append(btn("ปลดจุดเชื่อม",()=>{for(const k of ["start","end"])it[k]=endPoint(it[k],pg(),liveBounds);upd(it);save()}));
    if(it.route==="polyline"){
      const via=()=>connectorGeometry(it,pg(),liveBounds).points.slice(1,-1).map(copyPoint);
      p.append(btn("+ จุดหักมุม",()=>{const g=connectorGeometry(it,pg(),liveBounds),a=via();a.push(midpoint(a.at(-1)||g.a,g.b));set("via",a);sync()}),btn("− จุดหักมุม",()=>{const a=via();a.pop();set("via",a);sync()}));
    }
    p.append(btn("รีเซ็ตรูปเส้น",()=>{for(const k of ["bend","via","c1","c2"])delete it[k];upd(it);save();sync()}));
  }
  if(["rect","ellipse","line","arrow"].includes(it.t)){
    if(it.t==="rect"||it.t==="ellipse"){L("พื้น",inp("fill","color"));const nf=el("input",{type:"checkbox",checked:!!it.nofill});nf.onchange=()=>set("nofill",nf.checked);L("ไม่เติมสี",nf)}
    L("ขอบ",inp("stroke","color"));L("หนา",inp("sw","number",{min:0,max:40}));
    if(it.t==="line"||it.t==="arrow")p.append(btn("พลิกเส้น",()=>set("flip",!it.flip)))}
  if(it.t==="poly")L("สีพื้น",inp("fill","color"));
  L("โปร่งใส",inp("op","range",{min:.05,max:1,step:.05}));}
let clip=null,tab="แทรก";
const SHAPES={triangle:"50% 0,100% 100%,0 100%",diamond:"50% 0,100% 50%,50% 100%,0 50%",pentagon:"50% 0,100% 38%,82% 100%,18% 100%,0 38%",hexagon:"25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%",
  star:"50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%",block:"0 25%,60% 25%,60% 0,100% 50%,60% 100%,60% 75%,0 75%"};
const copy=()=>{const ids=new Set(M.size?[...M]:[S]),items=pg().filter(i=>ids.has(i.id));if(!items.length)return;
  const out=JSON.parse(JSON.stringify(items));for(const i of out)if(i.t==="connector")for(const k of ["start","end"])if(i[k]?.anchor&&!ids.has(i[k].anchor.id))i[k]=endPoint(i[k],pg(),liveBounds);clip=JSON.stringify(out)};
const paste=()=>{if(!clip)return;const items=clonePageItems(JSON.parse(clip));for(const i of items){if(i.spec)delete i.spec.pointFilter;if(i.t==="connector")moveConnector(i,JSON.parse(JSON.stringify(i)),20,20);else{i.x+=20;i.y+=20}}pg().push(...items);M.clear();items.forEach(i=>M.add(i.id));S=items.at(-1)?.id||null;save();render()};
const dup=()=>{if(!S)return;copy();paste()};
const step=n=>shift(n);
let groupButton,ungroupButton,movePageButton;
function updateArrangeButtons(){const selected=pg().filter(i=>M.has(i.id)||i.id===S),locked=selected.some(i=>i.lock);if(groupButton)groupButton.disabled=selected.length<2||locked;if(ungroupButton)ungroupButton.disabled=!selected.some(i=>i.g);if(movePageButton)movePageButton.disabled=!selected.length||locked||cv.pages.length<2}
function openMovePage(){
  if(!S||cv.pages.length<2||$("cv-move-page")?.open)return;const dlg=el("dialog",{className:"cv-kpi-picker",id:"cv-move-page"}),target=el("select",{ariaLabel:"หน้าปลายทาง"}),actions=el("div",{className:"cv-kpi-picker-actions"});
  target.append(...cv.pages.map((_,i)=>i===cv.cur?null:el("option",{value:i,textContent:"หน้า "+(i+1)})).filter(Boolean));const board=cv,from=cv.cur,ids=M.size?[...M]:[S];
  actions.append(btn("ยกเลิก",()=>dlg.close()),btn("ย้ายวัตถุ",()=>{if(cv===board&&cv.cur===from&&ids.every(id=>M.has(id)||id===S))moveSelectionToPage(Number(target.value));dlg.close()}));
  dlg.append(el("h3",{textContent:"ย้ายวัตถุไปอีกหน้า"}),target,actions);document.body.append(dlg);dlg.addEventListener("close",()=>dlg.remove(),{once:true});dlg.addEventListener("keydown",e=>e.stopPropagation());dlg.showModal();
}
const closeMenu=()=>$("cvmenu")?.remove();
function menu(x,y,onItem){
  closeMenu();const m=el("div",{id:"cvmenu"});m.setAttribute("role","menu");
  const add=(text,fn,off,icon)=>{const b=ribbonButton(icon,text,()=>{closeMenu();fn()},icon==="trash"?"dng":"");b.setAttribute("role","menuitem");b.disabled=!!off;m.append(b)},line=()=>m.append(el("hr"));
  if(onItem){const items=pg(),selected=items.filter(i=>M.has(i.id)||i.id===S),locked=selected.some(i=>i.lock),atFront=items.slice(-selected.length).every(i=>selected.includes(i)),atBack=items.slice(0,selected.length).every(i=>selected.includes(i));
    add("นำมาไว้หน้าสุด",()=>orderItem(true),atFront,"front");add("เลื่อนขึ้น 1 ชั้น",()=>step(1),atFront,"up");add("เลื่อนลง 1 ชั้น",()=>step(-1),atBack,"down");add("ส่งไปไว้หลังสุด",()=>orderItem(false),atBack,"back");line();
    add("รวมกลุ่ม",()=>grp(true),selected.length<2||locked,"group");add("แยกกลุ่ม",()=>grp(false),!selected.some(i=>i.g),"ungroup");add("ย้ายไปหน้าอื่น",openMovePage,locked||cv.pages.length<2,"movePage");line();add("คัดลอก",copy,false,"copy");add("ทำสำเนาวัตถุ",dup,false,"duplicate");add("วาง",paste,!clip,"paste");line();add("ลบ",del,false,"trash")}
  else add("วาง",paste,!clip,"paste");
  V().append(m);m.style.left=Math.max(8,Math.min(x,innerWidth-m.offsetWidth-8))+"px";m.style.top=Math.max(8,Math.min(y,innerHeight-m.offsetHeight-8))+"px";
}
addEventListener("pointerdown",e=>{if(!e.target.closest("#cvmenu"))closeMenu();document.querySelectorAll(".cvdd[open]").forEach(d=>{if(!d.contains(e.target))d.open=false})},true);
addEventListener("scroll",e=>{closeMenu();if(!e.target.closest?.(".cvlist"))document.querySelectorAll("#cvribbon .cvdd[open]").forEach(d=>{d.open=false;d.querySelector(".cvlist")?.hidePopover?.()})},true);
// Original compact SVG ribbon icons; static markup only, never data-derived.
function syncReportCharts(){const prior=selChart.value,available=fileCharts(selFile.value);selChart.replaceChildren(...available.map(s=>el("option",{value:s.chartId,textContent:s.title||autoName(s)})));if(available.some(s=>s.chartId===prior))selChart.value=prior;else if(selFile.value===current&&available.some(s=>s.chartId===selectedChartId))selChart.value=selectedChartId;selChart.disabled=!available.length;}
function reportCanvasSpec(s,file,type=""){const spec=cloneChartConfig(s);spec.chartId=newChartId();delete spec.suggestionKey;delete spec.pos;delete spec.z;delete spec.pointFilter;spec.src={file,table:"",report:true};if(type)spec.type=type;return spec;}
function previewNewChart(type="bar"){const src=selectedTable(),ctx=cvSourceContext(src,sourceFiles());if(!ctx?.cols.length)return BIDialog.alert("เลือกไฟล์หรือตารางที่มีข้อมูลก่อน");openChartPreview({...cvDefaults(ctx.rows,ctx.model,type),chartId:newChartId(),type,src},null,{allowTemplates:true})}
function previewReportChart(type){const file=selFile.value,s=fileCharts(file).find(x=>x.chartId===selChart.value);if(!s)return BIDialog.alert("กรุณาเลือกไฟล์และกราฟจาก Report ก่อน");const draft=reportCanvasSpec(s,file,type),ctx=sourceContext(draft);if(ctx&&!draft.axisManual){const m=columnMetadata(draft.x,ctx.rows,ctx.model,draft);if(m.dataType==="numeric"||m.kind==="identifier"){const preset=recommendedVisualPreset(ctx.rows,ctx.model,draft.type);draft.x=preset.x;draft.bucket=preset.bucket;delete draft.pointFilter}}openChartPreview(draft);}
const CV_RIBBON_ICONS={
  save:'<path d="M4 3h13l3 3v15H4zM7 3v7h10V3M8 21v-7h8v7"/>',
  chevronDown:'<path d="m6 9 6 6 6-6"/>',
  chevronUp:'<path d="m6 15 6-6 6 6"/>',
  shapeRect:'<rect x="4" y="5" width="16" height="14"/>',
  shapeRound:'<rect x="4" y="5" width="16" height="14" rx="4"/>',
  shapeCircle:'<circle cx="12" cy="12" r="8"/>',
  shapeTriangle:'<path d="M12 4 21 20H3Z"/>',
  shapeDiamond:'<path d="m12 3 9 9-9 9-9-9Z"/>',
  shapePentagon:'<path d="m12 3 9 7-3.5 10h-11L3 10Z"/>',
  shapeHexagon:'<path d="M7 4h10l5 8-5 8H7l-5-8Z"/>',
  shapeStar:'<path d="m12 3 2.8 5.6 6.2.9-4.5 4.4 1.1 6.1-5.6-2.9-5.6 2.9 1.1-6.1L3 9.5l6.2-.9Z"/>',
  shapeBlock:'<path d="M4 8h10V4l7 8-7 8v-4H4Z"/>',
  shapeLine:'<path d="m4 19 16-14"/>',
  shapeArrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  shapeHighlight:'<rect x="3" y="8" width="18" height="8" class="ci-amber"/>',
  slicer:'<path class="ci-blue" d="M3 4h18l-7 8v6l-4 2v-8z"/><path d="M4 2h16"/>',
  clearSlicer:'<path d="M3 4h18l-7 8v6l-4 2v-8z"/><path class="ci-teal" d="m17 15 5 5m0-5-5 5"/>',
  share:'<circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path class="ci-blue" d="m8 10 8-4m-8 8 8 4"/>',
  group:'<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2"/><rect class="ci-blue" x="6" y="6" width="7" height="7" rx="1"/><rect class="ci-teal" x="11" y="11" width="7" height="7" rx="1"/>',
  ungroup:'<rect class="ci-blue" x="3" y="3" width="8" height="8" rx="1"/><rect class="ci-teal" x="13" y="13" width="8" height="8" rx="1"/><path d="m9 15-4 4m0-4v4h4m6-10 4-4m-4 0h4v4"/>',
  movePage:'<rect x="3" y="3" width="11" height="17" rx="2"/><path d="M8 12h13m-4-4 4 4-4 4"/>',
  undo:'<path d="M9 14 3 8l6-6M3 8h10a7 7 0 0 1 0 14h-3"/>',
  redo:'<path d="m15 14 6-6-6-6m6 6H11a7 7 0 0 0 0 14h3"/>',
  front:'<rect x="3" y="3" width="13" height="13" rx="1.5"/><rect class="ci-paper" x="8" y="8" width="13" height="13" rx="1.5"/><path class="ci-blue" d="M14.5 18v-7m-3 3 3-3 3 3"/>',
  up:'<path d="M4 20h16M4 4h16"/><path class="ci-blue" d="M12 17V7m-4 4 4-4 4 4"/>',
  down:'<path d="M4 20h16M4 4h16"/><path class="ci-blue" d="M12 7v10m-4-4 4 4 4-4"/>',
  back:'<rect x="8" y="8" width="13" height="13" rx="1.5"/><rect class="ci-paper" x="3" y="3" width="13" height="13" rx="1.5"/><path class="ci-blue" d="M9.5 6v7m-3-3 3 3 3-3"/>',
  paste:'<rect x="4.5" y="5" width="13" height="15" rx="2"/><path class="ci-blue" d="M8 5V3.5h6V5M8 8h6"/><rect class="ci-paper" x="13" y="12" width="7" height="9" rx="1.4"/>',
  copy:'<path d="M8 17H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8l3 3v2"/><rect x="9" y="8" width="12" height="13" rx="2" class="ci-paper"/><path class="ci-blue" d="M13 13h4m-4 4h4"/>',
  duplicate:'<rect x="3" y="3" width="14" height="13" rx="2"/><rect x="8" y="8" width="13" height="13" rx="2" class="ci-paper"/><path class="ci-teal" d="M14.5 11.5v6m-3-3h6"/>',
  trash:'<path d="M3.5 6.5h17M9 6.5V3.8h6v2.7M6 6.5l1 13h10l1-13M10 10v6m4-6v6"/>',
  page:'<path class="ci-paper" d="M5 3h9l5 5v13H5z"/><path d="M14 3v5h5"/><path class="ci-teal" d="M12 12v6m-3-3h6"/>',
  pageCopy:'<path d="M5 16H3V3h10l4 4v2"/><path class="ci-paper" d="M8 8h9l4 4v9H8z"/><path d="M17 8v4h4"/>',
  text:'<rect x="4" y="4" width="16" height="16" rx="1.5"/><path class="ci-blue" d="M8 9V7h8v2m-4-2v10m-2 0h4"/><path d="M2.7 5V2.7H5m14 0h2.3V5m0 14v2.3H19m-14 0H2.7V19"/>',
  image:'<rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="15.5" cy="9" r="1.8" class="ci-amber"/><path class="ci-blue" d="m4 17 5-5 3.5 3.5 2-2L20 18"/>',
  shapes:'<circle cx="9" cy="9" r="5.5" class="ci-blue"/><rect x="11.5" y="11.5" width="9" height="9" rx="1.5" class="ci-amber"/>',
  chart:'<path d="M3 3v18h18"/><path class="ci-blue" d="M7 17v-5h2v5z"/><path class="ci-teal" d="M12 17V8h2v9z"/><path class="ci-amber" d="M17 17V5h2v12z"/>',
  pie:'<path class="ci-blue" d="M11 3v10h10a9 9 0 1 1-10-10Z"/><path class="ci-amber" d="M14 2.5V10h7.5A8 8 0 0 0 14 2.5Z"/>',
  trend:'<path d="M3 4v17h18"/><path class="ci-blue" d="m5 15 5-5 3 3 7-8m-5 0h5v5"/>',
  chartAdd:'<path d="M3 4v17h18"/><path class="ci-blue" d="M6 18v-4m4 4v-7m4 7v-9"/><path class="ci-amber" d="m5 10 5-4 3 2 3-2"/><path class="ci-teal" d="M19 2v6m-3-3h6"/>',
  kpi:'<rect x="2.5" y="5.5" width="19" height="13" rx="2.6" class="ci-paper"/><path class="ci-blue" d="M6 10v4m4-4-2 2 2 2m3-4v4m0-4h2v2h-2m5-2v4"/>',
  kpiAdd:'<rect x="2.5" y="6.5" width="18" height="13" rx="2.2" class="ci-paper"/><path class="ci-blue" d="M6 11v4m4-4-2 2 2 2m3-4v4m0-4h2v2h-2m5-2v4"/><path class="ci-teal" d="M19 2v6m-3-3h6"/>',
  connector:'<path class="ci-blue" d="M5.5 18.5c5.5 0 2-8 7.5-8s2.4-6 5.5-6"/><circle class="ci-paper" cx="5" cy="18.5" r="2.3"/><circle class="ci-paper" cx="13.5" cy="10.5" r="2.3"/><circle class="ci-teal" cx="19" cy="4.5" r="2.3"/>',
  size:'<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path class="ci-blue" d="M9 9H6v3m9 3h3v-3M6 12l3-3m6 6 3-3"/>',
  fill:'<path d="m5 3 9 9-5 5-7-7 7-7m-4 7h10"/><path class="ci-blue" d="M17 11c0 0-3 4-3 6a3 3 0 0 0 6 0c0-2-3-6-3-6Z"/><path d="M3 21h18"/>',
  layers:'<path class="ci-blue" d="m12 3 10 5-10 5L2 8z"/><path d="m3 12 9 4.5 9-4.5m-18 4 9 4.5 9-4.5"/>',
  play:'<path d="M7 4.5v15l13-7.5Z" fill="currentColor" stroke="none"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  alignLeft:'<path d="M4 3v18M7 6h13v4H7zM7 14h8v4H7z"/>',
  alignCenter:'<path d="M12 3v18M4 6h16v4H4zM7 14h10v4H7z"/>',
  alignRight:'<path d="M20 3v18M4 6h13v4H4zM9 14h8v4H9z"/>',
  alignTop:'<path d="M3 4h18M6 7v13h4V7zM14 7v8h4V7z"/>',
  alignMiddle:'<path d="M3 12h18M6 4v16h4V4zM14 7v10h4V7z"/>',
  alignBottom:'<path d="M3 20h18M6 4v13h4V4zM14 9v8h4V9z"/>',
  distributeX:'<path d="M3 3v18M21 3v18M6 7h4v10H6zM14 7h4v10h-4z"/>',
  distributeY:'<path d="M3 3h18M3 21h18M7 6h10v4H7zM7 14h10v4H7z"/>',
  guides:'<path d="M12 2v20M2 12h20" stroke-dasharray="3 2"/><rect x="5" y="5" width="14" height="14" rx="1"/>',
  master:'<rect x="3" y="4" width="18" height="16" rx="2"/><path class="ci-blue" d="M6 7h12M6 17h12M6 10h7v4H6z"/>',
  notes:'<path d="M5 3h11l3 3v15H5zM8 9h8M8 13h8M8 17h5"/>',
  condition:'<path d="M4 4h16v16H4zM4 12h16"/><path class="ci-teal" d="m8 8 2 2 3-4"/><path class="ci-amber" d="m8 16 5 0"/>',
  eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:'<path d="m3 3 18 18M2 12s4-7 10-7 10 7 10 7a16 16 0 0 1-3 4M8 18a10 10 0 0 1-6-6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0"/>',
  folder:'<path d="M3 7V5h7l2 3h9v12H3z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
};
function ribbonIcon(key){
  const icon=svgNode("svg",{class:"cv-ribbon-icon",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",focusable:"false"});
  icon.innerHTML=CV_RIBBON_ICONS[key]||CV_RIBBON_ICONS.chart;return icon;
}
function ribbonButton(key,label,action,kind=""){
  const button=btn(label,action);button.classList.add("cv-icon-button");
  if(kind)button.classList.add(kind);
  button.prepend(ribbonIcon(key));return button;
}
function ribbonSelect(select,key){
  const wrap=el("div",{className:"cv-icon-select"});wrap.append(ribbonIcon(key),select);return wrap;
}
function chartRibbonIcon(type){
  return ["pie","doughnut","polarArea"].includes(type)?"pie":["line","area"].includes(type)?"trend":"chart";
}

// Use the data comparator from core, not the canvas layer command.
function canvasFilterValues(rows,column){return [...new Set(rows.map(r=>cellKey(r[column])))].sort(order)}
// A prior failed preview could leave a null slot in saved pages. Null has no
// object content; retain every valid object and all other document fields.
function normalizeCanvasDoc(doc,file=""){
  if(!doc||!Array.isArray(doc.pages)||!doc.pages.length)return blank();
  const pages=doc.pages.map(page=>({...page,items:Array.isArray(page?.items)?page.items.filter(i=>i!=null).map(i=>({...i})):[]})),size=Array.isArray(doc.size)&&doc.size.length===2&&doc.size.every(n=>Number.isFinite(n)&&n>0)?doc.size:[1280,720];
  const used=new Set();for(const page of pages){
    const previousIds=new Map();
    for(const item of page.items)if(item.t==="chart"&&item.spec){
      previousIds.set(item.id,item.spec.chartId);
      if(!item.spec.chartId||used.has(item.spec.chartId))item.spec={...item.spec,chartId:newChartId()};
      if(file&&!item.spec.src)item.spec={...item.spec,src:{file,table:"",report:true}};
      used.add(item.spec.chartId);
    }
    for(const item of page.items)if(item.t==="kpi"&&item.source?.kind==="canvas"){
      const target=selectedCanvasKpiSource(page.items,item.source.id);
      if(target&&(!item.source.chartId||item.source.chartId===previousIds.get(item.source.id)))item.source={...target};
    }else if(file&&item.t==="kpi"&&item.source?.kind==="report"&&!item.source.file)item.source={...item.source,file};
  }
  return {...doc,size,bg:doc.bg||"#ffffff",pages,cur:Math.max(0,Math.min(Number.isInteger(doc.cur)?doc.cur:0,pages.length-1))};
}
// Draft editor: no page or Report mutation until the user explicitly commits.
function openChartPreview(spec,existing=null,options={}){
  if(!spec)return BIDialog.alert("ไม่พบการตั้งค่าของกราฟ");
  const previous=document.getElementById("cv-chart-preview");if(previous?.open)return;previous?.remove();
  let draft=cloneChartConfig(spec),activeField="",chart=null,timer=0,disposed=false,revision=0;
  if(!draft.src)draft.src={file:current,table:"",report:true};
  if(!draft.chartId)draft.chartId=newChartId();
  draft.canvasFilters={search:"",fields:[],...(draft.canvasFilters||{})};
  if(!Array.isArray(draft.canvasFilters.fields))draft.canvasFilters.fields=[];
  const board=name,page=cv.cur,chartId=draft.chartId;let rightTab="data",advancedOpen=false,startMode=options.mode||"blank",templateId=options.templateId||"",typeChosen=!!existing;
  const dialog=el("dialog",{id:"cv-chart-preview",className:"cv-chart-preview"});
  dialog.setAttribute("aria-labelledby","cv-preview-heading");dialog.dataset.chartId=chartId;
  const head=el("header",{className:"cv-preview-head"}),heading=el("div");
  heading.append(el("h2",{id:"cv-preview-heading",textContent:existing?"แก้ไขกราฟ":"ตั้งค่ากราฟก่อนวาง"}),el("p",{className:"cv-preview-sub",textContent:"ปรับตัวกรองและ Visualizations แล้วดูตัวอย่างก่อนบันทึก"}));
  const dismiss=btn("✕",()=>dialog.close());dismiss.title="ปิด";dismiss.setAttribute("aria-label","ปิดหน้าต่างตั้งค่ากราฟ");head.append(heading,dismiss);
  const grid=el("div",{className:"cv-preview-grid"}),main=el("section",{className:"cv-preview-main"}),filtersPane=el("aside",{className:"cv-preview-pane cv-preview-filter"}),visualPane=el("aside",{className:"cv-preview-pane cv-preview-visual"});
  const graphTitle=el("h3",{className:"cv-preview-graph-title"}),sourceLabel=el("div",{className:"cv-preview-source"}),plot=el("div",{className:"cv-preview-plot"}),status=el("div",{className:"cv-preview-status",role:"status"}),softWarning=el("div",{className:"visual-soft-warning cv-preview-warning",role:"status",hidden:true});
  main.append(graphTitle,sourceLabel,softWarning,plot,status);
  const right=el("aside",{className:"cv-preview-right"}),tabs=el("div",{className:"cv-preview-tabs",role:"tablist",ariaLabel:"การตั้งค่ากราฟ"});
  visualPane.id="cv-preview-data";filtersPane.id="cv-preview-filters";visualPane.setAttribute("role","tabpanel");filtersPane.setAttribute("role","tabpanel");
  const dataTab=btn("ข้อมูล",()=>switchTab("data")),filterTab=btn("ตัวกรอง",()=>switchTab("filters"));
  for(const [button,pane] of [[dataTab,visualPane],[filterTab,filtersPane]]){button.setAttribute("role","tab");button.setAttribute("aria-controls",pane.id)}
  function switchTab(tab){rightTab=tab;visualPane.hidden=tab!=="data";filtersPane.hidden=tab!=="filters";dataTab.setAttribute("aria-selected",String(tab==="data"));filterTab.setAttribute("aria-selected",String(tab==="filters"))}
  tabs.append(dataTab,filterTab);right.append(tabs,visualPane,filtersPane);grid.append(main,right);switchTab(rightTab);
  const footer=el("footer",{className:"cv-preview-footer"}),cancel=btn("ยกเลิก",()=>dialog.close()),commit=btn(existing?"บันทึกการตั้งค่า":"วางลงหน้ากระดาษ",()=>{
    if(!valid())return;if(name!==board||cv.cur!==page||draft.chartId!==chartId){dialog.close();return BIDialog.alert("หน้ากระดาษเปลี่ยนแล้ว กรุณาเปิดตัวตั้งค่าใหม่")}
    const saved=cloneChartConfig(draft);
    if(existing){if(!pg().includes(existing))return dialog.close();existing.spec=saved;upd(existing);save();sync()}
    else add({t:"chart",w:560,h:340,spec:saved});
    dialog.close();
  });commit.classList.add("btn-primary");footer.append(cancel,commit);
  dialog.append(head,grid,footer);document.body.append(dialog);
  const context=()=>sourceContext(draft);
  function valid(){const ctx=context();return !!ctx&&(draft.type==="card"||draft.type==="rawtable"||ctx.cols.includes(draft.x))&&(draft.type==="rawtable"||draft.agg==="ratio"||ctx.cols.includes(draft.y)||!!ctx.model.m?.[draft.y])}
  const dispose=()=>{if(disposed)return;disposed=true;clearTimeout(timer);revision++;chart?.destroy();hideChartTooltip();dialog.remove()};
  dialog.addEventListener("close",dispose,{once:true});
  dialog.addEventListener("keydown",e=>e.stopPropagation());
  function schedule(){clearTimeout(timer);timer=setTimeout(refresh,55)}
  async function refresh(){
    if(disposed)return;const seq=++revision;try{chart?.destroy();chart=null;plot.replaceChildren();graphTitle.textContent=draft.title||autoName(draft);sourceLabel.textContent=sourceName(draft);
    commit.disabled=!valid();const ctx=context();softWarning.hidden=true;softWarning.textContent="";
    if(!ctx){status.textContent="ไม่พบข้อมูลต้นทาง";return}
    if(!valid()){status.textContent="เลือกแกนและค่าที่มีในตารางต้นทาง";softWarning.hidden=false;softWarning.textContent="ไม่พบแกนหมวดหมู่หรือวันที่ที่เหมาะสมอัตโนมัติ เลือกแกนเองได้ทุกคอลัมน์";return}
    const rows=data(draft,ctx),warnings=visualWarnings(draft,rows,ctx);
    renderSoftWarning(softWarning,draft,warnings.join(" · "));
    status.textContent=valueFormat(rows.length)+" / "+valueFormat(ctx.rows.length)+" แถว";
    const host=el("div",{className:"cv-preview-canvas-host"});plot.append(host);
    try{
      const snapshot=cloneChartConfig(draft);
      if(["card","table","rawtable"].includes(snapshot.type)){
        const result=await cvDraw({spec:snapshot,w:plot.clientWidth||500,h:plot.clientHeight||300},host,ctx);
        if(disposed||seq!==revision){result?.destroy();return}chart=result;
      }else{
        const canvas=el("canvas");host.append(canvas);chart=mkChart(canvas,snapshot,host);
      }
    }catch(e){if(!disposed&&seq===revision)host.textContent="แสดงกราฟไม่ได้: "+e.message}
    }catch(e){if(!disposed&&seq===revision){status.textContent="คำนวณตัวอย่างไม่ได้: "+e.message}}
  }
  function section(parent,title){const box=el("div",{className:"cv-preview-section"});box.append(el("h4",{textContent:title}));parent.append(box);return box}
  function field(parent,label,control){const wrap=el("label",{className:"cv-preview-field"});wrap.append(el("span",{textContent:label}),control);parent.append(wrap);return control}
  function select(options,value,change){const q=el("select");q.append(...options.map(([v,t])=>el("option",{value:v,textContent:t})));q.value=String(value??"");q.onchange=()=>change(q.value);return q}
  function set(key,value,rebuild=false){if(key==="agg"){const c=context();setAggregation(draft,value,c?.rows,c?.model)}else draft[key]=value;if(rebuild)buildVisual();schedule()}
  function buildVisual(){
    visualPane.replaceChildren(el("h3",{textContent:"Visualizations"}));
    const ctx=context(),types=[...TYPES,...CV_TYPES.filter(([v])=>!TYPES.some(([k])=>k===v)),...(draft.type==="rawtable"?[["rawtable","ตารางข้อมูล"]]:[])];
    const typeSection=section(visualPane,"ชนิดกราฟ"),typeGrid=el("div",{className:"cv-preview-type-grid"});
    for(const [type,label,path] of types){
      const button=el("button",{type:"button",title:label,ariaLabel:label,className:"cv-preview-type"});button.setAttribute("aria-pressed",String(draft.type===type));
      const shape=path?svgNode("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":1.7,"stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"}):ribbonIcon(type==="card"?"kpi":"chart");
      if(path)shape.append(svgNode("path",{d:path}));button.append(shape,el("span",{textContent:label.replace(" (ใช้คู่กับ แยกตาม)","")}));button.onclick=()=>{typeChosen=true;set("type",type,true)};typeGrid.append(button)
    }typeSection.append(typeGrid);
    const cfg=section(visualPane,"ข้อมูล");
    field(cfg,"ไฟล์ / ตาราง",select(tableChoices(),tableKey(draft.src.file,draft.src.table),v=>{
      const [file,table]=JSON.parse(v),src={file,table},c=cvSourceContext(src,sourceFiles());if(!c)return;
      const type=draft.type;draft={...cvDefaults(c.rows,c.model,type),chartId,type,src,series:"",canvasFilters:{search:"",fields:[]}};startMode="blank";templateId="";activeField="";buildVisual();buildFilters();schedule();
    }));
    if(!existing&&options.allowTemplates){
      const templates=draft.src.table?[]:fileCharts(draft.src.file).filter(s=>s.type!=="rawtable");
      const loadTemplate=id=>{const item=templates.find(s=>s.chartId===id);if(!item)return;templateId=id;startMode="report";draft={...reportCanvasSpec(item,draft.src.file,typeChosen?draft.type:""),chartId};draft.canvasFilters={search:"",fields:[],...(draft.canvasFilters||{})};activeField="";buildVisual();buildFilters();schedule()};
      field(cfg,"โหมดตั้งต้น",select([["blank","กราฟว่าง / ตารางดิบ"],["report","ดึงการตั้งค่าจาก Report"]],startMode,v=>{
        if(v==="report"){if(templates.length)loadTemplate(templates[0].chartId);else{BIDialog.alert("ไฟล์ / ตารางนี้ยังไม่มีกราฟ Report");buildVisual()}return}
        startMode="blank";templateId="";draft={...cvDefaults(ctx.rows,ctx.model,draft.type),chartId,type:draft.type,src:{file:draft.src.file,table:draft.src.table||""},canvasFilters:{search:"",fields:[]}};activeField="";buildVisual();buildFilters();schedule();
      }));
      if(startMode==="report")field(cfg,"กราฟจาก Report",select(templates.map(s=>[s.chartId,s.title||autoName(s)]),templateId,loadTemplate));
    }
    if(!ctx)return;
    const names=ctx.cols.map(c=>columnOption(c,ctx.rows,ctx.model)),measures=Object.keys(ctx.model.m||{}).map(c=>[c,c+" [DAX]"]);
    const reset=btn("จัดค่าแนะนำให้",()=>{applyVisualPreset(draft,ctx.rows,ctx.model);buildVisual();buildFilters();schedule()});reset.classList.add("cv-preset-button");cfg.append(reset);
    field(cfg,"แกน / หมวดหมู่",select([["","เลือกแกนด้วยตัวเอง"],...names],draft.x,v=>{draft.x=v;draft.axisManual=true;delete draft.pointFilter;draft.bucket="";schedule()}));
    field(cfg,"ค่า",select([...names,...measures],draft.y,v=>{changeVisualMetric(draft,v,ctx.rows,ctx.model);buildVisual();schedule()}));
    const aggregation=select(CV_AGG,draft.agg||"sum",v=>set("agg",v,true));aggregation.disabled=!!ctx.model.m?.[draft.y]&&draft.agg!=="ratio";field(cfg,"คำนวณ",aggregation);
    if(typeof BIAdvanced!=="undefined"&&BIAdvanced.has(draft.type))cfg.append(advancedVisualControls(draft,ctx.rows,ctx.model,(key,value)=>{if(key==="comboField")draft.comboAgg=recommendedAgg(value,ctx.rows,ctx.model,draft);set(key,value,true)}));
    const rec=el("div",{className:"cv-preview-status",textContent:aggregation.disabled?"เมชเชอร์คำนวณจากสูตร DAX":"แนะนำ: "+metricRecommendation(draft,ctx.rows,ctx.model)+" · เปลี่ยนเองได้"});cfg.append(rec);
    const ratioSlot=el("div");const buildRatio=()=>ratioSlot.replaceChildren(ratioControls(draft,ctx.rows,ctx.model,schedule));buildRatio();cfg.append(ratioSlot);
    const semantic=semanticControls(draft,ctx.rows,ctx.model,()=>{aggregation.value=draft.agg;rec.textContent="แนะนำ: "+metricRecommendation(draft,ctx.rows,ctx.model)+" · เปลี่ยนเองได้";buildRatio();schedule()});cfg.append(semantic);

    const advanced=el("details",{className:"cv-preview-advanced",open:advancedOpen});advanced.append(el("summary",{textContent:"ตั้งค่าเพิ่มเติม"}));advanced.addEventListener("toggle",()=>{advancedOpen=advanced.open});visualPane.append(advanced);
    field(advanced,"แยกตาม",select([["","ไม่แยก"],...names],draft.series||"",v=>set("series",v)));
    field(advanced,"จัดลำดับ",select([["none","เดิม"],["x","ชื่อ"],["value","ค่ามากไปน้อย"],["valueAsc","ค่าน้อยไปมาก"]],draft.sort==="label"?"x":draft.sort||"x",v=>set("sort",v)));
    field(advanced,"จัดกลุ่มเวลา",select([["","ไม่จัดกลุ่ม"],["day","วัน"],["month","เดือน"],["quarter","ไตรมาส"],["year","ปี"]],draft.bucket||"",v=>{draft.bucket=v;delete draft.pointFilter;schedule()}));
    if(!isStack100(draft))field(advanced,"แสดงค่าเป็น",select(displayModes,draft.displayMode||"actual",v=>set("displayMode",v,true)));
    const format=section(visualPane,"รูปแบบและการวิเคราะห์");
    const title=el("input",{type:"text",value:draft.title||"",placeholder:"ชื่ออัตโนมัติ"});title.oninput=()=>set("title",title.value);field(format,"ชื่อกราฟ",title);
    const color=el("input",{type:"color",value:draft.hex||{green:"#01b8aa",blue:"#118dff",orange:"#e66c37",purple:"#744ec2"}[draft.color]||"#118dff"});color.oninput=()=>set("hex",color.value);field(format,"สีกราฟ",color);
    if(REFT.includes(draft.type)){
      const avg=el("input",{type:"checkbox",checked:!!draft.avg});avg.onchange=()=>set("avg",avg.checked);field(format,"เส้นค่าเฉลี่ย",avg);
      const key=targetKey(draft),target=el("input",{type:"number",step:"any",value:draft[key]??"",placeholder:"ไม่มี"});target.oninput=()=>set(key,target.value===""?"":Number(target.value));field(format,"เส้นเป้าหมาย",target);
    }
  }
  function buildFilters(){
    filtersPane.replaceChildren(el("h3",{textContent:"Filters"}));
    const ctx=context();if(!ctx)return;
    const bag=draft.canvasFilters,search=el("input",{type:"search",value:bag.search||"",placeholder:"ค้นหาทุกคอลัมน์"});search.oninput=()=>{bag.search=search.value;schedule()};field(filtersPane,"ค้นหาข้อมูล",search);
    if(!draft.src.table){
      const inherit=el("input",{type:"checkbox",checked:!!draft.src.report});inherit.onchange=()=>{draft.src.report=inherit.checked;buildFilters();schedule()};field(filtersPane,"ใช้การลบข้อมูลซ้ำของ Report ต้นทาง",inherit)
    }
    const activeList=el("div",{className:"cv-preview-active-filters"});
    const currentFilter=column=>bag.fields.find(f=>f.column===column);
    function ensure(){let f=currentFilter(activeField);if(!f){f={column:activeField,values:[],min:"",max:""};bag.fields.push(f)}return f}
    function updateSummary(){activeList.replaceChildren(...bag.fields.filter(f=>f.values?.length||f.min!==""||f.max!=="").map(f=>{const b=btn(f.column+" ("+((f.values||[]).length||"ช่วง")+") ×",()=>{bag.fields=bag.fields.filter(x=>x!==f);buildFilters();schedule()});b.title="ล้างตัวกรอง "+f.column;return b}))}
    activeList.setAttribute("aria-label","ตัวกรองที่ใช้งาน");filtersPane.append(activeList);updateSummary();
    if(!ctx.cols.includes(activeField))activeField=ctx.cols.includes(draft.x)?draft.x:ctx.cols[0]||"";
    field(filtersPane,"กรองคอลัมน์",select(ctx.cols.map(c=>columnOption(c,ctx.rows,ctx.model)),activeField,v=>{activeField=v;buildFilters()}));
    if(!activeField)return;
    const kind=columnMetadata(activeField,ctx.rows,ctx.model).dataType,f=currentFilter(activeField);
    if(kind==="numeric"||kind==="date"){
      const lo=el("input",{type:kind==="date"?"date":"number",value:f?.min??"",placeholder:"ไม่จำกัด"}),hi=el("input",{type:kind==="date"?"date":"number",value:f?.max??"",placeholder:"ไม่จำกัด"});
      lo.oninput=()=>{ensure().min=lo.value;updateSummary();schedule()};hi.oninput=()=>{ensure().max=hi.value;updateSummary();schedule()};
      const range=el("div",{className:"cv-preview-range"});field(range,kind==="date"?"ตั้งแต่":"ต่ำสุด",lo);field(range,kind==="date"?"ถึง":"สูงสุด",hi);filtersPane.append(range);
    }
    let limit=80;
    const values=canvasFilterValues(ctx.rows,activeField),query=el("input",{type:"search",placeholder:"ค้นหาค่าในคอลัมน์"}),list=el("div",{className:"cv-preview-values"}),more=btn("แสดงเพิ่ม",()=>{limit+=80;renderValues()});
    function renderValues(){
      const items=values.filter(v=>(v||"(ว่าง)").toLowerCase().includes(query.value.toLowerCase())),selected=new Set(currentFilter(activeField)?.values||[]);
      list.replaceChildren(...items.slice(0,limit).map(v=>{
        const label=el("label"),check=el("input",{type:"checkbox",checked:selected.has(v)});
        check.onchange=()=>{const f=ensure(),set=new Set(f.values||[]);check.checked?set.add(v):set.delete(v);f.values=[...set];updateSummary();schedule()};
        label.append(check,el("span",{textContent:v||"(ว่าง)"}));return label;
      }));more.hidden=items.length<=limit;
    }
    query.oninput=()=>{limit=80;renderValues()};filtersPane.append(query,list,more);renderValues();
    const actions=el("div",{className:"cv-preview-filter-actions"});actions.append(btn("ล้างคอลัมน์นี้",()=>{bag.fields=bag.fields.filter(f=>f.column!==activeField);buildFilters();schedule()}),btn("ล้าง Filters ของกราฟนี้",()=>{draft.canvasFilters={search:"",fields:[]};delete draft.pointFilter;buildFilters();schedule()}));filtersPane.append(actions);
  }
  try{buildVisual();buildFilters();dialog.showModal();refresh()}catch(e){dispose();BIDialog.alert("เปิดหน้าตั้งค่ากราฟไม่ได้: "+e.message)}
}

/* Share only rendered slide objects/aggregates, not source files, formula
   definitions, hidden objects, or raw rows outside a displayed table page. */
function buildPresentationSnapshot(){
  const all=cv.pages.flatMap(p=>p.items),linked=new Set(all.filter(i=>!i.hide&&i.t==="kpi"&&i.source?.kind==="canvas").map(i=>i.source.id));
  const fields=["id","t","x","y","w","h","op","text","fs","ff","color","bold","italic","under","strike","align","lh","ls","back","fill","stroke","sw","r","nofill","shape","flip","tfs","tc","accent","valueColor","detail","title","colorRule"];
  const copyVisible=it=>Object.fromEntries(fields.filter(k=>it[k]!==undefined).map(k=>[k,it[k]]));
  const snapChart=(it,index)=>{
    const s=cloneChartConfig(it.spec),ctx=s.src||typeof pageSlicers!=="undefined"?sourceContext(s,index):null,meta=ctx?.model||model,source={type:s.type,chartId:s.chartId,title:s.title||autoName(s),file:sourceName(s),color:s.hex||{green:"#01B8AA",blue:"#118DFF",purple:"#744EC2",orange:"#E66C37"}[s.color||"green"]||"#118DFF",metric:metricLabel(s,meta),...(s.hex?{paletteAccent:s.hex}:{})};
    if(s.src&&!ctx)return {...source,error:"ไม่พบไฟล์ต้นทาง"};
    const rows=data(s,ctx),ratio=isRatioMetric(s,ctx?.rows||raw,meta),fmtValue=v=>ratio?ratioFormat(v):valueFormat(v);source.ratio=ratio;
    if(s.type==="rawtable"){
      const names=ctx?.cols||cols,size=Math.max(1,Math.min(100,s.rows||25)),last=Math.max(0,Math.ceil(rows.length/size)-1),from=Math.min(Math.max(0,s.page||0),last)*size;
      return {...source,headers:names,table:rows.slice(from,from+size).map(r=>names.map(c=>String(r[c]??""))),fs:s.fs||13};
    }
    if(s.type==="card")return {...source,value:fmtValue(calc(rows,s,undefined,ctx))};
    const plot=displayData(rows,s,ctx);
    if(s.type==="table")return {...source,headers:[s.x,source.metric],table:plot.labels.map((label,i)=>[String(label),fmtValue(plot.sets[0]?.data[i])]),fs:13};
    source.plot=typeof BIAdvanced!=="undefined"&&BIAdvanced.has(s.type)?advancedPlot(rows,s,ctx,plot):plot;source.axis=s.x;source.refs=refLines(s,plot.sets,plot.labels);
    // Exact KPI summaries for visible categories, without including raw rows.
    if(linked.has(it.id)&&plot.labels.length<=250&&plot.labels.length>1){
      const partitions=new Map();for(const r of rows){const label=bucket(r[s.x],s);if(!partitions.has(label))partitions.set(label,[]);partitions.get(label).push(r)}
      source.summaries=plot.labels.map(label=>{const part=partitions.get(label)||[],draft=cloneChartConfig(s);draft.pointFilter={x:s.x,bucket:s.bucket||"",values:[...new Set(part.map(r=>cellKey(r[s.x])))]};
        const p=displayData(part,draft,ctx);return chartSummary(part,draft,p,ctx)});
    }
    return source;
  };
  const snapshot={version:1,size:[...cv.size],bg:cv.bg,pages:cv.pages.map((page,index)=>({items:[...(typeof BICanvasTools!=="undefined"?BICanvasTools.masterItems(cv.master,cv.size):[]),...page.items].filter(it=>!it.hide).map(it=>{
    const out=copyVisible(it);
    if(it.t==="slicer"){const state=BISlicer.normalize(it.slicer),ctx=cvSourceContext(state.source,sourceFiles());out.slicer={...state,id:it.id};out.options=ctx?.cols.includes(state.column)?BISlicer.options(ctx.rows,state,day,num):state.mode==="range"?{min:"",max:""}:{values:[]}}
    if(it.t==="connector"){out.path=connectorGeometry(it,page.items,index===cv.cur?liveBounds:itemBounds).d;out.dash=it.dash;out.arrow=it.arrow}
    if(it.t==="image"&&typeof it.src==="string"&&/^data:image\/(png|jpeg|webp);base64,/i.test(it.src))out.image=it.src;
    if(it.t==="chart"){try{out.chart=snapChart(it,index)}catch{out.chart={type:"error",title:it.spec?.title||"กราฟ",error:"ไม่สามารถคำนวณกราฟนี้ได้"}}}
    if(it.t==="kpi"){try{const result=kpiItemsFor(it.source,all,chartConfigs,index),ref=result?.ref||kpiSource(it.source,all,chartConfigs),idx=KPI_KEYS.indexOf(it.metric),item=result?.summary[idx];out.kpi={sourceTitle:ref?.title||"ไม่พบกราฟต้นทาง",file:ref?.spec?.src?sourceName(ref.spec):"",metric:it.metric,label:it.title||item?.label||"KPI",value:item||null,method:result?.method||"",sourceId:it.source?.kind==="canvas"?it.source.id:null,chartId:it.source?.chartId||null};}catch{out.kpi={label:it.title||"KPI",sourceTitle:"ไม่สามารถคำนวณ KPI ได้",value:null}}}
    return out;
  })}))};
  // The public viewer receives only display results. This projection travels to
  // the private API once, and is never returned by /open or /filter.
  if(cv.pages.some(p=>p.items.some(i=>i.t==="slicer"&&!i.hide))){
    let total=0;
    snapshot.slicerPrivate=cv.pages.map((page,index)=>{
      const slicers=page.items.filter(i=>i.t==="slicer"&&!i.hide),records=[];
      for(const it of page.items.filter(i=>!i.hide&&["chart","kpi"].includes(i.t))){
        const spec=it.t==="chart"?it.spec:kpiSource(it.source,all,chartConfigs)?.spec;if(!spec)continue;
        const ctx=sourceContext(spec,index,true);if(!ctx)continue;
        const matching=slicers.filter(i=>BISlicer.key(i.slicer.source)===BISlicer.key(ctx.source)&&ctx.cols.includes(i.slicer.column));if(!matching.length)continue;
        if(spec.agg!=="ratio"&&ctx.model.m?.[spec.y])throw Error("กราฟหรือ KPI ที่ใช้ DAX ยังไม่รองรับ Slicer ในลิงก์แชร์ กรุณาใช้คอลัมน์คำนวณหรือถอด Slicer ก่อนแชร์");
        const rows=data(spec,ctx);total+=rows.length;if(total>200000)throw Error("ข้อมูลสำหรับ Slicer ในลิงก์แชร์มีมากเกิน 200,000 แถวรวม กรุณาลดข้อมูลหรือจำนวนกราฟ");
        if(spec.type==="combo"&&ctx.model.m?.[spec.comboField])throw Error("ค่าเส้น DAX ยังไม่รองรับ Slicer ในลิงก์แชร์");
        const split=!!(spec.series&&ctx.cols.includes(spec.series)&&SPLIT.includes(spec.type)),number=v=>{const n=num(v);return Number.isFinite(n)?n:null};
        const ratio=isRatioMetric(spec,ctx.rows,ctx.model),agg=spec.type==="rawtable"?"count":spec.agg||"sum";
        const project=r=>[
          matching.map(i=>{const st=i.slicer,v=r[st.column];return st.mode!=="range"?BISlicer.cell(v):st.kind==="date"?day(v)||null:number(v)}),
          spec.type==="rawtable"||spec.type==="card"?null:bucket(r[spec.x],spec),split?cellKey(r[spec.series]):null,
          spec.type==="rawtable"||agg==="count"?null:agg==="ratio"?number(r[spec.ratioMeasure?.numerator]):agg==="countd"?cellKey(r[spec.y]):number(r[spec.y]),
          agg==="ratio"?number(r[spec.ratioMeasure?.denominator]):null,
          spec.type==="rawtable"?ctx.cols.map(c=>String(r[c]??"")):null,
          ...(spec.type==="combo"?[spec.comboAgg==="countd"?cellKey(r[spec.comboField]):number(r[spec.comboField])]:[])
        ];
        records.push({id:it.id,kind:it.t,linked:linked.has(it.id),slicerIds:matching.map(i=>i.id),spec:{type:spec.type,agg,sort:spec.sort||"",split,displayMode:spec.displayMode,avg:!!spec.avg,target:spec.target,targetTotal:spec.targetTotal,targetMax:spec.targetMax,ratio,metric:metricLabel(spec,ctx.model),...(spec.type==="combo"?{combo:!!spec.comboField,comboAgg:spec.comboAgg||"sum",comboRight:spec.comboRight!==false,comboLabel:spec.comboField||"",comboRatio:isRatioMetric({...spec,y:spec.comboField,agg:spec.comboAgg||"sum"},ctx.rows,ctx.model)}:{}),...(spec.type==="gauge"?{gaugeTarget:Number(spec.gaugeTarget)||0}:{}),rows:Math.max(1,Math.min(100,spec.rows||25)),page:Math.max(0,spec.page||0)},rows:rows.map(project)});
      }
      return records;
    });
  }
  return snapshot;
}

// Ribbon-only positioning: fixed, viewport-clamped menus remain visible even
// when the Insert strip scrolls horizontally.
function ribbonMenuPosition(anchor,menu,viewport,margin=8){
  const width=Math.min(menu.width,Math.max(0,viewport.width-margin*2));
  const height=Math.min(menu.height,Math.max(0,viewport.height-margin*2));
  const below=viewport.height-anchor.bottom-margin,above=anchor.top-margin;
  return {left:Math.max(margin,Math.min(anchor.left,viewport.width-margin-width)),
    top:Math.max(margin,Math.min(below>=height||below>=above?anchor.bottom:anchor.top-height,viewport.height-margin-height))};
}
function customCanvasDialog(title,build){
  const dlg=el("dialog",{className:"cv-tool-dialog cv-kpi-picker"}),body=el("div",{className:"cv-tool-fields"}),actions=el("div",{className:"cv-kpi-picker-actions"});dlg.append(el("h3",{textContent:title}),body,actions);
  const label=(name,node)=>{const l=el("label",{textContent:name});l.append(node);body.append(l);return node};
  const commit=build(body,label,dlg);actions.append(ribbonButton("close","ปิด",()=>dlg.close()));if(commit)actions.append(ribbonButton("check","บันทึก",()=>{if(commit()!==false)dlg.close()}));V().append(dlg);dlg.addEventListener("close",()=>dlg.remove(),{once:true});dlg.addEventListener("keydown",e=>e.stopPropagation());dlg.showModal();return dlg;
}
function editMaster(){
  customCanvasDialog("ต้นแบบสไลด์ · ทุกหน้า",(body,label,dlg)=>{
    const prior=cv.master||{},header=label("หัวกระดาษ",el("input",{value:prior.header||"",maxLength:150})),footer=label("ท้ายกระดาษ",el("input",{value:prior.footer||"",maxLength:150})),color=label("สีข้อความ",el("input",{type:"color",value:prior.color||"#334155"})),font=el("select"),bg=label("พื้นหลังกระดาษทุกหน้า",el("input",{type:"color",value:cv.bg}));
    font.append(...CV_FONTS.map(v=>el("option",{value:v,textContent:v})));font.value=prior.font||"Sarabun";label("ฟอนต์ต้นแบบ",font);
    let logo=prior.logo||"",logoRatio=prior.logoRatio||2.52;const status=el("span",{role:"status",textContent:logo?"มีโลโก้แล้ว":"ยังไม่มีโลโก้"}),file=label("โลโก้ (PNG / JPEG / WebP)",el("input",{type:"file",accept:"image/png,image/jpeg,image/webp"}));
    let pending=false;file.onchange=()=>{const f=file.files[0];if(!f)return;if(f.size>2*1024*1024||!["image/png","image/jpeg","image/webp"].includes(f.type)){status.textContent="เลือกภาพไม่เกิน 2 MB";return}pending=true;const reader=new FileReader();reader.onerror=()=>{pending=false;status.textContent="อ่านรูปไม่ได้"};reader.onload=()=>{const im=new Image();im.onerror=()=>{pending=false;status.textContent="เปิดรูปไม่ได้"};im.onload=()=>{logo=reader.result;logoRatio=im.width/Math.max(1,im.height);pending=false;status.textContent="เลือกรูปแล้ว"};im.src=reader.result};reader.readAsDataURL(f)};
    body.append(status,ribbonButton("trash","ลบโลโก้",()=>{logo="";file.value="";status.textContent="ยังไม่มีโลโก้"}),el("small",{textContent:"หัว/ท้ายและโลโก้ใช้ร่วมกันทุกสไลด์ ไม่เปลี่ยนตำแหน่งวัตถุเดิม"}));
    return ()=>{if(pending)return false;cv.master={header:header.value,footer:footer.value,color:color.value,font:font.value,logo,logoRatio};cv.bg=bg.value;save();render()};
  });
}
function newDashboardTemplate(kind){
  const src=selectedTable(),ctx=cvSourceContext(src,sourceFiles());if(!ctx?.rows.length)return BIDialog.alert("เลือกไฟล์หรือตารางก่อน");
  const [W,H]=cv.size,m=Math.round(Math.min(W,H)*.045),w=W-2*m,base=cvDefaults(ctx.rows,ctx.model,"bar");if(!base.x||!base.y)return BIDialog.alert("ตารางนี้ยังไม่มีแกนและค่าที่เหมาะสม");
  const title={sales:"ภาพรวมยอดขาย",finance:"ภาพรวมการเงิน",logistics:"ภาพรวมโลจิสติกส์"}[kind],page={items:[]},items=page.items,head=Math.max(60,H*.12),kh=Math.max(60,H*.16),chartY=head+kh+2*m,chartH=H-chartY-m*2;
  const addChart=(type,x,y,w,h)=>{const spec={...base,chartId:newChartId(),src:{...src},type,title:"",series:"",canvasFilters:{search:"",fields:[]}};const i={id:uid(),t:"chart",spec,x,y,w,h};items.push(i);return i};
  items.push({id:uid(),t:"text",text:title,x:m,y:m,w,h:head-m,fs:Math.max(20,Math.min(36,W/28)),color:"#252423",bold:true,ff:"Sarabun"});
  const a=addChart("bar",m,chartY,(w-m)/2,chartH),b=addChart(kind==="logistics"?"hbar":kind==="finance"?"waterfall":"line",m+(w+m)/2,chartY,(w-m)/2,chartH);
  for(const [index,metric] of ["aggregate","min","max"].entries())items.push({id:uid(),t:"kpi",source:{kind:"canvas",id:a.id,chartId:a.spec.chartId},metric,x:m+index*(w+m)/3,y:head+m,w:(w-2*m)/3,h:kh,accent:["#118dff","#e66c37","#01a794"][index],back:"#fff",color:"#252423",fs:24,detail:true});
  cv.pages.push(page);go(cv.pages.length-1);
}
function openPresenterNotes(){
  const page=cv.pages[cv.cur];customCanvasDialog(P?"มุมมองผู้นำเสนอ":"โน้ตสำหรับผู้นำเสนอ",(body,label)=>{
    const notes=label("โน้ตหน้านี้ (ไม่รวมในลิงก์แชร์)",el("textarea",{value:page.notes||"",rows:5,maxLength:8000,readOnly:P}));
    if(P){const clock=el("p"),tick=()=>{const elapsed=Math.floor((Date.now()-presentStarted)/1000);clock.textContent="เวลานำเสนอ "+Math.floor(elapsed/60)+":"+String(elapsed%60).padStart(2,"0")};tick();const interval=setInterval(tick,1000);body.closest("dialog").addEventListener("close",()=>clearInterval(interval),{once:true});body.append(clock,el("strong",{textContent:"หน้าถัดไป"}));if(cv.pages[cv.cur+1])body.append(pagePreview(cv.pages[cv.cur+1]));else body.append(el("p",{textContent:"หน้าสุดท้าย"}));return null}
    return ()=>{page.notes=notes.value;save()};
  });
}
async function saveCanvasNow(){if(collab)return window.saveProjectNow?.();try{await window.flushCanvas();if(window.mbSaveNow)await window.mbSaveNow();const n=$("cv-import-status");if(n)n.textContent=window.mbSaveNow?"บันทึกบนคลาวด์แล้ว":"บันทึกในเครื่องแล้ว"}catch(e){const n=$("cv-import-status");if(n)n.textContent=e.message||"บันทึกไม่สำเร็จ"}}
function ui(){
  const v=V(),ribbon=el("div",{id:"cvribbon"}),tabs=el("div",{className:"cvtabs"}),body=el("div",{id:"cv-ribbon-body",className:"cvbody"}),panels={};
  const tabBar=el("div",{className:"cv-tab-bar"}),props=el("div",{id:"cvprops",className:"bar"}),editorFold=btn("",()=>setEditorRibbonCollapsed(!ribbonCollapsed));
  editorFold.id="cv-ribbon-fold";editorFold.classList.add("cv-icon-button");editorFold.setAttribute("aria-controls","cv-ribbon-board cv-ribbon-body cvprops");tabBar.append(tabs,editorFold);
  const closeRibbonMenus=()=>ribbon.querySelectorAll(".cvdd[open]").forEach(d=>{d.open=false;d.querySelector(".cvlist")?.hidePopover?.()});
  function setEditorRibbonCollapsed(collapsed){
    ribbonCollapsed=!!collapsed;if(ribbonCollapsed)closeRibbonMenus();
    controls.hidden=body.hidden=props.hidden=ribbonCollapsed;
    ribbon.classList.toggle("cv-ribbon-collapsed",ribbonCollapsed);
    editorFold.setAttribute("aria-expanded",String(!ribbonCollapsed));
    const label=ribbonCollapsed?"แสดงเครื่องมือ":"พับเครื่องมือ";
    editorFold.title=label;editorFold.setAttribute("aria-label",label);
    editorFold.replaceChildren(ribbonIcon(ribbonCollapsed?"chevronDown":"chevronUp"),el("span",{textContent:label}));
  }
  const show=n=>{closeRibbonMenus();tab=n;for(const k in panels)panels[k].hidden=k!==n;tabs.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b.textContent===n))};
  const panel=n=>{tabs.append(btn(n,()=>{setEditorRibbonCollapsed(false);show(n)}));const d=el("div",{className:"cvpanel"});panels[n]=d;body.append(d);return d};
  const group=(p,cap,...kids)=>{const g=el("div",{className:"cvgrp"}),r=el("div",{className:"cvrow"});r.append(...kids);g.append(r,el("small",{textContent:cap}));p.append(g)};
  const drop=(label,items,cls="",icon="chart")=>{const d=el("details",{className:"cvdd "+cls}),list=el("div",{className:"cvlist"});
    // Native top layer avoids clipping by scroll containers; fixed positioning is
    // the fallback for browsers without the Popover API.
    const topLayer=typeof list.showPopover==="function";if(topLayer)list.setAttribute("popover","manual");
    for(const [t,fn,itemIcon] of items){const item=btn(t,()=>{d.open=false;list.hidePopover?.();fn()});if(itemIcon){item.classList.add("cv-menu-icon");item.prepend(ribbonIcon(itemIcon))}list.append(item)}
    const summary=el("summary",{className:"cv-icon-summary"});summary.append(ribbonIcon(icon),el("span",{textContent:label}),ribbonIcon("chevronDown"));d.append(summary,list);
    summary.lastElementChild.classList.add("cv-drop-chevron");
    const place=()=>{if(!d.open)return;const a=summary.getBoundingClientRect(),r=list.getBoundingClientRect(),pos=ribbonMenuPosition(a,r,{width:innerWidth,height:innerHeight});list.style.left=pos.left+"px";list.style.top=pos.top+"px"};
    d.addEventListener("toggle",()=>{if(!d.open){list.hidePopover?.();return}if(!d.isConnected||!summary.getClientRects().length){d.open=false;return}if(topLayer&&!list.matches(":popover-open"))list.showPopover();place()});
    // Close on scrolling the ribbon or outside it; allow scrolling inside the menu.
    d.addEventListener("keydown",e=>{if(e.key==="Escape"&&d.open){e.stopPropagation();e.preventDefault();d.open=false;list.hidePopover?.();summary.focus()}});
    return d};
  const home=panel("หน้าแรก"),ins=panel("แทรก"),des=panel("ออกแบบ"),view=panel("มุมมอง");ins.classList.add("cv-insert-panel");
  selBoard=el("select",{ariaLabel:"เลือกแดชบอร์ด"});selBoard.append(el("option",{value:"shared",textContent:"แดชบอร์ดรวม (หลายไฟล์)"}),el("option",{value:"file",textContent:"Canvas ของไฟล์ปัจจุบัน"}));selBoard.onchange=()=>{boardMode=selBoard.value;window.showCanvas()};
  const batch=el("input",{type:"file",multiple:true,accept:".csv,.xlsx,.xls",hidden:true});batch.onchange=async()=>{const files=[...batch.files];batch.value="";if(!files.length)return;const status=$("cv-import-status");status.textContent="กำลังนำเข้า "+files.length+" ไฟล์…";try{const result=await cvImportFiles(files);cvFiles=await cvFileRecords();sync();status.textContent="เพิ่ม "+result.added.length+" ตาราง"+(result.errors.length?" · เปิดไม่ได้: "+result.errors.join(", "):"")}catch(e){status.textContent="นำเข้าไม่สำเร็จ"}};
  const controls=el("div",{id:"cv-ribbon-board",className:"cv-board-bar"});
  if(collab){
    controls.append(ribbonButton("folder",window.canvasProjectOwner?"โปรเจกต์ของฉัน":"ออกจากงานร่วมกัน",()=>window.leaveCollab?.()),el("strong",{id:"cv-project-title",textContent:window.canvasProjectTitle||"งานร่วมกัน"}),ribbonButton("download","ดาวน์โหลด",()=>window.downloadCollab?.()),ribbonButton("save","บันทึก",()=>window.saveProjectNow?.()));
    if(window.canvasProjectOwner){
      batch.onchange=()=>{const files=[...batch.files];batch.value="";if(files.length)window.importProjectData?.(files)};
      if(!window.mountProjectFiles)controls.append(ribbonButton("page","นำเข้าข้อมูล",()=>batch.click()),batch);controls.append(ribbonButton("folder","Open file",()=>window.openCanvasProjectFile?.()),ribbonButton("share","แชร์พรีเซนต์",()=>window.openProjectPresentationShare?.()));
    }
    controls.append(el("span",{id:"cv-collab-status",role:"status"}),el("span",{id:"cv-collab-online"}),ribbonButton("page","แก้ไขงานชนกัน",()=>window.resolveCollab?.()));
  }else controls.append(ribbonButton("folder","โปรเจกต์ของฉัน",()=>window.openProjectLibrary?.()),ribbonButton("save","บันทึก",saveCanvasNow),ribbonButton("page","บันทึกเป็นโปรเจกต์",()=>window.createCanvasProject?.(buildCollabPayload(),boardMode==="shared"?"แดชบอร์ดรวม":current)),ribbonButton("folder","Open file",()=>window.openCanvasProjectFile?.()),ribbonSelect(selBoard,"layers"),ribbonButton("page","นำเข้าหลายไฟล์",()=>batch.click()),ribbonButton("share","แชร์พรีเซนต์",()=>window.openPresentationShare({title:boardMode==="shared"?"แดชบอร์ดรวม":current,build:buildPresentationSnapshot,buildCollab:buildCollabPayload})),el("span",{id:"cv-import-status",role:"status"}),batch);
  undoButton=ribbonButton("undo","เลิกทำ",()=>historyStep(false));undoButton.title="Undo (Ctrl+Z)";
  redoButton=ribbonButton("redo","ทำซ้ำ",()=>historyStep(true));redoButton.title="Redo (Ctrl+Y / Ctrl+Shift+Z)";
  group(home,"ประวัติ",undoButton,redoButton);updateHistoryButtons();
  group(home,"คลิปบอร์ด",ribbonButton("paste","วาง",paste),ribbonButton("copy","คัดลอก",copy),ribbonButton("duplicate","ทำสำเนาวัตถุ",dup),ribbonButton("trash","ลบ",del,"dng"));
  groupButton=ribbonButton("group","รวมกลุ่ม",()=>grp(true));groupButton.title="รวมกลุ่ม (Ctrl+G)";ungroupButton=ribbonButton("ungroup","แยกกลุ่ม",()=>grp(false));ungroupButton.title="แยกกลุ่ม (Ctrl+Shift+G)";movePageButton=ribbonButton("movePage","ย้ายไปหน้า",openMovePage);group(home,"จัดวัตถุ",groupButton,ungroupButton,movePageButton,drop("จัดแนว",arrangeChoices.map(([v,t,i])=>[t,()=>arrangeSelection(v),i]),"","alignLeft"));updateArrangeButtons();
  deletePageButton=ribbonButton("trash","ลบหน้า "+(cv.cur+1),deleteCanvasPage,"dng");updatePageDeleteButton();
  group(home,"หน้า",ribbonButton("page","หน้าใหม่",()=>{cv.pages.push({items:[]});go(cv.pages.length-1)}),
    ribbonButton("pageCopy","ทำสำเนาหน้า",()=>{cv.pages.splice(cv.cur+1,0,{items:clonePageItems(pg())});go(cv.cur+1)}),
    deletePageButton);

  const text=(t,fs,bold,w)=>add({t:"text",w,h:Math.round(fs*1.4),text:t,fs,color:"#252423",bold,align:"left",ff:"Sarabun"});
  group(ins,"ข้อความ",drop("กล่องข้อความ",[["หัวเรื่อง",()=>text("เพิ่มหัวเรื่อง",56,true,640)],["หัวข้อย่อย",()=>text("เพิ่มหัวข้อย่อย",32,true,460)],["เนื้อหา",()=>text("เพิ่มข้อความเนื้อหา",18,false,360)]],"","text"));

  const box=(extra)=>add({t:"rect",w:240,h:140,fill:"#118dff",stroke:"#0b5cad",sw:0,op:1,...extra});
  const poly=shape=>add({t:"poly",shape,w:180,h:160,fill:"#118dff",op:1});
  const line=t=>add({t,w:240,h:0,stroke:"#252423",sw:4,op:1});
  fi=el("input",{type:"file",accept:"image/*",hidden:true});
  fi.onchange=()=>{const f=fi.files[0];fi.value="";if(!f)return;const u=URL.createObjectURL(f),im=new Image();
    im.onerror=()=>{URL.revokeObjectURL(u);BIDialog.alert("เปิดรูปนี้ไม่ได้")};
    im.onload=()=>{const k=Math.min(1,1600/Math.max(im.width,im.height)),c=el("canvas",{width:Math.round(im.width*k),height:Math.round(im.height*k)});
      c.getContext("2d").drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);const w=Math.min(480,c.width);
      add({t:"image",w,h:Math.round(w*c.height/c.width),src:c.toDataURL(f.type==="image/jpeg"?"image/jpeg":"image/png",.85)})};im.src=u};
  group(ins,"ภาพประกอบ",ribbonButton("image","รูปภาพ",()=>fi.click()),drop("รูปร่าง",[["สี่เหลี่ยม",()=>box(),"shapeRect"],["มุมมน",()=>box({r:24}),"shapeRound"],["วงกลม",()=>add({t:"ellipse",w:160,h:160,fill:"#e66c37",stroke:"#a8401a",sw:0,op:1}),"shapeCircle"],
    ["สามเหลี่ยม",()=>poly("triangle"),"shapeTriangle"],["ข้าวหลามตัด",()=>poly("diamond"),"shapeDiamond"],["ห้าเหลี่ยม",()=>poly("pentagon"),"shapePentagon"],["หกเหลี่ยม",()=>poly("hexagon"),"shapeHexagon"],["ดาว",()=>poly("star"),"shapeStar"],["ลูกศรทึบ",()=>poly("block"),"shapeBlock"],
    ["เส้น",()=>line("line"),"shapeLine"],["เส้นลูกศร",()=>line("arrow"),"shapeArrow"],["แถบไฮไลต์",()=>box({w:300,h:32,fill:"#f2c811",stroke:"#f2c811",op:.5}),"shapeHighlight"]],"cvgrid","shapes"));

  selTable=el("select",{ariaLabel:"เลือกไฟล์หรือตารางสำหรับสร้างกราฟ"});
  const fileSelect=ribbonSelect(selTable,"page");fileSelect.classList.add("cv-insert-file");
  selTable.addEventListener("change",()=>{selTable.title=selTable.selectedOptions[0]?.textContent||""});
  const copyPageButton=ribbonButton("pageCopy","คัดลอกหน้า",()=>{const src=selectedTable();if(src)importCanvasPages(src.file);else BIDialog.alert("เลือกไฟล์ก่อน")});copyPageButton.title="คัดลอกหน้าจากไฟล์";
  group(ins,"กราฟ",fileSelect,ribbonButton("chartAdd","สร้างกราฟ",()=>previewNewChart()),copyPageButton);
  kpiTargetStatus=el("span",{className:"cv-kpi-target-status",role:"status",textContent:"เลือกกราฟเมื่อเพิ่ม KPI"});
  group(ins,"ตัวชี้วัด KPI",kpiTargetStatus,drop("เพิ่ม KPI",[["ทุกตัวชี้วัด",()=>requestKpis(KPI_KEYS)],...KPI_TYPES.map(([k,t])=>[t,()=>requestKpis([k])])],"","kpiAdd"));
  group(ins,"ตัวกรอง",ribbonButton("slicer","เพิ่ม Slicer",()=>addCanvasSlicer()),ribbonButton("clearSlicer","ล้าง Slicer",clearCanvasSlicers),ribbonButton("slicer","ตัวกรองบนหน้า",openCanvasSlicerPanel));
  group(ins,"เส้นเชื่อม",drop("เพิ่มเส้นเชื่อม",LINK_TYPES.map(([k,t])=>[t,()=>addLink(k)]),"","connector"));

  const sz=el("select",{id:"cvsize",ariaLabel:"ขนาดหน้า"});sz.append(...SZ.map((z,i)=>el("option",{value:i,textContent:z[2]})));
  sz.onchange=()=>{cv.size=[SZ[sz.value][0],SZ[sz.value][1]];save();fit();refreshConnectors();syncPages()};
  const bg=el("input",{id:"cvbg",type:"color",ariaLabel:"สีพื้นหลังหน้า"});bg.oninput=()=>{cv.bg=bg.value;save();fit();syncPages()};
  const colorControl=el("label",{className:"cv-icon-color"});colorControl.append(ribbonIcon("fill"),el("span",{textContent:"สีพื้นหลัง"}),bg);
  group(des,"ขนาดหน้า",ribbonSelect(sz,"size"));group(des,"สีพื้นหลัง",colorControl);
  group(des,"ต้นแบบ",ribbonButton("master","ต้นแบบสไลด์",editMaster),drop("เทมเพลต",[["ยอดขาย",()=>newDashboardTemplate("sales"),"chart"],["การเงิน",()=>newDashboardTemplate("finance"),"trend"],["โลจิสติกส์",()=>newDashboardTemplate("logistics"),"connector"]],"","master"));
  const guide=ribbonButton("guides","เส้นไกด์",()=>{smartGuides=!smartGuides;guide.setAttribute("aria-pressed",String(smartGuides));clearSmartGuides()});guide.setAttribute("aria-pressed",String(smartGuides));guide.title="เส้นไกด์อัจฉริยะ · กด Alt ขณะลากเพื่อข้ามการดูดตำแหน่ง";
  group(view,"จัดวาง",ribbonButton("layers","หน้าต่างเลเยอร์",()=>{LY=!LY;layers()}),guide);
  group(view,"โน้ต",ribbonButton("notes","โน้ตผู้นำเสนอ",openPresenterNotes));
  group(view,"นำเสนอ",ribbonButton("play","พรีเซนต์",()=>present(true),"cv-present-button"),
    ...(!collab||window.canvasProjectOwner?[ribbonButton("play","Live Presentation",()=>{if(collab)window.openProjectPresentationShare?.("live");else window.openPresentationShare?.({title:boardMode==="shared"?"แดชบอร์ดรวม":current,build:buildPresentationSnapshot,buildCollab:buildCollabPayload,initialMode:"live"})})]:[]));
  ribbon.append(controls,tabBar,body,props);
  ins.addEventListener("scroll",closeRibbonMenus,{passive:true});for(const panel of [home,des,view])panel.addEventListener("scroll",closeRibbonMenus,{passive:true});

  const nav=el("div",{id:"cvnav"}),navTools=el("div",{id:"cvnav-tools",hidden:true});
  const fold=btn("แสดงเครื่องมือ ▾",()=>setCanvasPresentTools(navTools.hidden));fold.id="cvnav-fold";fold.setAttribute("aria-controls","cvnav-tools");fold.setAttribute("aria-expanded","false");
  navTools.append(btn("‹",()=>cv.cur>0&&go(cv.cur-1)),el("span",{id:"cvpn"}),btn("›",()=>cv.cur<cv.pages.length-1&&go(cv.cur+1)),
    Object.assign(btn("ล้างตัวกรองจากการคลิก",()=>{for(const i of pg())if(i.t==="chart")delete i.spec.pointFilter;save();render()}),{id:"cvclr"}));
  navTools.append(ribbonButton("notes","มุมมองผู้นำเสนอ",openPresenterNotes),ribbonButton("slicer","ตัวกรองบนหน้า",openCanvasSlicerPanel),ribbonButton("clearSlicer","ล้าง Slicer",clearCanvasSlicers));const inkTools=el("div");navTools.append(inkTools);canvasInk?.reset();canvasInk=window.createPresentationInk({stage,key:()=>cv.cur,controls:inkTools});
  nav.append(fold,btn("✕ ออก",()=>present(false)),navTools);
  const w=el("div",{id:"cvwrap"}),z=el("div",{id:"cvsizer"}),st=el("div",{id:"cvstage"});V().querySelector("#cvlayers")?.remove();document.body.append(...($("cvlayers")?[]:[el("aside",{id:"cvlayers",hidden:true})]));st.onpointerdown=startMarquee;
  w.oncontextmenu=e=>{if(P||panMode&&matchMedia("(max-width: 1000px)").matches)return;e.preventDefault();pick(null);menu(e.clientX,e.clientY,false)};z.append(st);w.append(z);
  const workspace=el("div",{id:"cvworkspace"}),rail=el("aside",{id:"cvpages",ariaLabel:"หน้ากระดาษ"});workspace.append(rail,w);
  const zoom=el("div",{id:"cv-mobile-zoom",ariaLabel:"ซูมและเลื่อนสไลด์"}),minus=btn("−",()=>changeCanvasZoom(zoomFactor/1.35)),plus=btn("+",()=>changeCanvasZoom(zoomFactor*1.35)),reset=btn("พอดี",()=>changeCanvasZoom(1)),pan=btn("เลื่อน",()=>{panMode=!panMode;w.classList.toggle("cv-pan-mode",panMode);pan.setAttribute("aria-pressed",String(panMode))});
  minus.setAttribute("aria-label","ย่อสไลด์");plus.setAttribute("aria-label","ขยายสไลด์");pan.setAttribute("aria-pressed",String(panMode));w.classList.toggle("cv-pan-mode",panMode);
  zoom.append(minus,el("span",{id:"cv-zoom-value",textContent:"100%"}),plus,reset,pan);workspace.insertBefore(zoom,w);

  v.replaceChildren(ribbon,workspace,nav,fi,el("dialog",{id:"cv-slicer-panel",className:"bi-slicer-dialog"}));show(tab);setEditorRibbonCollapsed(ribbonCollapsed);
  railObserver?.disconnect();railObserver=new ResizeObserver(()=>{v.style.setProperty("--cv-ribbon-height",ribbon.offsetHeight+"px");if(!v.hidden&&stage())fit()});railObserver.observe(ribbon);
}
function setCanvasPresentTools(expanded){const tools=$("cvnav-tools"),fold=$("cvnav-fold");if(!tools||!fold)return;tools.hidden=!expanded;fold.setAttribute("aria-expanded",String(expanded));fold.textContent=expanded?"พับเครื่องมือ ▴":"แสดงเครื่องมือ ▾"}
async function present(b){closeMenu();if(b&&!P)presentStarted=Date.now();P=b;V().classList.toggle("cvp",b);S=null;M.clear();setCanvasPresentTools(false);if(!b)canvasInk?.detach();
  if(b){try{await V().requestFullscreen()}catch{}}else if(document.fullscreenElement===V())document.exitFullscreen().catch(()=>{});
  render();requestAnimationFrame(fit)}
const _sync=sync;sync=function(){_sync();const n=$("cvpn");if(n)n.textContent=`${cv.cur+1} / ${cv.pages.length}`};
addEventListener("fullscreenchange",()=>{if(P&&!document.fullscreenElement)present(false)});
addEventListener("resize",()=>{document.querySelectorAll("#cvribbon .cvdd[open]").forEach(d=>{d.open=false;d.querySelector(".cvlist")?.hidePopover?.()});if(!V().hidden&&stage())fit()});
addEventListener("keydown",e=>{if(V().hidden||document.querySelector("dialog[open]"))return;
  if(!P&&(e.ctrlKey||e.metaKey)&&e.code==="KeyS"){e.preventDefault();saveCanvasNow();return}
  if(P){if(e.key==="Escape")present(false);else if(["ArrowRight","PageDown"," "].includes(e.key)&&cv.cur<cv.pages.length-1){e.preventDefault();go(cv.cur+1)}else if(["ArrowLeft","PageUp"].includes(e.key)&&cv.cur>0)go(cv.cur-1);return}
  if((e.key==="Delete"||e.key==="Backspace")&&S&&!e.target.closest("input,textarea,select,[contenteditable=true]"))del();
  else if(e.key==="Escape"){closeMenu();if(S)pick(null)}
  else if((e.ctrlKey||e.metaKey)&&!e.target.closest("input,textarea,select,[contenteditable=true]")){
    const fn={KeyC:copy,KeyV:paste,KeyD:dup,KeyG:()=>grp(!e.shiftKey),KeyA:()=>setCanvasSelection(pg().filter(i=>!i.hide&&!i.lock).map(i=>i.id)),KeyZ:()=>historyStep(e.shiftKey),KeyY:()=>historyStep(true)}[e.code];if(fn){e.preventDefault();fn()}}});
const _d=draw;draw=()=>{_d();if(name===boardKey()&&!V().hidden&&stage()&&!stage().querySelector("[contenteditable=true]"))render()};
function copyFileCanvasPages(pages,file){
  return pages.map(page=>{const items=clonePageItems((page?.items||[]).filter(i=>i!=null));for(const it of items){if(it.t==="chart"&&it.spec&&!it.spec.src)it.spec.src={file,table:"",report:true};if(it.t==="kpi"&&it.source?.kind==="report"&&!it.source.file)it.source.file=file}return {...page,items}});
}
function reportPagesForCopy(visuals,file,size){
  const [W,H]=size,margin=Math.max(12,Math.min(40,Math.floor(Math.min(W,H)*.045)));
  return visuals.map(s=>({items:[{t:"chart",id:uid(),x:margin,y:margin,w:W-2*margin,h:H-2*margin,spec:reportCanvasSpec(s,file)}]}));
}
async function importCanvasPages(file){
  if(collab)return BIDialog.alert("ไม่สามารถนำหน้าจากไฟล์ส่วนตัวเข้าห้องร่วมกัน");
  if(!file)return BIDialog.alert("กรุณาเลือกไฟล์ต้นทาง");
  if(copyBusy)return;
  copyBusy=true;const target=name,targetDoc=cv,targetSeq=boardSeq;
  try{
    // A file's own page is not copied into itself by this command; instead
    // the file's report visuals are available as new presentation pages.
    const r=file===target?null:await cdb("readonly",o=>o.get(file));
    if(target!==name||targetDoc!==cv||targetSeq!==boardSeq)return;
    const stored=Array.isArray(r?.doc?.pages)?r.doc.pages:[],saved=stored.some(page=>Array.isArray(page?.items)&&page.items.some(i=>i!=null))?stored:[];
    const visuals=fileCharts(file),pages=saved.length?copyFileCanvasPages(saved,file):reportPagesForCopy(visuals,file,cv.size);
    if(!pages.length)return BIDialog.alert("ไฟล์นี้ยังไม่มีหน้า Canvas หรือกราฟ Report ให้คัดลอก");
    const caption=saved.length?"หน้า Canvas":"หน้าใหม่จากกราฟ Report (กราฟละ 1 หน้า)";
    if(!await BIDialog.confirm("คัดลอก "+pages.length+" "+caption+" จาก "+file+" มายังแดชบอร์ดนี้?",{title:"คัดลอกหน้า",confirmLabel:"คัดลอก"}))return;
    if(target!==name||targetDoc!==cv||targetSeq!==boardSeq)return;
    const first=cv.pages.length;cv.pages.push(...pages);go(first);
  }catch(e){BIDialog.alert("คัดลอกหน้าไม่สำเร็จ: "+e.message)}finally{copyBusy=false}
}
function buildCollabPayload(){
  const doc=normalizeCanvasDoc(JSON.parse(JSON.stringify(cv)),boardMode==="file"?current:""),names=new Set();
  for(const page of doc.pages)for(const it of page.items){
    if(it.t==="chart"){if(!it.spec.src)it.spec.src={file:current,table:"",report:true};if(it.spec.src.file)names.add(it.spec.src.file)}
    if(it.t==="kpi"&&it.source?.kind==="report")names.add(it.source.file||current);
    if(it.t==="slicer"&&it.slicer?.source?.file)names.add(it.slicer.source.file);
  }
  const files=sourceFiles().filter(f=>names.has(f.name)).map(f=>({name:f.name,rows:f.rows,model:f.model,specs:f.specs,filterScope:f.filterScope,search:f.search,dedupe:f.dedupe,filters:f.filters}));
  return {doc,files:JSON.parse(JSON.stringify(files))};
}
window.openProjectPresentationShare=initialMode=>{if(window.canvasProjectOwner)window.openPresentationShare({title:window.canvasProjectTitle,build:buildPresentationSnapshot,buildCollab:buildCollabPayload,projectId:window.canvasProjectId,beforeShare:window.flushProjectCollab,initialMode})};
window.openCollabCanvas=(doc,files)=>{
  collab=true;current="";raw=[];specs=[];cvFiles=files;name="collab";cv=normalizeCanvasDoc(doc);S=null;M.clear();resetHistory();
  $("welcome").hidden=true;$("app").hidden=false;$("report").hidden=true;$("canvasview").hidden=false;$("rgroups").hidden=true;
  // An authenticated owner is in the project workspace, not a guest-only editor.
  const owner=!!window.canvasProjectOwner;
  document.documentElement.classList.add("bi-collab");
  if(owner){document.documentElement.classList.add("bi-project-owner");try{sessionStorage.setItem("mini-bi-last-owner-canvas",JSON.stringify({id:window.canvasProjectId,user:localStorage.getItem("mbUser")||""}))}catch{}}
  if(!owner)document.documentElement.classList.add("bi-project-guest");
  $("tabs").hidden=false;
  for(const tab of $("tabs").children)tab.setAttribute("aria-pressed",String(tab.dataset.mobileLabel==="Canvas"));
  if(!stage())ui();render();window.mountProjectFiles?.(files);if(!owner)window.mountGuestWorkspace?.(files);
  if(window.canvasProjectOwner)try{const handoff=JSON.parse(sessionStorage.getItem("bi-project-table-handoff")||"null");if(handoff?.id===window.canvasProjectId&&handoff.user===(localStorage.getItem("mbUser")||"")){sessionStorage.removeItem("bi-project-table-handoff");setTimeout(()=>add({t:"chart",w:1140,h:580,spec:handoff.spec}),0)}}catch{}
};
window.collabFiles=()=>collab?cvFiles:[];
window.selectCanvasProjectFile=name=>{if(!collab||!selTable)return;const value=tableKey(name,"");if([...selTable.options].some(o=>o.value===value)){selTable.value=value;selTable.title=name;selTable.dispatchEvent(new Event("change"))}};
window.collabSetFiles=files=>{if(collab){cvFiles=files;if(stage())render();window.projectCanvasFilesUpdated?.(files);window.guestWorkspaceFilesUpdated?.(files)}};
window.collabPage=()=>collab?cv.cur:0;
window.collabDoc=()=>collab?JSON.parse(JSON.stringify({...cv,cur:0})):null;
window.collabApply=doc=>{if(!collab)return;const page=cv.cur;cv=normalizeCanvasDoc({...doc,cur:page});const ids=new Set(pg().map(it=>it.id));for(const id of M)if(!ids.has(id))M.delete(id);if(!ids.has(S))S=null;resetHistory();render()};
window.collabBusy=()=>!!document.querySelector("dialog[open],[contenteditable=true]");
window.collabClear=()=>{if(!collab)return;window.clearGuestWorkspace?.();cv=blank();cvFiles=[];S=null;M.clear();resetHistory();$("app").hidden=true;for(const d of document.querySelectorAll("dialog[open]"))d.close();stage()?.replaceChildren()};
window.showCanvas=async()=>{
  if(collab)return;
  const key=boardKey(),seq=++boardSeq;try{await window.flushCanvas()}catch(e){BIDialog.alert("บันทึก Canvas ในเครื่องไม่สำเร็จ กรุณาลองใหม่");return}const files=await cvFileRecords();const record=name!==key?await cdb("readonly",o=>o.get(key)).catch(()=>null):null;if(seq!==boardSeq)return;
  cvFiles=files;if(name!==key){name=key;cv=normalizeCanvasDoc(record?.doc,boardMode==="file"?key:"");S=null;M.clear();resetHistory()}
  if(!stage())ui();render();if(pending){const spec=pending;pending=null;add({t:"chart",w:1140,h:580,spec})}};

let pending=null;
window.cvSendTable=spec=>{if(window.biGuestWorkspace){if(!sourceFiles().some(f=>f.name===spec.src?.file&&(!spec.src.table||Object.hasOwn(f.model?.t||{},spec.src.table))))return BIDialog.alert("ไม่พบตารางต้นทางในโปรเจกต์ที่แชร์");window.openGuestWorkspaceView?.("canvas");add({t:"chart",w:1140,h:580,spec});return}if(window.biProjectWorkspace)return window.workspaceSendTable?.(spec);pending=spec;openView("canvasview")};
})();

