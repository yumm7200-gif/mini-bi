/* พับส่วนหัว/แถบข้าง และใส่ไอคอนปุ่ม */
(()=>{
const root=document.documentElement,h1=document.querySelector("#ribbon h1");
const toggle=(cls,key,label,hiddenText,shownText)=>{
  const b=document.createElement("button");b.type="button";b.className="shbtn";b.setAttribute("aria-label",label);
  const set=on=>{root.classList.toggle(cls,on);b.textContent=on?hiddenText:shownText;b.setAttribute("aria-expanded",String(!on));try{localStorage.setItem(key,on?"1":"")}catch{}};
  b.onclick=()=>{set(!root.classList.contains(cls));dispatchEvent(new Event("resize"))};
  let on=false;try{on=!!localStorage.getItem(key)}catch{}set(on);return b};
h1.prepend(toggle("hide-side","mini-bi-hide-side","ซ่อนหรือแสดงแถบด้านข้าง","☰","☰"));
h1.append(toggle("hide-head","mini-bi-hide-head","ซ่อนหรือแสดงส่วนหัว","▾ แสดงส่วนหัว","▴ ซ่อนส่วนหัว"));
const compactHead=document.createElement("button");compactHead.type="button";compactHead.id="mobile-head-toggle";compactHead.textContent="เครื่องมือ ▾";compactHead.setAttribute("aria-controls","rgroups");compactHead.setAttribute("aria-expanded","false");
compactHead.onclick=()=>{const on=root.classList.toggle("mobile-head-open");compactHead.textContent=on?"เครื่องมือ ▴":"เครื่องมือ ▾";compactHead.setAttribute("aria-expanded",String(on));dispatchEvent(new Event("resize"))};h1.append(compactHead);


const P={"วาง":"M9 4h6v3H9zM9 5H6v16h12V5h-3","คัดลอก":"M9 9h11v11H9zM5 15H4V4h11v1","ทำสำเนา":"M9 9h11v11H9zM5 15H4V4h11v1","ทำสำเนาวัตถุ":"M9 9h11v11H9zM5 15H4V4h11v1","ทำสำเนาหน้า":"M9 9h11v11H9zM5 15H4V4h11v1",
  "ลบ":"M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13","ลบหน้า":"M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13","ลบจากรายการ":"M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13","หน้าใหม่":"M12 5v14M5 12h14",
  "จากฐานข้อมูล":"M5 6c0-4 14-4 14 0s-14 4-14 0v12c0 4 14 4 14 0V6","รูปภาพ":"M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"};
const decorate=()=>document.querySelectorAll("#ribbon button,#cvribbon .cvrow>button").forEach(b=>{
  const d=P[b.textContent.trim()];if(!d||b.querySelector("svg"))return;
  b.insertAdjacentHTML("afterbegin",`<svg class="bi" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`);
  if(b.textContent.trim().startsWith("ลบ"))b.classList.add("dng")});
new MutationObserver(decorate).observe(document.getElementById("canvasview"),{childList:true,subtree:true});decorate();
})();

