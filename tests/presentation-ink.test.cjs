const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
class Node{
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.classList={add(){}};this.clientWidth=1280;this.clientHeight=720}
  setAttribute(k,v){this.attrs[k]=String(v)} addEventListener(n,f){(this.on??={})[n]=f} removeEventListener(n){delete this.on?.[n]} append(...ns){for(const n of ns){n.parent=this;this.children.push(n)}} replaceChildren(...ns){this.children=[];this.append(...ns)}
  insertBefore(n,b){n.parent=this;this.children.splice(this.children.indexOf(b),0,n)} remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
  getBoundingClientRect(){return {left:100,top:200,width:640,height:360}} setPointerCapture(i){this.capture=i} hasPointerCapture(i){return this.capture===i} releasePointerCapture(){this.capture=null}
}
let page=0;const stage=new Node('stage'),controls=new Node('tools'),window={};
const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t)};
vm.runInNewContext(fs.readFileSync('frontend/js/presentation-ink.js','utf8'),{window,document});
const ink=window.createPresentationInk({stage:()=>stage,key:()=>page,controls});
const button=t=>controls.children.find(n=>n.textContent===t),layer=()=>stage.children[0];
const event=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0,pointerType:'mouse',preventDefault(){},stopPropagation(){}});
ink.mount();assert.equal(layer().dataset.mode,'cursor');button('ปากกา').onclick();assert.equal(layer().dataset.mode,'pen');
layer().onpointerdown(event(260,290));layer().onpointermove(event(420,380));layer().onpointerup(event(420,380));
assert.equal(layer().children[0].attrs.points,'320,180 640,360');assert.equal(layer().children.filter(n=>n.tag==='polyline').length,1);
page=1;ink.mount();assert.equal(layer().children.filter(n=>n.tag==='polyline').length,0);
page=0;ink.mount();assert.equal(layer().children.filter(n=>n.tag==='polyline').length,1);
button('เลเซอร์').onclick();stage.on.pointermove(event(420,380));assert.equal(layer().children.at(-1).attrs.visibility,'visible');stage.on.pointerleave();assert.equal(layer().children.at(-1).attrs.visibility,'hidden');assert.equal(layer().children.filter(n=>n.tag==='polyline').length,1);
button('ย้อนรอยขีด').onclick();assert.equal(layer().children.filter(n=>n.tag==='polyline').length,0);
button('ปากกา').onclick();layer().onpointerdown(event(260,290));layer().onpointerup(event(260,290));button('ล้างรอยขีดหน้านี้').onclick();assert.equal(layer().children.filter(n=>n.tag==='polyline').length,0);
button('ปากกา').onclick();layer().onpointerdown(event(260,290));layer().onpointerup(event(260,290));ink.detach();assert.equal(stage.children.length,0);ink.mount();assert.equal(layer().children.filter(n=>n.tag==='polyline').length,1);
ink.reset();assert.equal(stage.children.length,0);ink.mount();assert.equal(layer().dataset.mode,'cursor');
console.log('PASS: drawing at scaled slide coordinates, page isolation, temporary laser, undo, clear, session reset');
