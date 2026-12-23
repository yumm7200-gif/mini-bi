// Canvas links and KPI ownership, without a browser or build.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'../frontend/js',name),'utf8');
const canvas=read('canvas.js'),core=read('core.js'),dax=read('model-dax.js');
const section=(src,a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start+1);assert(start>=0&&end>start,a);return src.slice(start,end)};
const ctx=vm.createContext({console,assert,document:{getElementById:id=>({search:{value:''},dedupe:{checked:false},uncross:{hidden:false}}[id])},crypto:require('node:crypto').webcrypto});
vm.runInContext([
section(core,'const $=','const db='),
section(core,'const base=','const presenting='),
section(core,'const bucket=','function renderChartSummary('),
section(core,'function chartPointFilter(','function draw('),
section(dax,'let model=','function applyCols('),
section(dax,'const HB=','function refLines('),
'{',
section(canvas,'const SZ=','const M='),
section(canvas,'const PORT_SIDES=','const svgNode='),
section(canvas,'const autoName=','const cvDefaults='),
`const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const graph={id:'g',t:'chart',x:10,y:20,w:100,h:80,spec:{x:'category',y:'sales',agg:'sum',type:'bar'}};
const card={id:'k',t:'kpi',x:190,y:40,w:70,h:60,source:{kind:'canvas',id:'g'},metric:'aggregate'};
const link={id:'l',t:'connector',start:{x:0,y:0,anchor:{id:'g',side:'right'}},end:{x:0,y:0,anchor:{id:'k',side:'left'}}};
const items=[graph,card,link];
eq(endPoint(link.start,items),{x:110,y:60});
eq(endPoint(link.end,items),{x:190,y:70});
for(const route of ['straight','elbow','elbowV','curve','polyline']){
  link.route=route;const g=connectorGeometry(link,items);assert(g.d.startsWith('M 110 60'));assert(!g.d.includes('NaN'));assert(g.handles.length>=2);
}
link.route='elbow';link.bend=20;eq(connectorGeometry(link,items).points[1],{x:170,y:60});
link.route='curve';link.c1={x:22,y:-6};eq(connectorGeometry(link,items).handles[2],{key:'c1',x:132,y:54});
link.route='polyline';link.via=[{x:140,y:15},{x:180,y:15}];assert.equal(connectorGeometry(link,items).handles.length,4);
eq(snapPort({x:111,y:61},items).anchor,{id:'g',side:'right'});
eq(snapPort({x:400,y:240},items),{x:400,y:240});
graph.x+=50;eq(connectorGeometry(link,items).a,{x:160,y:60});
const cloned=clonePageItems(items);assert.notEqual(cloned[0].id,graph.id);assert.equal(cloned[1].source.id,cloned[0].id);assert.equal(cloned[2].start.anchor.id,cloned[0].id);assert.equal(cloned[2].end.anchor.id,cloned[1].id);
detachLinks(items,new Set(['g']));eq(link.start,{x:160,y:60});const original=JSON.parse(JSON.stringify(link));moveConnector(link,original,10,20);eq(link.start,{x:170,y:80});eq(link.via[0],{x:150,y:35});assert.equal(link.end.anchor.id,'k');
raw=[{category:'A',sales:10},{category:'B',sales:20},{category:'A',sales:5}];cols=schemaColumns(raw);
const first={chartId:'a',x:'category',y:'sales',agg:'sum',type:'bar'},second={...first,chartId:'b'};specs=[first,second];reconcileChartConfigs();
const reportA={kind:'report',id:'a'},reportB={kind:'report',id:'b'},canvasA={kind:'canvas',id:'g'};
assert.equal(kpiItemsFor(reportA,items,chartConfigs).summary[1].value,35);toggleChartPoint(first,'A');assert.equal(kpiItemsFor(reportA,items,chartConfigs).summary[1].value,15);assert.equal(kpiItemsFor(reportB,items,chartConfigs).summary[1].value,35);assert.equal(kpiItemsFor(canvasA,items,chartConfigs).summary[1].value,35);
toggleChartPoint(graph.spec,'B');assert.equal(kpiItemsFor(canvasA,items,chartConfigs).summary[1].value,20);assert.equal(kpiItemsFor(reportA,items,chartConfigs).summary[1].value,15);
assert.equal(kpiItemsFor({kind:'canvas',id:'deleted'},items,chartConfigs),null);
console.log('PASS: connector geometry, snapping, movement, detach, page clone references, isolated KPI source filters');`,
'}'].join('\n'),ctx);
