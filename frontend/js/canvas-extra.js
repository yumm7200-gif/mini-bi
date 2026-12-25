/* กราฟจากตารางอื่น + การ์ดตัวเลข/ตาราง + รูปแบบข้อความ สำหรับหน้า Canvas */
const CV_FONTS=["Sarabun","Kanit","Prompt","Noto Sans Thai","Mitr","Mali","Charm","Arial","Georgia","Courier New"];
const cvFont=f=>f?`"${f}",sans-serif`:"";
const CV_AGG=[["sum","ผลรวม"],["avg","ค่าเฉลี่ย"],["count","จำนวนแถว"],["countd","จำนวนค่าไม่ซ้ำ"],["min","ต่ำสุด"],["max","สูงสุด"],["ratio","อัตราส่วนจากผลรวม (Ratio Measure)"]];
const CV_TYPES=[["bar","คอลัมน์"],["hbar","แท่งแนวนอน"],["line","เส้น"],["area","พื้นที่"],["pie","วงกลม"],["doughnut","โดนัท"],["radar","เรดาร์"],["polarArea","โพลาร์"],["card","การ์ดตัวเลข"],["table","ตาราง"]];

/* ตารางทั้งหมด: ไฟล์ปัจจุบัน ไฟล์ที่เคยเปิด และตารางที่เพิ่มใน Model */
function cvActiveFile(){
  return {name:current,rows:raw,model,specs,filterScope:"visual",search:"",dedupe:$("dedupe").checked,filters:{}};
}
async function cvFileRecords(){
  if((location.pathname==="/collab"||location.pathname==="/canvas/project"))return window.collabFiles?.()||[];
  let files=[];try{files=await store("readonly",o=>o.getAll())}catch{}
  files=files.map(normalizeReportRecord);return current?[cvActiveFile(),...files.filter(f=>f.name!==current)]:files;
}
async function cvSources(records){
  const files=records||await cvFileRecords(),out=[];
  for(const f of files){
    if(f.rows?.length)out.push({file:f.name,table:"",label:f.name,rows:f.rows,meta:f.model||{}});
    for(const [t,rows] of Object.entries(f.model?.t||{}))if(rows.length)out.push({file:f.name,table:t,label:`${f.name} › ${t}`,rows,meta:{}});
  }
  return out;
}
function cvSourceContext(src,files){
  if(!src)return null;
  const f=files.find(f=>f.name===src.file),rows=src.table?f?.model?.t?.[src.table]:f?.rows;
  if(!Array.isArray(rows))return null;
  const meta=src.table?{}:f.model||{};
  return {source:{file:src.file,table:src.table||""},rows,cols:schemaColumns(rows),model:{m:{},...meta},search:src.report&&f.filterScope!=="visual"?f.search||"":"",dedupe:!!(src.report&&f.dedupe),filters:src.report&&f.filterScope!=="visual"?f.filters||{}:{}};
}
async function cvImportFiles(files,projectOnly=false){
  // Import directly into the existing file store, without switching the active Report.
  const known=new Set((await cvFileRecords()).map(f=>f.name)),added=[],errors=[],records=[];
  function unique(name){let out=name,n=2;while(known.has(out))out=name+" ("+(n++)+")";known.add(out);return out}
  for(const file of files)try{
    const buf=await file.arrayBuffer();let wb;
    if(/\.csv$/i.test(file.name)){let text;try{text=new TextDecoder("utf-8",{fatal:true}).decode(buf)}catch{text=new TextDecoder("windows-874").decode(buf)}wb=XLSX.read(text,{type:"string",raw:true})}
    else wb=XLSX.read(buf,{cellDates:true,cellNF:true});
    for(const sheet of wb.SheetNames){
      const source=wb.Sheets[sheet],rows=XLSX.utils.sheet_to_json(source,{defval:""}).filter(r=>Object.values(r).some(v=>v!==""));
      for(const row of rows)for(const k in row)if(row[k] instanceof Date){const t=row[k];row[k]=day(t.getFullYear()+"-"+(t.getMonth()+1)+"-"+t.getDate())}
      if(!rows.length)continue;
      const name=unique(sheet===wb.SheetNames[0]?file.name:file.name+" ["+sheet+"]"),meta={m:{},c:{},t:{},r:[],h:[],d:[],percentColumns:sheetPercentColumns(source,rows)},names=schemaColumns(rows),preset=recommendedVisualPreset(rows,meta,"bar");
      const spec={chartId:newChartId(),...preset,x:preset.x||names[0],type:"bar",title:""};
      const record={name,time:Date.now(),rows,model:meta,specs:[spec],kpi:[],filterScope:"visual",search:"",dedupe:false,filters:{}};
      if(projectOnly)records.push(record);else await store("readwrite",o=>o.put(record));added.push(name);
    }
  }catch(err){errors.push(file.name)}
  if(!projectOnly)listRecent();return {added,errors,records};
}

