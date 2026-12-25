const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync("frontend/js/dialogs.js","utf8"),canvas=fs.readFileSync("frontend/js/canvas.js","utf8");
class Element{
 constructor(tag,doc){this.tag=tag;this.doc=doc;this.children=[];this.listeners={};this.attrs={};this.open=false;this.isConnected=true;this.textContent=""}
 append(...children){this.children.push(...children);for(const n of children)n.parent=this}
 setAttribute(k,v){this.attrs[k]=String(v)}
 addEventListener(k,fn){this.listeners[k]=fn}
 showModal(){this.open=true}
 close(){this.open=false;this.listeners.close?.()}
 remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
 focus(){this.doc.activeElement=this}
 select(){}
 find(fn){return fn(this)?this:this.children.map(c=>c.find(fn)).find(Boolean)}
}
test("app modal queues messages, renders untrusted file names as text, and resolves only after an explicit decision",async()=>{
 const document={createElement(tag){return new Element(tag,this)},createElementNS(_,tag){return new Element(tag,this)}};
 document.body=new Element("body",document);const trigger=document.createElement("button");document.body.append(trigger);trigger.focus();
 const window={};vm.runInNewContext(source,{window,document,queueMicrotask});
 let outcome;const first=window.BIDialog.confirm("ข้อความ",{title:"ยืนยันการแชร์",items:["<img onerror=evil>","sales.csv"],warning:true,confirmLabel:"สร้างลิงก์"}).then(v=>outcome=v);
 const second=window.BIDialog.alert("ข้อความที่สอง");
 const dialog=document.body.find(n=>n.tag==="dialog");assert(dialog.open);assert.equal(outcome,undefined);assert.equal(document.body.children.filter(n=>n.tag==="dialog").length,1);
 assert.equal(dialog.find(n=>n.tag==="li").textContent,"<img onerror=evil>");assert.equal(dialog.find(n=>n.tag==="img"),undefined);
 assert.equal(document.activeElement.textContent,"ยกเลิก");dialog.find(n=>n.textContent==="ยกเลิก").onclick();await first;assert.equal(outcome,false);
 await Promise.resolve();const next=document.body.find(n=>n.tag==="dialog");assert.notEqual(dialog,next);
 next.find(n=>n.tag==="form").onsubmit({preventDefault(){}});assert.equal(await second,true);
 assert.equal(document.body.children.filter(n=>n.tag==="dialog").length,0);
 const prompt=window.BIDialog.prompt("URL","old");const promptNode=document.body.find(n=>n.tag==="dialog");promptNode.find(n=>n.tag==="input").value="new";promptNode.find(n=>n.tag==="form").onsubmit({preventDefault(){}});assert.equal(await prompt,"new");
 assert.equal(document.activeElement,trigger);
});
test("delete page uses current one-based page number, cancels safely, and never deletes a changed target",async()=>{
 const confirmation=[],context=vm.createContext({assert,confirmation,document:{createTextNode:t=>t}});
 const source=canvas.slice(canvas.indexOf("function updatePageDeleteButton("),canvas.indexOf("function sync(){"));
 const result=await vm.runInContext(`(async()=>{
 let cv={cur:1,pages:[{id:"first"},{id:"second"},{id:"third"}]},boardSeq=1,allow=false,changed=false,notices=[],go=i=>cv.cur=i;
 const BIDialog={confirm:async(message,options)=>{confirmation.push({message,options});if(changed)cv.cur=2;return allow},alert:async m=>notices.push(m)};
 const deletePageButton={textContent:"",replaceChildren(i,t){this.textContent=t},setAttribute(){}};const ribbonIcon=()=>({});
 ${source}
 updatePageDeleteButton();assert.equal(deletePageButton.textContent,"ลบหน้า 2");await deleteCanvasPage();assert.equal(cv.pages.length,3);assert.equal(confirmation[0].options.confirmLabel,"ลบหน้า 2");
 changed=true;allow=true;await deleteCanvasPage();assert.equal(cv.pages.length,3);assert.equal(notices.length,1);
 changed=false;await deleteCanvasPage();assert.equal(cv.pages.length,2);assert.equal(cv.pages[1].id,"second");assert.equal(cv.cur,1);
 await deleteCanvasPage();updatePageDeleteButton();assert.equal(cv.pages.length,1);assert.equal(deletePageButton.disabled,true);
 return true;
 })()`,context);
 assert(result);
});
test("all main app native message boxes are replaced and dialog is loaded before callers",()=>{
 for(const file of fs.readdirSync("frontend/js").filter(f=>f.endsWith(".js")&&f!=="dialogs.js")){
   const src=fs.readFileSync("frontend/js/"+file,"utf8");
   assert(!/(?:^|[^.\w])(?:alert|confirm|prompt)\(/m.test(src),file);
 }
 const html=fs.readFileSync("frontend/index.html","utf8");assert(html.indexOf('/js/dialogs.js')<html.indexOf('/js/core.js'));
});
