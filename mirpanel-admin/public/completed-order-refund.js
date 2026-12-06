export async function openCompletedRefund(id,{api,updated,returnFocus=document.activeElement}){
 if(document.querySelector('.completedRefundDialog'))return;
 const previous=returnFocus,dialog=document.createElement('dialog'),form=document.createElement('form');dialog.className='paymentActionDialog completedRefundDialog';form.className='paymentActionDialogCard';dialog.append(form);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const money=n=>(n/100).toFixed(2).replace('.',',')+' ₼';
 const title=el('h2','Sifarişi ləğv et'),notice=el('p','Məbləğ müştərinin MirPanel balansına qaytarılacaq. Bank kartına qaytarma edilməyəcək.','warningBox'),summary=el('dl'),list=el('div',null,'completedRefundLines'),reasonLabel=el('label','Ləğv səbəbi'),reason=el('textarea'),error=el('p','', 'bad'),actions=el('div',null,'paymentOrderActions'),close=el('button','Bağla','btn'),submit=el('button','Ləğv et və balansa qaytar','btn danger');
 reason.required=true;reason.maxLength=1000;reason.rows=4;reason.name='reason';reasonLabel.append(reason);error.setAttribute('role','alert');close.type='button';submit.type='submit';submit.disabled=true;actions.append(close,submit);form.append(title,notice,summary,list,reasonLabel,error,actions);document.body.append(dialog);dialog.showModal();
 const shortLabel=el('label','Qısa ləğv səbəbi'),short=el('input'),typeLabel=el('label','Növbəti addımların növü'),type=el('select'),stepsLabel=el('label','Növbəti addımlar (istəyə bağlı, hər sətirdə bir addım)'),steps=el('textarea');
 short.name='shortReason';short.required=true;short.maxLength=160;shortLabel.append(short);reasonLabel.firstChild.textContent='Ətraflı izah';
 for(const [value,text]of [['general','Ümumi — addımları özüm yazacağam'],['spotify_password_wrong','Spotify — müştərinin şifrəsi yanlışdır']]){const option=el('option',text);option.value=value;type.append(option);}typeLabel.append(type);steps.name='nextSteps';steps.rows=2;steps.maxLength=1000;stepsLabel.append(steps);form.insertBefore(shortLabel,reasonLabel);form.insertBefore(typeLabel,reasonLabel);form.insertBefore(stepsLabel,reasonLabel);
 let alive=true,busy=false,turn=0,preview=null,quote=null,selection=[],confirmedPayload=null;
 const cleanup=()=>{alive=false;++turn;dialog.remove();requestAnimationFrame(()=>{if(previous?.isConnected)previous.focus({preventScroll:true});});};
 dialog.addEventListener('close',cleanup,{once:true});dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});close.onclick=()=>{if(!busy)dialog.close();};
 function amounts(){summary.replaceChildren();for(const [label,cents]of [['Müştərinin ödədiyi məbləğ',preview.paidCents],['Əvvəl qaytarılıb',preview.previousRefundCents],['İndi balansa qaytarılacaq',quote?.refundCents??0]]){const row=el('div');row.append(el('dt',label),el('dd',money(cents)));summary.append(row);}}
 async function recalculate(){
  const seq=++turn;quote=null;submit.disabled=true;error.textContent='';
  selection=[...list.querySelectorAll('[data-refund-line]')].filter(n=>n.querySelector('[type=checkbox]').checked).map(n=>({index:Number(n.dataset.refundLine),quantity:Number(n.querySelector('[type=number]').value)}));
  amounts();if(!selection.length)return;
  try{const data=await api('/api/admin/payment-orders/'+id+'/completed-refund',{method:'POST',body:JSON.stringify({quote:true,lines:selection})});if(!alive||seq!==turn)return;quote=data;amounts();submit.disabled=false;}
  catch(e){if(alive&&seq===turn)error.textContent=e.message||'Məbləğ yoxlanmadı. Seçimi yenidən yoxlayın.';}
 }
 try{
  preview=await api('/api/admin/payment-orders/'+id+'/completed-refund');if(!alive)return;
  title.textContent='Sifariş №'+preview.orderCode+' — ləğv';amounts();
  for(const line of preview.lines){const row=el('label',null,'completedRefundLine'),check=el('input'),copy=el('span',line.title+' · '+line.plan+' · '+money(line.remainingCents)),quantity=el('input');row.dataset.refundLine=String(line.index);check.type='checkbox';check.checked=preview.lines.length===1&&line.remainingQuantity>0;check.disabled=line.remainingQuantity<=0;check.setAttribute('aria-label',line.title+' — ləğv üçün seç');quantity.type='number';quantity.min='1';quantity.max=String(line.remainingQuantity);quantity.step='1';quantity.value=String(Math.max(1,line.remainingQuantity));quantity.disabled=line.remainingQuantity<=0;quantity.setAttribute('aria-label',line.title+' — qaytarılan miqdar');check.onchange=()=>void recalculate();quantity.oninput=()=>void recalculate();row.append(check,copy,quantity);list.append(row);}
  await recalculate();reason.focus({preventScroll:true});
 }catch(e){if(alive)error.textContent=e.message||'Qaytarma məlumatı alınmadı.';}
 form.onsubmit=async e=>{e.preventDefault();if(busy||!quote||submit.disabled||!form.reportValidity())return;busy=true;submit.disabled=true;close.disabled=true;error.textContent='';const token=quote.previewToken;
  confirmedPayload??={previewToken:token,reason:reason.value,shortReason:short.value,reasonType:type.value,nextSteps:steps.value,lines:selection.map(l=>({...l}))};
  short.readOnly=true;type.disabled=true;steps.readOnly=true;
  list.querySelectorAll('input').forEach(n=>n.disabled=true);reason.readOnly=true;
  try{await api('/api/admin/payment-orders/'+id+'/completed-refund',{method:'POST',body:JSON.stringify(confirmedPayload)});busy=false;dialog.close();await updated();}
  catch(e){if(alive){error.textContent=(e.message||'Sorğunun nəticəsi alınmadı.')+' Nəticə qeyri-müəyyəndirsə, eyni təsdiqlə yenidən cəhd edin; ikinci qaytarma yaradılmayacaq.';submit.disabled=false;}}
  finally{busy=false;close.disabled=false;}
 };
}
