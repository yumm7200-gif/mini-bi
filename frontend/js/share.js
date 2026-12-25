/* Account-owned share creation/management; viewer never loads this script. */
(()=>{
const API="https://mini-bi.onrender.com";
const times=[["5m","5 นาที"],["10m","10 นาที"],["15m","15 นาที"],["30m","30 นาที"],["1h","1 ชั่วโมง"],["5h","5 ชั่วโมง"],["1d","1 วัน"],["3d","3 วัน"],["7d","7 วัน"],["15d","15 วัน"],["never","ไม่กำหนด"]];
const node=(tag,attrs={},...children)=>{const n=document.createElement(tag);Object.assign(n,attrs);n.append(...children);return n};
const button=(text,fn,cls="")=>node("button",{type:"button",textContent:text,className:cls,onclick:fn});
const format=t=>t?new Date(t).toLocaleString("th-TH",{dateStyle:"medium",timeStyle:"short"}):"ไม่กำหนด";
const url=(id,mode)=>new URL(mode==="edit"?"/collab?id="+encodeURIComponent(id):"/view/"+encodeURIComponent(id),location.origin).href;
async function api(path,method="GET",body){
  const token=localStorage.getItem("mbToken");if(!token)throw Error("กรุณาเข้าสู่ระบบก่อนสร้างลิงก์");
  const res=await fetch(API+path,{method,cache:"no-store",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:body===undefined?undefined:JSON.stringify(body)}),data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error(data.message||"เชื่อมต่อระบบแชร์ไม่สำเร็จ");return data;
}
async function copyLink(link,status){try{await navigator.clipboard.writeText(link);status.textContent="คัดลอกลิงก์แล้ว"}catch{const input=node("input",{value:link,readOnly:true,className:"share-copy-fallback",ariaLabel:"ลิงก์สำหรับคัดลอก"});status.replaceChildren(input);input.focus();input.select()}}
window.openPresentationShare=({title,build,buildCollab,projectId,beforeShare,initialMode})=>{
  if(document.getElementById("cv-share-dialog")?.open)return;
  const dialog=node("dialog",{id:"cv-share-dialog",className:"share-dialog"}),form=node("form"),h=node("header",{},node("h2",{textContent:"สร้างลิงก์แชร์พรีเซนต์"})),close=button("×",()=>dialog.close(),"share-close");close.setAttribute("aria-label","ปิดหน้าต่าง");h.append(close);
  const caption=node("p",{className:"share-caption",textContent:"เลือกสิทธิ์ก่อนสร้างลิงก์"});
  const titleInput=node("input",{type:"text",value:title||"งานนำเสนอ",required:true,maxLength:160,autocomplete:"off"});
  const expiry=node("select",{ariaLabel:"อายุลิงก์"});expiry.append(...times.map(([value,textContent])=>node("option",{value,textContent})));expiry.value="1h";
  const mode=node("select",{required:true,ariaLabel:"ประเภทการแชร์"});mode.append(node("option",{value:"",textContent:"เลือกประเภทการแชร์ *"}),node("option",{value:"view",textContent:"ดูอย่างเดียว · ไม่ต้องล็อกอิน"}),node("option",{value:"edit",textContent:"แก้ไขร่วมกัน · ต้องล็อกอิน"}));
  const protect=node("input",{type:"checkbox"}),password=node("input",{type:"password",minLength:6,maxLength:128,autocomplete:"new-password",ariaLabel:"รหัสผ่านสำหรับเปิดลิงก์",placeholder:"อย่างน้อย 6 ตัวอักษร"}),toggle=button("แสดง",()=>{password.type=password.type==="password"?"text":"password";toggle.textContent=password.type==="password"?"แสดง":"ซ่อน"}),pwbox=node("div",{className:"share-password",hidden:true},node("label",{textContent:"รหัสผ่าน"},node("div",{className:"share-password-row"},password,toggle)),node("small",{textContent:"แนะนำรหัสผ่านที่เดายาก ระบบไม่เก็บรหัสจริง หากลืมให้สร้างลิงก์ใหม่"}));
  password.disabled=true;protect.onchange=()=>{pwbox.hidden=!protect.checked;password.disabled=!protect.checked;password.required=protect.checked;if(!protect.checked){password.value="";password.type="password";toggle.textContent="แสดง"}};
  mode.onchange=()=>{const needsProject=mode.value==="edit"&&!projectId;protect.checked=mode.value==="view";protect.disabled=mode.value!=="edit"||needsProject;protect.onchange();create.textContent=needsProject?"บันทึกเป็นโปรเจกต์":"สร้างลิงก์";expiry.disabled=needsProject;caption.textContent=needsProject?"บันทึกเป็นโปรเจกต์ก่อน แล้วตั้งค่าลิงก์แก้ไขร่วมกัน":mode.value==="edit"?"แก้ไขโปรเจกต์เดียวกับเจ้าของ · ผู้ร่วมงานเข้าถึงข้อมูลเต็มในโปรเจกต์ได้":mode.value==="view"?"ผู้รับต้องกรอกรหัสผ่าน แต่ไม่ต้องเข้าสู่ระบบ":"เลือกสิทธิ์ก่อนสร้างลิงก์"};
  const status=node("div",{className:"share-status",role:"status",ariaLive:"polite"}),create=node("button",{type:"submit",className:"share-primary",textContent:"สร้างลิงก์"}),list=node("div",{className:"share-list"}),result=node("div",{className:"share-result",hidden:true});
  form.append(node("label",{textContent:"ประเภทการแชร์ *"},mode),node("label",{textContent:"ชื่องานนำเสนอ"},titleInput),node("label",{textContent:"วันหมดอายุ / ระยะเวลาที่เปิดลิงก์"},expiry),node("label",{className:"share-check"},protect,node("span",{textContent:"กำหนดรหัสผ่านเปิดลิงก์"})),pwbox,node("small",{className:"share-caption",textContent:"ลิงก์ดูเป็นภาพรวม ณ เวลาที่สร้าง ส่วนลิงก์แก้ไขเชื่อมกับโปรเจกต์จริง"}),create,status,result);
  dialog.append(h,caption,form,node("h3",{textContent:"ลิงก์ที่สร้างไว้"}),list);document.body.append(dialog);dialog.addEventListener("keydown",e=>e.stopPropagation());dialog.addEventListener("cancel",e=>{if(create.disabled)e.preventDefault()});dialog.addEventListener("close",()=>{password.value="";dialog.remove()},{once:true});
  function renderShares(shares){list.replaceChildren();if(!shares.length){list.append(node("p",{className:"share-caption",textContent:"ยังไม่มีลิงก์"}));return}
    for(const item of shares){
      const active=!item.revokedAt&&(!item.expiresAt||new Date(item.expiresAt).getTime()>Date.now()),link=url(item.id,item.mode),actions=node("div",{className:"share-actions"});
      const title=node("strong",{textContent:item.title}),detail=node("small",{textContent:(item.mode==="edit"?"แก้ไขร่วมกัน · ":"ดูอย่างเดียว · ")+(item.requiresPassword?"มีรหัสผ่าน":"ไม่ใช้รหัสผ่าน")+" · "+(item.revokedAt?"ปิดแล้ว":active?"เปิดใช้งาน":"หมดอายุ")+" · หมดอายุ "+format(item.expiresAt)});
      if(item.mode==="edit"){actions.append(button("ดาวน์โหลดงานร่วมกัน",async()=>{try{const data=await api("/api/shares/"+item.id+"/archive"),href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"})),a=node("a",{href,download:"mini-bi-collab-"+item.id+".json"});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000)}catch(e){status.textContent=e.message}}))}
      if(active){actions.append(button("คัดลอก",()=>copyLink(link,status)),node("a",{href:link,target:"_blank",rel:"noopener noreferrer",textContent:"เปิดดู"}),button("ปิดลิงก์",async()=>{if(!confirm("ปิดลิงก์นี้ถาวรหรือไม่? ผู้รับจะเปิดข้อมูลใหม่ไม่ได้"))return;try{await api("/api/shares/"+item.id,"DELETE");await load();status.textContent="ปิดลิงก์แล้ว"}catch(e){status.textContent=e.message}},"share-danger"))}
      list.append(node("div",{className:"share-list-item"},node("div",{className:"share-list-info"},title,detail),actions));
    }
  }
  async function load(){try{renderShares((await api("/api/shares")).shares||[])}catch(e){list.replaceChildren(node("p",{className:"share-status",textContent:e.message}))}}
  form.onsubmit=async e=>{
    e.preventDefault();if(create.disabled)return;if(!mode.value)return status.textContent="กรุณาเลือกประเภทการแชร์";if(!titleInput.value.trim())return status.textContent="กรุณากรอกชื่อ";
    if(protect.checked&&(password.value.length<6||new TextEncoder().encode(password.value).length>256))return status.textContent="รหัสผ่านต้องมีอย่างน้อย 6 ตัวและไม่เกิน 256 ไบต์";
    create.disabled=true;close.disabled=true;status.textContent="กำลังสร้าง snapshot และลิงก์…";result.hidden=true;
    try{await new Promise(r=>setTimeout(r,0));const input={title:titleInput.value.trim(),duration:expiry.value,mode:mode.value,requiresPassword:mode.value==="view"||protect.checked};if(beforeShare)await beforeShare();if(mode.value==="view")input.snapshot=build();else{
      if(!projectId){status.textContent="กรุณาบันทึกเป็นโปรเจกต์ก่อนสร้างลิงก์แก้ไข";const saved=await window.createCanvasProject(buildCollab(),titleInput.value.trim(),{share:true});if(!saved)status.textContent="ยกเลิกการบันทึก";return;}
      const names=(window.collabFiles?.()||[]).map(f=>f.name).join("\n");
      if(!confirm("ผู้รับลิงก์ที่เข้าสู่ระบบจะแก้ไขโปรเจกต์ของคุณโดยตรง และเข้าถึงข้อมูลทุกแถวในไฟล์ต่อไปนี้ได้:\n"+(names||"ไม่มีไฟล์ข้อมูล"))){status.textContent="ยกเลิกการสร้าง";return;}input.projectId=projectId;}if(protect.checked)input.password=password.value;const data=await api("/api/shares","POST",input);password.value="";const link=url(data.id,data.mode);result.replaceChildren(node("input",{readOnly:true,value:link,ariaLabel:"ลิงก์ที่สร้างแล้ว",onclick:e=>e.target.select()}),button("คัดลอกลิงก์",()=>copyLink(link,status),"share-primary"),node("a",{href:link,target:"_blank",rel:"noopener noreferrer",textContent:data.mode==="edit"?"เปิดงานร่วมกัน":"เปิด Viewer"}));result.hidden=false;status.textContent="สร้างลิงก์สำเร็จ · หมดอายุ "+format(data.expiresAt);await load()}
    catch(err){status.textContent=err.message||"สร้างลิงก์ไม่สำเร็จ"}finally{create.disabled=false;close.disabled=false}
  };
  if(projectId&&initialMode==="edit")mode.value="edit";mode.onchange();dialog.showModal();load();
};
})();
