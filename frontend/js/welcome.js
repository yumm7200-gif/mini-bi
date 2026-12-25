(()=>{
const W=$("welcome"),D=$("wdrop"),O=$("wopen"),M=$("wmsg"),F=$("wfileinput");
const message=t=>{M.textContent=t;M.hidden=!t};
const pick=()=>{message("");F.click()};
async function openFile(f){
  if(!f)return;message("");
  try{
    if(/\.(csv|xlsx|xls)$/i.test(f.name)){
      // Reuse the existing Report importer; the main ribbon stays data-only.
      await $("file").onchange({target:{files:[f],value:""}});
    }else if(/\.(minibi|json)$/i.test(f.name)){
      if(!window.importCanvasProjectFile)throw Error("ระบบเปิดโปรเจกต์ยังไม่พร้อม กรุณาลองใหม่");
      await window.importCanvasProjectFile(f);
    }else throw Error("รองรับไฟล์ .csv .xlsx .xls .minibi และ .json");
  }catch(e){message("เปิดไฟล์ไม่ได้: "+e.message)}
}
$("wfile").onclick=pick;
F.onchange=()=>{const file=F.files[0];F.value="";return openFile(file)};
$("wdbload").onclick=()=>$("dbload").click();
O.onclick=()=>window.openMySheets?.();
D.onclick=e=>{if(!e.target.closest("button,input"))pick()};
D.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect="copy";W.classList.add("drag")};
D.ondragleave=e=>{if(!D.contains(e.relatedTarget))W.classList.remove("drag")};
D.ondrop=e=>{e.preventDefault();W.classList.remove("drag");return openFile(e.dataTransfer.files[0])};
})();
