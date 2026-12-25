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

test("owner-only recovery is scoped by account and project, preserves concurrent drafts and merges after a crash",()=>{
 const {recoveryStore}=require('../frontend/js/collab.js'),data=new Map(),storage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const id="a".repeat(48),a=recoveryStore(storage,"owner",id,"tab1"),b=recoveryStore(storage,"owner",id,"tab2");
 const local=structuredClone(base),remote=structuredClone(base);local.pages[0].items[0].text="draft";remote.pages[0].items[1].x=42;
 a.write(base,local);assert.equal(data.size,1);
 assert.equal(recoveryStore(storage,"other",id,"x").latest(base),null);
 assert.equal(recoveryStore(storage,"owner","b".repeat(48),"x").latest(base),null);
 const restored=b.latest(remote);assert.deepEqual(restored.doc,local);assert.equal(merge(restored.base,restored.doc,remote).pages[0].items[1].x,42);
 const newer=structuredClone(local);newer.pages[0].items[0].text="newer";a.write(base,newer);b.removeIfUnchanged(restored);assert.equal(data.size,1);
 b.write(remote,merge(base,local,remote));assert.equal(data.size,2);b.clear();assert.equal(data.size,1);
 assert.equal(a.latest(newer),null);assert.equal(data.size,0);
});
