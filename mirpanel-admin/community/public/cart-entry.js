import {withRequestSignal,orderRequestMessage} from '/request-lifecycle.mjs?v=abort-compat-1';
import {validateDetails,validateEpinbyDetails} from './checkout-fields.js?v=pu-1';
import {ensureCart} from '/cart-ready.js?v=v3a-efab4782db7cb3fd';
import {ensureEntryStyles} from './entry-styles.js?v=epinby-recipient-20261203';
import {readOrderTerms} from './order-terms-read.js?v=terms-read-1';
let current=null;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
function spotifyIcon(kind){
 const node=el('span',null,'spotify-field-icon');node.setAttribute('aria-hidden','true');
 const paths={email:'M3 5h18v14H3z M3 6l9 7 9-7',password:'M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4',key:'M14 6a4 4 0 1 1-2 7L5 20H2v-3l7-7a4 4 0 0 1 5-4',eye:'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',hidden:'M3 3l18 18 M9 5a12 12 0 0 1 3 0c7 0 10 7 10 7a18 18 0 0 1-4 5 M6 6a18 18 0 0 0-4 6s3 7 10 7a13 13 0 0 0 4-1'};
 node.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[kind]+'"/></svg>';
 return node;
}
function playerResultCard(name,id,label){
 const card=el('div',null,'player-result-card');
 const seal=el('span',null,'player-result-seal');seal.setAttribute('aria-hidden','true');
 seal.innerHTML='<svg viewBox="0 0 64 64" focusable="false" aria-hidden="true"><defs><linearGradient id="playerSealGold" x2=".8" y2="1"><stop stop-color="#fff2af"/><stop offset=".43" stop-color="#e8b84c"/><stop offset=".65" stop-color="#bd8020"/><stop offset="1" stop-color="#f4ce71"/></linearGradient></defs><path d="M27 5q5-4 10 0l3 2q2 2 5 1h4q6 0 7 6l1 4q0 3 3 5l2 3q3 5 0 10l-2 3q-2 2-2 6l-1 4q-1 6-7 7h-4q-3 0-6 3l-3 2q-5 3-10 0l-3-2q-3-3-6-3h-4q-6-1-7-7l-1-4q0-4-2-6l-2-3q-3-5 0-10l2-3q3-2 3-5l1-4q1-6 7-6h4q3 1 5-1Z" fill="url(#playerSealGold)" stroke="#ffe095" stroke-width="1.1"/><path d="m19 33 9 9 17-18" fill="none" stroke="#1b150c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 const content=el('div',null,'player-result-content');
 const identifier=el('small',label+': ','player-result-id');
 identifier.append(el('bdi',id));
 content.append(el('span','Hesab tapıldı','player-result-title'),el('bdi',name,'player-result-name'),identifier);
 card.append(seal,content);
 return card;
}
const amount=cents=>Number.isSafeInteger(cents)?(cents/100).toFixed(2).replace('.',',')+' ₼':'';
function appendTermsText(node,text){
 for(const [i,part] of text.split('**').entries())node.append(el(i%2?'strong':'span',part));
}
const quotes=new Map(),lifetime=5000;
let quoteSession;
window.addEventListener('mirpanel:account',event=>{
 const key=event.detail?.user_id??event.detail?.id??null;
 if(quoteSession!==undefined&&key!==quoteSession){quotes.clear();current?.close();}
 quoteSession=key;
});
function preparedQuote(productId,index,{fresh=false,edit=false,full=false}={}){
 full=full||edit;
 const key=JSON.stringify([productId,index,full]),old=quotes.get(key);
 if(!edit&&old&&(!old.readyAt||!fresh&&Date.now()-old.readyAt<lifetime))return old;
 const entry={readyAt:0};
 const request=(full?withRequestSignal([],12000,async signal=>{
  const r=await fetch('/api/payments/shop/quote',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{productId,planIndex:index,quantity:1}]}),signal});
  if(!/^application\/json\b/i.test(r.headers.get('Content-Type')||''))throw Error('Sifariş xidməti düzgün cavab vermədi.');
  const d=await r.json(),q=d.items?.[0];
  if(!r.ok)throw Object.assign(Error(d.error||'Sifariş şərtləri tapılmadı.'),{status:r.status});
  if(q?.productId!==productId||q.planIndex!==index||typeof q.terms!=='string'||!q.termsVersion||!Array.isArray(q.fields))throw Error('Sifariş şərtləri tapılmadı.');
  return d;
 }):readOrderTerms(productId,index,{fresh})).then(d=>{entry.readyAt=Date.now();return d;});
 entry.request=request;
 if(!edit){
  quotes.delete(key);quotes.set(key,entry);
  if(quotes.size>8)quotes.delete(quotes.keys().next().value);
  void request.catch(()=>{if(quotes.get(key)===entry)quotes.delete(key);});
 }
 return entry;
}
export async function prepareCartEntry(product,plan){
 const index=product.plans.indexOf(plan);if(index<0)return;
 await Promise.all([preparedQuote(product.id,index).request,ensureEntryStyles(),ensureCart()]);
}
function loading(body){
 body.className='cart-entry-loading';
 const status=el('div',null,'cart-entry-skeleton');status.setAttribute('role','status');status.setAttribute('aria-label','Qaydalar hazırlanır');status.setAttribute('aria-busy','true');
 body.replaceChildren(status);
}
export async function startCartEntry(product,plan,{editLine=null,loadingDialog=null,onReady,repeatPlanName=null,repeatPlanKey=null,renewal=null,reviewBeforeCommit=false,renewalSource=null,onSaved=null,initialQuote=null,initialValues=null}={}){
 if(current){current.focus();return;}
 const index=product.plans.indexOf(plan);if(index<0)return;
 const initial=initialQuote?{readyAt:Date.now(),request:Promise.resolve({items:[initialQuote]})}:preparedQuote(product.id,index,{edit:!!editLine,fresh:repeatPlanName!==null,full:repeatPlanName!==null});void initial.request.catch(()=>{});
 // The warning is read-only. Cart initialization must not gate its display.
 // The existing commit path still awaits and capability-checks the cart.
 void ensureCart().catch(()=>{});await ensureEntryStyles();if(current){current.focus();return;}
 if(loadingDialog&&!loadingDialog.open)return;
 const life=new AbortController(),dialog=loadingDialog||el('dialog',null,'cart-entry'),head=el('header'),title=el('h2','Diqqət!'),close=el('button','×'),body=el('div'),error=el('p','','cart-entry-error');current=dialog;close.type='button';close.setAttribute('aria-label','Bağla');head.append(title,close);error.setAttribute('role','alert');dialog.replaceChildren(head,body,error);
 if(loadingDialog){dialog.removeAttribute('style');onReady?.();}
 else document.body.append(dialog);
 const reveal=()=>{if(!dialog.open)dialog.showModal();document.body.classList.add('orderConfirmationActive');};
 if(loadingDialog)reveal();
 const before=e=>{if(dialog.open||working){e.preventDefault();error.textContent='Məlumatları tamamlayın və ya pəncərəni bağlayın.';}else cleanup();};window.addEventListener('mirpanel:before-navigate',before,{signal:life.signal});
 let working=false,activeQuote=null,values={...(initialValues||{})},draftId=editLine?.draftId&&!window.MirpanelCart?.isSeparateOrder?.()?editLine.draftId:crypto.randomUUID();
 const recoverable=!editLine&&!renewal&&!renewalSource;
 const draftPath='/draft?recoverable=1';
 let pendingDraft=null,lockedDraftFields=[];
 const api=(path,data,signal,timeout=signal?18000:12000)=>withRequestSignal([life.signal,signal],timeout,async combined=>{
  const r=await fetch('/api/payments/shop'+path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,signal:combined});
  if(!/^application\/json\b/i.test(r.headers.get('Content-Type')||''))throw Error('Sifariş xidməti düzgün cavab vermədi.');
  const d=await r.json();
  if(!r.ok)throw Object.assign(Error(d.error||'Saxlama təsdiqlənmədi. Yenidən cəhd edin.'),{status:r.status,code:d.code});
  return d;
 });
 const cleanup=()=>{if(life.signal.aborted)return;life.abort();document.body.classList.remove('orderConfirmationActive');body.replaceChildren();values={};dialog.remove();if(current===dialog)current=null;};
 // A slow phone reports "close" late. The window is released at once, so the next press opens its own (AGENTS 134).
 const shut=()=>{if(dialog.open)dialog.close();cleanup();};
 close.onclick=()=>{if(!working)shut();};dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});dialog.addEventListener('close',cleanup,{once:true});
 const button=(text,fn,primary=false)=>{const b=el('button',text,primary?'cart-entry-primary':'');b.type='button';b.onclick=fn;return b;};
 async function readDraftReceipt(payload){
  try{
   const saved=await api(draftPath+'&id='+encodeURIComponent(payload.id),null,null,4000);
   return saved.draftId===payload.id&&saved.productId===payload.productId&&saved.planIndex===payload.planIndex?saved:null;
  }catch(e){if(e.status===404)return null;throw e;}
 }
 async function saveDraft(payload){
  if(!recoverable)return api('/draft',payload);
  if(pendingDraft){
   payload=pendingDraft;
   const saved=await readDraftReceipt(payload);
   if(saved)return saved;
  }
  pendingDraft=payload;
  try{
   let saved;
   try{saved=await api(draftPath,payload);}
   catch(e){if(e.code!=='CART_OWNER_REQUIRED')throw e;saved=await api(draftPath,payload);}
   if(saved.draftId!==payload.id)throw Error('Səbətə yazılma təsdiqlənmədi.');
   return saved;
  }catch(e){
   if(e.status>=400&&e.status<500&&![408,429].includes(e.status)){pendingDraft=null;throw e;}
   if(life.signal.aborted)throw e;
   const saved=await readDraftReceipt(payload).catch(()=>null);
   if(saved)return saved;
   throw e;
  }
 }
 async function commit(v){
  if(working)return;working=true;error.textContent='';const enabled=[...body.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')];enabled.forEach(control=>control.disabled=true);
  let ready;
  try{ready=await ensureCart();if(life.signal.aborted)return;if(editLine?.missingDraft&&ready.draftReplacementVersion!==1)throw Error('Səbət yenilənib. Səhifəni yeniləyib yenidən cəhd edin; səbətiniz saxlanılıb.');const saved=await saveDraft({id:draftId,productId:product.id,planIndex:index,values:v,termsVersion:activeQuote.termsVersion,...(renewalSource?{renewalKind:'existing',renewalId:renewalSource.id,renewalExpiresOn:renewalSource.expiresOn}:renewal?{renewalId:renewal.id,renewalExpiresOn:renewal.expiresOn}:{})});if(life.signal.aborted)return;ready.commitDraft({...saved,termsVersion:saved.termsVersion||activeQuote.termsVersion},{productId:product.id,planIndex:index,quantity:editLine?.quantity||1,...(renewalSource?{renewalSourceId:renewalSource.id,renewalExpiresOn:renewalSource.expiresOn}:{}),...(editLine&&draftId!==editLine.draftId?{replaceLineId:editLine.lineId||editLine.draftId}:{}),edit:!!editLine||!!renewal&&ready.read().some(x=>x.draftId===saved.draftId)});}
  catch(e){if(!life.signal.aborted){
   if(e.code==='CART_TERMS_CHANGED'||(e.status===409&&e.message==='Paketin şərtləri dəyişib. Yenidən təsdiqləyin.')){
    lockedDraftFields=[];values=v;activeQuote=null;working=false;await loadTerms(null,true);return;
   }
   reveal();error.textContent=orderRequestMessage(e);enabled.forEach(control=>control.disabled=false);
   if(pendingDraft){
    // A retry uses the exact same payload. Keep the fields visible while the
    // prior write may still be in flight, and keep the values only in memory.
    lockedDraftFields.push(...body.querySelectorAll('input:not(:disabled),select:not(:disabled),textarea:not(:disabled)'));
    lockedDraftFields.forEach(control=>control.disabled=true);
    const next=body.querySelector('button[type=submit]');if(next){next.disabled=false;next.textContent='Yenidən cəhd et';}
   }else{
    lockedDraftFields.forEach(control=>control.disabled=false);lockedDraftFields=[];
    const next=body.querySelector('button[type=submit]');if(next?.textContent==='Yenidən cəhd et')next.textContent=next.dataset.originalLabel;
   }
   if(!body.querySelector('button,input,select,textarea'))body.replaceChildren(button('Yenidən cəhd et',()=>commit(v),true));
  }return;}
  finally{working=false;}
  pendingDraft=null;shut();
  if(onSaved)onSaved();else ready.open();
 }
 function fields(){
  const fs=activeQuote.fields||[];
  if(!fs.length&&!reviewBeforeCommit)return commit({});
  reveal();
  const quote=activeQuote,checksAccount=quote.accountCheck===true;
  dialog.classList.remove('cart-entry-warning');head.replaceChildren(title,close);body.className='';title.textContent=checksAccount?'Hesab məlumatları':'Sifariş məlumatları';
  const form=el('form',null,'cart-entry-fields'),controls=new Map();
  const intro=el('p',product.title+' · '+quote.planName,'cart-entry-note');
  const spotify=product.id==='spotify'||product.id==='spotify-premium';
  dialog.classList.toggle('spotify-entry',spotify);
  if(spotify){
   title.textContent='Məlumat daxil edin';
   const heading=el('div',null,'spotify-entry-heading'),image=el('img',null,'spotify-entry-logo');
   image.src=product.image||'/assets/spotify.png';image.alt='';image.width=image.height=28;
   heading.append(title,intro);head.replaceChildren(image,heading,close);
   form.append(el('p','Spotify hesab məlumatlarınızı daxil edin','spotify-entry-intro'));
  }else form.append(intro);if(renewalSource){form.append(el('p','Yeniləmə · Mövcud bitmə: '+renewalSource.expiresOn,'cart-entry-note'));if(quote.terms)form.append(el('p',quote.terms,'cart-entry-note'));}
  if(product.id==='pubg_mobile_uc_topup')form.append(el('p','Say 1-dən çoxdursa, bütün UC eyni oyunçu ID-sinə yüklənir.','cart-entry-note'));
  let indicator,checkInput;
  const identifier=fs.find(f=>['player_id','telegram_username'].includes(f.key))?.key||fs[0]?.key;
  for(const f of fs){
   const label=el('label'),caption=el('span',f.label+(f.required?' *':''));
   let input;
   if(f.type==='select'){
    input=el('select');input.append(el('option',''));
    for(const option of f.options){const x=el('option',option);x.value=option;input.append(x);}
   }else input=el(f.type==='textarea'?'textarea':'input');
   if(input.tagName==='INPUT')input.type=['email','tel'].includes(f.type)?f.type:'text';
   input.value=values[f.key]||'';if(renewalSource&&spotify&&f.key==='email'&&values.email)input.readOnly=true;input.required=f.required;input.autocomplete='off';input.spellcheck=false;input.autocapitalize='off';
   input.maxLength=f.digits||f.maxLength;input.minLength=f.minLength;input.placeholder=f.placeholder||f.label;input.setAttribute('aria-label',f.label);
   if(product.id==='pubg_mobile_uc_topup'&&f.key==='player_id'){input.inputMode='numeric';input.pattern='[0-9]+';}
   if(f.digits){input.inputMode='numeric';input.pattern='[0-9]{'+f.digits+'}';input.addEventListener('input',()=>input.value=input.value.replace(/\D/g,'').slice(0,f.digits));}
   controls.set(f.key,input);label.append(caption);
   if(checksAccount&&f.key===identifier){
    checkInput=el('span',null,'cart-entry-check-input');
    indicator=el('span',null,'cart-entry-check-icon');indicator.setAttribute('aria-hidden','true');
    checkInput.append(input,indicator);label.append(checkInput);
   }else if(spotify&&(f.type==='email'||f.type==='password')){
    const password=f.type==='password',name=password?'Spotify hesab şifrəsi':'Spotify hesabınızın e-poçt ünvanı';
    caption.textContent=name;input.setAttribute('aria-label',name);
    input.placeholder=password?'Şifrənizi daxil edin':'example@email.com';
    const field=el('span',null,'spotify-entry-input');field.append(spotifyIcon(password?'password':'email'),input);
    if(password){
     const toggle=el('button',null,'spotify-password-toggle');toggle.type='button';
     toggle.setAttribute('aria-label','Şifrəni gizlət');toggle.setAttribute('aria-pressed','true');toggle.append(spotifyIcon('eye'));
     toggle.onclick=()=>{
      const shown=input.type==='password';input.type=shown?'text':'password';
      toggle.setAttribute('aria-label',shown?'Şifrəni gizlət':'Şifrəni göstər');toggle.setAttribute('aria-pressed',String(shown));
      toggle.replaceChildren(spotifyIcon(shown?'eye':'hidden'));
     };
     field.append(toggle);
    }
    label.append(field);
   }else label.append(input);
   if(f.description&&!spotify)label.append(el('small',f.description));
   form.append(label);
   if(spotify&&f.type==='password'){
    const help=el('aside',null,'spotify-password-help'),text=el('div');
    text.append(el('span','Spotify hesab şifrənizi bilmirsinizsə, aşağıdakı link vasitəsilə yeniləyə bilərsiniz.'));
    const reset=el('a','password-reset');reset.href='https://www.spotify.com/password-reset/';reset.target='_blank';reset.rel='noopener noreferrer';
    text.append(reset);help.append(spotifyIcon('key'),text);form.append(help);
   }
  }
  const feedback=el('div',null,'cart-entry-check-feedback');feedback.setAttribute('role','status');feedback.hidden=true;
  if(checksAccount){
   if(identifier==='player_id')checkInput.closest('label').after(feedback);
   else form.append(feedback);
  }
  const action=editLine?'Yadda saxla':'Səbətə at';
  if(reviewBeforeCommit){const review=el('label',null,'cart-entry-consent'),accept=el('input');accept.type='checkbox';accept.required=true;review.append(accept,el('span','Məlumatları və cari qiyməti təsdiqləyirəm: '+amount(quote.unitCents)));form.append(review);}
  const priced=cents=>action+(amount(cents)?' · '+amount(cents):'');
  const next=el('button',checksAccount?priced(quote.unitCents):'Davam et','cart-entry-primary');next.type='submit';next.dataset.originalLabel=next.textContent;form.append(next);
  let timer,request,turn=0,accepted=null;
  const read=()=>Object.fromEntries([...controls].map(([key,input])=>[key,input.value]));
  function showCheck(state,message=''){
   feedback.dataset.state=state;checkInput.dataset.state=state;
   checkInput.setAttribute('aria-busy',String(state==='loading'));
   indicator.textContent=state==='verified'?'✓':'';
   feedback.replaceChildren();
   if(message)feedback.append(el('p',message));
   feedback.hidden=!message;
  }
  function schedule(delay=450){
   clearTimeout(timer);request?.abort();
   const run=++turn;accepted=null;next.disabled=true;error.textContent='';showCheck('');
   const raw=read();
   const missing=fs.find(f=>f.required&&!raw[f.key]?.trim());
   if(missing){if(raw[identifier]?.trim())showCheck('invalid','«'+missing.label+'» sahəsini doldurun.');return;}
   let clean;try{clean=validateEpinbyDetails(fs,raw,product.id);}catch(e){showCheck('invalid',e.message);return;}
   timer=setTimeout(async()=>{
    if(!form.isConnected||life.signal.aborted)return;
    request=new AbortController();showCheck('loading','Hesab yoxlanılır…');
    let result;
    try{result=await api('/epinby-account',{productId:product.id,planIndex:index,termsVersion:quote.termsVersion,values:clean},request.signal);}
    catch(e){result=e.status===400||e.status===409?{state:'invalid',message:e.message}:{state:'retry',message:'Hesab yoxlanmadı. Yenidən cəhd edin.'};}
    if(run!==turn||life.signal.aborted||!form.isConnected)return;
    if(result.state==='verified'&&result.name){
     showCheck('verified');
     if(identifier==='player_id')feedback.append(playerResultCard(result.name,clean[identifier],fs.find(f=>f.key===identifier).label));
     else feedback.append(el('strong','Hesab təsdiqləndi'),el('b',result.name),el('small',clean[identifier]));
     feedback.hidden=false;
    }else{
     const unverified=product.id==='pubg_mobile_uc_topup'&&result.state==='unavailable'&&result.allowCheckout===true;
     showCheck(result.state,unverified?'Hesab adı yoxlanmır, ID-ni diqqətlə yoxlayın':result.message||'Hesab yoxlanmadı.');
     if(unverified){
      const playerId=el('strong',clean[identifier]);
      playerId.style.fontSize='20px';
      feedback.append(playerId);
     }
     if(result.state==='retry')feedback.append(button('Yenidən cəhd et',()=>schedule(0)));
    }
    if(result.allowCheckout===true&&(result.state==='unavailable'||result.state==='verified'&&result.name)){
     if(Number.isSafeInteger(result.unitCents))next.textContent=priced(result.unitCents);
     accepted=JSON.stringify(clean);
     const confirm=el('input');confirm.type='checkbox';confirm.required=true;
     const label=el('label',null,'cart-entry-recipient-confirm');
     label.append(confirm,el('span',result.state==='verified'?'Göstərilən hesabın mənim seçdiyim hesab olduğunu təsdiqləyirəm.':'Hesab adı yoxlanılmayıb. Daxil etdiyim məlumatların düzgünlüyünü təsdiqləyirəm.'));
     feedback.append(label);feedback.hidden=false;
     confirm.addEventListener('change',()=>{next.disabled=!confirm.checked;},{signal:life.signal});
    }
   },delay);
  }
  if(checksAccount){
   form.addEventListener('input',event=>{if([...controls.values()].includes(event.target))schedule();},{signal:life.signal});
   life.signal.addEventListener('abort',()=>{clearTimeout(timer);request?.abort();},{once:true});
  }
  form.onsubmit=e=>{
   e.preventDefault();if(pendingDraft){void commit(pendingDraft.values);return;}if(!form.reportValidity())return;
   try{
    const nextValues=checksAccount?validateEpinbyDetails(fs,read(),product.id):validateDetails(fs,read());
    if(checksAccount&&JSON.stringify(nextValues)!==accepted)return;
    values=nextValues;void commit(values);
   }catch(e){error.textContent=e.message;}
  };
  body.replaceChildren(form);if(checksAccount)schedule();
  if(quote.gameTerms){title.tabIndex=-1;title.focus();dialog.scrollTop=0;}
 }
 function terms(display){
  dialog.classList.remove('spotify-entry');
  reveal();
  const game=display.gameTerms;
  dialog.classList.add('cart-entry-warning');dialog.classList.toggle('cart-game-entry',!!game);body.className='cart-warning-body';title.textContent=game?'Sifariş şərtləri':'Diqqət!';
  title.id='cartEntryTitle';dialog.removeAttribute('aria-label');dialog.setAttribute('aria-labelledby',title.id);
  const icon=el('span',null,'cart-warning-icon');icon.innerHTML='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m10.3 4-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 3h.01"/></svg>';
  const heading=el('div',null,'cart-warning-heading');
  const planName=display.planName||plan.label||plan.name||(plan.months?plan.months+' ay':'Seçilmiş paket');
  heading.append(title,el('p',[product.title,planName,game&&amount(display.unitCents)].filter(Boolean).join(' · '),'cart-warning-product'));head.replaceChildren(icon,heading,close);
  const text=el('div',null,'cart-entry-terms');text.tabIndex=0;text.setAttribute('aria-label',game?'Məhsulun sifariş qaydaları':'Məhsul xəbərdarlığı');
  if(game){
   const rules=el('ul',null,'cart-game-rules');rules.setAttribute('role','list');
   for(const rule of game.rules){const li=el('li'),mark=el('span','✓','cart-game-check'),copy=el('span');mark.setAttribute('aria-hidden','true');appendTermsText(copy,rule);li.append(mark,copy);rules.append(li);}
   text.append(el('p',game.warning,'cart-game-warning'),rules);
  }
  const content=String(display.terms||'');
  let list=null;
  for(const line of content.split('\n')){if(!line.trim())continue;const bullet=/^\s*[-*•]\s+/.test(line);if(bullet&&!list){list=el('ul');text.append(list);}if(!bullet)list=null;const p=el(bullet?'li':'p');appendTermsText(p,line.replace(/^\s*[-*•]\s+/,''));(list||text).append(p);}
  if(display.note)text.append(el('p',display.note));
  const footer=el('footer',null,'cart-warning-footer'),label=el('label',null,'cart-entry-consent'),check=el('input');check.type='checkbox';
  label.append(check,el('span',game?'Oxudum və təsdiqlədim':'Xəbərdarlığı oxudum və qəbul edirəm'));
  const cancel=button('Ləğv et',()=>{if(!working)shut();}),next=button(game?'Növbəti':'Təsdiqləyirəm',async()=>{
   if(!check.checked||working)return;working=true;next.disabled=cancel.disabled=true;error.textContent='';
   try{activeQuote=display;working=false;await fields();}
   finally{working=false;next.disabled=!check.checked;cancel.disabled=false;}
  },true);
  next.disabled=true;check.onchange=()=>next.disabled=!check.checked||working;
  const actions=el('div',null,'cart-warning-actions');actions.append(cancel,next);footer.append(label,actions);body.replaceChildren(text,footer);
 }
 async function loadTerms(prepared,reaccept=false){
  error.textContent='';
  const quote=prepared||(renewalSource?{request:api('/quote',{items:[editLine]})}:preparedQuote(product.id,index,{fresh:true,edit:!!editLine,full:repeatPlanName!==null}));
  if(!quote.readyAt||reaccept||editLine)loading(body);
  try{const d=await quote.request,q=d.items[0];if(life.signal.aborted)return;
   const soldOut=q.available===0&&!(renewal&&product.id==='netflix'&&!q.salesDisabled);
   if(repeatPlanName!==null&&(q.planName!==repeatPlanName||(repeatPlanKey!==null&&q.sourcePlanKey!==repeatPlanKey)||soldOut)){
    reveal();
    error.textContent=q.available===0?'Bu paket hazırda stokda yoxdur.':'Paket dəyişib. Sifarişlərim səhifəsini yenidən açın və təkrar yoxlayın.';
    body.replaceChildren(button('Yenidən cəhd et',()=>loadTerms(null,reaccept)));return;
   }
   if(editLine?.draftId&&!reaccept){const saved=await api('/draft?id='+encodeURIComponent(editLine.draftId));if(life.signal.aborted)return;values=saved.values;activeQuote=q;if(renewalSource||saved.termsVersion===q.termsVersion){title.id='cartEntryTitle';dialog.setAttribute('aria-labelledby',title.id);fields();return;}}
   if(!editLine?.missingDraft&&(q.confirmationEnabled??(product.confirmationModal||product.orderConfirmation||{}).enabled)!==true){activeQuote=q;await fields();return;}
   if(!q.terms.trim()&&!q.gameTerms&&!editLine?.missingDraft)throw Error('Şərt mətni hazır deyil.');
   terms(q);
   if(editLine?.missingDraft)error.textContent='Köhnə qaralama artıq mövcud deyil. Şərtləri yenidən təsdiqləyin və tələb olunan məlumatları təkrar daxil edin. Digər səbət məhsulları saxlanılıb.';
   if(reaccept)error.textContent='Paketin şərtləri dəyişib. Yeni şərtləri oxuyub yenidən təsdiqləyin.';
  }catch(e){if(!life.signal.aborted){reveal();error.textContent=repeatPlanName!==null&&e.status===409?e.message:[401,403,429].includes(e.status)?e.message:'Sifariş şərtlərini almaq mümkün olmadı.';if(e.requestId)error.append(el('small',' Sorğu: '+e.requestId));body.replaceChildren(button('Yenidən cəhd et',()=>loadTerms(null,reaccept)));}}
 }
 await loadTerms(initial);
}
export async function editCartLine(line,{onSaved=null}={}){
 const response=await fetch('/api/payments/shop/draft?id='+encodeURIComponent(line.draftId),{credentials:'same-origin',cache:'no-store'});
 if(!/^application\/json\b/i.test(response.headers.get('Content-Type')||''))throw Error('Qaralama xidməti düzgün cavab vermədi. Yenidən yoxlayın.');
 const saved=await response.json(),missing=[404,410].includes(response.status);
 if(!response.ok&&!missing)throw Error(saved.error||'Qaralama tapılmadı.');
 if(!missing&&(saved.productId!==line.productId||saved.planIndex!==line.planIndex))throw Error('Qaralama bu məhsul/paketə aid deyil.');
 const read=await fetch('/api/payments/shop/quote',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[line]})});
 if(!/^application\/json\b/i.test(read.headers.get('Content-Type')||''))throw Error('Məhsul xidməti düzgün cavab vermədi. Yenidən yoxlayın.');
 const q=await read.json(),x=q.items?.[0];if(!read.ok)throw Error(q.error||'Məhsul məlumatı yüklənmədi.');
 if(!x||x.productId!==line.productId||x.planIndex!==line.planIndex||!Number.isInteger(line.planIndex)||line.planIndex<0)throw Error('Məhsul məlumatı bu paketə uyğun deyil.');
 const plans=Array.from({length:line.planIndex+1},()=>({}));plans[line.planIndex]={terms:x.terms};
 return startCartEntry({id:line.productId,title:x.title,note:x.note,plans},plans[line.planIndex],{editLine:missing?{...line,draftId:null,missingDraft:true}:line,...(saved.renewalSource?{renewalSource:saved.renewalSource,initialQuote:x}:{}),onSaved});
}
