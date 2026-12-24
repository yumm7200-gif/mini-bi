/* Page-scoped slicers. Never write their selections into chartId filters. */
(function(root){
"use strict";
const key=s=>JSON.stringify([s?.file||"",s?.table||""]),cell=v=>v==null||typeof v==="string"&&!v.trim()?"":String(v);
const id=()=>root.crypto?.randomUUID?.()||"slicer-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
const active=s=>s.mode==="range"?s.min!==""||s.max!=="":Array.isArray(s.values);
const normalize=s=>({...s,id:typeof s.id==="string"&&s.id?s.id:id(),source:{file:String(s.source?.file||""),table:String(s.source?.table||"")},column:String(s.column||""),mode:["list","dropdown","range"].includes(s.mode)?s.mode:"list",kind:["date","number"].includes(s.kind)?s.kind:"text",values:Array.isArray(s.values)?[...new Set(s.values.map(String))]:null,min:String(s.min??""),max:String(s.max??"")});
const reset=s=>({...s,values:null,min:"",max:""});
function filters(items,source,names,parseDate,parseNum){
  return (items||[]).map(normalize).filter(s=>key(s.source)===key(source)&&names.includes(s.column)&&active(s)).map(s=>{
    const set=new Set(s.values||[]);const conv=v=>s.kind==="date"?parseDate(v):parseNum(v);
    return [s.column,r=>{if(s.mode!=="range")return set.has(cell(r[s.column]));const v=conv(r[s.column]),valid=s.kind==="date"?!!v:Number.isFinite(v);return valid&&(s.min===""||v>=(s.kind==="date"?s.min:Number(s.min)))&&(s.max===""||v<=(s.kind==="date"?s.max:Number(s.max)))}];
  });
}
function kindOf(rows,column,parseDate,parseNum){const vals=rows.map(r=>r[column]).filter(v=>cell(v)!=="").slice(0,2000);return vals.length&&vals.filter(parseDate).length>=vals.length*.8?"date":vals.length&&vals.filter(v=>Number.isFinite(parseNum(v))).length>=vals.length*.8?"number":"text"}
function options(rows,s,parseDate,parseNum){
  if(s.mode!=="range")return {values:[...new Set(rows.map(r=>cell(r[s.column])))].sort((a,b)=>a.localeCompare(b,"th",{numeric:true}))};
  const values=rows.map(r=>s.kind==="date"?parseDate(r[s.column]):parseNum(r[s.column])).filter(v=>s.kind==="date"?!!v:Number.isFinite(v)).sort((a,b)=>a<b?-1:a>b?1:0);
  return {min:values[0]??"",max:values.at(-1)??""};
}
const node=(tag,attrs={},...children)=>{const n=document.createElement(tag);Object.assign(n,attrs);n.append(...children);return n};
const paths={slicer:"M4 4h16M4 10h12M4 16h8M16 13h5l-2 3v4l-1-1v-3z",clear:"M4 15l8-9 8 7-7 8H8zM10 11l7 7",edit:"M4 16v4h4L20 8l-4-4zM13 7l4 4",drag:"M9 4v16M15 4v16"};
function icon(name){const v=document.createElementNS("http://www.w3.org/2000/svg","svg"),p=document.createElementNS(v.namespaceURI,"path");v.setAttribute("viewBox","0 0 24 24");v.setAttribute("width","18");v.setAttribute("height","18");v.setAttribute("fill","none");v.setAttribute("stroke","currentColor");v.setAttribute("stroke-width","1.7");v.setAttribute("stroke-linecap","round");v.setAttribute("stroke-linejoin","round");v.setAttribute("aria-hidden","true");p.setAttribute("d",paths[name]||paths.slicer);v.append(p);return v}
function button(label,which,fn){const b=node("button",{type:"button",className:"bi-slicer-button",title:label,ariaLabel:label,onclick:fn});b.append(icon(which),node("span",{textContent:label}));return b}
const viewState=new Map();
function mount(host,s,opts,change,settings={}){
  s=normalize(s);host.classList.add("bi-slicer");host.replaceChildren();
  const title=node("strong",{textContent:s.column||"Slicer"}),head=node("div",{className:"bi-slicer-head"},icon("slicer"),title);
  if(settings.edit)head.append(button("ตั้งค่า","edit",settings.edit));
  head.append(button("ล้าง","clear",()=>change(reset(s))));
  const info=node("div",{className:"bi-slicer-info",textContent:settings.sourceLabel||s.source.file+(s.source.table?" › "+s.source.table:"")});
  const body=node("div",{className:"bi-slicer-body"}),status=node("div",{className:"bi-slicer-status",role:"status"});host.append(head,info,body,status);
  if(!s.column||!opts){status.textContent="ไม่พบคอลัมน์หรือแหล่งข้อมูล";return}
  if(s.mode==="range"){
    const type=s.kind==="date"?"date":"number",a=node("input",{type,value:s.min,ariaLabel:"ค่าต่ำสุด",placeholder:String(opts.min),step:type==="number"?"any":""}),b=node("input",{type,value:s.max,ariaLabel:"ค่าสูงสุด",placeholder:String(opts.max),step:type==="number"?"any":""});
    const apply=()=>{if(a.value!==""&&b.value!==""&&(type==="date"?a.value>b.value:Number(a.value)>Number(b.value))){status.textContent="ช่วงเริ่มต้นต้องไม่มากกว่าช่วงสิ้นสุด";return}change({...s,min:a.value,max:b.value})};
    a.onchange=b.onchange=apply;body.append(node("label",{},node("span",{textContent:"จาก"}),a),node("label",{},node("span",{textContent:"ถึง"}),b));status.textContent=opts.min===""?"ไม่พบข้อมูล":"ช่วงข้อมูล: "+opts.min+" – "+opts.max;return
  }
  const all=opts.values||[],selected=new Set(s.values===null?all:s.values),saved=viewState.get(s.id)||{open:false,search:""},search=node("input",{type:"search",placeholder:"ค้นหาค่า",ariaLabel:"ค้นหาค่า Slicer",value:saved.search}),list=node("div",{className:"bi-slicer-values"});
  const set=values=>change({...s,values:values.length===all.length&&all.every(v=>selected.has(v))?null:values});
  const renderList=()=>{list.replaceChildren();const matches=all.filter(v=>v.toLocaleLowerCase().includes(search.value.toLocaleLowerCase()));for(const v of matches.slice(0,500)){const c=node("input",{type:"checkbox",checked:selected.has(v),ariaLabel:v||"(ว่าง)"});c.onchange=()=>{c.checked?selected.add(v):selected.delete(v);set([...selected])};list.append(node("label",{},c,node("span",{textContent:v||"(ว่าง)"})))}if(matches.length>500)list.append(node("small",{textContent:"พบมากกว่า 500 ค่า กรุณาค้นหาให้แคบลง"}));if(!matches.length)list.append(node("small",{textContent:"ไม่พบข้อมูล"}))};
  search.oninput=()=>{saved.search=search.value;viewState.set(s.id,saved);renderList()};renderList();
  const allBtn=node("button",{type:"button",textContent:"เลือกทั้งหมด",onclick:()=>change(reset(s))}),none=node("button",{type:"button",textContent:"ไม่เลือก",onclick:()=>change({...s,values:[]})}),actions=node("div",{className:"bi-slicer-select-actions"},allBtn,none);
  if(s.mode==="dropdown"){const d=node("details",{open:saved.open});d.append(node("summary",{textContent:s.values===null?"ทั้งหมด":selected.size+" ค่า"}),search,actions,list);d.ontoggle=()=>{saved.open=d.open;viewState.set(s.id,saved)};body.append(d)}
  else body.append(search,actions,list);
  status.textContent=!all.length||!selected.size?"ไม่พบข้อมูล":selected.size+" / "+all.length+" ค่า";
}
function configure({state,sources,context,parseDate,parseNum,commit}){
  if(document.getElementById("bi-slicer-dialog")?.open)return;
  const d=node("dialog",{id:"bi-slicer-dialog",className:"bi-slicer-dialog"}),s=normalize(state||{source:sources[0]?.source});
  const source=node("select",{ariaLabel:"แหล่งข้อมูล"}),col=node("select",{ariaLabel:"คอลัมน์"}),mode=node("select",{ariaLabel:"รูปแบบ Slicer"}),note=node("p",{role:"status"}),ok=node("button",{type:"button",className:"btn-primary",textContent:"บันทึก Slicer"});
  for(const x of sources)source.append(node("option",{value:key(x.source),textContent:x.label}));
  source.value=key(s.source);if(!source.value&&sources.length)source.value=key(sources[0].source);
  let changed=!state?.column;const getSource=()=>{try{const [file,table]=JSON.parse(source.value);return {file,table}}catch{return {file:"",table:""}}};
  function buildModes(){const ctx=context(getSource()),kind=kindOf(ctx?.rows||[],col.value,parseDate,parseNum);mode.replaceChildren(node("option",{value:"list",textContent:"รายการหลายค่า"}),node("option",{value:"dropdown",textContent:"Dropdown หลายค่า"}));if(kind!=="text")mode.append(node("option",{value:"range",textContent:kind==="date"?"ช่วงวันที่":"ช่วงตัวเลข"}));mode.value=changed?(kind==="text"?"list":"range"):s.mode;if(!mode.value)mode.value="list";note.textContent="ชนิดข้อมูล: "+({text:"ข้อความ / หมวดหมู่",date:"วันที่",number:"ตัวเลข"}[kind]);ok.disabled=!ctx||!col.value}
  function buildColumns(){const ctx=context(getSource());col.replaceChildren(...(ctx?.cols||[]).map(c=>node("option",{value:c,textContent:c})));if((ctx?.cols||[]).includes(s.column))col.value=s.column;buildModes()}
  source.onchange=()=>{changed=true;buildColumns()};col.onchange=()=>{changed=true;buildModes()};buildColumns();
  ok.onclick=()=>{const src=getSource(),ctx=context(src),kind=kindOf(ctx?.rows||[],col.value,parseDate,parseNum),same=key(src)===key(s.source)&&col.value===s.column&&mode.value===s.mode;commit(normalize({...same?s:reset(s),source:src,column:col.value,mode:mode.value,kind}));d.close()};
  const label=(t,x)=>node("label",{},node("span",{textContent:t}),x);
  d.append(node("h2",{textContent:state?"ตั้งค่า Slicer":"เพิ่ม Slicer"}),label("ไฟล์ / ตาราง",source),label("คอลัมน์",col),label("รูปแบบ",mode),note,node("div",{className:"bi-slicer-dialog-actions"},node("button",{type:"button",textContent:"ยกเลิก",onclick:()=>d.close()}),ok));document.body.append(d);d.addEventListener("close",()=>d.remove(),{once:true});d.addEventListener("keydown",e=>e.stopPropagation());d.showModal();
}
const api={key,cell,id,normalize,reset,active,filters,kindOf,options,icon,button,mount,configure};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.BISlicer=api;
})(typeof globalThis!=="undefined"?globalThis:this);
