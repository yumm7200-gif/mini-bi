const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=n=>fs.readFileSync(path.join(__dirname,'../frontend/js',n),'utf8');
const core=read('core.js'),dax=read('model-dax.js'),canvas=read('canvas.js'),extra=read('canvas-extra.js');
const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j)};
class Node{
 constructor(tag){this.tagName=tag;this.children=[];this.parent=null;this.value='';this.textContent='';this.dataset={};this.listeners={};this.style={setProperty(){}}}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n)}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 setAttribute(k,v){this[k]=String(v)}
 addEventListener(k,f){this.listeners[k]=f}
 showModal(){this.open=true}
 close(){this.open=false;this.listeners.close?.()}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null}
 find(f){return f(this)?this:this.children.map(c=>c.find(f)).find(Boolean)}
}
const body=new Node('body'),document={body,createElement:t=>new Node(t),getElementById:id=>body.find(n=>n.id===id)||({search:{value:''},dedupe:{checked:false},uncross:{hidden:false}}[id])};
const context=vm.createContext({console,assert,document,crypto:require('node:crypto').webcrypto});
vm.runInContext([
part(core,'const $=','const db='),part(core,'const base=','const presenting='),part(core,'const bucket=','function renderChartSummary('),part(core,'function chartPointFilter(','function draw('),part(dax,'let model=','function applyCols('),part(dax,'const HB=','function refLines('),part(extra,'function cvSourceContext(','async function cvImportFiles('),
'{',part(canvas,'const SZ=','const M='),part(canvas,'const PORT_SIDES=','const svgNode='),part(canvas,'function makeKpi(','const autoName='),part(canvas,'const autoName=','const cvDefaults='),
`const files=[
 {name:'sales_10_provinces.csv',rows:[{product:'คอม',amount:14400000,qty:2},{product:'มือถือ',amount:1700000,qty:1},{product:'คอม',amount:10000,qty:1}],model:{m:{}},specs:[{chartId:'report-com',x:'product',y:'amount',agg:'sum',type:'area'}]},
 {name:'รายงานยอดขาย_2ปี_มียอดทุกวัน4เดือน.xlsx',rows:[{day:'2024-03-29',qty:37},{day:'2024-03-30',qty:5}],model:{m:{}},specs:[{chartId:'report-other',x:'day',y:'qty',agg:'sum',type:'line',bucket:'day'}]}
];
const graph={id:'canvas-com',t:'chart',x:60,y:60,w:560,h:320,spec:{chartId:'chart-com',title:'คอม',x:'product',y:'amount',type:'area',agg:'sum',src:{file:files[0].name,table:''}}};
const other={id:'canvas-other',t:'chart',x:50,y:430,w:350,h:220,spec:{...files[1].specs[0],chartId:'chart-other',src:{file:files[1].name,table:''}}};
const cv={size:[1280,720],cur:0,pages:[{items:[graph,other]},{items:[]}]},name='combined',M=new Set();let S=graph.id,saves=0,renders=0,alerts=[];
const pg=()=>cv.pages[cv.cur].items,save=()=>saves++,render=()=>renders++,liveBounds=item=>itemBounds(item),alert=m=>alerts.push(m),btn=(t,f)=>el('button',{textContent:t,onclick:f}),cvFont=()=>'',sourceFiles=()=>files,fileCharts=f=>files.find(x=>x.name===f)?.specs||[],sourceContext=s=>cvSourceContext(s.src,files),sourceName=s=>s.src?.file||current,reportChoice=(file,id)=>'report:'+JSON.stringify([file,id]);
const BIDialog={alert};current=files[1].name;raw=files[1].rows;cols=schemaColumns(raw);model=files[1].model;specs=files[1].specs;reconcileChartConfigs();selectedChartId='report-other';
const cards=()=>pg().filter(i=>i.t==='kpi'),button=(dlg,t)=>dlg.find(n=>n.tagName==='button'&&n.textContent===t);
requestKpis(['max']);
let k=cards()[0];assert.equal(k.source.kind,'canvas');assert.equal(k.source.id,graph.id);assert.equal(k.source.chartId,graph.spec.chartId);assert.equal(k.source.file,files[0].name);assert.equal(kpiItemsFor(k.source,pg(),chartConfigs).summary[3].value,14410000);assert.equal(kpiItemsFor({kind:'report',file:files[1].name,id:'report-other'},pg(),chartConfigs).summary[3].value,37);
const cardNode=el('div');makeKpi(cardNode,k);assert.equal(cardNode.find(n=>n.className==='cv-kpi-source').textContent,'คอม');assert.equal(cardNode.find(n=>n.className==='cv-kpi-file').textContent,files[0].name);assert(cardNode.find(n=>n.className==='cv-kpi-method').textContent.includes('ผลรวม amount'));
toggleChartPoint(graph.spec,'มือถือ',sourceContext(graph.spec));assert.equal(kpiItemsFor(k.source,pg(),chartConfigs).summary[3].value,1700000);assert.equal(kpiItemsFor({kind:'canvas',id:other.id,chartId:other.spec.chartId},pg(),chartConfigs).summary[3].value,37);
assert.equal(kpiSource({...k.source,chartId:'wrong'},pg(),chartConfigs),null);
const cloned=clonePageItems(pg());const clonedK=cloned.find(i=>i.t==='kpi'),clonedGraph=cloned.find(i=>i.t==='chart'&&i.spec.title==='คอม');assert.equal(clonedK.source.id,clonedGraph.id);assert.equal(clonedK.source.chartId,clonedGraph.spec.chartId);assert.notEqual(clonedK.source.chartId,graph.spec.chartId);
S=null;requestKpis(['max']);let dlg=$('cv-kpi-picker');assert(dlg?.open);assert.equal(cards().length,1);let select=dlg.find(n=>n.tagName==='select');assert.equal(select.value,'');assert.equal(button(dlg,'เพิ่ม KPI').disabled,true);button(dlg,'เพิ่ม KPI').onclick();assert.equal(cards().length,1);
select.value=reportChoice(files[1].name,'report-other');select.onchange();assert.equal(button(dlg,'เพิ่ม KPI').disabled,false);button(dlg,'เพิ่ม KPI').onclick();assert.equal(cards().length,2);assert.equal(cards()[1].source.file,files[1].name);assert.equal(kpiItemsFor(cards()[1].source,pg(),chartConfigs).summary[3].value,37);
S=null;requestKpis(['max']);dlg=$('cv-kpi-picker');select=dlg.find(n=>n.tagName==='select');select.value='canvas:'+graph.id;select.onchange();cv.cur=1;button(dlg,'เพิ่ม KPI').onclick();assert.equal(pg().length,0);cv.cur=0;assert.equal(cards().length,2);
graph.spec.agg='ratio';graph.spec.ratioMeasure={numerator:'amount',denominator:'qty',format:'number'};assert.equal(kpiItemsFor(k.source,pg(),chartConfigs).summary[3].value,1700000);
// A linked KPI stays live after either its source chart or card moves to another slide.
cv.pages[0].items=cv.pages[0].items.filter(i=>i.id!==graph.id);cv.pages[1].items.push(graph);
const movedCard=el('div');makeKpi(movedCard,k);assert.equal(movedCard.find(n=>n.className==='cv-kpi-source').textContent,'คอม');assert.equal(movedCard.find(n=>n.className==='cv-kpi-file').textContent,files[0].name);
assert.equal(alerts.length,0);console.log('PASS: active Canvas overrides active Report, exact file/chartId, max after chart-local filter, copy remap, explicit picker with no selection, stale page, Ratio Measure');`, '}'
].join('\n'),context);
assert(!canvas.includes('addKpis(parseSource(selKpiChart.value)'));