function cvAggregate(rows,s){
  const calcOne=list=>{
    if(s.agg==="ratio")return ratioResult(list,s);
    if(s.agg==="count")return list.length;
    if(s.agg==="countd")return new Set(list.map(r=>r[s.y]).filter(v=>v!=="")).size;
    const v=list.map(r=>num(r[s.y])).filter(Number.isFinite);
    if(!v.length)return null;
    if(s.agg==="min")return v.reduce((a,b)=>Math.min(a,b));
    if(s.agg==="max")return v.reduce((a,b)=>Math.max(a,b));
    const sum=sumFinite(v),result=s.agg==="avg"?sum/v.length:sum;return Number.isFinite(result)?result:null;
  };
  if(s.type==="card")return {total:calcOne(rows)};
  const m=new Map();
  for(const r of rows){const k=String(r[s.x]??"");if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
  let out=[...m].map(([k,l])=>[k,calcOne(l)]);
  const byLabel=s.type==="line"||s.type==="area";
  out.sort(byLabel?(a,b)=>a[0].localeCompare(b[0],"th",{numeric:true}):(a,b)=>b[1]-a[1]);
  return {points:out.slice(0,byLabel?500:30),more:Math.max(0,out.length-(byLabel?500:30))};
}

/* วาดกราฟของตารางที่เลือก คืนค่า Chart (ถ้ามี) */
async function cvDraw(it,host,sourceCtx){
  const s=it.spec,ctx=sourceCtx||cvSourceContext(s.src,await cvFileRecords()),src=ctx?{rows:data(s,ctx),meta:ctx.model}:null;
  if(!host.isConnected)return null;
  host.replaceChildren();
  if(!src){host.textContent="ไม่พบตารางต้นทาง (ไฟล์อาจถูกลบจากรายการ)";return null}
  const names=ctx.cols;
  if(!src.rows.length&&s.type!=="card"){host.textContent="ไม่พบข้อมูลหลังกรอง";return null}
  if(s.type==="rawtable"){
    const size=s.rows||25,last=Math.max(0,Math.ceil(src.rows.length/size)-1),from=Math.min(s.page||0,last)*size,
      t=el("table"),w=el("div"),row=(a,tag)=>{const tr=el("tr");a.forEach(v=>tr.append(el(tag,{textContent:v})));return tr};
    t.className="cvraw";t.style.cssText=`width:100%;border-collapse:collapse;font-size:${s.fs||13}px`;
    t.append(row(names,"th"),...src.rows.slice(from,from+size).map(r=>row(names.map(c=>r[c]),"td")));
    w.style.cssText="position:absolute;inset:0;overflow:auto";w.append(t);host.append(w);return null;
  }
  if((s.type!=="card"&&!names.includes(s.x))||(s.agg!=="count"&&s.agg!=="ratio"&&!names.includes(s.y)&&!ctx.model.m?.[s.y])){host.textContent="เลือกคอลัมน์ใหม่ที่แถบด้านบน";return null}
  const r=s.type==="card"?{total:calc(src.rows,s,undefined,ctx)}:(()=>{const p=displayData(src.rows,s,ctx);return {points:p.labels.map((k,i)=>[k,p.sets[0]?.data[i]]),more:0}})(),ratio=isRatioMetric(s,ctx.rows,ctx.model),fmt=v=>ratio?ratioFormat(v):valueFormat(v),
    color=s.hex||"#118DFF",font=cvFont(it.ff);
  if(s.type==="card"){
    const d=el("div",{textContent:fmt(r.total)});
    d.style.cssText=`height:100%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${Math.max(18,Math.min(it.h*.35,it.w*.14))}px;color:${color}`;
    host.append(d);return null;
  }
  const label=s.agg==="ratio"?metricLabel(s,ctx.model):s.agg==="count"?"จำนวนแถว":s.y;
  if(s.type==="table"){
    const t=el("table"),row=(a,tag)=>{const tr=el("tr");a.forEach(v=>tr.append(el(tag,{textContent:v})));return tr};
    t.style.cssText="width:100%;border-collapse:collapse;font-size:13px";
    t.append(row([s.x,label],"th"),...r.points.map(p=>row([p[0]||"(ว่าง)",fmt(p[1])],"td")));
    const w=el("div");w.style.cssText="position:absolute;inset:0;overflow:auto";w.append(t);host.append(w);return null;
  }
  const c=el("canvas");host.append(c);
  const pie=["pie","doughnut","polarArea"].includes(s.type),
    PAL=["#118DFF","#12239E","#E66C37","#6B007B","#E044A7","#744EC2","#D9B300","#D64550","#01B8AA","#374649"],
    bg=pie?r.points.map((_,i)=>PAL[i%PAL.length]):["area","radar"].includes(s.type)?color+"55":color;
  return new Chart(c,{type:s.type==="hbar"?"bar":s.type==="area"?"line":s.type,
    data:{labels:r.points.map(p=>p[0]||"(ว่าง)"),datasets:[{label:label+(r.more?` (แสดง ${r.points.length} อันดับแรก)`:""),data:r.points.map(p=>p[1]),backgroundColor:bg,borderColor:pie?"#fff":color,fill:s.type==="area",tension:.3}]},
    options:{maintainAspectRatio:false,color:"#444",indexAxis:s.type==="hbar"?"y":"x",font:font?{family:font}:{},scales:ratio&&!["pie","doughnut"].includes(s.type)?{[s.type==="hbar"?"x":["radar","polarArea"].includes(s.type)?"r":"y"]:{ticks:{callback:v=>ratioFormat(Number(v))}}}:{},plugins:{legend:{display:pie||!!r.more},tooltip:ratio?{callbacks:{label:ctx=>fmt(ctx.raw)}}:{}}}});
}

