const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const core=fs.readFileSync(__dirname+'/../frontend/js/core.js','utf8'),md=fs.readFileSync(__dirname+'/../frontend/js/model-dax.js','utf8');
const slice=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));
const ctx=vm.createContext({assert,console});
vm.runInContext([
'let raw=[],cols=[],filters={},cross=new Map(),specs=[];const elements={dedupe:{checked:false},search:{value:""}};const $=id=>elements[id];let draws=0;function draw(){draws++}',
slice(core,'/* Stable, independent chart configs','const blank='),
 slice(core,'const blank=','function suggest()'),
slice(core,'const base=','const presenting='),
slice(md,'let model=','function applyCols()'),
slice(md,'const HB=','function refLines('),
slice(core,'const bucket=','const snapshot='),
slice(core,'function crossFilter(','function draw()'),
`const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
let tests=0;const check=(a,b)=>{eq(a,b);tests++};
raw=[{Cat:"B",Amt:10,Date:"01/01/2569",Region:"X"},{Cat:"A",Amt:"1,200.50",Date:"2026-01-02",Region:"X"},{Cat:"A",Amt:-200.5,Date:"2026-01-03",Region:"Y"},{Cat:"C",Amt:null,Date:"2026-01-04",Region:"Y"},{Cat:"C",Amt:"ผิด",Date:"2026-01-05",Region:"X"},{Cat:"B",Amt:0,Date:"2026-01-06",Region:"Y"}];cols=Object.keys(raw[0]);
const spec={x:"Cat",y:"Amt",agg:"sum",type:"bar"};
for(const [v,n] of [["1,200.50",1200.5],["(฿ 120.50)",-120.5],["-2.5",-2.5],[".5",.5],["1e3",1000],["0",0]])check(num(v),n);
for(const v of [null,undefined,"",true,false,"1,2","1 2","Infinity","12%","N/A",Infinity])check(Number.isNaN(num(v)),true);
check(sumFinite([1e16,1,-1e16]),1);check(day("29/02/2567"),"2024-02-29");check(day("29/02/2568"),"");check(day("31/04/2025"),"");check(day("2026-01-01garbage"),"");
check(calc(raw,spec),1010);check(calc(raw,{...spec,agg:"avg"}),252.5);check(calc(raw,{...spec,agg:"min"}),-200.5);check(calc(raw,{...spec,agg:"max"}),1200.5);check(calc(raw,{...spec,agg:"count"}),6);check(calc(raw,{...spec,agg:"countd"}),5);check(calc([],{...spec,agg:"sum"}),null);check(calc([],{...spec,agg:"count"}),0);
check(group(data(),{...spec,sort:"valueAsc"})[0],["B","A","C"]);check(group(data(),{...spec,sort:"value"})[0],["A","B","C"]);check(group(data(),{...spec,sort:"valueAsc"})[1][0].data,[10,1000,null]);
check(group(data(),{...spec,sort:"none"})[0],["B","A","C"]);check(group(data(),{...spec,sort:"x"})[0],["A","B","C"]);
filters.Region={set:new Set(["X"]),min:"",max:""};check(data().length,3);check(calc(data(),spec),1210.5);
crossFilter(spec,"A");check(data().length,1);check(calc(data(),spec),1200.5);check([...filters.Region.set],["X"]);crossFilter(spec,"A");check(data().length,3);
filters.Cat={set:new Set(["A"]),min:"",max:""};crossFilter(spec,"B");check(data().length,0);cross.clear();check(data().length,1);check([...filters.Cat.set],["A"]);filters={};
filters.Amt={set:new Set(),min:"0",max:"10"};check(data().map(r=>r.Amt),[10,0]);filters.Amt.min="11";check(data().length,0);filters={};
filters.Date={set:new Set(),min:"2026-01-02",max:"2026-01-04"};check(data().length,3);filters={};elements.search.value="ผิด";check(data().length,1);elements.search.value="";
raw.push({...raw[0]});elements.dedupe.checked=true;check(data().length,6);elements.dedupe.checked=false;check(data().length,7);raw.pop();
const g=group(data(),{...spec,series:"Region",type:"stackcol",sort:"valueAsc"});check(g[0],["B","A","C"]);check(g[1].map(x=>x.data),[[10,1200.5,null],[0,-200.5,null]]);
const empty=group([],{...spec,series:"Region",type:"stackcol"});check(empty[0],[]);check(empty[1].length,1);
const percent=[{data:[20,0,-10,null]},{data:[30,0,30,null]}];norm100({type:"stackcol100"},[1,2,3,4],percent);check(percent.map(s=>s.data),[[40,null,-25,null],[60,null,75,null]]);
const many=Array.from({length:15},(_,i)=>({Cat:"A",Amt:i+1,Region:"S"+i}));raw=many;cols=Object.keys(raw[0]);const mg=group(data(),{...spec,series:"Region",type:"stackcol"});check(mg[1].length,12);check(sumFinite(mg[1].map(s=>s.data[0])),120);
raw=[{Cat:"A",Amt:1,Date:"01/01/2569"},{Cat:"A",Amt:2,Date:"2026-01-01"},{Cat:"A",Amt:3,Date:"2026-01-02"}];cols=Object.keys(raw[0]);check(group(data(),{...spec,x:"Date",bucket:"day"})[1][0].data,[3,3]);check(group(data(),{...spec,x:"Date",bucket:"month"})[1][0].data,[6]);
model.m.Total="SUM([Amt])";model.m.Average="AVERAGE([Amt])";model.m.Ratio="DIVIDE([Total], CALCULATE([Total], ALL([Date])))";
check(evalM("Total",flt(),data()),6);check(evalM("Average",flt(),data()),2);check(group(data(),{...spec,x:"Date",bucket:"day",y:"Total"})[1][0].data,[3,3]);check(group(data(),{...spec,x:"Date",bucket:"day",y:"Ratio"})[1][0].data,[0.5,0.5]);
model.m.N="COUNT([Amt])";check(evalM("N",[],[]),0);
raw=[{Amt:1,Cat:"X"},{Amt:2,Cat:"X"},{Amt:3,Cat:"Y"}];cols=Object.keys(raw[0]);filters.Cat={set:new Set(["X"]),min:"",max:""};model.m.Pct="DIVIDE([Total], CALCULATE([Total], ALL([Cat])))";check(evalM("Pct",flt(),data()),0.5);filters={};
for(let n=1;n<=50;n++){raw=Array.from({length:n},(_,i)=>({Cat:"C"+(i%5),Amt:(i*37%101)-50}));cols=["Cat","Amt"];const result=group(data(),{...spec,sort:"valueAsc"});let expected={};for(const r of raw)expected[r.Cat]=(expected[r.Cat]||0)+r.Amt;const sorted=Object.entries(expected).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0]));check(result[0],sorted.map(x=>x[0]));check(result[1][0].data,sorted.map(x=>x[1]));}

const approx=(a,b)=>{assert(Math.abs(a-b)<1e-9, a+" != "+b);tests++};
raw=[{Cat:"A",Amt:100,Region:"X"},{Cat:"B",Amt:200,Region:"X"},{Cat:"C",Amt:700,Region:"Y"},{Cat:"D",Amt:null,Region:"Y"}];cols=Object.keys(raw[0]);filters={};cross.clear();
const view=(mode,opts={})=>displayData(data(),{...spec,displayMode:mode,...opts});
check(view("actual").sets[0].data,[100,200,700,null]);
check(view("total").sets[0].data,[10,20,70,null]);check(view("total").actual[0].data,[100,200,700,null]);
check(view("max").sets[0].data.map(v=>v===null?null:Math.round(v*100)/100),[14.29,28.57,100,null]);
check(view("total",{sort:"value"}).labels,["C","B","A","D"]);check(view("total",{sort:"valueAsc"}).labels,["A","B","C","D"]);
filters.Region={set:new Set(["X"]),min:"",max:""};const filtered=view("total");approx(filtered.sets[0].data[0],100/3);approx(filtered.sets[0].data[1],200/3);check(filtered.labels,["A","B"]);check(view("max").sets[0].data,[50,100]);filters={};
check(canStack100({...spec,series:"Region"}),true);check(canStack100({...spec,series:"Cat"}),false);check(canStack100(spec),false);
check(validChartType({...spec,type:"stackcol100"}),"bar");check(validChartType({...spec,type:"stackbar100"}),"hbar");check(validChartType({...spec,type:"stackcol100",series:"Region"}),"stackcol100");
check(displayMode({...spec,type:"stackcol100",displayMode:"total"}),"stack100");check(targetKey({...spec,displayMode:"max"}),"targetMax");check(targetKey(spec),"target");
raw=[{Cat:"A",Amt:10,Region:"X"},{Cat:"A",Amt:30,Region:"Y"},{Cat:"B",Amt:20,Region:"X"},{Cat:"B",Amt:40,Region:"Y"}];cols=Object.keys(raw[0]);
check(view("total",{series:"Region",type:"stackcol"}).sets.map(g=>g.data),[[10,20],[30,40]]);
check(view("max",{series:"Region",type:"stackcol"}).sets.map(g=>g.data),[[25,50],[75,100]]);
const stacked=view("actual",{series:"Region",type:"stackcol100"});check(stacked.mode,"stack100");approx(stacked.sets[0].data[0],25);approx(stacked.sets[1].data[0],75);approx(stacked.sets[0].data[1]+stacked.sets[1].data[1],100);
filters.Region={set:new Set(["X"]),min:"",max:""};const one=view("actual",{series:"Region",type:"stackcol100"});check(one.sets[0].data,[100,100]);check(one.warning.includes("เพียงกลุ่มเดียว"),true);check(canStack100({...spec,series:"Region"}),true);filters={};
check(view("total",{agg:"min"}).sets[0].data.map(Math.round),[33,67]);check(view("total",{agg:"avg"}).sets[0].data,[40,60]);check(view("total",{agg:"count"}).sets[0].data,[50,50]);
raw=[{Cat:"A",Amt:10},{Cat:"B",Amt:-10},{Cat:"C",Amt:null}];cols=["Cat","Amt"];const zero=view("total");check(zero.sets[0].data,[null,null,null]);check(zero.warning.includes("ศูนย์"),true);
raw=[{Cat:"A",Amt:-10},{Cat:"B",Amt:-20}];const negative=view("total",{sort:"valueAsc"});check(negative.labels,["A","B"]);approx(negative.sets[0].data[0],100/3);check(view("max").sets[0].data,[null,null]);check(view("max").warning.includes("มากกว่าศูนย์"),true);
raw=[{Cat:"A",Amt:0},{Cat:"B",Amt:null}];check(view("max").sets[0].data,[null,null]);check(view("total").sets[0].data,[null,null]);
raw=[];check(view("total").sets[0].data,[]);check(view("total").warning.length>0,true);
check(chartScales({type:"hbar"},"total").x.ticks.callback(25),"25%");check(chartScales({type:"bar"},"max").y.ticks.callback(100),"100%");check(chartScales({type:"radar"},"total").r.ticks.callback(50),"50%");check(chartScales({type:"pie"},"total"),{});
const tooltip=percentTooltip("total",[{data:[200]}]);check(tooltip.callbacks.label({datasetIndex:0,dataIndex:0,dataset:{label:"ยอด"},raw:20}),"ยอด: 20% (ค่าจริง 200)");
check(percentTooltip("actual",[]),{});


raw=[{Cat:"A",Sales:100,Cost:60},{Cat:"A",Sales:200,Cost:80},{Cat:"B",Sales:700,Cost:250},{Cat:"C",Sales:null,Cost:null}];cols=Object.keys(raw[0]);filters={};cross.clear();
const cost={x:"Cat",y:"Cost",agg:"sum",type:"bar"},sales={...cost,y:"Sales"};
const summarize=s=>chartSummary(data(),s,displayData(data(),s));
let k=summarize(cost);check(k.length,4);check(k.map(x=>x.value),[3,390,140,250]);check(k[1].label,"ผลรวม Cost");check(k[2].detail,"A");check(k[3].detail,"B");
check(summarize(sales).map(x=>x.value),[3,1000,300,700]);
check(summarize({...cost,agg:"avg"}).map(x=>x.value),[3,130,70,250]); // overall average is weighted by source rows
check(summarize({...cost,agg:"min"}).map(x=>x.value),[3,60,60,250]);
check(summarize({...cost,agg:"max"}).map(x=>x.value),[3,250,80,250]);
check(summarize({...cost,agg:"count"}).map(x=>x.value),[3,4,1,2]);
check(summarize({...cost,agg:"countd"}).map(x=>x.value),[3,3,0,2]);
filters.Cat={set:new Set(["A"]),min:"",max:""};check(summarize(cost).map(x=>x.value),[1,140,140,140]);check(summarize(cost)[0].detail,"จาก 2 แถวหลังกรอง");filters={};
const percentK=summarize({...cost,displayMode:"total"});check(percentK[1].value,390);check(percentK[2].percent,true);approx(percentK[2].value,140/390*100);approx(percentK[3].value,250/390*100);
const maxK=summarize({...cost,displayMode:"max"});check(maxK[3].value,100);check(maxK[3].percent,true);
model.m.CostRatio="DIVIDE(SUM([Cost]),SUM([Sales]))";const daxK=summarize({...cost,y:"CostRatio"});check(daxK[1].label,"CostRatio");approx(daxK[1].value,0.39);
filters.Cat={set:new Set(["MISSING"]),min:"",max:""};check(summarize(cost).map(x=>x.value),[0,null,null,null]);filters={};
let hidden=displayData(data(),cost);hidden.sets=hidden.sets.map(g=>({...g,data:g.data.map(()=>null)}));check(chartSummary(data(),cost,hidden).map(x=>x.value),[3,390,null,null]);
raw=[{Cat:"A",Cost:0},{Cat:"B",Cost:-10}];cols=["Cat","Cost"];check(summarize(cost).map(x=>x.value),[2,-10,-10,0]);


const repeated={x:"Cat",y:"Sales",agg:"sum",pos:{x:1,y:2},extras:{style:{color:"blue"}}};
specs=[repeated,repeated,{x:"Cat",y:"Cost",agg:"sum",chartId:"duplicate"},{x:"Cat",y:"Sales",agg:"avg",chartId:"duplicate"}];selectedChartId="duplicate";reconcileChartConfigs();
check(chartConfigs.size,4);check(new Set(specs.map(s=>s.chartId)).size,4);check(specs[0]===specs[1],false);check(specs[0].extras===specs[1].extras,false);check(selectedChartId,"duplicate");
specs[1].extras.style.color="red";check(specs[0].extras.style.color,"blue");
const originalId=specs[0].chartId,copy=newReportConfig(specs[0]);check(copy.chartId!==originalId,true);check(copy.pos,undefined);check(copy.extras===specs[0].extras,false);copy.extras.style.color="green";check(specs[0].extras.style.color,"blue");
specs.push(copy);selectedChartId=copy.chartId;reconcileChartConfigs();check(selectedChartId,copy.chartId);check(chartConfigs.get(copy.chartId)===copy,true);
const dummy={};chartViews.set(copy.chartId,{card:dummy,config:copy});check(isActiveChart(dummy,copy),true);selectedChartId=originalId;check(isActiveChart(dummy,copy),false);check(isCurrentChart(dummy,copy),true);
const prev=JSON.stringify(specs);cross.set("Cat",["A"]);cross.clear();check(JSON.stringify(specs),prev);
const idx=specs.findIndex(s=>s.chartId===copy.chartId);specs.splice(idx,1);reconcileChartConfigs();check(chartConfigs.has(copy.chartId),false);check(isCurrentChart(dummy,copy),false);check(selectedChartId,originalId);
const stable=specs.map(s=>s.chartId);reconcileChartConfigs();check(specs.map(s=>s.chartId),stable);

console.log("PASS",tests,"assertions");
`].join('\n'),ctx);
