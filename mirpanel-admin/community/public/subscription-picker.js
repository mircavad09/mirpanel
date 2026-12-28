import {node,glyph,button,pictureNode,openSheet,sheetActions,money,dayName} from './account-kit.js?v=pf-1';
const netflixTerms=[1,3,6];
const expiryText=value=>dayName(value)?'Cari müddət: '+dayName(value)+' bitir':'Cari bitmə tarixi məlum deyil';
// "Yenilə": package, its terms and then the ordinary cart. Nothing is charged here.
export function openSubscriptionPicker({root,row,api:request,balance,onDone,onClose}){
 const api=(...args)=>{let timer;return Promise.race([Promise.resolve().then(()=>request(...args)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Sorğu vaxtında cavab vermədi. Eyni müraciəti yenidən yoxlayın.')),25000);})]).finally(()=>clearTimeout(timer));};
 let closed=false,seq=0,source=row,options=[];
 const sheet=openSheet({title:'Abunəliyi yenilə',host:root,onClose:()=>{closed=true;seq++;onClose?.();onDone?.();}});
 sheet.dialog.classList.add('subs-package-picker');
 const expiry=node('span',{class:'mpa-m subs-picker-expiry'},expiryText(row.expiresOn)),content=node('div',{class:'mpa-opts'}),status=node('p',{class:'mpa-m mpa-note-line',role:'status','aria-live':'polite'}),footer=node('div',{class:'mpa-opts'});
 sheet.body.append(node('div',{class:'mpa-r mpa-bare'},pictureNode(row.currentImage||row.image),node('div',{class:'mpa-x'},node('b',{},row.currentTitle||row.title),expiry)),content,status,footer);
 const alive=()=>!closed&&sheet.open,say=text=>{status.textContent=text;};
 const close=()=>button('Ləğv et',()=>sheet.close());
 const lock=value=>{sheet.busy=value;for(const n of sheet.body.querySelectorAll('button,input'))n.disabled=value;};
 const fail=e=>say(e.message||'Məlumat alınmadı. Yenidən cəhd edin.');
 const cents=()=>{const value=balance?.();return Number.isSafeInteger(value)?value:null;};
 const wallet=()=>cents()===null?null:node('div',{class:'mpa-line subs-picker-balance'},node('span',{class:'mpa-m'},'Balansınız'),node('b',{},money(cents())));
 async function load(){
  const turn=++seq;say('Abunəlik yoxlanılır…');
  try{
   source=await api('/api/payments/shop/renewal',{action:'options',sourceId:row.id});if(!alive()||turn!==seq)return;
   expiry.textContent=expiryText(source.expiresOn);say('');
   if(source.renewalBlocked||['reserved','pending','preparing','renewal_waiting','renewed'].includes(source.renewalStatus)){
    const open=source.openRenewal;
    content.replaceChildren(node('p',{},open?.orderCode?'Yeniləmə müraciəti № '+open.orderCode+' · '+(open.paid?'Ödənilib — icra gözləyir':'Ödənişiniz təsdiqlənir, yenidən ödəməyin.'):source.renewalMessage||'Bu abunəlik üçün açıq yeniləmə mövcuddur.'));
    if(open?.paid&&open.orderCode)content.append(node('a',{class:'mpa-link',href:'/profil?tab=sifarislerim&order='+encodeURIComponent(open.orderCode)},'Sifarişə bax'));
    footer.replaceChildren(sheetActions(button('Vəziyyəti yenilə',load),button('Bağla',()=>sheet.close())));return;
   }
   options=(source.options||[]).filter(x=>x.canRenew&&Number.isSafeInteger(x.cents)&&x.cents>0);
   if(source.productId==='netflix')options=netflixTerms.flatMap(months=>options.filter(x=>x.renewalMonths===months).slice(0,1));
   packages();
  }catch(e){if(alive()&&turn===seq){fail(e);content.replaceChildren(button('Yenidən cəhd et',load));footer.replaceChildren(sheetActions(close()));}}
 }
 function packages(){
  const list=node('div',{class:'mpa-opts subs-options',role:'group','aria-label':'Uyğun paketlər'},options.map(o=>{
   const marks=[o.instant===true?'Anında':'',o.bestValue===true?'Ən sərfəli':''].filter(Boolean).map(text=>node('span',{class:'mpa-tag y'},text)),short=cents()===null?0:o.cents-cents();
   const price=node('span',{class:'mpa-sum'},Number.isSafeInteger(o.oldCents)&&o.oldCents>o.cents?node('del',{class:'mpa-m'},money(o.oldCents)):null,node('b',{class:'mpa-pr'},money(o.cents)));
   const b=button('',()=>o.terms?confirmTerms(o):void select(o),'mpa-pack-opt');b.dataset.planIndex=o.index;
   b.append(node('span',{class:'mpa-x'},node('b',{},o.label),marks.length?node('span',{class:'mpa-ac'},marks):null,short>0?node('span',{class:'mpa-m mpa-yellow'},'Balansda '+money(short)+' çatmır'):null),price,glyph('rt',17));return b;
  }));
  content.replaceChildren(options.length?node('p',{class:'mpa-m'},'Paketi seçin. Səbətə düşəcək, ödənişi orada edəcəksiniz.'):node('p',{},'Hazırda uyğun aktiv paket yoxdur.'),list);
  footer.replaceChildren(...[wallet(),sheetActions(close())].filter(Boolean));say('');
 }
 function confirmTerms(o){
  const agree=node('input',{type:'checkbox'}),next=button('Səbətə əlavə et',()=>void select(o),'mpa-b y');
  next.disabled=true;agree.onchange=()=>{next.disabled=!agree.checked;};
  content.replaceChildren(node('div',{class:'mpa-line'},node('b',{},o.label),node('b',{class:'mpa-pr'},money(o.cents))),node('div',{class:'mpa-box mpa-terms'},o.terms),
   node('label',{class:'mpa-agree'},agree,node('span',{},'Paket şərtlərini oxudum və qəbul edirəm.')));
  footer.replaceChildren(...[wallet(),sheetActions(button('Geri',packages),next)].filter(Boolean));say('');
 }
 async function select(o){
  if(sheet.busy)return;lock(true);say('Paket səbətə əlavə olunur…');
  try{
   const {ensureCart}=await import('/cart-ready.js?v=v3a-efab4782db7cb3fd');
   const cart=await ensureCart(),saved=await api('/api/payments/shop/renewal',{action:'cart-select',sourceId:source.id,productId:source.productId,expiresOn:source.expiresOn,planIndex:o.index,...(o.termsVersion?{termsVersion:o.termsVersion}:{})});
   if(!alive())return;
   cart.commitDraft(saved,{productId:saved.productId,planIndex:saved.planIndex,quantity:1});
   sheet.close(true);cart.open();
  }catch(e){if(alive()){lock(false);fail(e);}}
 }
 void load();return sheet;
}
