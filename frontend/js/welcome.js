(()=>{
const W=$("welcome"),L=$("wlist"),O=$("wopen");
function sync(){
  const names=[...$("recent").options].map(o=>o.value).filter(Boolean);
  O.disabled=!names.length;$("wnone").hidden=!!names.length;
  L.replaceChildren(...names.map(n=>el("button",{className:"btn-subtle",textContent:n,onclick:()=>{$("recent").value=n;$("recent").onchange()}})));
  if(!names.length){L.hidden=true;O.setAttribute("aria-expanded","false")}
}
new MutationObserver(sync).observe($("recent"),{childList:true});sync();
$("wimport").onclick=()=>$("file").click();
$("wdbload").onclick=()=>$("dbload").click();
O.onclick=()=>{L.hidden=!L.hidden;O.setAttribute("aria-expanded",String(!L.hidden))};
$("wdemo").onclick=()=>$("demo").click();
W.ondragover=e=>{e.preventDefault();W.classList.add("drag")};
W.ondragleave=e=>{if(!W.contains(e.relatedTarget))W.classList.remove("drag")};
W.ondrop=e=>{e.preventDefault();W.classList.remove("drag");const f=e.dataTransfer.files[0];if(!f)return;
  if(!/\.(csv|xlsx|xls)$/i.test(f.name)){$("wmsg").textContent="รองรับเฉพาะไฟล์ .csv .xlsx .xls";return}
  $("wmsg").textContent="";$("file").onchange({target:{files:[f]}})};
})();
