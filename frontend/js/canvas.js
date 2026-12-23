(()=>{
const SZ=[[1280,720,"16:9 (1280×720)"],[1024,768,"4:3 (1024×768)"],[800,800,"1:1 (800×800)"],[720,1280,"9:16 (720×1280)"]],
 blank=()=>({size:[1280,720],bg:"#ffffff",pages:[{items:[]}],cur:0}),uid=()=>Math.random().toString(36).slice(2,9),
 PAL=["#118DFF","#12239E","#E66C37","#6B007B","#E044A7","#744EC2","#D9B300","#D64550","#01B8AA","#374649","#FD625E","#F2C80F"];
const M=new Set();let LY=false;
let cv=blank(),name="",S=null,K=1,P=false,T,dirty=false,selChart,fi;
const V=()=>$("canvasview"),stage=()=>$("cvstage"),pg=()=>cv.pages[cv.cur].items,cur=()=>pg().find(i=>i.id===S);
const cdb=async(m,f)=>{const d=await db;return new Promise((ok,no)=>{const t=d.transaction("canvas",m),q=f(t.objectStore("canvas"));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
const put=()=>{clearTimeout(T);if(!dirty||!name)return;dirty=false;cdb("readwrite",o=>o.put({name,doc:cv})).catch(()=>{})};
const save=()=>{dirty=true;clearTimeout(T);T=setTimeout(put,400)};
window.cdel=n=>{if(n===name){name="";dirty=false;clearTimeout(T)}return cdb("readwrite",o=>o.delete(n)).catch(()=>{})};
const autoName=s=>s.type==="rawtable"?"ตารางข้อมูล":`${s.agg==="count"?"จำนวนแถว":s.y}${s.type==="card"?"":" ตาม "+s.x}`;
const cvDefaults=(rows,meta={})=>{const names=schemaColumns(rows),y=names.find(c=>columnMetadata(c,rows,meta).dataType==="numeric"),x=names.find(c=>c!==y)||names[0];return {x,y:y||x,agg:recommendedAgg(y||x,rows,meta),title:""}};
function mkChart(c,spec,host){
  let s=spec;
  c.dataset.agg=s.agg;
  if(!cols.includes(s.x)||(!cols.includes(s.y)&&!model.m[s.y])){host.textContent="กราฟนี้ใช้คอลัมน์ที่ไม่มีในไฟล์นี้";return null}
  try{
    const {labels,sets,actual,mode,warning}=displayData(data(s),s),negative=[...sets,...actual].some(g=>g.data.some(v=>typeof v==="number"&&v<0));
    c.dataset.displayMode=mode;
    if(warning&&sets.every(g=>g.data.every(v=>v===null))){host.textContent=warning;return null}
    const pie=["pie","doughnut","polarArea"].includes(s.type),color={green:"#01B8AA",blue:"#118DFF",purple:"#744EC2",orange:"#E66C37"}[s.color||"green"],
      type=[...HB,...ST,"bar"].includes(s.type)?"bar":s.type==="area"?"line":s.type,soft=s.type==="area"||s.type==="radar";
    if(pie&&negative){host.textContent="กราฟวงกลมไม่รองรับค่าติดลบ กรุณาใช้กราฟแท่ง";return null}
    return new Chart(c,{type,data:{labels,datasets:sets.map((g,k)=>{const col=g.name===null?color:PAL[k%12];
        return {label:g.name===null?(s.title||autoName(s)):g.name||"(ว่าง)",data:pie&&negative?g.data.map(()=>null):g.data,...(pie?{backgroundColor:labels.map((_,i)=>PAL[i%12]),borderColor:"#fff"}:{backgroundColor:soft?col+"55":col,borderColor:col,fill:soft,tension:.3})}}).concat(refLines(s,sets,labels))},
      options:{maintainAspectRatio:false,color:"#444",borderColor:"#e1dfdd",onClick:(e,hit)=>{if(P&&hit.length){if(hit[0].datasetIndex>=sets.length)return;const v=labels[hit[0].index];if(v!==undefined)setTimeout(()=>{if(P&&c.isConnected&&toggleChartPoint(spec,v)){save();render()} })}},
        indexAxis:HB.includes(s.type)?"y":"x",scales:chartScales(s,mode),plugins:{legend:{display:pie||sets[0].name!==null},subtitle:{display:!!(seriesWarning(s,data(s))||warning),text:seriesWarning(s,data(s))||warning},tooltip:percentTooltip(mode,actual,s)}}});
  }catch(e){host.textContent="วาดกราฟไม่ได้: "+e.message;return null}
}
/* กราฟบนกระดาษ: พื้นหลัง ไฮไลท์แท่ง และรายละเอียดเมื่อชี้ */
Chart.register({id:"cvHover",
  beforeUpdate(ch){if(!ch.canvas.closest("#cvstage")||ch.config.type!=="bar")return;
    ch.canvas.style.pointerEvents="auto";ch.data.datasets.forEach(d=>{if(d.type&&d.type!=="bar")return;d.hoverBackgroundColor="#F2C80F";d.hoverBorderColor="#252423";d.hoverBorderWidth=2});
    const fmt=v=>v.toLocaleString("th-TH",{maximumFractionDigits:2}),t=ch.options.plugins.tooltip;
    t.callbacks.afterBody=items=>{const i=items[0];if(!i)return[];
      const all=i.dataset.data.filter(Number.isFinite),v=i.raw;if(!all.length||!Number.isFinite(v))return[];
      const sum=sumFinite(all),diff=v-sum/all.length,pct=ch.canvas.dataset.displayMode&&ch.canvas.dataset.displayMode!=="actual",out=["อันดับ "+(all.filter(x=>x>v).length+1)+" จาก "+all.length,(diff<0?"ต่ำกว่า":"สูงกว่า")+"ค่าเฉลี่ย "+fmt(Math.abs(diff))+(pct?" จุดเปอร์เซ็นต์":"")];
      if((!ch.canvas.dataset.displayMode||ch.canvas.dataset.displayMode==="actual")&&["sum","count"].includes(ch.canvas.dataset.agg)&&sum>0&&all.every(x=>x>=0))out.push("สัดส่วน "+fmt(v*100/sum)+"% ของทั้งหมด");
      return out}},
  beforeDraw(ch){if(!ch.canvas.closest("#cvstage"))return;const x=ch.ctx;x.save();x.globalCompositeOperation="destination-over";x.fillStyle="#f3f8fa";x.fillRect(0,0,ch.width,ch.height);x.restore()}
});
const geo=(d,it)=>{const s=d.style;s.left=it.x+"px";s.top=it.y+"px";s.width=it.w+"px";it.t==="text"?s.minHeight=it.h+"px":s.height=it.h+"px";
  const v=d.querySelector("svg");if(v){const y1=it.flip?it.h:0,y2=it.flip?0:it.h;v.setAttribute("width",it.w);v.setAttribute("height",Math.max(it.h,1));
    v.querySelectorAll("line").forEach(l=>{l.setAttribute("x1",0);l.setAttribute("x2",it.w);l.setAttribute("y1",y1);l.setAttribute("y2",y2)})}};
const handles=(d,it)=>(it.t==="line"||it.t==="arrow"?["nw","se"]:["nw","ne","sw","se"]).forEach(k=>{
  const g=el("div",{className:"h "+k}),line=it.t==="line"||it.t==="arrow";
  g.onpointerdown=e=>{e.stopPropagation();e.preventDefault();g.setPointerCapture(e.pointerId);
    const sx=e.clientX,sy=e.clientY,o={x:it.x,y:it.y,w:it.w,h:it.h},ar=o.w/(o.h||1),mh=line?0:12;
    g.onpointermove=m=>{const dx=(m.clientX-sx)/K,dy=(m.clientY-sy)/K;let w,h,x=o.x,y=o.y;
      if(k.includes("e"))w=Math.max(12,o.w+dx);else{w=Math.max(12,o.w-dx);x=o.x+o.w-w}
      if(it.t==="image")h=w/ar;else if(k.includes("s"))h=Math.max(mh,o.h+dy);else h=Math.max(mh,o.h-dy);
      if(!k.includes("s"))y=o.y+o.h-h;
      Object.assign(it,{x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h)});geo(d,it)};
    g.onpointerup=g.onpointercancel=()=>{g.onpointermove=g.onpointerup=g.onpointercancel=null;if(it.t==="chart"&&it.spec.type==="card")upd(it);save()}};
  d.append(g)});
const down=(e,it,d)=>{
  if(P||e.button>0||e.target.closest(".h")||d.querySelector("[contenteditable=true]"))return;
  e.preventDefault();if(e.ctrlKey||e.metaKey||e.shiftKey){toggle(it);return}
  if(M.has(it.id)){S=it.id;mark()}else pick(it.id);
  if(it.lock)return;d.setPointerCapture(e.pointerId);
  const sx=e.clientX,sy=e.clientY,move=pg().filter(i=>M.has(i.id)&&!i.lock).map(i=>[i,i.x,i.y]);
  d.onpointermove=m=>{for(const [i,x,y] of move){i.x=Math.round(x+(m.clientX-sx)/K);i.y=Math.round(y+(m.clientY-sy)/K);const n=stage().querySelector(`[data-id="${i.id}"]`);if(n)geo(n,i)}};
  d.onpointerup=d.onpointercancel=()=>{d.onpointermove=d.onpointerup=d.onpointercancel=null;save()}};
const edit=(d,it)=>{const t=d.querySelector(".tx");d.querySelectorAll(".h").forEach(x=>x.remove());t.contentEditable="true";t.focus();getSelection().selectAllChildren(t);
  t.onkeydown=e=>{if(e.key==="Escape")t.blur();e.stopPropagation()};
  t.onblur=()=>{t.contentEditable="false";it.text=t.innerText;save();upd(it)}};
function mk(it){
  const d=el("div",{className:"cvi "+it.t}),s=d.style;d.dataset.id=it.id;s.opacity=it.op??1;
  if(it.t==="text"){const t=el("div",{className:"tx",textContent:it.text});Object.assign(t.style,{fontFamily:cvFont(it.ff),fontSize:(it.fs||8)+"px",color:it.color,fontWeight:it.bold?700:400,fontStyle:it.italic?"italic":"normal",textDecoration:[it.under&&"underline",it.strike&&"line-through"].filter(Boolean).join(" ")||"none",textAlign:it.align,whiteSpace:"pre-wrap",wordBreak:"break-word",lineHeight:it.lh||1.3,letterSpacing:(it.ls||0)+"px",background:it.back||"transparent"});d.append(t)}
  else if(it.t==="rect"||it.t==="ellipse"){s.background=it.nofill?"transparent":it.fill;s.border=`${it.sw}px solid ${it.stroke}`;s.borderRadius=it.t==="ellipse"?"50%":(it.r||0)+"px"}
  else if(it.t==="poly"){const f=el("div");f.style.cssText="width:100%;height:100%";f.style.background=it.fill;f.style.clipPath=`polygon(${SHAPES[it.shape]})`;d.append(f)}
  else if(it.t==="line"||it.t==="arrow"){const a=it.t==="arrow";
    d.innerHTML=`<svg style="position:absolute;left:0;top:0;overflow:visible">${a?`<defs><marker id="m${it.id}" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto"><path d="M0,0L4,2L0,4z" fill="${it.stroke}"/></marker></defs>`:""}<line stroke="${it.stroke}" stroke-width="${it.sw}" stroke-linecap="round"${a?` marker-end="url(#m${it.id})"`:""}/><line stroke="transparent" stroke-width="${Math.max(16,it.sw)}"/></svg>`}
  else if(it.t==="image"){const i=el("img",{src:it.src,draggable:false});i.style.cssText="width:100%;height:100%;display:block;pointer-events:none";d.append(i)}
  else{const b=el("div",{className:"cvb"}),c=el("canvas");b.append(c);const h=el("div",{className:"cvt",textContent:it.spec.title||autoName(it.spec)});Object.assign(h.style,{fontFamily:cvFont(it.ff),fontSize:(it.tfs||14)+"px",color:it.tc||""});d.style.fontFamily=cvFont(it.ff);d.append(h,b);
    d._go=it.spec.src?async()=>{try{d._ch=await cvDraw(it,b)}catch(e){b.textContent="วาดกราฟไม่ได้: "+e.message}}:()=>{d._ch=mkChart(c,it.spec,b)}}
  geo(d,it);if(it.hide)s.display="none";if(M.has(it.id)&&!P)d.classList.add("msel");d.onpointerdown=e=>down(e,it,d);d.ondblclick=()=>{if(it.t==="text"&&!P)edit(d,it)};
  d.oncontextmenu=e=>{if(P||d.querySelector("[contenteditable=true]"))return;e.preventDefault();e.stopPropagation();pick(it.id);menu(e.clientX,e.clientY,true)};
  if(it.id===S&&!P){d.classList.add("sel");if(!it.lock)handles(d,it)}
  return d}
function upd(it){const o=stage().querySelector(`[data-id="${it.id}"]`);if(!o)return;o._ch?.destroy();const n=mk(it);o.replaceWith(n);n._go?.()}
function pick(id){M.clear();const t=pg().find(i=>i.id===id);if(t)mates(t).forEach(i=>M.add(i));
  stage().querySelectorAll(".cvi.sel").forEach(x=>{x.classList.remove("sel");x.querySelectorAll(".h").forEach(h=>h.remove())});S=id;
  const it=cur(),n=it&&stage().querySelector(`[data-id="${id}"]`);if(n){n.classList.add("sel");if(!it.lock)handles(n,it)}mark()}
function fit(){const [W,H]=cv.size,aw=P?innerWidth:V().clientWidth-26;K=P?Math.min(aw/W,innerHeight/H):Math.min(1,aw/W);
  const z=$("cvsizer");z.style.width=W*K+"px";z.style.height=H*K+"px";stage().style.cssText=`width:${W}px;height:${H}px;transform:scale(${K});background:${cv.bg}`}
function render(){const st=stage();st.querySelectorAll(".chart").forEach(c=>c._ch?.destroy());st.replaceChildren(...pg().map(i=>mk(i)));st.querySelectorAll(".chart").forEach(c=>c._go?.());fit();sync()}
const go=i=>{cv.cur=i;S=null;M.clear();save();render()};
const add=it=>{M.clear();const n=pg().length%8*30;Object.assign(it,{id:uid(),x:60+n,y:60+n});pg().push(it);S=it.id;save();render()};
const order=f=>{const it=cur();pg().splice(pg().indexOf(it),1);f?pg().push(it):pg().unshift(it);save();render()};
const del=()=>{const it=cur(),ids=M.size?M:new Set(it?[it.id]:[]);const keep=pg().filter(i=>!ids.has(i.id)||i.lock);if(keep.length===pg().length)return;cv.pages[cv.cur].items=keep;M.clear();S=null;save();render()};
const mates=t=>t.g?pg().filter(i=>i.g===t.g).map(i=>i.id):[t.id];
function mark(){stage().querySelectorAll(".cvi").forEach(n=>n.classList.toggle("msel",M.has(n.dataset.id)));sync()}
function toggle(it){const ids=mates(it),on=M.has(it.id);ids.forEach(i=>on?M.delete(i):M.add(i));S=on?[...M].pop()||null:it.id;render()}
function grp(on){const sel=pg().filter(i=>M.has(i.id));if(!sel.length||(on&&sel.length<2))return;const g=uid();
  if(on){const at=pg().indexOf(sel[sel.length-1])-sel.length+1,rest=pg().filter(i=>!M.has(i.id));sel.forEach(i=>i.g=g);rest.splice(at,0,...sel);cv.pages[cv.cur].items=rest}else sel.forEach(i=>delete i.g);
  save();render()}
function shift(dir){const a=pg(),sel=a.filter(i=>M.has(i.id));if(!sel.length)return;const rest=a.filter(i=>!M.has(i.id));let at=a.indexOf(sel[0])+dir;at=Math.max(0,Math.min(rest.length,at));
  const n=rest[dir>0?at-1:at];if(n?.g){const m=rest.filter(i=>i.g===n.g);at=dir>0?rest.indexOf(m[m.length-1])+1:rest.indexOf(m[0])}
  rest.splice(at,0,...sel);cv.pages[cv.cur].items=rest;save();render()}
const label=i=>i.name||(i.t==="text"?"ข้อความ: "+(i.text||"").slice(0,24):i.t==="chart"?"กราฟ: "+(i.spec.title||autoName(i.spec)):i.t==="image"?"รูปภาพ":i.t==="line"?"เส้น":i.t==="arrow"?"ลูกศร":"รูปร่าง");
function layers(){const p=$("cvlayers");if(!p)return;p.hidden=!LY||P;if(p.hidden)return;
  const b=(text,title,fn)=>el("button",{textContent:text,title,onclick:fn});
  const head=el("div",{className:"lyhead"});head.append(el("strong",{textContent:"เลเยอร์ (หน้าปัจจุบัน)"}),b("✕","ปิด",()=>{LY=false;layers()}));
  const tools=el("div",{className:"lytools"});tools.append(b("รวมกลุ่ม","เลือกตั้งแต่ 2 ชิ้น",()=>grp(true)),b("แยกกลุ่ม","แยกกลุ่มที่เลือก",()=>grp(false)),b("↑","เลื่อนขึ้น",()=>shift(1)),b("↓","เลื่อนลง",()=>shift(-1)));
  const rows=[];let last,n=0;const nums={};pg().forEach(i=>{if(i.g&&!nums[i.g])nums[i.g]=++n});
  [...pg()].reverse().forEach(i=>{
    if(i.g&&i.g!==last)rows.push(b("▾ กลุ่ม "+nums[i.g],"เลือกทั้งกลุ่ม",()=>{pick(i.id);render()}));last=i.g;
    const r=el("div",{className:"lyrow"+(M.has(i.id)?" on":"")+(i.g?" child":"")}),c=el("input",{type:"checkbox",checked:M.has(i.id),ariaLabel:"เลือก "+label(i)});
    c.onchange=()=>toggle(i);
    const t=el("span",{textContent:label(i),title:"ดับเบิลคลิกเพื่อเปลี่ยนชื่อ",onclick:()=>{if(S!==i.id){pick(i.id);render()}},ondblclick:()=>{const q=el("input",{value:label(i)});q.onkeydown=e=>{e.stopPropagation();if(e.key==="Enter")q.blur()};q.onblur=()=>{i.name=q.value.trim();save();layers()};t.replaceWith(q);q.focus()}});
    r.append(c,t,b(i.hide?"🚫":"👁",i.hide?"แสดง":"ซ่อน",()=>{i.hide=!i.hide;save();render()}),b(i.lock?"🔒":"🔓",i.lock?"ปลดล็อก":"ล็อก",()=>{i.lock=!i.lock;save();render()}));rows.push(r)});
  p.replaceChildren(head,tools,...rows)}

function sync(){
  layers();
  if(!selChart)return;
  const priorChart=selChart.value;selChart.replaceChildren(...specs.map(s=>el("option",{value:s.chartId,textContent:s.title||autoName(s)})));if(chartConfigs.has(priorChart))selChart.value=priorChart;else if(chartConfigs.has(selectedChartId))selChart.value=selectedChartId;
  $("cvsize").value=SZ.findIndex(z=>z[0]===cv.size[0]&&z[1]===cv.size[1]);$("cvbg").value=cv.bg;$("cvclr").hidden=!pg().some(i=>i.t==="chart"&&chartPointFilter(i.spec));
  const q=$("cvpages");q.replaceChildren("หน้า ",...cv.pages.map((_,i)=>{const b=btn(i+1,()=>go(i));b.setAttribute("aria-pressed",i===cv.cur);return b}),
    btn("+",()=>{cv.pages.push({items:[]});go(cv.pages.length-1)}));
  const p=$("cvprops"),it=cur();p.replaceChildren();
  if(!it){p.textContent="คลิกวัตถุเพื่อปรับรูปแบบ · คลิกขวาเพื่อจัดเลเยอร์ · ดับเบิลคลิกข้อความเพื่อพิมพ์";return}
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
  if(it.t==="chart"){const s=it.spec,re=(k,v)=>{s[k]=v;upd(it);save();sync()};
    const t=el("input",{type:"text",value:s.title||"",placeholder:autoName(s)});t.onchange=()=>re("title",t.value);L("ชื่อกราฟ",t);font();
    L("ขนาดชื่อ",inp("tfs","number",{min:8,max:80}));L("สีชื่อ",inp("tc","color"));
    if(s.type==="rawtable"){L("แถวต่อหน้า",choose([5,10,15,25,50,75,100].map(n=>[n,n]),s.rows,v=>{s.page=0;re("rows",+v)}));
      const pn=el("input",{type:"number",min:1,value:(s.page||0)+1});pn.onchange=()=>re("page",Math.max(0,(+pn.value||1)-1));L("หน้าข้อมูล",pn);
      L("ขนาดอักษร",choose([9,11,13,15,18,22].map(n=>[n,n]),s.fs||13,v=>re("fs",+v)))}
    else if(s.src){L("ชนิด",choose(CV_TYPES,s.type,v=>re("type",v)));
      const col=el("input",{type:"color",value:s.hex||"#118dff"});col.onchange=()=>re("hex",col.value);L("สีกราฟ",col);
      const box=el("span");box.style.display="contents";p.append(box);
      cvSources().then(all=>{const src=all.find(x=>x.file===s.src.file&&x.table===s.src.table);if(!src||!box.isConnected)return;
        const names=schemaColumns(src.rows).map(c=>[c,c]),add=(t,n)=>{const l=el("label",{textContent:t+" "});l.append(n);box.append(l)};
        add("ตาราง",choose(all.map((x,i)=>[i,x.label]),all.indexOf(src),v=>{const x=all[v];it.spec={...s,...cvDefaults(x.rows,x.meta),type:s.type,src:{file:x.file,table:x.table}};upd(it);save();sync()}));
        add("แกน X",choose(names,s.x,v=>re("x",v)));add("ค่า",choose(names,s.y,v=>{changeVisualMetric(s,v,src.rows,src.meta||{});upd(it);save();sync()}));add("คำนวณ",choose(CV_AGG,s.agg,v=>re("agg",v)))})}
    else{
      L("ชนิด",choose(TYPES.map(([v,n])=>[v,n]),s.type,v=>re("type",v)));
      L("แยกตาม",choose([["","ไม่แยก"],...cols.filter(c=>vis(c)||c===s.series).map(c=>[c,c])],s.series||"",v=>re("series",v)));
      const msg=seriesWarning(s,data(s));if(msg)p.append(el("span",{textContent:msg,role:"status"}));
      if(!isStack100(s))L("แสดงค่าเป็น",choose(displayModes,displayMode(s),v=>re("displayMode",v)));
    }}
  if(["rect","ellipse","line","arrow"].includes(it.t)){
    if(it.t==="rect"||it.t==="ellipse"){L("พื้น",inp("fill","color"));const nf=el("input",{type:"checkbox",checked:!!it.nofill});nf.onchange=()=>set("nofill",nf.checked);L("ไม่เติมสี",nf)}
    L("ขอบ",inp("stroke","color"));L("หนา",inp("sw","number",{min:0,max:40}));
    if(it.t==="line"||it.t==="arrow")p.append(btn("พลิกเส้น",()=>set("flip",!it.flip)))}
  if(it.t==="poly")L("สีพื้น",inp("fill","color"));
  L("โปร่งใส",inp("op","range",{min:.05,max:1,step:.05}));}
let clip=null,tab="แทรก";
const SHAPES={triangle:"50% 0,100% 100%,0 100%",diamond:"50% 0,100% 50%,50% 100%,0 50%",pentagon:"50% 0,100% 38%,82% 100%,18% 100%,0 38%",hexagon:"25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%",
  star:"50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%",block:"0 25%,60% 25%,60% 0,100% 50%,60% 100%,60% 75%,0 75%"};
const copy=()=>{const it=cur();if(it)clip=JSON.stringify(it)};
const paste=()=>{if(!clip)return;const it=JSON.parse(clip);delete it.g;if(it.spec)delete it.spec.pointFilter;M.clear();Object.assign(it,{id:uid(),x:it.x+20,y:it.y+20});clip=JSON.stringify(it);pg().push(it);S=it.id;save();render()};
const dup=()=>{copy();paste()};
const step=n=>{const a=pg(),i=a.indexOf(cur()),j=i+n;if(i<0||j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];save();render()};
const closeMenu=()=>$("cvmenu")?.remove();
function menu(x,y,onItem){
  closeMenu();const m=el("div",{id:"cvmenu"});m.setAttribute("role","menu");
  const add=(text,fn,off)=>{const b=btn(text,()=>{closeMenu();fn()});b.disabled=!!off;m.append(b)},line=()=>m.append(el("hr"));
  if(onItem){const i=pg().indexOf(cur()),last=pg().length-1;
    add("นำมาไว้หน้าสุด",()=>order(1),i===last);add("เลื่อนขึ้น 1 ชั้น",()=>step(1),i===last);add("เลื่อนลง 1 ชั้น",()=>step(-1),i===0);add("ส่งไปไว้หลังสุด",()=>order(0),i===0);line();
    add("คัดลอก",copy);add("ทำสำเนาวัตถุ",dup);add("วาง",paste,!clip);line();add("ลบ",del)}
  else add("วาง",paste,!clip);
  V().append(m);m.style.left=Math.min(x,innerWidth-m.offsetWidth-8)+"px";m.style.top=Math.min(y,innerHeight-m.offsetHeight-8)+"px";
}
addEventListener("pointerdown",e=>{if(!e.target.closest("#cvmenu"))closeMenu();document.querySelectorAll(".cvdd[open]").forEach(d=>{if(!d.contains(e.target))d.open=false})},true);
addEventListener("scroll",closeMenu,true);
function ui(){
  const v=V(),ribbon=el("div",{id:"cvribbon"}),tabs=el("div",{className:"cvtabs"}),body=el("div",{className:"cvbody"}),panels={};
  const show=n=>{tab=n;for(const k in panels)panels[k].hidden=k!==n;tabs.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b.textContent===n))};
  const panel=n=>{tabs.append(btn(n,()=>show(n)));const d=el("div",{className:"cvpanel"});panels[n]=d;body.append(d);return d};
  const group=(p,cap,...kids)=>{const g=el("div",{className:"cvgrp"}),r=el("div",{className:"cvrow"});r.append(...kids);g.append(r,el("small",{textContent:cap}));p.append(g)};
  const drop=(label,items,cls="")=>{const d=el("details",{className:"cvdd "+cls}),list=el("div",{className:"cvlist"});
    for(const [t,fn] of items)list.append(btn(t,()=>{d.open=false;fn()}));d.append(el("summary",{textContent:label+" ▾"}),list);return d};
  const home=panel("หน้าแรก"),ins=panel("แทรก"),des=panel("ออกแบบ"),view=panel("มุมมอง");
  group(home,"คลิปบอร์ด",btn("วาง",paste),btn("คัดลอก",copy),btn("ทำสำเนาวัตถุ",dup),btn("ลบ",del));
  group(home,"หน้า",btn("หน้าใหม่",()=>{cv.pages.push({items:[]});go(cv.pages.length-1)}),
    btn("ทำสำเนาหน้า",()=>{cv.pages.splice(cv.cur+1,0,{items:JSON.parse(JSON.stringify(pg()),(k,x)=>k==="id"?uid():x)});go(cv.cur+1)}),
    btn("ลบหน้า",()=>{if(cv.pages.length>1&&confirm("ลบหน้านี้?")){cv.pages.splice(cv.cur,1);go(Math.min(cv.cur,cv.pages.length-1))}}));

  const text=(t,fs,bold,w)=>add({t:"text",w,h:Math.round(fs*1.4),text:t,fs,color:"#252423",bold,align:"left",ff:"Sarabun"});
  group(ins,"ข้อความ",drop("กล่องข้อความ",[["หัวเรื่อง",()=>text("เพิ่มหัวเรื่อง",56,true,640)],["หัวข้อย่อย",()=>text("เพิ่มหัวข้อย่อย",32,true,460)],["เนื้อหา",()=>text("เพิ่มข้อความเนื้อหา",18,false,360)]]));

  const box=(extra)=>add({t:"rect",w:240,h:140,fill:"#118dff",stroke:"#0b5cad",sw:0,op:1,...extra});
  const poly=shape=>add({t:"poly",shape,w:180,h:160,fill:"#118dff",op:1});
  const line=t=>add({t,w:240,h:0,stroke:"#252423",sw:4,op:1});
  fi=el("input",{type:"file",accept:"image/*",hidden:true});
  fi.onchange=()=>{const f=fi.files[0];fi.value="";if(!f)return;const u=URL.createObjectURL(f),im=new Image();
    im.onerror=()=>{URL.revokeObjectURL(u);alert("เปิดรูปนี้ไม่ได้")};
    im.onload=()=>{const k=Math.min(1,1600/Math.max(im.width,im.height)),c=el("canvas",{width:Math.round(im.width*k),height:Math.round(im.height*k)});
      c.getContext("2d").drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);const w=Math.min(480,c.width);
      add({t:"image",w,h:Math.round(w*c.height/c.width),src:c.toDataURL(f.type==="image/jpeg"?"image/jpeg":"image/png",.85)})};im.src=u};
  group(ins,"ภาพประกอบ",btn("รูปภาพ",()=>fi.click()),drop("รูปร่าง",[["▭ สี่เหลี่ยม",()=>box()],["▢ มุมมน",()=>box({r:24})],["○ วงกลม",()=>add({t:"ellipse",w:160,h:160,fill:"#e66c37",stroke:"#a8401a",sw:0,op:1})],
    ["△ สามเหลี่ยม",()=>poly("triangle")],["◇ ข้าวหลามตัด",()=>poly("diamond")],["⬠ ห้าเหลี่ยม",()=>poly("pentagon")],["⬡ หกเหลี่ยม",()=>poly("hexagon")],["☆ ดาว",()=>poly("star")],["➡ ลูกศรทึบ",()=>poly("block")],
    ["╱ เส้น",()=>line("line")],["→ เส้นลูกศร",()=>line("arrow")],["▬ แถบไฮไลต์",()=>box({w:300,h:32,fill:"#f2c811",stroke:"#f2c811",op:.5})]],"cvgrid"));

  selChart=el("select",{ariaLabel:"เลือกกราฟจาก Report"});
  const as=el("select",{ariaLabel:"ชนิดกราฟบนแคนวาส"});as.append(el("option",{value:"",textContent:"ชนิดเดิมจาก Report"}),...TYPES.map(([x,n])=>el("option",{value:x,textContent:n})));
  group(ins,"กราฟจาก Report",selChart,as,btn("วางกราฟ",()=>{const s=chartConfigs.get(selChart.value);if(!s)return;const spec=cloneChartConfig(s);delete spec.chartId;delete spec.pos;delete spec.z;delete spec.pointFilter;if(as.value)spec.type=as.value;add({t:"chart",w:560,h:340,spec})}));
  const newChart=async type=>{const all=await cvSources();if(!all.length)return alert("ยังไม่มีตาราง");const x=all[0];add({t:"chart",w:560,h:340,spec:{...cvDefaults(x.rows,x.meta),type,src:{file:x.file,table:x.table}}})};
  group(ins,"กราฟใหม่ (เลือกตารางได้)",drop("สร้างกราฟ",CV_TYPES.map(([x,n])=>[n,()=>newChart(x)]),"cvgrid"));

  const sz=el("select",{id:"cvsize",ariaLabel:"ขนาดหน้า"});sz.append(...SZ.map((z,i)=>el("option",{value:i,textContent:z[2]})));
  sz.onchange=()=>{cv.size=[SZ[sz.value][0],SZ[sz.value][1]];save();fit()};
  const bg=el("input",{id:"cvbg",type:"color",ariaLabel:"สีพื้นหลังหน้า"});bg.oninput=()=>{cv.bg=bg.value;save();fit()};
  group(des,"ขนาดหน้า",sz);group(des,"สีพื้นหลัง",bg);
  group(view,"เลเยอร์",btn("หน้าต่างเลเยอร์",()=>{LY=!LY;layers()}));
  group(view,"นำเสนอ",btn("▶ พรีเซนต์",()=>present(true)));
  ribbon.append(tabs,body,el("div",{id:"cvprops",className:"bar"}));

  const nav=el("div",{id:"cvnav"});nav.append(btn("‹",()=>cv.cur>0&&go(cv.cur-1)),el("span",{id:"cvpn"}),btn("›",()=>cv.cur<cv.pages.length-1&&go(cv.cur+1)),
    Object.assign(btn("ล้างตัวกรอง",()=>{for(const i of pg())if(i.t==="chart")delete i.spec.pointFilter;save();render()}),{id:"cvclr"}),btn("✕ ออก",()=>present(false)));
  const w=el("div",{id:"cvwrap"}),z=el("div",{id:"cvsizer"}),st=el("div",{id:"cvstage"});V().querySelector("#cvlayers")?.remove();document.body.append(...($("cvlayers")?[]:[el("aside",{id:"cvlayers",hidden:true})]));st.onpointerdown=e=>{if(e.target===st&&!P)pick(null)};
  w.oncontextmenu=e=>{if(P)return;e.preventDefault();pick(null);menu(e.clientX,e.clientY,false)};z.append(st);w.append(z);
  v.replaceChildren(ribbon,w,el("div",{id:"cvpages",className:"bar"}),nav,fi);show(tab)}
async function present(b){closeMenu();P=b;V().classList.toggle("cvp",b);S=null;
  if(b){try{await document.documentElement.requestFullscreen()}catch{}}else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  render();$("cvpn").textContent=""}
const _sync=sync;sync=function(){_sync();const n=$("cvpn");if(n)n.textContent=`${cv.cur+1} / ${cv.pages.length}`};
addEventListener("fullscreenchange",()=>{if(P&&!document.fullscreenElement)present(false)});
addEventListener("resize",()=>{if(!V().hidden&&stage())fit()});
addEventListener("keydown",e=>{if(V().hidden)return;
  if(P){if(e.key==="Escape")present(false);else if(["ArrowRight","PageDown"," "].includes(e.key)&&cv.cur<cv.pages.length-1){e.preventDefault();go(cv.cur+1)}else if(["ArrowLeft","PageUp"].includes(e.key)&&cv.cur>0)go(cv.cur-1);return}
  if((e.key==="Delete"||e.key==="Backspace")&&S&&!e.target.closest("input,textarea,select,[contenteditable=true]"))del();
  else if(e.key==="Escape"){closeMenu();if(S)pick(null)}
  else if((e.ctrlKey||e.metaKey)&&!e.target.closest("input,textarea,select,[contenteditable=true]")){
    const fn={KeyC:copy,KeyV:paste,KeyD:dup}[e.code];if(fn){e.preventDefault();fn()}}});
const _d=draw;draw=()=>{_d();if(!V().hidden&&stage()&&!stage().querySelector("[contenteditable=true]"))render()};
window.showCanvas=async()=>{
  if(name!==current){put();name=current;const r=await cdb("readonly",o=>o.get(current)).catch(()=>null);cv=r?.doc||blank();cv.cur=Math.min(cv.cur||0,cv.pages.length-1);S=null}
  if(!stage())ui();render();if(pending){const spec=pending;pending=null;add({t:"chart",w:1140,h:580,spec})}};
let pending=null;
window.cvSendTable=spec=>{pending=spec;openView("canvasview")};
})();
