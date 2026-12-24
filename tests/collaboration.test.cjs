const {test}=require('node:test'),assert=require('node:assert/strict');
const {merge}=require('../frontend/js/collab.js');
const {validCollab,changedObjects}=require('../api/shares.js');
const base={size:[1280,720],cur:0,pages:[{items:[{t:'text',id:'a',text:'one'},{t:'rect',id:'b',x:20}]}]};
test('merge independent object edits, reject overlaps and competing page structure',()=>{
 const l=structuredClone(base),r=structuredClone(base);l.pages[0].items[0].text='local';r.pages[0].items[1].x=99;
 const merged=merge(base,l,r);assert.equal(merged.pages[0].items[0].text,'local');assert.equal(merged.pages[0].items[1].x,99);
 r.pages[0].items[0].text='remote';assert.equal(merge(base,l,r),null);
 assert.deepEqual(changedObjects(base,l),['a']);
});
test('collaboration validates document and rejects unsafe object IDs and image URLs',()=>{
 assert(validCollab({doc:base,files:[]}));const v=structuredClone(base);v.pages[0].items[0].id='" onload="x';assert(!validCollab({doc:v,files:[]}));
 v.pages[0].items[0]={t:'image',id:'i',src:'https://example.org/x'};assert(!validCollab({doc:v,files:[]}));
});
