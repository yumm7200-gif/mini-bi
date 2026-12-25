/* App-owned modal messages. Native dialog provides focus trapping; user text
   is always rendered as text, never HTML. Each decision resolves asynchronously. */
(function(root){
  let queue=[],active=false,serial=0;
  const make=(tag,props={})=>Object.assign(document.createElement(tag),props);
  const enqueue=(kind,message,options={})=>new Promise(resolve=>{queue.push({kind,message:String(message??""),options,resolve});next()});
  function next(){
    if(active||!queue.length)return;
    active=true;
    const {kind,message,options,resolve}=queue.shift(),previous=document.activeElement,id="bi-message-"+ ++serial;
    const dialog=make("dialog",{className:"bi-message-dialog",id,ariaLabelledBy:id+"-title"});
    dialog.setAttribute("aria-labelledby",id+"-title");dialog.setAttribute("aria-describedby",id+"-body");
    const heading=make("h2",{id:id+"-title",textContent:options.title||(kind==="alert"?"แจ้งเตือน":kind==="prompt"?"กรอกข้อมูล":"ยืนยันการดำเนินการ")});
    const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");
    icon.setAttribute("viewBox","0 0 24 24");icon.setAttribute("aria-hidden","true");icon.setAttribute("fill","none");icon.setAttribute("stroke","currentColor");icon.setAttribute("stroke-width","1.8");icon.setAttribute("stroke-linecap","round");icon.setAttribute("stroke-linejoin","round");
    const path=document.createElementNS("http://www.w3.org/2000/svg","path");
    path.setAttribute("d",options.danger||options.warning?"M10.3 3.8 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0ZM12 9v4m0 4h.01":"M12 11v5m0-8h.01M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z");icon.append(path);
    const emblem=make("span",{className:"bi-message-icon"+(options.danger?" is-danger":options.warning?" is-warning":"")});emblem.append(icon);
    const head=make("header",{className:"bi-message-head"});head.append(emblem,heading);
    const body=make("div",{id:id+"-body",className:"bi-message-body"});body.append(make("p",{textContent:message}));
    if(Array.isArray(options.items)&&options.items.length){
      const list=make("ul",{className:"bi-message-list"});for(const value of options.items)list.append(make("li",{textContent:String(value)}));body.append(list);
    }
    if(options.detail)body.append(make("p",{className:"bi-message-detail",textContent:String(options.detail)}));
    const form=make("form",{className:"bi-message-form"}),actions=make("div",{className:"bi-message-actions"});
    let input=null;
    if(kind==="prompt"){input=make("input",{type:"text",value:String(options.value??""),autocomplete:"off",className:"bi-message-input"});input.setAttribute("aria-label",options.inputLabel||message);body.append(input)}
    const cancelValue=kind==="prompt"?null:false;
    let settled=false;
    function finish(value){
      if(settled)return;settled=true;
      if(dialog.open)dialog.close();dialog.remove();active=false;resolve(value);
      // Let the caller's continuation settle before another queued modal.
      if(previous?.isConnected)try{previous.focus({preventScroll:true})}catch{}
      queueMicrotask(next);
    }
    const cancel=make("button",{type:"button",className:"bi-message-cancel",textContent:options.cancelLabel||"ยกเลิก",onclick:()=>finish(cancelValue)});
    const approve=make("button",{type:"submit",className:"bi-message-approve"+(options.danger?" is-danger":""),textContent:options.confirmLabel||"ตกลง"});
    if(kind!=="alert")actions.append(cancel);actions.append(approve);form.append(body,actions);dialog.append(head,form);
    form.onsubmit=e=>{e.preventDefault();finish(kind==="prompt"?input.value:true)};
    dialog.addEventListener("cancel",e=>{e.preventDefault();finish(cancelValue)});
    dialog.addEventListener("close",()=>finish(cancelValue),{once:true});
    dialog.addEventListener("keydown",e=>e.stopPropagation());
    document.body.append(dialog);
    try{dialog.showModal();(input||(kind==="alert"?approve:cancel)).focus();if(input)input.select()}catch{finish(cancelValue)}
  }
  root.BIDialog={alert:(message,options)=>enqueue("alert",message,options),confirm:(message,options)=>enqueue("confirm",message,options),prompt:(message,value="",options={})=>enqueue("prompt",message,{...options,value})};
})(window);
