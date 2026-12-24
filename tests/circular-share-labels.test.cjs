const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../frontend/js/core.js'),'utf8');
const section=(a,b)=>{const i=core.indexOf(a),j=core.indexOf(b,i+1);assert(i>=0&&j>i);return core.slice(i,j)};
const ctx=vm.createContext({console,assert});
vm.runInContext(section('const sumFinite=','const num=')+section('const circularShareTypes=','if(typeof Chart!=="undefined")Chart.register(circularSharePlugin)')+section('function percentTooltip(','// Summarize')+`
const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
eq(circularShares([1,2,3]).map(circularShareText),['16.7%','33.3%','50.0%']);
eq(circularShares([1,2,3],i=>i!==1).map(circularShareText),['25.0%','','75.0%']);
eq(circularShares([0,0]),[null,null]);eq(circularShares([10,-1]),[null,null]);eq(circularShares([10,null,0]).map(circularShareText),['100.0%','','0.0%']);
const drawn=[],Chart={defaults:{font:{family:'sans-serif'}}},g={save(){},restore(){},measureText(t){return {width:t.length*6}},strokeText(){},fillText(t){drawn.push(t)}},arc=(a,b)=>({getProps(){return {x:150,y:150,startAngle:a,endAngle:b,innerRadius:30,outerRadius:115}}});
let hidden=new Set();const chart={config:{type:'doughnut'},width:300,height:300,ctx:g,data:{datasets:[{data:[25,75]}]},getDataVisibility:i=>!hidden.has(i),isDatasetVisible:()=>true,getDatasetMeta:()=>({data:[arc(0,Math.PI/2),arc(Math.PI/2,Math.PI*2)]})};
circularSharePlugin.afterDatasetsDraw(chart);eq(drawn,['25.0%','75.0%']);drawn.length=0;hidden.add(0);circularSharePlugin.afterDatasetsDraw(chart);eq(drawn,['100.0%']);drawn.length=0;chart.config.type='bar';circularSharePlugin.afterDatasetsDraw(chart);eq(drawn,[]);
chart.config.type='polarArea';hidden.clear();const isRatioMetric=()=>false,raw=[],model={};const tooltip=percentTooltip('actual',[],{type:'polarArea'});assert.equal(tooltip.callbacks.afterLabel({chart,datasetIndex:0,dataIndex:1}),'ส่วนแบ่ง 75.0%');
chart.data.datasets[0].data=[0.1,99.9];chart.getDatasetMeta=()=>({data:[arc(0,.006),arc(.006,2*Math.PI)]});drawn.length=0;circularSharePlugin.afterDatasetsDraw(chart);eq(drawn,['99.9%']);assert.equal(tooltip.callbacks.afterLabel({chart,datasetIndex:0,dataIndex:0}),'ส่วนแบ่ง 0.1%');
console.log('PASS: one decimal circular labels, visible denominator, zero/negative, small segments via tooltip, type isolation');
`,ctx);
