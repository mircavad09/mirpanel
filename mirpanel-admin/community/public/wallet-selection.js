const key='mirpanel.epoint.wallet.v1.selection',legacyKey='mirpanel.epoint.wallet.v1';
const names={birbank:'Birbank',card:'Bank kartı','apple-pay':'Apple Pay','google-pay':'Google Pay',m10:'m10'};
const deviceWallet=method=>method==='apple-pay'||method==='google-pay';
const resultPage=ref=>'/odenis/epoint/ugurlu?ref='+encodeURIComponent(ref);
const validRef=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
const cancelledText='Əvvəlki ödəniş ləğv edildi. İstədiyiniz üsulu seçin.',confirmingText='Ödənişiniz təsdiqlənir, yenidən ödəməyin.';
const money=c=>(c/100).toFixed(2).replace('.',',')+' ₼';
export async function mountWalletSelection({form,accountId,getCents,signal,back,el,button,walletTile,selectionFlow:flow,request,deviceSupports}){
 if(!accountId||signal.aborted)return;
 let choice;try{choice=JSON.parse(sessionStorage.getItem(key));}catch{}
 if(choice?.accountId!==accountId||!choice.attempts||typeof choice.attempts!=='object')choice={accountId,method:null,cents:null,attempts:{}};
 for(const oldKey of [legacyKey,legacyKey+'.apple']){try{const d=JSON.parse(sessionStorage.getItem(oldKey));if(d?.accountId===accountId&&(names[d.method]||d.method==='card')&&validRef(d.ref)&&Number.isSafeInteger(d.cents))choice.attempts[d.method+':'+d.cents]??=d;}catch{}}
 const notice=el('p','','shop-error');notice.setAttribute('role','status');notice.hidden=true;form.append(notice);
 let config,selected=null,busy=false,dialog=null,previous=null;const tiles=new Map(),actions=el('div',null,'wallet-topup-actions'),next=button('Balans əlavə et',confirm,true);
 actions.hidden=true;next.classList.add('wallet-topup-continue');actions.append(next);(flow?.methodElement||form).append(actions);
 const say=text=>{notice.textContent=text;notice.hidden=!text;};
 const discard=ref=>{for(const [k,v]of Object.entries(choice.attempts))if(v.ref===ref)delete choice.attempts[k];save();};
 async function read(path){
  const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,6000);
  if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  try{return await request(path,{signal:controller.signal});}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
 }
 const save=()=>{try{sessionStorage.setItem(key,JSON.stringify(choice));}catch{}};
 function amount(){const c=getCents(),l=config?.limits;if(!Number.isSafeInteger(c)||!Number.isSafeInteger(l?.minCents)||!Number.isSafeInteger(l?.maxCents)||c<l.minCents||c>l.maxCents)throw Error('Etibarlı məbləğ seçin.');return c;}
 function update(){let c;try{c=amount();}catch{}next.disabled=busy||!selected||c===undefined||previous?.confirming===true;actions.hidden=!selected;choice.method=selected;choice.cents=c??null;save();flow?.lockAmount?.(busy);for(const {tile,unavailable} of tiles.values())tile.disabled=busy||Boolean(unavailable);}
 function select(method){if(busy)return;selected=tiles.has(method)&&!tiles.get(method).unavailable?method:null;say(previous?.confirming?confirmingText:previous?.closed?cancelledText:'');update();}
 // Coming back closes that attempt; the server asks the bank once (at most 3 s).
 // Amount and methods stay usable meanwhile, and start() waits for this answer.
 let leaving=null,confirmTimer=null;
 const leave=ref=>leaving?.ref===ref?leaving.task:(leaving={ref,task:request('leave',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({ref})}).catch(e=>e.status===404?{missing:true}:null).then(d=>{if((!d||d.confirming)&&leaving?.ref===ref)leaving=null;return d;})}).task;
 async function observeReturn(ref){
  clearTimeout(confirmTimer);
  const d=await leave(ref);if(signal.aborted||previous?.ref!==ref)return;
  if(!d){if(previous.confirming)confirmTimer=setTimeout(()=>void observeReturn(ref),15000);return;}
  if(d.missing||d.purpose&&d.purpose!=='topup'){previous=null;discard(ref);if(!busy){say('');update();}return;}
  if(d.status==='success'){location.replace(resultPage(ref));return;}
  previous={ref,confirming:d.confirming===true,closed:d.closedByCustomer===true};
  notice.className='shop-muted checkout-return-note';
  if(!busy)say(previous.confirming?confirmingText:previous.closed?cancelledText:'Ödəniş tamamlanmadı. Yenidən cəhd edə və ya başqa üsul seçə bilərsiniz.');
  update();
  if(previous.confirming)confirmTimer=setTimeout(()=>void observeReturn(ref),15000);
 }
 async function load(){
  try{
   config=await read('status');if(signal.aborted)return;
   const latest=Object.values(choice.attempts).filter(x=>x.accountId===accountId&&validRef(x.ref)).sort((a,b)=>(b.at||0)-(a.at||0))[0];
   const returned=(performance.getEntriesByType('navigation')[0]?.type==='back_forward'?latest?.ref:null)||new URLSearchParams(location.search).get('paymentReturn');
   if(validRef(returned)){
    previous={ref:returned};
    void observeReturn(returned);
   }
   const methods=await Promise.all(Object.keys(names).map(async method=>{
    const enabled=config?.methods?.[method]===true||(method==='card'&&config?.methods?.card==null&&config?.enabled===true);
    const supported=enabled&&await deviceSupports(method);
    return {method,enabled,supported};
   }));
   if(signal.aborted)return;
   for(const {method,enabled,supported} of methods){
    if(deviceWallet(method)&&!supported||method==='m10'&&!enabled)continue;
    const unavailable=supported?'':'Hazırda əlçatan deyil';
    tiles.set(method,{...walletTile(method,()=>select(method),unavailable),unavailable});
   }
   const priorMethod=choice.method,priorCents=choice.cents;
   const transferSelected=flow?.transferSelected?.()===true;
   if(!transferSelected&&Number.isSafeInteger(priorCents))flow?.restoreCents?.(priorCents);
   const restored=deviceWallet(priorMethod)&&!tiles.has(priorMethod)?'card':priorMethod;
   if(!transferSelected&&tiles.has(restored)&&!tiles.get(restored).unavailable){selected=restored;flow?.select?.(selected);}
   update();
  }catch{if(!signal.aborted){say('Ödəniş üsulları alınmadı.');const retry=button('Yenidən cəhd et',()=>{retry.disabled=true;retry.remove();void load();});form.append(retry);}}
 }
 function confirm(){
  let cents;try{cents=amount();}catch{return;}if(!selected||busy||dialog?.open)return;
  const method=selected,d=el('dialog',null,'apple-topup-confirm'),h=el('h2','Balans artımını təsdiqləyin'),buttons=el('div',null,'shop-actions');h.id='walletTopupConfirmTitle';d.setAttribute('aria-labelledby',h.id);
  const cancel=button('Geri',()=>d.close()),yes=button('Təsdiq et',()=>{if(yes.disabled||busy)return;let current;try{current=amount();}catch{}if(current!==cents||selected!==method){d.close();say('Seçim dəyişib. Yenidən təsdiqləyin.');return;}yes.disabled=true;d.close();void start(method,cents);},true);
  buttons.append(cancel,yes);d.append(h,el('p','Balansınıza '+money(cents)+' əlavə etmək istəyirsiniz?'),el('p',names[method]),buttons);document.body.append(d);dialog=d;
  d.addEventListener('close',()=>{d.remove();dialog=null;next.focus();},{once:true});d.showModal();
 }
 async function start(method,fixedCents){
  if(busy||signal.aborted||!form.isConnected)return;let cents;try{cents=fixedCents??amount();}catch(e){say(e.message);return;}
  busy=true;update();say('Ödəniş səhifəsi açılır…');
  const slot=method+':'+cents;
  try{
   if(!previous){const existing=Object.values(choice.attempts).filter(x=>x.accountId===accountId&&validRef(x.ref)).sort((a,b)=>(b.at||0)-(a.at||0))[0];if(existing)previous={ref:existing.ref};}
   if(previous){
    const ref=previous.ref,current=await leave(ref);
    if(signal.aborted)return;
    if(current?.status==='success'){location.replace(resultPage(ref));return;}
    if(current?.confirming){previous={ref,confirming:true};say(confirmingText);confirmTimer=setTimeout(()=>void observeReturn(ref),15000);return;}
    if(current?.missing||current?.purpose&&current.purpose!=='topup')previous=null;
    // No answer: the server closes the earlier attempt itself when this one starts.
    discard(ref);
   }
   let d=choice.attempts[slot];if(!validRef(d?.ref)||d.accountId!==accountId||d.method!==method||d.cents!==cents){d={ref:crypto.randomUUID(),accountId,method,cents,at:Date.now(),back:['/qrup','/odenis?mode=wallet','/odenis?mode=wallet&token=1'].includes(back)?back:null};choice.attempts[slot]=d;}
   // Persist BEFORE the only request that can create a provider operation.
   sessionStorage.setItem(key,JSON.stringify(choice));sessionStorage.setItem(method==='apple-pay'?legacyKey+'.apple':legacyKey,JSON.stringify(d));
   const r=await request('start',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:d.ref,amount:(cents/100).toFixed(2),method,...(previous?{previousPayment:previous.ref}:{})})});
   if(signal.aborted)return;
   if(['ready','creating'].includes(r.state)){location.assign('/odenis/epoint/odeme?ref='+encodeURIComponent(d.ref));return;}
   if(r.state==='credited'){location.assign('/odenis/epoint/ugurlu?ref='+encodeURIComponent(d.ref));return;}
   if(r.state==='declined'){delete choice.attempts[slot];save();say('Ödəniş başlatılmadı. Yenidən cəhd edin.');return;}
   say('Ödənişin açılması gözlənilir. Yenidən cəhd edin.');
  }catch(e){if([400,415].includes(e.status)){delete choice.attempts[slot];save();}if(!signal.aborted)say(e.status?e.message:'Əlaqə alınmadı. Eyni ödənişlə yenidən cəhd edin.');}
  finally{busy=false;if(!signal.aborted)update();}
 }
 flow?.amountElement?.addEventListener('wallet-amount-change',update,{signal});
 window.addEventListener('pageshow',event=>{
  if(!event.persisted||busy)return;
  const latest=Object.values(choice.attempts).filter(x=>validRef(x.ref)).sort((a,b)=>(b.at||0)-(a.at||0))[0];
  if(!latest)return;
  previous={ref:latest.ref};
  void observeReturn(latest.ref);
 },{signal});
 flow?.methodElement?.addEventListener('wallet-method-change',event=>select(event.detail?.method),{signal});
 signal.addEventListener('abort',()=>{dialog?.remove();actions.remove();notice.remove();clearTimeout(confirmTimer);},{once:true});
 await load();
}
