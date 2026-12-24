/* Temporary slide annotations; coordinates are normalized to the stage.
   No network, storage, snapshots, or chart state writes. */
(()=>{
"use strict";
const NS="http://www.w3.org/2000/svg";
const clamp=n=>Math.max(0,Math.min(1,n));
function slidePoint(rect,x,y){return [clamp((x-rect.left)/Math.max(1,rect.width)),clamp((y-rect.top)/Math.max(1,rect.height))]}
window.createPresentationInk=function({stage,key,controls}){
  const pages=new Map(),buttons=new Map();let mode="cursor",pen="#e53935",layer=null,laser=null,active=null,activeLine=null,pointer=null,W=1,H=1;
  const svg=(name,attrs={})=>{const n=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n};
  const strokes=()=>{const k=key();if(!pages.has(k))pages.set(k,[]);return pages.get(k)};
  const btn=(label,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;controls.append(b);return b};
  controls.classList.add("presentation-ink-tools");controls.setAttribute("role","group");controls.setAttribute("aria-label","เครื่องมือขีดเขียนและชี้ตำแหน่ง");
  for(const [k,label] of [["cursor","เคอร์เซอร์"],["pen","ปากกา"],["laser","เลเซอร์"]]){const b=btn(label,()=>{mode=k;finish();updateMode()});buttons.set(k,b);if(k==="pen"){const label=document.createElement("label"),color=document.createElement("input");label.textContent="สีปากกา";color.type="color";color.value=pen;color.setAttribute("aria-label","สีปากกา");color.oninput=()=>{pen=color.value};label.append(color);controls.append(label);}}
  const undo=btn("ย้อนรอยขีด",()=>{finish();strokes().pop();paint()});
  const clear=btn("ล้างรอยขีดหน้านี้",()=>{finish();pages.delete(key());paint()});
  function updateMode(){for(const [k,b] of buttons)b.setAttribute("aria-pressed",String(k===mode));if(layer){layer.dataset.mode=mode;hideLaser()}undo.disabled=clear.disabled=!pages.get(key())?.length}
  function xy(points){return points.map(([x,y])=>`${x*W},${y*H}`).join(" ")}
  function strokeNode(s){return svg("polyline",{points:xy(s.points.length===1?[s.points[0],s.points[0]]:s.points),fill:"none",stroke:s.color,"stroke-width":4,"stroke-linecap":"round","stroke-linejoin":"round"})}
  function hideLaser(){if(laser)laser.setAttribute("visibility","hidden")}
  function showLaser(p){if(!laser)return;laser.setAttribute("cx",p[0]*W);laser.setAttribute("cy",p[1]*H);laser.setAttribute("visibility","visible")}
  function paint(){if(!layer){updateMode();return}layer.replaceChildren(...(pages.get(key())||[]).map(strokeNode));laser=svg("circle",{r:7,fill:"#ff3030",stroke:"#fff","stroke-width":2,visibility:"hidden",class:"presentation-laser-dot"});layer.append(laser);updateMode()}
  function finish(){if(pointer!==null){try{if(layer?.hasPointerCapture(pointer))layer.releasePointerCapture(pointer)}catch{}}active=null;activeLine=null;pointer=null;hideLaser()}
  let unbind=null;
  function detach(){finish();unbind?.();unbind=null;layer?.remove();layer=null;laser=null}
  function mount(){
    detach();const host=stage();if(!host)return;W=Math.max(1,host.clientWidth);H=Math.max(1,host.clientHeight);
    layer=svg("svg",{class:"presentation-ink-overlay",viewBox:`0 0 ${W} ${H}`,"aria-hidden":"true"});host.append(layer);paint();
    const point=e=>slidePoint(layer.getBoundingClientRect(),e.clientX,e.clientY);
    layer.onpointerdown=e=>{if(mode!=="pen"||e.button!==0||pointer!==null)return;e.preventDefault();e.stopPropagation();pointer=e.pointerId;try{layer.setPointerCapture(pointer)}catch{}
      const p=point(e);
      const list=strokes();if(list.length>=300)list.shift();active={color:pen,points:[p]};list.push(active);activeLine=strokeNode(active);layer.insertBefore(activeLine,laser);updateMode()};
    layer.onpointermove=e=>{if(!active||pointer!==e.pointerId)return;e.preventDefault();const p=point(e);if(active.points.length<3000)active.points.push(p);activeLine.setAttribute("points",xy(active.points))};
    layer.onpointerup=e=>{if(pointer===e.pointerId)finish()};layer.onpointercancel=finish;layer.onlostpointercapture=finish;
    // laser: listen on the stage so the chart underneath still receives hover and taps
    const move=e=>{if(mode==="laser")showLaser(point(e))},leave=()=>{if(mode==="laser")hideLaser()};
    const events=[["pointermove",move],["pointerdown",move],["pointerleave",leave]];
    for(const [n,f] of events)host.addEventListener(n,f,true);
    unbind=()=>{for(const [n,f] of events)host.removeEventListener(n,f,true)};
  }
  function reset(){detach();pages.clear();mode="cursor";updateMode()}
  updateMode();return {mount,reset,detach};
};
})();
