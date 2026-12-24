// Report-only visual order; Canvas KPI metric indices must remain unchanged.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../frontend/js/core.js'),'utf8');
const start=core.indexOf('function renderChartSummary('),end=core.indexOf('const snapshot=',start);assert(start>=0&&end>start);
let cards=[];const ctx=vm.createContext({assert,$:()=>({replaceChildren:(...v)=>{cards=v}}),el:(tag,props)=>({tag,...props,children:[],append(...v){this.children.push(...v)}}),valueFormat:String,ratioFormat:v=>(v*100)+'%'});
vm.runInContext(core.slice(start,end)+`const summary=[{label:'groups',value:4},{label:'aggregate',value:200},{label:'min',value:10},{label:'max',value:100}];renderChartSummary(summary);assert.equal(summary[1].label,'aggregate');`,ctx);
assert.deepEqual(cards.map(c=>c.children[0].textContent),['groups','min','max','aggregate']);assert.equal(cards[3].children[1].textContent,'200');
vm.runInContext('renderChartSummary(null)',ctx);assert.equal(cards.length,0);
console.log('PASS: Report KPI order only, aggregate still index 1 for Canvas');