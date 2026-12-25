let model={m:{},c:{},t:{},r:[],h:[],d:[]};
const vis=c=>!model.h.includes(c);
function parse(src,ctx){
  const re=/\s*(?:("(?:[^"]|"")*")|(\d+(?:\.\d+)?)|\[([^\]]*)\]|('[^']*')|([\p{L}_][\p{L}\p{M}\p{N}_]*)|(<>|<=|>=|&&|\|\||[-+*\/&=<>(),]))/uy,t=[];
  src=src.replace(/(\/\/|--).*$/gm,"").trim();
  while(re.lastIndex<src.length){const at=re.lastIndex,m=re.exec(src);if(!m)throw Error("อ่านสูตรไม่ได้ที่: "+src.slice(at,at+15));
    const i=m.slice(1).findIndex(x=>x!==undefined);t.push([["str","num","ref","tbl","id","op"][i],m[i+1]])}
  let p=0;const is=v=>t[p]&&(t[p][0]==="op"||t[p][0]==="id")&&t[p][1].toUpperCase()===v,need=v=>{if(!is(v))throw Error("ต้องมี "+v);p++};
  const LV=[["||"],["&&"],["=","<>","<",">","<=",">="],["&"],["+","-"],["*","/"]];
  const bin=l=>{if(l===LV.length)return unary();let a=bin(l+1);while(t[p]?.[0]==="op"&&LV[l].includes(t[p][1])){const o=t[p++][1];a=["bin",o,a,bin(l+1)]}return a};
  const unary=()=>{
    if(is("-")){p++;return["bin","-",["num",0],unary()]}
    const [k,v]=t[p++]||[];
    if(k==="num")return["num",+v];if(k==="str")return["num",v.slice(1,-1).replace(/""/g,'"')];
    const qual=T=>{const r=unary();if((ctx?.cols||cols).includes(T+"."+r[1]))r[1]=T+"."+r[1];return r};
    if(k==="ref")return["ref",v];if(k==="tbl")return t[p]?.[0]==="ref"?qual(v.slice(1,-1)):["tbl"];
    if(v==="("){const e=bin(0);need(")");return e}
    if(k!=="id")throw Error("สูตรไม่สมบูรณ์");
    if(is("(")){p++;const a=[];if(!is(")"))do a.push(bin(0));while(is(",")&&++p);need(")");return["call",v.toUpperCase(),a]}
    return t[p]?.[0]==="ref"?qual(v):["var",v];
  };
  const top=()=>{const vars=[];while(is("VAR")){p++;const n=t[p++][1];need("=");vars.push([n,bin(0)])}if(vars.length)need("RETURN");return["let",vars,bin(0)]};
  const tree=top();if(p<t.length)throw Error("มีส่วนเกินหลัง: "+t[p][1]);return tree;
}
const val=v=>blank(v)?null:typeof v==="string"&&/^0\d/.test(v.trim())?v:isNaN(num(v))?v:num(v);
const apply=(f,ctx)=>base(ctx).filter(r=>f.every(p=>p[1](r)));
let depth=0;
function run(n,e){
  const [k,a,b,c]=n,sourceModel=e.ctx?.model||model,sourceCols=e.ctx?.cols||cols,go=(x,o)=>run(x,o?{...e,...o}:e);
  if(k==="num")return a;
  if(k==="tbl")return e.rows;
  if(k==="let"){const vars={...e.vars};for(const [name,x] of a)vars[name]=go(x,{vars});return go(b,{vars})}
  if(k==="var")return a in (e.vars||{})?e.vars[a]:e.rows;
  if(k==="ref"){
    if(sourceModel.m?.[a]){const f=e.row?[...e.f,[null,r=>r===e.row]]:e.f;return measure(a,f,e.row?apply(f,e.ctx):e.rows,e.ctx)}
    if(!sourceCols.includes(a))throw Error("ไม่พบคอลัมน์หรือเมชเชอร์ ["+a+"]");
    if(!e.row)throw Error("["+a+"] ต้องอยู่ในฟังก์ชันรวม เช่น SUM(["+a+"])");
    return val(e.row[a]);
  }
  if(k==="bin"){const x=go(b),y=go(c);
    switch(a){case"+":return x+y;case"-":return x-y;case"*":return x*y;case"/":return y?x/y:null;case"&":return String(x??"")+String(y??"");
      case"=":return x===y;case"<>":return x!==y;case"<":return x<y;case">":return x>y;case"<=":return x<=y;case">=":return x>=y;case"&&":return !!(x&&y);default:return !!(x||y)}}
  const x=i=>go(b[i]),col=()=>{if(b[0]?.[0]!=="ref")throw Error(a+" ต้องการชื่อคอลัมน์");if(!sourceCols.includes(b[0][1]))throw Error("ไม่พบคอลัมน์ ["+b[0][1]+"]");return b[0][1]};
  const nums=list=>list.filter(v=>typeof v==="number"&&Number.isFinite(v)),sum=sumFinite;
  const agg=(f,v)=>f==="COUNT"?v.length:!v.length?null:f==="SUM"?sum(v):f==="AVERAGE"?sum(v)/v.length:v.reduce((p,q)=>Math[f.toLowerCase()](p,q));
  if(["SUM","AVERAGE","MIN","MAX","COUNT"].includes(a)){const c=col();return agg(a,nums(e.rows.map(r=>val(r[c]))))}
  if(["SUMX","AVERAGEX","MINX","MAXX","COUNTX"].includes(a))return agg(a.slice(0,-1),nums(x(0).map(row=>go(b[1],{row}))));
  if(a==="COUNTA"||a==="DISTINCTCOUNT"){const c=col(),v=e.rows.map(r=>blank(r[c])?null:r[c]);return a==="COUNTA"?v.filter(x=>x!==null).length:v.length?new Set(v).size:null}
  if(a==="COUNTROWS")return x(0).length;
  if(a==="FILTER")return x(0).filter(row=>go(b[1],{row}));
  if(a==="ALL"){if(!b.length||b[0][0]!=="ref")return base(e.ctx);const c=col();return apply(e.f.filter(p=>p[0]!==c),e.ctx)}
  if(a==="CALCULATE"){
    let f=e.row?[...e.f,[null,r=>r===e.row]]:[...e.f];const add=[];
    for(const q of b.slice(1)){
      if(q[1]==="ALL"||q[1]==="REMOVEFILTERS"){const c=q[2][0]?.[0]==="ref"&&q[2][0][1];f=c?f.filter(p=>p[0]!==c):[]}
      else if(q[1]==="FILTER"){
        const t0=q[2][0];
        if(t0?.[0]==="call"&&(t0[1]==="ALL"||t0[1]==="REMOVEFILTERS")){const c0=t0[2][0]?.[0]==="ref"&&t0[2][0][1];f=c0?f.filter(p=>p[0]!==c0):[]}
        const set=new Set(go(q,{f,rows:apply(f,e.ctx)}));add.push([null,r=>set.has(r)])}
      else{const find=t=>Array.isArray(t)?t[0]==="ref"&&sourceCols.includes(t[1])?t[1]:t.map(find).find(Boolean):null,c=find(q);
        f=f.filter(p=>p[0]!==c);add.push([c,row=>go(q,{row})])}}
    f=[...f,...add];return go(b[0],{f,rows:apply(f,e.ctx),row:null});
  }
  if(a==="IF")return x(0)?x(1):b[2]?x(2):null;
  if(a==="SWITCH"){const v=x(0);let i=1;for(;i+1<b.length;i+=2)if(x(i)===v)return x(i+1);return i<b.length?x(i):null}
  if(a==="DIVIDE"){const d=x(1);return d?x(0)/d:b[2]?x(2):null}
  if(a==="ROUND"){const m=10**x(1);return Math.round(x(0)*m)/m}
  const F={RELATED:p=>p,AND:(p,q)=>!!(p&&q),OR:(p,q)=>!!(p||q),NOT:p=>!p,ABS:Math.abs,INT:Math.floor,BLANK:()=>null,TRUE:()=>true,FALSE:()=>false,ISBLANK:p=>p==null,COALESCE:(...v)=>v.find(y=>y!=null)??null,
    CONCATENATE:(p,q)=>String(p??"")+String(q??""),LEFT:(p,q=1)=>String(p).slice(0,q),RIGHT:(p,q=1)=>String(p).slice(-q),LEN:p=>String(p??"").length,UPPER:p=>String(p).toUpperCase(),
    YEAR:p=>+day(p).slice(0,4)||null,MONTH:p=>+day(p).slice(5,7)||null,DAY:p=>+day(p).slice(8)||null};
  if(!F[a])throw Error("ยังไม่รองรับฟังก์ชัน "+a);
  return F[a](...b.map((_,i)=>x(i)));
}
function measure(name,f,rows,ctx){if(depth>30)throw Error("สูตรอ้างอิงวนกัน");depth++;try{return run(parse((ctx?.model||model).m[name],ctx),{f,rows,ctx})}finally{depth--}}
const evalM=(n,f,rows,ctx)=>{try{const v=measure(n,f,rows,ctx);return typeof v==="number"&&!Number.isFinite(v)?null:v}catch{return null}};
function applyCols(){
  for(const r of raw)for(const n of model.d)delete r[n];
  model.d=[];
  const baseNames=schemaColumns(raw);model.r=model.r.filter(x=>model.t[x.table]&&baseNames.includes(x.from));
  for(const {from,table,to} of model.r){
    const map=new Map(model.t[table].map(r=>[String(r[to]),r])),names=schemaColumns(model.t[table]).filter(c=>c!==to);
    for(const c of names){const n=table+"."+c;model.d.push(n);for(const r of raw)r[n]=map.get(String(r[from]))?.[c]??""}
  }
  model.d.push(...Object.keys(model.c));cols=schemaColumns(raw);for(const [n,src] of Object.entries(model.c)){try{const t=parse(src),v=raw.map(row=>run(t,{f:[],rows:raw,row})??"");raw.forEach((r,i)=>r[n]=v[i]);cols=schemaColumns(raw)}catch(e){console.warn(n,e)}}cols=schemaColumns(raw)}
