import {amountCents,cancellationHeading,node,problemRefundHeading,refundMoney,refundWindow} from './cancellation-message-form.js?v=pl-1';
const uncertain=error=>!(error?.status>=400&&error.status<500);
const retryHint=' Nəticə qeyri-müəyyəndirsə, eyni təsdiqlə yenidən cəhd edin; ikinci qaytarma yaradılmayacaq.';

// Delivered order. `problem` opens the reported account of the problem window;
// both entries run the same cancellation.
export async function openCompletedRefund(id,{api,updated,returnFocus=document.activeElement,problem=null}){
 if(document.querySelector('.completedRefundDialog'))return;
 const view=refundWindow({heading:problem?problemRefundHeading:cancellationHeading,returnFocus});
 const {dialog,form,list,amount,box,wrong,choices,reason,result,error,submit}=view;
 const url='/api/admin/payment-orders/'+id+'/completed-refund';
 const post=body=>api(url,{method:'POST',body:JSON.stringify(body)});
 const units=[];
 let preview=null,quote=null,full=0,term=null,turn=0,timer=0,confirmed=null,tried=false;
 const whole=node('button'),days=node('button');whole.type=days.type='button';choices.append(whole,days);
 const label=cents=>problem?refundMoney(cents)+' geri qaytar':'Ləğv et və '+refundMoney(cents)+' qaytar';
 submit.textContent=problem?'Geri qaytar':'Ləğv et';
 const selection=()=>preview.lines.flatMap(line=>{
  const ordinals=units.filter(unit=>unit.index===line.index&&unit.check.checked).map(unit=>unit.ordinal);
  return ordinals.length?[{index:line.index,quantity:ordinals.length,ordinals}]:[];
 });
 const subject=()=>{
  const chosen=units.filter(unit=>unit.check.checked);
  const names=preview.lines.filter(line=>!chosen.length||chosen.some(unit=>unit.index===line.index)).map(line=>[line.title,line.plan].filter(Boolean).join(' · '));
  const rooms=chosen.filter(unit=>unit.room).map(unit=>'Otaq '+unit.room);
  view.subtitle.textContent=['№'+preview.orderCode,names.join('; '),rooms.join(', ')].filter(Boolean).join(' · ');
 };
 function facts(){
  view.facts.replaceChildren();
  view.fact('Müştəri ödəyib',refundMoney(preview.paidCents));
  if(preview.previousRefundCents>0)view.fact('Əvvəl qaytarılıb',refundMoney(preview.previousRefundCents));
  if(term)view.fact('Qalan müddət',term.remainingDays?term.remainingDays+' gün / '+term.totalDays:'Bu gün bitir');
 }
 function paint(){
  const cents=amountCents(amount.value),valid=cents!==null&&cents>0&&cents<=full;
  wrong.textContent=!quote&&!full||valid?'':cents!==null&&cents>full?'Ən çox '+refundMoney(full)+' qaytarmaq olar.':'0,01 ₼ ilə '+refundMoney(full)+' arasında məbləğ yazın.';
  box.classList.toggle('is-wrong',!!wrong.textContent);amount.setAttribute('aria-invalid',String(!!wrong.textContent));
  const day=term?.remainingDays>0&&term.cents>0;
  choices.hidden=!preview?.canEditAmount||!full;days.hidden=!day;
  whole.textContent='Tam · '+refundMoney(full);whole.setAttribute('aria-pressed',String(cents===full));
  if(day){days.textContent='Qalan '+term.remainingDays+' gün · '+refundMoney(term.cents);days.setAttribute('aria-pressed',String(cents===term.cents&&cents!==full));}
  result.hidden=!valid;
  if(valid){result.replaceChildren('Təsdiqləyən kimi ',node('b',refundMoney(cents)),' müştərinin balansına keçir, hesab müştəridə bağlanır.');submit.textContent=label(cents);}
  submit.disabled=view.busy||!valid||quote?.refundCents!==cents;
  return valid?cents:null;
 }
 function accept(data,whole){
  quote=data;full=data.fullCents;term=data.term||null;
  if(whole)amount.value=refundMoney(data.refundCents).replace(' ₼','');
  amount.readOnly=!preview.canEditAmount;box.classList.toggle('is-fixed',amount.readOnly);
  subject();facts();paint();
 }
 // Without an amount the server answers with the full one for the selection.
 async function ask(cents,{keepError=false}={}){
  const seq=++turn,lines=selection();clearTimeout(timer);quote=null;if(!keepError)error.textContent='';
  if(cents===undefined){full=0;term=null;amount.value='';amount.readOnly=true;}
  subject();paint();
  if(!lines.length){error.textContent='Ləğv olunan hissəni seçin.';return;}
  try{
   const data=await post({quote:true,lines,...(problem?{problem:{deliveryId:problem.deliveryId}}:{}),...(cents===undefined?{}:{refundCents:cents})});
   if(view.alive&&seq===turn)accept(data,cents===undefined);
  }catch(e){if(view.alive&&seq===turn)error.textContent=e.message||'Məbləğ yoxlanmadı. Yenidən yoxlayın.';}
 }
 amount.addEventListener('input',()=>{
  quote=null;++turn;clearTimeout(timer);error.textContent='';
  const cents=paint();if(cents!==null)timer=setTimeout(()=>void ask(cents),250);
 });
 const choose=cents=>{if(view.busy||confirmed)return;amount.value=refundMoney(cents).replace(' ₼','');void ask(cents);};
 whole.onclick=()=>choose(full);days.onclick=()=>choose(term.cents);
 const freeze=value=>{list.querySelectorAll('input,select').forEach(field=>{field.disabled=value||field.dataset.fixed==='true';});choices.querySelectorAll('button').forEach(button=>{button.disabled=value;});amount.readOnly=value||!preview.canEditAmount;};
 form.onsubmit=async event=>{
  event.preventDefault();
  if(view.busy||!confirmed&&!quote||submit.disabled||!view.ready())return;
  confirmed??={previewToken:quote.previewToken,reason:reason.value,lines:quote.selected.map(({index,quantity,ordinals})=>({index,quantity,ordinals})),refundCents:quote.refundCents,...(problem?{problem:{deliveryId:problem.deliveryId}}:{})};
  view.lock(true);freeze(true);submit.disabled=true;error.textContent='';
  let done=null;
  try{done=await post(confirmed);}
  catch(e){
   // The first answer was lost and the server says this part is already cancelled: it was applied.
   if(tried&&e.status===409&&/artıq/.test(e.message||''))done={ok:true,idempotent:true};
   else if(view.alive){
    error.textContent=(e.message||'Sorğunun nəticəsi alınmadı.')+(uncertain(e)?retryHint:'');
    if(uncertain(e)){tried=true;view.lock(false);reason.readOnly=true;submit.disabled=false;}
    else{const {refundCents}=confirmed;confirmed=null;view.lock(false);freeze(false);void ask(refundCents===full?undefined:refundCents,{keepError:true});}
   }
  }
  if(done){view.busy=false;if(dialog.open)dialog.close();await updated?.(done);}
 };
 try{
  const query=problem?'?'+new URLSearchParams({delivery:problem.deliveryId,...(problem.ordinal==null?{}:{unit:problem.ordinal})}):'';
  preview=await api(url+query);if(!view.alive)return;
  if(preview.repairAvailable&&(!window.MirpanelTeam||window.MirpanelTeam.role==='staff'))return repairWindow(view,preview,{post,updated});
  const available=preview.units.filter(unit=>!unit.cancelled),chosen=new Set((preview.selected||[]).flatMap(line=>line.ordinals.map(ordinal=>line.index+':'+ordinal)));
  const quantity=node('select'),quantityLabel=node('label','Neçə ədəd ləğv edilsin?');
  for(let n=1;n<=available.length;n++)quantity.append(node('option',String(n)));
  quantityLabel.append(quantity);
  const single=available.length<2;
  if(!single&&!preview.recoveryFullOnly&&!problem)list.append(quantityLabel);
  for(const unit of available){
   const line=preview.lines[unit.index],row=node('label',null,'completedRefundLine'),check=node('input');
   check.type='checkbox';check.checked=preview.recoveryFullOnly===true||chosen.has(unit.index+':'+unit.ordinal);
   // The reported account itself always stays selected in the problem window.
   check.dataset.fixed=String(preview.recoveryFullOnly===true||!!problem&&check.checked);check.disabled=check.dataset.fixed==='true';
   check.onchange=()=>{quantity.selectedIndex=units.filter(x=>x.check.checked).length-1;void ask();};
   row.append(check,node('span',unit.room?'Otaq '+unit.room:line.title+' · '+line.plan+' · '+(unit.ordinal+1)));
   units.push({...unit,check});if(!single)list.append(row);
  }
  quantity.onchange=()=>{
   for(const [index,unit] of units.entries())unit.check.checked=index>=units.length-Number(quantity.value);
   void ask();
  };
  if(preview.previewToken)accept(preview,true);else await ask();
 }catch(e){if(view.alive){amount.placeholder='—';error.textContent=e.message||'Qaytarma məlumatı alınmadı.';}}
}

