const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const canvas=fs.readFileSync('frontend/js/canvas.js','utf8'),viewer=fs.readFileSync('frontend/js/share-view.js','utf8'),html=fs.readFileSync('frontend/view.html','utf8');
const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i);return s.slice(i,j)};
vm.runInNewContext(`
const cv={size:[1280,720],bg:'#fff',cur:0,pages:[{items:[{id:'chart',t:'chart',x:0,y:0,w:100,h:100,spec:{chartId:'chart1',type:'bar',x:'area',y:'sales',src:{file:'x.csv'},agg:'sum'}},{id:'hidden',t:'text',text:'PRIVATE HIDDEN VALUE',hide:true},{id:'table',t:'chart',spec:{type:'rawtable',src:{file:'x.csv'},rows:1,page:0}}]}]};
const sourceContext=()=>({rows:[{area:'North',sales:42,privateField:'DISPLAYED TABLE ROW'},{area:'South',sales:10,privateField:'UNSHARED ROW'}],cols:['area','sales','privateField'],model:{m:{}}});
const raw=[],model={},cols=[],sourceName=()=> 'x.csv',autoName=()=> 'title',metricLabel=()=> 'sales',isRatioMetric=()=>false,ratioFormat=String,valueFormat=String,cloneChartConfig=s=>JSON.parse(JSON.stringify(s)),data=(s,ctx)=>ctx.rows;
const displayData=()=>({labels:['North','South'],sets:[{name:null,data:[42,10]}],actual:[{name:null,data:[42,10]}],mode:'actual',warning:''}),refLines=()=>[],KPI_KEYS=[],chartConfigs=new Map();
${part(canvas,'function buildPresentationSnapshot(', 'function ui(){')}
const snap=buildPresentationSnapshot(),encoded=JSON.stringify(snap);assert(!encoded.includes('PRIVATE HIDDEN VALUE'));assert(!encoded.includes('UNSHARED ROW'));assert(encoded.includes('DISPLAYED TABLE ROW'));assert(!snap.pages[0].items[0].spec);assert.equal(snap.pages[0].items[0].chart.chartId,'chart1');
const filters=new Map([['a',1]]);
${part(viewer,'function filteredPlot(', 'const shares=')}
const plot={labels:['N','S'],sets:[{name:null,data:[80,20]}],actual:[{name:null,data:[40,10]}],mode:'total'};
assert.equal(filteredPlot({id:'a',chart:{plot}}).sets[0].data[0],100);assert.equal(filteredPlot({id:'b',chart:{plot}}).sets[0].data[1],20);
`,{assert});
assert(!html.includes('/js/cloud.js'));assert(!html.includes('/js/canvas.js'));assert(html.includes('id="sv-password-form" hidden'));assert(viewer.includes('credentials:"omit"'));assert(!viewer.includes('localStorage'));assert(viewer.includes('setInterval(checkLink,15000)'));
console.log('PASS: aggregated chart-only snapshot, hidden objects omitted, raw table only visible page, viewer filter isolated by chart and standalone gate');
