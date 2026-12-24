"use strict";
// Pure, server-side calculations on share-specific projections. No original source records leave the API.
const blank=v=>v==null||(typeof v==="string"&&v.trim()==="");
const cellKey=v=>blank(v)?"":String(v);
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
function ratioResult(rows,s){
  const {numerator,denominator}=s.ratioMeasure||{};if(!numerator||!denominator)return null;
  const sums=[numerator,denominator].map(c=>{const values=rows.map(r=>num(r[c])).filter(Number.isFinite);return values.length?sumFinite(values):null});
  if(sums.some(v=>!Number.isFinite(v))||sums[1]===0)return null;
  const result=sums[0]/sums[1];return Number.isFinite(result)?result:null;
}
const HB=["hbar","stackbar","stackbar100"],ST=["stackcol","stackcol100","stackbar","stackbar100"],SPLIT=["bar","hbar","line","area","radar",...ST],REFT=["bar","stackcol","line","area"];
function norm100(s,labels,sets){if(!/100$/.test(s.type))return;
  labels.forEach((_,j)=>{const tot=sumFinite(sets.map(g=>g.data[j]).filter(Number.isFinite).map(Math.abs));
    sets.forEach(g=>{const v=g.data[j];g.data[j]=Number.isFinite(v)&&Number.isFinite(tot)&&tot>0?v/tot*100:null})})}
function refLines(s,sets,labels){
  if(!REFT.includes(s.type))return [];const out=[];
  const ref=(label,v,c)=>out.push({type:"line",label,data:labels.map(()=>v),borderColor:c,borderDash:[6,4],borderWidth:2,pointRadius:0,fill:false,order:-1});
  if(s.avg){const v=sets[0].data.filter(x=>typeof x==="number");if(v.length)ref("ค่าเฉลี่ยของจุดกราฟ"+(sets[0].name===null?"":": "+(sets[0].name||"(ว่าง)")),sumFinite(v)/v.length,"#E66C37")}
  const target=s[targetKey(s)];if(target!=null&&target!==""&&Number.isFinite(+target))ref("เป้าหมาย",+target,"#D64550");
  return out}