function repairWindow(view,preview,{post,updated}){
 const repair=node('button','Qalan otağı bərpa et');repair.type='button';
 view.subtitle.textContent=['№'+preview.orderCode,preview.lines.map(line=>line.title+' · '+line.plan).join('; ')].join(' · ');
 view.result.hidden=false;view.result.textContent='Bu əməliyyat yalnız otaq təyinatını bərpa edir. Pul qaytarılmır.';
 view.amountLabel.hidden=view.reasonLabel.hidden=view.submit.hidden=true;view.actions.append(repair);
 repair.onclick=async()=>{
  if(view.busy)return;view.lock(true);repair.disabled=true;
  try{
   const result=await post({repair:true});
   if(result.reviewRequired){view.error.textContent='Otağın əvvəlki təyinatını təsdiqləmək mümkün olmadı.';return;}
   view.busy=false;view.dialog.close();await updated?.();
  }catch(e){view.error.textContent=e.message;}
  finally{view.lock(false);repair.disabled=false;}
 };
 repair.focus();
}

// Paid but not delivered yet: the same window with a fixed, always full amount.
export function openPendingCancellation(id,{api,updated,returnFocus=document.activeElement}){
 if(document.querySelector('.completedRefundDialog'))return Promise.resolve();
 const view=refundWindow({heading:cancellationHeading,returnFocus}),url='/api/admin/payment-orders/'+id+'/cancel-fulfillment';
 const {dialog,amount,box,submit,reason,error,result}=view;box.classList.add('is-fixed');
 let preview=null;
 view.form.onsubmit=async event=>{
  event.preventDefault();if(view.busy||!preview||!view.ready())return;
  view.lock(true);submit.disabled=true;error.textContent='';
  try{
   await api(url,{method:'POST',body:JSON.stringify({previewToken:preview.previewToken,reason:reason.value})});
   view.busy=false;dialog.close();await updated?.();
  }catch(e){if(view.alive){error.textContent=(e.message||'Sorğunun nəticəsi alınmadı.')+(uncertain(e)?retryHint:'');view.lock(false);submit.disabled=false;}}
 };
 void api(url).then(data=>{
  if(!view.alive)return;preview=data;
  const money=refundMoney(data.refundCents),wallet=data.refundStatus==='wallet_refunded';
  view.subtitle.textContent=['№'+data.orderCode,(data.lines||[]).map(line=>[line.title||'Məhsul',line.plan,line.quantity>1&&line.quantity+' ədəd'].filter(Boolean).join(' · ')).join('; ')].filter(Boolean).join(' · ');
  if(Number.isSafeInteger(data.paidCents))view.fact('Müştəri ödəyib',refundMoney(data.paidCents));
  view.fact('Ödəniş üsulu',data.method);
  amount.value=money.replace(' ₼','');result.hidden=false;
  if(wallet){result.replaceChildren('Təsdiqləyən kimi ',node('b',money),' müştərinin balansına keçir, sifarişin bu hissəsi bağlanır.');submit.textContent='Ləğv et və '+money+' qaytar';}
  else{view.amountLabel.firstChild.textContent='Əl ilə karta qaytarılacaq məbləğ';result.replaceChildren('Əl ilə karta qaytarılacaq: ',node('b',money),'. Köçürmə avtomatik icra edilmir.');submit.textContent='Ləğvi təsdiqlə';}
  submit.disabled=false;
 }).catch(e=>{if(view.alive){amount.placeholder='—';error.textContent=e.message||'Ləğv məlumatı alınmadı.';}});
 return new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
}
