import {validateDetails} from './checkout-fields.js';
const money=c=>(c/100).toFixed(2).replace('.',',')+' ₼';
// Values belong only to this open flow. A payment return can recover its own
// encrypted draft, never credentials from the historical subscription.
export function openSubscriptionPicker({root,row,api,el,button,onDone,onClose,resumeDraft}){
 const dialog=el('dialog',{class:'subs-picker subs-package-picker','aria-label':'Paket seç'}),content=el('div',{class:'subs-picker-content'}),status=el('p',{role:'status','aria-live':'polite'}),footer=el('footer');
 const title=el('h2',{},'Paket seç'),product=el('p',{},row.currentTitle||row.title),image=el('span',{class:'subs-image'});image.textContent='▣';if(row.currentImage||row.image){image.textContent='';image.append(el('img',{src:row.currentImage||row.image,alt:''}));}
 const close=button('×',()=>{if(!busy)dialog.close();});close.className='subs-close';close.setAttribute('aria-label','Bağla');
 dialog.append(el('header',{},image,el('div',{},title,product),close),content,status,footer);root.append(dialog);dialog.showModal();
 let source=row,options=[],selected=null,quote=null,step='packages',busy=false,seq=0,requestId=crypto.randomUUID(),draftId=crypto.randomUUID(),accepted=false,mode='prepaid',resume=null;
 const values=new Map(),fields=()=>quote?.fields||[],ended=()=>source.expired===true;
 const alive=()=>dialog.open&&root.isConnected;
 const currentValues=()=>values.get(selected?.index)||{};
 function action(text,fn,primary=false){const b=button(text,fn);if(primary)b.className='subs-next';return b;}
 function lock(value){busy=value;close.disabled=value;for(const n of dialog.querySelectorAll('button,input,select,textarea')){if(value){n.dataset.wasDisabled=String(n.disabled);n.disabled=true;}else if(n.dataset.wasDisabled!==undefined){n.disabled=n.dataset.wasDisabled==='true';delete n.dataset.wasDisabled;}}}
 function error(e){status.textContent=e.message||'Məlumat alınmadı. Yenidən cəhd edin.';}
 function packages(){step='packages';title.textContent='Paket seç';content.replaceChildren();footer.replaceChildren();const grid=el('div',{class:'subs-options',role:'group','aria-label':'Cari paketlər'});
  for(const option of options){const choose=button('',()=>void select(option));choose.setAttribute('aria-pressed',String(selected?.index===option.index));choose.dataset.planIndex=option.index;choose.disabled=ended()&&option.canOrder===false;
   const radio=el('span',{class:'subs-package-radio','aria-hidden':'true'},selected?.index===option.index?'✓':''),info=el('span',{class:'subs-package-info'},el('strong',{},option.label)),price=el('span',{class:'subs-package-price'},el('strong',{},money(option.cents)));
   if(option.oldCents>option.cents)price.append(el('del',{},money(option.oldCents)));
   const badges=el('span',{class:'subs-package-badges'});if(option.instant===true)badges.append(el('small',{class:'subs-instant'},'ϟ Anında'));if(option.bestValue===true)badges.append(el('small',{class:'subs-best'},'Ən sərfəli'));if(option.available===0)badges.append(el('small',{},'Stokda yoxdur'));info.append(badges);choose.append(radio,info,price);grid.append(choose);
  }
  content.append(grid);if(!options.length)content.append(el('p',{class:'subs-empty'},'Hazırda alışa uyğun aktiv paket yoxdur.'));
  const next=action('Davam et'+(selected?' · '+money(selected.cents):''),()=>{if(!quote||busy)return;status.textContent='';if(fields().length)details();else payment();},true);next.disabled=!quote||busy;
  footer.append(action('Ləğv et',()=>dialog.close()),next);
 }
 async function select(option){if(busy)return;selected=option;quote=null;accepted=false;requestId=crypto.randomUUID();const turn=++seq;packages();status.textContent='Paket yoxlanılır…';
  try{const q=ended()?(await api('/api/payments/shop/quote',{items:[{productId:source.productId,planIndex:option.index,quantity:1}]})).items?.[0]:await api('/api/payments/shop/renewal',{action:'quote',sourceId:source.id,planIndex:option.index});if(!alive()||turn!==seq)return;if(!q)throw Error('Paket məlumatı alınmadı.');if(ended()&&(q.salesDisabled||q.available===0))throw Error('Bu paket hazırda stokda yoxdur.');const cents=ended()?q.unitCents:q.cents;if(!Number.isSafeInteger(cents)||cents<=0)throw Error('Paketin qiyməti əlçatan deyil.');const changed=cents!==option.cents;selected={...option,cents,label:(ended()?q.planName:q.plan)||option.label};quote=q;packages();status.textContent=changed?'Qiymət dəyişib. Yeni məbləği yoxlayıb davam edin.':'';
   if(resume&&resume.planIndex===selected.index){values.set(selected.index,resume.values||{});draftId=resume.id;resume=null;}
  }catch(e){if(alive()&&turn===seq){error(e);content.append(action('Yenidən cəhd et',()=>void select(option)));}}
 }
 function details(){step='details';title.textContent='Məlumatlar';content.replaceChildren();footer.replaceChildren();status.textContent='';const form=el('form',{class:'subs-fields',autocomplete:'off'}),controls=[];
  for(const f of fields()){const input=f.type==='select'?el('select',{name:f.key}):el(f.type==='textarea'?'textarea':'input',{name:f.key,...(f.type==='textarea'?{rows:3}:{type:f.type==='password'?'password':f.type==='email'?'email':f.type==='tel'?'tel':'text'}),autocomplete:f.type==='password'?'new-password':'off',maxlength:f.maxLength||400});if(f.type==='select')for(const v of f.options)input.append(el('option',{value:v},v));input.required=f.required;input.value=currentValues()[f.key]||'';if(f.digits){input.inputMode='numeric';input.pattern='[0-9]{'+f.digits+'}';}if(f.minLength)input.minLength=f.minLength;input.oninput=()=>values.set(selected.index,Object.fromEntries(controls.map(([key,n])=>[key,n.value])));controls.push([f.key,input]);form.append(el('label',{},el('span',{},f.label),input));if(f.description)form.append(el('small',{},f.description));}
  content.append(form);footer.append(action('Geri',packages),action('Davam et · '+money(selected.cents),()=>{if(!form.reportValidity())return;try{values.set(selected.index,validateDetails(fields(),Object.fromEntries(controls.map(([k,n])=>[k,n.value]))));payment();}catch(e){error(e);}},true));form.onsubmit=e=>{e.preventDefault();footer.lastChild.click();};
 }
 function payment(){step='payment';title.textContent='Ödəniş';content.replaceChildren();footer.replaceChildren();status.textContent='';
  const panel=el('div',{class:'subs-payment'});panel.append(el('p',{},selected.label+' · '+money(selected.cents)));
  if(!ended()){
   panel.append(el('p',{},'Planlaşdırılan başlanğıc: '+new Date(quote.dueAt).toLocaleString('az-AZ',{timeZone:'Asia/Baku'})),el('p',{},quote.method==='new_account'?'Müddət bitəndə yeni hesab təqdim ediləcək. Mövcud hesabın müddəti uzadılmır.':quote.method==='extend_existing'?'Mövcud hesabın yenilənməsi müddət bitəndə icra olunacaq.':'Operator yenilənməni müddət bitəndə tamamlayacaq.'));
   const select=el('select',{'aria-label':'Ödəniş üsulu'},el('option',{value:'prepaid'},'MirPanel balansı — indi ödə'),el('option',{value:'auto_wallet'},'MirPanel balansı — müddət bitəndə ödə'));select.value=mode;select.onchange=()=>{mode=select.value;requestId=crypto.randomUUID();accepted=false;payment();};panel.append(select);
  }else panel.append(el('p',{},'Yeni alış və təhvil yaradılacaq. Ödəniş üsulunu növbəti ekranda seçəcəksiniz.'));
  if(quote.confirmationEnabled&&quote.terms)panel.append(el('p',{class:'subs-product-terms'},quote.terms));
  const needsConsent=!ended()||quote.confirmationEnabled,check=el('input',{type:'checkbox'});check.checked=accepted;
  if(needsConsent)panel.append(el('label',{class:'subs-picker-consent'},check,ended()?' Paket şərtlərini oxudum və qəbul edirəm.':' Göstərilən paket və məbləğlə razıyam. Müddət bitəndə ödəniş seçsəm, yalnız bu yenilənmə üçün balansdan tutulmasına və balans çatmadıqda təkrar yoxlanmasına razılıq verirəm.'));
  const back=action('Geri',()=>fields().length?details():packages()),next=action(ended()?'Ödənişə keç · '+money(selected.cents):'Yenilənməni təsdiqlə · '+money(selected.cents),()=>void submit(),true);next.disabled=needsConsent&&!accepted;check.onchange=()=>{accepted=check.checked;next.disabled=!accepted;};content.append(panel);footer.append(back,next);
 }
 async function submit(){if(busy||!quote||!selected)return;const phase=step;lock(true);status.textContent='Yoxlanılır…';
  try{
   if(!ended()){const result=await api('/api/payments/shop/renewal',{sourceId:source.id,planIndex:selected.index,mode,consent:true,termsVersion:quote.termsVersion,values:currentValues(),expectedCents:selected.cents,expectedDueAt:quote.dueAt,requestId});dialog.close();onDone?.(result);return;}
   const fresh=(await api('/api/payments/shop/quote',{items:[{productId:source.productId,planIndex:selected.index,quantity:1}]})).items?.[0];if(!fresh||fresh.salesDisabled||fresh.available===0)throw Error('Bu paket hazırda stokda yoxdur.');if(fresh.unitCents!==selected.cents){selected={...selected,cents:fresh.unitCents};quote=fresh;accepted=false;lock(false);payment();status.textContent='Qiymət dəyişib. Yeni məbləği yenidən təsdiqləyin.';return;}if(fresh.termsVersion!==quote.termsVersion)throw Object.assign(Error('Paketin şərtləri dəyişib. Paketi yenidən seçin.'),{status:409});
   const saved=await api('/api/payments/shop/draft',{id:draftId,productId:source.productId,planIndex:selected.index,values:currentValues(),termsVersion:quote.termsVersion,subscriptionSourceId:source.id,subscriptionExpiresOn:source.expiresOn});
   const href='/odenis?renewDraft='+encodeURIComponent(saved.draftId);dialog.close();if(window.MirpanelNavigation)void window.MirpanelNavigation.go(href);else location.assign(href);
  }catch(e){if(alive()){lock(false);if(phase==='payment')payment();error(e);if(e.status===409){quote=null;accepted=false;footer.lastChild.disabled=true;content.append(action('Paketləri yenidən yoxla',()=>void load()));}}}
  finally{if(alive()&&busy)lock(false);}
 }
 async function load(){const turn=++seq;lock(true);content.replaceChildren(el('p',{class:'subs-empty'},'Paketlər yüklənir…'));footer.replaceChildren();status.textContent='';
  try{const fresh=await api('/api/payments/shop/renewal',{action:'options',sourceId:row.id});if(!alive()||turn!==seq)return;source=fresh;if(source.optionsUnavailable)throw Error('Satış məlumatı hazırda alınmır. Yenidən yoxlayın.');product.textContent=source.currentTitle||source.title;options=(source.options||[]).filter(o=>o.canRenew&&Number.isSafeInteger(o.cents)&&o.cents>0);if(source.renewalBlocked||['reserved','pending','preparing','renewed'].includes(source.renewalStatus))throw Error(source.renewalMessage||'Bu abunəlik üçün yenilənmə artıq qeydə alınıb.');selected=quote=null;lock(false);packages();if(resumeDraft){resume=await api('/api/payments/shop/draft?id='+encodeURIComponent(resumeDraft));resumeDraft=null;if(resume.subscriptionSource?.id!==source.id)throw Error('Qaralama bu abunəliyə aid deyil.');const option=options.find(o=>o.index===resume.planIndex);if(option)await select(option);}}
  catch(e){if(alive()){error(e);content.replaceChildren(action('Yenidən cəhd et',()=>void load()));footer.replaceChildren(action('Ləğv et',()=>dialog.close()));}}
  finally{if(alive())lock(false);close.disabled=false;}
 }
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{seq++;values.clear();dialog.remove();onClose?.();},{once:true});void load();return dialog;
}
