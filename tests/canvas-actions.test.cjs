// Exercise actual preview callbacks using a minimal DOM, including multi-value
// filters (the previous comparator inadvertently reordered and saved the slide).
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'../frontend/js',f),'utf8');
const core=read('core.js'),dax=read('model-dax.js'),extra=read('canvas-extra.js'),canvas=read('canvas.js');
const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j)};
class Node{
 constructor(tag){this.tagName=tag;this.children=[];this.parent=null;this.value='';this.textContent='';this.dataset={};this.attrs={};this.listeners={};this.style={};this.classList={add(){},toggle(){}}}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n)}}
 replaceChildren(...n){this.children=[];this.append(...n)}
 setAttribute(k,v){this.attrs[k]=String(v)}
 addEventListener(k,f){this.listeners[k]=f}
 showModal(){this.open=true}
 close(){this.open=false;this.listeners.close?.()}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null}
 find(f){return f(this)?this:this.children.map(c=>c.find(f)).find(Boolean)}
 get isConnected(){return !!this.parent}
}
const body=new Node('body'),document={body,createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),getElementById:id=>body.find(n=>n.id===id)};
const ctx=vm.createContext({console,assert,document,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout});
const logic=[
part(core,'const $=','const db='),
part(core,'const base=','const presenting='),
part(core,'const bucket=','function renderChartSummary('),
part(core,'function chartPointFilter(','function draw('),
part(dax,'let model=','function applyCols('),
part(dax,'const HB=','function refLines('),
part(extra,'const CV_FONTS=','/* ตารางทั้งหมด'),
part(extra,'function cvSourceContext(','async function cvImportFiles('),
`(()=>{const btn=(t,f)=>el("button",{type:"button",textContent:t,onclick:f}),svgNode=(t,a)=>el(t,a),ribbonIcon=()=>el("svg"),hideChartTooltip=()=>{};
let cv={size:[1280,720],cur:0,pages:[{items:[{t:'rect',id:'keep'}]}]},name='combined',boardSeq=1,copyBusy=false,collab=false,selected=null,saveCount=0,renderCount=0,added=null,alerts=[],confirmation=true,stored=null;
const blank=()=>({size:[1280,720],bg:'#fff',cur:0,pages:[{items:[]}]}),uid=()=>crypto.randomUUID(),pg=()=>cv.pages[cv.cur].items,cur=()=>selected,save=()=>saveCount++,render=()=>renderCount++,add=it=>{added=it;pg().push(it)},upd=()=>{},sync=()=>{},go=i=>cv.cur=i,alert=m=>alerts.push(m),confirm=()=>confirmation,cdb=async()=>stored;const BIDialog={alert,confirm:async()=>confirmation};
const files=[{name:'a.csv',rows:[{province:'South',sales:20},{province:'North',sales:10},{province:'West',sales:30}],model:{m:{}},specs:[{chartId:'a',x:'province',y:'sales',agg:'sum',type:'bar',canvasFilters:{search:'',fields:[]}}]},{name:'b.xlsx',rows:[{item:'Z',cost:99},{item:'A',cost:100}],model:{m:{}},specs:[{chartId:'b',x:'item',y:'cost',agg:'sum',type:'line'}]}];
const sourceFiles=()=>files,sourceContext=s=>cvSourceContext(s.src,files),sourceName=s=>s.src.file,fileCharts=f=>files.find(x=>x.name===f)?.specs||[],tableKey=(f,t)=>JSON.stringify([f,t||""]),tableChoices=()=>files.map(f=>[tableKey(f.name,''),f.name]),selFile={value:'a.csv'},selChart={value:'a'},selectedTable=()=>({file:'b.xlsx',table:''});
const mkChart=(c,s,host)=>({destroy(){}}),cvDraw=async()=>null;
`,
part(canvas,'const autoName=','function mkChart('),
part(canvas,'const orderItem=','const del='),
part(canvas,'function reportCanvasSpec(','const CV_RIBBON_ICONS='),
part(canvas,'function canvasFilterValues(','function ui(){'),
part(canvas,'function clonePageItems(','function kpiSource('),
part(canvas,'function copyFileCanvasPages(','function buildCollabPayload('),
`return (async()=>{
const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b)),find=(n,f)=>n.find(f),button=(n,t)=>find(n,x=>x.tagName==='button'&&x.textContent===t);
const original=JSON.stringify(files),before=JSON.stringify(cv);
previewReportChart('bar');let d=$('cv-chart-preview');assert(d?.open);eq(canvasFilterValues(files[0].rows,'province'),['North','South','West']);eq(JSON.stringify(cv),before);assert.equal(saveCount,0);assert.equal(renderCount,0);
let values=find(d,x=>x.className==='cv-preview-values');assert(values);eq(values.children.map(x=>x.children[1].textContent),['North','South','West']);
const north=values.children[0].children[0];north.checked=true;north.onchange();button(d,'วางลงหน้ากระดาษ').onclick();assert(!$('cv-chart-preview'));eq(added.spec.canvasFilters.fields[0].values,['North']);assert.equal(added.spec.src.file,'a.csv');assert.equal(JSON.stringify(files),original);assert.equal(pg()[0].id,'keep');
const firstChart=added.spec.chartId;const savedFirst=JSON.stringify(added.spec);
files[1].rows=[{itemID:101,item:'Z',cost:99,margin:'20%',day:'2025-01-01'},{itemID:102,item:'A',cost:100,margin:'40%',day:'2025-01-02'}];
previewNewChart('stackcol100');d=$('cv-chart-preview');assert.notEqual(d.dataset.chartId,firstChart);
const field=(label)=>find(d,n=>n.tagName==='label'&&n.children[0]?.textContent===label)?.children[1];
assert.equal(field('แกน / หมวดหมู่').value,'item');assert.equal(field('ค่า').value,'cost');
assert(field('แกน / หมวดหมู่').children.some(n=>n.textContent==='itemID [รหัส]'));
assert.equal(find(d,n=>n.className==='cv-preview-advanced').open,false);
assert.equal(find(d,n=>n.id==='cv-preview-filters').hidden,true);button(d,'ตัวกรอง').onclick();assert.equal(find(d,n=>n.id==='cv-preview-data').hidden,true);button(d,'ข้อมูล').onclick();
field('ค่า').value='margin';field('ค่า').onchange();assert.equal(field('คำนวณ').value,'avg');field('คำนวณ').value='sum';field('คำนวณ').onchange();
field('แยกตาม').value='item';field('แยกตาม').onchange();await new Promise(r=>setTimeout(r,80));
const warn=find(d,n=>n.className==='visual-soft-warning cv-preview-warning');assert(!warn.hidden);assert(warn.textContent.includes('ค่าเฉลี่ย'));assert(warn.textContent.includes('ซ้ำ'));assert.equal(button(d,'วางลงหน้ากระดาษ').disabled,false);
const closeWarning=button(warn,'×');assert(closeWarning);closeWarning.onclick();assert(warn.hidden);
field('ค่า').value='cost';field('ค่า').onchange();
field('Semantic Type').value='non_additive';field('Semantic Type').onchange();field('Default Aggregation').value='avg';field('Default Aggregation').onchange();
assert.equal(field('คำนวณ').value,'sum');
field('คำนวณ').value='ratio';field('คำนวณ').onchange();field('ตัวตั้ง').value='cost';field('ตัวตั้ง').onchange();field('ตัวหาร').value='itemID';field('ตัวหาร').onchange();field('รูปแบบอัตราส่วน').value='percent';field('รูปแบบอัตราส่วน').onchange();
await new Promise(r=>setTimeout(r,80));assert.equal(button(d,'วางลงหน้ากระดาษ').disabled,false);button(d,'วางลงหน้ากระดาษ').onclick();assert.equal(added.spec.agg,'ratio');assert.equal(added.spec.ratioMeasure.denominator,'itemID');assert.equal(added.spec.ratioMeasure.format,'percent');assert.equal(added.spec.semanticColumns[0].semanticType,'non_additive');assert.equal(added.spec.type,'stackcol100');
previewNewChart('stackcol100');d=$('cv-chart-preview');
button(d,'จัดค่าแนะนำให้').onclick();assert.equal(field('ค่า').value,'cost');assert.equal(field('คำนวณ').value,'sum');
button(d,'วางลงหน้ากระดาษ').onclick();assert.equal(added.spec.type,'stackcol100');assert.equal(added.spec.chartId!==firstChart,true);assert.equal(JSON.stringify(pg()[1].spec),savedFirst);
previewNewChart('bar');d=$('cv-chart-preview');const templateChartId=d.dataset.chartId;
field('โหมดตั้งต้น').value='report';field('โหมดตั้งต้น').onchange();
assert.equal(field('กราฟจาก Report').value,'b');assert.equal(d.dataset.chartId,templateChartId);
button(d,'วางลงหน้ากระดาษ').onclick();assert.equal(added.spec.type,'line');assert.equal(added.spec.src.file,'b.xlsx');assert.notEqual(added.spec.chartId,'b');assert.equal(added.spec.chartId,templateChartId);
const length=pg().length;previewNewChart('line');d=$('cv-chart-preview');assert(d.open);assert(find(d,x=>x.className==='cv-preview-source').textContent==='b.xlsx');button(d,'ยกเลิก').onclick();assert.equal(pg().length,length);
previewNewChart('card');d=$('cv-chart-preview');assert(d.open);button(d,'วางลงหน้ากระดาษ').onclick();assert.equal(added.spec.type,'card');assert.equal(added.spec.src.file,'b.xlsx');
for(const [type] of [...TYPES,...CV_TYPES]){previewNewChart(type);d=$('cv-chart-preview');assert(d?.open,type);button(d,'วางลงหน้ากระดาษ').onclick();assert.equal(added.spec.type,type);assert.equal(added.spec.src.file,'b.xlsx')}
selected=null;orderItem(true);assert.equal(saveCount,0);
const prior=cv.pages.length;await importCanvasPages('b.xlsx');assert.equal(cv.pages.length,prior+1);assert.equal(pg()[0].spec.src.file,'b.xlsx');
stored={doc:{pages:[{items:[{id:'orig',t:'chart',spec:{x:'item',y:'cost',type:'bar',agg:'sum'}},{id:'k',t:'kpi',source:{kind:'canvas',id:'orig'}},null]},{items:[]}]}};
await importCanvasPages('b.xlsx');assert.equal(cv.pages.length,prior+3);assert.equal(pg()[0].spec.src.file,'b.xlsx');assert.notEqual(pg()[0].id,'orig');assert.equal(pg()[1].source.id,pg()[0].id);assert.equal(stored.doc.pages[0].items.length,3);
const old=cv.pages.length;confirmation=false;await importCanvasPages('b.xlsx');assert.equal(cv.pages.length,old);assert.equal(alerts.length,0);
const corrupt={cur:8,size:[1280,720],pages:[{items:[null,{id:'valid',t:'rect'}]}]};const fixed=normalizeCanvasDoc(corrupt);assert.equal(fixed.cur,0);eq(fixed.pages[0].items,[{id:'valid',t:'rect'}]);assert.equal(corrupt.pages[0].items.length,2);
console.log('PASS: Report preview opens, multi-value filter is read-only, create line/card, cancel/commit, file page copy/fallback, linked KPI, blank pages, null-slot recovery');
})()})()`].join('\n');
(async()=>{await vm.runInContext(logic,ctx)})().catch(e=>{console.error(e);process.exitCode=1});
