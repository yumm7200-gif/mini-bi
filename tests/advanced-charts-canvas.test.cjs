const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const A=require("../frontend/js/advanced-charts.js"),C=require("../frontend/js/canvas-tools.js");
const {validPrivate,filterPage,publicSnapshot}=require("../api/slicer-share.js");
test("six advanced chart types, proportional areas, negative waterfall, gauge over target",()=>{
 assert.equal(A.types.length,6);assert.deepEqual(A.waterfall([10,-4,null,8]),[[0,10],[10,6],null,[6,14]]);
 const tiles=A.tiles([10,20,30,0,-2],0,0,100,60);
 assert.equal(tiles.length,3);for(const t of tiles)assert(Math.abs(t.w*t.h/6000-t.v/60)<1e-9);
 assert.equal(A.gauge(120,100).percent,120);assert.deepEqual(A.gauge(120,100).segments,[100,0]);assert.equal(A.gauge(-5,100),null);assert.equal(A.gauge(5,0),null);
});
test("advanced visual configurations create native Chart.js types, preserve values and click category",()=>{
 global.Chart=class {constructor(canvas,config){this.canvas=canvas;this.config=config}};
 const plot={labels:["1","2","3"],sets:[{name:null,data:[10,20,30]}],actual:[{name:null,data:[10,20,30]}],mode:"actual",combo:{label:"จำนวน",values:[1,2,3],ratio:false,right:true},gaugeValue:60,gaugeTarget:80};
 const expected={combo:"bar",waterfall:"bar",treemap:"bar",gauge:"doughnut",funnel:"bar",scatter:"scatter"};
 for(const [type,native] of Object.entries(expected)){
   let selected;const cfg=A.draw({dataset:{}},{type},plot,{metric:"ยอดขาย",onPoint:i=>selected=i}).config;
   assert.equal(cfg.type,native);if(!["gauge","treemap"].includes(type)){cfg.options.onClick({},[{index:1}]);assert.equal(selected,1)}
   if(type==="combo"){assert.equal(cfg.data.datasets[1].yAxisID,"y1");assert.deepEqual(cfg.data.datasets[1].data,[1,2,3]);assert.equal(cfg.options.plugins.tooltip.callbacks.label({datasetIndex:1,dataIndex:2}),"จำนวน: 3")}
   if(type==="scatter")assert.deepEqual(cfg.data.datasets[0].data,[{x:1,y:10},{x:2,y:20},{x:3,y:30}]);
 }
 assert.deepEqual(A.sliced(plot,[1]).combo.values,[2]);assert.equal(A.sliced(plot,[1]).gaugeValue,20);
 delete global.Chart;
});
test("private Slicer projection recomputes combo and gauge after filtering; excludes original rows from public response",()=>{
 const slicer={id:"s",t:"slicer",slicer:{kind:"text",mode:"list",values:null},options:{values:["A","B"]}};
 const doc={pages:[{items:[slicer,{id:"c",t:"chart",chart:{type:"combo"}},{id:"g",t:"chart",chart:{type:"gauge"}}]}],slicerPrivate:[[
  {id:"c",kind:"chart",slicerIds:["s"],spec:{type:"combo",agg:"sum",sort:"x",metric:"ยอดขาย",combo:true,comboAgg:"avg",comboLabel:"ราคา",comboRight:true},rows:[[["A"],"Jan",null,10,null,null,2],[["B"],"Jan",null,30,null,null,8],[["A"],"Feb",null,50,null,null,7]]},
  {id:"g",kind:"chart",slicerIds:["s"],spec:{type:"gauge",agg:"avg",metric:"ราคา",gaugeTarget:100},rows:[[["A"],"Jan",null,10,null,null],[["B"],"Jan",null,30,null,null],[["A"],"Feb",null,50,null,null]]}
 ]]};
 assert(validPrivate(doc));const all=filterPage(doc,0,{s:{values:null}});assert.deepEqual(all[0].chart.plot.combo.values,[7,5]);assert.equal(all[1].chart.plot.gaugeValue,30);
 const filtered=filterPage(doc,0,{s:{values:["A"]}});assert.deepEqual(filtered[0].chart.plot.combo.values,[7,2]);assert.equal(filtered[1].chart.plot.gaugeValue,30);assert.equal(filtered[1].chart.plot.gaugeTarget,100);
 const empty=filterPage(doc,0,{s:{values:[]}});assert.equal(empty[1].chart.plot.gaugeValue,null);
 assert(!Object.hasOwn(publicSnapshot(doc),"slicerPrivate"));assert(!JSON.stringify(filtered).includes("slicerPrivate"));
 const invalid=structuredClone(doc);invalid.slicerPrivate[0][0].rows[0][6]={secret:1};assert(!validPrivate(invalid));
});
test("align distributes group units without mutating IDs/offsets, snap guides and formatting",()=>{
 const items=[{id:"a",g:"g",x:10,y:10,w:10,h:10},{id:"b",g:"g",x:20,y:25,w:10,h:10},{id:"c",x:100,y:100,w:10,h:10}];
 const out=C.align(items,"left");assert.equal(out[2].x,10);assert.equal(out[1].x-out[0].x,10);assert.equal(items[2].x,100);
 assert.deepEqual(C.align([{...items[0],lock:true},items[2]],"left"),[]);
 const dis=C.align([{id:"1",x:0,y:0,w:10,h:10},{id:"2",x:20,y:0,w:10,h:10},{id:"3",x:90,y:0,w:10,h:10}],"distX");assert.deepEqual(dis.map(v=>v.x),[0,45,90]);
 const snap=C.snap({x:10,y:10,w:10,h:10},[{x:40,y:40,w:20,h:20}],100,100,19,19,3);assert.equal(snap.dx,20);assert.equal(snap.x,40);
 assert.equal(C.kpiColor({enabled:true,threshold:0.2,high:"#008000",low:"#ff0000"},0.1,"#111"),"#ff0000");assert.equal(C.kpiColor({enabled:true,threshold:0.2,high:"#008000"},null,"#111"),"#111");
 assert.equal(C.masterItems({header:"Company",footer:"Confidential",font:"Sarabun",logo:"javascript:bad"},[1280,720]).length,2);
});
test("all new render paths and controls loaded, notes excluded from shared snapshot",()=>{
 const files=Object.fromEntries(["frontend/index.html","frontend/view.html","frontend/js/core.js","frontend/js/canvas.js","frontend/js/share-view.js"].map(f=>[f,fs.readFileSync(f,"utf8")]));
 for(const f of ["frontend/index.html","frontend/view.html"])assert(files[f].includes("advanced-charts.js")&&files[f].includes("canvas-tools.js"));
 for(const f of ["frontend/js/core.js","frontend/js/canvas.js","frontend/js/share-view.js"])assert(files[f].includes("BIAdvanced.draw"));
 assert(files["frontend/js/canvas.js"].includes("masterItems(cv.master,cv.size)"));assert(files["frontend/js/canvas.js"].includes("page.notes=notes.value"));assert(!/const fields=\[[^\]]*"notes"/.test(files["frontend/js/canvas.js"]));
});

