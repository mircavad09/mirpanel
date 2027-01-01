import {readProductPaymentMethods} from './product-payment.js?v=sb-2';
import {checkoutConsentVersion,checkoutConsentStatement} from './checkout-consent.js?v=compact-consent-v3-20261206';
const basePlatforms=['Instagram','TikTok','YouTube','Telegram','Facebook','X (Twitter)','Kick'];
const platformName=value=>basePlatforms.find(p=>p.toLowerCase()===value.toLowerCase())||(/^(twitter|x)$/i.test(value)?'X (Twitter)':value);
let platformNames=[];
function setCatalog(data){
 rows=data.services.map(s=>({...s,platform:platformName(s.platform)}));
 const hidden=(data.disabled||[]).map(platformName);
 platformNames=[...new Set([...basePlatforms,...(data.platforms||[]).map(platformName),...rows.map(s=>s.platform)])].filter(name=>!hidden.includes(name));
}
const el=(t,text,cls)=>{const n=document.createElement(t);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;},money=c=>(c/100).toFixed(2).replace('.',',')+' ₼',app=document.querySelector('#panelApp'),orders=document.querySelector('#panelOrders');let rows=[],busy=false,nonce=crypto.randomUUID();
async function api(path,body,signal){const r=await fetch('/api/payments/'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Sorğu alınmadı.'),{status:r.status});return d;}
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
const paths={grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',arrow:'m9 5 7 7-7 7',heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6',people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8m9 5h4m-2-2v4',link:'m10 13 4-4m-6 7-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 1 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',refresh:'M20 7a8 8 0 1 0 0 10m0-14v5h-5',check:'m5 12 4 4L19 6',instagram:'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5Zm5 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8m5.5-2h.01',tiktok:'M14 3v12a5 5 0 1 1-4-5v4a2 2 0 1 0 1 2V3h3Zm0 0c0 4 3 6 6 6V6c-3 0-4-1-4-3',youtube:'M21 7c-.2-2-1-3-3-3H6C4 4 3 5 3 7v10c0 2 1 3 3 3h12c2 0 3-1 3-3V7Zm-11 2 6 3-6 3V9',telegram:'m22 3-4 18-6-5-3 3v-5L22 3 2 11l6 2',facebook:'M14 22V13h3l1-4h-4V7c0-1 0-2 2-2h2V2h-3c-4 0-5 2-5 5v2H7v4h3v9',x:'M4 3h4l12 18h-4L4 3Zm16 0L4 21'};
function icon(kind){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',paths[kind]||paths.grid);svg.append(p);return svg;}
const platformKind=name=>({instagram:'instagram',tiktok:'tiktok',youtube:'youtube',telegram:'telegram',facebook:'facebook','x (twitter)':'x',kick:'kick',twitter:'x',x:'x'}[name.toLowerCase()]||'grid');
const logos={
 instagram:'<rect width="40" height="40" rx="12" fill="none"/><g stroke="white" stroke-width="2.6" fill="none"><rect x="6" y="6" width="28" height="28" rx="8"/><circle cx="20" cy="20" r="6.7"/></g><circle cx="28.4" cy="11.7" r="1.9"/>',
 youtube:'<rect x="1" y="7" width="38" height="26" rx="8" fill="#ff0033"/><path d="M17 14v12l10-6Z"/>',
 facebook:'<circle cx="20" cy="20" r="20" fill="#1877f2"/><path d="M23 40V24h5l1-6h-6v-3q0-4 4-4h3V6q-3-1-6-1-8 0-8 10v3h-5v6h5v16Z"/>',
 telegram:'<circle cx="20" cy="20" r="20" fill="#29a8e9"/><path d="M7 19 31 9q2-1 1 3l-4 18q-.5 2-3 1l-8-6q-1-1 1-3l9-9-13 9-7-1q-3-1 0-2"/>',
 x:'<path fill-rule="evenodd" d="M4 5h10l8 11L32 5h4L24 19l13 17H27l-9-12L7 36H3l13-15Zm5 3 20 25h3L12 8Z"/>',
 kick:'<path fill="#53fc18" d="M3 4h11v8h4V8h5V4h13v10h-5v4h-5v4h5v4h5v10H23v-4h-5v-4h-4v8H3Z"/>',
 tiktok:['#25f4ee','#fe2c55','white'].map((fill,i)=>'<path fill="'+fill+'" transform="translate('+[-1.5,1.5,0][i]+' '+[-1,1,0][i]+')" d="M21 4h6q1 8 9 9v6q-6 0-9-3v10a11 11 0 1 1-13-11v6a5 5 0 1 0 7 5Z"/>').join('')
};
function platformIcon(name){
 const n=el('span',null,'panel-brand'),key=platformKind(name);
 n.dataset.brand=key;
 if(logos[key])n.innerHTML='<svg aria-hidden="true" viewBox="0 0 40 40" style="fill:white;stroke:none">'+logos[key]+'</svg>';
 else n.append(icon('grid'));
 return n;
}
const categoryIcon=name=>{const n=name.toLocaleLowerCase('az');return /like|bəyən/.test(n)?'heart':/view|baxış|izlən/.test(n)?'eye':/follow|member|subscr|izləyici|abunə|üzv/.test(n)?'people':'grid';};
const fromRate=items=>items.reduce((a,b)=>!a||BigInt(b.saleRateCents)*BigInt(a.rateUnit)<BigInt(a.saleRateCents)*BigInt(b.rateUnit)?b:a,null);
const perThousand=s=>money(s.saleRateCents*(1000/s.rateUnit));
const rateText=s=>perThousand(s)+'-dən / 1000 ədəd';
function draw(){
 const empty=el('section',null,'panel-card panel-state');
 empty.append(icon('grid'),el('h2','Aktiv xidmət yoxdur'),el('p','Hazırda qiyməti təsdiqlənmiş aktiv panel xidməti yoxdur.','muted'));
 const root=el('div',null,'panel-selection'),platforms=el('nav',null,'panel-platforms'),box=el('section',null,'panel-workspace'),form=el('form',null,'panel-form'),left=el('div',null,'panel-choices'),right=el('div',null,'panel-entry'),heading=el('h2','Platforma seçin'),categoryNav=el('div',null,'panel-categories'),filters=el('div',null,'panel-filters'),variants=el('div',null,'panel-variants'),more=button('Bütün variantlar',()=>{expanded=!expanded;renderVariants();}),status=el('p',null,'panel-feedback');status.role='alert';
 box.id='panelSelection';box.tabIndex=-1;platforms.setAttribute('aria-label','Platformalar');categoryNav.setAttribute('aria-label','Xidmət kateqoriyaları');filters.setAttribute('aria-label','Variant filtrləri');
 const link=el('input'),quantity=el('input'),keywords=el('textarea'),extra=el('label','Açar sözlər — hərəsi ayrıca sətirdə'),description=el('div',null,'panel-service-info'),limits=el('p',null,'muted'),presets=el('div',null,'panel-presets'),price=el('strong','—','price'),next=button('Sifarişi ver',()=>void submit());next.className='primary';link.type='url';link.placeholder='https://';link.required=true;quantity.type='number';quantity.step=1;quantity.required=true;
 const slider=el('input'),paste=button('Yapışdır',async()=>{
   try{const copied=await navigator.clipboard.readText();if(busy||!selected)return;link.value=copied.trim();link.oninput();link.focus();status.textContent='';}
   catch{status.textContent='Linki xanaya əl ilə yapışdırın.';link.focus();}
 });
 slider.type='range';slider.setAttribute('aria-label','Say');slider.step=1;
 const payment=el('select');payment.append(new Option('MirPanel balansı','wallet'));
 const methodLabels={card:'Bank kartı','apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',m10:'m10'};
 if(rows.length)readProductPaymentMethods().then(methods=>{
  for(const method of methods)if(methodLabels[method])payment.append(new Option(methodLabels[method],method));
 }).catch(()=>{status.textContent='Bank üsulları alınmadı. Balansla ödəyə bilərsiniz.';});
 const check=el('input');check.type='checkbox';const consent=el('label','Oxudum və razıyam. '+checkoutConsentStatement,'panel-consent');consent.prepend(check);let selected,platform='',category='',filter='all',expanded=false;extra.append(keywords);extra.hidden=true;keywords.maxLength=400;
 const list=()=>rows.filter(x=>x.platform===platform&&x.category===category);
 const recalc=()=>{check.checked=false;slider.value=quantity.value||slider.min;let total=null;try{if(selected&&Number.isSafeInteger(Number(quantity.value))&&Number(quantity.value)>=selected.min&&Number(quantity.value)<=selected.max)total=Number((BigInt(selected.saleRateCents)*BigInt(quantity.value)+BigInt(selected.rateUnit)-1n)/BigInt(selected.rateUnit));}catch{}price.textContent=total?money(total):'—';next.disabled=busy||!total||!check.checked;return total;};
 const invalidate=()=>{right.hidden=true;selected=null;link.value='';quantity.value='';keywords.value='';extra.hidden=true;keywords.required=false;description.replaceChildren();limits.textContent='';presets.replaceChildren();status.textContent='';nonce=crypto.randomUUID();recalc();};
 function scrollForm(){const headers=[...document.querySelectorAll('header,.site-header,#header,.desktop-header')].filter(n=>['fixed','sticky'].includes(getComputedStyle(n).position));const offset=Math.max(16,...headers.map(n=>Math.max(0,n.getBoundingClientRect().bottom)+16));window.scrollTo({top:Math.max(0,scrollY+box.getBoundingClientRect().top-offset),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});box.focus({preventScroll:true});}
 function chooseService(s){if(busy)return;invalidate();selected=s;right.hidden=false;slider.min=s.min;slider.max=s.max;payment.value='wallet';quantity.min=s.min;quantity.max=s.max;quantity.value=s.min;extra.hidden=s.type!=='SEO';keywords.required=s.type==='SEO';limits.textContent='Minimum '+s.min+' · Maksimum '+s.max;description.append(el('strong',s.title),el('p',s.description||'Əlavə xidmət təsviri təqdim edilməyib.','muted'));for(const n of [...new Set([s.min,100,500,1000,5000,s.max])].filter(n=>n>=s.min&&n<=s.max).sort((a,b)=>a-b).slice(0,6)){const b=button(String(n),()=>{if(busy)return;quantity.value=n;nonce=crypto.randomUUID();recalc();});presets.append(b);}recalc();renderVariants();if(matchMedia('(max-width:760px)').matches)right.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});}
 function renderVariants(){const all=list(),shown=all.filter(s=>filter==='all'||filter==='refill'&&s.refill||filter==='cancel'&&s.cancel);variants.replaceChildren();for(const s of expanded?shown:shown.slice(0,3)){const card=el('article',null,'panel-variant'),b=button('',()=>chooseService(s));b.setAttribute('aria-pressed',String(s.id===selected?.id));b.dataset.serviceId=s.id;const text=el('span',s.title),rate=el('strong',perThousand(s)),unit=el('small',' / 1000 ədəd');if(s.recommended)text.prepend(el('small','Tövsiyə olunur','panel-recommended'));
 text.append(el('small','Min. '+s.min+' · Maks. '+s.max),el('small','Başlama: '+(s.startTime||'Göstərilməyib')+' · Bərpa: '+(s.refillTime||(s.refill?'Müddət göstərilməyib':'Yoxdur'))));
 rate.append(unit);b.append(text,rate);const details=el('details'),summary=el('summary','Ətraflı'),info=el('div');info.append(el('p',s.description||'Əlavə təsvir təqdim edilməyib.'),el('p','Minimum '+s.min+' · Maksimum '+s.max));if(s.refill)info.append(el('p','Bərpa sorğusu dəstəklənir.'));if(s.cancel)info.append(el('p','Ləğv sorğusu dəstəklənir.'));details.append(summary,info);card.append(b,details);variants.append(card);}if(!shown.length)variants.append(el('p','Bu filtrə uyğun variant yoxdur.','muted'));more.hidden=shown.length<=3;more.textContent=expanded?'Daha az göstər':'Bütün variantları göstər ('+shown.length+')';more.setAttribute('aria-expanded',String(expanded));more.setAttribute('aria-controls','panelVariants');for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.filter===filter));}
 function chooseCategory(value,scroll=false){if(busy)return;category=value;filter='all';expanded=false;invalidate();for(const b of categoryNav.children)b.setAttribute('aria-pressed',String(b.dataset.category===category));filters.replaceChildren();for(const [value,label]of [['all','Hamısı'],...(list().some(s=>s.refill)?[['refill','Bərpa dəstəkli']]:[]),...(list().some(s=>s.cancel)?[['cancel','Ləğv dəstəkli']]:[])]){const b=button(label,()=>{filter=value;expanded=false;invalidate();renderVariants();});b.dataset.filter=value;filters.append(b);}renderVariants();if(scroll)scrollForm();}
 function choosePlatform(value,cat=null){if(busy)return;root.querySelector('.panel-success')?.remove();box.hidden=false;platform=value;invalidate();heading.replaceChildren(platformIcon(value),el('span',value));for(const b of platforms.children)b.setAttribute('aria-pressed',String(b.dataset.platform===value));categoryNav.replaceChildren();const categories=[...new Set(rows.filter(s=>s.platform===value).map(s=>s.category))];for(const name of categories){const b=button('',()=>chooseCategory(name));b.dataset.category=name;b.append(icon(categoryIcon(name)),el('span',name));categoryNav.append(b);}chooseCategory(cat&&categories.includes(cat)?cat:categories[0]);scrollForm();}
 for(const name of platformNames){
  const services=rows.filter(s=>s.platform===name),b=button('',()=>choosePlatform(name));
  b.dataset.platform=name;b.disabled=!services.length;b.setAttribute('aria-pressed','false');
  b.append(platformIcon(name),el('strong',name),el('small',b.disabled?'Aktiv xidmət yoxdur':rateText(fromRate(services))));
  platforms.append(b);
 }
 const label=(title,input)=>{const n=el('label',title);n.append(input);return n;};link.oninput=()=>{nonce=crypto.randomUUID();check.checked=false;next.disabled=true;};quantity.oninput=()=>{nonce=crypto.randomUUID();recalc();};keywords.oninput=()=>{nonce=crypto.randomUUID();check.checked=false;next.disabled=true;};check.onchange=()=>{next.disabled=busy||!selected||!check.checked||!link.validity.valid||!quantity.validity.valid||!keywords.validity.valid;};
 slider.oninput=()=>{quantity.value=slider.value;quantity.oninput();};
 payment.onchange=()=>{nonce=crypto.randomUUID();recalc();};
 const linkField=el('div',null,'panel-paste');linkField.append(label('Link',link),paste);
 const help=el('details'),rules=el('a','Xidmət və geri qaytarma qaydaları ↗');
 rules.href='/sertler';rules.target='_blank';rules.rel='noopener';
 help.append(el('summary','Linki haradan tapım?'),el('p','Xidmətə uyğun profil və ya paylaşımı açın. Paylaş menyusundan “Linki kopyala” seçin. Şəxsi giriş məlumatlarınızı göndərməyin.'));
 const total=el('div',null,'panel-total');total.append(el('span','Yekun məbləğ'),price);
 left.append(heading,el('h3','Xidmət kateqoriyası'),categoryNav,el('h3','Xidmət variantı'),filters,variants,more);
 variants.id='panelVariants';
 right.append(el('h3','Sifariş məlumatları'),description,linkField,help,extra,label('Say',quantity),slider,limits,presets,label('Ödəniş üsulu',payment),rules,consent,total,next,status);
 form.append(left,right);form.onsubmit=e=>{e.preventDefault();void submit();};box.append(form);
 root.append(platforms,rows.length?box:empty);app.replaceChildren(root);
 // The catalogue is already in memory; selections make no provider or order requests.
 box.hidden=true;
 async function submit(){
  if(busy||!selected||!check.checked||!form.reportValidity())return;
  busy=true;root.inert=true;next.disabled=true;status.textContent='Qiymət yoxlanılır…';
  try{
   const item={productId:'panel_'+selected.id,planIndex:0,quantity:1,details:{link:link.value.trim(),quantity:quantity.value,...(selected.type==='SEO'?{keywords:keywords.value}:{})}};
   const quote=await api('shop/quote',{items:[item]}),line=quote.items[0];
   const expected=Number((BigInt(selected.saleRateCents)*BigInt(quantity.value)+BigInt(selected.rateUnit)-1n)/BigInt(selected.rateUnit));
   if(line.unitCents!==expected||quote.totalCents!==expected||quote.checkoutConsentVersion&&quote.checkoutConsentVersion!==checkoutConsentVersion){
    check.checked=false;
    status.textContent='Qiymət və ya şərtlər dəyişib. Səhifəni yeniləyib yenidən yoxlayın.';
    return;
   }
   const bank=payment.value!=='wallet';
   if(bank&&(expected<100||expected>50000)){status.textContent='Bank ödənişi 1–500 ₼ aralığında mümkündür. MirPanel balansını seçin.';return;}
   status.textContent='Sifariş yoxlanılır…';
   const result=await api(bank?'shop/epoint':'shop/checkout',{
    items:[{...item,termsVersion:line.termsVersion}],requestId:nonce,mode:bank?'epoint':'wallet',
    ...(bank?{epointMethod:payment.value}:{}),expectedTotalCents:expected,
    consentAccepted:true,checkoutConsentVersion,documentPolicyVersion:quote.documentPolicyVersion
   });
   if(result.preview){status.textContent='Sınaq rejimi: real ödəniş edilmədi.';return;}
   if(bank&&!result.settled){
    if(!/^[a-f0-9-]{36}$/.test(result.id)||!['odeme','ugurlu'].some(step=>result.paymentUrl==='/odenis/epoint/'+step+'?ref='+result.id))
     throw Error('Bank keçidi təsdiqlənmədi. Sifarişlərimi yoxlayın.');
    location.assign(result.paymentUrl);return;
   }
   if(!result.paymentConfirmed&&!result.settled)throw Error('Ödəniş hələ təsdiqlənməyib. Sifarişlərimi yoxlayın.');
   const view=el('a','Sifarişlərim →');view.href='/sifarislerim';
   invalidate();box.hidden=true;
   for(const b of platforms.children)b.setAttribute('aria-pressed','false');
   const done=el('section',null,'panel-card panel-success');
   done.append(el('h2','Sifariş qəbul edildi'+(result.orderCode?' · № '+result.orderCode:'')),view);
   root.querySelector('.panel-success')?.remove();root.append(done);done.scrollIntoView({block:'center'});void history();
  }catch(e){
   status.textContent=e.message;
   if(e.status===401){const login=el('a',' Hesabınıza daxil olun');login.href='/hesab?next=%2Fpanel-xidmetleri';status.append(login);}
  }finally{busy=false;root.inert=false;next.disabled=!check.checked;}
 }
}
let loading=false,catalogController=null,disposed=false;async function load(){if(loading||disposed)return;loading=true;catalogController=new AbortController();const deadline=setTimeout(()=>catalogController.abort(),12000);app.replaceChildren(el('p','Xidmətlər yüklənir…','panel-state'));app.setAttribute('aria-busy','true');try{setCatalog(await api('panel/catalog',undefined,catalogController.signal));if(!disposed)draw();}catch(e){if(disposed)return;const state=el('section',null,'panel-card panel-state');state.append(el('h2','Xidmətlər alınmadı'),el('p',e.name==='AbortError'?'Bağlantının cavabı gecikdi. Yenidən cəhd edin.':e.message,'muted'),button('Yenidən cəhd et',()=>void load()));app.replaceChildren(state);}finally{clearTimeout(deadline);loading=false;app.removeAttribute('aria-busy');}}
const stateLabel={queued:'Növbədə',sending:'Göndərilir',tracking:'İcradadır',review:'Yoxlama',uncertain:'Dəqiqləşdirilir',completed:'Tamamlandı',delivered:'Təhvil verildi',failed:'Rədd edildi'};
let refreshing=false;async function history(){if(refreshing)return;refreshing=true;try{const data=await api('panel/orders');orders.replaceChildren(...(data.orders.length?data.orders.map(o=>{const n=el('article',null,'panel-card');n.append(el('strong','№ '+o.order_code+' · '+o.title),el('p',(stateLabel[o.state]||o.provider_status||o.state)+(o.external_id?' · Xarici № '+o.external_id:'')),el('p',o.reason||''));for(const action of ['refill','cancel','refill_status'])if(action==='refill_status'?o.refill_state==='requested':o[action]&&!o[action+'_state']&&(action==='refill'?['completed','delivered'].includes(o.state):['tracking','review'].includes(o.state)))n.append(button(action==='refill'?'Bərpa istə':action==='refill_status'?'Bərpa vəziyyətini yoxla':'Ləğv istə',async()=>{try{const r=await api('panel/operation',{orderId:o.order_id,lineIndex:o.line_index,action});n.append(el('p',r.status));await history();}catch(e){n.append(el('p',e.message));}}));return n;}):[el('p','Panel sifarişi yoxdur.')]));}catch(e){orders.replaceChildren(el('p',e.status===401?'Sifarişləri görmək üçün hesabınıza daxil olun.':e.message));}finally{refreshing=false;}}
void load();void history();const timer=setInterval(()=>{if(!document.hidden)void history();},30000);window.addEventListener('pagehide',()=>{disposed=true;catalogController?.abort();clearInterval(timer);},{once:true});
