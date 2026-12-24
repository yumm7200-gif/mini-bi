const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('frontend/js/canvas.js','utf8');
const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
vm.runInNewContext(`
let cv={pages:[{items:[]},{items:[]}],cur:0},P=false,name="board",boardMode="shared",S=null,M=new Set(),saved=0;
const save=()=>saved++,render=()=>{},normalizeCanvasDoc=v=>v;
${part('let undoStack=', 'const save=(history=')}
resetHistory();cv.pages[0].items.push({id:'a',t:'chart',spec:{chartId:'x'}});recordHistory();
cv.cur=1;recordHistory();assert.equal(undoStack.length,1);
cv.pages[1].items.push({id:'b',t:'kpi',source:{id:'a'}});recordHistory();historyStep(false);assert.equal(cv.pages[1].items.length,0);
historyStep(true);assert.equal(cv.pages[1].items[0].source.id,'a');historyStep(false);cv.pages[1].items.push({id:'c'});recordHistory();assert.equal(redoStack.length,0);
resetHistory();assert.equal(undoStack.length,0);
const chartScales=()=>({x:{stacked:true,ticks:{callback:v=>v+'%'}}});
${part('function canvasChartScales(', 'function mkChart(')}
let x=canvasChartScales({type:'hbar'},'actual',{});assert.equal(x.x.ticks.color,'#252423');assert.equal(x.x.ticks.callback(25),'25%');assert.equal(x.x.stacked,true);assert.equal(x.y.ticks.color,'#252423');
assert.equal(canvasChartScales({type:'radar'},'actual',{}).r.pointLabels.color,'#252423');
`,{assert});
assert(src.includes('labels:{color:"#252423"'));assert(src.includes('role","menuitem"'));
console.log('PASS: isolated undo/redo, page navigation, new edit branch, stable readable scale/legend colors and percent callback');
