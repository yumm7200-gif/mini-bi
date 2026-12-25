/* A guest only explores source records received over the authorized edit link.
 * Report/Model experiments are local to this page, never personal or owner file writes. */
(()=>{
 if(!window.biGuestWorkspace)return;
 const views=new Set(["canvas","report","table","model","dax","tmdl"]),clone=x=>JSON.parse(JSON.stringify(x));
 let files=[],authorized=false,view="canvas",loading=false,bar,picker,empty;
 const node=(tag,attrs={})=>Object.assign(document.createElement(tag),attrs);
 const button=(text,fn)=>node("button",{type:"button",textContent:text,onclick:fn});
 window.guestProjectAuthorized=()=>authorized;
 window.guestProjectFileStore=async(mode,fn)=>{
   if(!authorized)throw Error("ยังไม่ได้เปิดงานร่วมกัน");
   if(mode!=="readonly")throw Error("ข้อมูลต้นฉบับแก้ไขได้เฉพาะเจ้าของโปรเจกต์");
   const result=fn({get:name=>({result:clone(files.find(f=>f.name===name)||null)}),getAll:()=>({result:clone(files)})});
   return result?.result;
 };
 const update=()=>{
   if(!picker)return;
   const previous=picker.value;
   picker.replaceChildren(...files.map(f=>node("option",{value:f.name,textContent:f.name})));
   picker.value=files.some(f=>f.name===current)?current:files.some(f=>f.name===previous)?previous:files[0]?.name||"";
   picker.disabled=!files.length||loading;
 };
 async function explore(slug,name=picker?.value){
   if(!authorized||!views.has(slug)||loading)return;
   if(slug==="canvas"){
     view=slug;bar.hidden=true;empty.hidden=true;window.renderGuestWorkspaceView(slug);window.collabPresenceLocation?.(slug,window.collabPage?.()||0);return;
   }
   loading=true;view=slug;bar.hidden=false;empty.hidden=!!files.length;
   try{
     const f=files.find(f=>f.name===name)||files[0];
     if(f&&current!==f.name){current="";raw=[];specs=[];await load(clone(f.rows),f.name)}
     if(!authorized)return;
     if(!f){current="";raw=[];specs=[]}
     await window.renderGuestWorkspaceView(slug);if(!authorized)return;if(!f)for(const id of ["report","dataview","modelview","daxview","tmdlview"])$(id).hidden=true;
     window.collabPresenceLocation?.(slug,window.collabPage?.()||0);
   }catch(e){if(authorized)BIDialog.alert(e.message)}finally{loading=false;update()}
 }
 window.openGuestWorkspaceView=slug=>explore(slug);
 window.mountGuestWorkspace=records=>{
   authorized=true;files=clone(records||[]);
   if(!bar){
     bar=node("section",{id:"guest-project-panel",hidden:true});picker=node("select",{ariaLabel:"ไฟล์ในโปรเจกต์ที่แชร์",onchange:()=>explore(view,picker.value)});
     bar.append(node("strong",{textContent:window.canvasProjectTitle||"งานร่วมกัน"}),picker,button("กลับ Canvas",()=>explore("canvas")),button("ดาวน์โหลด",()=>window.downloadCollab?.()),button("ออกจากงานร่วมกัน",()=>window.leaveCollab?.()),node("small",{textContent:"ทดลองวิเคราะห์ได้เฉพาะในหน้านี้ · บันทึกงานร่วมกันใน Canvas"}));
     empty=node("div",{id:"guest-project-empty",hidden:true,textContent:"โปรเจกต์นี้ยังไม่มีไฟล์ข้อมูล"});
     $("app").prepend(bar,empty);
   }
   update();
 };
 window.guestWorkspaceFilesUpdated=records=>{
   if(!authorized)return;
   files=clone(records||[]);current="";raw=[];specs=[];update();if(view!=="canvas")explore(view);
 };
 window.clearGuestWorkspace=()=>{
   authorized=false;files=[];current="";raw=[];specs=[];model={m:{},c:{},t:{},r:[],h:[],d:[]};
   bar?.remove();empty?.remove();for(const id of ["grid","kpi","table","filters","vbody","dataview","modelview","query","measures","tmdlview","report-file-tablist"])$(id)?.replaceChildren();
 };
})();
