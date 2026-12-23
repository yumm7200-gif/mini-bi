const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),path=require("node:path");
const core=fs.readFileSync(path.join(__dirname,"../frontend/js/core.js"),"utf8"),md=fs.readFileSync(path.join(__dirname,"../frontend/js/model-dax.js"),"utf8");
const slice=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const scope=vm.createContext({assert,console,Event:class{constructor(t){this.type=t}},setTimeout:f=>f()});
vm.runInContext(`
class N{
  constructor(tag,p={}){Object.assign(this,{tag,children:[],dataset:{},attrs:{},style:{},value:"",listeners:{},classList:{toggle(){}}},p)}
  append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x}
  setAttribute(k,v){this.attrs[k]=v}addEventListener(k,v){this.listeners[k]=v}
  dispatchEvent(){this.onchange?.()}focus(){this.listeners.focusin?.()}scrollIntoView(){}
  get lastElementChild(){return this.children.at(-1)}get options(){return this.children.flatMap(x=>x.tag==="optgroup"?x.children:[x])}
  querySelector(q){
    if(q==="select")return this.children.find(x=>x.tag==="select");
    if(q===".visual-target-title")return this.children.flatMap(x=>x.children||[]).find(x=>x.className==="visual-target-title");
    const k=q.match(/data-k=([^\\]]+)/)?.[1],field=this.children.find(x=>x.dataset?.k===k);
    return q.endsWith(" select")?field?.children.find(x=>x.tag==="select"):field
  }
}
const el=(t,p)=>new N(t,p),ids=Object.fromEntries(["grid","kpi","found","uncross","table","vtabs","vbody","search","dedupe"].map(x=>[x,new N(x)]));
ids.vtabs.children=["build","format","analytics"].map(t=>new N("button",{dataset:{t}}));ids.dedupe.checked=false;
const $=id=>ids[id];let current="test",raw=[{Cat:"A",Region:"X",Sales:100,Cost:60,Date:"2026-01-01"},{Cat:"A",Region:"Y",Sales:200,Cost:80,Date:"2026-01-02"},{Cat:"B",Region:"X",Sales:700,Cost:250,Date:"2026-02-01"}],cols=Object.keys(raw[0]),filters={},cross=new Map(),specs=[{x:"Cat",y:"Sales",agg:"sum",type:"bar",title:"ยอดขาย"},{x:"Cat",y:"Cost",agg:"sum",type:"bar",title:"ต้นทุน"}],charts=[];
let created=0,disposed=0;const icon=()=>"",queueSave=()=>{},presenting=()=>false,fit=()=>{},ro={disconnect(){}},Chart=class{constructor(c,config){this.data=config.data;this.config=config;this.id=++created}destroy(){disposed++}update(){}};
`+slice(core,'/* Stable, independent chart configs','const blank=')+slice(core,'const blank=','function suggest()')+slice(core,'const base=','const presenting=')+slice(md,'let model=','function applyCols()')+slice(md,'const HB=','let vtab=')+slice(core,'const bucket=','const snapshot=')+slice(core,'function crossFilter(','$("file").onchange=')+slice(md,'let vtab=','$("vtabs").onclick')+`
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const values=()=>ids.kpi.children.map(x=>x.children[1].textContent);
const field=(id,key)=>chartViews.get(id).card._set.querySelector("[data-k="+key+"] select");
const change=(id,key,value)=>{const q=field(id,key);q.value=value;q.onchange()};
const config=id=>JSON.parse(JSON.stringify(chartConfigs.get(id)));
draw();const a=specs[0].chartId,b=specs[1].chartId;assert.notEqual(a,b);assert.equal(selectedChartId,a);
same(values(),["2","1,000","300","700"]);
const oldA=config(a),oldB=config(b),firstChart=charts[0];
const staleA=field(a,"y");
addReportChart();const x=selectedChartId;assert.notEqual(x,a);assert.notEqual(x,b);assert.equal(specs.length,3);
same(config(a),oldA);same(config(b),oldB);assert.equal(chartConfigs.get(x).y,"Sales");assert.equal(chartConfigs.get(x).title,undefined);
const unchangedA=charts[0],unchangedB=charts[1],n=created;
change(x,"x","Region");change(x,"y","Cost");change(x,"agg","avg");change(x,"series","Cat");
assert.equal(created,n+4);assert.equal(charts[0],unchangedA);assert.equal(charts[1],unchangedB);
same(config(a),oldA);same(config(b),oldB);assert.equal(chartConfigs.get(x).x,"Region");assert.equal(chartConfigs.get(x).y,"Cost");
const heading=ids.vbody.querySelector(".visual-target-title");assert(heading.textContent.includes("Cost"));assert(heading.textContent.includes("Region"));
staleA.value="Cost";staleA.onchange();same(config(a),oldA);
const liveA=field(a,"y");liveA.value="Cost";liveA.onchange();same(config(a),oldA);
pick(b);assert.equal(selectedChartId,b);same(values(),["2","390","140","250"]);
const selectedConfig=config(b);const staleB=field(b,"y");pick(x);staleB.value="Sales";staleB.onchange();same(config(b),selectedConfig);
change(x,"x","Date");assert.equal(chartConfigs.get(x).bucket,"day");assert(!chartViews.get(x).card._set.querySelector("[data-k=bucket]").hidden);
change(x,"bucket","month");assert.equal(chartConfigs.get(x).bucket,"month");change(x,"x","Region");assert.equal(chartConfigs.get(x).bucket,undefined);assert(chartViews.get(x).card._set.querySelector("[data-k=bucket]").hidden);
const before=JSON.stringify(specs);crossFilter({x:"Cat"},"A");assert.equal(data().length,2);assert.equal(JSON.stringify(specs),before);assert.equal(selectedChartId,x);cross.clear();draw();assert.equal(data().length,3);assert.equal(JSON.stringify(specs),before);assert.equal(selectedChartId,x);
removeReportChart(a);assert.equal(selectedChartId,x);assert(!chartConfigs.has(a));same(config(b),oldB);
removeReportChart(x);assert.equal(selectedChartId,b);same(config(b),oldB);assert.equal(specs.length,1);
console.log("PASS: new graph selected, ID stability, independent config, stale handlers ignored, only target chart repainted, date bucket update, cross-filter clear, delete and KPI selection");
`,scope);
