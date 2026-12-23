// Run without building or deploying: node tests/chart-tooltip.test.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'../frontend/js/core.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../frontend/css/layout.css'),'utf8');
const from=src.indexOf('function tooltipAxis('),to=src.indexOf('function percentTooltip(',from);
assert(from>=0&&to>from);
class Node{
  constructor(){this.style={};this.children=[];this.offsetWidth=130;this.offsetHeight=80}
  append(...children){this.children.push(...children)}
  replaceChildren(...children){this.children=children}
  setAttribute(){}
}
const body=new Node(),events={},plugins=[];
const Chart={Tooltip:{positioners:{average:()=>({x:30,y:40})}},defaults:{plugins:{tooltip:{}}},register:p=>plugins.push(p)};
const ctx=vm.createContext({assert,Chart,console,plugins,events,document:{body,documentElement:{clientWidth:1000,clientHeight:800}},el:(tag,p)=>Object.assign(new Node(),p),addEventListener:(type,fn)=>events[type]=fn});
vm.runInContext(src.slice(from,to)+`
const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const viewport={left:8,top:8,right:992,bottom:792},frame={left:100,top:100,right:500,bottom:400},plot={left:130,top:115,right:480,bottom:365},size={width:130,height:80};
eq(smartTooltipPosition({x:260,y:240},size,plot,frame,viewport),{left:276,top:148});
eq(smartTooltipPosition({x:470,y:355},size,plot,frame,viewport),{left:324,top:263});
eq(smartTooltipPosition({x:140,y:120},size,plot,frame,viewport),{left:156,top:132});
// Small chart: fallback to the viewport rather than covering the pointed location.
const p=smartTooltipPosition({x:960,y:760},size,{left:950,top:750,right:970,bottom:770},{left:940,top:740,right:980,bottom:780},viewport);
assert(p.left+size.width<=944);assert(p.top+size.height<=748);
const narrow={left:8,top:8,right:142,bottom:92},q=smartTooltipPosition({x:70,y:55},size,narrow,narrow,narrow);
assert(q.left>=8&&q.left+size.width<=142&&q.top>=8&&q.top+size.height<=92);
assert.equal(Chart.defaults.plugins.tooltip.enabled,false);
assert.equal(Chart.defaults.plugins.tooltip.position,'biCursor');
eq(Chart.Tooltip.positioners.biCursor([{}],{x:77,y:88}),{x:77,y:88});
eq(Chart.Tooltip.positioners.biCursor([{}],null),{x:30,y:40});
assert.equal(Chart.Tooltip.positioners.biCursor([],{x:5,y:5}),false);
// A CSS-scaled Canvas chart: mouse and dimensions must map to viewport pixels.
const chart={width:800,height:600,canvas:{isConnected:true,getBoundingClientRect:()=>({...frame,width:400,height:300})},chartArea:{left:60,top:30,right:760,bottom:530}};
const tip={opacity:1,caretX:740,caretY:510,title:['Surat Thani'],body:[{before:[],lines:['Sales: 1,000'],after:[]}],afterBody:['Rank 1'],footer:['Total'],labelColors:[{backgroundColor:'#118dff'}],options:{displayColors:true}};
externalChartTooltip({chart,tooltip:tip});
assert.equal(biTipOwner,chart);assert.equal(biTipNode.hidden,false);assert.equal(biTipNode.style.left,'324px');assert.equal(biTipNode.style.top,'263px');
assert(biTipNode.children.some(row=>row.children.some(n=>n.textContent==='Rank 1')));
assert(biTipNode.children.some(row=>row.children.some(n=>n.textContent==='Total')));
const alternate={...chart};externalChartTooltip({chart:alternate,tooltip:tip});assert.equal(biTipOwner,alternate);
hideChartTooltip(chart);assert.equal(biTipNode.hidden,false);
plugins[0].afterDestroy(alternate);assert.equal(biTipNode.hidden,true);
externalChartTooltip({chart,tooltip:tip});events.scroll();assert.equal(biTipNode.hidden,true);
externalChartTooltip({chart,tooltip:tip});plugins[0].afterEvent(chart,{event:{type:'mouseout'}});assert.equal(biTipNode.hidden,true);
externalChartTooltip({chart,tooltip:{...tip,opacity:0}});assert.equal(biTipNode.hidden,true);
console.log('PASS: cursor offset, smart flip, viewport fallback, scaled Canvas, content retention, independent tooltip ownership and cleanup');
`,ctx);
assert(/\.bi-chart-tooltip\{[^}]*pointer-events:none!important/.test(css));