function refresh(){
  cols=schemaColumns(raw);applyCols();
  specs=specs.filter(p=>cols.includes(p.x)&&(p.agg==="ratio"||cols.includes(p.y)||model.m[p.y]));
  if(!specs.length)specs.push({x:cols[0],y:cols[0],agg:"count",type:"bar"});
  reconcileChartConfigs();
  kpi=kpi.filter(c=>cols.includes(c));
  for(const s of specs)if(s.canvasFilters)s.canvasFilters.fields=(s.canvasFilters.fields||[]).filter(f=>cols.includes(f.column));
  buildFilters(true);queueSave();
}
const btn=(t,f)=>{const k=String(t);return el("button",{textContent:t,onclick:f,className:/^ลบ/.test(k)?"btn-subtle btn-danger-text":/^(บันทึกสูตร|นำไปใช้|สร้าง$|เรียกใช้|▶|\+ วางกราฟ)/.test(k)?"btn-primary":/^(แก้ไข|เปลี่ยนชื่อ)/.test(k)?"btn-subtle":""})};
/* Lightweight table editor: draw the selected page, not the entire dataset. */
const TV_TYPES=[["text","ข้อความ"],["num","ตัวเลข"],["date","วันที่"],["currency","สกุลเงิน"]];
const tv={key:"0",page:0,size:25,seq:0,file:null};
const tvNumber=new Intl.NumberFormat("th-TH",{maximumFractionDigits:12});
const tvCurrency=new Intl.NumberFormat("th-TH",{minimumFractionDigits:2,maximumFractionDigits:2});
const tvIcons={left:"M15 18l-6-6 6-6",right:"M9 18l6-6-6-6",send:"M4 4h16v16H4zM8 16l8-8M10 8h6v6"};
function tvButton(label,fn,cls="",ico=""){
  const b=el("button",{type:"button",className:"tv-btn "+cls,textContent:label,onclick:fn});
  if(ico){const svg=document.createElementNS("http://www.w3.org/2000/svg","svg"),path=document.createElementNS(svg.namespaceURI,"path");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");path.setAttribute("d",tvIcons[ico]);svg.append(path);b.prepend(svg)}
  return b;
}
function tvToast(message){
  let t=$("tvToast");if(!t){t=el("div",{id:"tvToast",className:"tv-toast",role:"status"});$("dataview").append(t)}
  t.textContent=message;t.hidden=false;clearTimeout(tv.toastTimer);tv.toastTimer=setTimeout(()=>{t.hidden=true},3000);
}
/* One reusable, accessible confirm / rename dialog. */
function tvDialog({title,message,value,action,danger=false,onConfirm}){
  let old=$("tvDialog");if(old){if(old.open)old.close();old.remove()}
  const d=el("dialog",{id:"tvDialog",className:"tv-dialog"}),h=el("h2",{id:"tvDialogTitle",textContent:title}),p=el("p",{textContent:message}),form=el("form"),error=el("p",{className:"tv-dialog-error",role:"alert"});
  d.setAttribute("aria-labelledby",h.id);d.append(h,p);
  const input=value===undefined?null:el("input",{type:"text",value,required:true,ariaLabel:"ชื่อคอลัมน์ใหม่",maxLength:200});
  if(input)form.append(input);const cancel=tvButton("ยกเลิก",()=>d.close()),confirmButton=tvButton(action,undefined,danger?"tv-danger":"tv-primary");confirmButton.type="submit";
  const actions=el("div",{className:"tv-dialog-actions"});actions.append(cancel,confirmButton);form.append(error,actions);d.append(form);
  form.onsubmit=e=>{e.preventDefault();try{const after=onConfirm(input?.value.trim());d.close();if(typeof after==="function")after()}catch(e){error.textContent=e.message}};
  d.addEventListener("close",()=>d.remove(),{once:true});$("dataview").append(d);d.showModal();if(input){input.focus();input.select()}else cancel.focus();
}
function tvType(rows,c,main){
  const explicit=main&&model.types&&Object.prototype.hasOwnProperty.call(model.types,c)?model.types[c]:null;
  if(TV_TYPES.some(([v])=>v===explicit))return explicit;
  const values=rows.slice(0,100).map(r=>r[c]).filter(v=>v!==""&&v!==null&&v!==undefined);
  if(!values.length)return "text";
  if(values.every(v=>typeof v==="number"&&Number.isFinite(v)))return "num";
  if(values.every(v=>typeof v==="string"&&day(v)))return "date";
  if(values.every(v=>Number.isFinite(num(v))))return "num";
  return "text";
}
function tvFormat(value,type,ratio=false){
  if(value===null||value===undefined||value==="")return "";
  if(type==="num"||type==="currency"){const n=num(value);if(Number.isFinite(n))return ratio&&type==="num"?ratioFormat(n):(type==="currency"?tvCurrency:tvNumber).format(n)}
  return String(value);
}
function tvApplyType(c,type){
  const fn=type==="text"?String:type==="date"?day:num;
  const next=raw.map(r=>r[c]===null||r[c]===undefined||r[c]===""?"":fn(r[c]));
  const bad=next.filter((v,i)=>raw[i][c]!==""&&raw[i][c]!==null&&raw[i][c]!==undefined&&(v===""||(typeof v==="number"&&!Number.isFinite(v)))).length;
  const apply=()=>{const ratio=columnMetadata(c).ratio;raw.forEach((r,i)=>r[c]=typeof next[i]==="number"&&!Number.isFinite(next[i])?"":next[i]);model.types={...(model.types||{}),[c]:type};model.percentColumns=(model.percentColumns||[]).filter(n=>n!==c);if(type==="num"&&ratio)model.percentColumns.push(c);refresh();showData();};
  if(bad)tvDialog({title:"ยืนยันการเปลี่ยนชนิดข้อมูล",message:`${bad} ค่าแปลงไม่ได้และจะกลายเป็นค่าว่าง ดำเนินการต่อหรือไม่?`,action:"เปลี่ยนชนิด",onConfirm:()=>apply});else apply();
}
function renameCol(o){
  tvDialog({title:"เปลี่ยนชื่อคอลัมน์",message:"ระบุชื่อใหม่สำหรับคอลัมน์นี้",value:o,action:"บันทึก",onConfirm:n=>{
    if(!n)throw Error("กรุณากรอกชื่อคอลัมน์");if(n===o)return;
    if(cols.includes(n)||Object.hasOwn(model.m,n)||["__proto__","constructor","prototype"].includes(n))throw Error("ชื่อนี้ถูกใช้แล้วหรือไม่สามารถใช้ได้");
    raw=raw.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k===o?n:k,v])));
    model.r.forEach(x=>{if(x.from===o)x.from=n});model.h=model.h.map(c=>c===o?n:c);
    for(const g of [model.m,model.c])for(const k in g)g[k]=g[k].split("["+o+"]").join("["+n+"]");
    if(Object.hasOwn(model.c,o)){model.c[n]=model.c[o];delete model.c[o]}
    if(model.types&&Object.hasOwn(model.types,o)){model.types[n]=model.types[o];delete model.types[o]}
    if(Array.isArray(model.percentColumns))model.percentColumns=model.percentColumns.map(c=>c===o?n:c);
    for(const s of specs)for(const k of ["x","y","series"])if(s[k]===o)s[k]=n;
    kpi=kpi.map(c=>c===o?n:c);for(const s of specs){if(s.pointFilter?.x===o)s.pointFilter.x=n;for(const f of s.canvasFilters?.fields||[])if(f.column===o)f.column=n;}
    refresh();return ()=>showData().then(()=>tvToast("เปลี่ยนชื่อคอลัมน์แล้ว"));
  }});
}
function tvDelete(c){
  if(cols.length<2){tvToast("ต้องเหลืออย่างน้อยหนึ่งคอลัมน์");return}
  tvDialog({title:"ยืนยันการลบคอลัมน์",message:`ลบ “${c}” ออกจากตารางนี้หรือไม่? กราฟและสูตรที่อ้างอิงคอลัมน์นี้อาจต้องปรับใหม่`,action:"ลบคอลัมน์",danger:true,onConfirm:()=>{
    if(cols.length<2)throw Error("ต้องเหลืออย่างน้อยหนึ่งคอลัมน์");
    delete model.c[c];if(model.types)delete model.types[c];if(Array.isArray(model.percentColumns))model.percentColumns=model.percentColumns.filter(n=>n!==c);model.h=model.h.filter(n=>n!==c);raw.forEach(r=>delete r[c]);delete filters[c];refresh();return ()=>showData().then(()=>tvToast("ลบคอลัมน์แล้ว"));
  }});
}
async function showData(){
  const seq=++tv.seq;if(tv.file!==current){tv.file=current;tv.key="0";tv.page=0}
  let all;try{all=await cvSources()}catch(e){if(seq===tv.seq)$("dataview").replaceChildren(el("p",{className:"tv-empty",textContent:"โหลดตารางไม่สำเร็จ: "+e.message}));return}
  if(seq!==tv.seq||window.biGuestWorkspace&&!window.guestProjectAuthorized?.())return;
  renderDataTable(all);
}
function renderDataTable(all){
  const root=$("dataview"),keys=all.map(x=>x.file===current?(x.table?"m:"+x.table:"0"):x.file+"\u0001"+x.table);
  let i=keys.indexOf(tv.key);if(i<0){i=0;tv.key=keys[0]||"0";tv.page=0}
  const src=all[i];if(!src){root.replaceChildren(el("p",{className:"tv-empty",textContent:"ยังไม่มีข้อมูลในตาราง"}));return}
  const main=tv.key==="0",names=main?cols:schemaColumns(src.rows),rows=main?raw:src.rows;
  const pages=Math.max(1,Math.ceil(rows.length/tv.size));tv.page=Math.max(0,Math.min(tv.page,pages-1));
  const from=tv.page*tv.size,to=Math.min(rows.length,from+tv.size),types=names.map(c=>tvType(rows,c,main)),ratios=names.map(c=>columnMetadata(c,rows,src.meta||{}).ratio);
  const rerender=()=>renderDataTable(all),go=k=>{if(k<0||k>=all.length)return;tv.key=keys[k];tv.page=0;rerender();};
  const page=el("div",{className:"tv-editor"}),header=el("header",{className:"tv-header"}),left=el("div",{className:"tv-heading"}),titlewrap=el("div"),titleline=el("div",{className:"tv-titleline"});
  titleline.append(el("h1",{textContent:"จัดการข้อมูลตาราง"}),el("span",{className:"tv-badge",textContent:`${tvNumber.format(rows.length)} แถว · ${tvNumber.format(names.length)} คอลัมน์`}));
  titlewrap.append(titleline,el("p",{textContent:"ตรวจสอบโครงสร้างข้อมูล กำหนดชนิดข้อมูล และจัดการคอลัมน์ก่อนส่งไปแคนวาส"}));
  left.append(tvButton("ย้อนกลับ",()=>openView("report"),"","left"),titlewrap);
  header.append(left,tvButton("ส่งตารางไปแคนวาส",()=>cvSendTable({type:"rawtable",src:{file:src.file,table:src.table},title:src.label,rows:Math.min(tv.size,25),page:Math.floor(from/25)}),"tv-primary","send"));
  const tabs=el("div",{className:"tvtabs tv-nav"}),prev=tvButton("ตารางก่อน",()=>go(i-1),"","left"),next=tvButton("ตารางถัดไป",()=>go(i+1),"","right"),tablist=el("div",{className:"tv-tablist",role:"group",ariaLabel:"เลือกตาราง"});
  prev.disabled=!i;next.disabled=i===all.length-1;
  all.forEach((x,k)=>{const b=tvButton(k?x.label:"ข้อมูล (ตารางหลัก)",()=>go(k),"tv-tab");b.setAttribute("aria-pressed",String(k===i));b.title=x.label;tablist.append(b)});const fold=tvButton("พับตาราง",()=>{const hidden=!tablist.hidden;tablist.hidden=prev.hidden=next.hidden=hidden;fold.textContent=hidden?"แสดงตาราง":"พับตาราง";fold.setAttribute("aria-expanded",String(!hidden));try{localStorage.setItem("mini-bi-table-fold",hidden?"1":"0")}catch{}},"","left");
  const folded=localStorage.getItem("mini-bi-table-fold")==="1";tablist.hidden=prev.hidden=next.hidden=folded;fold.textContent=folded?"แสดงตาราง":"พับตาราง";fold.setAttribute("aria-expanded",String(!folded));tabs.append(fold,prev,tablist,next);
  const card=el("section",{className:"tv-card",ariaLabel:"ข้อมูลตาราง"}),bar=el("div",{className:"tvbar tv-toolbar"}),controls=el("div",{className:"tv-controls"}),size=el("select",{ariaLabel:"จำนวนแถวต่อหน้า"});
  size.append(...[25,50,100].map(n=>el("option",{value:n,textContent:n+" แถว"})));size.value=tv.size;size.onchange=()=>{tv.size=+size.value;tv.page=0;rerender()};
  const back=tvButton("",()=>{tv.page--;rerender()},"tv-square","left"),fwd=tvButton("",()=>{tv.page++;rerender()},"tv-square","right");back.setAttribute("aria-label","หน้าก่อนหน้า");fwd.setAttribute("aria-label","หน้าถัดไป");back.disabled=!tv.page;fwd.disabled=tv.page>=pages-1;
  controls.append(el("span",{textContent:"แสดง"}),size,el("span",{className:"tv-separator"}),back,el("span",{className:"tv-pagecount",textContent:`หน้า ${tv.page+1} / ${pages}`}),fwd);
  bar.append(controls,el("span",{className:"tv-count",textContent:`แสดง ${rows.length?from+1:0}–${to} จาก ${tvNumber.format(rows.length)} แถว`}));
  const wrap=el("div",{className:"tvwrap tv-table-scroll"}),table=el("table",{className:"tv-data-table"}),thead=el("thead"),head=el("tr");
  const noHead=el("th",{className:"tv-rowno",textContent:"ลำดับ"});noHead.scope="col";head.append(noHead);
  names.forEach((c,k)=>{
    const th=el("th"),stack=el("div",{className:"tv-th-inner"}),name=el("span",{className:"tv-col-name",textContent:(main&&Object.hasOwn(model.c,c)?"ƒ ":"")+c,title:c});th.scope="col";stack.append(name);
    const calculated=main&&Object.hasOwn(model.c,c),editable=main&&(!model.d.includes(c)||calculated),type=el("select",{className:"tv-type",ariaLabel:"ชนิดข้อมูลของ "+c});
    type.append(...TV_TYPES.map(([v,t])=>el("option",{value:v,textContent:t})));type.value=types[k];type.disabled=!editable||calculated;
    type.onchange=()=>{const val=type.value;type.value=types[k];if(val!==types[k])tvApplyType(c,val)};stack.append(type);
    if(editable){const actions=el("div",{className:"tv-col-actions"});actions.append(tvButton("เปลี่ยนชื่อ",()=>renameCol(c),"tv-link"),tvButton("ลบ",()=>tvDelete(c),"tv-link tv-remove"));stack.append(actions)}
    th.append(stack);head.append(th);
  });thead.append(head);const tbody=el("tbody"),fragment=document.createDocumentFragment();
  for(const [n,r] of rows.slice(from,to).entries()){const tr=el("tr");tr.append(el("td",{className:"tv-rowno",textContent:tvNumber.format(from+n+1)}));names.forEach((c,k)=>tr.append(el("td",{className:types[k]==="num"||types[k]==="currency"?"tv-numeric":"",textContent:tvFormat(r[c],types[k],ratios[k])})));fragment.append(tr)}tbody.append(fragment);table.append(thead,tbody);wrap.append(table);
  const foot=el("div",{className:"tv-footer"});foot.append(el("span",{textContent:main?"คลิกเปลี่ยนชื่อหรือลบในหัวคอลัมน์เพื่อปรับโครงสร้างตาราง":"กำลังดูตารางอื่นแบบอ่านอย่างเดียว — เปิดไฟล์ต้นทางเพื่อแก้ไข"}),el("span",{textContent:"ตัวเลขจัดแนวชิดขวา"}));
  card.append(bar,wrap,foot);page.append(header,tabs,card);root.replaceChildren(page);
  const active=tablist.children[i];if(active&&tablist.scrollWidth>tablist.clientWidth)tablist.scrollLeft=Math.max(0,active.offsetLeft-tablist.offsetLeft-tablist.clientWidth/2+active.offsetWidth/2);
}

