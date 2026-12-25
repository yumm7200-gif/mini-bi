$("dbload").onclick=async()=>{
  let api="";try{api=new URLSearchParams(location.search).get("api")||localStorage.getItem("miniBiApi")||""}catch{}
  api=(api||await BIDialog.prompt("URL ของ API (เช่น https://mini-bi-api.onrender.com)","",{title:"เชื่อมต่อฐานข้อมูล",inputLabel:"URL ของ API"})||"").trim().replace(/\/+$/,"");
  if(!api)return;
  if(!/^https?:\/\//i.test(api))return BIDialog.alert("URL ต้องขึ้นต้นด้วย http:// หรือ https://");
  try{
    const dsRes=await fetch(api+"/api/datasets");
    const ds=await dsRes.json().catch(()=>({}));
    if(!dsRes.ok)throw Error(ds.message||`HTTP ${dsRes.status}`);
    if(!ds.datasets?.length)return BIDialog.alert("ไม่พบตารางในฐานข้อมูล (ลองรัน api/schema.sql และ api/seed.sql บน Neon ก่อน)");
    const pick=await BIDialog.prompt("เลือกตารางที่จะโหลด","1",{title:"เลือกตาราง",items:ds.datasets.map((d,i)=>`${i+1}. ${d.name} (${d.columns.length} คอลัมน์)`),inputLabel:"หมายเลขตาราง",confirmLabel:"โหลดตาราง"});
    if(pick===null)return;
    const d=ds.datasets[(parseInt(pick,10)||0)-1];if(!d)return;
    const r=await fetch(api+"/api/query",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sql:`SELECT * FROM "${d.name.replace(/"/g,'""')}"`,limit:10000})});
    const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.message||`HTTP ${r.status}`);
    try{localStorage.setItem("miniBiApi",api)}catch{}
    await load(j.rows,"db:"+d.name);
  }catch(e){BIDialog.alert("เชื่อมต่อฐานข้อมูลไม่สำเร็จ: "+e.message)}
};

