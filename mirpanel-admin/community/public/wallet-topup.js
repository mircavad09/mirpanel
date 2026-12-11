import {topupAmountText} from '/community-assets/topup-amount.js?v=topup-20261104';
export const topupReviewTime='15–20 dəqiqə';
const name=m=>m.providerName||m.provider||String(m.displayName||'Bank kartı').replace(/\s+[•*].*$/,'').trim();
const last4=m=>String(m.last4||m.maskedNumber||'').replace(/\D/g,'').slice(-4);
const bank=m=>String(m.backgroundUrl||'').match(/^\/api\/payments\/bank-backgrounds\/(kapital|m10|abb|leo)\?/)?.[1]||(/m10/i.test(name(m))?'m10':['kapital','abb','leo'].includes(m.theme)?m.theme:'neutral');
const fallback=(el,m)=>el('strong',name(m),'wallet-bank-name');
const paymentMethods=[
 ['Kartdan karta','Kart nömrəsinə köçürmə','<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-14 5h4"/>'],
 ['Apple Pay','Apple Wallet','<path d="M15 4c.6-.8 1-1.8.9-2.8-1 .1-2 .7-2.6 1.4-.6.7-1 1.6-.9 2.5M19 9c-1.7.9-2.3 2.8-1.7 4.3.4 1.1 1.1 1.8 2.2 2.2-.5 1.7-2 4.5-3.8 4.5-1.2 0-2-.7-3.4-.7s-2.2.7-3.4.7C6.8 20 4 15.3 4 11.8c0-3 1.8-5 4.2-5 1.4 0 2.6.7 3.6.7 1.2 0 2.2-.7 3.6-.7 1.5 0 2.7.7 3.6 2.2Z"/>'],
 ['Google Pay','Google Wallet','<path d="M18.4 6A8 8 0 1 0 20 12h-8"/>'],
 ['M10','Elektron pulqabı','<path d="M6 8v8m0-8 4 5 4-5v8m4-6 2-2v8"/>'],
 ['Bank kartı','Kartla ödəniş','<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 11h4v3H7zm8 4h2"/>'],
 ['Hesaba köçürmə','IBAN','<path d="m3 8 9-5 9 5H3Zm1 12h16M7 11v6m5-6v6m5-6v6"/>']
];
function background(el,n,m){const u=String(m.backgroundUrl||'');if(!/^\/api\/payments\/bank-backgrounds\/(kapital|m10|abb|leo)\?v=[a-zA-Z0-9%_.:-]+$/.test(u))return;const img=el('img');img.src=u;img.alt='';img.className='wallet-bank-image';img.decoding='async';img.onload=()=>n.classList.add('has-bank-art');img.onerror=()=>{n.classList.remove('has-bank-art');img.remove();};n.prepend(img);}
export function drawBankChoices({el,button,grid,methods,selected='',onSelect}){
 grid.replaceChildren();
 for(const m of methods){
  const b=button('',()=>{for(const node of grid.children)node.setAttribute('aria-pressed',String(node===b));onSelect(m.id);});
  const digits=last4(m);b.className='wallet-bank-choice bank-'+bank(m);b.setAttribute('aria-label',name(m)+', son dörd rəqəm '+digits);b.setAttribute('aria-pressed',String(selected===m.id));b.append(fallback(el,m));
  background(el,b,m);const info=el('span',null,'wallet-bank-choice-info');info.append(el('span',m.type==='wallet'?'Elektron cüzdan':'Bank kartı'));if(digits)info.append(el('span','•••• '+digits));b.append(info,el('span','✓','wallet-bank-check'));grid.append(b);
 }
 if(!methods.length)grid.append(el('p','Hazırda aktiv ödəniş kartı yoxdur.','shop-muted'));
}
export function orderBankDetail({el,button,method,amount,onChange,onCopy}){
 const panel=el('article',null,'wallet-bank-detail bank-'+bank(method)),head=el('div',null,'wallet-bank-head'),change=button('Kartı dəyiş',onChange);
 head.append(fallback(el,method),change);panel.append(head);background(el,panel,method);
 const fields=el('div',null,'wallet-bank-fields'),holder=el('div'),total=el('div');holder.append(el('small','Sahib'),el('strong',method.holder||'Göstərilməyib'));total.append(el('small','Köçürüləcək məbləğ'),el('strong',amount));fields.append(holder,total);
 const number=el('div',null,'wallet-bank-number'),copy=button('Kopyala',()=>onCopy(method.number,copy));number.append(el('span',method.number),copy);panel.append(fields,number);
 return {panel,change};
}
export function createWalletTopup({el,button,api,run,money,methods,profile,getCents,onComplete,onBusy,restoreCents,signal,isClosed}){
 document.body.classList.remove('wallet-topup-active');signal.addEventListener('abort',()=>document.body.classList.remove('wallet-topup-active'),{once:true});
 const root=el('section',null,'shop-card wallet-topup'),title=el('h2','Ödəniş üsulu'),tiles=el('div',null,'wallet-method-tiles'),open=button('',()=>{selectDigital(null);void refreshCards();}),selection=el('div',null,'wallet-bank-selection'),grid=el('div',null,'wallet-bank-grid'),stage=el('div'),notice=el('p','','shop-error');
 function makeTile([label,description,path],tile){
  const icon=el('span',null,'checkout-icon');
  icon.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
  tile.className='wallet-method-tile';
  const title=el('strong',label);tile.append(icon,title,el('small',description));
  return title;
 }
 // 2×2: Kartdan karta · Bank kartı · Apple Pay · Birbank. Digital tiles replace their placeholder once the
 // server confirms the capability (wallet-selection.js). "Daha çox göstər": other live wallets, then
 // M10 and IBAN as "Tezliklə".
 const PRIMARY=['card','apple-pay','birbank'];
 {const [label,description]=paymentMethods[0];makeTile(paymentMethods[0],open);open.setAttribute('aria-label',label);open.setAttribute('aria-description',description);
  const check=el('span','✓','wallet-method-check');check.setAttribute('aria-hidden','true');open.append(check);tiles.append(open);}
 const placeholderModel={card:paymentMethods[4],'apple-pay':['Apple Pay','',paymentMethods[1][2]],birbank:['Birbank','','<path d="M7 3h6a5 5 0 0 1 0 10H7m0-2h7a5 5 0 0 1 0 10H7V3Z"/>']};
 for(const method of PRIMARY){const tile=button('',null);makeTile(placeholderModel[method],tile);tile.disabled=true;tile.dataset.placeholder=method;tile.append(el('small','Hazırda mövcud deyil','wallet-method-unavailable'));tiles.append(tile);}
 const more=el('div',null,'wallet-method-more'),moreGrid=el('div',null,'wallet-method-tiles wallet-method-more-grid'),moreToggle=button('Daha çox göstər',()=>{const open=moreGrid.hidden;moreGrid.hidden=!open;moreToggle.setAttribute('aria-expanded',String(open));});
 moreToggle.className='checkout-other-toggle wallet-method-more-toggle';moreGrid.id='wallet-more-'+crypto.randomUUID();moreGrid.hidden=true;moreToggle.setAttribute('aria-controls',moreGrid.id);moreToggle.setAttribute('aria-expanded','false');
 {const chevron=el('span',null,'checkout-other-chevron');chevron.setAttribute('aria-hidden','true');moreToggle.append(chevron);}
 const soon=(model,key)=>{const tile=button('',null);makeTile(model,tile);tile.disabled=true;tile.dataset.soon=key;tile.classList.add('wallet-method-soon');tile.append(el('span','Tezliklə','wallet-method-badge'));moreGrid.append(tile);};
 soon(['M10 hesaba köçürmə','',paymentMethods[3][2]],'m10');soon(['IBAN köçürmə','',paymentMethods[5][2]],'iban');
 more.append(moreToggle,moreGrid);
 let selected='',draft=null,preparing=false,uploading=false,sending=false,file=null,attempt=null,objectUrl=null,receiptReady=false,releasePhoto=()=>{}; let available=methods,loadingCards=false;
 const transferSelected=()=>open.getAttribute('aria-pressed')==='true';
 const uid=profile?.user_id||profile?.id,key='mirpanel.topup.v2.'+uid;
 const read=()=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}},remember=v=>{try{localStorage.setItem(key,JSON.stringify(v));}catch{}},forget=()=>{try{localStorage.removeItem(key);}catch{}},alive=()=>!signal.aborted&&!isClosed();
 const proceed=button('Bu kartla davam et · —',()=>run(async()=>{notice.textContent='';const cents=getCents();if(!selected)throw Error('Ödəniş kartını seçin.');preparing=true;proceed.disabled=open.disabled=true;for(const b of grid.children)b.disabled=true;onBusy(true);try{const input=topupAmountText(cents)+':'+selected,old=read(),requestId=old?.input===input?old.requestId:crypto.randomUUID();remember({input,requestId,cents,methodId:selected});const d=await api('/topup',{amount:topupAmountText(cents),methodId:selected,requestId,allowFallback:true});remember({input,requestId,cents,methodId:selected,id:d.id});if(!alive())return;if(d.status!=='draft'){await completed(d);return;}if(draft?.id!==d.id){file=null;attempt=null;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;}draft=await api('/topup?id='+d.id);selected=draft.methodId;receiptReady=draft.receiptUploaded;await detail();}catch(e){if(e.code==='TOPUP_CARD_UNAVAILABLE')void refreshCards();throw e;}finally{preparing=false;open.disabled=false;for(const b of grid.children)b.disabled=false;onBusy(false);updateAmount();}}),true);
 function updateAmount(){let cents;try{cents=getCents();}catch{}proceed.textContent='Bu kartla davam et · '+(cents===undefined?'—':money(cents));proceed.disabled=cents===undefined||!selected||loadingCards||preparing||uploading||sending;if(draft&&!stage.hidden&&stage.children.length&&cents!==draft.cents&&!preparing&&!uploading&&!sending){stage.hidden=true;selection.hidden=false;tiles.hidden=false;open.setAttribute('aria-expanded','true');}}
 async function refreshCards(){
  if(loadingCards)return;loadingCards=true;grid.setAttribute('aria-busy','true');const loading=el('p','Kartlar yoxlanılır…','shop-muted');loading.setAttribute('role','status');grid.replaceChildren(loading);proceed.disabled=true;
  try{const result=await api('/topup/methods');if(!alive())return;available=result.methods||[];if(!available.some(m=>m.id===selected))selected='';drawCards();}
  catch(e){if(alive()){available=[];selected='';grid.replaceChildren(el('p',e.message,'shop-error'),button('Kartları yenidən yoxla',()=>void refreshCards()));}}
  finally{loadingCards=false;grid.removeAttribute('aria-busy');if(alive())updateAmount();}
 }
 function drawCards(){
  if(!available.length){grid.replaceChildren(el('p','Hazırda limiti boş olan aktiv ödəniş kartı yoxdur.','shop-muted'),button('Kartları yenidən yoxla',()=>void refreshCards()));return;}
  drawBankChoices({el,button,grid,methods:available,selected,onSelect:id=>{selected=id;updateAmount();}});
 }
 const resumeDraft=button('Əvvəlki çek müraciətinə davam et',()=>run(resume));
 open.setAttribute('aria-expanded','false');open.setAttribute('aria-pressed','false');selection.hidden=true;stage.hidden=true;
 selection.append(grid,proceed,resumeDraft);root.append(title,tiles,more,selection,stage,notice);updateAmount();
 async function completed(d){const saved=await api('/topup?id='+encodeURIComponent(d.id));if(!saved.receiptUploaded)throw Error('Çekin saxlanması təsdiqlənmədi. Yenidən cəhd edin.');if(!['reviewing','approved'].includes(saved.status))throw Error('Bu müraciətin vəziyyəti dəyişib. Tarixçəni yoxlayın.');await onComplete(saved);forget();releasePhoto();file=null;attempt=null;document.body.classList.remove('wallet-topup-active');}
 async function cancelSelection(){if(!draft||uploading||sending||preparing)return;if(!window.confirm('Bu kart seçimi bağlanacaq. Artıq köçürmüsünüzsə, ləğv etməyin; çeki təqdim edin. Davam edilsin?'))return;await api('/topup/cancel',{id:draft.id});forget();releasePhoto();draft=null;file=null;attempt=null;receiptReady=false;selected='';stage.replaceChildren();stage.hidden=true;selection.hidden=false;tiles.hidden=false;open.setAttribute('aria-expanded','true');await refreshCards();}
 async function detail(){const id=draft.id,cents=draft.cents,d=await api('/method?'+new URLSearchParams({id:draft.methodId,topup:id})).catch(e=>{if(e.code!=='TOPUP_CARD_DISABLED')throw e;return {transferBlocked:true,warning:e.message};}),listed=available.find(x=>x.id===draft.methodId),m={...listed,...d,backgroundUrl:d.backgroundUrl||listed?.backgroundUrl};if(!alive())return;releasePhoto();document.body.classList.add('wallet-topup-active');selection.hidden=true;tiles.hidden=true;stage.replaceChildren();
  const panel=el('article',null,'wallet-bank-detail bank-'+bank(m)),head=el('div',null,'wallet-bank-head'),change=button('Kartı dəyiş',()=>run(()=>cancelSelection()));head.append(fallback(el,m),change);panel.append(head);background(el,panel,m);
  const fields=el('div',null,'wallet-bank-fields'),holder=el('div'),total=el('div');holder.append(el('small','Sahib'),el('strong',d.holder||'Göstərilməyib'));total.append(el('small','Köçürüləcək məbləğ'),el('strong',money(cents)));fields.append(holder,total);panel.append(fields);
  const number=el('div',null,'wallet-bank-number'),copy=button('Kopyala',async()=>{try{const fresh=await api('/method?'+new URLSearchParams({id:draft.methodId,topup:id}));await navigator.clipboard.writeText(fresh.number);copy.textContent='Kopyalandı';}catch(e){if(e.code==='TOPUP_CARD_DISABLED'){await detail();return;}notice.textContent='Kopyalama alınmadı. Kart nömrəsini seçib kopyalayın.';}});number.append(el('span',d.number),copy);if(d.transferBlocked)panel.append(el('p',d.warning,'shop-error'));else panel.append(number);
  const steps=el('section',null,'wallet-topup-steps'),list=el('ol');steps.append(el('h3','Addımlar'),list);for(const t of (d.transferBlocked?['Artıq köçürmüsünüzsə, çeki seçib operatora təqdim edin. Yeni köçürmə üçün başqa kart seçin.']:['Yuxarıdakı kart nömrəsini kopyalayın.','Seçdiyiniz məbləği həmin karta köçürün.','“Qalereyadan çek seç” düyməsinə basın.','Ödəniş çekini seçib yükləyin, sonra “Balans əlavə et” düyməsinə basın.','Operator müraciətinizi yoxlayacaq. Təsdiq təxminən '+topupReviewTime+' çəkə bilər.']))list.append(el('li',t));
  const box=el('section',null,'wallet-receipt'),input=el('input'),pick=button('Qalereyadan çek seç',()=>input.click(),true),info=el('p','','shop-muted'),preview=el('div',null,'wallet-receipt-preview'),retry=button('Yenidən cəhd et',()=>void upload()),remove=button('Sil',()=>void clearReceipt()),replace=button('Dəyiş',()=>input.click()),controls=el('div',null,'wallet-receipt-actions');
  input.type='file';input.accept='image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf';input.hidden=true;input.setAttribute('aria-label','Çek faylı');retry.hidden=true;controls.append(replace,remove,retry);box.append(pick,input,el('p','JPG/JPEG, PNG və PDF · maksimum 5 MB','shop-muted'),preview,controls,info);info.setAttribute('role','status');notice.setAttribute('role','alert');
  let cooldownUntil=0,cooldownTimer=null,cooldownAction=null,uploadUncertain=false;
  const retrySeconds=()=>Math.max(0,Math.ceil((cooldownUntil-Date.now())/1000));
  function renderCooldown(){
   if(!alive())return;
   const seconds=retrySeconds(),busy=uploading||sending;
   retry.disabled=busy||seconds>0;
   input.disabled=pick.disabled=replace.disabled=remove.disabled=change.disabled=busy||seconds>0;
   send.disabled=busy||seconds>0||!receiptReady;
   if(seconds){
    info.textContent='Sorğu limiti dolub. '+seconds+' saniyə sonra yenidən cəhd edə bilərsiniz.';
    retry.textContent='Yenidən cəhd et · '+seconds+' san.';
   }else if(cooldownAction){
    clearInterval(cooldownTimer);cooldownTimer=null;
    info.textContent='Gözləmə bitdi. Yenidən cəhd edə bilərsiniz.';
    retry.textContent='Yenidən cəhd et';
    if(cooldownAction==='submit')send.textContent='Balans əlavə et';
    cooldownAction=null;
   }
  }
  function limited(error,action){
   if(error.status!==429)return false;
   cooldownUntil=Date.now()+Math.max(1,Number(error.retryAfter)||30)*1000;
   cooldownAction=action;retry.hidden=action!=='upload';
   clearInterval(cooldownTimer);renderCooldown();
   cooldownTimer=setInterval(renderCooldown,250);
   return true;
  }
  const send=button('Balans əlavə et',()=>run(async()=>{if(!receiptReady||uploading||sending||retrySeconds())return;sending=true;setBusy(true);try{let r;try{r=await api('/topup/submit',{id});}catch(e){if(limited(e,'submit'))return;try{const saved=await api('/topup?id='+id);if(['reviewing','approved'].includes(saved.status))r=saved;}catch{}if(!r)throw Error(e.message+' Eyni müraciəti yenidən göndərmək üçün “Balans əlavə et” düyməsinə basın.');}await completed(r);}finally{sending=false;setBusy(false);}}),true);send.disabled=!receiptReady;stage.hidden=false;stage.append(panel,steps,box,send,button('Kart seçimini ləğv et',()=>run(()=>cancelSelection())),el('p','Kart seçimi vaxta görə bitmir. Balans yalnız operator təsdiqindən sonra artırılır. Göstərilən vaxt təxminidir.','shop-muted'));
  function revoke(){if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}}
  function show(){preview.replaceChildren();if(file){if(file.type.startsWith('image/')){revoke();objectUrl=URL.createObjectURL(file);const img=el('img');img.src=objectUrl;img.alt='Seçilmiş çekin önizləməsi';preview.append(img);}preview.append(el('span',file.name));}else if(receiptReady)preview.append(el('span','Əvvəl yüklənmiş çek'));controls.hidden=!file&&!receiptReady;info.textContent=receiptReady?'Çek uğurla yükləndi':'';send.disabled=!receiptReady;}
  function setBusy(b){uploading=b;onBusy(b);renderCooldown();updateAmount();}
  async function clearReceipt(){if(uploading||sending||retrySeconds())return;setBusy(true);try{await api('/topup/receipt/remove',{id});receiptReady=false;file=null;attempt=null;input.value='';revoke();retry.hidden=true;show();}catch(e){if(!limited(e,'remove'))info.textContent=e.message;}finally{setBusy(false);}}
  async function recoverUpload(){
   const saved=await api('/topup?id='+id);
   receiptReady=Boolean(saved.receiptUploaded&&saved.receiptRequestId===attempt);
   return receiptReady;
  }
  async function upload(){
   if(uploading||sending||!file||retrySeconds())return;
   receiptReady=false;send.disabled=true;retry.hidden=true;
   if(file.size>5242880){info.textContent='Fayl maksimum 5 MB ola bilər.';return;}
   if(!['image/jpeg','image/png','application/pdf'].includes(file.type)&&!/^.*\.(?:jpe?g|png|pdf)$/i.test(file.name)){
    info.textContent='JPG/JPEG, PNG və ya PDF faylı seçin.';return;
   }
   setBusy(true);info.textContent='Çek yüklənir…';
   try{
    if(uploadUncertain&&await recoverUpload()){
     info.textContent='Çek uğurla yükləndi';return;
    }
    const result=await api('/receipt?kind=topup&id='+id+'&attempt='+attempt,undefined,{file,timeout:105000});
    if(!result.receiptUploaded)throw Error('Çekin saxlanması təsdiqlənmədi.');
    if(alive()){receiptReady=true;uploadUncertain=false;info.textContent='Çek uğurla yükləndi';}
   }catch(e){
    if(!alive())return;
    uploadUncertain=true;
    if(limited(e,'upload'))return;
    try{await recoverUpload();}catch(recovery){if(limited(recovery,'upload'))return;}
    info.textContent=receiptReady?'Çek uğurla yükləndi':e.status?e.message:'Çek yüklənmədi. Bağlantını yoxlayın və yenidən cəhd edin.';
    retry.hidden=receiptReady;
   }finally{if(alive())setBusy(false);}
  }
  input.onchange=()=>{const next=input.files[0];if(!next||uploading||sending||retrySeconds()||next===file)return;file=next;attempt=crypto.randomUUID();uploadUncertain=false;receiptReady=false;show();void upload();};show();signal.addEventListener('abort',revoke,{once:true});const stopCooldown=()=>clearInterval(cooldownTimer);
  signal.addEventListener('abort',stopCooldown,{once:true});
  releasePhoto=()=>{signal.removeEventListener('abort',revoke);signal.removeEventListener('abort',stopCooldown);stopCooldown();revoke();};
 }
 async function resume(){
  const old=read();if(!old?.id&&!old?.requestId){await refreshCards();return;}
  preparing=true;open.disabled=resumeDraft.disabled=true;onBusy(true);updateAmount();
  try{
   let id=old.id;
   if(!id){
    const recovered=await api('/topup',{amount:topupAmountText(old.cents),methodId:old.methodId,requestId:old.requestId,allowFallback:true});
    id=recovered.id;remember({...old,id});
   }
   const s=await api('/topup?id='+encodeURIComponent(id));if(!alive())return;
   if(s.status!=='draft'){if(['reviewing','approved'].includes(s.status))await completed(s);else forget();return;}
   if(!transferSelected())return;
   restoreCents(s.cents);draft=s;selected=s.methodId;receiptReady=s.receiptUploaded;await detail();
  }catch(e){
   if(e.status===404)forget();
   if(e.status!==404&&alive())notice.textContent='Əvvəlki müraciət: '+e.message;
  }finally{preparing=false;if(alive()){open.disabled=resumeDraft.disabled=false;onBusy(false);updateAmount();if(root.isConnected)await refreshCards();}}
 }
 const digital=el('div');root.insertBefore(digital,selection);
 function walletTile(method,onClick,unavailable=''){
  const model=method==='card'?paymentMethods[4]:method==='apple-pay'?['Apple Pay','',paymentMethods[1][2]]:method==='google-pay'?paymentMethods[2]:method==='m10'?['m10','',paymentMethods[3][2]]:['Birbank','Elektron pulqabı','<path d="M7 3h6a5 5 0 0 1 0 10H7m0-2h7a5 5 0 0 1 0 10H7V3Z"/>'];
  const tile=button('',()=>{if(preparing)return;selectDigital(method);onClick();}),label=makeTile(model,tile);
  if(unavailable){tile.disabled=true;tile.append(el('small',unavailable,'wallet-method-unavailable'));}
  if(['apple-pay','birbank','m10'].includes(method)){
   const logos={'apple-pay':'apple-pay-mark.svg',birbank:'birbank-symbol.svg',m10:'m10-logo.svg'};
   const image=el('img');image.src='/assets/wallet/methods/'+logos[method];image.alt='';image.width=64;image.height=40;image.decoding='async';image.className='wallet-method-logo wallet-method-logo--'+method;tile.querySelector('.checkout-icon').replaceWith(image);tile.classList.add('has-method-logo');
  }
  tile.dataset.digitalWallet=method;
  if(PRIMARY.includes(method)){const holder=tiles.querySelector('[data-placeholder="'+method+'"]');if(holder)holder.replaceWith(tile);else tiles.append(tile);}
  else{if(method==='m10')moreGrid.querySelector('[data-soon="m10"]')?.remove();moreGrid.prepend(tile);}
  tile.setAttribute('aria-pressed','false');const check=el('span','✓','wallet-method-check');check.setAttribute('aria-hidden','true');tile.append(check);
  return {tile,label};
 }
 function showDigital(active){selection.hidden=active;open.disabled=active;open.setAttribute('aria-expanded',String(!active));}
 function selectDigital(method){
  for(const tile of [...tiles.children,...moreGrid.children]){const selected=method?tile.dataset.digitalWallet===method:tile===open;tile.classList.toggle('wallet-payment-method',selected);tile.setAttribute('aria-pressed',String(selected));}
  selection.hidden=!!method;stage.hidden=!!method;open.setAttribute('aria-expanded',String(!method));
  const old=read();resumeDraft.hidden=!(old?.id||old?.requestId);
  if(method)document.body.classList.remove('wallet-topup-active');
  root.dispatchEvent(new CustomEvent('wallet-method-change',{detail:{method}}));
 }
 return{element:root,updateAmount,digital,walletTile,showDigital,selectDigital,transferSelected};
}
