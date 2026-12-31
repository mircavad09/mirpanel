import {walletDeviceSupports} from './wallet-device.js?v=wallet-device-2';
const methods={
 card:{title:'Bank kartı',detail:'Visa / Mastercard'},
 'apple-pay':{title:'Apple Pay',detail:'Tez ödəniş'},
 'google-pay':{title:'Google Pay',detail:'Tez ödəniş'},
 birbank:{title:'Birbank',detail:'Tətbiqlə ödə'},
 m10:{title:'m10'}
};
// One-colour icons of the checkout: they take the colour of the tile (grey, yellow when chosen).
const line=paths=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg>',solid=(box,path)=>'<svg viewBox="'+box+'" fill="currentColor"><path d="'+path+'"/></svg>';
const icons={
 wallet:line('<path d="M4 7.5h14.5A1.5 1.5 0 0 1 20 9v9.5a1.5 1.5 0 0 1-1.500 1.5H5.5A1.5 1.5 0 0 1 4 18.500zM4 7.5 15 4v3.5M20 12h-4a2 2 0 0 0 0 4h4"/>'),
 card:line('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 9.500h19M6 15h4"/>'),
 'apple-pay':solid('0 0 24 24','M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701'),
 'google-pay':solid('-1 -1 26 26','M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z'),
 birbank:solid('0 32 64 184','M59.8,39.5c0-3.6-2-4.3-4.4-2.9L7.7,64.2c-3.2,1.8-4.4,4.9-4.4,7.9v136.6c0,3.6,2,4.3,4.4,2.9L55.4,184c3.2-1.8,4.4-4.9,4.4-7.9V39.5z'),
 m10:line('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.500h3M9.500 10l2.500-2.500 2.500 2.500M12 7.500V14"/>'),
 'bank-account':line('<path d="m3 9 9-5 9 5H3ZM4 20h16M6 9v8m4-8v8m4-8v8m4-8v8"/>')
};
export function paymentMethodIcon(method,el){const span=el('span',null,'payment-tile-icon');span.dataset.icon=method;span.setAttribute('aria-hidden','true');span.innerHTML=icons[method]||icons.card;return span;}
export async function readProductPaymentMethods(signal){
 const timer=new AbortController(),abort=()=>timer.abort(),deadline=setTimeout(abort,4500);
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 let config;try{
 const response=await fetch('/api/payments/epoint/status',{credentials:'same-origin',cache:'no-store',signal:timer.signal});
 if(!response.ok)throw Error('Ödəniş üsulları alınmadı.');
 config=await response.json();
 }finally{clearTimeout(deadline);signal?.removeEventListener('abort',abort);}
 const available=new Set((await Promise.all(Object.keys(methods).map(async method=>config.purchaseMethods?.[method]===true&&(method==='card'||await walletDeviceSupports(method,globalThis,{checkoutSafari:true}))?method:null))).filter(Boolean));
 try{sessionStorage.setItem('mirpanel.cart.methods.v4',JSON.stringify({at:Date.now(),values:[...available]}));}catch{}
 return available;
}
export async function productPaymentChoices({host,el,select,signal,initial,autoSelect=true,getSelected=()=>null,expansion={open:false},onRender=()=>{},availability=()=>readProductPaymentMethods(signal)}){
 const primary=host.querySelector('.checkout-primary-methods')||host;
 function tile(method,{title,detail},disabled=false){
  const card=el('label',null,'checkout-tile'+(disabled?' checkout-tile-disabled':'')),radio=el('input');
  radio.type='radio';radio.name='paymentMode';radio.value=method;radio.disabled=disabled;
  radio.addEventListener('change',()=>{if(radio.checked&&!radio.disabled)select(method);});
  card.append(radio,paymentMethodIcon(method,el),el('strong',title));if(detail)card.append(el('small',detail));
  card.append(el('span','✓','checkout-check'));return card;
 }
 // 2×2 layout: Balans · Bank kartı · Apple Pay · Birbank. "Daha çox göstər": Google Pay (when the
 // device supports it), then m10 and IBAN as "Tezliklə". Kartdan karta is a top-up method only.
 const PRIMARY=['card','apple-pay','birbank'];
 const arrange=()=>{const wallet=primary.querySelector('input[value="wallet"]')?.closest('label');const order=[wallet,...PRIMARY.map(m=>primary.querySelector('input[value="'+m+'"]')?.closest('label'))].filter(Boolean);for(const n of order)primary.append(n);};
 let tiles=PRIMARY.filter(method=>method!=='apple-pay').map(method=>tile(method,methods[method],true)),extra=[];
 primary.append(...tiles);arrange();
 function render(available){
 for(const n of extra)n.remove();
 for(const old of tiles)old.remove();
 tiles=PRIMARY.filter(method=>method!=='apple-pay'||available.has(method)).map(method=>tile(method,{...methods[method],...(!available.has(method)?{detail:'Hazırda mövcud deyil'}:{})},!available.has(method)));
 primary.append(...tiles);
 arrange();extra=[];
 const other=el('div',null,'checkout-other-methods'),summary=el('button','Daha çox göstər','checkout-other-toggle'),grid=el('div',null,'checkout-secondary-methods');
 summary.type='button';grid.id='checkout-extra-'+crypto.randomUUID();grid.tabIndex=-1;
 summary.setAttribute('aria-controls',grid.id);summary.setAttribute('aria-expanded',String(expansion.open));
 const chevron=el('span',null,'checkout-other-chevron');chevron.setAttribute('aria-hidden','true');summary.append(chevron);
 grid.hidden=!expansion.open;
 summary.addEventListener('click',()=>{
  const position={left:window.scrollX,top:window.scrollY,behavior:'instant'};
  expansion.open=!expansion.open;summary.setAttribute('aria-expanded',String(expansion.open));grid.hidden=!expansion.open;
  window.scrollTo(position);
  requestAnimationFrame(()=>{if(!signal.aborted&&grid.isConnected)window.scrollTo(position);});
 },{signal});other.append(summary,grid);
 if(available.has('google-pay'))grid.append(tile('google-pay',methods['google-pay']));
 const soon=(method,model)=>{const t=tile(method,{...model,detail:'Tezliklə'},true);t.classList.add('checkout-tile-soon');return t;};
 grid.append(soon('m10',{title:'M10 hesaba köçürmə'}),soon('bank-account',{title:'IBAN köçürmə'}));
 host.append(other);extra.push(other);
 // Resolve the default only after availability is known; never override a customer choice.
 if(autoSelect&&getSelected()==null&&available.has('card'))select('card');
 const selectedMethod=getSelected(),selected=host.querySelector('input[value="'+selectedMethod+'"]');if(selected&&!selected.disabled){selected.checked=true;if(grid.contains(selected)){expansion.open=true;grid.hidden=false;summary.setAttribute('aria-expanded','true');}}else if(selectedMethod!=null&&selectedMethod!=='wallet'){select(null);const hint=el('small','Seçilmiş ödəniş üsulu bu brauzerdə açılmır. Başqa uyğun üsul seçin.','shop-muted checkout-method-hint');host.append(hint);extra.push(hint);}
 queueMicrotask(()=>{if(!signal.aborted)onRender();});
 }
 // Run after the parent has initialized its submit/consent controls, without
 // waiting for any network response or device probe on a bank return.
 await Promise.resolve();
 if(signal.aborted||!host.isConnected)return;
 if(initial)render(initial);
 const available=await availability();
 if(signal.aborted||!host.isConnected)return;
 if(!initial||initial.size!==available.size||[...available].some(method=>!initial.has(method)))render(available);
}
