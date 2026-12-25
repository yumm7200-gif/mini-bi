/* Set route and theme before the first paint; never flash the import screen on project routes. */
(()=>{
  const root=document.documentElement,path=location.pathname;
  const params=new URLSearchParams(location.search);
  window.biGuestWorkspace=path==="/collab";
  window.biLegacyCanvasReturn=path==="/canvas"&&params.get("from")==="projects";
  window.biProjectLibrary=path==="/report"&&!params.has("project")&&!params.has("legacy");
  window.biProjectWorkspace=["/report","/table","/model","/dax","/tmdl"].includes(path)&&params.has("project");
  window.isCanvasCloudRoute=path==="/collab"||path==="/canvas/project"||window.biProjectLibrary||window.biProjectWorkspace;
  try{const t=localStorage.getItem("mini-bi-theme");if(t==="light"||t==="dark")root.dataset.theme=t;else if(t==="auto")delete root.dataset.theme}catch{}
  if(!window.isCanvasCloudRoute&&!window.biLegacyCanvasReturn)return;
  root.dataset.projectOpening=window.biLegacyCanvasReturn?"legacy-canvas":path==="/collab"?"collab":params.has("id")||window.biProjectWorkspace?"editor":"library";
  if(window.isCanvasCloudRoute&&!window.biProjectWorkspace)root.classList.add("bi-collab");
  const showHelp=()=>{if(!root.dataset.projectOpening)return;const help=document.getElementById("project-opening-help");if(help)help.hidden=false;else document.addEventListener("DOMContentLoaded",showHelp,{once:true})};
  const watchdog=setTimeout(showHelp,20000);
  window.finishProjectOpening=()=>{delete root.dataset.projectOpening;clearTimeout(watchdog)};
})();