function showDax(kind="m",name=""){
  const box=el("div",{className:"card"}),q=el("textarea",{ariaLabel:"สูตร DAX",placeholder:kind==="m"?"ยอดรวม = SUM([ยอดขาย])":"ภาษี = [ยอดขาย] * 0.07",value:name?name+" = "+model[kind][name]:""}),msg=el("p",{role:"status"});
  const save=()=>{const m=q.value.match(/^\s*([^=\[\]]+?)\s*=([\s\S]+)$/);if(!m)return msg.textContent="เขียนในรูป ชื่อ = สูตร";
    const [,n,src]=m,had=model[kind][n];
    if(n!==name&&(model.m[n]!==undefined||cols.includes(n)))return msg.textContent="ชื่อนี้ถูกใช้แล้ว";
    try{const t=parse(src);model[kind][n]=src.trim();
      if(kind==="m")measure(n,flt(),data());else raw.forEach(row=>run(t,{f:[],rows:raw,row}))}
    catch(e){if(had===undefined)delete model[kind][n];else model[kind][n]=had;return msg.textContent="ผิดพลาด: "+e.message}
    if(name&&name!==n){delete model[kind][name];if(kind==="c")raw.forEach(r=>delete r[name])}
    refresh();showDax()};
  box.append(el("strong",{textContent:kind==="m"?"เมชเชอร์":"คอลัมน์คำนวณ"}),q,btn("บันทึกสูตร",save),msg,
    el("small",{textContent:"รองรับ: SUM AVERAGE MIN MAX COUNT COUNTA DISTINCTCOUNT COUNTROWS SUMX AVERAGEX MINX MAXX COUNTX CALCULATE FILTER ALL REMOVEFILTERS IF SWITCH DIVIDE ROUND COALESCE ISBLANK YEAR MONTH DAY และ VAR…RETURN | คอลัมน์: "+cols.map(c=>"["+c+"]").join(" ")}));
  const list=el("div",{className:"card"});
  for(const k of ["m","c"])for(const n in model[k]){const row=el("div",{className:"bar"}),v=k==="m"?evalM(n,flt(),data()):null;
    row.append(el("code",{textContent:(k==="c"?"ƒ ":"∑ ")+n+" = "+model[k][n]+(v!=null?"  →  "+v.toLocaleString("th-TH"):"")}),btn("แก้ไข",()=>showDax(k,n)),
      btn("ลบ",async()=>{const target=model;if(!await BIDialog.confirm("ลบ "+n+"?",{title:"ลบสูตร",confirmLabel:"ลบ",danger:true})||model!==target||!Object.hasOwn(model[k],n))return;delete model[k][n];if(k==="c"){raw.forEach(r=>delete r[n]);delete filters[n]}refresh();showDax()}));list.append(row)}
  const bar=el("div",{className:"bar"});bar.append(btn("+ เมชเชอร์ใหม่",()=>showDax("m")),btn("+ คอลัมน์ใหม่",()=>showDax("c")));
  $("measures").replaceChildren(bar,box,list);
}
function grid(rows){
  const keys=Object.keys(rows[0]||{}),wrap=el("div",{className:"scroll card"}),t=el("table");
  const tr=(cells,tag)=>{const r=el("tr");r.append(...cells.map(v=>el(tag,{textContent:v??""})));return r};
  t.append(tr(keys,"th"),...rows.slice(0,200).map(r=>tr(keys.map(k=>r[k]),"td")));wrap.append(t);return wrap;
}
function relate(from,table,to){
  const keys=model.t[table].map(r=>String(r[to]));
  if(new Set(keys).size!==keys.length)return `"${table}.${to}" มีค่าซ้ำ ใช้เป็นฝั่ง 1 ไม่ได้`;
  model.r=[...model.r.filter(x=>x.table!==table),{from,table,to}];return "";
}
async function addTables(file){
  const buf=await file.arrayBuffer();let wb;
  if(/\.csv$/i.test(file.name)){let t;try{t=new TextDecoder("utf-8",{fatal:true}).decode(buf)}catch{t=new TextDecoder("windows-874").decode(buf)}wb=XLSX.read(t,{type:"string",raw:true})}
  else wb=XLSX.read(buf,{cellDates:true});
  for(const sh of wb.SheetNames){
    const rows=XLSX.utils.sheet_to_json(wb.Sheets[sh],{defval:""});if(!rows.length)continue;
    for(const r of rows)for(const k in r)if(r[k] instanceof Date){const d=new Date(r[k].getTime()+18e5);r[k]=day(`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`)}
    const name=(wb.SheetNames.length>1?sh:file.name.replace(/\.\w+$/,"")).replace(/[.\[\]']/g,"_");
    if(name==="ข้อมูล")continue;model.t[name]=rows;
    const key=Object.keys(rows[0]).find(c=>cols.includes(c));if(key)relate(key,name,key);
  }
  refresh();showModel();
}
function box(title,fields,prefix,key){
  const c=el("div",{className:"card mt"});c.dataset.t=key;const hd=el("div",{className:"mthead"});hd.append(el("strong",{textContent:title}),el("span",{textContent:fields.length+" ฟิลด์"}));c.append(hd);
  for(const f of fields){const full=prefix+f,l=el("label"),b=el("input",{type:"checkbox",checked:vis(full)});
    b.onchange=()=>{model.h=b.checked?model.h.filter(h=>h!==full):[...model.h,full];refresh()};l.append(b," "+f);c.append(l)}
  return c;
}
function showModel(){
  const file=el("input",{type:"file",accept:".csv,.xlsx,.xls",ariaLabel:"เพิ่มตาราง"});file.onchange=()=>file.files[0]&&addTables(file.files[0]);
  const sel=(label,list)=>{const q=el("select",{ariaLabel:label});q.append(el("option",{value:"",textContent:label}),...list.map(v=>el("option",{value:v,textContent:v})));return q};
  const from=sel("คอลัมน์ในตารางหลัก",cols.filter(c=>!model.d.includes(c))),tb=sel("ตารางมิติ",Object.keys(model.t)),to=sel("คอลัมน์คีย์",[]),msg=el("span",{role:"status"});
  tb.onchange=()=>to.replaceChildren(...Object.keys(model.t[tb.value]?.[0]||{}).map(v=>el("option",{value:v,textContent:v})));
  const bar=el("div",{className:"bar"});bar.append(el("h3",{textContent:"เพิ่มตาราง"}),file,el("span",{className:"hint",textContent:"ⓘ เอาเครื่องหมายถูกออกเพื่อซ่อนฟิลด์จากหน้ารายงาน"}));
  const make=el("div",{className:"bar"});make.append(el("h3",{textContent:"ความสัมพันธ์ (หลายต่อหนึ่ง)"}),from,tb,to,btn("สร้าง",()=>{if(!from.value||!tb.value)return msg.textContent="เลือกให้ครบ";const e=relate(from.value,tb.value,to.value);if(e)return msg.textContent=e;refresh();showModel()}),msg);
  const rels=el("div");rels.append(...model.r.map(x=>{const d=el("div",{className:"bar"});d.append(`ข้อมูล[${x.from}] * → 1 ${x.table}[${x.to}]`,btn("ลบ",()=>{model.r=model.r.filter(y=>y!==x);refresh();showModel()}));return d}));
  const star=el("div",{id:"star"}),L=el("div"),M=el("div"),R=el("div");
  M.append(box("ข้อมูล (Fact)",cols.filter(c=>!model.d.includes(c)||c in model.c),"",""));
  Object.keys(model.t).forEach((t,i)=>{const b=box(t,Object.keys(model.t[t][0]).filter(c=>!model.r.some(x=>x.table===t&&x.to===c)),t+".",t);
    b.append(btn("ลบตาราง",()=>{delete model.t[t];refresh();showModel()}));(i%2?L:R).append(b)});
  star.append(...[L,M,R].filter(d=>d.childElementCount));
  const sheet=el("div",{className:"msheet"});sheet.append(bar,make,rels,el("p",{className:"banner",textContent:"ⓘ เอาเครื่องหมายถูกออกเพื่อซ่อนฟิลด์จากหน้ารายงาน"}),star);$("modelview").replaceChildren(sheet);
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg"),o=star.getBoundingClientRect(),f=M.getBoundingClientRect();
  const add=(tag,a,text)=>{const n=document.createElementNS(ns,tag);for(const k in a)n.setAttribute(k,a[k]);if(text)n.textContent=text;svg.append(n)};
  for(const x of model.r){const d=[...star.querySelectorAll(".card")].find(c=>c.dataset.t===x.table).getBoundingClientRect(),right=d.left>f.left;
    const x1=(right?f.right:f.left)-o.left,x2=(right?d.left:d.right)-o.left,y1=f.top-o.top+24,y2=d.top-o.top+24,s=right?1:-1;
    add("line",{x1,y1,x2,y2,"stroke-width":2});add("text",{x:x1+s*8-4,y:y1-6,stroke:"none"},"*");add("text",{x:x2-s*10-3,y:y2-6,stroke:"none"},"1")}
  star.append(svg);
}
function runQuery(src){
  src=src.trim().replace(/^EVALUATE\s+/i,"");
  const name=src.replace(/^'|'$/g,"");if(model.t[name])return model.t[name];
  const tree=parse(src),env={f:flt(),rows:data()},body=tree[2];
  if(!tree[1].length&&body[0]==="call"&&["ROW","SUMMARIZECOLUMNS"].includes(body[1])){
    const args=body[2],keys=[],pairs=[];
    for(let i=0;i<args.length;i++){if(args[i][0]==="ref")keys.push(args[i][1]);else{pairs.push([args[i][1],args[i+1]]);i++}}
    const groups=new Map();for(const r of env.rows){const k=JSON.stringify(keys.map(c=>String(r[c])));if(!groups.has(k))groups.set(k,r)}
    if(!keys.length)groups.set("[]",null);
    return [...groups].map(([k])=>{const v=JSON.parse(k),f=[...env.f,...keys.map((c,i)=>[c,r=>String(r[c])===v[i]])],e={f,rows:apply(f)};
      return Object.fromEntries([...keys.map((c,i)=>[c,v[i]]),...pairs.map(([n,x])=>[n,run(x,e)])])});
  }
  const out=run(tree,env);return Array.isArray(out)?out:[{"ผลลัพธ์":out}];
}
function showQuery(){
  if($("query").firstChild)return;
  const q=el("textarea",{rows:6,ariaLabel:"คิวรี DAX",value:`EVALUATE\nSUMMARIZECOLUMNS([${cols.filter(vis)[0]}], "จำนวนแถว", COUNTROWS(ข้อมูล))`}),out=el("div");
  const go=()=>{try{const rows=runQuery(q.value);out.replaceChildren(el("p",{textContent:rows.length+" แถว"}),grid(rows))}catch(e){out.replaceChildren(el("p",{textContent:"ผิดพลาด: "+e.message}))}};
  q.onkeydown=e=>{if(e.ctrlKey&&e.key==="Enter")go()};
  $("query").replaceChildren(q,el("p",{textContent:"ช่องนี้ใส่เฉพาะสูตร เช่น SUM([ยอดขาย]) — ถ้าจะตั้งชื่อ เช่น ยอดรวม = … ให้ใส่ในช่องเมชเชอร์ด้านล่าง"}),btn("เรียกใช้ (Ctrl+Enter)",go),out);
}
const quote=n=>/^[\p{L}\p{M}\p{N}_]+$/u.test(n)?n:`'${n.replace(/'/g,"''")}'`,unq=n=>n.trim().replace(/^'|'$/g,"").replace(/''/g,"'");
const hidden=n=>vis(n)?"":"\t\tisHidden\n";
function toTMDL(){
  const type=(rows,c)=>{const v=rows.map(r=>r[c]).filter(v=>v!=="");return v.every(x=>!isNaN(num(x)))?"double":v.every(day)?"dateTime":"string"};
  const table=(t,rows,names,prefix)=>`table ${quote(t)}\n`+names.map(c=>`\tcolumn ${quote(c)}\n\t\tdataType: ${type(rows,c)}\n`+hidden(prefix+c)).join("");
  let out=table("ข้อมูล",raw,cols.filter(c=>!model.d.includes(c)),"");
  for(const n in model.c)out+=`\tcolumn ${quote(n)} = ${model.c[n].replace(/\n/g,"\n\t\t\t")}\n`+hidden(n);
  for(const n in model.m)out+=`\tmeasure ${quote(n)} = ${model.m[n].replace(/\n/g,"\n\t\t\t")}\n`+hidden(n);
  for(const t in model.t)out+="\n"+table(t,model.t[t],Object.keys(model.t[t][0]),t+".");
  model.r.forEach((x,i)=>out+=`\nrelationship r${i+1}\n\tfromColumn: ข้อมูล.${quote(x.from)}\n\ttoColumn: ${quote(x.table)}.${quote(x.to)}\n`);
  return out;
}
function fromTMDL(text){
  const next={...model,m:{},c:{},r:[],h:[]},base=cols.filter(c=>!model.d.includes(c));
  let table="",col="",expr=null,rel=null,m;
  for(const line of text.split("\n")){const l=line.trim();if(!l)continue;
    if(m=l.match(/^table (.+)$/)){table=unq(m[1]);expr=null}
    else if(m=l.match(/^(measure|column) ('(?:[^']|'')+'|[^=]+?)(?:\s*=\s*(.*))?$/)){col=unq(m[2]);expr=null;
      const g=m[1]==="measure"?next.m:m[3]!==undefined?next.c:null;
      if(g){if(base.includes(col))throw Error("ชื่อซ้ำกับคอลัมน์ข้อมูล: "+col);g[col]=m[3];expr=[g,col]}}
    else if(l==="isHidden")next.h.push(table==="ข้อมูล"?col:table+"."+col);
    else if(/^relationship /.test(l)){rel={};next.r.push(rel);expr=null}
    else if(m=l.match(/^(fromColumn|toColumn): ('(?:[^']|'')+'|[^.]+)\.(.+)$/)){if(!rel)throw Error("ไม่มีบรรทัด relationship");if(m[1]==="fromColumn")rel.from=unq(m[3]);else{rel.table=unq(m[2]);rel.to=unq(m[3])}}
    else if(/^dataType:/.test(l))continue;
    else if(expr)expr[0][expr[1]]+="\n"+l;
    else throw Error("ไม่รู้จักบรรทัด: "+l);
  }
  for(const x of next.r)if(!base.includes(x.from)||!model.t[x.table]?.[0]||!(x.to in model.t[x.table][0]))throw Error("ความสัมพันธ์อ้างคอลัมน์ที่ไม่มี");
  Object.values({...next.m,...next.c}).forEach(parse);
  model=next;
}
function showTMDL(){
  const q=el("textarea",{rows:24,spellcheck:false,ariaLabel:"TMDL",value:toTMDL()}),msg=el("p",{role:"status"});
  $("tmdlview").replaceChildren(q,btn("นำไปใช้กับโมเดล",()=>{try{fromTMDL(q.value);refresh();showTMDL()}catch(e){msg.textContent="ผิดพลาด: "+e.message}}),msg);
}
const icon=p=>`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${p}"/></svg>`;
const VIEWS=[["report","Report view",icon("M4 20V11M10 20V4M16 20V8M22 20H2"),()=>draw(),"report","Report"],["dataview","Table view",icon("M3 4h18v16H3zM3 10h18M9 4v16"),showData,"table","Table"],["canvasview","Canvas view",icon("M3 5h18v14H3zM7 15l3-4 3 3 2-2 3 3"),()=>window.showCanvas(),"canvas","Canvas"],
  ["modelview","Model view",icon("M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM12 8v4M5 16v-4h14v4"),showModel,"model","Model"],["daxview","DAX query view","DAX",()=>{showQuery();showDax()},"dax","DAX"],["tmdlview","TMDL view","TMDL",showTMDL,"tmdl","TMDL"]];
const ROUTE_SLUGS=["welcome",...VIEWS.map(v=>v[4])];
const usePath=location.protocol==="http:"||location.protocol==="https:";
const getRoute=()=>{
  if(usePath){
    const seg=location.pathname.replace(/^\/+|\/+$/g,"").toLowerCase();
    if(ROUTE_SLUGS.includes(seg))return seg;
  }
  const h=location.hash.replace(/^#/,"").toLowerCase();
  return ROUTE_SLUGS.includes(h)?h:"";
};
window.getRoute=getRoute;
const setRoute=(slug,label,push=true)=>{
  try{
    if(usePath){
      const query=new URLSearchParams(location.search);if(!window.biProjectWorkspace&&slug==="report"&&!window.biProjectLibrary)query.set("legacy","1");const next=`/${slug}${query.toString()?"?"+query:""}`;
      if(location.pathname+location.search!==next)history[push?"pushState":"replaceState"](null,"",next);
    }else{
      const target="#"+slug;
      if(location.hash!==target)history[push?"pushState":"replaceState"](null,"",location.pathname+location.search+target);
    }
    document.title=label?`Mini BI — ${label}`:"Mini BI";
  }catch{}
};
window.setRoute=setRoute;
const openView=(id,push=true)=>{
  const v=VIEWS.find(x=>x[0]===id||x[4]===id)||VIEWS[0],idx=VIEWS.indexOf(v);
  if(window.biGuestWorkspace)return window.openGuestWorkspaceView?.(v[4]);
  // Never replace the isolated owner Canvas with a personal/legacy report.
  if(window.canvasProjectOwner&&location.pathname==="/canvas/project"){if(v[4]!=="canvas")window.openProjectWorkspaceView?.(v[4]);return}
  if(window.biProjectWorkspace&&v[4]==="canvas"){window.openWorkspaceCanvas?.();return}
  VIEWS.forEach(x=>$(x[0]).hidden=x[0]!==v[0]);[...$("tabs").children].forEach((x,i)=>x.setAttribute("aria-pressed",i===idx));
  // Empty projects still have navigation, but no chart/table should save an empty file.
  const rendered=!window.biProjectWorkspace||current?v[3]():undefined;
  if(!$("app").hidden)setRoute(v[4],v[5],push);
  return rendered;
};
window.openView=openView;
window.renderGuestWorkspaceView=slug=>{
  const v=VIEWS.find(x=>x[4]===slug);if(!v)return;
  VIEWS.forEach(x=>$(x[0]).hidden=x[0]!==v[0]);[...$("tabs").children].forEach((x,i)=>x.setAttribute("aria-pressed",String(i===VIEWS.indexOf(v))));
  if(slug==="canvas"){dispatchEvent(new Event("resize"));return}
  if(current)return v[3]();
};
$("tabs").append(...VIEWS.map(([id,t,html,,,short],i)=>{const b=el("button",{title:t,ariaLabel:t,innerHTML:html,onclick:()=>openView(id,true)});b.dataset.mobileLabel=short;b.setAttribute("aria-pressed",!i);return b}));
const onRoute=()=>{if($("app").hidden)return;const slug=getRoute();if(VIEWS.some(v=>v[4]===slug))openView(slug,false)};
addEventListener("popstate",onRoute);
addEventListener("hashchange",onRoute);
if((location.pathname!=="/collab"&&location.pathname!=="/canvas/project")&&!getRoute()){let hasLast=false;try{hasLast=!!localStorage.getItem("mini-bi-last")}catch{}if(!hasLast)setRoute("welcome","หน้าแรก",false)}
const lib=(src,ok)=>new Promise((res,no)=>{if(ok())return res();document.head.append(el("script",{src,onload:res,onerror:()=>no(Error("โหลดไลบรารีไม่ได้ ต้องต่ออินเทอร์เน็ต"))}))});
const JSPDF="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",H2C="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const themeVar=(k,d)=>getComputedStyle(document.body).getPropertyValue(k).trim()||d;
async function toPdf(cvs,name){
  await lib(JSPDF,()=>window.jspdf);const {jsPDF}=window.jspdf;let pdf;
  for(const c of cvs){const o=c.width>=c.height?"l":"p";
    if(!pdf)pdf=new jsPDF({orientation:o,unit:"pt",format:"a4"});else pdf.addPage("a4",o);
    const W=pdf.internal.pageSize.getWidth(),H=pdf.internal.pageSize.getHeight(),m=24,k=Math.min((W-2*m)/c.width,(H-2*m)/c.height);
    pdf.addImage(c.toDataURL("image/jpeg",.92),"JPEG",(W-c.width*k)/2,m,c.width*k,c.height*k)}
  pdf.save(name)}
const pdfName=s=>(current||"report").replace(/\.\w+$/,"")+"-"+s+".pdf";
function chartPages(){
  const bg=themeVar("--card","#fff"),ink=themeVar("--ink","#000");
  return charts.flatMap((ch,i)=>{if(!ch)return [];const t=$("grid").children[i].querySelector(".title"),src=ch.canvas,pad=24,hh=56,c=el("canvas");
    c.width=src.width+pad*2;c.height=src.height+hh+pad;const g=c.getContext("2d");
    g.fillStyle=bg;g.fillRect(0,0,c.width,c.height);g.fillStyle=ink;
    g.font="600 22px 'Segoe UI','Leelawadee UI','Noto Sans Thai',sans-serif";g.fillText(t.value||t.placeholder,pad,38);
    g.drawImage(src,pad,hh);return c})}
async function cropPdf(){
  await lib(H2C,()=>window.html2canvas);
  const shot=await html2canvas($("canvas"),{backgroundColor:themeVar("--card","#fff"),scale:2});
  const ov=el("div",{className:"cropov"}),cv=el("canvas"),box=el("div",{className:"cropbox"}),tip=el("div",{className:"croptip",textContent:"ลากเลือกพื้นที่ที่ต้องการ (Esc เพื่อยกเลิก)"});
  cv.width=shot.width;cv.height=shot.height;cv.getContext("2d").drawImage(shot,0,0);ov.append(cv,box,tip);document.body.append(ov);
  const done=()=>{ov.remove();removeEventListener("keydown",esc)},esc=e=>{if(e.key==="Escape")done()};addEventListener("keydown",esc);
  let a=null;
  cv.onpointerdown=e=>{e.preventDefault();cv.setPointerCapture(e.pointerId);a={x:e.clientX,y:e.clientY,r:cv.getBoundingClientRect()};box.style.display="block"};
  cv.onpointermove=e=>{if(a)Object.assign(box.style,{left:Math.min(a.x,e.clientX)+"px",top:Math.min(a.y,e.clientY)+"px",width:Math.abs(e.clientX-a.x)+"px",height:Math.abs(e.clientY-a.y)+"px"})};
  cv.onpointerup=async e=>{if(!a)return;const r=a.r,k=cv.width/r.width,
    x0=Math.max(r.left,Math.min(a.x,e.clientX)),y0=Math.max(r.top,Math.min(a.y,e.clientY)),x1=Math.min(r.right,Math.max(a.x,e.clientX)),y1=Math.min(r.bottom,Math.max(a.y,e.clientY));a=null;
    if(x1-x0<10||y1-y0<10){box.style.display="none";return}
    const c=el("canvas");c.width=Math.round((x1-x0)*k);c.height=Math.round((y1-y0)*k);
    c.getContext("2d").drawImage(cv,(x0-r.left)*k,(y0-r.top)*k,c.width,c.height,0,0,c.width,c.height);
    done();try{await toPdf([c],pdfName("crop"))}catch(err){BIDialog.alert(err.message)}};
}
$("pdf").onclick=()=>{$("pdfmenu").hidden=!$("pdfmenu").hidden};
$("pdfpage").onclick=async()=>{$("pdfmenu").hidden=true;try{await lib(H2C,()=>window.html2canvas);await toPdf([await html2canvas($("canvas"),{scale:2,backgroundColor:getComputedStyle(document.body).backgroundColor})],pdfName("report"))}catch(e){BIDialog.alert(e.message)}};
addEventListener("click",e=>{if(!$("pdfwrap").contains(e.target))$("pdfmenu").hidden=true});
$("pdfall").onclick=async()=>{$("pdfmenu").hidden=true;if(!charts.length)return;try{await toPdf(chartPages(),pdfName("charts"))}catch(e){BIDialog.alert(e.message)}};
$("pdfcrop").onclick=async()=>{$("pdfmenu").hidden=true;try{await cropPdf()}catch(e){BIDialog.alert(e.message)}};
$("lock").onclick=e=>{locked=!locked;$("grid").classList.toggle("locked",locked);e.currentTarget.setAttribute("aria-pressed",locked);e.currentTarget.textContent=locked?"ปลดล็อกตำแหน่ง":"ล็อกตำแหน่ง"};
$("snap").onclick=e=>{snap=!snap;e.currentTarget.setAttribute("aria-pressed",snap)};
const HB=["hbar","stackbar","stackbar100"],ST=["stackcol","stackcol100","stackbar","stackbar100"],SPLIT=["bar","hbar","line","area","radar",...ST],REFT=["bar","stackcol","line","area"];
const TYPES=[["bar","คอลัมน์แบบกลุ่ม","M5 20V12M12 20V5M19 20V9"],["stackcol","คอลัมน์ซ้อน (ใช้คู่กับ แยกตาม)","M5 20v-5M5 12v-3M12 20v-8M12 9V5M19 20v-4M19 13v-3"],["stackcol100","คอลัมน์ซ้อน 100%","M5 20v-9M5 8V4M12 20v-5M12 12V4M19 20v-11M19 6V4"],
 ["hbar","แท่งแนวนอนแบบกลุ่ม","M4 5h8M4 12h15M4 19h11"],["stackbar","แท่งแนวนอนซ้อน","M4 5h5M12 5h3M4 12h8M15 12h5M4 19h4M11 19h3"],["stackbar100","แท่งแนวนอนซ้อน 100%","M4 5h9M16 5h4M4 12h5M12 12h8M4 19h11M18 19h2"],
 ["line","เส้น","M3 17l5-6 4 3 8-9"],["area","พื้นที่","M3 19v-4l5-4 4 3 8-8v13z"],["pie","วงกลม","M12 3v9h9A9 9 0 1 1 12 3z"],
 ["doughnut","โดนัท","M12 3a9 9 0 1 0 9 9h-5a4 4 0 1 1-4-4z"],["radar","เรดาร์","M12 3l8 6-3 10H7L4 9z"],["polarArea","โพลาร์","M12 12V3M12 12l8 5M12 12l-8 5"]];
if(typeof BIAdvanced!=="undefined")TYPES.push(...BIAdvanced.types);
function norm100(s,labels,sets){if(!/100$/.test(s.type))return;
  labels.forEach((_,j)=>{const tot=sumFinite(sets.map(g=>g.data[j]).filter(Number.isFinite).map(Math.abs));
    sets.forEach(g=>{const v=g.data[j];g.data[j]=Number.isFinite(v)&&Number.isFinite(tot)&&tot>0?v/tot*100:null})})}
function refLines(s,sets,labels){
  if(!REFT.includes(s.type))return [];const out=[];
  const ref=(label,v,c)=>out.push({type:"line",label,data:labels.map(()=>v),borderColor:c,borderDash:[6,4],borderWidth:2,pointRadius:0,fill:false,order:-1});
  if(s.avg){const v=sets[0].data.filter(x=>typeof x==="number");if(v.length)ref("ค่าเฉลี่ยของจุดกราฟ"+(sets[0].name===null?"":": "+(sets[0].name||"(ว่าง)")),sumFinite(v)/v.length,"#E66C37")}
  const target=s[targetKey(s)];if(target!=null&&target!==""&&Number.isFinite(+target))ref("เป้าหมาย",+target,"#D64550");
  return out}
let vtab="build";
const pick=id=>{if(chartViews.has(id)&&chartConfigs.has(id)&&selectedChartId!==id){selectedChartId=id;mountPane()}};
const visualHeading=(s,c)=>(s.title||c._name.placeholder||s.y||"กราฟ");
function updateVisualHeading(s,c){const heading=$("vbody").querySelector(".visual-target-title");if(heading)heading.textContent=visualHeading(s,c)}
function mountPane(){
  if(!chartViews.size){renderChartSummary(null);$("vbody").replaceChildren();syncChartFilterButton();buildFilters(true);return}
  if(!chartViews.has(selectedChartId))selectedChartId=specs.find(s=>chartViews.has(s.chartId))?.chartId??null;
  for(const [id,v] of chartViews)v.card.classList.toggle("sel",id===selectedChartId);
  const view=chartViews.get(selectedChartId);if(!view)return;
  const c=view.card,s=chartConfigs.get(selectedChartId),set=c._set,ts=set.querySelector("[data-k=type] select"),parts=[],vb=$("vbody");
  const active=()=>isActiveChart(c,s),target=el("div",{className:"visual-target"});target.append(el("span",{textContent:"กำลังแก้ไขกราฟ"}),el("strong",{className:"visual-target-title",textContent:visualHeading(s,c)}));parts.push(target);
  renderChartSummary(c._summary?.());syncChartFilterButton();buildFilters();syncSelectedReportData();
  vb.dataset.tab=vtab;[...$("vtabs").children].forEach(b=>b.setAttribute("aria-pressed",b.dataset.t===vtab));
  const fld=(txt,node)=>{const l=el("label",{textContent:txt});l.append(node);return l};
  const repaint=()=>{if(active())ts.dispatchEvent(new Event("change"))};
  const percent=isStack100(s),mode=displayMode(s);
  const unitBox=el("div",{className:"visual-display"}),unitLabel=el("label",{textContent:"แสดงค่าเป็น"}),unitSelect=el("select",{ariaLabel:"แสดงค่าเป็น"});
  unitSelect.append(...(percent?[["stack100","สัดส่วนภายในแต่ละกลุ่ม (100%)"]]:displayModes).map(([value,textContent])=>el("option",{value,textContent})));
  unitSelect.value=mode;unitSelect.disabled=percent;
  const unitHint=el("p",{className:"visual-display-hint"}),updateHint=()=>{
    const v=unitSelect.value;unitHint.textContent=v==="stack100"?"กราฟซ้อน 100% คำนวณภายในแต่ละแกน":v==="total"?"เทียบผลรวมของค่าที่กราฟแสดงหลังกรอง":v==="max"?"เทียบค่าสูงสุดของค่าที่กราฟแสดงหลังกรอง":"แสดงค่าจากการคำนวณโดยตรง";
  };
  unitSelect.onchange=()=>{if(!active())return;c._display(unitSelect.value);updateHint();mountPane()};
  updateHint();unitLabel.append(unitSelect);unitBox.append(unitLabel,unitHint);parts.push(unitBox);
  // Make sorting visible even when Format or Analytics is selected.
  const sorting=el("div",{className:"visual-sort"}),sortTitle=el("div",{className:"visual-sort-title",textContent:"เรียงลำดับกราฟ"}),sortButtons=el("div",{className:"visual-sort-options"});
  sortButtons.setAttribute("role","group");sortButtons.setAttribute("aria-label","เรียงลำดับกราฟที่เลือก");
  const options=[["valueAsc","↑ น้อยไปมาก","เรียงตามค่าที่คำนวณจากน้อยไปมาก"],["value","↓ มากไปน้อย","เรียงตามค่าที่คำนวณจากมากไปน้อย"],["x","ตามแกน","เรียงตามชื่อหรือวันที่ของแกน"],["none","ตามข้อมูล","เรียงตามลำดับที่พบในข้อมูล"]];
  const updateSort=()=>[...sortButtons.children].forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.sort===(s.sort||"x"))));
  for(const [value,label,help] of options){
    const b=el("button",{type:"button",className:"btn-secondary",textContent:label,title:help,onclick:()=>{if(!active())return;c._sort(value);updateSort()}});
    b.dataset.sort=value;sortButtons.append(b);
  }
  updateSort();sorting.append(sortTitle,sortButtons);parts.push(sorting);
  if(vtab==="build"){
    const tg=el("div",{className:"tg"});
    TYPES.forEach(([v,n,d])=>{const b=el("button",{title:n,innerHTML:icon(d),onclick:()=>{if(!active())return;ts.value=v;repaint()}});b.setAttribute("aria-label",n);b.setAttribute("aria-pressed",v===s.type);tg.append(b)});
    parts.push(tg);
  }
  if(vtab==="format"){
    const ti=el("input",{value:s.title||"",placeholder:c._name.placeholder,oninput:()=>{if(!active())return;c._name.value=ti.value;c._name.dispatchEvent(new Event("input"))}});
    parts.push(fld("หัวข้อ",ti));
  }
  parts.push(set);
  if(typeof BIAdvanced!=="undefined"&&BIAdvanced.has(s.type))parts.push(advancedVisualControls(s,raw,model,(key,value)=>{if(!active())return;s[key]=value;if(key==="comboField")s.comboAgg=recommendedAgg(value);view.paint();mountPane()}));
  const ratioSlot=el("div");const buildRatio=()=>ratioSlot.replaceChildren(ratioControls(s,raw,model,()=>{if(active())view.paint()},active));buildRatio();
  const semanticChanged=()=>{if(!active())return;view.paint();buildRatio()};
  parts.push(ratioSlot);
  parts.push(semanticControls(s,raw,model,semanticChanged,active));

  if(vtab==="analytics"){
    if(!REFT.includes(s.type))parts.push(el("p",{textContent:"ใช้ได้กับคอลัมน์ คอลัมน์ซ้อน เส้น และพื้นที่"}));
    else{
      const cb=el("input",{type:"checkbox",checked:!!s.avg,onchange:()=>{if(!active())return;s.avg=cb.checked;repaint()}}),lb=el("label");lb.append(cb," เส้นค่าเฉลี่ย");
      const key=targetKey(s),tn=el("input",{type:"number",value:s[key]??"",placeholder:"ค่าเป้าหมาย",oninput:()=>{if(!active())return;s[key]=tn.value;repaint()}});
      parts.push(lb,fld(mode==="actual"?(isRatioMetric(s)?"เส้นเป้าหมาย (0.15 = 15%)":"เส้นเป้าหมาย"):"เส้นเป้าหมาย (%)",tn));
    }
  }
  vb.replaceChildren(...parts);
}
$("vtabs").onclick=e=>{const b=e.target.closest("button");if(b){vtab=b.dataset.t;mountPane()}};
/* Desktop visibility is remembered; compact screens use one dismissible sheet. */
(()=>{
  const compact=matchMedia("(max-width: 1000px)"),ids=["p-filters","p-viz"],desktop={};
  const backdrop=el("button",{id:"report-pane-backdrop",type:"button",hidden:true,ariaLabel:"ปิดแผงเครื่องมือ"});
  $("rbody").append(backdrop);
  let mobilePane=null;
  function render(){
    const small=compact.matches;
    for(const id of ids){
      const pane=$(id),toggle=$(id+"-toggle"),label=id==="p-filters"?"Filters":"Visualizations";
      const show=small?mobilePane===id:desktop[id];
      pane.hidden=!show;toggle.setAttribute("aria-expanded",String(show));toggle.setAttribute("aria-pressed",String(show));toggle.title=(show?"ซ่อน ":"เปิด ")+label;
      if(small&&show){pane.setAttribute("role","dialog");pane.setAttribute("aria-modal","true")}else{pane.removeAttribute("role");pane.removeAttribute("aria-modal")}
    }
    backdrop.hidden=!small||!mobilePane||$("report").hidden;
    document.body.classList.toggle("report-sheet-open",!backdrop.hidden);
  }
  function closeMobile(focus=false){const id=mobilePane;mobilePane=null;render();if(focus&&id)$(id+"-toggle").focus({preventScroll:true})}
  for(const id of ids){
    const key="mini-bi-report-"+id+"-hidden";desktop[id]=true;try{desktop[id]=localStorage.getItem(key)!=="1"}catch{}
    function change(show){
      if(compact.matches){if(show){mobilePane=id;render();$(id+"-close").focus({preventScroll:true})}else closeMobile(true)}
      else{desktop[id]=show;render();try{localStorage.setItem(key,show?"0":"1")}catch{}}
    }
    $(id+"-toggle").onclick=()=>change($(id).hidden);
    $(id+"-close").onclick=()=>{change(false);$(id+"-toggle").focus({preventScroll:true})};
  }
  backdrop.onclick=()=>closeMobile(true);
  compact.addEventListener("change",()=>closeMobile());
  new MutationObserver(()=>{if($("report").hidden)closeMobile()}).observe($("report"),{attributes:true,attributeFilter:["hidden"]});
  document.addEventListener("keydown",e=>{
    if(!compact.matches||!mobilePane)return;
    if(e.key==="Escape"){e.preventDefault();closeMobile(true);return}
    if(e.key==="Tab"){const nodes=[...$(mobilePane).querySelectorAll("button:not([disabled]),input:not([disabled]),select:not([disabled]),summary,[tabindex='0']")].filter(n=>n.getClientRects().length);if(!nodes.length)return;const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&(document.activeElement===first||!$(mobilePane).contains(document.activeElement))){e.preventDefault();last.focus()}else if(!e.shiftKey&&(document.activeElement===last||!$(mobilePane).contains(document.activeElement))){e.preventDefault();first.focus()}}
  });
  render();
})();
const osDark=matchMedia("(prefers-color-scheme:dark)"),themeSet=()=>document.documentElement.dataset.theme||"auto";
function chartTheme(){
  if(!window.Chart)return;const dk=themeSet()==="auto"?osDark.matches:themeSet()==="dark";
  Chart.defaults.font.family="'Segoe UI','Leelawadee UI','Noto Sans Thai',system-ui,sans-serif";
  Chart.defaults.color=dk?"#c8c6c4":"#605e5c";Chart.defaults.borderColor=dk?"#3b3a39":"#e1dfdd";
}
function restyle(){chartTheme();if(raw.length&&!$("app").hidden&&!$("report").hidden)draw()}
function setTheme(m){
  if(m==="light"||m==="dark")document.documentElement.dataset.theme=m;else delete document.documentElement.dataset.theme;
  try{localStorage.setItem("mini-bi-theme",m)}catch{}
  [...$("theme").children].forEach(b=>b.setAttribute("aria-pressed",b.dataset.m===themeSet()));restyle();
}
$("theme").onclick=e=>{const b=e.target.closest("button");if(b)setTheme(b.dataset.m)};
osDark.addEventListener("change",()=>{if(themeSet()==="auto")restyle()});
[...$("theme").children].forEach(b=>b.setAttribute("aria-pressed",b.dataset.m===themeSet()));chartTheme();



