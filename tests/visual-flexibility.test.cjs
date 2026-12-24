// Run: node tests/visual-flexibility.test.cjs
// Exercise the real browser-script calculation functions in a small DOM-free VM.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'../frontend/js',name),'utf8');
const core=read('core.js'),dax=read('model-dax.js'),extra=read('canvas-extra.js');
const section=(src,a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start+1);assert(start>=0&&end>start,a);return src.slice(start,end)};
const ctx=vm.createContext({console,assert,document:{getElementById:id=>({search:{value:''},dedupe:{checked:false},uncross:{hidden:false}}[id])},crypto:require('node:crypto').webcrypto});
vm.runInContext([
section(core,'const $=','const db='),
section(core,'const base=','const presenting='),
section(core,'const bucket=','function renderChartSummary('),
section(core,'function chartPointFilter(','function draw('),
section(core,'function sheetPercentColumns(','function openSheet('),
section(dax,'let model=','function applyCols('),
section(dax,'const HB=','function refLines('),
section(dax,'let vtab=','const visualHeading='),
section(extra,'function cvAggregate(','/* วาดกราฟ'),
'function mountPane(){};function draw(){};',
`const equal=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const near=(a,b)=>assert(Math.abs(a-b)<1e-10);
raw=[{category:'A',sales:10,margin:'10%',branch:'North'},{category:'B',sales:20,margin:'30%',branch:'South'},{category:'A',sales:5,margin:'20%',branch:'North',lateColumn:'x'}];cols=schemaColumns(raw);
assert(cols.includes('lateColumn'));assert.equal(recommendedAgg('sales'),'sum');assert.equal(recommendedAgg('margin'),'avg');assert.equal(recommendedAgg('branch'),'count');
near(num('15%'),.15);near(num('(15%)'),-.15);assert.equal(num('฿1,000'),1000);assert(Number.isNaN(num('not numeric')));
const a={chartId:'a',x:'category',y:'sales',type:'stackbar100',series:'category',agg:'sum'},b={chartId:'b',x:'category',y:'sales',type:'bar',agg:'sum'};
specs=[a,b];reconcileChartConfigs();assert.equal(selectedChartId,'a');
assert(seriesWarning(a).includes('ซ้ำ'));assert.equal(a.type,'stackbar100');
const plot=s=>displayData(data(s),s);assert.equal(plot(a).mode,'stack100');equal(plot(a).sets.map(g=>g.data),[[100,null],[null,100]]);
a.series='';assert(seriesWarning(a));equal(plot(a).sets[0].data,[100,100]);
a.series='branch';assert.equal(seriesWarning(a),'');toggleChartPoint(a,'A');equal(plot(a).labels,['A']);equal(plot(b).labels,['A','B']);assert(seriesWarning(a,data(a)));assert.equal(b.agg,'sum');
changeVisualMetric(a,'margin');assert.equal(a.agg,'avg');near(calc(data(a),a),.15);assert.equal(chartSummary(data(a),a,plot(a))[1].ratio,true);assert.equal(ratioFormat(calc(data(a),a)),'15%');
a.agg='sum';chartViews.set('a',{});chartViews.set('b',{});pick('b');pick('a');assert.equal(a.agg,'sum');assert.equal(b.agg,'sum');near(calc(data(a),a),.3);
a.agg='avg';a.type='bar';a.series='';assert.equal(chartScales(a,'actual').y.ticks.callback(.15),'15%');assert.equal(percentTooltip('actual',plot(a).actual,a).callbacks.label({raw:.15,dataset:{label:'x'}}),'ค่าเฉลี่ย margin: 15%');
model.m.m='AVERAGE([margin])';a.y='m';near(calc(data(a),a),.15);
raw=[{day:'2025-01-01',student:'X',score:0,passRatio:.4},{day:'2025-01-02',student:'Y',score:0,passRatio:.8,extra:'new'}];cols=schemaColumns(raw);model={m:{},percentColumns:['passRatio'],types:{}};filters={};specs=[];selectedChartId=null;
equal(cols,['day','student','score','passRatio','extra']);assert.equal(recommendedAgg('day'),'countd');assert.equal(recommendedAgg('score'),'sum');assert.equal(recommendedAgg('passRatio'),'avg');assert.equal(recommendedAgg('student'),'count');assert.equal(recommendedAgg('extra'),'count');
const c={x:'student',y:'score',agg:'sum',type:'stackcol100',series:'student'};equal(plot(c).sets.map(g=>g.data),[[null,null],[null,null]]);assert(plot(c).warning.includes('ศูนย์'));
const d={x:'student',y:'passRatio',type:'bar',agg:'avg'};near(calc(raw,d),.6);assert.equal(ratioFormat(calc(raw,d)),'60%');near(cvAggregate(raw,{...d,type:'card'}).total,calc(raw,d));
const multi=[{productID:101,amount:8,region:'East',date:'2025-01-01',conversionRate:.2,price:50,qty:3},{productID:102,amount:9,region:'West',date:'2025-02-01',conversionRate:.3,price:60,qty:4}];
assert.equal(columnMetadata('productID',multi,{}).dataType,'numeric');assert.equal(columnMetadata('productID',multi,{}).semanticType,'identifier');
assert.equal(columnBadge('price',multi,{}),'เงิน');assert.equal(recommendedAgg('productID',multi,{}),'count');assert.equal(recommendedAgg('conversionRate',multi,{}),'avg');assert.equal(recommendedAgg('qty',multi,{}),'sum');
assert.equal(recommendedVisualPreset(multi,{},'bar').x,'region');assert.equal(recommendedVisualPreset(multi,{},'line').x,'date');assert.equal(recommendedVisualPreset([{id:1,amount:9}],{},'bar').x,'');
const presetChart={chartId:'preset',x:'productID',y:'conversionRate',type:'stackcol100',series:'productID',agg:'sum',canvasFilters:{search:'East',fields:[]},pointFilter:{value:'101'}};
const otherChart={...presetChart,chartId:'other'};const otherBefore=JSON.stringify(otherChart);
const warnings=visualWarnings(presetChart,multi,{rows:multi,cols:schemaColumns(multi),model:{}});assert(warnings.some(w=>w.includes('ค่าเฉลี่ย')));assert(warnings.some(w=>w.includes('ซ้ำ')));
applyVisualPreset(presetChart,multi,{});assert.equal(presetChart.type,'stackcol100');assert.equal(presetChart.chartId,'preset');assert.equal(presetChart.x,'region');assert.equal(presetChart.y,'price');assert.equal(presetChart.canvasFilters.search,'East');assert.equal(presetChart.pointFilter,undefined);assert.equal(JSON.stringify(otherChart),otherBefore);
const suggested={type:'bar',x:'region',y:'price',agg:'sum'};assert(suggestionPlaced(suggested,[{...suggested,chartId:'one'}]));assert(!suggestionPlaced(suggested,[{...suggested,x:'date'}]));
const transactions=[{product:'PRD-005',unitPrice:4500,revenue:4500,qty:1,stock:10,site:'N'},{product:'PRD-005',unitPrice:3000,revenue:9000,qty:3,stock:8,site:'S'},{product:'PRD-006',unitPrice:100,revenue:500,qty:5,stock:0,site:'N'},{product:'ZERO',unitPrice:5,revenue:100,qty:0,stock:1,site:'N'}];
const tx={rows:transactions,cols:schemaColumns(transactions),model:{m:{}}};assert.equal(columnMetadata('unitPrice',transactions,{}).semanticType,'non_additive');assert.equal(columnMetadata('unitPrice',transactions,{}).defaultAgg,'avg');assert.equal(columnMetadata('revenue',transactions,{}).semanticType,'additive');assert.equal(columnMetadata('stock',transactions,{}).semanticType,'semi_additive');assert.equal(columnMetadata('stock',transactions,{}).defaultAgg,'none');
const r1={chartId:'ratio-a',x:'product',y:'unitPrice',type:'bar',agg:'sum'},r2={...r1,chartId:'ratio-b'};
assert(visualWarnings(r1,transactions,tx).some(w=>w.includes('ไม่เหมาะกับผลรวม')));
setColumnSemantic(r1,'unitPrice',{semanticType:'additive',defaultAgg:'sum',dataType:'numeric'},transactions,{});
assert.equal(columnMetadata('unitPrice',transactions,{},r1).semanticType,'additive');assert.equal(columnMetadata('unitPrice',transactions,{},r2).semanticType,'non_additive');assert.equal(r1.agg,'sum');assert.equal(r2.agg,'sum');
setAggregation(r1,'ratio',transactions,{});r1.ratioMeasure={numerator:'revenue',denominator:'qty',format:'number'};
const p1=transactions.filter(r=>r.product==='PRD-005');near(calc(p1,r1,undefined,tx),3375);assert.notEqual(calc(p1,r1,undefined,tx),3750);
near(calc(transactions,r1,undefined,tx),14100/9);assert.equal(calc(transactions.filter(r=>r.product==='ZERO'),r1,undefined,tx),null);
const grouped=displayData(transactions,r1,tx);near(grouped.sets[0].data[grouped.labels.indexOf('PRD-005')],3375);assert.equal(grouped.sets[0].data[grouped.labels.indexOf('ZERO')],null);
near(chartSummary(transactions,r1,grouped,tx)[1].value,14100/9);
r1.canvasFilters={search:'',fields:[{column:'site',values:['N'],min:'',max:''}]};near(calc(data(r1,tx),r1,undefined,tx),5100/6);assert.equal(data(r2,tx).length,4);
r1.ratioMeasure.format='percent';assert.equal(isRatioMetric(r1,transactions,{}),true);assert.equal(isRatioMetric(r2,transactions,{}),false);assert.equal(r1.type,'bar');
assert(visualWarnings(r1,transactions.filter(r=>r.product==='ZERO'),tx).some(w=>w.includes('ศูนย์')));
assert.notEqual(warningSignature(r1,'warning'),warningSignature(r2,'warning'));
const external=[{zone:'N',p:'25%'},{zone:'S',p:'75%'}];assert.equal(recommendedAgg('p',external,{}),'avg');near(cvAggregate(external,{x:'zone',y:'p',type:'card',agg:'avg'}).total,.5);
globalThis.XLSX={utils:{decode_range:()=>({s:{r:0,c:0},e:{r:2,c:1}}),encode_cell:({r,c})=>String.fromCharCode(65+c)+(r+1)}};
const sheet={'!ref':'A1:B3',A1:{v:'Metric'},B1:{v:'Count'},A2:{t:'n',v:.3,z:'0%'},A3:{t:'n',v:.5,z:'0.0%'},B2:{t:'n',v:4,z:'0'},B3:{t:'n',v:6,z:'0'}};
equal(sheetPercentColumns(sheet,[{Metric:.3,Count:4},{Metric:.5,Count:6}]),['Metric']);
console.log('PASS: two schemas, ragged fields, percent values and Excel format, manual override, duplicate dimension, 100% zero denominator, per-chart filter, DAX, Canvas values');`
].join('\n'),ctx);
assert(!/\b(?:canStack100|validChartType)\b/.test(core+dax+read('canvas.js')));
assert(core.includes('seriesHint.hidden=!seriesMessage'));assert(core.includes('field("แยกตาม","series",[["","ไม่แยก"],...same(cols)])'));

