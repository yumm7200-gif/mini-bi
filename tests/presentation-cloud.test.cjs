const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const src=fs.readFileSync('frontend/js/cloud.js','utf8');
const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const context=vm.createContext({assert,console,URLSearchParams,structuredClone,hash:t=>crypto.createHash('sha256').update(t).digest('hex')});
(async()=>{await vm.runInContext(`(async()=>{
const confirmations=[];let approve=false;const BIDialog={confirm:async message=>{confirmations.push(message);return approve}};
const storage=new Map([['mbUser','owner']]),LS={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},token=()=> 'token',local={files:new Map(),canvas:new Map()},remote=new Map(),meta=()=>JSON.parse(LS.getItem("mbSync")||"{}"),setMeta=(n,m)=>LS.setItem("mbSync",JSON.stringify({...meta(),[n]:m})),digest=async t=>hash(t),el=()=>({}),location={search:"",assign(){},replace(){}},window={getRoute:()=>"welcome",setRoute:(r)=>window.route=r,restoreCanvasBoardMode:m=>window.mode=m,canvasCloudState:()=>({boardMode:"shared",lastFile:"a.csv",route:"canvas"}),flushCanvas:async()=>{}};
const clone=structuredClone;
const idb=async(n,m,fn)=>fn({get:k=>clone(local[n].get(k)),getAll:()=>clone([...local[n].values()]),put:o=>local[n].set(o.name,clone(o)),delete:k=>local[n].delete(k)});
const call=async(path,method="GET",body)=>{if(path==="/api/projects")return {projects:[...remote].map(([name,p])=>({name,version:p.version}))};const n=decodeURIComponent(path.split("/").pop()),r=remote.get(n);if(method==="PUT"){if((r?.version||0)!==body.version)throw Object.assign(Error("conflict"),{status:409});assert(!JSON.stringify(body).includes("\\\\u0000"));const p={data:clone(body.data),version:(r?.version||0)+1};remote.set(n,p);return p}return clone(r)};
${part('const RECOVERY_PREFIX=', 'if(!token())return gate();')}
const doc={cur:0,pages:[{items:[{t:"chart",spec:{chartId:"x",canvasFilters:{fields:[]}}},{t:"kpi",source:{id:"x"}},{t:"image",src:"data:image/png;base64,abc"},{t:"connector",start:{x:0}}]}]};
remote.set("a.csv",{version:1,data:{file:{name:"a.csv",rows:[{x:1}],time:1},canvas:{name:"a.csv",doc}}});
remote.set(CLOUD_PRESENTATION,{version:1,data:{kind:"mini-bi-presentation-v1",doc,lastFile:"a.csv",route:"canvas",boardMode:"shared"}});
window.mbCloudReady=restore();await window.mbCloudReady;
assert.equal(local.files.size,1);assert.equal(local.canvas.size,2);assert.equal(window.route,"canvas");assert.equal(window.mode,"shared");assert.equal(LS.getItem("mini-bi-last"),"a.csv");
assert.equal(await push(),true);assert.equal(remote.get(CLOUD_PRESENTATION).version,1);
assert.equal(await push(true),true);assert.equal(remote.get(CLOUD_PRESENTATION).version,1); // logout must not rewrite unchanged presentation
local.canvas.get(SHARED_KEY).doc.pages[0].items.push({t:"text",text:"new"});
assert.equal(await push(),true);assert.equal(remote.get(CLOUD_PRESENTATION).version,2);
local.canvas.get(SHARED_KEY).doc.pages[0].items.push({t:"text",text:"local"});
remote.get(CLOUD_PRESENTATION).version=3;remote.get(CLOUD_PRESENTATION).data.doc.pages[0].items.push({t:"text",text:"remote"});
await restore();assert.equal(local.canvas.get(SHARED_KEY).doc.pages[0].items.at(-1).text,"local");
assert.equal(await push(false),false);assert.equal(confirmations.length,0);
assert.equal(await push(true),false);assert.equal(confirmations.length,1);assert.equal(remote.get(CLOUD_PRESENTATION).data.doc.pages[0].items.at(-1).text,"remote");
// With explicit permission, archive the existing cloud copy before writing.
approve=true;assert.equal(await push(true),true);
const backup=[...remote].find(([n])=>n.startsWith(RECOVERY_PREFIX));
assert.equal(backup[1].data.data.doc.pages[0].items.at(-1).text,"remote");
assert.equal(remote.get(CLOUD_PRESENTATION).data.doc.pages[0].items.at(-1).text,"local");
await restore();assert(!local.files.has(backup[0]));
// Another device changed only the version. Safe compare-and-swap retry.
const before=remote.get(CLOUD_PRESENTATION).version;
remote.get(CLOUD_PRESENTATION).version++;
local.canvas.get(SHARED_KEY).doc.pages[0].items.push({t:"text",text:"local2"});
assert.equal(await push(),true);assert.equal(remote.get(CLOUD_PRESENTATION).version,before+2);
// Another device already wrote exactly the same content.
local.canvas.get(SHARED_KEY).doc.pages[0].items.push({t:"text",text:"same"});
const r=remote.get(CLOUD_PRESENTATION);r.data.doc=clone(local.canvas.get(SHARED_KEY).doc);r.version++;
const version=r.version;assert.equal(await push(),true);assert.equal(remote.get(CLOUD_PRESENTATION).version,version);
console.log("PASS: restore files + dashboards, save images/KPIs/connectors, skip unchanged, version conflict preserves local and cloud");
})()`,context)})().catch(e=>{console.error(e);process.exitCode=1});
