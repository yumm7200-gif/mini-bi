/* Canvas delta v1: page-index routing and stable object ids, without changing saved document schema. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.BICanvasDelta=api})(typeof window!=="undefined"?window:globalThis,function(){
  const own=(o,k)=>Object.hasOwn(o,k),obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
  const forbidden=k=>["__proto__","prototype","constructor"].includes(k);
  const key=v=>JSON.stringify(v,(_,x)=>obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  const same=(a,b)=>key(a)===key(b),validId=id=>typeof id==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);
  const fail=()=>{throw Error("Invalid Canvas delta")};
  function fields(a,b,exclude=[]){
    const set={},unset=[];
    for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
      if(exclude.includes(k)||same(a[k],b[k]))continue;
      if(!own(b,k))unset.push(k);else Object.defineProperty(set,k,{value:b[k],enumerable:true,configurable:true,writable:true});
    }
    return Object.keys(set).length||unset.length?{set,unset}:null;
  }
  function diff(a,b){
    const out={v:1,pages:[]},meta=fields(a,b,["pages","cur"]);if(meta)out.meta=meta;
    if(a.pages.length!==b.pages.length)out.pageCount=b.pages.length;
    for(let i=0;i<b.pages.length;i++){
      const x=a.pages[i]||{items:[]},y=b.pages[i],p={index:i},m=fields(x,y,["items"]);
      if(m)p.meta=m;
      const before=new Map(x.items.map(it=>[it.id,it])),after=new Map(y.items.map(it=>[it.id,it])),items=[];
      for(const [id,it] of before)if(!after.has(id))items.push({id,remove:true});
      for(const [id,it] of after){if(!before.has(id))items.push({id,add:it});else{const change=fields(before.get(id),it,["id"]);if(change)items.push({id,change})}}
      if(items.length)p.items=items;
      const order=[...after.keys()];if(!same([...before.keys()],order))p.order=order;
      if(m||items.length||p.order)out.pages.push(p);
    }
    return out;
  }
  const hasChanges=d=>!!(d.meta||own(d,"pageCount")||d.pages.length);
  const only=(o,keys)=>obj(o)&&Object.keys(o).every(k=>keys.includes(k));
  function changeFields(base,d,excluded){
    if(!only(d,["set","unset"])||!obj(d.set)||!Array.isArray(d.unset))fail();
    const keys=[...Object.keys(d.set),...d.unset];if(keys.length>10000||new Set(keys).size!==keys.length||keys.some(k=>typeof k!=="string"||forbidden(k)||excluded.includes(k)))fail();
    const out={...base};for(const k of d.unset){if(!own(out,k))fail();delete out[k]}
    for(const [k,v] of Object.entries(d.set))out[k]=v;
    return out;
  }
  function apply(base,d){
    if(!only(d,["v","meta","pageCount","pages"])||d.v!==1||!Array.isArray(d.pages)||d.pages.length>100)fail();
    const n=own(d,"pageCount")?d.pageCount:base.pages.length;
    if(!Number.isInteger(n)||n<1||n>100)fail();
    const result=own(d,"meta")?changeFields(base,d.meta,["pages","cur"]):{...base};
    const pages=Array.from({length:n},(_,i)=>base.pages[i]||{items:[]}),seen=new Set();let operations=0;
    for(const p of d.pages){
      if(!only(p,["index","meta","items","order"])||!Number.isInteger(p.index)||p.index<0||p.index>=n||seen.has(p.index))fail();seen.add(p.index);
      const prev=pages[p.index],page=own(p,"meta")?changeFields(prev,p.meta,["items"]):{...prev};
      const items=new Map(prev.items.map(it=>[it.id,it])),touched=new Set();
      if(own(p,"items")&&!Array.isArray(p.items))fail();
      for(const it of p.items||[]){
        if(++operations>6000||!only(it,["id","add","remove","change"])||!validId(it.id)||touched.has(it.id)||["add","remove","change"].filter(k=>own(it,k)).length!==1)fail();touched.add(it.id);
        if(own(it,"add")){if(items.has(it.id)||!obj(it.add)||it.add.id!==it.id)fail();items.set(it.id,it.add)}
        else if(own(it,"remove")){if(it.remove!==true||!items.has(it.id))fail();items.delete(it.id)}
        else {if(!items.has(it.id))fail();items.set(it.id,changeFields(items.get(it.id),it.change,["id"]))}
      }
      if(own(p,"order")){
        if(!Array.isArray(p.order)||p.order.length!==items.size||new Set(p.order).size!==items.size||p.order.some(id=>!items.has(id)))fail();
        page.items=p.order.map(id=>items.get(id));
      }else{
        // Structural item changes must carry an explicit resulting order.
        if(!same([...items.keys()],prev.items.map(it=>it.id)))fail();
        page.items=[...items.values()];
      }
      pages[p.index]=page;
    }
    const ids=new Set();for(const p of pages)for(const it of p.items){if(!validId(it.id)||ids.has(it.id)||ids.size>=3000)fail();ids.add(it.id)}
    result.pages=pages;result.cur=0;return result;
  }
  // Translate a validated delta to parameterized JSONB paths. Structural changes
  // replace only the affected items array (or pages array for page count changes).
  function dbChanges(before,after,delta){
    const operations=[],put=(path,value)=>operations.push({path,value}),remove=path=>operations.push({path,remove:true});
    const fieldOps=(prefix,m)=>{if(!m)return;for(const [k,v] of Object.entries(m.set))put([...prefix,k],v);for(const k of m.unset)remove([...prefix,k])};
    fieldOps(["doc"],delta.meta);if(before.cur!==0)put(["doc","cur"],0);
    if(own(delta,"pageCount")){put(["doc","pages"],after.pages);return operations}
    for(const p of delta.pages){
      const path=["doc","pages",String(p.index)];fieldOps(path,p.meta);
      if(own(p,"order")){put([...path,"items"],after.pages[p.index].items);continue}
      const indices=new Map(before.pages[p.index].items.map((it,i)=>[it.id,i]));
      for(const it of p.items||[])fieldOps([...path,"items",String(indices.get(it.id))],it.change);
    }
    return operations;
  }
  return {diff,apply,hasChanges,dbChanges,same};
});
