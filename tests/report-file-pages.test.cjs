// Report pages maintain stable file tabs and switch only the selected file.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const core=fs.readFileSync(path.join(__dirname,'../frontend/js/core.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'../frontend/index.html'),'utf8');
const from=core.indexOf('let reportFileOrder='),to=core.indexOf('function setupReportFilePages()',from);
assert(from>=0&&to>from);
const make=(tag,p={})=>Object.assign({tag,dataset:{},attrs:{},children:[],scrollLeft:0,clientWidth:0,setAttribute(k,v){this.attrs[k]=v},replaceChildren(...children){this.children=children},focus(){}},p);
const nodes=Object.fromEntries(['report-file-pages','report-file-tablist','report-add-files','sheet'].map(id=>[id,make('div')]));
const files=[{name:'sales.xlsx',rows:[{sales:1}]},{name:'cost.csv',rows:[{cost:2}]},{name:'logistics.xlsx',rows:[{truck:3}]}],loads=[];
const ctx=vm.createContext({assert,console,files,loads,document:{activeElement:null},window:{getRoute:()=> 'report'},localStorage:{getItem:()=>null,setItem(){}},$:id=>nodes[id],el:make,BIDialog:{alert:console.log},alert:console.log,get:async name=>files.find(f=>f.name===name),listRecent:async()=>{},nodes});
vm.runInContext('let current="sales.xlsx";async function load(rows,name){loads.push(name);current=name}\n'+core.slice(from,to)+`
(async()=>{
  renderReportFileTabs(files);
  assert.equal(nodes['report-file-tablist'].children.map(x=>x.textContent).join(','),'sales.xlsx,cost.csv,logistics.xlsx');
  assert.equal(nodes['report-file-tablist'].children[0].attrs['aria-pressed'],'true');
  await openReportFile('cost.csv');assert.equal(loads.join(','),'cost.csv');
  renderReportFileTabs([...files].reverse());assert.equal(nodes['report-file-tablist'].children.map(x=>x.textContent).join(','),'sales.xlsx,cost.csv,logistics.xlsx');
  assert.equal(nodes['report-file-tablist'].children[1].attrs['aria-pressed'],'true');
  await openReportFile('cost.csv');assert.equal(loads.length,1);
  renderReportFileTabs(files.filter(f=>f.name!=='sales.xlsx'));assert.equal(nodes['report-file-tablist'].children.map(x=>x.textContent).join(','),'cost.csv,logistics.xlsx');
  console.log('PASS: stable Report tabs, file-specific navigation, active state and removal');
})()`,ctx).catch(error=>{console.error(error);process.exitCode=1});
assert(html.includes('id="report-files-input" multiple'));assert(html.includes('id="report-file-tablist"'));

