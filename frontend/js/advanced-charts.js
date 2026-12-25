/* Advanced visuals use the same filtered aggregate plot as existing visuals.
   Chart.js remains the only renderer. No source records in public snapshots. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.BIAdvanced=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const types=[
    ["combo","คอลัมน์ + เส้น","M3 3v18h18M6 17v-7h3v7m3 0v-5h3v5m3 0v-9h3v9M5 8l6-4 5 3 5-5"],
    ["waterfall","Waterfall","M3 21h18M4 12h4v9H4zM8 12h2m0-5h4v5h-4zM14 7h2m0 0h4v8h-4z"],
    ["treemap","Treemap","M3 3h18v18H3zM12 3v18m0-10h9m-5 0v10"],
    ["gauge","Gauge","M3 18a9 9 0 0 1 18 0M12 18l5-7M3 18h2m14 0h2M12 9v2"],
    ["funnel","Funnel","M3 4h18l-3 4H6zM7 10h10l-2 4H9zM10 16h4l-1 4h-2z"],
    ["scatter","Scatter","M3 3v18h18M7 15h.01M10 11h.01M13 14h.01M16 7h.01M20 5h.01"]
  ], has=t=>types.some(x=>x[0]===t);
  const fmt=v=>Number.isFinite(v)?v.toLocaleString("th-TH",{maximumFractionDigits:2}):"–";
  const palettes=["#118dff","#1261a0","#e66c37","#744ec2","#009b91","#b62578","#c38b00","#3975a7"];
  // A chosen Canvas accent becomes the first series/slice and a distinct,
  // deterministic palette for subsequent series. Keep old defaults when unset.
  function paletteColor(palette,index,accent){
    if(!/^#[0-9a-f]{6}$/i.test(accent||""))return palette[index%palette.length];
    if(index===0)return accent.toLowerCase();
    const rgb=[1,3,5].map(i=>parseInt(accent.slice(i,i+2),16)/255),[r,g,b]=rgb,max=Math.max(...rgb),min=Math.min(...rgb),d=max-min,l=(max+min)/2;
    let h=0;if(d)h=60*(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4);
    h=(h+index*137.508)%360;
    const sat=Math.max(.47,Math.min(.77,d?d/(1-Math.abs(2*l-1)):.55)),light=Math.max(.37,Math.min(.58,l+(index%2?.06:-.06))),c=(1-Math.abs(2*light-1))*sat,x=c*(1-Math.abs((h/60)%2-1)),m=light-c/2;
    const v=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
    return "#"+v.map(n=>Math.round((n+m)*255).toString(16).padStart(2,"0")).join("");
  }
  function waterfall(values){let n=0;return values.map(v=>{if(!Number.isFinite(v))return null;const start=n;n+=v;return [start,n]})}
  // Recursive slice-and-dice treemap. Positive areas are exactly proportional.
  function tiles(values,x,y,w,h){
    const a=values.map((v,i)=>({v,i})).filter(o=>Number.isFinite(o.v)&&o.v>0).sort((a,b)=>b.v-a.v),out=[];
    function split(list,x,y,w,h){if(!list.length)return;if(list.length===1){out.push({...list[0],x,y,w,h});return}
      const total=list.reduce((s,o)=>s+o.v,0);let n=1,sum=list[0].v;while(n<list.length-1&&sum<total/2){sum+=list[n++].v}
      const f=sum/total;if(w>=h){split(list.slice(0,n),x,y,w*f,h);split(list.slice(n),x+w*f,y,w*(1-f),h)}else{split(list.slice(0,n),x,y,w,h*f);split(list.slice(n),x,y+h*f,w,h*(1-f))}}
    split(a,x,y,w,h);return out;
  }
  function gauge(value,target){return Number.isFinite(value)&&value>=0&&Number.isFinite(target)&&target>0?{percent:value/target*100,segments:[Math.min(value,target),Math.max(0,target-value)]}:null}
  function sliced(p,indices){
    const out={...p};if(p.combo)out.combo={...p.combo,values:indices.map(i=>p.combo.values[i]??null)};
    if(indices.length===1&&Object.hasOwn(p,"gaugeValue"))out.gaugeValue=p.actual[0]?.data[indices[0]]??null;
    return out;
  }
  function draw(canvas,s,p,o={}){
    canvas.dataset.advanced=s.type;
    const type=s.type,labels=p.labels,values=p.sets[0]?.data||[],actual=p.actual[0]?.data||values,ratio=!!o.ratio,accent=o.accent||"#118dff",ink=o.ink||"#252423",grid=o.grid||"#cbd5e1",onPoint=o.onPoint||(()=>{});
    const formatted=(v,r=ratio,mode=p.mode)=>Number.isFinite(v)?fmt(mode==="actual"&&r?v*100:v)+(r||mode!=="actual"?"%":""):"–";
    const notice=(msg)=>{const host=canvas.parentElement;if(host){const n=document.createElement("div");n.className="bi-advanced-empty";n.textContent=msg;canvas.replaceWith(n)}return null};
    if(!labels.length||!values.some(Number.isFinite))return notice("ไม่พบข้อมูลหลังกรอง");
    const names=labels.map(x=>String(x||"(ว่าง)")),axis={ticks:{color:ink},grid:{color:grid}},scales={x:{...axis},y:{...axis,ticks:{color:ink,callback:v=>formatted(Number(v))}}};
    let base="bar",datasets=[{label:o.metric||"ค่า",data:values,backgroundColor:accent,borderColor:accent}],opts={maintainAspectRatio:false,animation:false,color:ink,scales,plugins:{legend:{display:false,labels:{color:ink}},tooltip:{callbacks:{label:c=>o.metric+": "+formatted(values[c.dataIndex])+(p.mode!=="actual"&&Number.isFinite(actual[c.dataIndex])?" (ค่าจริง "+formatted(actual[c.dataIndex],ratio,"actual")+")":"")}}},onClick:(e,h)=>{if(h[0])onPoint(h[0].index)}},plugins=[];
    if(type==="combo"){
      const second=p.combo;
      if(!second||!second.values.some(Number.isFinite)){opts.plugins.subtitle={display:true,text:"เลือกคอลัมน์สำหรับเส้นในตั้งค่ากราฟ",color:ink};return new Chart(canvas,{type:base,data:{labels:names,datasets},options:opts,plugins})}
      datasets.push({type:"line",label:second.label,data:second.values,borderColor:"#e66c37",backgroundColor:"#e66c37",yAxisID:second.right?"y1":"y",tension:.2,pointRadius:3,order:0});datasets[0].order=1;
      if(second.right)scales.y1={position:"right",grid:{drawOnChartArea:false},ticks:{color:ink,callback:v=>formatted(Number(v),second.ratio,"actual")}};
      opts.plugins.legend.display=true;opts.plugins.tooltip.callbacks.label=c=>c.datasetIndex===1?second.label+": "+formatted(second.values[c.dataIndex],second.ratio,"actual"):datasets[0].label+": "+formatted(values[c.dataIndex]);
    }else if(type==="waterfall"){
      datasets[0].data=waterfall(values);datasets[0].backgroundColor=values.map(v=>v<0?"#ce535a":accent);
      opts.plugins.tooltip.callbacks.afterLabel=c=>{const range=datasets[0].data[c.dataIndex];return range?"ยอดสะสม "+formatted(range[1]):""};
    }else if(type==="scatter"){
      const xs=labels.map(v=>typeof v==="number"?v:(typeof v==="string"&&v.trim()!==""?Number(v.replace(/,/g,"")):NaN));
      if(!xs.some(Number.isFinite))return notice("Scatter ต้องใช้แกน X เป็นตัวเลข");
      base="scatter";datasets[0].data=values.map((v,i)=>Number.isFinite(xs[i])&&Number.isFinite(v)?{x:xs[i],y:v}:null);datasets[0].pointRadius=4;scales.x={...axis,type:"linear",title:{display:!!o.axis,text:o.axis,color:ink}};opts.plugins.tooltip.callbacks.title=c=>names[c[0]?.dataIndex]||"";
    }else if(type==="funnel"){
      if(values.some(v=>Number.isFinite(v)&&v<0))return notice("Funnel ไม่รองรับค่าติดลบ");
      const max=Math.max(...values.filter(Number.isFinite));if(!(max>0))return notice("Funnel ต้องมีค่ามากกว่าศูนย์");
      datasets[0].data=values.map(v=>Number.isFinite(v)?[-v/2,v/2]:null);datasets[0].backgroundColor=values.map((_,i)=>paletteColor(palettes,i,o.paletteAccent));opts.indexAxis="y";opts.scales={x:{min:-max/2,max:max/2,display:false},y:axis};opts.plugins.tooltip.callbacks.afterLabel=c=>"เทียบขั้นแรก "+(values[0]>0?(values[c.dataIndex]/values[0]*100).toFixed(1)+"%":"–");
    }else if(type==="gauge"){
      const target=Number(p.gaugeTarget),value=p.gaugeValue,g=gauge(value,target);if(!g)return notice("กำหนดเป้าหมายเป็นตัวเลขมากกว่าศูนย์ และใช้ค่าที่ไม่ติดลบ");
      base="doughnut";datasets=[{data:g.segments,backgroundColor:[accent,"#d9e2ea"],borderWidth:0}];opts={...opts,scales:{},rotation:-90,circumference:180,cutout:"77%",onClick:()=>{},plugins:{legend:{display:false},tooltip:{callbacks:{label:()=>formatted(value,ratio,"actual")+" / "+formatted(target,ratio,"actual")}}}};
      plugins.push({id:"biGaugeText",afterDraw(ch){const a=ch.getDatasetMeta(0).data[0];if(!a)return;const c=ch.ctx;c.save();c.fillStyle=ink;c.textAlign="center";c.font="bold "+Math.max(12,Math.min(34,ch.width/7,ch.height/5))+"px sans-serif";c.fillText(g.percent.toFixed(1)+"%",a.x,a.y-12);c.font="12px sans-serif";c.fillText(formatted(value,ratio,"actual")+" / "+formatted(target,ratio,"actual"),a.x,a.y+8);c.restore()}});
    }else if(type==="treemap"){
      if(values.some(v=>Number.isFinite(v)&&v<0))return notice("Treemap ไม่รองรับค่าติดลบ");
      if(!values.some(v=>v>0))return notice("Treemap ต้องมีค่ามากกว่าศูนย์");
      let rects=[];opts.scales={x:{display:false},y:{display:false}};datasets[0].backgroundColor="transparent";datasets[0].hoverBackgroundColor="transparent";opts.onClick=(e)=>{const r=rects.find(r=>e.x>=r.x&&e.x<=r.x+r.w&&e.y>=r.y&&e.y<=r.y+r.h);if(r)onPoint(r.i)};
      plugins.push({id:"biTreemap",afterDatasetsDraw(ch){const a=ch.chartArea,c=ch.ctx;rects=tiles(values,a.left,a.top,a.width,a.height);c.save();for(const r of rects){c.fillStyle=paletteColor(palettes,r.i,o.paletteAccent);c.fillRect(r.x+1,r.y+1,Math.max(0,r.w-2),Math.max(0,r.h-2));if(r.w>30&&r.h>26){c.save();c.beginPath();c.rect(r.x+3,r.y+3,r.w-6,r.h-6);c.clip();c.font="600 12px sans-serif";c.fillStyle="#fff";c.fillText(names[r.i],r.x+7,r.y+17);if(r.h>42)c.fillText(formatted(r.v),r.x+7,r.y+34);c.restore()}}c.restore()},afterEvent(ch,args){const e=args.event,r=e.type==="mouseout"?null:rects.find(r=>e.x>=r.x&&e.x<=r.x+r.w&&e.y>=r.y&&e.y<=r.y+r.h);if(ch.tooltip){ch.tooltip.setActiveElements(r?[{datasetIndex:0,index:r.i}]:[],{x:e.x||0,y:e.y||0});args.changed=true}}});
    }
    return new Chart(canvas,{type:base,data:{labels:names,datasets},options:opts,plugins});
  }
  return {types,has,waterfall,tiles,gauge,sliced,draw,paletteColor};
});
