const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('frontend/js/canvas.js','utf8'),css=fs.readFileSync('frontend/css/layout.css','utf8');
const part=(a,b)=>{const x=src.indexOf(a),y=src.indexOf(b,x+1);assert(x>=0&&y>x,a);return src.slice(x,y)};
const test=[
'const uid=()=>Math.random().toString(36).slice(2);',
part('const PORT_SIDES=', 'function clonePageItems('),
part('function resizeObject(', 'const handles='),
part('function selectionRect(', 'function setCanvasSelection('),
part('function movePageObjects(', 'function moveSelectionToPage('),
`
const eq=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const a={id:"a",t:"chart",x:30,y:30,w:100,h:80,g:"group",spec:{chartId:"chartA",src:{file:"a.csv"},canvasFilters:{fields:[{column:"x",values:["north"]}]}}},
b={id:"b",t:"kpi",x:200,y:50,w:100,h:80,g:"group",source:{kind:"canvas",id:"a",chartId:"chartA"}},
c={id:"c",t:"rect",x:400,y:100,w:60,h:60},hidden={id:"h",t:"rect",x:20,y:20,w:20,h:20,hide:true},locked={id:"l",t:"rect",x:20,y:20,w:20,h:20,lock:true},
internal={id:"i",t:"connector",route:"straight",g:"group",start:{x:0,y:0,anchor:{id:"a",side:"right"}},end:{x:0,y:0,anchor:{id:"b",side:"left"}}},
cross={id:"e",t:"connector",route:"straight",start:{x:0,y:0,anchor:{id:"a",side:"right"}},end:{x:0,y:0,anchor:{id:"c",side:"left"}}};
const pages=[{items:[a,b,c,hidden,locked,internal,cross]},{items:[]}];
eq(selectionRect({x:100,y:100},{x:0,y:0}),{x:0,y:0,w:100,h:100});
eq(marqueeIds(pages[0].items,{x:10,y:10,w:90,h:90}),["a","b","i"]); // selecting one group member selects the group
eq(marqueeIds(pages[0].items,{x:390,y:90,w:90,h:90}),["c","e"]);
eq(movePageObjects(pages,0,0,["a"]),[]);eq(movePageObjects(pages,0,1,["l"]),[]);eq(movePageObjects(pages,0,5,["a"]),[]);
eq(movePageObjects(pages,0,1,["a"]),["a","b","i"]);
eq(pages[1].items.map(i=>i.id),["a","b","i"]);eq(pages[0].items.map(i=>i.id),["c","h","l","e"]);
assert.equal(a.spec.chartId,"chartA");assert.equal(b.source.chartId,"chartA");assert.equal(a.spec.canvasFilters.fields[0].values[0],"north");
assert.equal(internal.start.anchor.id,"a");assert.equal(internal.end.anchor.id,"b");
eq(cross.start,{x:130,y:70});assert.equal(cross.end.anchor.id,"c");
// If only the connector moves, detach both endpoints from the old slide.
eq(movePageObjects(pages,0,1,["e"]),["e"]);eq(cross.end,{x:400,y:130});
const before={x:30,y:40,w:200,h:100};
eq(resizeObject(before,"w",70,0,"text"),{x:100,y:40,w:130,h:100});
eq(resizeObject(before,"e",-190,0,"text"),{x:30,y:40,w:12,h:100});
eq(resizeObject(before,"n",0,80,"text"),{x:30,y:120,w:200,h:20});
eq(resizeObject(before,"se",50,50,"image"),{x:30,y:40,w:250,h:125});
`
].join('\n');
vm.runInNewContext(test,{assert});
assert(src.includes('st.onpointerdown=startMarquee'));
assert(src.includes('moveSelectionToPage(Number(target.dataset.pageIndex))'));
assert(src.includes('boardItems=cv.pages.flatMap(page=>page.items)'));
assert(css.includes('--cv-control-height:40px'));
console.log('PASS: drag rectangle selection/group expansion, locked objects, cross-page move preserving chart ID/filter/KPI, connector boundary detach, text box and image resizing');
