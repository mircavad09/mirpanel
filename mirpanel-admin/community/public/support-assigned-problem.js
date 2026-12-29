// Problem on an account the admin bound from the stock. It has no payment order, so there is no refund here.
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
const months='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
const day=value=>value?Number(value.slice(8,10))+' '+months[Number(value.slice(5,7))-1]+' '+value.slice(0,4):'—';
const workingDraft='Hesabı yoxladıq, hazırda işləyir ✅ Zəhmət olmasa hesabdan çıxıb e-poçt və şifrəni yenidən daxil edin. Problem davam edərsə, ekran şəkli göndərin.';
export function openAssignedProblem({report,customer,button:trigger,swap,resolveWorking,openDraft,onSent}){
 if(document.querySelector('dialog[open]'))return;
 const dialog=el('dialog',null,'ps-assigned-dialog'),head=el('header'),title=el('h2','Problemli hesab'),close=button('✕',()=>dialog.close(),'ps-assigned-close');
 const status=el('p',null,'ps-assigned-status'),body=el('div',null,'ps-assigned-body'),actions=el('div',null,'ps-assigned-actions');
 title.id='ps-assigned-title';dialog.setAttribute('aria-labelledby',title.id);close.setAttribute('aria-label','Bağla');status.setAttribute('role','status');
 const info=el('div');info.append(title,el('small',[report.title,report.orderCode?'№'+report.orderCode:null,customer].filter(Boolean).join(' · ')));
 head.append(info,close);dialog.append(head,body,actions,status);document.body.append(dialog);dialog.showModal();
 let busy=false,current=null,request=null;
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('close',()=>{dialog.remove();if(trigger?.isConnected)trigger.focus();},{once:true});
 const input=extra=>({kind:report.assignment.kind,assignmentId:report.assignment.id,...extra});
 async function run(task){
  if(busy)return;
  busy=true;close.disabled=true;status.textContent='Gözləyin…';for(const b of actions.querySelectorAll('button'))b.disabled=true;
  try{await task();if(dialog.open)status.textContent='';}catch(error){status.textContent=error.message||'Alınmadı. Yenidən cəhd edin.';}
  finally{busy=false;close.disabled=false;for(const b of actions.querySelectorAll('button'))b.disabled=b.dataset.wait==='1';}
 }
 const works=()=>button('Hesab işləyir',()=>run(async()=>{const {threadId}=await resolveWorking();dialog.close();await openDraft?.(threadId,workingDraft);}),'ps-assigned-works');
 const fact=(label,value)=>{const row=el('div',null,'ps-assigned-fact');row.append(el('span',label),el('b',value||'—'));return row;};
 function show(){
  body.replaceChildren(el('p','Müştəridəki hesab','ps-assigned-label'));
  body.append(fact('E-poçt',current?.email),fact('Şifrə',current?.password));
  if(current?.name)body.append(fact('Otaq',current.name),fact('PIN',current.pin));
  body.append(fact('Bitir',day(current?.paidUntil||report.expiresOn)));
  actions.replaceChildren(works(),button('Yeni hesab ver',()=>run(targets),'ps-assigned-swap'));
 }
 async function targets(){
  const result=await swap(input({action:'targets'})),offered=(result.targets||[]).filter(x=>x.compatible||!x.endsOn);
  body.replaceChildren(el('p','Stokdan yeni hesab seçin','ps-assigned-label'));
  if(!offered.length)body.append(el('p','Stokda bu müddətə uyğun boş hesab yoxdur.'));
  const list=el('div',null,'ps-assigned-targets'),reason=el('input'),end=el('input'),endLabel=el('label','Yeni hesabın bitmə tarixi');
  reason.maxLength=500;reason.placeholder='Səbəb (istəyə görə)';reason.setAttribute('aria-label',reason.placeholder);end.type='date';end.min=result.paidUntil||'';endLabel.append(end);endLabel.hidden=true;
  let chosen=null;
  const send=button('Əvəzlə',()=>run(async()=>{
   // The key stays the same after a lost answer, so a repeated press never swaps twice.
   request??=input({action:'swap',requestId:crypto.randomUUID(),revision:current.revision,targetId:chosen.id,disposition:'review',reason:reason.value.trim(),
    ...(chosen.endsOn?{}:{targetExpiryConfirmed:true,targetEndsOn:end.value})});
   try{await swap(request);}catch(error){if(error.status>=400&&error.status<500)request=null;throw error;}
   dialog.close();await onSent?.();
  }),'ps-assigned-swap');
  const paint=()=>{const wait=!chosen||!chosen.endsOn&&!end.value;send.dataset.wait=wait?'1':'0';send.disabled=wait||busy;endLabel.hidden=!chosen||!!chosen.endsOn;};
  for(const target of offered){
   const row=el('label',null,'ps-assigned-target'),radio=el('input'),text=el('span');
   radio.type='radio';radio.name='ps-assigned-target';radio.onchange=()=>{chosen=target;request=null;paint();};
   text.append(el('strong',target.email||target.name),el('small',[target.email&&target.name!=='Paket adı tapılmadı'?target.name:null,target.endsOn?'Bitir: '+day(target.endsOn):'Bitmə tarixi yoxdur'].filter(Boolean).join(' · ')));
   row.append(radio,text);list.append(row);
  }
  end.oninput=reason.oninput=()=>{request=null;paint();};
  body.append(list);if(offered.length)body.append(endLabel,reason,el('p','Köhnə hesab stok yoxlamasına keçir, müştəriyə yeni hesab və bir bildiriş gedir.','ps-assigned-hint'));
  actions.replaceChildren(button('Geri',()=>show()),send);paint();
 }
 if(!swap){body.append(el('p','Hesabı yalnız admin əvəzləyə bilər.','ps-assigned-hint'),fact('Bitir',day(report.expiresOn)));actions.append(works());return dialog;}
 async function open(){
  try{current=await swap(input({action:'open'}));show();}
  catch(error){body.replaceChildren(el('p',error.message||'Hesab yüklənmədi.'));actions.replaceChildren(works(),button('Yenidən cəhd et',()=>run(open)));}
 }
 void run(open);return dialog;
}
