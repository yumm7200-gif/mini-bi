/* Pure layout helpers; keep group offsets and existing object/chart IDs intact. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.BICanvasTools=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  function bounds(items){if(!items.length)return null;const x=Math.min(...items.map(i=>i.x)),y=Math.min(...items.map(i=>i.y));return {x,y,w:Math.max(...items.map(i=>i.x+i.w))-x,h:Math.max(...items.map(i=>i.y+i.h))-y}}
  function units(items){const groups=new Map();for(const i of items){const key=i.g?"g:"+i.g:"i:"+i.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i)}return [...groups.values()].map(items=>({items,...bounds(items)}))}
  function align(items,mode){
    if(items.some(i=>i.lock||i.hide||i.t==="connector"))return [];
    const u=units(items),b=bounds(u);if(u.length<2)return [];
    let out=[];
    if(mode==="distX"||mode==="distY"){
      if(u.length<3)return [];const a=mode==="distX"?"x":"y",z=a==="x"?"w":"h",ordered=u.slice().sort((i,j)=>i[a]-j[a]),gap=(b[z]-ordered.reduce((s,i)=>s+i[z],0))/(ordered.length-1);if(gap<0)return [];
      let pos=b[a];for(const i of ordered){const d=pos-i[a];out.push(...i.items.map(t=>({id:t.id,x:Math.round(t.x+(a==="x"?d:0)),y:Math.round(t.y+(a==="y"?d:0))})));pos+=i[z]+gap}return out;
    }
    for(const i of u){let dx=0,dy=0;
      if(mode==="left")dx=b.x-i.x;else if(mode==="center")dx=b.x+b.w/2-i.x-i.w/2;else if(mode==="right")dx=b.x+b.w-i.x-i.w;
      else if(mode==="top")dy=b.y-i.y;else if(mode==="middle")dy=b.y+b.h/2-i.y-i.h/2;else if(mode==="bottom")dy=b.y+b.h-i.y-i.h;
      else return [];
      out.push(...i.items.map(t=>({id:t.id,x:Math.round(t.x+dx),y:Math.round(t.y+dy)})));
    }return out;
  }
  function snap(b,others,W,H,dx,dy,threshold=6){
    const targets={x:[0,W/2,W],y:[0,H/2,H]};for(const t of others){targets.x.push(t.x,t.x+t.w/2,t.x+t.w);targets.y.push(t.y,t.y+t.h/2,t.y+t.h)}
    function nearest(a,z,d){let best=null;for(const v of [b[a]+d,b[a]+d+b[z]/2,b[a]+d+b[z]])for(const t of targets[a]){const delta=t-v;if(Math.abs(delta)<=threshold&&(!best||Math.abs(delta)<Math.abs(best.delta)))best={delta,at:t}}return best}
    const x=nearest("x","w",dx),y=nearest("y","h",dy);return {dx:dx+(x?.delta||0),dy:dy+(y?.delta||0),x:x?.at,y:y?.at};
  }
  function kpiColor(rule,value,fallback){return rule?.enabled&&Number.isFinite(value)&&Number.isFinite(rule.threshold)?value>=rule.threshold?rule.high||fallback:rule.low||fallback:fallback}
  function masterItems(master,size){
    if(!master)return [];const [W,H]=size,items=[],color=master.color||"#334155",ff=master.font||"Sarabun";
    if(master.header)items.push({id:"master-header",t:"text",x:24,y:10,w:W-(master.logo?180:48),h:24,fs:18,bold:true,color,ff,text:master.header});
    if(master.footer)items.push({id:"master-footer",t:"text",x:24,y:H-32,w:W-48,h:22,fs:13,color,ff,text:master.footer});
    if(master.logo&&/^data:image\/(png|jpeg|webp);base64,/i.test(master.logo)){const ratio=Math.max(.01,Number(master.logoRatio)||2.52),w=Math.min(126,50*ratio);items.push({id:"master-logo",t:"image",x:W-24-w,y:8,w,h:w/ratio,src:master.logo})}
    return items;
  }
  return {bounds,units,align,snap,kpiColor,masterItems};
});
