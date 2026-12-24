const assert=require("node:assert/strict"),fs=require("node:fs"),test=require("node:test");
const S=require("../frontend/js/slicer.js"),{validPrivate,publicSnapshot,filterPage}=require("../api/slicer-share.js");
const source={file:"sales.csv",table:""},other={file:"other.csv",table:""},rows=[{province:"A",category:"X",sales:100,day:"2024-01-01"},{province:"B",category:"X",sales:30,day:"2024-02-01"},{province:"A",category:"Y",sales:50,day:"2024-03-01"}];
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)?v:"",num=v=>v===""||v==null?NaN:Number(v);
const make=(id,column,patch={})=>S.normalize({id,source,column,...patch});
const province=make("s1","province",{values:["A"]}),category=make("s2","category",{values:["X"]}),range=make("s3","sales",{kind:"number",mode:"range",min:"40",max:"100"}),time=make("s4","day",{kind:"date",mode:"range",min:"2024-02-01",max:"2024-03-01"});
const select=(states,src=source)=>rows.filter(r=>S.filters(states,src,Object.keys(rows[0]),date,num).every(([,f])=>f(r)));
test("OR within Slicer, AND across Slicers and chart filter; file and table isolation",()=>{
 assert.deepEqual(select([province,category]),[rows[0]]);assert.deepEqual(select([province,range]),[rows[0],rows[2]]);
 assert.deepEqual(select([province,time]),[rows[2]]);assert.deepEqual(select([province],other),rows);
 assert.deepEqual(select([province],{file:source.file,table:"other"}),rows);
 assert.deepEqual(select([{...province,values:[]}]),[]);assert.deepEqual(select([S.reset(province)]),rows);
 assert.deepEqual(select([{...province,values:["A","B"]}]).filter(r=>r.sales>50),[rows[0]]);
 assert.equal(S.kindOf(rows,"day",date,num),"date");assert.equal(S.kindOf(rows,"sales",date,num),"number");
 assert.deepEqual(S.options(rows,range,date,num),{min:30,max:100});assert.deepEqual(S.options(rows,province,date,num),{values:["A","B"]});
});
const slicers=[{id:"s1",t:"slicer",slicer:province,options:{values:["A","B"]}},{id:"s2",t:"slicer",slicer:category,options:{values:["X","Y"]}}];
const chart={id:"chart",t:"chart",chart:{type:"bar",metric:"ยอดขาย",plot:{}}},kpi={id:"kpi",t:"kpi",kpi:{metric:"aggregate"}},table={id:"table",t:"chart",chart:{type:"rawtable",headers:["province","sales"]}},otherChart={id:"unconnected",t:"chart",chart:{type:"bar",plot:{}}};
const projected=rows.map(r=>[[r.province,r.category],r.category,null,r.sales,null,null]);
const base={agg:"sum",type:"bar",sort:"value",metric:"ยอดขาย",ratio:false};
const doc={version:1,size:[1280,720],pages:[{items:[...slicers,chart,kpi,table,otherChart]},{items:[{...chart,id:"next"}]}],slicerPrivate:[[
 {id:"chart",kind:"chart",linked:true,slicerIds:["s1","s2"],spec:base,rows:projected},
 {id:"kpi",kind:"kpi",slicerIds:["s1","s2"],spec:base,rows:projected},
 {id:"table",kind:"chart",slicerIds:["s1","s2"],spec:{type:"rawtable",agg:"count",rows:1,page:0},rows:rows.map(r=>[[r.province,r.category],null,null,null,null,[r.province,String(r.sales)]])}
],[]]};
test("private share calculations, AND, empty, reset, raw table paging, isolation, no private projection returned",()=>{
 assert(validPrivate(doc));assert(!Object.hasOwn(publicSnapshot(doc),"slicerPrivate"));
 let result=filterPage(doc,0,{s1:{values:["A"]},s2:{values:["X"]}});
 assert.deepEqual(result.map(x=>x.id),["chart","kpi","table"]);assert.deepEqual(result[0].chart.plot.sets[0].data,[100]);assert.equal(result[1].kpi.value.value,100);assert.deepEqual(result[2].chart.table,[["A","100"]]);
 result=filterPage(doc,0,{s1:{values:null},s2:{values:null}});assert.deepEqual(result[0].chart.plot.sets[0].data,[130,50]);assert.equal(result[1].kpi.value.value,180);assert.equal(result[2].chart.table.length,1);assert.equal(result[0].chart.summaries[0][1].value,130);
 result=filterPage(doc,0,{s1:{values:[]},s2:{values:null}});assert.deepEqual(result[0].chart.plot.labels,[]);assert.equal(result[1].kpi.value.value,null);assert.deepEqual(result[2].chart.table,[]);
 assert.deepEqual(filterPage(doc,1,{}),[]);assert.throws(()=>filterPage(doc,0,{s1:{values:["forged"]}}));assert.throws(()=>filterPage(doc,0,{bad:{values:null}}));
});
test("ratio and split use filtered row values, not averages of averages",()=>{
 const d=structuredClone(doc);d.slicerPrivate[0][0].spec={...base,agg:"ratio",split:true,ratio:true,type:"stackcol100"};
 d.slicerPrivate[0][0].rows=[[["A","X"],"X","one",20,100,null],[["A","X"],"X","one",10,10,null],[["A","X"],"X","two",10,100,null]];
 const result=filterPage(d,0,{s1:{values:["A"]},s2:{values:["X"]}})[0].chart.plot;
 assert.equal(result.actual[0].data[0],30/110);assert.equal(result.actual[1].data[0],.1);assert(Math.abs(result.sets[0].data[0]+result.sets[1].data[0]-100)<1e-9);
});
