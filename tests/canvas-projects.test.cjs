const assert=require("node:assert/strict"),fs=require("node:fs"),{test}=require("node:test");
const read=p=>fs.readFileSync(p,"utf8");
test("nested Canvas project route uses absolute assets and never hydrates personal files",()=>{
  const html=read("frontend/index.html");
  assert(html.includes('src="/js/canvas-projects.js"'));
  assert(!/<(?:script|link)[^>]+(?:src|href)="(?:js|css)\//.test(html));
  for(const path of ["frontend/js/cloud.js","frontend/js/core.js","frontend/js/model-dax.js","frontend/js/canvas-extra.js"])assert(read(path).includes('"/canvas/project"'));
  assert(read("frontend/login.html").includes("'/canvas/project?id='"));
});
test("named editor supports owner share, authenticated download and separate import",()=>{
  const canvas=read("frontend/js/canvas.js"),share=read("frontend/js/share.js"),editor=read("frontend/js/collab.js"),lib=read("frontend/js/canvas-projects.js"),auth=read("api/auth.js");
  assert(canvas.includes('projectId:window.canvasProjectId'));
  assert(canvas.includes('"Open file"'));
  assert(editor.includes('download:true'));assert(editor.includes('fileRevision'));
  assert(share.includes('input.projectId=projectId'));
  assert(lib.includes('accept:".minibi,.json,application/json"'));
  assert(lib.includes('await create(d,'));
  assert(auth.includes('req.params.name.startsWith(PROJECT_PREFIX)'));
});
