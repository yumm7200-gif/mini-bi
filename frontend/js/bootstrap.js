/* Set route and theme before the first paint; never flash the import screen on project routes. */
(()=>{
  const root=document.documentElement,path=location.pathname;
  window.isCanvasCloudRoute=path==="/collab"||path==="/canvas/project";
  try{const t=localStorage.getItem("mini-bi-theme");if(t==="light"||t==="dark")root.dataset.theme=t;else if(t==="auto")delete root.dataset.theme}catch{}
  if(!window.isCanvasCloudRoute)return;
  root.dataset.projectOpening=path==="/collab"?"collab":new URLSearchParams(location.search).has("id")?"editor":"library";
  root.classList.add("bi-collab");
  const showHelp=()=>{if(!root.dataset.projectOpening)return;const help=document.getElementById("project-opening-help");if(help)help.hidden=false;else document.addEventListener("DOMContentLoaded",showHelp,{once:true})};
  const watchdog=setTimeout(showHelp,20000);
  window.finishProjectOpening=()=>{delete root.dataset.projectOpening;clearTimeout(watchdog)};
})();