test("custom Canvas color affects actual series/slices; default palettes remain compatible",()=>{
 const vm=require("node:vm"),src=fs.readFileSync("frontend/js/canvas.js","utf8"),code=src.slice(src.indexOf("function mkChart("),src.indexOf("/* กราฟบนกระดาษ"));
 const PAL=["#118dff","#1261a0","#e66c37"],data=[{name:"A",data:[10,20]},{name:"B",data:[20,30]}];
 const env={sourceContext:()=>({cols:["category","value"],model:{}}),cols:[],model:{},data:()=>[],displayData:()=>({labels:["Jan","Feb"],sets:data,actual:data,mode:"actual"}),HB:[],ST:[],PAL,BIAdvanced:A,Chart:class{constructor(c,config){this.config=config}},refLines:()=>[],canvasChartScales:()=>({}),percentTooltip:()=>({})};
 vm.runInNewContext(code,env);
 const draw=(type,hex)=>env.mkChart({dataset:{}},{type,x:"category",y:"value",agg:"sum",hex},{}).config.data.datasets;
 assert.equal(draw("bar","#ff00aa")[0].backgroundColor,"#ff00aa");
 assert.notEqual(draw("bar","#ff00aa")[1].backgroundColor,draw("bar","#00ff00")[1].backgroundColor);
 assert.equal(draw("pie","#ff00aa")[0].backgroundColor[0],"#ff00aa");
 assert.deepEqual(Array.from(draw("pie")[0].backgroundColor),PAL.slice(0,2));
 assert.equal(A.paletteColor(PAL,0,"#BADBAD"),"#badbad");assert.equal(A.paletteColor(PAL,1),PAL[1]);
 global.Chart=env.Chart;const plot={labels:["A","B"],sets:[{name:null,data:[10,20]}],actual:[{name:null,data:[10,20]}],mode:"actual"};
 assert.equal(A.draw({dataset:{}},{type:"funnel"},plot,{metric:"value",paletteAccent:"#ff00aa"}).config.data.datasets[0].backgroundColor[0],"#ff00aa");delete global.Chart;
});
