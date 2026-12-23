/* กราฟจากตารางอื่น + การ์ดตัวเลข/ตาราง + รูปแบบข้อความ สำหรับหน้า Canvas */
const CV_FONTS=["Sarabun","Kanit","Prompt","Noto Sans Thai","Mitr","Mali","Charm","Arial","Georgia","Courier New"];
const cvFont=f=>f?`"${f}",sans-serif`:"";
const CV_AGG=[["sum","ผลรวม"],["avg","ค่าเฉลี่ย"],["count","จำนวนแถว"],["countd","จำนวนค่าไม่ซ้ำ"],["min","ต่ำสุด"],["max","สูงสุด"]];
const CV_TYPES=[["bar","คอลัมน์"],["hbar","แท่งแนวนอน"],["line","เส้น"],["area","พื้นที่"],["pie","วงกลม"],["doughnut","โดนัท"],["radar","เรดาร์"],["polarArea","โพลาร์"],["card","การ์ดตัวเลข"],["table","ตาราง"]];

/* ตารางทั้งหมด: ไฟล์ปัจจุบัน ไฟล์ที่เคยเปิด และตารางที่เพิ่มใน Model */
async function cvSources(){
  let files=[];try{files=await store("readonly",o=>o.getAll())}catch{}
  files=[{name:current,rows:raw,model},...files.filter(f=>f.name!==current)];
  const out=[];
  for(const f of files){
    if(f.rows?.length)out.push({file:f.name,table:"",label:f.name,rows:f.rows,meta:f.model||{}});
    for(const [t,rows] of Object.entries(f.model?.t||{}))if(rows.length)out.push({file:f.name,table:t,label:`${f.name} › ${t}`,rows});
  }
  return out;
}

function cvAggregate(rows,s){
  const calcOne=list=>{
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
async function cvDraw(it,host){
  const s=it.spec,src=(await cvSources()).find(x=>x.file===s.src.file&&x.table===s.src.table);
  if(!host.isConnected)return null;
  host.replaceChildren();
  if(!src){host.textContent="ไม่พบตารางต้นทาง (ไฟล์อาจถูกลบจากรายการ)";return null}
  const names=schemaColumns(src.rows);
  if(s.type==="rawtable"){
    const size=s.rows||25,last=Math.max(0,Math.ceil(src.rows.length/size)-1),from=Math.min(s.page||0,last)*size,
      t=el("table"),w=el("div"),row=(a,tag)=>{const tr=el("tr");a.forEach(v=>tr.append(el(tag,{textContent:v})));return tr};
    t.className="cvraw";t.style.cssText=`width:100%;border-collapse:collapse;font-size:${s.fs||13}px`;
    t.append(row(names,"th"),...src.rows.slice(from,from+size).map(r=>row(names.map(c=>r[c]),"td")));
    w.style.cssText="position:absolute;inset:0;overflow:auto";w.append(t);host.append(w);return null;
  }
  if((s.type!=="card"&&!names.includes(s.x))||(s.agg!=="count"&&!names.includes(s.y))){host.textContent="เลือกคอลัมน์ใหม่ที่แถบด้านบน";return null}
  const r=cvAggregate(src.rows,s),ratio=isRatioMetric(s,src.rows,src.meta||{}),fmt=v=>ratio?ratioFormat(v):valueFormat(v),
    color=s.hex||"#118DFF",font=cvFont(it.ff);
  if(s.type==="card"){
    const d=el("div",{textContent:fmt(r.total)});
    d.style.cssText=`height:100%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${Math.max(18,Math.min(it.h*.35,it.w*.14))}px;color:${color}`;
    host.append(d);return null;
  }
  const label=s.agg==="count"?"จำนวนแถว":s.y;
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
