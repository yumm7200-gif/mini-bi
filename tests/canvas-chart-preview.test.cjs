// Visual draft filters persist only on the visual being edited.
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
const sample=[{region:'North',shop:'one',sales:10,date:'2026-01-01'},{region:'North',shop:'two',sales:20,date:'2026-02-01'},{region:'South',shop:'one',sales:30,date:'2026-03-01'}];
const records=[{name:'a.xlsx',rows:sample,model:{m:{total:'SUM([sales])',all:'CALCULATE(SUM([sales]),ALL([region]))'}},filters:{region:{set:['North'],min:'',max:''}}}];
const spec={x:'shop',y:'sales',agg:'sum',type:'bar',src:{file:'a.xlsx',table:'',report:true}},source=cvSourceContext(spec.src,records),draft=cloneChartConfig(spec);
draft.canvasFilters={search:'',fields:[{column:'sales',values:[],min:'15',max:''}]};
eq(data(draft,source).map(r=>r.sales),[20]);eq(data(spec,source).map(r=>r.sales),[10,20]);assert.equal(spec.canvasFilters,undefined);
draft.canvasFilters.fields.push({column:'region',values:['South'],min:'',max:''});eq(data(draft,source),[]);
draft.src.report=false;const independent=cvSourceContext(draft.src,records);eq(data(draft,independent).map(r=>r.sales),[30]);
draft.canvasFilters.fields=[{column:'date',values:[],min:'2026-02-01',max:'2026-03-01'}];eq(data(draft,independent).map(r=>r.sales),[20,30]);
draft.canvasFilters.search='one';eq(data(draft,independent).map(r=>r.sales),[30]);
draft.canvasFilters.search='';draft.canvasFilters.fields=[{column:'region',values:['North'],min:'',max:''}];draft.y='all';
assert.equal(calc(data(draft,independent),draft,undefined,independent),60);
const committed=cloneChartConfig(draft);draft.canvasFilters.fields[0].values.push('South');eq(committed.canvasFilters.fields[0].values,['North']);assert.equal(spec.canvasFilters,undefined);
console.log('PASS: chart draft copy, composable Report and visual filters, dates, search, DAX removal, per-chart isolation and saved copy');`
].join('\n'),ctx);
assert(canvas.includes('boardMode="shared"'));assert(dax.indexOf('["canvasview","Canvas view"')>dax.indexOf('["dataview","Table view"'));assert(dax.indexOf('["canvasview","Canvas view"')<dax.indexOf('["modelview","Model view"'));assert(canvas.includes('openChartPreview({...cvDefaults'));assert(canvas.includes('const saved=cloneChartConfig(draft)'));
