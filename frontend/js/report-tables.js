/* กราฟแยกของตารางที่เพิ่มในหน้า Model เปิดพร้อมกันได้หลายตาราง */
(()=>{
const open=new Set(),made=[],pick={};
const bar=el("div",{id:"tblbar",className:"bar"}),area=el("div",{id:"tblcharts"});
$("canvas").append(bar,area);
function chart(name){
  const rows=model.t[name],keys=Object.keys(rows[0]||{});
  const nums=keys.filter(k=>rows.some(r=>!blank(r[k]))&&rows.every(r=>blank(r[k])||Number.isFinite(num(r[k]))));
  const p=pick[name]||={x:keys.find(k=>!nums.includes(k))||keys[0],y:""};
  const card=el("div",{className:"card"}),head=el("div",{className:"bar"}),box=el("div",{className:"tblbox"}),cv=el("canvas");
  const sel=(label,opts,key)=>{const s=el("select",{ariaLabel:label});s.append(...opts.map(([v,t])=>el("option",{value:v,textContent:t})));s.value=p[key];s.onchange=()=>{p[key]=s.value;render()};return s};
  head.append(el("strong",{textContent:name+" (ตารางแยก — ไม่ใช้ Filters ตารางหลัก)"}),sel("แกน X",keys.map(k=>[k,k]),"x"),sel("ค่า",[["","จำนวนแถว"],...nums.map(k=>[k,"ผลรวม "+k])],"y"));
  box.append(cv);card.append(head,box);area.append(card);
  const g=new Map();for(const r of rows){const k=cellKey(r[p.x]);if(!g.has(k))g.set(k,[]);g.get(k).push(r)}
  made.push(new Chart(cv,{type:"bar",data:{labels:[...g.keys()],datasets:[{label:p.y||"จำนวนแถว",data:[...g.values()].map(rows=>p.y?(()=>{const vals=rows.map(r=>num(r[p.y])).filter(Number.isFinite);return vals.length?sumFinite(vals):null})():rows.length)}]},options:{maintainAspectRatio:false}}));
}
function render(){
  made.splice(0).forEach(c=>c.destroy());area.replaceChildren();
  const names=Object.keys(model.t||{});
  bar.replaceChildren(...names.map(n=>el("button",{className:open.has(n)?"btn-primary":"btn-secondary",textContent:n,ariaPressed:String(open.has(n)),onclick:()=>{open.has(n)?open.delete(n):open.add(n);render()}})));
  names.filter(n=>open.has(n)).forEach(chart);
}
const base=draw;draw=(...a)=>{base(...a);render()};
if(raw.length)render();
})();
