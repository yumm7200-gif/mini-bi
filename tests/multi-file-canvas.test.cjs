// Node regression: different files, identical column names, local DAX and filters.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'../frontend/js',name),'utf8');
const core=read('core.js'),dax=read('model-dax.js'),extra=read('canvas-extra.js'),canvas=read('canvas.js');
const section=(src,a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start+1);assert(start>=0&&end>start,a);return src.slice(start,end)};
const ctx=vm.createContext({console,assert,document:{getElementById:id=>({search:{value:''},dedupe:{checked:false},uncross:{hidden:false}}[id])},crypto:require('node:crypto').webcrypto});
vm.runInContext([
section(core,'const $=','const db='),
section(core,'const base=','const presenting='),
section(core,'const bucket=','function renderChartSummary('),
section(core,'function chartPointFilter(','function draw('),
section(dax,'let model=','function applyCols('),
section(dax,'const HB=','function refLines('),
section(extra,'function cvSourceContext(','async function cvImportFiles('),
`const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
raw=[{category:'A',sales:999},{category:'B',sales:888}];cols=schemaColumns(raw);model={m:{total:'SUM([sales])'}};
const files=[
{name:'sales.csv',rows:[{category:'A',sales:10,region:'North'},{category:'B',sales:20,region:'South'},{category:'A',sales:5,region:'South'}],model:{m:{total:'SUM([sales])',share:'DIVIDE(SUM([sales]),CALCULATE(SUM([sales]),ALL([category])))'},t:{extra:[{item:'P',amount:7}]}},filters:{region:{set:['North'],min:'',max:''}}},
{name:'cost.xlsx',rows:[{category:'A',sales:100},{category:'B',sales:200}],model:{m:{total:'AVERAGE([sales])'}}}
];
const a=cvSourceContext({file:'sales.csv',table:'',report:true},files),b=cvSourceContext({file:'cost.xlsx',table:'',report:true},files),all=cvSourceContext({file:'sales.csv',table:''},files);
const spec={x:'category',y:'total',agg:'sum',type:'bar'},second={...spec};
assert.equal(chartSummary(data(spec,a),spec,displayData(data(spec,a),spec,a),a)[1].value,10);
assert.equal(chartSummary(data(second,b),second,displayData(data(second,b),second,b),b)[1].value,150);
assert.equal(chartSummary(data(spec,all),spec,displayData(data(spec,all),spec,all),all)[1].value,35);
toggleChartPoint(second,'B',b);eq(displayData(data(second,b),second,b).labels,['B']);eq(displayData(data(spec,all),spec,all).labels,['A','B']);assert.equal(second.pointFilter.values[0],'B');assert.equal(spec.pointFilter,undefined);
const m={...spec,y:'share'};const shares=displayData(data(m,all),m,all).sets[0].data;assert(Math.abs(shares[0]-15/35)<1e-9);assert(Math.abs(shares[1]-20/35)<1e-9);
const other=cvSourceContext({file:'sales.csv',table:'extra'},files);eq(other.cols,['item','amount']);assert.equal(calc(other.rows,{x:'item',y:'amount',agg:'sum'},undefined,other),7);assert.equal(cvSourceContext({file:'deleted.csv',table:''},files),null);
assert.equal(calc(raw,spec),1887);eq(cols,['category','sales']);assert.equal(model.m.total,'SUM([sales])');
console.log('PASS: isolated file schemas, same-name DAX measures, source filters, chart point filters, related tables and unchanged active Report');`
].join('\n'),ctx);
assert(canvas.includes('mini-bi-combined'));assert(canvas.includes('spec.src={file,table:"",report:true}'));assert(canvas.includes('reportCanvasSpec(s,file,type)'));assert(canvas.includes('const record={name,doc:JSON.parse(JSON.stringify(cv))}'));

