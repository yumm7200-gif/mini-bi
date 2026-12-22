$("dbload").onclick=async()=>{
  let api="";try{api=new URLSearchParams(location.search).get("api")||localStorage.getItem("miniBiApi")||""}catch{}
  api=(api||prompt("URL ของ API (เช่น https://mini-bi-api.onrender.com)")||"").trim().replace(/\/$/,"");
  if(!api)return;
  try{
    const ds=await (await fetch(api+"/api/datasets")).json();
    if(!ds.datasets?.length)return alert("ไม่พบตารางในฐานข้อมูล");
    const pick=prompt("เลือกตารางที่จะโหลด:\n"+ds.datasets.map((d,i)=>`${i+1}. ${d.name} (${d.columns.length} คอลัมน์)`).join("\n"),"1");
    const d=ds.datasets[(parseInt(pick,10)||0)-1];if(!d)return;
    const r=await fetch(api+"/api/query",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sql:`SELECT * FROM "${d.name.replace(/"/g,'""')}"`,limit:10000})});
    const j=await r.json();if(!r.ok)throw Error(j.message||r.status);
    try{localStorage.setItem("miniBiApi",api)}catch{}
    await load(j.rows,"db:"+d.name);
  }catch(e){alert("เชื่อมต่อฐานข้อมูลไม่สำเร็จ: "+e.message)}
};
