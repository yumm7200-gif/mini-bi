const $=id=>document.getElementById(id);
const el=(t,p={})=>Object.assign(document.createElement(t),p);
let reportSlicers=[];
let book,bookName,kpi=[],current="",timer,raw=[],cols=[],specs=[],charts=[],filters={};
/* Stable, independent chart configs. The specs array remains the persisted order;
   lookup and selection always use IDs, never a card's array index. */
const chartConfigs=new Map(),chartViews=new Map();
let selectedChartId=null,chartSeq=0;
const cloneChartConfig=spec=>JSON.parse(JSON.stringify(spec));
function newChartId(){return typeof globalThis.crypto?.randomUUID==="function"?globalThis.crypto.randomUUID():"chart-"+Date.now().toString(36)+"-"+(++chartSeq)}
function reconcileChartConfigs(){
  chartConfigs.clear();const objects=new Set();
  specs=specs.map(spec=>{
    if(objects.has(spec))spec=cloneChartConfig(spec);
    objects.add(spec);
    if(typeof spec.chartId!=="string"||!spec.chartId||chartConfigs.has(spec.chartId)){
      do{spec.chartId=newChartId()}while(chartConfigs.has(spec.chartId));
    }
    chartConfigs.set(spec.chartId,spec);return spec;
  });
  if(!chartConfigs.has(selectedChartId))selectedChartId=specs[0]?.chartId??null;
}
function newReportConfig(template){
  const spec=cloneChartConfig(template);
  delete spec.title;delete spec.pos;delete spec.z;delete spec.chartId;delete spec.pointFilter;delete spec.canvasFilters;delete spec.suggestionKey;delete spec.dismissedWarning;
  do{spec.chartId=newChartId()}while(chartConfigs.has(spec.chartId));
  return spec;
}
const isCurrentChart=(card,s)=>chartConfigs.get(s.chartId)===s&&chartViews.get(s.chartId)?.card===card;
const isActiveChart=(card,s)=>isCurrentChart(card,s)&&selectedChartId===s.chartId;
function addReportChart(template=chartConfigs.get(selectedChartId)||specs.at(-1),recommendation=null){
  if(!template)return;
  const spec=newReportConfig(template);if(recommendation)spec.suggestionKey=recommendation;specs.push(spec);draw();showSuggest();
  const card=chartViews.get(spec.chartId)?.card;
  if(card)card.scrollIntoView({block:"nearest"})
}
function removeReportChart(id){
  const i=specs.findIndex(s=>s.chartId===id);if(i<0||specs.length<=1)return;
  specs.splice(i,1);if(selectedChartId===id)selectedChartId=specs[0]?.chartId??null;
  draw();showSuggest();
}
const blank=v=>v==null||(typeof v==="string"&&v.trim()==="");
const cellKey=v=>blank(v)?"":String(v);
// Serialized by chart ID. Legacy page-wide filters are assigned only to the first chart.
function migrateReportFilters(record,visuals){
  if(!record||record.filterScope==="visual"||!visuals?.length)return;
  const fields=Object.entries(record.filters||{}).filter(([column,f])=>f&&!(record.cross||[]).includes(column)).map(([column,f])=>({column,values:[...new Set((f.set||f.values||[]).map(cellKey))],min:f.min??"",max:f.max??""})).filter(f=>f.values.length||f.min!==""||f.max!=="");
  const search=String(record.search||""),first=visuals[0];
  if(!first.canvasFilters&&(search||fields.length))first.canvasFilters={search,fields};
}
function normalizeReportRecord(record){
  if(record.filterScope==="visual")return record;
  const visuals=(record.specs||[]).map(cloneChartConfig);migrateReportFilters(record,visuals);
  return {...record,specs:visuals,filterScope:"visual",search:"",filters:{}};
}
function visualFilters(s){
  if(!s)return {search:"",fields:[]};
  if(!s.canvasFilters)s.canvasFilters={search:"",fields:[]};
  if(!Array.isArray(s.canvasFilters.fields))s.canvasFilters.fields=[];
  return s.canvasFilters;
}
function reportFilterField(s,column,create=false){
  const bag=visualFilters(s);let f=bag.fields.find(x=>x.column===column);
  if(!f&&create){f={column,values:[],min:"",max:""};bag.fields.push(f)}
  return f;
}
const schemaColumns=rows=>{const names=new Set();for(const row of rows)for(const key of Object.keys(row||{}))names.add(key);return [...names]};
// Compensated sum reduces rounding loss when adding values of very different sizes.
const sumFinite=values=>{let sum=0,err=0;for(const value of values){const next=sum+value;err+=Math.abs(sum)>=Math.abs(value)?(sum-next)+value:(value-next)+sum;sum=next}return sum+err};
const num=v=>{
  if(typeof v==="number")return Number.isFinite(v)?v:NaN;
  if(typeof v!=="string"||blank(v))return NaN;
  let t=v.trim(),neg=false;
  if(/^\(.*\)$/.test(t)){neg=true;t=t.slice(1,-1).trim()}
  const percent=/%$/.test(t);if(percent)t=t.slice(0,-1).trim();
  if(percent&&/฿|\$|€|THB|USD|EUR|บาท/i.test(t))return NaN;
  t=t.replace(/^(?:฿|\$|€|THB|USD|EUR)\s*/i,"").replace(/\s*(?:บาท|฿|\$|€|THB|USD|EUR)$/i,"").trim();
  if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(t)&&! /^[+-]?\.\d+(?:e[+-]?\d+)?$/i.test(t))return NaN;
  if(neg&&/^[+-]/.test(t))return NaN;
  const n=Number(t.replace(/,/g,""))*(neg?-1:1)/(percent?100:1);return Number.isFinite(n)?n:NaN;
};
const day=v=>{const t=String(v??"").trim();let m=t.match(/^(\d{4})-(\d\d?)-(\d\d?)(?:[T ]\d{2}:\d{2}.*)?$/),y,mo,d;
  if(m)[,y,mo,d]=m;else if(m=t.match(/^(\d\d?)\/(\d\d?)\/(\d{4})$/))[,d,mo,y]=m;else return "";
  y=+y;mo=+mo;d=+d;if(y>2400)y-=543;
  if(y<1||mo<1||mo>12||d<1)return "";
  const leap=y%4===0&&(y%100!==0||y%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  if(d>days[mo-1])return "";return String(y).padStart(4,"0")+"-"+String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0")};
const mostly=(c,ok)=>{const v=raw.map(r=>r[c]).filter(v=>!blank(v));return v.length>0&&v.filter(ok).length>=v.length*.8};
const MONTHS="ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.".split(" ");
const order=(a,b)=>{
  a=cellKey(a);b=cellKey(b);if(!a||!b)return !a&&!b?0:!a?1:-1;
  const i=MONTHS.indexOf(a),j=MONTHS.indexOf(b),da=day(a),db=day(b);
  if(i>=0||j>=0)return i>=0&&j>=0?i-j:i>=0?-1:1;
  if(da||db)return da&&db?da.localeCompare(db):da?-1:1;
  const na=num(a),nb=num(b);
  if(Number.isFinite(na)||Number.isFinite(nb))return Number.isFinite(na)&&Number.isFinite(nb)?na-nb:Number.isFinite(na)?-1:1;
  return a.localeCompare(b,"th",{numeric:true});
};
const numeric=()=>cols.filter(c=>mostly(c,v=>Number.isFinite(num(v))));
// Data type describes storage/parseability. Semantic type describes intended use.
const semanticName=c=>String(c??"").replace(/([a-z0-9])([A-Z])/g,"$1 $2").replace(/[_-]+/g," ").toLowerCase();
function columnMetadata(c,rows=raw,meta=rows===raw?model:{},spec){
  const v=[];for(const r of rows){if(!blank(r[c]))v.push(r[c]);if(v.length===200)break}
  const n=v.length,explicit=meta?.types&&Object.hasOwn(meta.types,c)?meta.types[c]:null,key=semanticName(c);
  const numeric=n>0&&v.filter(x=>Number.isFinite(num(x))).length>=n*.8;
  const date=n>0&&v.filter(x=>!!day(x)).length>=n*.8;
  const percentText=v.filter(x=>typeof x==="string"&&/%\s*\)?$/.test(x.trim())&&Number.isFinite(num(x))).length;
  const formatted=Array.isArray(meta?.percentColumns)&&meta.percentColumns.includes(c);
  const dataType=explicit==="text"?"text":explicit==="date"?"date":explicit==="num"||explicit==="currency"?"numeric":date?"date":numeric?"numeric":"text";
  const identifier=/รหัส|เลขที่|เบอร์|^ปี|\b(?:id|identifier|sku|code|serial|barcode|year|postcode|zip)\b/i.test(key)||n>0&&v.filter(x=>typeof x==="string"&&/^0\d+$/.test(x.trim())).length>=n*.8;
  let semanticType=dataType,ratio=false,mixed=false;
  if(dataType==="date")semanticType="date";
  else if(identifier)semanticType="identifier";
  else if(dataType==="numeric"){
    if(formatted||percentText){semanticType="percent";ratio=true;mixed=percentText>0&&percentText<n&&!formatted}
    else if(/ต่อหน่วย|อัตรา|เปอร์เซ็นต์|ร้อยละ|%|\b(?:rate|ratio|pct|percent(?:age)?|unit price)\b/i.test(key))semanticType=/เปอร์เซ็นต์|ร้อยละ|%|\b(?:pct|percent(?:age)?)\b/i.test(key)?"percent":"rate";
    else if(explicit==="currency"||/ยอดเงิน|ยอดขาย|รายได้|ต้นทุน|ค่าใช้จ่าย|กำไร|ราคา|บาท|\b(?:revenue|sales|cost|profit|price|currency|thb|usd|eur)\b/i.test(key)||n>0&&v.filter(x=>typeof x==="string"&&/฿|\$|€|บาท|\b(?:THB|USD|EUR)\b/i.test(x)).length>=n*.8)semanticType="currency";
    else if(/จำนวน|ปริมาณ|ชิ้น|คงเหลือ|\b(?:qty|quantity|units|stock|count)\b/i.test(key))semanticType="quantity";
    else semanticType="amount";
  }else semanticType="category";
  const kind=semanticType;
  const perUnit=/ต่อหน่วย|ต่อชิ้น|ต่อรายการ|ราคาต่อ|ต้นทุนต่อ|\b(?:unit price|unit cost|price per|cost per|per unit|per item|average|avg)\b/i.test(key);
  const total=/รวม|ยอด|\b(?:total|extended|amount|revenue|sales)\b/i.test(key);
  const snapshot=/คงเหลือ|ยอดคงค้าง|ยอดคงเหลือ|\b(?:balance|inventory|stock|snapshot|on hand)\b/i.test(key);
  const semantic=kind==="identifier"||kind==="category"||kind==="date"?"identifier":kind==="percent"||kind==="rate"||perUnit||(!total&&/ราคา|\bprice\b/i.test(key))?"non_additive":snapshot?"semi_additive":"additive";
  const inferred={dataType,semanticType:semantic,kind,ratio,mixed,defaultAgg:semantic==="identifier"?(kind==="date"?"none":"count"):semantic==="non_additive"?"avg":semantic==="semi_additive"?"none":"sum"};
  const override=spec?.semanticColumns?.find(x=>x.column===c);
  return override?{...inferred,...(SEM_DATA.some(([v])=>v===override.dataType)?{dataType:override.dataType}:{}),...(SEM_TYPES.some(([v])=>v===override.semanticType)?{semanticType:override.semanticType}:{}),...(SEM_AGGS.some(([v])=>v===override.defaultAgg)?{defaultAgg:override.defaultAgg}:{})}:inferred;
}
const SEM_DATA=[["text","ข้อความ"],["numeric","ตัวเลข"],["date","วันที่"]];
const SEM_TYPES=[["additive","Additive — บวกสะสมได้"],["non_additive","Non-additive — ไม่ควรบวกสะสม"],["semi_additive","Semi-additive — บวกได้บางมิติ"],["identifier","Identifier — รหัส / หมวดหมู่"]];
const SEM_AGGS=[["sum","ผลรวม"],["avg","ค่าเฉลี่ย"],["count","นับจำนวน"],["none","ไม่กำหนดค่าแนะนำ"]];
const RATIO_AGG=["ratio","อัตราส่วนจากผลรวม (Ratio Measure)"];
const isId=c=>columnMetadata(c).kind==="identifier";
const isRate=c=>["rate","percent"].includes(columnMetadata(c).kind);
function recommendedAgg(c,rows=raw,meta=rows===raw?model:{},spec){
  const m=columnMetadata(c,rows,meta,spec);
  return m.defaultAgg!=="none"?m.defaultAgg:m.kind==="date"?"countd":m.semanticType==="semi_additive"?"avg":"count";
}
function columnBadge(c,rows=raw,meta=rows===raw?model:{},spec){
  const m=columnMetadata(c,rows,meta,spec);
  if(m.dataType==="date")return "วันที่";if(m.dataType==="text")return m.kind==="identifier"?"รหัส":"ข้อความ";if(m.semanticType==="identifier")return "รหัส";
  return ({identifier:"รหัส",percent:"%",rate:"อัตรา",currency:"เงิน",quantity:"จำนวน",date:"วันที่",category:"ข้อความ",amount:"ตัวเลข"})[m.kind]||"ข้อความ";
}
const columnOption=(c,rows=raw,meta=rows===raw?model:{},spec)=>[c,c+" ["+columnBadge(c,rows,meta,spec)+"]"];
function setColumnSemantic(spec,column,patch,rows,meta){
  const prior=columnMetadata(column,rows,meta,spec),next={column,dataType:prior.dataType,semanticType:prior.semanticType,defaultAgg:prior.defaultAgg,...patch};
  spec.semanticColumns=[...(spec.semanticColumns||[]).filter(x=>x.column!==column),next];
  return next;
}
const metricRecommendation=(s,rows,meta)=>columnMetadata(s.y,rows,meta,s).defaultAgg==="none"?"ไม่กำหนดค่าแนะนำ":aggregationLabel(recommendedAgg(s.y,rows,meta,s));
function setAggregation(s,agg,rows=raw,meta=rows===raw?model:{}){
  s.agg=agg;s.aggManual=true;
  if(agg==="ratio"&&!s.ratioMeasure){
    const numeric=schemaColumns(rows).filter(c=>columnMetadata(c,rows,meta,s).dataType==="numeric");
    s.ratioMeasure={numerator:numeric.includes(s.y)?s.y:numeric[0]||"",denominator:"",format:"number"};
  }
}
function ratioResult(rows,s){
  const {numerator,denominator}=s.ratioMeasure||{};if(!numerator||!denominator)return null;
  const sums=[numerator,denominator].map(c=>{const values=rows.map(r=>num(r[c])).filter(Number.isFinite);return values.length?sumFinite(values):null});
  if(sums.some(v=>!Number.isFinite(v))||sums[1]===0)return null;
  const result=sums[0]/sums[1];return Number.isFinite(result)?result:null;
}
const ratioConfigured=(s,names)=>!!s.ratioMeasure?.numerator&&!!s.ratioMeasure?.denominator&&names.includes(s.ratioMeasure.numerator)&&names.includes(s.ratioMeasure.denominator);
const metricLabel=(s,meta)=>s.agg==="ratio"?(s.ratioMeasure?.numerator||"ตัวตั้ง")+" ÷ "+(s.ratioMeasure?.denominator||"ตัวหาร"):meta?.m?.[s.y]?s.y:s.agg==="count"?"จำนวนแถว":aggregationLabel(s.agg)+" "+s.y;
// Editor is bound to the owning chart/draft; updates never edit the source schema.
function semanticControls(s,rows,meta,onChange,active=()=>true){
  const names=schemaColumns(rows),box=el("details",{className:"semantic-controls"});box.append(el("summary",{textContent:"Semantic Layer"}));
  let column=names.includes(s.y)?s.y:names[0]||"";
  const pane=el("div");box.append(pane);
  const field=(label,options,value,fn)=>{const l=el("label",{className:"semantic-field"}),q=el("select");q.append(...options.map(([v,t])=>el("option",{value:v,textContent:t})));q.value=value;q.onchange=()=>{if(active())fn(q.value)};l.append(el("span",{textContent:label}),q);pane.append(l)};
  function build(){pane.replaceChildren();field("คอลัมน์",names.map(c=>columnOption(c,rows,meta,s)),column,v=>{column=v;build()});if(!column)return;
    const m=columnMetadata(column,rows,meta,s),patch=(key,v)=>{setColumnSemantic(s,column,{[key]:v},rows,meta);onChange();build()};
    field("Data Type",SEM_DATA,m.dataType,v=>patch("dataType",v));field("Semantic Type",SEM_TYPES,m.semanticType,v=>patch("semanticType",v));field("Default Aggregation",SEM_AGGS,m.defaultAgg,v=>patch("defaultAgg",v));
    pane.append(el("p",{className:"visual-display-hint",textContent:"เฉพาะกราฟนี้ · ไม่เปลี่ยนวิธีคำนวณปัจจุบัน"}));
    pane.append(el("button",{type:"button",textContent:"ใช้ค่าแนะนำกับกราฟนี้",onclick:()=>{if(!active()||column!==s.y||m.defaultAgg==="none")return;setAggregation(s,m.defaultAgg,rows,meta);onChange();build()},disabled:column!==s.y||m.defaultAgg==="none"}));
    pane.append(el("button",{type:"button",textContent:"คืนค่าอัตโนมัติ",onclick:()=>{if(!active())return;s.semanticColumns=(s.semanticColumns||[]).filter(x=>x.column!==column);onChange();build()}}));
  }build();return box;
}
function ratioControls(s,rows,meta,onChange,active=()=>true){
  const box=el("div",{className:"ratio-controls"});box.hidden=s.agg!=="ratio";if(box.hidden)return box;
  const r=s.ratioMeasure||{},names=schemaColumns(rows).map(c=>columnOption(c,rows,meta,s));
  const field=(label,key,options,value)=>{const l=el("label",{className:"semantic-field"}),q=el("select");q.append(...options.map(([v,t])=>el("option",{value:v,textContent:t})));q.value=value;q.onchange=()=>{if(!active())return;s.ratioMeasure={...s.ratioMeasure,[key]:q.value};onChange()};l.append(el("span",{textContent:label}),q);box.append(l)};
  box.append(el("strong",{textContent:"SUM(ตัวตั้ง) ÷ SUM(ตัวหาร)"}));field("ตัวตั้ง","numerator",[["","เลือกคอลัมน์"],...names],r.numerator||"");field("ตัวหาร","denominator",[["","เลือกคอลัมน์"],...names],r.denominator||"");field("รูปแบบอัตราส่วน","format",[["number","ตัวเลข / ราคาต่อหน่วย"],["percent","เปอร์เซ็นต์ (%)"]],r.format||"number");return box;
}
function warningSignature(s,message){return JSON.stringify([s.chartId,s.type,s.x,s.y,s.agg,s.series,s.ratioMeasure,s.semanticColumns,message])}
function renderSoftWarning(node,s,message,onDismiss){
  const key=warningSignature(s,message);node.replaceChildren();node.textContent=message;node.hidden=!message||s.dismissedWarning===key;if(node.hidden)return;
  const close=el("button",{type:"button",className:"soft-warning-close",textContent:"×",ariaLabel:"ปิดคำเตือนกราฟนี้",title:"ปิดคำเตือนกราฟนี้"});close.onpointerdown=e=>e.stopPropagation();close.onclick=e=>{e?.stopPropagation();s.dismissedWarning=key;node.hidden=true;onDismiss?.()};node.append(close);
}
function recommendedVisualPreset(rows=raw,meta=rows===raw?model:{},type="bar",spec){
  const names=schemaColumns(rows).filter(c=>!(meta?.h||[]).includes(c));
  const info=names.map(c=>{const m=columnMetadata(c,rows,meta,spec),values=new Set();for(const r of rows.slice(0,2000)){if(!blank(r[c]))values.add(cellKey(r[c]));if(values.size>250)break}return {c,...m,unique:values.size}});
  const category=info.filter(m=>m.kind==="category"),dates=info.filter(m=>m.dataType==="date");
  // Repeated, moderate-cardinality categories are more readable than unique descriptions.
  category.sort((a,b)=>{const score=m=>m.unique>1&&m.unique<=30?0:m.unique===1?2:1;return score(a)-score(b)||a.unique-b.unique});
  const axis=(["line","area"].includes(type)?dates[0]||category[0]:category[0]||dates[0])?.c||"";
  const rank=m=>m.kind==="currency"?0:m.kind==="quantity"?1:m.kind==="amount"?2:["rate","percent"].includes(m.kind)?3:4;
  const metrics=info.filter(m=>m.dataType==="numeric"&&m.semanticType!=="identifier").sort((a,b)=>rank(a)-rank(b));
  const value=metrics[0]?.c||info.find(m=>m.kind==="identifier")?.c||category.find(m=>m.c!==axis)?.c||axis||info[0]?.c||"";
  return {x:axis,y:value,agg:recommendedAgg(value,rows,meta,spec),bucket:axis&&dates.some(m=>m.c===axis)&&["line","area"].includes(type)?"month":""};
}
function applyVisualPreset(spec,rows=raw,meta=rows===raw?model:{}){
  const preset=recommendedVisualPreset(rows,meta,spec.type,spec),axisChanged=spec.x!==preset.x||String(spec.bucket||"")!==preset.bucket;
  Object.assign(spec,preset);spec.axisManual=false;spec.aggManual=false;if(axisChanged)delete spec.pointFilter;return spec;
}
function changeVisualMetric(s,y,rows=raw,meta=rows===raw?model:{}){
  if(s.y===y)return;
  s.y=y;if(!meta?.m?.[y]&&(columnMetadata(y,rows,meta,s).defaultAgg!=="none"||s.agg==="ratio"))s.agg=recommendedAgg(y,rows,meta,s);s.aggManual=false;
}
const isRatioMetric=(s,rows=raw,meta=rows===raw?model:{})=>s.agg==="ratio"?s.ratioMeasure?.format==="percent":!meta?.m?.[s.y]&&!["count","countd"].includes(s.agg)&&columnMetadata(s.y,rows,meta,s).ratio;
const measures=()=>numeric().filter(c=>!isId(c)&&!mostly(c,day)).sort((a,b)=>/ยอด|ขาย|กำไร|sales|profit/i.test(b)-/ยอด|ขาย|กำไร|sales|profit/i.test(a));
function suggestionKey(p){return JSON.stringify([p.type,p.x,p.y,p.agg,p.series||"",p.bucket||""])}
function suggestionPlaced(p,visuals=specs){const key=suggestionKey(p);return visuals.some(s=>s.suggestionKey===key||suggestionKey(s)===key)}
function suggest(){
  const list=[],names=cols.filter(c=>!(model.h||[]).includes(c)),meta=names.map(c=>({c,...columnMetadata(c)}));
  const cats=meta.filter(m=>m.kind==="category").map(m=>[m.c,new Set(raw.map(r=>cellKey(r[m.c]))).size]).filter(p=>p[1]>1&&p[1]<=30).sort((a,b)=>a[1]-b[1]);
  const dates=meta.filter(m=>m.dataType==="date"),preset=recommendedVisualPreset(raw,model);
  const metrics=meta.filter(m=>m.dataType==="numeric"&&m.semanticType!=="identifier").map(m=>m.c);
  const first=preset.y,add=(x,y,type,extra={})=>{if(!x||!y)return;const p={x,y,type,agg:recommendedAgg(y),...extra};if(!list.some(s=>suggestionKey(s)===suggestionKey(p)))list.push(p)};
  if(dates[0]&&first)add(dates[0].c,first,"line",{bucket:"month"});
  cats.slice(0,2).forEach(([c],i)=>add(c,i===0?first:metrics.find(m=>m!==first)||first,"hbar",{sort:"value"}));
  const small=cats.find(p=>p[1]<=6),additive=first&&recommendedAgg(first)==="sum"&&raw.every(r=>!(num(r[first])<0));
  if(small&&additive)add(small[0],first,"doughnut");
  if(cats.length>1&&cats[1][1]<=12&&additive)add(cats[0][0],first,"stackcol100",{series:cats[1][0]});
  if(!list.length&&preset.x&&preset.y)add(preset.x,preset.y,"bar",{bucket:preset.bucket});
  return list;
}
const aggregationLabel=agg=>({avg:"ค่าเฉลี่ย",sum:"ผลรวม",count:"จำนวนแถว",countd:"นับไม่ซ้ำ",ratio:"อัตราส่วนจากผลรวม",min:"ต่ำสุด",max:"สูงสุด"})[agg]||"คำนวณ";
function showSuggest(){
  const host=$("ideas");if(!host)return;
  const list=suggest(),name={line:"เส้น",hbar:"แท่ง",doughnut:"โดนัท",bar:"แท่ง",stackcol100:"ซ้อน 100%"};
  host.replaceChildren(...list.map(p=>{const placed=suggestionPlaced(p),button=el("button",{type:"button",className:"report-suggestion",disabled:placed,title:placed?"วางแล้วใน Report นี้":"เพิ่มกราฟตามคำแนะนำ"});const metaLine=el("span",{className:"report-suggestion-meta"});metaLine.append(el("span",{className:"report-suggestion-badge",textContent:name[p.type]}),el("span",{textContent:placed?"วางแล้ว":"+ เพิ่ม"}));button.append(el("span",{className:"report-suggestion-title",textContent:(p.agg==="count"?"จำนวนแถว":aggregationLabel(p.agg)+" "+p.y)+" ตาม "+p.x}),metaLine);button.onclick=()=>{if(!suggestionPlaced(p))addReportChart(p,suggestionKey(p))};return button}));
  if(!list.length)host.textContent="ยังไม่พบคอลัมน์หมวดหมู่หรือวันที่ที่เหมาะจะแนะนำ";
}
const db=new Promise((ok,no)=>{const q=indexedDB.open("mini-bi",2);q.onupgradeneeded=()=>{const d=q.result;for(const n of["files","canvas"])if(!d.objectStoreNames.contains(n))d.createObjectStore(n,{keyPath:"name"})};q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
const store=async(mode,fn)=>{if(window.biGuestWorkspace){if(!window.guestProjectFileStore)throw Error("ยังไม่ได้เปิดงานร่วมกัน");return window.guestProjectFileStore(mode,fn)}if(window.biProjectWorkspace){if(!window.projectFileStore)throw Error("ยังไม่ได้เปิดโปรเจกต์");return window.projectFileStore(mode,fn)}const d=await db;return new Promise((ok,no)=>{const t=d.transaction("files",mode),q=fn(t.objectStore("files"));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
const get=async name=>{try{return await store("readonly",o=>o.get(name))}catch{return null}};
// Report pages are saved datasets (each retains its own visuals, filters and model).
let reportFileOrder=[],reportFileBusy=false,reportTabsKey="";
try{const value=(window.biProjectWorkspace||window.biGuestWorkspace)?[]:JSON.parse(localStorage.getItem("mini-bi-report-tab-order")||"[]");if(Array.isArray(value))reportFileOrder=value.filter(x=>typeof x==="string")}catch{}
function renderReportFileTabs(records){
  const bar=$("report-file-pages"),list=$("report-file-tablist"),add=$("report-add-files");if(!bar||!list||!add)return;
  const names=[...new Set([...(current?[current]:[]),...records.map(f=>f.name)])];
  reportFileOrder=[...reportFileOrder.filter(n=>names.includes(n)),...names.filter(n=>!reportFileOrder.includes(n))];
  try{if(!window.biProjectWorkspace&&!window.biGuestWorkspace)localStorage.setItem("mini-bi-report-tab-order",JSON.stringify(reportFileOrder))}catch{}
  const key=JSON.stringify([reportFileOrder,current,reportFileBusy]);if(reportTabsKey===key)return;reportTabsKey=key;
  const left=list.scrollLeft,focus=document.activeElement?.dataset?.reportFile;
  list.replaceChildren(...reportFileOrder.map(name=>{
    const b=el("button",{type:"button",className:"report-file-tab",textContent:name,title:name,disabled:reportFileBusy});b.dataset.reportFile=name;
    b.setAttribute("aria-pressed",String(name===current));if(name===current)b.setAttribute("aria-current","page");
    b.onclick=()=>openReportFile(name);return b;
  }));list.scrollLeft=left;add.disabled=reportFileBusy;
  const active=[...list.children].find(b=>b.dataset.reportFile===current);if(active&&list.clientWidth){
    if(active.offsetLeft<list.scrollLeft)list.scrollLeft=active.offsetLeft;
    else if(active.offsetLeft+active.offsetWidth>list.scrollLeft+list.clientWidth)list.scrollLeft=active.offsetLeft+active.offsetWidth-list.clientWidth;
  }
  if(focus&&!reportFileBusy)[...list.children].find(b=>b.dataset.reportFile===focus)?.focus({preventScroll:true});
}
async function openReportFile(name){
  if(!name||name===current||reportFileBusy)return;
  reportFileBusy=true;renderReportFileTabs(reportFileOrder.map(name=>({name})));
  try{const file=await get(name);if(!file?.rows?.length)return BIDialog.alert("ไม่พบข้อมูลของไฟล์นี้");$("sheet").hidden=true;await load(file.rows,file.name);if(!window.biProjectWorkspace&&!window.biGuestWorkspace&&window.getRoute?.()!=="report")window.openView?.("report")}
  finally{reportFileBusy=false;await listRecent()}
}
function setupReportFilePages(){
  const add=$("report-add-files"),input=$("report-files-input"),status=$("report-file-status");if(!add||!input)return;
  add.onclick=()=>input.click();
  input.onchange=async()=>{
    const selected=[...input.files];input.value="";if(window.biGuestWorkspace||!selected.length||reportFileBusy)return;
    reportFileBusy=true;renderReportFileTabs(reportFileOrder.map(name=>({name})));status.textContent="กำลังนำเข้า "+selected.length+" ไฟล์…";
    let first=null;
    try{const result=await cvImportFiles(selected);first=result.added[0]||null;status.textContent="เพิ่ม "+result.added.length+" หน้า Report"+(result.errors.length?" · เปิดไม่ได้: "+result.errors.join(", "):"")}
    catch(e){status.textContent="นำเข้าไฟล์ไม่สำเร็จ"}
    finally{reportFileBusy=false;await listRecent()}
    if(first)await openReportFile(first);
  };
}
setupReportFilePages();
async function listRecent(){
  try{
    const all=(await store("readonly",o=>o.getAll())).sort((a,b)=>b.time-a.time);
    $("recent").replaceChildren(el("option",{value:"",textContent:all.length?"เลือกไฟล์ที่เคยเปิด":"ยังไม่มี"}),...all.map(f=>el("option",{value:f.name,textContent:f.name})));
    $("recent").value=current;renderReportFileTabs(all);
  }catch{$("saved").textContent="เบราว์เซอร์นี้บันทึกข้อมูลไม่ได้"}
}
async function save(){
  const generation=window.projectReportGeneration?.();
  const rec={name:current,time:Date.now(),rows:raw,model,specs,kpi,slicers:reportSlicers,filterScope:"visual",search:"",dedupe:$("dedupe").checked,filters:{}};
  try{await store("readwrite",o=>o.put(rec));window.projectReportSaved?.(generation);$("saved").textContent="บันทึกแล้ว "+new Date().toLocaleTimeString("th-TH");listRecent();return true}
  catch(e){$("saved").textContent="บันทึกไม่สำเร็จ";window.projectReportFailed?.(e);return false}
}
const queueSave=()=>{if(window.biGuestWorkspace)return;clearTimeout(timer);const name=current;timer=setTimeout(()=>{if(name===current)save()},window.biProjectWorkspace?10000:400);window.projectReportDirty?.()};
async function load(rows,name,percentColumns){
  const old=await get(name);
  if(window.biGuestWorkspace&&!window.guestProjectAuthorized?.())return;
  if(current&&raw.length&&!window.biGuestWorkspace){clearTimeout(timer);if(!await save()&&window.biProjectWorkspace)throw Error("ยังบันทึกไฟล์เดิมไม่สำเร็จ")}
  const next=rows.filter(r=>Object.values(r).some(v=>v!==""));
  if(!next.length)return BIDialog.alert("ไม่พบข้อมูลในไฟล์");
  raw=next;model={m:{},c:{},t:{},r:[],h:[],d:[],...old?.model};if(Array.isArray(percentColumns))model.percentColumns=percentColumns;applyCols();
  cols=schemaColumns(raw);current=name;reportSlicers=typeof BISlicer!=="undefined"?(old?.slicers||[]).map(BISlicer.normalize):[];
  // Old shared click filters are intentionally not restored. Older saves
  // also stored those selections in the global filter pane; remove those only.
  for(const entry of old?.cross||[])if(typeof entry==="string"&&old?.filters?.[entry])old.filters[entry].set=[];
  specs=(old?.specs||[]).filter(p=>cols.includes(p.x)&&(p.agg==="ratio"||cols.includes(p.y)||model.m[p.y])).map(cloneChartConfig);
  const n=numeric(),text=cols.find(c=>!n.includes(c))||cols[0];
  
  if(!specs.length)specs.push(...suggest().slice(0,1));
  if(!specs.length)specs.push({x:text,y:n[n.length-1]||cols[0],agg:recommendedAgg(n[n.length-1]||cols[0]),type:"bar"});
  $("dedupe").checked=!!old?.dedupe;
  // Retain legacy KPI preferences for old project files; report summaries follow the selected chart now.
  kpi=Array.isArray(old?.kpi)?old.kpi.filter(c=>cols.includes(c)):[];
  selectedChartId=null;reconcileChartConfigs();migrateReportFilters(old,specs);filters={};
  $("app").hidden=false;buildFilters(true);draw();showSuggest();
  try{if(!window.biProjectWorkspace&&!window.biGuestWorkspace)localStorage.setItem("mini-bi-last",name)}catch{}
  const slug=window.getRoute?window.getRoute():location.hash.replace(/^#/,"").toLowerCase();
  if(window.openView){const shown=window.openView(["report","table","model","dax","tmdl","canvas"].includes(slug)?slug:"report",false);if(window.biLegacyCanvasReturn)await shown;}
  else [...$("tabs").children].find(x=>x.getAttribute("aria-pressed")==="true")?.click();
  listRecent();
}
let reportFilterKey="";
function reportFilterTitle(s){
  const title=s?(s.title||((s.agg==="count"?"จำนวนแถว":s.y||"กราฟ")+" ตาม "+(s.x||""))):"ยังไม่ได้เลือกกราฟ";
  const label=$("report-filter-target");if(label)label.textContent=title;
}
function repaintReportFilter(s){
  if(!s||chartConfigs.get(selectedChartId)!==s)return;
  const view=chartViews.get(s.chartId);if(view?.config===s)view.paint();else draw();
}
function buildFilters(force=false){
  const s=chartConfigs.get(selectedChartId),project=current,visible=cols.filter(vis),key=JSON.stringify([project,s?.chartId,visible]);
  reportFilterTitle(s);
  if(!force&&reportFilterKey===key)return;
  reportFilterKey=key;
  const bag=visualFilters(s);$("search").value=bag.search||"";$("search").disabled=!s;$("clear").disabled=!s;
  if(!s){$("filters").replaceChildren();return}
  const n=numeric(),alive=()=>current===project&&chartConfigs.get(selectedChartId)===s;
  $("filters").replaceChildren(...visible.map(c=>{
    const box=el("details"),sum=el("summary",{textContent:c}),values=[...new Set(raw.map(r=>cellKey(r[c])))].sort(order);
    const find=()=>reportFilterField(s,c),read=()=>find()||{values:[],min:"",max:""},ensure=()=>reportFilterField(s,c,true);
    const label=()=>{const f=read(),k=(f.values||[]).length;sum.textContent=c+(k?` (เลือก ${k})`:(f.min??"")!==""||(f.max??"")!==""?" (กำหนดช่วง)":"")};
    label();const start=read();box.open=!!(start.values?.length||start.min||start.max);
    const mark=()=>{label();repaintReportFilter(s)};
    box.append(sum);
    if(mostly(c,day)){
      for(const [key,text] of [["min","ตั้งแต่"],["max","ถึง"]]){
        const i=el("input",{type:"date",value:read()[key]??""}),l=el("label",{textContent:text+" "});
        i.onchange=()=>{if(!alive())return;ensure()[key]=i.value;mark()};l.append(i);box.append(l);
      }
      return box;
    }
    if(n.includes(c)&&values.length>30){
      for(const [key,text] of [["min","ต่ำสุด"],["max","สูงสุด"]]){
        const i=el("input",{type:"number",placeholder:text,ariaLabel:c+" "+text,value:read()[key]??""});
        i.oninput=()=>{if(!alive())return;ensure()[key]=i.value;mark()};box.append(i);
      }
      return box;
    }
    const q=el("input",{type:"search",placeholder:"ค้นหาค่า",ariaLabel:"ค้นหาค่าใน "+c}),list=el("div",{className:"list"}),more=el("button",{type:"button",className:"btn-subtle"});
    let limit=200;
    const show=()=>{
      const found=values.filter(v=>(v||"(ว่าง)").toLowerCase().includes(q.value.toLowerCase())),chosen=new Set(read().values||[]);
      list.replaceChildren(...found.slice(0,limit).map(v=>{
        const l=el("label"),b=el("input",{type:"checkbox",checked:chosen.has(v)});
        b.onchange=()=>{if(!alive())return;const f=ensure(),values=new Set(f.values||[]);b.checked?values.add(v):values.delete(v);f.values=[...values];mark()};l.append(b,v||"(ว่าง)");return l;
      }));
      more.hidden=found.length<=limit;more.textContent="แสดงเพิ่ม ("+Math.max(0,found.length-limit)+")";
    };
    more.onclick=()=>{limit+=200;show()};q.oninput=()=>{limit=200;show()};show();box.append(q,list,more);return box;
  }));
}
const base=ctx=>{const rows=ctx?ctx.rows:raw;return (ctx?ctx.dedupe:$("dedupe").checked)?[...new Map(rows.map(r=>[JSON.stringify(r),r])).values()]:rows};
function flt(s,ctx){
  // With no explicit visual, use the selected Report chart (e.g. CSV export and DAX query).
  if(!ctx&&!s)s=chartConfigs.get(selectedChartId);
  const rows=ctx?ctx.rows:raw,names=ctx?ctx.cols:cols,active=ctx?ctx.filters:null,out=[];
  const addSearch=word=>{word=String(word||"").trim().toLowerCase();if(word)out.push([null,r=>names.some(c=>cellKey(r[c]).toLowerCase().includes(word))])};
  const addField=(c,filter)=>{
    if(!names.includes(c)||!filter)return;
    const f={set:new Set(filter.set||filter.values||[]),min:filter.min??"",max:filter.max??""};if(!f.set.size&&f.min===""&&f.max==="")return;
    const vals=rows.map(r=>r[c]).filter(v=>!blank(v)),isDay=(f.min!==""||f.max!=="")&&vals.length>0&&vals.filter(day).length>=vals.length*.8;
    out.push([c,r=>{if(f.set.size&&!f.set.has(cellKey(r[c])))return false;
      if(f.min===""&&f.max==="")return true;
      if(isDay){const t=day(r[c]);return t!==""&&(!f.min||t>=f.min)&&(!f.max||t<=f.max)}
      const v=num(r[c]);return Number.isFinite(v)&&(f.min===""||v>=Number(f.min))&&(f.max===""||v<=Number(f.max))}]);
  };
  if(typeof BISlicer!=="undefined"&&!ctx?.skipSlicers){const sl=ctx?ctx.slicers||[]:typeof reportSlicers!=="undefined"?reportSlicers:[];out.push(...BISlicer.filters(sl,ctx?.source||{file:current,table:""},names,day,num))}
  if(ctx)addSearch(ctx.search);
  for(const c of names)addField(c,active?.[c]);
  // Report and Canvas visuals each own their serialized filters.
  addSearch(s?.canvasFilters?.search);
  for(const f of s?.canvasFilters?.fields||[])addField(f.column,f);
  const point=chartPointFilter(s,ctx);if(point){const selected=new Set(point.values);out.push([point.x,r=>selected.has(cellKey(r[point.x]))])}
  return out;
}
const data=(s,ctx)=>{const f=flt(s,ctx);return base(ctx).filter(r=>f.every(p=>p[1](r)))};
const presenting=()=>document.body.classList.contains("present");
const fit=()=>{$("grid").style.height=presenting()?Math.max(innerHeight-90,...specs.map(s=>s.pos?s.pos.y+s.pos.h+20:0),...(typeof reportSlicers!=="undefined"?reportSlicers:[]).map(s=>s.pos?s.pos.y+s.pos.h+20:0))+"px":""};
let zTop=1,locked=false,snap=false;
const ro=new ResizeObserver(list=>{for(const en of list){const c=en.target,s=c._s;if(!s||!c.isConnected||!presenting()||matchMedia("(max-width: 1000px)").matches)continue;
  const nw=c.offsetWidth,nh=c.offsetHeight;if(nw&&(nw!==Math.round(s.pos.w)||nh!==s.pos.h)){s.pos.w=nw;s.pos.h=nh;fit();queueSave()}}});
function place(card,grip,s,i){
  const grid=$("grid"),w=grid.clientWidth,half=w>700?w/2:w,head=grip.parentElement;
  s.pos=s.pos||{x:w>700?(i%2)*half:0,y:(w>700?Math.floor(i/2):i)*372,w:half-12,h:360};
  zTop=Math.max(zTop,s.z||0);
  const apply=()=>Object.assign(card.style,{left:s.pos.x+"px",top:s.pos.y+"px",width:s.pos.w+"px",height:s.pos.h+"px",transform:"",zIndex:s.z||""});
  apply();
  head.onpointerdown=e=>{
    if(locked||e.button>0||e.target.closest("input,button,select,textarea"))return;
    e.preventDefault();head.setPointerCapture(e.pointerId);
    s.z=++zTop;card.style.zIndex=s.z;card.classList.add("drag");
    const sx=e.clientX,sy=e.clientY,ox=s.pos.x,oy=s.pos.y,st=snap?20:1;let nx=ox,ny=oy;
    head.onpointermove=m=>{
      nx=Math.max(0,Math.min(grid.clientWidth-80,Math.round((ox+m.clientX-sx)/st)*st));
      ny=Math.max(0,Math.round((oy+m.clientY-sy)/st)*st);
      card.style.transform=`translate(${nx-ox}px,${ny-oy}px)`};
    head.onpointerup=head.onpointercancel=()=>{
      head.onpointermove=head.onpointerup=head.onpointercancel=null;
      card.classList.remove("drag");s.pos.x=nx;s.pos.y=ny;apply();fit();queueSave()};
  };
  card._s=s;ro.observe(card);
}
function setPresent(on){
  document.body.classList.toggle("present",on);draw();
  if(on)document.documentElement.requestFullscreen?.().catch(()=>{});
  else if(document.fullscreenElement)document.exitFullscreen();
}
const bucket=(v,s)=>{const t=s.bucket?day(v):"";if(!t)return cellKey(v);
  return s.bucket==="day"?t:s.bucket==="year"?t.slice(0,4):s.bucket==="month"?t.slice(0,7):t.slice(0,4)+"-Q"+Math.ceil(Number(t.slice(5,7))/3)};
function calc(rows,s,f,ctx){
  if(s.agg==="ratio")return ratioResult(rows,s);
  if((ctx?.model||model).m?.[s.y])return evalM(s.y,f||flt(s,ctx),rows,ctx);
  if(s.agg==="count")return rows.length;
  if(s.agg==="countd")return new Set(rows.map(r=>cellKey(r[s.y])).filter(v=>v!=="")).size;
  const v=rows.map(r=>num(r[s.y])).filter(Number.isFinite);
  if(!v.length)return null;
  if(s.agg==="min")return v.reduce((a,b)=>Math.min(a,b));
  if(s.agg==="max")return v.reduce((a,b)=>Math.max(a,b));
  const sum=sumFinite(v);const result=s.agg==="avg"?sum/v.length:sum;return Number.isFinite(result)?result:null;
}
function group(d,s,ctx){
  const m=new Map(),f=flt(s,ctx),namesOfCols=ctx?.cols||cols;
  for(const r of d){const k=bucket(r[s.x],s);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
  const groupFilter=k=>[...f,[s.x,r=>bucket(r[s.x],s)===k]];
  const out=[...m].map(([k,rows])=>[k,calc(rows,s,groupFilter(k),ctx),rows]);
  if(s.sort==="value"||s.sort==="valueAsc"){
    const dir=s.sort==="valueAsc"?1:-1;
    out.sort((a,b)=>{const av=typeof a[1]==="number"&&Number.isFinite(a[1]),bv=typeof b[1]==="number"&&Number.isFinite(b[1]);
      return av&&bv?dir*(a[1]-b[1])||order(a[0],b[0]):av?-1:bv?1:order(a[0],b[0])});
  }else if(s.sort!=="none")out.sort((a,b)=>order(a[0],b[0]));
  const split=s.series&&namesOfCols.includes(s.series)&&SPLIT.includes(s.type);
  const all=split?[...new Set(d.map(r=>cellKey(r[s.series])))].sort(order):[],names=split?all.slice(0,all.length>12?11:12):[null];
  const OTHER=Symbol();if(all.length>12)names.push(OTHER);
  const named=new Set(names),matches=(r,name)=>{const v=cellKey(r[s.series]);return name===OTHER?!named.has(v):v===name};
  if(!names.length)names.push(null);
  const partitions=split?out.map(p=>{const parts=new Map();for(const r of p[2]){const v=cellKey(r[s.series]),key=named.has(v)?v:OTHER;if(!parts.has(key))parts.set(key,[]);parts.get(key).push(r)}return parts}):[];
  return [out.map(p=>p[0]),names.map(name=>({name:name===OTHER?"อื่นๆ (รวมหมวดที่เหลือ)":name,data:name===null?out.map(p=>p[1]):out.map((p,i)=>calc(partitions[i].get(name)||[],s,[...groupFilter(p[0]),[s.series,r=>matches(r,name)]],ctx))}))];
}
// Display modes act on the plotted aggregate values, never on the source rows.
const isStack100=s=>s.type==="stackcol100"||s.type==="stackbar100";
function seriesWarning(s,rows=raw,ctx){
  if(!SPLIT.includes(s.type))return s.series?"กราฟชนิดนี้ไม่แสดงหลายซีรีส์ แต่เก็บตัวเลือกแยกตามไว้":"";
  if(s.series&&s.series===s.x)return "แยกตามซ้ำกับแกน: แต่ละกลุ่มอาจมีเพียงซีรีส์เดียว"+(isStack100(s)?" และมีค่า 100%":"");
  if(s.series&&!(ctx?.cols||cols).includes(s.series))return "ไม่พบคอลัมน์แยกตามในตารางนี้";
  if(!isStack100(s))return "";
  if(!s.series)return "กราฟซ้อน 100% ไม่ได้เลือกแยกตาม: แต่ละแท่งที่มีค่าไม่เป็นศูนย์จะเป็น 100%";
  if(!rows.length)return "ไม่มีข้อมูลหลังกรอง";
  if(new Set(rows.map(r=>cellKey(r[s.series]))).size<2)return "มีเพียงกลุ่มเดียวหลังกรอง: แท่งที่มีค่าไม่เป็นศูนย์อาจเป็น 100%";
  return "";
}
function visualWarnings(s,rows=raw,ctx){
  const sourceRows=ctx?.rows||raw,meta=ctx?.model||model,metric=columnMetadata(s.y,sourceRows,meta,s),axis=columnMetadata(s.x,sourceRows,meta,s),messages=[];
  if(s.agg==="ratio"){
    if(!ratioConfigured(s,ctx?.cols||cols))messages.push("เลือกคอลัมน์ตัวตั้งและตัวหาร");
    else if(ratioResult(rows,s)===null)messages.push("คำนวณอัตราส่วนไม่ได้: ไม่มีค่าตัวเลขหรือผลรวมตัวหารเป็นศูนย์");
  }else if(!meta?.m?.[s.y]){
    if(metric.semanticType==="non_additive"&&s.agg==="sum")messages.push("คอลัมน์นี้ไม่เหมาะกับผลรวม แนะนำค่าเฉลี่ยหรืออัตราส่วนจากผลรวม");
    if(metric.semanticType==="semi_additive"&&s.agg==="sum")messages.push("ค่าคงเหลือบวกได้บางมิติเท่านั้น ระวังการรวมข้ามเวลา");
    if(metric.kind==="identifier"&&!["count","countd"].includes(s.agg))messages.push("คอลัมน์รหัสเหมาะกับการนับจำนวนหรือนับไม่ซ้ำ");
    else if(metric.dataType!=="numeric"&&!["count","countd"].includes(s.agg))messages.push("ค่าไม่ใช่ตัวเลข แนะนำการนับจำนวน");
  }
  if(axis.kind==="identifier")messages.push("แกนเป็นรหัส อาจมีหมวดหมู่มาก แนะนำข้อความหรือวันที่");
  else if(axis.dataType==="numeric"&&["line","area","radar"].includes(s.type))messages.push("แกนตัวเลขต่อเนื่องอาจอ่านยาก ลองเลือกวันที่หรือหมวดหมู่");
  if(s.series&&s.series===s.x&&!SPLIT.includes(s.type))messages.push("แยกตามซ้ำกับแกน แต่ยังคงการตั้งค่าไว้");
  if(s.type==="combo"&&!s.comboField)messages.push("เลือกคอลัมน์ค่าเส้น");
  if(s.type==="combo"&&s.comboField&&!(ctx?.cols||cols).includes(s.comboField)&&!meta?.m?.[s.comboField])messages.push("ไม่พบคอลัมน์ค่าเส้นในตารางนี้");
  if(s.type==="combo"&&s.comboField&&!meta?.m?.[s.comboField]&&s.comboAgg==="sum"&&columnMetadata(s.comboField,sourceRows,meta,s).semanticType==="non_additive")messages.push("ค่าเส้นไม่เหมาะกับผลรวม แนะนำค่าเฉลี่ย");
  if(s.type==="combo"&&s.comboRight===false&&(displayMode(s)!=="actual"||isRatioMetric(s,sourceRows,meta)!==isRatioMetric({...s,y:s.comboField,agg:s.comboAgg||"sum"},sourceRows,meta)))messages.push("ค่าเส้นและคอลัมน์อาจมีหน่วยต่างกัน แนะนำแกน Y ด้านขวา");
  if(s.type==="scatter"&&axis.dataType!=="numeric")messages.push("Scatter ควรใช้แกน X เป็นตัวเลข");
  if(s.type==="gauge"&&!(Number(s.gaugeTarget)>0))messages.push("กำหนดค่าเป้าหมายมากกว่าศูนย์");
  const series=seriesWarning(s,rows,ctx);if(series)messages.push(series);
  return messages;
}
const displayMode=s=>isStack100(s)?"stack100":(["total","max"].includes(s.displayMode)?s.displayMode:"actual");
const displayModes=[["actual","ค่าจริง"],["total","% of Total — เทียบผลรวม"],["max","% of Max — เทียบค่าสูงสุด"]];
const targetKey=s=>displayMode(s)==="total"?"targetTotal":displayMode(s)==="max"?"targetMax":"target";
function displayData(d,s,ctx){
  const [sourceLabels,sourceSets]=group(d,s,ctx),mode=displayMode(s);
  if(mode==="actual")return {labels:sourceLabels,sets:sourceSets,actual:sourceSets,mode,warning:""};
  let labels=sourceLabels,actual=sourceSets,sets=sourceSets.map(g=>({...g,data:[...g.data]})),warning="";
  const numbers=sourceSets.flatMap(g=>g.data.filter(Number.isFinite));
  if(mode==="stack100"){
    norm100(s,labels,sets);
    if(!labels.length)warning="ไม่มีแถวข้อมูลหลังกรอง";
    if(labels.some((_,j)=>sourceSets.some(g=>Number.isFinite(g.data[j]))&&sourceSets.every(g=>!Number.isFinite(g.data[j])||g.data[j]===0)))warning+=(warning?" · ":"")+"กลุ่มที่มีผลรวมเป็นศูนย์ไม่สามารถคำนวณสัดส่วนได้";
  }else if(mode==="total"||mode==="max"){
    const denominator=mode==="total"?sumFinite(numbers):numbers.reduce((a,b)=>Math.max(a,b),-Infinity);
    const valid=numbers.length>0&&Number.isFinite(denominator)&&(mode==="max"?denominator>0:denominator!==0);
    if(!valid)warning=mode==="total"?"คำนวณ % of Total ไม่ได้: ผลรวมเป็นศูนย์หรือไม่มีค่าตัวเลข":"คำนวณ % of Max ไม่ได้: ค่าสูงสุดต้องมากกว่าศูนย์";
    else if(denominator<0||numbers.some(v=>v<0))warning="มีค่าติดลบ สัดส่วนอาจติดลบหรือมากกว่า 100%";
    sets.forEach(g=>{g.data=g.data.map(v=>{const n=valid&&Number.isFinite(v)?v/denominator*100:null;return Number.isFinite(n)?n:null})});
    if(s.sort==="value"||s.sort==="valueAsc"){
      const score=j=>{const vals=sets.map(g=>g.data[j]).filter(Number.isFinite);if(!vals.length)return null;const n=sumFinite(vals);return Number.isFinite(n)?n:null};
      const scores=labels.map((_,j)=>score(j)),dir=s.sort==="valueAsc"?1:-1;
      const indices=labels.map((_,j)=>j).sort((a,b)=>scores[a]===null?scores[b]===null?order(labels[a],labels[b]):1:scores[b]===null?-1:dir*(scores[a]-scores[b])||order(labels[a],labels[b]));
      labels=indices.map(j=>sourceLabels[j]);actual=sourceSets.map(g=>({...g,data:indices.map(j=>g.data[j])}));sets=sets.map(g=>({...g,data:indices.map(j=>g.data[j])}));
    }
  }
  return {labels,sets,actual,mode,warning};
}
// Additional measures are computed on precisely the same filtered rows.
function advancedPlot(rows,s,ctx,plot=displayData(rows,s,ctx)){
  if(s.type==="gauge")return {...plot,gaugeValue:calc(rows,s,undefined,ctx),gaugeTarget:Number(s.gaugeTarget)||0};
  if(s.type!=="combo")return plot;
  const names=ctx?.cols||cols,meta=ctx?.model||model;
  if(!s.comboField||(!names.includes(s.comboField)&&!meta.m?.[s.comboField]))return plot;
  const secondary={...s,type:"line",y:s.comboField,agg:s.comboAgg||"sum",series:"",sort:"none",displayMode:"actual",ratioMeasure:null};
  const second=displayData(rows,secondary,ctx),mapping=new Map(second.labels.map((v,i)=>[v,second.sets[0]?.data[i]]));
  return {...plot,combo:{label:metricLabel(secondary,meta),values:plot.labels.map(v=>mapping.get(v)??null),ratio:isRatioMetric(secondary,ctx?.rows||raw,meta),right:s.comboRight!==false}};
}
function advancedVisualControls(s,rows,meta,change){
  const box=el("div",{className:"bi-advanced-controls"});
  const add=(label,node)=>{const wrap=el("label",{textContent:label});wrap.append(node);box.append(wrap);return node};
  const select=(label,values,value,key)=>{const q=el("select");q.append(...values.map(([v,t])=>el("option",{value:v,textContent:t})));q.value=value;q.onchange=()=>change(key,q.value);add(label,q)};
  if(s.type==="combo"){
    select("ค่าเส้น",[["","เลือกค่าเส้น"],...schemaColumns(rows).map(c=>columnOption(c,rows,meta,s)),...Object.keys(meta.m||{}).map(c=>[c,c+" [DAX]"])],s.comboField||"","comboField");
    select("คำนวณค่าเส้น",[["sum","ผลรวม"],["avg","ค่าเฉลี่ย"],["count","จำนวนแถว"],["countd","นับไม่ซ้ำ"],["min","ต่ำสุด"],["max","สูงสุด"]],s.comboAgg||"sum","comboAgg");
    const right=el("input",{type:"checkbox",checked:s.comboRight!==false});right.onchange=()=>change("comboRight",right.checked);add("ใช้แกน Y ด้านขวา",right);
    box.append(el("small",{textContent:"คอลัมน์และเส้นคำนวณจากชุดข้อมูลหลังกรองเดียวกัน · เส้นแสดงค่าจริง"}));
  }else if(s.type==="gauge"){
    const q=el("input",{type:"number",min:0,step:"any",value:s.gaugeTarget??"",placeholder:"ระบุเป้าหมาย"});q.onchange=()=>change("gaugeTarget",q.value===""?"":Number(q.value));add("ค่าเป้าหมาย",q);
    box.append(el("small",{textContent:"ค่ารวมตามวิธีคำนวณของกราฟ เทียบกับเป้าหมาย (ค่าจริง)"}));
  }else if(s.type==="scatter")box.append(el("small",{textContent:"แกน X เป็นตัวเลข; ค่า Y รวมตามแกน X และวิธีคำนวณที่เลือก"}));
  else if(s.type==="waterfall")box.append(el("small",{textContent:"ยอดสะสมตามลำดับแกนที่ตั้งไว้ รองรับการเพิ่มและลด"}));
  else if(["funnel","treemap"].includes(s.type))box.append(el("small",{textContent:"ใช้ค่าที่ไม่ติดลบ และต้องมีอย่างน้อยหนึ่งค่ามากกว่าศูนย์"}));
  return box;
}
const valueFormat=v=>Number.isFinite(v)?v.toLocaleString("th-TH",{maximumFractionDigits:2}):"–";
const ratioFormat=v=>Number.isFinite(v)?valueFormat(v*100)+"%":"–";
function chartScales(s,mode,ctx){
  const stacked=ST.includes(s.type),scales=stacked?{x:{stacked:true},y:{stacked:true}}:{};
  if((mode==="actual"&&!isRatioMetric(s,ctx?.rows||raw,ctx?.model||model))||["pie","doughnut"].includes(s.type))return scales;
  const axis=["radar","polarArea"].includes(s.type)?"r":HB.includes(s.type)?"x":"y";
  scales[axis]={...scales[axis],ticks:{callback:v=>mode==="actual"?ratioFormat(Number(v)):valueFormat(Number(v))+"%"}};
  return scales;
}
// Part-to-whole labels for circular segment charts; the visible data determines
// the denominator, so legend hide/show and independent filters remain accurate.
const circularShareTypes=["pie","doughnut","polarArea"];
function circularShares(values,visible=()=>true){
  const active=values.map((v,i)=>visible(i)&&Number.isFinite(v)?v:null);
  if(active.some(v=>v!==null&&v<0))return active.map(()=>null);
  const total=sumFinite(active.filter(v=>v!==null));
  return active.map(v=>v!==null&&Number.isFinite(total)&&total>0?v/total*100:null);
}
const circularShareText=v=>Number.isFinite(v)?v.toFixed(1)+"%":"";
function chartCircularShares(chart,index){
  const dataset=chart.data?.datasets?.[index],values=dataset?.data||[];
  return circularShares(values,i=>typeof chart.getDataVisibility!=="function"||chart.getDataVisibility(i));
}
const circularSharePlugin={id:"biCircularShares",afterDatasetsDraw(chart){
  if(!circularShareTypes.includes(chart.config.type))return;
  const ctx=chart.ctx,boxes=[];ctx.save();
  try{
    const size=Math.max(10,Math.min(14,Math.round(Math.min(chart.width,chart.height)/23)));
    ctx.font="600 "+size+"px "+(Chart.defaults.font.family||"sans-serif");ctx.textAlign="center";ctx.textBaseline="middle";ctx.lineJoin="round";ctx.lineWidth=2.5;ctx.strokeStyle="rgba(0,0,0,.7)";ctx.fillStyle="#fff";
    chart.data.datasets.forEach((dataset,index)=>{
      if(!chart.isDatasetVisible(index))return;
      const shares=chartCircularShares(chart,index),meta=chart.getDatasetMeta(index);
      meta.data.forEach((arc,i)=>{
        const share=shares[i];if(!(share>0)||arc.hidden||!arc.getProps)return;
        const p=arc.getProps(["x","y","startAngle","endAngle","innerRadius","outerRadius"],false),span=Math.abs(p.endAngle-p.startAngle),radius=p.innerRadius+(p.outerRadius-p.innerRadius)*.62,angle=(p.startAngle+p.endAngle)/2;
        const label=circularShareText(share),width=ctx.measureText(label).width+6,height=size+5;
        if(!Number.isFinite(radius)||p.outerRadius-p.innerRadius<height||radius*Math.min(span,Math.PI)<width)return;
        const x=p.x+Math.cos(angle)*radius,y=p.y+Math.sin(angle)*radius,b={left:x-width/2,right:x+width/2,top:y-height/2,bottom:y+height/2};
        if(boxes.some(o=>b.left<o.right&&b.right>o.left&&b.top<o.bottom&&b.bottom>o.top))return;
        boxes.push(b);ctx.strokeText(label,x,y);ctx.fillText(label,x,y);
      });
    });
  }finally{ctx.restore()}
}};
if(typeof Chart!=="undefined")Chart.register(circularSharePlugin);
/* One non-interactive HTML tooltip, shared by charts but owned by its active chart.
   Positions are CSS viewport pixels (not chart device pixels). */
function tooltipAxis(anchor,length,gap,preferAfter,regions){
  const fits=(start,lo,hi)=>start>=lo&&start+length<=hi;
  const after=anchor+gap,before=anchor-gap-length;
  for(const [lo,hi] of regions){
    const first=preferAfter?after:before,second=preferAfter?before:after;
    if(fits(first,lo,hi))return first;
    if(fits(second,lo,hi))return second;
  }
  const [lo,hi]=regions.at(-1);
  const ideal=hi-anchor>=anchor-lo?after:before;
  return Math.max(lo,Math.min(Math.max(lo,hi-length),ideal));
}
function smartTooltipPosition(anchor,size,plot,frame,viewport){
  const regions=(key,end)=>[plot,frame,viewport].map(r=>[Math.max(r[key],viewport[key]),Math.min(r[end],viewport[end])]).filter(([lo,hi])=>lo<=hi);
  const left=tooltipAxis(anchor.x,size.width,16,true,regions("left","right"));
  const top=tooltipAxis(anchor.y,size.height,12,false,regions("top","bottom"));
  return {left,top};
}
let biTipNode=null,biTipOwner=null,biTipKey="";
function hideChartTooltip(chart){
  if(chart&&biTipOwner!==chart)return;
  if(biTipNode)biTipNode.hidden=true;biTipOwner=null;
}
function externalChartTooltip({chart,tooltip}){
  if(!tooltip.opacity||!chart.canvas?.isConnected||!chart.width||!chart.height){hideChartTooltip(chart);return}
  const r=chart.canvas.getBoundingClientRect(),viewport={left:8,top:8,right:Math.max(8,document.documentElement.clientWidth-8),bottom:Math.max(8,document.documentElement.clientHeight-8)};
  if(!r.width||!r.height||r.right<viewport.left||r.left>viewport.right||r.bottom<viewport.top||r.top>viewport.bottom){hideChartTooltip(chart);return}
  const sx=r.width/chart.width,sy=r.height/chart.height,a=chart.chartArea;
  const anchor={x:r.left+tooltip.caretX*sx,y:r.top+tooltip.caretY*sy};
  if(!Number.isFinite(anchor.x)||!Number.isFinite(anchor.y)||anchor.x<viewport.left-8||anchor.x>viewport.right+8||anchor.y<viewport.top-8||anchor.y>viewport.bottom+8){hideChartTooltip(chart);return}
  const plot=a?{left:r.left+a.left*sx,right:r.left+a.right*sx,top:r.top+a.top*sy,bottom:r.top+a.bottom*sy}:r;
  if(!biTipNode){biTipNode=el("div",{className:"bi-chart-tooltip",hidden:true});biTipNode.setAttribute("aria-hidden","true")}
  const tipParent=chart.canvas.closest?.("dialog[open]")||document.body;if(biTipNode.parentNode!==tipParent)tipParent.append(biTipNode);
  const node=biTipNode,parts=[];
  const add=(lines,cls="",color=null)=>{for(const line of lines||[])parts.push({text:String(line),cls,color})};
  add(tooltip.title,"bi-tip-title");add(tooltip.beforeBody);
  (tooltip.body||[]).forEach((body,i)=>{add(body.before);const c=tooltip.labelColors?.[i]?.backgroundColor;add(body.lines,"bi-tip-line",tooltip.options?.displayColors!==false&&typeof c==="string"?c:null);add(body.after)});
  add(tooltip.afterBody,"bi-tip-detail");add(tooltip.footer,"bi-tip-title");
  const key=JSON.stringify(parts);
  if(key!==biTipKey){
    node.replaceChildren(...parts.map(p=>{const row=el("div",{className:p.cls});if(p.color){const swatch=el("span",{className:"bi-tip-swatch"});swatch.style.backgroundColor=p.color;row.append(swatch)}row.append(el("span",{textContent:p.text}));return row}));
    biTipKey=key;
  }
  node.style.maxWidth=Math.min(320,Math.max(1,viewport.right-viewport.left))+"px";
  node.style.maxHeight=Math.max(1,viewport.bottom-viewport.top)+"px";
  // Measure without rendering at an old position. No movement animation, so the tip cannot lag the mouse.
  node.style.visibility="hidden";node.hidden=false;
  const size={width:node.offsetWidth,height:node.offsetHeight};
  const {left,top}=smartTooltipPosition(anchor,size,plot,r,viewport);
  node.style.left=Math.round(left)+"px";node.style.top=Math.round(top)+"px";node.style.visibility="visible";biTipOwner=chart;
}
function installChartTooltip(){
  // Positioner follows the event itself instead of the centre/end of a bar.
  Chart.Tooltip.positioners.biCursor=function(elements,eventPosition){
    if(!elements.length)return false;
    if(Number.isFinite(eventPosition?.x)&&Number.isFinite(eventPosition?.y))return eventPosition;
    return Chart.Tooltip.positioners.average.call(this,elements,eventPosition);
  };
  Object.assign(Chart.defaults.plugins.tooltip,{enabled:false,position:"biCursor",external:externalChartTooltip});
  Chart.register({id:"biTooltipCleanup",beforeUpdate:hideChartTooltip,afterDestroy:hideChartTooltip,resize:hideChartTooltip,
    afterEvent(chart,args){if(args.event.type==="mouseout")hideChartTooltip(chart)}});
  addEventListener("scroll",()=>hideChartTooltip(),true);
  addEventListener("resize",()=>hideChartTooltip());
  addEventListener("fullscreenchange",()=>hideChartTooltip());
}
if(typeof Chart!=="undefined"&&Chart.Tooltip?.positioners)installChartTooltip();

function percentTooltip(mode,actual,s,sourceCtx){
  const meta=sourceCtx?.model||model,rate=s&&isRatioMetric(s,sourceCtx?.rows||raw,meta),callbacks={};
  callbacks.label=ctx=>{
    const original=actual[ctx.datasetIndex]?.data[ctx.dataIndex],v=ctx.raw;
    const metric=metricLabel(s,meta);
    const series=actual[ctx.datasetIndex]?.name,category=circularShareTypes.includes(s?.type)?ctx.label:"",caption=[category,series,metric].filter(Boolean).join(" · ")+": ";
    if(mode==="actual")return caption+(rate?ratioFormat(v):valueFormat(v));
    return caption+valueFormat(v)+(Number.isFinite(v)?"%":"")+(Number.isFinite(original)?" (ค่าจริง "+(rate?ratioFormat(original):valueFormat(original))+")":"");
  };
  if(circularShareTypes.includes(s?.type))callbacks.afterLabel=ctx=>{
    const share=chartCircularShares(ctx.chart,ctx.datasetIndex)[ctx.dataIndex];
    return Number.isFinite(share)?"ส่วนแบ่ง "+circularShareText(share):"";
  };
  return {callbacks};
}
// Summarize the currently selected plot. Calculate its overall metric directly on
// filtered rows (never add averages, distinct counts or ratios from individual groups).
function chartSummary(rows,s,plot,ctx){
  const aggNames={sum:"ผลรวม",avg:"ค่าเฉลี่ย",count:"จำนวนแถว",countd:"นับไม่ซ้ำ",ratio:"อัตราส่วนจากผลรวม",min:"ต่ำสุด",max:"สูงสุด"};
  const aggregateLabel=metricLabel(s,ctx?.model||model);
  const aggregate=calc(rows,s,undefined,ctx),pct=plot.mode!=="actual",ratio=isRatioMetric(s,ctx?.rows||raw,ctx?.model||model);
  let lo=null,hi=null;
  for(const series of plot.sets){
    series.data.forEach((value,i)=>{
      if(!Number.isFinite(value))return;
      const detail=(plot.labels[i]||"(ว่าง)")+(series.name===null?"":" · "+(series.name||"(ว่าง)"));
      const point={value,detail};
      if(!lo||value<lo.value)lo=point;
      if(!hi||value>hi.value)hi=point;
    });
  }
  return [
    {label:"จำนวนกลุ่มในกราฟ",value:plot.labels.length,detail:"จาก "+valueFormat(rows.length)+" แถวหลังกรอง"},
    {label:aggregateLabel,value:aggregate,ratio,detail:pct?"ค่าจริงจากข้อมูลหลังกรอง":"คำนวณจากข้อมูลหลังกรอง"},
    {label:"ต่ำสุดของจุดกราฟ",value:lo?.value??null,detail:lo?.detail||"ไม่มีค่าที่แสดง",percent:pct,ratio:ratio&&!pct},
    {label:"สูงสุดของจุดกราฟ",value:hi?.value??null,detail:hi?.detail||"ไม่มีค่าที่แสดง",percent:pct,ratio:ratio&&!pct}
  ];
}
function renderChartSummary(summary){
  // Presentation order only: keep chartSummary indices stable for linked Canvas KPIs.
  const cards=summary?.length===4?[summary[0],summary[2],summary[3],summary[1]]:(summary||[]);
  $("kpi").replaceChildren(...cards.map(item=>{
    const card=el("div",{className:"card kpi-card"});
    const label=el("div",{className:"kpi-label",textContent:item.label}),value=item.value;
    const shown=typeof value==="number"?(item.ratio?ratioFormat(value):valueFormat(value)+(item.percent&&Number.isFinite(value)?"%":"")):value==null?"–":String(value);
    const metric=el("b",{textContent:shown,title:value==null?"":item.ratio?ratioFormat(value):String(value)+(item.percent?"%":"")});
    card.append(label,metric,el("div",{className:"kpi-detail",textContent:item.detail,title:item.detail}));return card;
  }));
}
const snapshot=()=>cloneChartConfig(visualFilters(chartConfigs.get(selectedChartId)));
// Each visual owns its click filter; report-wide Filters remain independent.
function chartPointFilter(s,ctx){
  const p=s?.pointFilter;
  return p&&p.x===s.x&&(p.bucket||"")===(s.bucket||"")&&(ctx?.cols||cols).includes(p.x)&&Array.isArray(p.values)&&p.values.length?p:null;
}
function toggleChartPoint(s,label,ctx){
  if(!(ctx?.cols||cols).includes(s.x))return false;
  const values=[...new Set((ctx?.rows||raw).filter(r=>bucket(r[s.x],s)===label).map(r=>cellKey(r[s.x])))];
  if(!values.length)return false;
  const previous=chartPointFilter(s,ctx)?.values||[],same=previous.length===values.length&&values.every(v=>previous.includes(v));
  if(same)delete s.pointFilter;else s.pointFilter={x:s.x,bucket:s.bucket||"",values};
  return true;
}
function syncChartFilterButton(){
  const s=chartConfigs.get(selectedChartId),button=$("uncross");
  button.hidden=!chartPointFilter(s);button.textContent="ล้างตัวกรองจากการคลิกกราฟที่เลือก";
}
function draw(){
  reconcileChartConfigs();
  
  ro.disconnect();charts.forEach(c=>c?.destroy());charts=[];chartViews.clear();$("grid").replaceChildren();
  specs.forEach((s,i)=>{
    const card=el("div",{className:"card",tabIndex:0}),head=el("div",{className:"head"}),set=el("div",{className:"set"}),box=el("div",{className:"box"}),cv=el("canvas"),name=el("input",{className:"title",ariaLabel:"ชื่อกราฟ",value:s.title||""}),warn=el("div",{role:"status",className:"visual-soft-warning"}),grip=el("span",{className:"grip",textContent:"⠿",title:"ลากเพื่อย้าย"});
    card.dataset.chartId=s.chartId;
    head.append(grip,name);
    if(specs.length>1)head.append(el("button",{textContent:"ลบ",className:"btn-subtle btn-danger-text",onclick:()=>removeReportChart(s.chartId)}));
    let chart;
    const paint=(remember=true)=>{
      const dateAxis=mostly(s.x,day),bucketField=set.querySelector("[data-k=bucket]"),bucketSelect=set.querySelector("[data-k=bucket] select");
      if(dateAxis)s.bucket=s.bucket||"day";else delete s.bucket;
       if(s.pointFilter&&!chartPointFilter(s))delete s.pointFilter;
       const d=data(s);
      if(bucketField)bucketField.hidden=!dateAxis;
      if(bucketSelect)bucketSelect.value=s.bucket||"day";
      const aggSelect=set.querySelector("[data-k=agg] select");aggSelect.value=s.agg;aggSelect.disabled=!!model.m[s.y]&&s.agg!=="ratio";aggSelect.title=aggSelect.disabled?"เมชเชอร์ใช้สูตร DAX ของตัวเอง":"";
      const meta=columnMetadata(s.y,raw,model,s),seriesMessage=seriesWarning(s,d),seriesHint=set.querySelector("[data-series-hint]"),aggHint=set.querySelector("[data-agg-hint]");
      seriesHint.textContent=seriesMessage;seriesHint.hidden=!seriesMessage;
      aggHint.textContent=s.agg==="ratio"?"ผลรวมตัวตั้ง ÷ ผลรวมตัวหาร":model.m[s.y]?"เมชเชอร์ใช้สูตร DAX":"แนะนำ: "+metricRecommendation(s,raw,model)+" · เปลี่ยนได้เอง";
      const auto=metricLabel(s,model)+" ตาม "+s.x;
      name.placeholder=auto;card.setAttribute("role","group");card.setAttribute("aria-label",s.title||auto);
      if(chart)chart.destroy();
      if(!cv.isConnected)box.replaceChildren(cv);delete cv.dataset.advanced;
      if(remember)queueSave();
      const {labels,sets,actual,mode,warning}=displayData(d,s),hasNegative=[...sets,...actual].some(g=>g.data.some(v=>typeof v==="number"&&v<0)),pie=["pie","doughnut","polarArea"].includes(s.type),color={green:"#01B8AA",blue:"#118DFF",purple:"#744EC2",orange:"#E66C37"}[s.color||"green"];
      const plottedSets=pie&&hasNegative?sets.map(g=>({...g,data:g.data.map(()=>null)})):sets;
      let summaryCache;card._summary=()=>summaryCache??=(chartSummary(d,s,{labels,sets:plottedSets,mode}));
      if(s.chartId===selectedChartId){renderChartSummary(card._summary());updateVisualHeading(s,card);reportFilterTitle(s);syncChartFilterButton();syncSelectedReportData(d)}
      card._singleSeries=sets[0]?.name===null;
      const type=[...HB,...ST,"bar"].includes(s.type)?"bar":s.type==="area"?"line":s.type,soft=s.type==="area"||s.type==="radar";
      const palette=["#118DFF","#12239E","#E66C37","#6B007B","#E044A7","#744EC2","#D9B300","#D64550","#01B8AA","#374649","#FD625E","#F2C80F"];
      warn.textContent=visualWarnings(s,d).join(" · ");
      const bad=mostly(s.x,day)?d.filter(r=>!day(r[s.x])).length:0;
      const invalid=!model.m[s.y]&&["sum","avg","min","max"].includes(s.agg)?d.filter(r=>!blank(r[s.y])&&!Number.isFinite(num(r[s.y]))).length:0;
      if(invalid)warn.textContent+=" มี "+invalid+" แถวที่ไม่ใช่ตัวเลข (ไม่นำมาคำนวณ)";
      if(bad)warn.textContent+=" มี "+bad+" แถวที่อ่านวันที่ไม่ได้";
      if(s.agg!=="ratio"&&meta.mixed&&!["count","countd"].includes(s.agg))warn.textContent+=" มีทั้งค่าที่มีและไม่มี %: ตัวเลขที่ไม่มี % จะใช้เป็นอัตราส่วนตามค่าจริง (0.15 = 15%)";
      if(warning)warn.textContent+=" "+warning;if(!d.length)warn.textContent+=" ไม่พบข้อมูลหลังกรอง";
      if(mode==="stack100"&&hasNegative)warn.textContent+=" กราฟ 100% ที่มีค่าติดลบคิดสัดส่วนจากผลรวมค่าสัมบูรณ์";
      if(s.agg!=="ratio"&&model.m[s.y]){try{measure(s.y,flt(s),d)}catch(e){warn.textContent+=" สูตร "+s.y+": "+e.message}}
      if(pie&&hasNegative)warn.textContent+=" กราฟวงกลมไม่รองรับสัดส่วนติดลบ แนะนำใช้กราฟแท่ง";
      renderSoftWarning(warn,s,warn.textContent.trim(),queueSave);
      if(typeof BIAdvanced!=="undefined"&&BIAdvanced.has(s.type)){
        const plot=advancedPlot(d,s,undefined,{labels,sets:plottedSets,actual,mode,warning});
        chart=charts[i]=BIAdvanced.draw(cv,s,plot,{metric:metricLabel(s,model),axis:s.x,ratio:isRatioMetric(s),accent:color,ink:Chart.defaults.color,grid:Chart.defaults.borderColor,onPoint:index=>{const v=labels[index];if(v!==undefined&&isCurrentChart(card,s)){pick(s.chartId);if(toggleChartPoint(s,v)){paint();syncChartFilterButton()}}}});
        return;
      }
      chart=charts[i]=new Chart(cv,{type,data:{labels,datasets:plottedSets.map((g,k)=>{const c=g.name===null?color:palette[k];
          return {label:g.name===null?(s.title||auto):g.name||"(ว่าง)",data:g.data,...(pie?{}:{backgroundColor:soft?c+"55":c,borderColor:c,fill:soft,tension:.3})}}).concat(refLines(s,sets,labels))},
        options:{maintainAspectRatio:false,onClick:(e,hit)=>{if(hit.length){if(hit[0].datasetIndex>=sets.length)return;const v=labels[hit[0].index],axis=s.x,period=s.bucket,project=current;if(v!==undefined)setTimeout(()=>{if(current===project&&isCurrentChart(card,s)&&s.x===axis&&s.bucket===period){pick(s.chartId);if(toggleChartPoint(s,v)){paint();syncChartFilterButton()}}})}},indexAxis:HB.includes(s.type)?"y":"x",scales:chartScales(s,mode),
          plugins:{legend:{display:pie||sets[0].name!==null},tooltip:percentTooltip(mode,actual,s)}}});
    };
    const field=(text,key,list)=>{
      const l=el("label",{textContent:text}),q=el("select");
      q.append(...list.filter(([v])=>!["x","y","series"].includes(key)||vis(v)||v===s[key]).map(([v,t])=>el("option",{value:v,textContent:t})));
      q.value=s[key]||list[0][0];q.onchange=()=>{if(!isActiveChart(card,s))return;const changed=s[key]!==q.value;if(key==="y"&&changed)changeVisualMetric(s,q.value);else if(key==="agg"&&changed)setAggregation(s,q.value);else s[key]=q.value;if(key==="x"&&changed){delete s.bucket;delete s.pointFilter;s.axisManual=true}if(key==="agg"&&changed)s.aggManual=true;paint();if(changed)showSuggest();if(changed&&["x","y","agg","series","type"].includes(key))mountPane()};
      l.dataset.k=key;l.append(q);set.append(l);
    };
    const same=a=>a.map(c=>columnOption(c,raw,model,s));
    field("แกน","x",same(cols));
    field("ค่า","y",same(cols));
    {const q=set.lastElementChild.querySelector("select"),m=measures();
      const grp=(label,list)=>{const g=el("optgroup",{label});g.append(...list.filter(c=>vis(c)||c===s.y).map(c=>el("option",{value:c,textContent:model.m[c]?c+" [DAX]":columnOption(c)[1]})));return g};
      q.replaceChildren(grp("ตัวเลขที่รวมได้",m),grp("คอลัมน์อื่นๆ",cols.filter(c=>!m.includes(c))),grp("เมชเชอร์ (DAX)",Object.keys(model.m)));q.value=s.y;}
    field("คำนวณ","agg",[["sum","ผลรวม"],["avg","ค่าเฉลี่ย"],["count","จำนวนแถว"],["countd","นับไม่ซ้ำ"],["min","ต่ำสุด"],["max","สูงสุด"],RATIO_AGG]);
    const aggHint=el("span",{className:"visual-display-hint"});aggHint.dataset.aggHint="";set.lastElementChild.append(aggHint);
    field("แยกตาม","series",[["","ไม่แยก"],...same(cols)]);
    const seriesHint=el("span",{className:"visual-display-hint",role:"status"});seriesHint.dataset.seriesHint="";set.lastElementChild.append(seriesHint);
    field("ช่วงเวลา","bucket",[["day","วัน"],["month","เดือน"],["quarter","ไตรมาส"],["year","ปี"]]);
    s.sort=s.sort||"x";
    field("ชนิดกราฟ","type",TYPES.map(([v,n])=>[v,n]));
    s.color=s.color||"green";
    field("สี","color",[["green","เขียว"],["blue","น้ำเงิน"],["purple","ม่วง"],["orange","ส้ม"]]);
    name.oninput=()=>{if(!isCurrentChart(card,s))return;s.title=name.value;card.setAttribute("aria-label",s.title||name.placeholder);if(card._singleSeries&&chart?.data.datasets[0]){chart.data.datasets[0].label=name.value||name.placeholder;chart.update()}if(isActiveChart(card,s)){updateVisualHeading(s,card);reportFilterTitle(s)}queueSave()};
    box.append(cv);card.append(head,set,warn,box);$("grid").append(card);card._set=set;card._name=name;
    chartViews.set(s.chartId,{card,config:s,paint});
    card._display=mode=>{if(!isActiveChart(card,s)||!displayModes.some(([v])=>v===mode)||isStack100(s)||s.displayMode===mode)return;s.displayMode=mode;paint()};
    card._sort=value=>{if(!isActiveChart(card,s)||!["x","valueAsc","value","none"].includes(value)||s.sort===value)return;s.sort=value;paint()};
    card.addEventListener("pointerdown",()=>pick(s.chartId));card.addEventListener("focusin",()=>pick(s.chartId));
    if(presenting()&&!matchMedia("(max-width: 1000px)").matches)place(card,grip,s,i);
    paint(false);
  });
  if(typeof renderReportSlicers==="function")renderReportSlicers();
  fit();queueSave();
  mountPane();
}
function syncSelectedReportData(rows=data(chartConfigs.get(selectedChartId))){
  const fmt=v=>v.toLocaleString("th-TH",{maximumFractionDigits:2});
  $("found").textContent=`พบ ${fmt(rows.length)} จาก ${fmt(base().length)} แถว`+($("dedupe").checked?` (หลังลบซ้ำ จากเดิม ${fmt(raw.length)})`:"");
  const tr=(cells,t)=>{const r=el("tr");r.append(...cells.map(v=>el(t,{textContent:v})));return r};
  $("table").replaceChildren(tr(cols,"th"),...rows.slice(0,100).map(r=>tr(cols.map(c=>r[c]),"td")));
}
$("file").onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const buf=await f.arrayBuffer();let wb;
    if(/\.csv$/i.test(f.name)){
      let t;try{t=new TextDecoder("utf-8",{fatal:true}).decode(buf)}catch{t=new TextDecoder("windows-874").decode(buf)}
      wb=XLSX.read(t,{type:"string",raw:true});
    }else wb=XLSX.read(buf,{cellDates:true,cellNF:true});
    book=wb;bookName=f.name;
    $("sheet").replaceChildren(...wb.SheetNames.map(v=>el("option",{value:v,textContent:v})));
    $("sheet").hidden=wb.SheetNames.length<2;
    openSheet();
  }catch(err){BIDialog.alert("เปิดไฟล์ไม่ได้ ตรวจว่าเป็น CSV หรือ Excel")}
  e.target.value="";
};
// Excel percentages are stored as ratios: retain their number-format metadata.
function sheetPercentColumns(sheet,rows){
  if(!sheet?.["!ref"]||!rows.length)return [];
  const range=XLSX.utils.decode_range(sheet["!ref"]),keys=schemaColumns(rows),headers=[];
  for(let c=range.s.c;c<=range.e.c;c++){const cell=sheet[XLSX.utils.encode_cell({r:range.s.r,c})];headers.push(String(cell?.w??cell?.v??""))}
  const out=[];headers.forEach((header,i)=>{
    if(!header||!keys.includes(header)||headers.indexOf(header)!==headers.lastIndexOf(header))return;
    let count=0,percent=0;
    for(let r=range.s.r+1;r<=Math.min(range.e.r,range.s.r+200);r++){const cell=sheet[XLSX.utils.encode_cell({r,c:range.s.c+i})];if(!cell||blank(cell.v))continue;count++;if(cell.t==="n"&&/%/.test(String(cell.z||"").replace(/"[^"]*"|\\./g,"")))percent++}
    if(count&&count===percent)out.push(header);
  });return out;
}
function openSheet(){
    const sheet=$("sheet").value,source=book.Sheets[sheet],rows=XLSX.utils.sheet_to_json(source,{defval:""});
    for(const r of rows)for(const k in r)if(r[k] instanceof Date){const t=r[k];r[k]=day(`${t.getFullYear()}-${t.getMonth()+1}-${t.getDate()}`)}
    load(rows,sheet===book.SheetNames[0]?bookName:`${bookName} [${sheet}]`,sheetPercentColumns(source,rows));
}
$("sheet").onchange=openSheet;
$("dedupe").onchange=draw;
$("search").oninput=()=>{const s=chartConfigs.get(selectedChartId);if(!s)return;visualFilters(s).search=$("search").value;repaintReportFilter(s)};
$("clear").onclick=()=>{const s=chartConfigs.get(selectedChartId);if(!s)return;delete s.pointFilter;s.canvasFilters={search:"",fields:[]};buildFilters(true);repaintReportFilter(s)};
$("uncross").onclick=()=>{const s=chartConfigs.get(selectedChartId);if(!s)return;delete s.pointFilter;chartViews.get(s.chartId)?.paint();syncChartFilterButton()};
$("add").onclick=()=>addReportChart();
$("recent").onchange=async()=>{const f=await get($("recent").value);if(f){$("sheet").hidden=true;load(f.rows,f.name)}};
$("forget").onclick=async()=>{
  const name=$("recent").value;if(!name||!await BIDialog.confirm(`ลบ "${name}" และการตั้งค่าที่บันทึกไว้?`,{title:"ลบไฟล์",confirmLabel:"ลบไฟล์",danger:true}))return;
  clearTimeout(timer);await store("readwrite",o=>o.delete(name));window.cdel?.(name);
  if(name===current){current="";raw=[];$("app").hidden=true;try{localStorage.removeItem("mini-bi-last")}catch{};window.setRoute?.("welcome","หน้าแรก",false)}
  $("saved").textContent="";listRecent();
};
if(!window.isCanvasCloudRoute&&(location.pathname!=="/collab"&&location.pathname!=="/canvas/project"))listRecent();
addEventListener("DOMContentLoaded",async()=>{
  try{
    if(window.isCanvasCloudRoute||(location.pathname==="/collab"||location.pathname==="/canvas/project"))return;
    if(window.mbCloudReady)await window.mbCloudReady;
    const slug=window.getRoute?window.getRoute():"";
    if(slug==="welcome")return;
    const last=localStorage.getItem("mini-bi-last");
    const f=last&&!current?await get(last):null;
    if(f?.rows?.length)await load(f.rows,f.name);
    else if(window.biLegacyCanvasReturn){
      $("welcome").hidden=true;$("app").hidden=false;await window.openView?.("canvas",false);
    }else if(!current&&!slug)window.setRoute?.("welcome","หน้าแรก",false);
  }catch(e){if(window.biLegacyCanvasReturn){$("app").hidden=true;$("welcome").hidden=false;const card=el("div",{className:"wcard"});card.append(el("h2",{textContent:"เปิด Canvas ไม่สำเร็จ"}),el("p",{textContent:e.message||"กรุณาลองใหม่"}),el("a",{href:"/canvas/project",textContent:"กลับรายการโปรเจกต์"}));$("welcome").replaceChildren(card)}}
  finally{if(window.biLegacyCanvasReturn){window.finishProjectOpening?.();dispatchEvent(new Event("resize"))}}
});
$("export").onclick=()=>{
  const cell=v=>{let t=String(v);if(/^[=+\-@]/.test(t)&&isNaN(num(t)))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
  const csv=[cols,...data().map(r=>cols.map(c=>r[c]))].map(r=>r.map(cell).join(",")).join("\r\n");
  const a=el("a",{href:URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv"})),download:"filtered.csv"});a.click();URL.revokeObjectURL(a.href);
};
matchMedia("(max-width: 1000px)").addEventListener("change",()=>{if(presenting())draw()});
$("exit").onclick=()=>setPresent(false);
$("reset").onclick=()=>{specs.forEach(p=>delete p.pos);reportSlicers.forEach(p=>delete p.pos);draw();queueSave()};
addEventListener("keydown",e=>{if(e.key==="Escape"&&presenting())setPresent(false)});



/* Slicers are persisted with the active Report file, not copied into chart specs. */
function configureReportSlicer(state){
  if(!current||!cols.length)return;
  BISlicer.configure({state,sources:[{source:{file:current,table:""},label:current}],context:()=>({rows:raw,cols}),parseDate:day,parseNum:num,commit:next=>{
    if(state){const i=reportSlicers.findIndex(x=>x.id===state.id);if(i>=0)reportSlicers[i]=next}else reportSlicers.push({...next,beforeChartId:specs[0]?.chartId});draw();
  }});
}
function renderReportSlicers(){
  if(typeof BISlicer==="undefined")return;
  const tools=$("report-slicer-tools");if(tools){tools.replaceChildren(BISlicer.button("เพิ่ม Slicer","slicer",()=>configureReportSlicer()),BISlicer.button("ล้าง Slicer ทั้งหมด","clear",()=>{reportSlicers=reportSlicers.map(BISlicer.reset);draw()}));tools.children[1].disabled=!reportSlicers.some(BISlicer.active)}
  for(const [i,s] of reportSlicers.entries()){
    const card=el("div",{className:"card report-slicer-card"}),head=el("div",{className:"head report-slicer-layout"}),grip=el("span",{className:"bi-slicer-grip",textContent:"⠿",title:"ลากเพื่อย้าย"}),remove=el("button",{type:"button",textContent:"ลบ",onclick:()=>{reportSlicers=reportSlicers.filter(x=>x.id!==s.id);draw()}}),host=el("div");
    head.append(grip,el("span",{textContent:"Slicer"}));if(!presenting())head.append(remove);card.append(head,host);
    BISlicer.mount(host,s,cols.includes(s.column)?BISlicer.options(raw,s,day,num):null,next=>{const n=reportSlicers.findIndex(x=>x.id===s.id);if(n>=0){reportSlicers[n]=next;draw()}},{edit:presenting()?null:()=>configureReportSlicer(s)});
    const grid=$("grid"),target=!presenting()&&s.beforeChartId?Array.from(grid.children).find(n=>n.dataset.chartId===s.beforeChartId):null;
    grid.insertBefore(card,target||null);
    if(!presenting())for(const chart of grid.querySelectorAll("[data-chart-id]")){chart.ondragover=e=>{if(e.dataTransfer.types.includes("text/plain"))e.preventDefault()};chart.ondrop=e=>{const moved=reportSlicers.find(v=>v.id===e.dataTransfer.getData("text/plain"));if(!moved)return;e.preventDefault();moved.beforeChartId=chart.dataset.chartId;draw()}}
    if(presenting()&&!matchMedia("(max-width: 1000px)").matches)place(card,grip,s,specs.length+i);
    else if(!presenting()){card.style.minHeight=(s.cardHeight||180)+"px";const up=el("button",{type:"button",textContent:"↑",title:"ย้ายขึ้น",onclick:()=>{if(i>0){[reportSlicers[i-1],reportSlicers[i]]=[reportSlicers[i],reportSlicers[i-1]];draw()}}}),down=el("button",{type:"button",textContent:"↓",title:"ย้ายลง",onclick:()=>{if(i<reportSlicers.length-1){[reportSlicers[i+1],reportSlicers[i]]=[reportSlicers[i],reportSlicers[i+1]];draw()}}});head.append(up,down);
      grip.draggable=true;grip.ondragstart=e=>{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",s.id)};card.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect="move"};card.ondrop=e=>{e.preventDefault();const from=reportSlicers.findIndex(v=>v.id===e.dataTransfer.getData("text/plain"));if(from<0||from===i)return;const [moved]=reportSlicers.splice(from,1);moved.beforeChartId=s.beforeChartId;reportSlicers.splice(i,0,moved);draw()};
      const resize=el("input",{type:"range",min:180,max:600,value:s.cardHeight||240,ariaLabel:"ความสูง Slicer",oninput:()=>{card.style.height=resize.value+"px"},onchange:()=>{s.cardHeight=+resize.value;queueSave()}});head.append(resize);card.style.height=(s.cardHeight||240)+"px"}
  }
}
