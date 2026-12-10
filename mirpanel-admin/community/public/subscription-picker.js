const money=c=>(c/100).toFixed(2).replace('.',',')+' ₼';
const netflixTerms=[1,3,6];
const expiryLabel=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('.'):'Məlum deyil — admin yoxlaması lazımdır';
function pickerIcon(el){const icon=el('span',{class:'subs-picker-icon','aria-hidden':'true'});icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9M8 5.3l8 4.5"/></svg>';return icon;}
export function openSubscriptionPicker({root,row,api:request,el,button,onDone,onClose}){
 const api=(...args)=>{let timer;return Promise.race([Promise.resolve().then(()=>request(...args)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Sorğu vaxtında cavab vermədi. Eyni müraciəti yenidən yoxlayın.')),25000);})]).finally(()=>clearTimeout(timer));};
 const dialog=el('dialog',{class:'subs-picker subs-package-picker','aria-label':'Abunəliyi yenilə'}),content=el('div',{class:'subs-picker-content'}),status=el('p',{role:'status','aria-live':'polite'}),footer=el('footer'),title=el('h2',{},'Paket seç');
 let busy=false,closed=false,detached=false,seq=0,source=row,selected=null,options=[];
 const close=button('×',()=>{if(!busy)dialog.close();});close.className='subs-close';close.setAttribute('aria-label','Bağla');
 const artwork=pickerIcon(el),productName=el('p',{},row.currentTitle||row.title);
 const expiry=el('p',{class:'subs-picker-expiry'},'Cari bitmə: '+expiryLabel(row.expiresOn));
 dialog.append(el('header',{},artwork,el('div',{class:'subs-picker-heading'},title,productName,expiry),close),content,status,footer);root.append(dialog);dialog.showModal();
 const alive=()=>!closed&&dialog.open,action=(text,fn,primary=false)=>{const b=button(text,fn);if(primary)b.className='subs-next';return b;};
 function lock(value){busy=value;close.disabled=value;for(const n of dialog.querySelectorAll('button,input,select'))if(n!==close)n.disabled=value;}
 function error(e){status.textContent=e.message||'Məlumat alınmadı. Yenidən cəhd edin.';}
 function repurchase(){
  detached=true;title.textContent='Netflix Şəxsi';expiry.hidden=true;productName.hidden=true;
  content.replaceChildren(el('p',{},'Bu otaq artıq abunəliyə bağlı deyil.'));
  footer.replaceChildren(action('Bağla',()=>dialog.close()),el('a',{class:'subs-renew',href:source.repurchaseUrl||'/mehsul/netflix-sexsi?choosePackage=1'},'Yenidən al'));
  status.textContent='';
 }
 async function load(){const turn=++seq;status.textContent='Abunəlik yoxlanılır…';try{source=await api('/api/payments/shop/renewal',{action:'options',sourceId:row.id});if(!alive()||turn!==seq)return;if(source.roomDetached){repurchase();return;}expiry.textContent='Cari bitmə: '+expiryLabel(source.expiresOn);if(source.renewalBlocked||['reserved','pending','preparing'].includes(source.renewalStatus)){content.replaceChildren(el('p',{},source.openRenewal?.orderCode?'Yeniləmə müraciəti № '+source.openRenewal.orderCode+' · '+(source.openRenewal.paid?'Ödənilib — icra gözləyir':'Ödənişin nəticəsi yoxlanılır'):source.renewalMessage||'Bu abunəlik üçün açıq yeniləmə mövcuddur.'));if(source.openRenewal?.canResume===true){const a=el('a',{href:'/odenis/epoint/odeme?ref='+encodeURIComponent(source.openRenewal.id)},'Mövcud ödəniş cəhdi');content.append(a);}footer.replaceChildren(action('Vəziyyəti yenilə',load),action('Bağla',()=>dialog.close()));status.textContent='';return;}options=(source.options||[]).filter(x=>x.canRenew&&Number.isSafeInteger(x.cents)&&x.cents>0);if(source.productId==='netflix'){dialog.classList.add('subs-netflix-picker');const image=source.currentImage||source.image;if(image){const cover=el('img',{src:image,alt:'',decoding:'async'});cover.addEventListener('load',()=>artwork.replaceChildren(cover),{once:true});}options=netflixTerms.flatMap(months=>options.filter(x=>x.renewalMonths===months).slice(0,1));}packages();status.textContent='';}catch(e){if(alive()){error(e);content.replaceChildren(action('Yenidən cəhd et',load));}}}
 function packages(){title.textContent='Paket seç';content.replaceChildren();footer.replaceChildren();const grid=el('div',{class:'subs-options',role:'group','aria-label':'Uyğun paketlər','data-count':options.length});
  for(const o of options){const chosen=selected?.index===o.index,display=chosen?selected:o,b=action('',()=>{if(source.productId==='netflix'){selected=o;packages();dialog.querySelector('[data-plan-index="'+o.index+'"]')?.focus();}else void select(o);}),radio=el('span',{class:'subs-package-radio','aria-hidden':'true'},chosen?'✓':''),info=el('span',{class:'subs-package-info'},el('strong',{},o.label)),price=el('span',{class:'subs-package-price'},el('strong',{},money(display.cents)));
   if(Number.isSafeInteger(o.oldCents)&&o.oldCents>display.cents)price.append(el('del',{},money(o.oldCents)));
   const badges=el('span',{class:'subs-package-badges'});if(o.instant===true)badges.append(el('small',{class:'subs-instant'},'Anında'));if(o.bestValue===true)badges.append(el('small',{class:'subs-best'},'Ən sərfəli'));if(badges.childNodes.length)info.append(badges);
   b.dataset.planIndex=o.index;b.classList.toggle('subs-package-wide',o.label.length>52);b.setAttribute('aria-pressed',String(chosen));b.append(radio,info,price);grid.append(b);
  }content.append(grid);if(!options.length)content.append(el('p',{},'Hazırda uyğun aktiv paket yoxdur.'));
  footer.append(action('Ləğv et',()=>dialog.close()));
  if(source.productId==='netflix'){const next=action('Davam et',netflixRoom,true);next.disabled=!selected;footer.append(next);}
 }
 async function netflixRoom(){
  if(busy||!selected)return;lock(true);
  try{
   const quote=await api('/api/payments/shop/renewal',{action:'existing-quote',sourceId:source.id,productId:source.productId,expiresOn:source.expiresOn,planIndex:selected.index});
   if(!alive())return;
   title.replaceChildren('Netflix Şəxsi · ',el('span',{class:'subs-renewal-green'},'Yeniləmə'));productName.hidden=true;
   expiry.textContent='Mövcud bitmə: '+expiryLabel(source.expiresOn);expiry.classList.add('subs-netflix-expiry');
   const name=el('input',{type:'text',maxlength:400,autocomplete:'off',required:''}),pin=el('input',{type:'text',autocapitalize:'off',spellcheck:'false',inputmode:'numeric',maxlength:4,pattern:'[0-9]{4}',autocomplete:'off',required:''}),form=el('form',{class:'subs-netflix-fields'});
   form.append(el('strong',{class:'subs-renewal-green'},quote.plan||selected.label),
    el('p',{},'Otağınızın adını və kodunu qeyd edin. Məlumatları dəyişmisinizsə, hazırda istifadə etdiyiniz adı və kodu yazın.'),
    el('label',{},'Otağın adı',name),el('label',{},'Otaq kodu (4 rəqəm)',pin));
   const go=el('button',{type:'submit',class:'subs-next'},'Davam et');
   form.append(go);form.addEventListener('submit',e=>{e.preventDefault();if(!name.value.trim()){status.textContent='Otağın adını daxil edin.';name.focus();return;}void select(selected,{roomName:name.value.trim(),roomCode:pin.value});});
   content.replaceChildren(form);footer.replaceChildren(action('Ləğv et',()=>dialog.close()));status.textContent='';lock(false);name.focus({preventScroll:true});
  }catch(e){if(alive()){lock(false);if(e.code==='NETFLIX_ROOM_DETACHED')repurchase();else{packages();error(e);}}}
 }
 async function select(o,roomChanges=null){if(busy)return;lock(true);status.textContent=roomChanges?'Otaq məlumatları yoxlanılır…':'Paket səbətə əlavə olunur…';try{const {ensureCart}=await import('/cart-ready.js?v=renewal-cart-20261206');const cart=await ensureCart(),saved=await api('/api/payments/shop/renewal',{action:'cart-select',sourceId:source.id,productId:source.productId,expiresOn:source.expiresOn,planIndex:o.index,...(roomChanges?{roomChanges}:{})});if(!alive())return;cart.commitDraft(saved,{productId:saved.productId,planIndex:saved.planIndex,quantity:1});busy=false;dialog.close();cart.open();}catch(e){if(alive()){lock(false);if(e.code==='NETFLIX_ROOM_DETACHED')repurchase();else error(e);}}}
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{closed=true;seq++;dialog.remove();onClose?.();if(detached)onDone?.();},{once:true});void load();return dialog;
}
