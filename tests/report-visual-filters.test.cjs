const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'../frontend/js',f),'utf8');
const core=read('core.js'),dax=read('model-dax.js'),extra=read('canvas-extra.js');
const section=(src,a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i,a);return src.slice(i,j)};
const nodes=new Map();
function node(tag){return {tag,value:'',children:[],append(...kids){this.children.push(...kids)},replaceChildren(...kids){this.children=kids}}}
const document={createElement:node,getElementById(id){if(!nodes.has(id))nodes.set(id,node(id));return nodes.get(id)}};
const ctx=vm.createContext({console,assert,document,crypto:require('node:crypto').webcrypto});
vm.runInContext([
section(core,'const $=','const db='),
section(core,'let reportFilterKey=','const presenting='),
section(core,'const bucket=','function renderChartSummary('),
section(core,'function chartPointFilter(','function draw('),
section(dax,'let model=','function applyCols('),
section(dax,'const HB=','function refLines('),
section(extra,'function cvSourceContext(','async function cvImportFiles('),
`const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
raw=[{province:'North',product:'one',sales:10},{province:'North',product:'two',sales:20},{province:'South',product:'one',sales:30}];cols=schemaColumns(raw);current='sales.csv';
const a={x:'province',y:'sales',agg:'sum',type:'bar'},b={x:'product',y:'sales',agg:'sum',type:'bar'};specs=[a,b];reconcileChartConfigs();
const painted=[];chartViews.set(a.chartId,{config:a,paint(){painted.push('a')}});chartViews.set(b.chartId,{config:b,paint(){painted.push('b')}});
buildFilters(true);
const checkbox=(col,value)=>{const box=$('filters').children.find(n=>n.children[0].textContent.startsWith(col));return box.children[2].children.find(n=>n.children[1]===value).children[0]};
const north=checkbox('province','North');north.checked=true;north.onchange();
eq(painted,['a']);eq(data(a).map(r=>r.sales),[10,20]);eq(data(b).map(r=>r.sales),[10,20,30]);eq(data().map(r=>r.sales),[10,20]);
selectedChartId=b.chartId;buildFilters();assert.equal(checkbox('province','North').checked,false);north.checked=false;north.onchange();eq(painted,['a']);
const south=checkbox('province','South');south.checked=true;south.onchange();eq(painted,['a','b']);eq(data(b).map(r=>r.sales),[30]);eq(data(a).map(r=>r.sales),[10,20]);
visualFilters(b).search='one';$('search').value='one';eq(data(a).map(r=>r.sales),[10,20]);eq(data().map(r=>r.sales),[30]);
b.canvasFilters={search:'',fields:[]};buildFilters(true);eq(data(b).map(r=>r.sales),[10,20,30]);eq(data(a).map(r=>r.sales),[10,20]);
selectedChartId=a.chartId;buildFilters();assert.equal(checkbox('province','North').checked,true);
assert.equal(newReportConfig(a).canvasFilters,undefined);
const old={name:'legacy.csv',rows:raw,specs:[{x:'province',y:'sales'},{x:'product',y:'sales'}],filters:{province:{set:['North']}},search:'one'};
const fixed=normalizeReportRecord(old);assert.equal(fixed.filterScope,'visual');eq(fixed.filters,{});eq(fixed.specs[0].canvasFilters.fields[0].values,['North']);assert.equal(fixed.specs[1].canvasFilters,undefined);
const context=cvSourceContext({file:'legacy.csv',report:true},[fixed]);eq(data(fixed.specs[0],context).map(r=>r.sales),[10]);eq(data(fixed.specs[1],context).map(r=>r.sales),[10,20,30]);
const other={name:'other.csv',rows:[{province:'South',sales:99}],specs:[{x:'province',y:'sales'}],filterScope:'visual',filters:{province:{set:['North']}}};
const otherCtx=cvSourceContext({file:'other.csv',report:true},[fixed,other]);eq(data(other.specs[0],otherCtx).map(r=>r.sales),[99]);
a.pointFilter={x:'province',values:['South']};eq(data(a),[]);eq(data(b).map(r=>r.sales),[10,20,30]);
console.log('PASS: panel controls select individual visuals, stale events ignored, search, clear, migration, file isolation and point filters');`
].join('\n'),ctx);