const model={m:{}},flt=()=>[],bucket=v=>cellKey(v),metricLabel=s=>s.metric,isRatioMetric=s=>false;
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
const isStack100=s=>s.type==="stackcol100"||s.type==="stackbar100";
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
const valueFormat=v=>Number.isFinite(v)?v.toLocaleString("th-TH",{maximumFractionDigits:2}):"–";
const ratioFormat=v=>Number.isFinite(v)?valueFormat(v*100)+"%":"–";
function chartSummary(rows,s,plot,ctx){
  const aggNames={sum:"ผลรวม",avg:"ค่าเฉลี่ย",count:"จำนวนแถว",countd:"นับไม่ซ้ำ",ratio:"อัตราส่วนจากผลรวม",min:"ต่ำสุด",max:"สูงสุด"};
  const aggregateLabel=metricLabel(s,ctx?.model||model);
  const aggregate=calc(rows,s,undefined,ctx),pct=plot.mode!=="actual",ratio=!!s.ratio;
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
const aggregations=new Set(["sum","avg","min","max","count","countd","ratio"]);
const kinds=new Set(["text","number","date"]);
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const scalar=v=>v===null||finite(v)||typeof v==="string";
function validPrivate(snapshot){
  const pages=snapshot.slicerPrivate;
  if(pages===undefined)return !snapshot.pages.some(p=>p.items.some(i=>i.t==="slicer"));
  if(!Array.isArray(pages)||pages.length!==snapshot.pages.length)return false;
  let total=0;
  return pages.every((records,i)=>{
    if(!Array.isArray(records))return false;
    const items=snapshot.pages[i].items,ids=new Set(items.map(t=>t.id)),slicers=new Set(items.filter(t=>t.t==="slicer").map(t=>t.id));
    if(ids.size!==items.length||!items.filter(t=>t.t==="slicer").every(t=>t.slicer&&kinds.has(t.slicer.kind)&&["list","dropdown","range"].includes(t.slicer.mode)&&t.options&&(t.slicer.mode==="range"?scalar(t.options.min)&&scalar(t.options.max):Array.isArray(t.options.values)&&t.options.values.every(v=>typeof v==="string"))))return false;
    const seen=new Set();
    return records.every(r=>{
      if(!r||!ids.has(r.id)||seen.has(r.id)||!items.some(t=>t.id===r.id&&["chart","kpi"].includes(t.t))||!Array.isArray(r.slicerIds)||!r.slicerIds.length||!r.slicerIds.every(id=>slicers.has(id))||!Array.isArray(r.rows)||!r.spec||!aggregations.has(r.spec.agg)||!["chart","kpi"].includes(r.kind))return false;
      seen.add(r.id);total+=r.rows.length;if(total>200000)return false;
      return r.rows.every(a=>Array.isArray(a)&&(a.length===6||r.spec.type==="combo"&&a.length===7&&scalar(a[6]))&&Array.isArray(a[0])&&a[0].length===r.slicerIds.length&&a[0].every(scalar)&&a.slice(1,5).every(scalar)&&(a[5]===null||Array.isArray(a[5])&&a[5].every(v=>typeof v==="string")));
    });
  });
}
function selection(item,input){
  const s=item.slicer,opts=item.options;
  if(!input||typeof input!=="object")throw Error("ตัวกรองไม่ถูกต้อง");
  if(s.mode!=="range"){
    if(input.values===null)return ()=>true;
    if(!Array.isArray(input.values)||input.values.length>opts.values.length)throw Error("รายการตัวกรองไม่ถูกต้อง");
    const available=new Set(opts.values),set=new Set(input.values);if([...set].some(x=>!available.has(x)))throw Error("ค่าตัวกรองไม่ถูกต้อง");
    return v=>set.has(v);
  }
  const parse=v=>{if(v==="")return "";if(s.kind==="date"){if(typeof v!=="string"||day(v)!==v)throw Error("วันที่ไม่ถูกต้อง");return v}if(typeof v!=="string"||v.trim()===""||!finite(Number(v)))throw Error("ช่วงตัวเลขไม่ถูกต้อง");return Number(v)};
  const lo=parse(input.min),hi=parse(input.max);if(lo!==""&&hi!==""&&lo>hi)throw Error("ช่วงไม่ถูกต้อง");
  if(lo===""&&hi==="")return ()=>true;
  return v=>v!==null&&v!==""&&(lo===""||v>=lo)&&(hi===""||v<=hi);
}
function filterPage(snapshot,page,selected){
  if(!Number.isInteger(page)||page<0||page>=snapshot.pages.length||!selected||typeof selected!=="object"||Array.isArray(selected))throw Error("หน้าไม่ถูกต้อง");
  const items=snapshot.pages[page].items,record=snapshot.slicerPrivate?.[page]||[],slicers=items.filter(i=>i.t==="slicer");
  if(Object.keys(selected).some(id=>!slicers.some(t=>t.id===id)))throw Error("ไม่พบ Slicer");
  const tests=new Map(slicers.map(t=>[t.id,selection(t,Object.hasOwn(selected,t.id)?selected[t.id]:t.slicer)]));
  const updates=[];
  for(const r of record){
    const item=items.find(i=>i.id===r.id),f=r.slicerIds.map(id=>tests.get(id)),chosen=r.rows.filter(row=>f.every((test,i)=>test(row[0][i])));
    const s={...r.spec,x:"x",y:"v",series:r.spec.split?"series":"",ratioMeasure:{numerator:"v",denominator:"den"}};
    const ctx={cols:["x","v","series","den","second"],model:{m:{}}},rows=chosen.map(row=>({x:row[1],series:row[2],v:row[3],den:row[4],second:row[6]??null}));
    const fmt=v=>s.ratio?ratioFormat(v):valueFormat(v);
    if(s.type==="rawtable"){const size=s.rows,from=Math.min(s.page,Math.max(0,Math.ceil(chosen.length/size)-1))*size;updates.push({id:r.id,chart:{...item.chart,table:chosen.slice(from,from+size).map(a=>a[5])}});continue}
    let plot=s.type==="card"?{labels:[s.metric],sets:[{name:null,data:[calc(rows,s,undefined,ctx)]}],actual:[],mode:"actual",warning:""}:displayData(rows,s,ctx);
    const pie=["pie","doughnut","polarArea"].includes(s.type);
    const summaryPlot=p=>pie&&[...p.sets,...p.actual].some(g=>g.data.some(v=>finite(v)&&v<0))?{...p,sets:p.sets.map(g=>({...g,data:g.data.map(()=>null)}))}:s.type==="table"?{...p,sets:p.sets.slice(0,1)}:p;
    const summary=chartSummary(rows,s,summaryPlot(plot),ctx);
    if(r.kind==="kpi"){updates.push({id:r.id,kpi:{...item.kpi,value:summary[["groups","aggregate","min","max"].indexOf(item.kpi.metric)]||null}});continue}
    const chart={...item.chart};delete chart.summaries;
    if(s.type==="card")chart.value=fmt(calc(rows,s,undefined,ctx));
    else if(s.type==="table")chart.table=plot.labels.map((label,i)=>[label,fmt(plot.sets[0]?.data[i])]);
    else{
      if(s.type==="combo"&&s.combo&&["sum","avg","min","max","count","countd"].includes(s.comboAgg)){
        const secondary=displayData(rows,{...s,type:"line",y:"second",agg:s.comboAgg,series:"",sort:"none",displayMode:"actual",ratioMeasure:null},ctx),mapping=new Map(secondary.labels.map((v,i)=>[v,secondary.sets[0]?.data[i]]));
        plot.combo={label:s.comboLabel,values:plot.labels.map(v=>mapping.get(v)??null),ratio:!!s.comboRatio,right:s.comboRight!==false};
      }
      if(s.type==="gauge"){plot.gaugeValue=calc(rows,s,undefined,ctx);plot.gaugeTarget=s.gaugeTarget}
      chart.plot=plot;chart.refs=refLines(s,plot.sets,plot.labels);
      if(r.linked&&plot.labels.length<=250&&plot.labels.length>1){const parts=new Map();for(const row of rows){if(!parts.has(row.x))parts.set(row.x,[]);parts.get(row.x).push(row)}chart.summaries=plot.labels.map(label=>{const part=parts.get(label)||[];return chartSummary(part,s,summaryPlot(displayData(part,s,ctx)),ctx)})}
    }
    updates.push({id:r.id,chart});
  }
  return updates;
}
function publicSnapshot(snapshot){const {slicerPrivate,...publicDoc}=snapshot;return publicDoc}
module.exports={validPrivate,filterPage,publicSnapshot};
