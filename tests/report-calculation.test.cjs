const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const core=fs.readFileSync(__dirname+'/../frontend/js/core.js','utf8'),md=fs.readFileSync(__dirname+'/../frontend/js/model-dax.js','utf8');
const slice=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));
const ctx=vm.createContext({assert,console});
vm.runInContext([
'let raw=[],cols=[],filters={},cross=new Map();const elements={dedupe:{checked:false},search:{value:""}};const $=id=>elements[id];let draws=0;function draw(){draws++}',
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
const percent=[{data:[20,0,-10,null]},{data:[30,0,30,null]}];norm100({type:"stackcol100"},[1,2,3,4],percent);check(percent.map(s=>s.data),[[40,0,-25,null],[60,0,75,null]]);
const many=Array.from({length:15},(_,i)=>({Cat:"A",Amt:i+1,Region:"S"+i}));raw=many;cols=Object.keys(raw[0]);const mg=group(data(),{...spec,series:"Region",type:"stackcol"});check(mg[1].length,12);check(sumFinite(mg[1].map(s=>s.data[0])),120);
raw=[{Cat:"A",Amt:1,Date:"01/01/2569"},{Cat:"A",Amt:2,Date:"2026-01-01"},{Cat:"A",Amt:3,Date:"2026-01-02"}];cols=Object.keys(raw[0]);check(group(data(),{...spec,x:"Date",bucket:"day"})[1][0].data,[3,3]);check(group(data(),{...spec,x:"Date",bucket:"month"})[1][0].data,[6]);
model.m.Total="SUM([Amt])";model.m.Average="AVERAGE([Amt])";model.m.Ratio="DIVIDE([Total], CALCULATE([Total], ALL([Date])))";
check(evalM("Total",flt(),data()),6);check(evalM("Average",flt(),data()),2);check(group(data(),{...spec,x:"Date",bucket:"day",y:"Total"})[1][0].data,[3,3]);check(group(data(),{...spec,x:"Date",bucket:"day",y:"Ratio"})[1][0].data,[0.5,0.5]);
model.m.N="COUNT([Amt])";check(evalM("N",[],[]),0);
raw=[{Amt:1,Cat:"X"},{Amt:2,Cat:"X"},{Amt:3,Cat:"Y"}];cols=Object.keys(raw[0]);filters.Cat={set:new Set(["X"]),min:"",max:""};model.m.Pct="DIVIDE([Total], CALCULATE([Total], ALL([Cat])))";check(evalM("Pct",flt(),data()),0.5);filters={};
for(let n=1;n<=50;n++){raw=Array.from({length:n},(_,i)=>({Cat:"C"+(i%5),Amt:(i*37%101)-50}));cols=["Cat","Amt"];const result=group(data(),{...spec,sort:"valueAsc"});let expected={};for(const r of raw)expected[r.Cat]=(expected[r.Cat]||0)+r.Amt;const sorted=Object.entries(expected).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0]));check(result[0],sorted.map(x=>x[0]));check(result[1][0].data,sorted.map(x=>x[1]));}
console.log("PASS",tests,"assertions");
`].join('\n'),ctx);
