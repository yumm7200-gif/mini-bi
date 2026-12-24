const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
const viewer=read('frontend/js/share-view.js'),canvas=read('frontend/js/canvas.js'),viewerHtml=read('frontend/view.html'),editorHtml=read('frontend/index.html'),css=read('frontend/css/share-view.css'),common=read('frontend/css/presentation.css'),editorCss=read('frontend/css/layout.css');
const part=(src,a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
assert.equal(viewerHtml.match(/https:\/\/fonts\.googleapis\.com[^"]+/)[0],editorHtml.match(/https:\/\/fonts\.googleapis\.com[^"]+/)[0]);
assert(editorHtml.includes('data-theme="light"'));assert(viewerHtml.includes('data-theme="light"'));
assert(viewer.includes('theme("light")'));assert(read('frontend/_headers').includes("font-src 'self' https://fonts.gstatic.com"));
assert(viewerHtml.includes('/css/presentation.css')&&editorHtml.includes('css/presentation.css'));
assert(common.includes('#cvstage .cvi.text .tx,#sv-stage .sv-text'));assert(common.includes('word-break:normal'));
assert(css.includes('.sv-view::backdrop{background:var(--bg)}'));assert(editorCss.includes('#canvasview::backdrop{background:var(--bg)}'));
assert(css.includes('.sv-fullscreen .sv-toolbar{display:none;position:absolute'));assert(css.includes('.sv-fullscreen.sv-tools-expanded .sv-toolbar{display:flex}'));
assert(editorCss.includes('#cvnav-tools[hidden]{display:none}'));
vm.runInNewContext(`
const attrs={},nodes=new Map(),classes=new Set();
const n=()=>({style:{},hidden:false,textContent:'',setAttribute(k,v){attrs[k]=v}});
const $=k=>{if(!nodes.has(k))nodes.set(k,n());return nodes.get(k)};
const view={classList:{toggle(k,b){b?classes.add(k):classes.delete(k)}},querySelector:()=>$( "theme" )};
const document={fullscreenElement:null},requestAnimationFrame=f=>{},window={createPresentationInk:()=>({mount(){},reset(){},detach(){}})},page=0;
const color=(v,f)=>v||f;const doc={size:[1280,720],bg:'#fff'},stage={style:{}};
$("sv-workspace").clientWidth=1920;$("sv-workspace").clientHeight=1080;
${part(viewer,'let fullFallback=false','async function exitFull')}
${part(viewer,'function fit(){','new ResizeObserver')}
fullFallback=true;syncFull();assert.equal($("sv-full-controls").hidden,false);assert.equal(attrs["aria-expanded"],"false");
assert(classes.has("sv-fullscreen"));fit();const geometry=JSON.stringify($("sv-sizer").style);
setFullTools(true);fit();assert.equal(attrs["aria-expanded"],"true");assert.equal(JSON.stringify($("sv-sizer").style),geometry);
setFullTools(false);assert(!classes.has("sv-tools-expanded"));fullFallback=false;syncFull();assert($("sv-full-controls").hidden);assert.equal($("sv-full").hidden,false);
`,{assert});
vm.runInNewContext(`
const attrs={},tools={hidden:false},fold={setAttribute:(k,v)=>attrs[k]=v},$=id=>id==="cvnav-tools"?tools:fold;
${part(canvas,'function setCanvasPresentTools','async function present')}
setCanvasPresentTools(false);assert(tools.hidden);assert.equal(attrs["aria-expanded"],"false");setCanvasPresentTools(true);assert(!tools.hidden);assert.equal(attrs["aria-expanded"],"true");
`,{assert});
assert(viewer.includes("if(isFull())exitFull()"));
console.log('PASS: same font resources and text layout, light default, themed fullscreen backdrop, fold controls do not resize slide, exit on revoked link');
