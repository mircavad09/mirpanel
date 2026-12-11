import {paymentTileIcon} from './payment-tile-icon.js?v=bank-first-20261204';
import {walletDeviceSupports} from './epoint-wallet.js?v=payment-access-1';
const methods={
 card:{title:'Bank kartı',detail:'Visa / Mastercard',logo:'bank-card.svg'},
 'apple-pay':{title:'Apple Pay',detail:'Tez ödəniş',logo:'apple-pay-mark.svg'},
 'google-pay':{title:'Google Pay',logo:'google-pay-mark.svg'},
 birbank:{title:'Birbank',logo:'birbank-symbol.svg'},
 m10:{title:'m10',logo:'m10-logo.svg'}
};
export async function readProductPaymentMethods(signal){
 const timer=new AbortController(),abort=()=>timer.abort(),deadline=setTimeout(abort,4500);
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 let config;try{
 const response=await fetch('/api/payments/epoint/status',{credentials:'same-origin',cache:'no-store',signal:timer.signal});
 if(!response.ok)throw Error('Ödəniş üsulları alınmadı.');
 config=await response.json();
 }finally{clearTimeout(deadline);signal?.removeEventListener('abort',abort);}
 const available=new Set((await Promise.all(Object.keys(methods).map(async method=>config.purchaseMethods?.[method]===true&&(method==='card'||await walletDeviceSupports(method))?method:null))).filter(Boolean));
 try{sessionStorage.setItem('mirpanel.cart.methods.v2',JSON.stringify({at:Date.now(),values:[...available]}));}catch{}
 return available;
}
export async function productPaymentChoices({host,el,select,signal,initial,autoSelect=true,getSelected=()=>null,expansion={open:false},onRender=()=>{},availability=()=>readProductPaymentMethods(signal)}){
 const primary=host.querySelector('.checkout-primary-methods')||host;
 function tile(method,{title,detail,logo},disabled=false){
  const card=el('label',null,'checkout-tile'+(disabled?' checkout-tile-disabled':'')),radio=el('input');
  radio.type='radio';radio.name='paymentMode';radio.value=method;radio.disabled=disabled;
  radio.addEventListener('change',()=>{if(radio.checked&&!radio.disabled)select(method);});
  const image=el('img');image.src='/assets/wallet/methods/'+logo;image.alt='';image.width=48;image.height=32;
  card.append(radio,['card','transfer','bank-account'].includes(method)?paymentTileIcon(method,el):image,el('strong',title));if(detail)card.append(el('small',detail));
  card.append(el('span','✓','checkout-check'));return card;
 }
 // 2×2 layout: Balans · Bank kartı · Apple Pay · Birbank. "Daha çox göstər": Google Pay (when the
 // device supports it), then m10 and IBAN as "Tezliklə". Kartdan karta is a top-up method only.
 const PRIMARY=['card','apple-pay','birbank'];
 const arrange=()=>{const wallet=primary.querySelector('input[value="wallet"]')?.closest('label');const order=[wallet,...PRIMARY.map(m=>primary.querySelector('input[value="'+m+'"]')?.closest('label'))].filter(Boolean);for(const n of order)primary.append(n);};
 let tiles=PRIMARY.map(method=>tile(method,methods[method],true)),extra=[];primary.append(...tiles);arrange();
 function render(available){
 for(const n of extra)n.remove();
 for(const [i,method] of PRIMARY.entries()){const next=tile(method,{...methods[method],...(!available.has(method)?{detail:'Hazırda mövcud deyil'}:{})},!available.has(method));tiles[i].replaceWith(next);tiles[i]=next;}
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
 grid.append(soon('m10',{title:'M10 hesaba köçürmə',logo:methods.m10.logo}),soon('bank-account',{title:'IBAN köçürmə',logo:'bank-card.svg'}));
 host.append(other);extra.push(other);
 // Resolve the default only after availability is known; never override a customer choice.
 if(autoSelect&&getSelected()==null&&available.has('card'))select('card');
 const selectedMethod=getSelected(),selected=host.querySelector('input[value="'+selectedMethod+'"]');if(selected&&!selected.disabled){selected.checked=true;if(grid.contains(selected)){expansion.open=true;grid.hidden=false;summary.setAttribute('aria-expanded','true');}}else if(selectedMethod!=null&&selectedMethod!=='wallet'){select(null);const hint=el('small','Seçilmiş ödəniş üsulu bu brauzerdə açılmır. Başqa uyğun üsul seçin.','shop-muted checkout-method-hint');host.append(hint);extra.push(hint);}
 queueMicrotask(()=>{if(!signal.aborted)onRender();});
 const ua=navigator.userAgent||'';
 if(/Android/i.test(ua)&&!available.has('google-pay')){const hint=el('small','Google Pay açılmırsa, bank kartını seçin.','shop-muted checkout-method-hint');host.append(hint);extra.push(hint);}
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
