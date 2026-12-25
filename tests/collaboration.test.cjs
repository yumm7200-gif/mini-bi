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

test("delta round-trips edits, add/remove, reorder, page structure, metadata and preserves unchanged image payloads",()=>{
 const delta=require("../api/collab-delta"),fs=require("node:fs");
 assert.equal(fs.readFileSync("api/collab-delta.js","utf8"),fs.readFileSync("frontend/js/collab-delta.js","utf8"));
 const large={...structuredClone(base),bg:"#fff"};large.pages[0].items.push({id:"image",t:"image",x:0,src:"data:image/png;base64,"+"A".repeat(100000)});
 const local=structuredClone(large);local.pages[0].items[2].x=40;
 const patch=delta.diff(large,local);assert.equal(patch.pages[0].items[0].id,"image");assert.deepEqual(patch.pages[0].items[0].change.set,{x:40});
 assert(JSON.stringify(patch).length<200);assert(!JSON.stringify(patch).includes("base64"));assert.deepEqual(delta.apply(large,patch),local);
 assert.deepEqual(delta.dbChanges(large,local,patch),[{path:["doc","pages","0","items","2","x"],value:40}]);
 const next=structuredClone(local);delete next.bg;next.master={header:"title"};next.pages.push({notes:"page 2",items:[next.pages[0].items.pop()]});next.pages[0].items.reverse();next.pages[0].items[0].w=200;next.pages[0].items.push({id:"new",t:"rect"});
 const structural=delta.diff(local,next);assert.deepEqual(delta.apply(local,structural),next);
 assert.deepEqual(delta.apply(next,delta.diff(next,base)),base);
 assert.equal(delta.hasChanges(delta.diff(base,base)),false);
 assert.deepEqual(large.pages[0].items[2].x,0);
});
test("delta rejects bad IDs, invalid order, duplicate operations and prototype pollution",()=>{
 const delta=require("../api/collab-delta");
 for(const patch of [
  {v:1,pages:[{index:0,items:[{id:"missing",change:{set:{x:3},unset:[]}}]}]},
  {v:1,pages:[{index:0,order:["a","a"]}]},
  {v:1,pages:[{index:0,items:[{id:"a",remove:true},{id:"a",remove:true}]}]},
  {v:1,pages:[{index:0,items:[{id:"b",change:{set:{id:"a"},unset:[]}}]}]},
  JSON.parse('{"v":1,"pages":[],"meta":{"set":{"__proto__":{"bad":true}},"unset":[]}}'),
  {v:1,pages:[],pageCount:101}
 ])assert.throws(()=>delta.apply(base,patch));
 assert.equal({}.bad,undefined);
});
test("short transport history is contiguous and isolated per project, with fallback when a revision is missing",()=>{
 const {deltaJournal}=require("../api/shares"),j=deltaJournal(),d={v:1,pages:[]};
 j.add("projectA",1,2,d);j.add("projectA",2,3,d);j.add("projectB",1,2,d);
 assert.equal(j.chain("projectA",1,3).length,2);assert.equal(j.chain("projectB",1,3),null);assert.equal(j.chain("projectC",1,2),null);
 j.add("projectA",4,5,d);assert.equal(j.chain("projectA",2,5),null);
});
