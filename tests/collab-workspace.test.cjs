const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const read=p=>fs.readFileSync(p,"utf8");
test("guest workspace exposes only authorized records, uses same views, and cannot mutate shared or personal files",async()=>{
 const nodes={},events=[],node=tag=>({tag,children:[],value:"",hidden:false,append(...xs){this.children.push(...xs)},prepend(...xs){this.children.unshift(...xs)},replaceChildren(...xs){this.children=xs},remove(){this.removed=true}});
 const window={biGuestWorkspace:true,canvasProjectTitle:"Shared",renderGuestWorkspaceView:slug=>events.push(slug),collabPresenceLocation:(slug,page)=>events.push(slug+":"+page),collabPage:()=>2};
 const ctx={window,document:{createElement:node},$:id=>nodes[id]||=(node(id)),current:"",raw:[],specs:[],model:{},load:async(rows,name)=>{ctx.current=name;ctx.raw=rows;events.push("load:"+name);await window.openGuestWorkspaceView("report")},BIDialog:{alert:e=>events.push("error:"+e)}};
 vm.runInNewContext(read("frontend/js/collab-workspace.js"),ctx);
 await assert.rejects(window.guestProjectFileStore("readonly",o=>o.getAll()),/ยังไม่ได้เปิด/);
 const files=[{name:"shared.csv",rows:[{x:7}]}];window.mountGuestWorkspace(files);
 const records=await window.guestProjectFileStore("readonly",o=>o.getAll());records[0].rows[0].x=9;
 assert.equal((await window.guestProjectFileStore("readonly",o=>o.get("shared.csv"))).rows[0].x,7);
 assert.equal(await window.guestProjectFileStore("readonly",o=>o.get("private.csv")),null);
 await assert.rejects(window.guestProjectFileStore("readwrite",o=>o.put({name:"shared.csv"})),/เจ้าของ/);
 await window.openGuestWorkspaceView("table");await window.openGuestWorkspaceView("canvas");
 assert.deepEqual(events,["load:shared.csv","table","table:2","canvas","canvas:2"]);
 await window.openGuestWorkspaceView("model");assert.equal(events.at(-1),"model:2");
 window.clearGuestWorkspace();assert.equal(ctx.current,"");assert.equal(ctx.raw.length,0);assert.equal(window.guestProjectAuthorized(),false);
 await assert.rejects(window.guestProjectFileStore("readonly",o=>o.getAll()),/ยังไม่ได้เปิด/);
 assert.equal(files[0].rows[0].x,7);
});
test("all report storage and routes are guarded before entering personal persistence",()=>{
 const core=read("frontend/js/core.js"),views=read("frontend/js/model-dax.js"),workspace=read("frontend/js/collab-workspace.js");
 assert.match(core,/const store=async\(mode,fn\)=>\{if\(window\.biGuestWorkspace\)/);
 assert.match(core,/const queueSave=\(\)=>\{if\(window\.biGuestWorkspace\)return/);
 assert.match(views,/if\(window\.biGuestWorkspace\)return window\.openGuestWorkspaceView/);
 assert(!workspace.includes("localStorage")&&!workspace.includes("indexedDB")&&!workspace.includes("fetch("));
});
