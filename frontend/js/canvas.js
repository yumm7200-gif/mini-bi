(()=>{
const SZ=[[1280,720,"16:9 (1280×720)"],[1024,768,"4:3 (1024×768)"],[800,800,"1:1 (800×800)"],[720,1280,"9:16 (720×1280)"]],
 blank=()=>({size:[1280,720],bg:"#ffffff",pages:[{items:[]}],cur:0}),uid=()=>Math.random().toString(36).slice(2,9),
 PAL=["#118DFF","#12239E","#E66C37","#6B007B","#E044A7","#744EC2","#D9B300","#D64550","#01B8AA","#374649","#FD625E","#F2C80F"];
let cv=blank(),name="",S=null,K=1,P=false,T,dirty=false,selChart,fi;
const V=()=>$("canvasview"),stage=()=>$("cvstage"),pg=()=>cv.pages[cv.cur].items,cur=()=>pg().find(i=>i.id===S);
const cdb=async(m,f)=>{const d=await db;return new Promise((ok,no)=>{const t=d.transaction("canvas",m),q=f(t.objectStore("canvas"));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
const put=()=>{clearTimeout(T);if(!dirty||!name)return;dirty=false;cdb("readwrite",o=>o.put({name,doc:cv})).catch(()=>{})};
const save=()=>{dirty=true;clearTimeout(T);T=setTimeout(put,400)};
window.cdel=n=>{if(n===name){name="";dirty=false;clearTimeout(T)}return cdb("readwrite",o=>o.delete(n)).catch(()=>{})};
const autoName=s=>`${s.agg==="count"?"จำนวนแถว":s.y}${s.type==="card"?"":" ตาม "+s.x}`;
const cvDefaults=rows=>{const names=Object.keys(rows[0]),y=names.find(c=>rows.slice(0,50).every(r=>r[c]===""||!isNaN(num(r[c])))),x=names.find(c=>c!==y)||names[0];return {x,y:y||x,agg:y?"sum":"count",title:""}};
function mkChart(c,s,host){
  if(!cols.includes(s.x)||(!cols.includes(s.y)&&!model.m[s.y])){host.textContent="กราฟนี้ใช้คอลัมน์ที่ไม่มีในไฟล์นี้";return null}
  try{
    const [labels,sets]=group(data(),s);norm100(s,labels,sets);
    const pie=["pie","doughnut","polarArea"].includes(s.type),color={green:"#01B8AA",blue:"#118DFF",purple:"#744EC2",orange:"#E66C37"}[s.color||"green"],
      type=[...HB,...ST,"bar"].includes(s.type)?"bar":s.type==="area"?"line":s.type,soft=s.type==="area"||s.type==="radar";
    return new Chart(c,{type,data:{labels,datasets:sets.map((g,k)=>{const col=g.name===null?color:PAL[k%12];
        return {label:g.name===null?(s.title||autoName(s)):g.name||"(ว่าง)",data:g.data,...(pie?{}:{backgroundColor:soft?col+"55":col,borderColor:col,fill:soft,tension:.3})}}).concat(refLines(s,sets,labels))},
      options:{maintainAspectRatio:false,color:"#444",borderColor:"#e1dfdd",onClick:(e,hit)=>{if(hit.length){const v=labels[hit[0].index];setTimeout(()=>crossFilter(s,v))}},
        indexAxis:HB.includes(s.type)?"y":"x",scales:ST.includes(s.type)?{x:{stacked:true},y:{stacked:true}}:{},plugins:{legend:{display:pie||sets[0].name!==null}}}});
  }catch(e){host.textContent="วาดกราฟไม่ได้: "+e.message;return null}
}
const geo=(d,it)=>{const s=d.style;s.left=it.x+"px";s.top=it.y+"px";s.width=it.w+"px";it.t==="text"?s.minHeight=it.h+"px":s.height=it.h+"px";
  const v=d.querySelector("svg");if(v){const y1=it.flip?it.h:0,y2=it.flip?0:it.h;v.setAttribute("width",it.w);v.setAttribute("height",Math.max(it.h,1));
    v.querySelectorAll("line").forEach(l=>{l.setAttribute("x1",0);l.setAttribute("x2",it.w);l.setAttribute("y1",y1);l.setAttribute("y2",y2)})}};
const handles=(d,it)=>(it.t==="line"||it.t==="arrow"?["nw","se"]:["nw","ne","sw","se"]).forEach(k=>{
  const g=el("div",{className:"h "+k}),line=it.t==="line"||it.t==="arrow";
  g.onpointerdown=e=>{e.stopPropagation();e.preventDefault();g.setPointerCapture(e.pointerId);
    const sx=e.clientX,sy=e.clientY,o={x:it.x,y:it.y,w:it.w,h:it.h},ar=o.w/(o.h||1),mh=line?0:12;
    g.onpointermove=m=>{const dx=(m.clientX-sx)/K,dy=(m.clientY-sy)/K;let w,h,x=o.x,y=o.y;
      if(k.includes("e"))w=Math.max(12,o.w+dx);else{w=Math.max(12,o.w-dx);x=o.x+o.w-w}
      if(it.t==="image")h=w/ar;else if(k.includes("s"))h=Math.max(mh,o.h+dy);else h=Math.max(mh,o.h-dy);
      if(!k.includes("s"))y=o.y+o.h-h;
      Object.assign(it,{x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h)});geo(d,it)};
    g.onpointerup=g.onpointercancel=()=>{g.onpointermove=g.onpointerup=g.onpointercancel=null;if(it.t==="chart"&&it.spec.type==="card")upd(it);save()}};
  d.append(g)});
const down=(e,it,d)=>{
  if(P||e.button>0||e.target.closest(".h")||d.querySelector("[contenteditable=true]"))return;
  e.preventDefault();pick(it.id);d.setPointerCapture(e.pointerId);
  const sx=e.clientX,sy=e.clientY,ox=it.x,oy=it.y;
  d.onpointermove=m=>{it.x=Math.round(ox+(m.clientX-sx)/K);it.y=Math.round(oy+(m.clientY-sy)/K);geo(d,it)};
  d.onpointerup=d.onpointercancel=()=>{d.onpointermove=d.onpointerup=d.onpointercancel=null;save()}};
const edit=(d,it)=>{const t=d.querySelector(".tx");d.querySelectorAll(".h").forEach(x=>x.remove());t.contentEditable="true";t.focus();getSelection().selectAllChildren(t);
  t.onkeydown=e=>{if(e.key==="Escape")t.blur();e.stopPropagation()};
  t.onblur=()=>{t.contentEditable="false";it.text=t.innerText;save();upd(it)}};
function mk(it){
  const d=el("div",{className:"cvi "+it.t}),s=d.style;d.dataset.id=it.id;s.opacity=it.op??1;
  if(it.t==="text"){const t=el("div",{className:"tx",textContent:it.text});Object.assign(t.style,{fontFamily:cvFont(it.ff),fontSize:(it.fs||8)+"px",color:it.color,fontWeight:it.bold?700:400,fontStyle:it.italic?"italic":"normal",textDecoration:[it.under&&"underline",it.strike&&"line-through"].filter(Boolean).join(" ")||"none",textAlign:it.align,whiteSpace:"pre-wrap",wordBreak:"break-word",lineHeight:it.lh||1.3,letterSpacing:(it.ls||0)+"px",background:it.back||"transparent"});d.append(t)}
  else if(it.t==="rect"||it.t==="ellipse"){s.background=it.nofill?"transparent":it.fill;s.border=`${it.sw}px solid ${it.stroke}`;if(it.t==="ellipse")s.borderRadius="50%"}
  else if(it.t==="line"||it.t==="arrow"){const a=it.t==="arrow";
    d.innerHTML=`<svg style="position:absolute;left:0;top:0;overflow:visible">${a?`<defs><marker id="m${it.id}" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto"><path d="M0,0L4,2L0,4z" fill="${it.stroke}"/></marker></defs>`:""}<line stroke="${it.stroke}" stroke-width="${it.sw}" stroke-linecap="round"${a?` marker-end="url(#m${it.id})"`:""}/><line stroke="transparent" stroke-width="${Math.max(16,it.sw)}"/></svg>`}
  else if(it.t==="image"){const i=el("img",{src:it.src,draggable:false});i.style.cssText="width:100%;height:100%;display:block;pointer-events:none";d.append(i)}
  else{const b=el("div",{className:"cvb"}),c=el("canvas");b.append(c);const h=el("div",{className:"cvt",textContent:it.spec.title||autoName(it.spec)});Object.assign(h.style,{fontFamily:cvFont(it.ff),fontSize:(it.tfs||14)+"px",color:it.tc||""});d.style.fontFamily=cvFont(it.ff);d.append(h,b);
    d._go=it.spec.src?async()=>{try{d._ch=await cvDraw(it,b)}catch(e){b.textContent="วาดกราฟไม่ได้: "+e.message}}:()=>{d._ch=mkChart(c,it.spec,b)}}
  geo(d,it);d.onpointerdown=e=>down(e,it,d);d.ondblclick=()=>{if(it.t==="text"&&!P)edit(d,it)};
  if(it.id===S&&!P){d.classList.add("sel");handles(d,it)}
  return d}
function upd(it){const o=stage().querySelector(`[data-id="${it.id}"]`);if(!o)return;o._ch?.destroy();const n=mk(it);o.replaceWith(n);n._go?.()}
function pick(id){stage().querySelectorAll(".cvi.sel").forEach(x=>{x.classList.remove("sel");x.querySelectorAll(".h").forEach(h=>h.remove())});S=id;
  const it=cur(),n=it&&stage().querySelector(`[data-id="${id}"]`);if(n){n.classList.add("sel");handles(n,it)}sync()}
function fit(){const [W,H]=cv.size,aw=P?innerWidth:V().clientWidth-26;K=P?Math.min(aw/W,innerHeight/H):Math.min(1,aw/W);
  const z=$("cvsizer");z.style.width=W*K+"px";z.style.height=H*K+"px";stage().style.cssText=`width:${W}px;height:${H}px;transform:scale(${K});background:${cv.bg}`}
function render(){const st=stage();st.querySelectorAll(".chart").forEach(c=>c._ch?.destroy());st.replaceChildren(...pg().map(i=>mk(i)));st.querySelectorAll(".chart").forEach(c=>c._go?.());fit();sync()}
const go=i=>{cv.cur=i;S=null;save();render()};
const add=it=>{const n=pg().length%8*30;Object.assign(it,{id:uid(),x:60+n,y:60+n});pg().push(it);S=it.id;save();render()};
const order=f=>{const it=cur();pg().splice(pg().indexOf(it),1);f?pg().push(it):pg().unshift(it);save();render()};
const del=()=>{const it=cur();if(!it)return;pg().splice(pg().indexOf(it),1);S=null;save();render()};
function sync(){
  if(!selChart)return;
  selChart.replaceChildren(...specs.map((s,i)=>el("option",{value:i,textContent:s.title||autoName(s)})));
  $("cvsize").value=SZ.findIndex(z=>z[0]===cv.size[0]&&z[1]===cv.size[1]);$("cvbg").value=cv.bg;$("cvclr").hidden=!cross.size;
  const q=$("cvpages");q.replaceChildren("หน้า ",...cv.pages.map((_,i)=>{const b=btn(i+1,()=>go(i));b.setAttribute("aria-pressed",i===cv.cur);return b}),
    btn("+ หน้าใหม่",()=>{cv.pages.push({items:[]});go(cv.pages.length-1)}),
    btn("ทำสำเนาหน้า",()=>{cv.pages.splice(cv.cur+1,0,{items:JSON.parse(JSON.stringify(pg()),(k,v)=>k==="id"?uid():v)});go(cv.cur+1)}),
    ...(cv.pages.length>1?[btn("ลบหน้า",()=>{if(confirm("ลบหน้านี้?")){cv.pages.splice(cv.cur,1);go(Math.min(cv.cur,cv.pages.length-1))}})]:[]));
  const p=$("cvprops"),it=cur();p.replaceChildren();
  if(!it){p.textContent="เลือกวัตถุบนแคนวาสเพื่อแก้ไข · ดับเบิลคลิกข้อความเพื่อพิมพ์ · ลบด้วยปุ่ม Delete";return}
  const L=(t,n)=>{const l=el("label",{textContent:t+" "});l.append(n);p.append(l)},set=(k,v)=>{it[k]=v;upd(it);save()},
    inp=(k,type,ex={})=>{const i=el("input",{type,...ex,value:it[k]??""});i.oninput=()=>set(k,["number","range"].includes(type)?+i.value:i.value);return i};
  const choose=(list,val,fn)=>{const q=el("select");for(const [v,t] of list)q.append(el("option",{value:v,textContent:t}));q.value=val;q.onchange=()=>fn(q.value);return q},
    toggle=(text,on,fn,css,title)=>{const b=btn(text,()=>{fn();sync()});b.style.cssText=css;b.title=title;b.setAttribute("aria-label",title);b.setAttribute("aria-pressed",!!on);return b},
    font=()=>L("ฟอนต์",choose([["","ค่าเริ่มต้น"],...CV_FONTS.map(f=>[f,f])],it.ff||"",v=>set("ff",v)));
  if(it.t==="text"){font();L("ขนาด",inp("fs","number",{min:8,max:300}));L("สี",inp("color","color"));
    p.append(toggle("B",it.bold,()=>set("bold",!it.bold),"font-weight:700","ตัวหนา"),toggle("I",it.italic,()=>set("italic",!it.italic),"font-style:italic","ตัวเอียง"),
      toggle("U",it.under,()=>set("under",!it.under),"text-decoration:underline","ขีดเส้นใต้"),toggle("S",it.strike,()=>set("strike",!it.strike),"text-decoration:line-through","ขีดฆ่า"));
    for(const [v,t,n] of [["left","⇤","ชิดซ้าย"],["center","↔","กึ่งกลาง"],["right","⇥","ชิดขวา"],["justify","☰","ชิดซ้ายขวา"]])p.append(toggle(t,it.align===v,()=>set("align",v),"",n));
    L("ระยะบรรทัด",choose([1,1.15,1.3,1.5,2].map(v=>[v,v]),it.lh||1.3,v=>set("lh",+v)));L("ระยะอักษร",inp("ls","number",{min:-5,max:30,step:.5}));
    const bk=el("input",{type:"color",value:it.back||"#ffffff"});bk.oninput=()=>set("back",bk.value);L("พื้นข้อความ",bk);p.append(btn("ไม่มีพื้น",()=>set("back","")))}
  if(it.t==="chart"){const s=it.spec,re=(k,v)=>{s[k]=v;upd(it);save();sync()};
    const t=el("input",{type:"text",value:s.title||"",placeholder:autoName(s)});t.onchange=()=>re("title",t.value);L("ชื่อกราฟ",t);font();
    L("ขนาดชื่อ",inp("tfs","number",{min:8,max:80}));L("สีชื่อ",inp("tc","color"));
    if(s.src){L("ชนิด",choose(CV_TYPES,s.type,v=>re("type",v)));
      const col=el("input",{type:"color",value:s.hex||"#118dff"});col.onchange=()=>re("hex",col.value);L("สีกราฟ",col);
      const box=el("span");box.style.display="contents";p.append(box);
      cvSources().then(all=>{const src=all.find(x=>x.file===s.src.file&&x.table===s.src.table);if(!src||!box.isConnected)return;
        const names=Object.keys(src.rows[0]).map(c=>[c,c]),add=(t,n)=>{const l=el("label",{textContent:t+" "});l.append(n);box.append(l)};
        add("ตาราง",choose(all.map((x,i)=>[i,x.label]),all.indexOf(src),v=>{const x=all[v];it.spec={...s,...cvDefaults(x.rows),type:s.type,src:{file:x.file,table:x.table}};upd(it);save();sync()}));
        add("แกน X",choose(names,s.x,v=>re("x",v)));add("ค่า",choose(names,s.y,v=>re("y",v)));add("คำนวณ",choose(CV_AGG,s.agg,v=>re("agg",v)))})}
    else L("ชนิด",choose(TYPES.map(([v,n])=>[v,n]),s.type,v=>re("type",v)))}
  if(["rect","ellipse","line","arrow"].includes(it.t)){
    if(it.t==="rect"||it.t==="ellipse"){L("พื้น",inp("fill","color"));const nf=el("input",{type:"checkbox",checked:!!it.nofill});nf.onchange=()=>set("nofill",nf.checked);L("ไม่เติมสี",nf)}
    L("ขอบ",inp("stroke","color"));L("หนา",inp("sw","number",{min:0,max:40}));
    if(it.t==="line"||it.t==="arrow")p.append(btn("พลิกเส้น",()=>set("flip",!it.flip)))}
  L("โปร่งใส",inp("op","range",{min:.05,max:1,step:.05}));
  p.append(btn("นำมาหน้าสุด",()=>order(1)),btn("ส่งไปหลังสุด",()=>order(0)),btn("ลบ",del))}
function ui(){
  const v=V(),t=el("div",{className:"bar cvtools"}),B=(x,f)=>t.append(btn(x,f));
  for(const [label,text,fs,bold,w] of [["T หัวเรื่อง","เพิ่มหัวเรื่อง",56,true,640],["T หัวข้อย่อย","เพิ่มหัวข้อย่อย",32,true,460],["T เนื้อหา","เพิ่มข้อความเนื้อหา",18,false,360]])
    B(label,()=>add({t:"text",w,h:Math.round(fs*1.4),text,fs,color:"#252423",bold,align:"left",ff:"Sarabun"}));
  B("▭ สี่เหลี่ยม",()=>add({t:"rect",w:240,h:140,fill:"#118dff",stroke:"#0b5cad",sw:0,op:1}));
  B("○ วงกลม",()=>add({t:"ellipse",w:160,h:160,fill:"#e66c37",stroke:"#a8401a",sw:0,op:1}));
  B("╱ เส้น",()=>add({t:"line",w:240,h:0,stroke:"#252423",sw:4,op:1}));
  B("→ ลูกศร",()=>add({t:"arrow",w:240,h:0,stroke:"#252423",sw:4,op:1}));
  B("▬ แถบไฮไลต์",()=>add({t:"rect",w:300,h:32,fill:"#f2c811",stroke:"#f2c811",sw:0,op:.5}));
  fi=el("input",{type:"file",accept:"image/*",hidden:true});
  fi.onchange=()=>{const f=fi.files[0];fi.value="";if(!f)return;const u=URL.createObjectURL(f),im=new Image();
    im.onerror=()=>{URL.revokeObjectURL(u);alert("เปิดรูปนี้ไม่ได้")};
    im.onload=()=>{const k=Math.min(1,1600/Math.max(im.width,im.height)),c=el("canvas",{width:Math.round(im.width*k),height:Math.round(im.height*k)});
      c.getContext("2d").drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);const w=Math.min(480,c.width);
      add({t:"image",w,h:Math.round(w*c.height/c.width),src:c.toDataURL(f.type==="image/jpeg"?"image/jpeg":"image/png",.85)})};im.src=u};
  B("🖼 รูปภาพ",()=>fi.click());
  selChart=el("select",{ariaLabel:"เลือกกราฟจาก Report"});t.append(selChart);
  B("+ วางกราฟ (โต้ตอบได้)",()=>{const s=specs[selChart.value];if(s)add({t:"chart",w:560,h:340,spec:JSON.parse(JSON.stringify(s,(k,x)=>k==="pos"?undefined:x))})});
  B("+ กราฟจากตารางอื่น",async()=>{const all=await cvSources();if(!all.length)return alert("ยังไม่มีตาราง");
    const x=all.find(a=>a.file!==current||a.table)||all[0];add({t:"chart",w:560,h:340,spec:{...cvDefaults(x.rows),type:"bar",src:{file:x.file,table:x.table}}})});
  const sz=el("select",{id:"cvsize",ariaLabel:"ขนาดหน้า"});sz.append(...SZ.map((z,i)=>el("option",{value:i,textContent:z[2]})));
  sz.onchange=()=>{cv.size=[SZ[sz.value][0],SZ[sz.value][1]];save();fit()};
  const bg=el("input",{id:"cvbg",type:"color",ariaLabel:"สีพื้นหลังหน้า"});bg.oninput=()=>{cv.bg=bg.value;save();fit()};
  const l=el("label",{textContent:"พื้นหลัง "});l.append(bg);t.append(sz,l);B("▶ พรีเซนต์",()=>present(true));
  const nav=el("div",{id:"cvnav"});nav.append(btn("‹",()=>cv.cur>0&&go(cv.cur-1)),el("span",{id:"cvpn"}),btn("›",()=>cv.cur<cv.pages.length-1&&go(cv.cur+1)),
    Object.assign(btn("ล้างตัวกรอง",()=>$("uncross").click()),{id:"cvclr"}),btn("✕ ออก",()=>present(false)));
  const w=el("div",{id:"cvwrap"}),z=el("div",{id:"cvsizer"}),st=el("div",{id:"cvstage"});st.onpointerdown=e=>{if(e.target===st&&!P)pick(null)};z.append(st);w.append(z);
  v.replaceChildren(t,el("div",{id:"cvprops",className:"bar"}),el("div",{id:"cvpages",className:"bar"}),w,nav,fi)}
async function present(b){P=b;V().classList.toggle("cvp",b);S=null;
  if(b){try{await document.documentElement.requestFullscreen()}catch{}}else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  render();$("cvpn").textContent=""}
const _sync=sync;sync=function(){_sync();const n=$("cvpn");if(n)n.textContent=`${cv.cur+1} / ${cv.pages.length}`};
addEventListener("fullscreenchange",()=>{if(P&&!document.fullscreenElement)present(false)});
addEventListener("resize",()=>{if(!V().hidden&&stage())fit()});
addEventListener("keydown",e=>{if(V().hidden)return;
  if(P){if(e.key==="Escape")present(false);else if(["ArrowRight","PageDown"," "].includes(e.key)&&cv.cur<cv.pages.length-1){e.preventDefault();go(cv.cur+1)}else if(["ArrowLeft","PageUp"].includes(e.key)&&cv.cur>0)go(cv.cur-1);return}
  if((e.key==="Delete"||e.key==="Backspace")&&S&&!e.target.closest("input,textarea,select,[contenteditable=true]"))del();
  else if(e.key==="Escape"&&S)pick(null)});
const _d=draw;draw=()=>{_d();if(!V().hidden&&stage()&&!stage().querySelector("[contenteditable=true]"))render()};
window.showCanvas=async()=>{
  if(name!==current){put();name=current;const r=await cdb("readonly",o=>o.get(current)).catch(()=>null);cv=r?.doc||blank();cv.cur=Math.min(cv.cur||0,cv.pages.length-1);S=null}
  if(!stage())ui();render()};
})();
