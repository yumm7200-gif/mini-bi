const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),test=require("node:test");
const canvas=fs.readFileSync("frontend/js/canvas.js","utf8"),css=fs.readFileSync("frontend/css/canvas-ribbon.css","utf8"),html=fs.readFileSync("frontend/index.html","utf8");
const part=(start,end)=>{const a=canvas.indexOf(start),b=canvas.indexOf(end,a+1);assert(a>=0&&b>a);return canvas.slice(a,b)};
test("desktop Insert ribbon uses a single horizontal row and exact control dimensions",()=>{
 assert(html.indexOf('css/canvas-ribbon.css')>html.indexOf('css/slicer.css'));
 assert.match(css,/@media\(min-width:1001px\)/);
 assert.match(css,/\.cv-insert-panel:not\(\[hidden\]\)\{[^}]*display:flex;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;align-items:stretch/);
 assert.match(css,/\.cv-insert-panel \.cvgrp\{border:0;border-right:1px solid var\(--line\);border-radius:0;box-shadow:none/);
 assert.match(css,/\.cvrow>\.cv-kpi-target-status[^}]*height:36px;min-height:36px;max-height:36px/);
 assert.match(css,/\.cv-insert-file\{width:180px;min-width:180px;max-width:180px/);
 assert.match(css,/text-overflow:ellipsis/);
 assert.match(css,/@media\(max-width:1000px\)/);
 assert(canvas.includes('copyPageButton.title="คัดลอกหน้าจากไฟล์"'));
 assert(canvas.includes('selTable.title=selTable.selectedOptions[0]?.textContent||""'));
});
test("ribbon can fold all tools while keeping tab selector and reopening without saving chart state",()=>{
 const script=part("  function setEditorRibbonCollapsed(collapsed){","  const show=n=>");
 vm.runInNewContext(`
 let ribbonCollapsed=false,closed=0;
 const controls={},body={},props={},ribbon={classList:{toggle(name,value){this[name]=value}}};
 const editorFold={setAttribute(key,value){this[key]=value},replaceChildren(...children){this.children=children}};
 const ribbonIcon=key=>key,el=(tag,options)=>options.textContent,closeRibbonMenus=()=>closed++;
 ${script}
 setEditorRibbonCollapsed(true);
 assert.equal(controls.hidden,true);assert.equal(body.hidden,true);assert.equal(props.hidden,true);
 assert.equal(editorFold["aria-expanded"],"false");assert.equal(editorFold.children[0],"chevronDown");assert.equal(closed,1);
 setEditorRibbonCollapsed(false);
 assert.equal(controls.hidden,false);assert.equal(body.hidden,false);assert.equal(props.hidden,false);
 assert.equal(editorFold["aria-expanded"],"true");assert.equal(editorFold.children[0],"chevronUp");
 `,{assert});
 assert(canvas.includes('setEditorRibbonCollapsed(false);show(n)'));
 assert(canvas.includes('show(tab);setEditorRibbonCollapsed(ribbonCollapsed)'));
 assert(css.includes('#cvribbon #cv-ribbon-body[hidden]'));
 assert(canvas.includes('aria-controls","cv-ribbon-board cv-ribbon-body cvprops"'));
});
test("dropdown menus clamp to viewport and flip above the trigger when needed",()=>{
 const code=part("function ribbonMenuPosition(","function ui(){");
 vm.runInNewContext(`
 ${code}
 const viewport={width:1000,height:700};
 const check=(a,m,expected)=>assert.equal(JSON.stringify(ribbonMenuPosition(a,m,viewport)),JSON.stringify(expected));
 check({left:20,top:30,bottom:66},{width:220,height:160},{left:20,top:66});
 check({left:950,top:30,bottom:66},{width:220,height:160},{left:772,top:66});
 check({left:40,top:620,bottom:656},{width:220,height:160},{left:40,top:460});
 check({left:-80,top:0,bottom:36},{width:2000,height:2000},{left:8,top:8});
 `,{assert});
 assert(canvas.includes('list.setAttribute("popover","manual")'));
 assert(canvas.includes('ins.addEventListener("scroll",closeRibbonMenus'));
 assert(canvas.includes('e.key==="Escape"&&d.open'));
 assert.match(css,/\.cvdd \.cvlist\{position:fixed/);
});
