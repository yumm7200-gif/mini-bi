(()=>{
const W=$("welcome"),D=$("wdrop"),O=$("wopen"),M=$("wmsg");
const message=t=>{M.textContent=t;M.hidden=!t};
const pick=()=>{message("");$("file").click()};
$("wimport").onclick=pick;
$("wdbload").onclick=()=>$("dbload").click();
O.onclick=()=>window.openMySheets?.();
D.onclick=e=>{if(!e.target.closest("button"))pick()};
D.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect="copy";W.classList.add("drag")};
D.ondragleave=e=>{if(!D.contains(e.relatedTarget))W.classList.remove("drag")};
D.ondrop=e=>{e.preventDefault();W.classList.remove("drag");const f=e.dataTransfer.files[0];if(!f)return;
  if(!/\.(csv|xlsx|xls)$/i.test(f.name)){message("รองรับเฉพาะไฟล์ .csv .xlsx .xls");return}
  message("");$("file").onchange({target:{files:[f]}});
};
})();
