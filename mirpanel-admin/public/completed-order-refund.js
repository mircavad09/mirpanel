import {cancellationHeading,cancellationMessageField} from './cancellation-message-form.js?v=single-message-20261206-v2';
export async function openCompletedRefund(id,{api,updated,returnFocus=document.activeElement}){
 if(document.querySelector('.completedRefundDialog'))return;
 const previous=returnFocus,dialog=document.createElement('dialog'),form=document.createElement('form');dialog.className='paymentActionDialog completedRefundDialog';form.className='paymentActionDialogCard';dialog.append(form);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const money=n=>(n/100).toFixed(2).replace('.',',')+' ₼';
 const allUnits=[];
 const title=el('h2',cancellationHeading),notice=el('p','Məbləğ müştərinin MirPanel balansına qaytarılacaq. Bank kartına qaytarma edilməyəcək.','warningBox'),summary=el('dl'),list=el('div',null,'completedRefundLines'),{label:reasonLabel,input:reason}=cancellationMessageField(),error=el('p','', 'bad'),actions=el('div',null,'paymentOrderActions'),close=el('button','Geri','btn'),submit=el('button','Ləğvi təsdiqlə','btn danger');
 error.setAttribute('role','alert');close.type='button';submit.type='submit';submit.disabled=true;actions.append(close,submit);form.append(title,notice,summary,list,reasonLabel,error,actions);document.body.append(dialog);dialog.showModal();
 reason.addEventListener('input',()=>reason.setCustomValidity(''));
 let alive=true,busy=false,turn=0,preview=null,quote=null,selection=[],confirmedPayload=null;
 const cleanup=()=>{alive=false;++turn;dialog.remove();requestAnimationFrame(()=>{if(previous?.isConnected)previous.focus({preventScroll:true});});};
 dialog.addEventListener('close',cleanup,{once:true});dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});close.onclick=()=>{if(!busy)dialog.close();};
 function amounts(){summary.replaceChildren();for(const [label,cents]of [['Müştərinin ödədiyi məbləğ',preview.paidCents],['Əvvəl qaytarılıb',preview.previousRefundCents],['Balansa qaytarılacaq',quote?.refundCents??0]]){const row=el('div');row.append(el('dt',label),el('dd',money(cents)));summary.append(row);}}
 async function recalculate(){
  const seq=++turn;quote=null;submit.disabled=true;error.textContent='';
  selection=preview.lines.flatMap(line=>{
   const ordinals=allUnits.filter(unit=>unit.index===line.index&&unit.check.checked).map(unit=>unit.ordinal);
   return ordinals.length?[{index:line.index,quantity:ordinals.length,ordinals}]:[];
  });
  amounts();if(!selection.length)return;
  try{const data=await api('/api/admin/payment-orders/'+id+'/completed-refund',{method:'POST',body:JSON.stringify({quote:true,lines:selection})});if(!alive||seq!==turn)return;quote=data;amounts();submit.disabled=false;}
  catch(e){if(alive&&seq===turn)error.textContent=e.message||'Məbləğ yoxlanmadı. Seçimi yenidən yoxlayın.';}
 }
 try{
  preview=await api('/api/admin/payment-orders/'+id+'/completed-refund');if(!alive)return;
  title.textContent=cancellationHeading;notice.textContent='Sifariş №'+preview.orderCode+'. '+preview.lines.map(l=>l.title+' · '+l.plan).join('; ')+'. Məbləğ müştərinin MirPanel balansına qaytarılacaq. Bank kartına qaytarma edilməyəcək.';amounts();
  if(preview.repairAvailable&&(!window.MirpanelTeam||window.MirpanelTeam.role==='staff')){
   const repair=el('button','Qalan otağı bərpa et','btn');repair.type='button';
   repair.onclick=async()=>{
    if(busy)return;busy=true;repair.disabled=true;
    try{
     const result=await api('/api/admin/payment-orders/'+id+'/completed-refund',{method:'POST',body:JSON.stringify({repair:true})});
     if(result.reviewRequired){error.textContent='Otağın əvvəlki təyinatını təsdiqləmək mümkün olmadı.';return;}
     dialog.close();await updated();
    }catch(e){error.textContent=e.message;}
    finally{busy=false;repair.disabled=false;}
   };
   notice.after(repair);
   notice.textContent='Bu əməliyyat yalnız otaq təyinatını bərpa edir. Pul qaytarılmır.';
   reasonLabel.hidden=true;submit.hidden=true;repair.focus();return;
  }
  const available=preview.units.filter(unit=>!unit.cancelled);
  const quantity=el('select'),quantityLabel=el('label','Neçə ədəd ləğv edilsin?');
  for(let n=1;n<=available.length;n++)quantity.append(el('option',String(n)));
  quantityLabel.append(quantity);
  if(available.length>1&&!preview.recoveryFullOnly)list.append(quantityLabel);
  for(const unit of available){
   const line=preview.lines[unit.index],row=el('label',null,'completedRefundLine'),check=el('input');
   check.type='checkbox';check.checked=preview.recoveryFullOnly||unit===available.at(-1);check.disabled=preview.recoveryFullOnly===true;
   check.onchange=()=>{quantity.selectedIndex=allUnits.filter(x=>x.check.checked).length-1;void recalculate();};
   row.append(check,el('span',unit.room?'Otaq '+unit.room:line.title+' · '+line.plan+' · '+(unit.ordinal+1)));
   allUnits.push({...unit,check});list.append(row);
  }
  quantity.onchange=()=>{
   for(const [index,unit] of allUnits.entries())unit.check.checked=index>=allUnits.length-Number(quantity.value);
   void recalculate();
  };
  await recalculate();reason.focus({preventScroll:true});
 }catch(e){if(alive)error.textContent=e.message||'Qaytarma məlumatı alınmadı.';}
 form.onsubmit=async e=>{e.preventDefault();if(busy||!quote||submit.disabled||!form.reportValidity())return;if(!reason.value.trim()){reason.setCustomValidity('Ləğv səbəbini yazın.');reason.reportValidity();return;}busy=true;submit.disabled=true;close.disabled=true;error.textContent='';const token=quote.previewToken;
  confirmedPayload??={previewToken:token,reason:reason.value,lines:selection.map(l=>({...l}))};
  list.querySelectorAll('input,select').forEach(n=>n.disabled=true);reason.readOnly=true;
  try{const result=await api('/api/admin/payment-orders/'+id+'/completed-refund',{method:'POST',body:JSON.stringify(confirmedPayload)});busy=false;dialog.close();await updated(result);}
  catch(e){if(alive){error.textContent=(e.message||'Sorğunun nəticəsi alınmadı.')+' Nəticə qeyri-müəyyəndirsə, eyni təsdiqlə yenidən cəhd edin; ikinci qaytarma yaradılmayacaq.';submit.disabled=false;}}
  finally{busy=false;close.disabled=false;}
 };
}
