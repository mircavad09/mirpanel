// "Məlumat gözlənilir": the team asked the customer for new order details (e.g. a new password).
// On Sifarişlərim the order shows "Şifrənizi yeniləyin" (or "Məlumat tələb olunur"), the steps and one
// input with "Davam et". The server checks the owner, the status and the rate limit. Not cancelled.
(()=>{
 if(window.mirpanelOrderInfoRequest)return;window.mirpanelOrderInfoRequest=true;
 if(!document.querySelector('link[data-order-info-css]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/order-info-request.css?v=password-correction-2';l.dataset.orderInfoCss='';document.head.append(l);}
 const LABELS={password:['Yeni şifrə','password','new-password'],email:['Yeni e-poçt ünvanı','email','email'],code:['Təsdiq kodu','code','one-time-code']};
 const WAITING_TEXT='Təhvil məlumatı hazır olduqda burada görünəcək.';
 const SPOTIFY_RESET='https://accounts.spotify.com/en/password-reset';
 const SPOTIFY_SENT='✓ Yeni şifrə göndərildi. Sifarişiniz hazırlanır — tezliklə aktiv olunacaq.';
 let requests=[],loaded=false,busy=false;
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
 async function load(){
  try{const r=await fetch('/api/payments/my-orders/info-requests',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const d=await r.json();requests=Array.isArray(d.requests)?d.requests:[];loaded=true;
   const active=new Set(requests.filter(req=>req.deliveryCorrection).map(req=>req.orderId));for(const node of document.querySelectorAll('[data-delivery-correction]'))if(!active.has(node.dataset.infoRequest))node.remove();
   paint();}catch{}
 }
 // Lines: URL lines become links, "1. …" lines an ordered list, the rest paragraphs.
 function message(text){
  const box=el('div','order-info-request-message');let ol=null;
  for(const line of String(text||'').split('\n')){
   const step=/^\d+\.\s+(.*)$/.exec(line);
   if(step){if(!ol){ol=el('ol','order-info-request-steps');box.append(ol);}ol.append(el('li',null,step[1]));continue;}
   ol=null;
   if(/^https:\/\/\S+$/.test(line.trim())){const a=el('a','order-info-request-link',line.trim());a.href=line.trim();a.target='_blank';a.rel='noopener noreferrer';box.append(a);}
   else if(line.trim())box.append(el('p',null,line));
  }
  return box;
 }
 function box(req){
  const wrap=el('section','order-info-request');wrap.dataset.infoRequest=req.orderId;wrap.dataset.state=req.customerStatus||req.status;wrap.setAttribute('aria-live','polite');
  const password=req.reason==='password',spotify=password&&req.spotify;
  if(req.productLineId&&req.product)wrap.append(el('strong',null,req.product+' — '+(req.reasonLabel||req.statusLabel)));
  if(req.customerStatus==='delivery_waiting'||req.status==='customer_updated'){
   wrap.append(el('p','order-info-request-done',password?'Şifrəniz göndərildi, əməkdaşlarımız yoxlayır.':'Məlumatınız göndərildi. Sifarişiniz təhvil gözləyir.'));return wrap;
  }
  if(password){
   const red=el('div','order-info-request-message order-info-password-message');
   for(const part of req.parts||[{text:req.message}]){
    if(part.href&&/^https:\/\//i.test(part.href)){const a=el('a','order-info-request-link',part.text);a.href=part.href;a.target='_blank';a.rel='noopener noreferrer';red.append(a);}
    else red.append(document.createTextNode(part.text||''));
   }
   wrap.append(red,el('p','order-info-password-wait','⏳ Sifarişiniz gözləmədədir. Yeni şifrəni göndərmədiyiniz müddətcə sifarişiniz gözləmədə qalacaq. Əməkdaşlarımız sizi gözləyir. 💛'));
  }else wrap.append(message(req.message));
  const form=el('form','order-info-request-form'),error=el('p','order-info-request-error');error.setAttribute('role','alert');
  const fields=req.reason==='password'?(req.deliveryCorrection?['password','email']:['password']):(req.fields||[]);
  for(const f of fields){const [fallback,name,auto]=LABELS[f]||[f,f,'off'];const label=f==='email'&&req.deliveryCorrection?'Yeni e-poçt ünvanı (istəyə bağlı)':spotify?'Yeni Spotify şifrəniz':fallback;const l=el('label',null,label),i=el('input');i.name=name;i.setAttribute('aria-label',label);i.type=name==='email'?'email':'text';i.autocomplete=auto;i.maxLength=200;i.required=!(f==='email'&&req.deliveryCorrection);i.spellcheck=false;i.autocapitalize='off';l.append(i);
   if(password&&f==='password'){
    const eye=el('button','order-info-password-eye','👁');eye.type='button';eye.setAttribute('aria-label','Şifrəni gizlət');
    eye.onclick=()=>{i.type=i.type==='text'?'password':'text';eye.setAttribute('aria-label',i.type==='text'?'Şifrəni gizlət':'Şifrəni göstər');};const control=el('span','order-info-password-control');control.append(i,eye);l.append(control);
   }
   form.append(l);}
  if(!fields.length){const note=el('textarea');note.name='note';note.maxLength=500;note.rows=2;note.placeholder='Qeyd';form.append(note);}
  const send=el('button','order-info-request-send',password?'✓ Göndər':'Davam et');send.type='submit';form.append(error,send);
  bindSubmit(form,req,send,error,password);
  wrap.append(form);return wrap;
 }
 function bindSubmit(form,req,send,error,password){
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;busy=true;send.disabled=true;error.textContent='';
   const body=req.productLineId?{productLineId:req.productLineId}:{};for(const i of form.querySelectorAll('input,textarea'))if(i.value.trim())body[i.name]=i.value.trim();
   try{const r=await fetch('/api/payments/my-orders/'+encodeURIComponent(req.orderId)+'/info-request',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Göndərilmədi. Yenidən cəhd edin.');
    req.status='customer_updated';req.customerStatus='delivery_waiting';req.statusLabel=d.statusLabel||(password?'Hazırlanır':'Təhvil gözlənilir');
    if(password&&req.spotify&&req.account)req.account={...req.account,password:body.password};
    for(const i of form.querySelectorAll('input,textarea'))i.value='';paintCard(req,true);}
   catch(err){error.textContent=err.message;}finally{busy=false;send.disabled=false;}
  };
 }
 function spotifyBox(box,req,updated){
  const content=[el('h3',null,'Sifarişdə təqdim etdiyiniz məlumatlar')];
  if(!updated){
   const warning=el('div','spotify-correction-warning');
   const reset=el('a',null,'🔗 Spotify şifrəsini sıfırla');
   reset.href=SPOTIFY_RESET;reset.target='_blank';reset.rel='noopener noreferrer';
   warning.append(el('strong',null,'⚠ Göndərdiyiniz Spotify şifrəsi yanlışdır'),el('p',null,'Şifrənizi sıfırlayın və yeni şifrəni aşağıya yazıb göndərin.'),reset);
   content.push(warning);
  }
  const details=el('dl');
  for(const [label,value,password] of [['Gmail ünvanınız',req.account?.email,false],['Spotify şifrəniz',req.account?.password,true]]){
   if(!value)continue;
   const row=el('div'),text=el('dd',password?'spotify-correction-password':null,value);
   row.append(el('dt',null,label),text);details.append(row);
  }
  if(details.childElementCount)content.push(details);
  if(updated){
   const sent=el('p','spotify-correction-sent',SPOTIFY_SENT);sent.setAttribute('role','status');content.push(sent);
  }else{
   const form=el('form','order-info-request-form spotify-correction-form');
   const input=el('input'),send=el('button','order-info-request-send','✓ Göndər'),error=el('p','order-info-request-error');
   input.name='password';input.type='password';input.autocomplete='new-password';input.maxLength=200;input.required=true;
   input.placeholder='Yeni Spotify şifrəsi';input.setAttribute('aria-label',input.placeholder);
   send.type='submit';error.setAttribute('role','alert');
   form.append(input,send,error);bindSubmit(form,req,send,error,true);
   content.push(form,el('p','spotify-correction-wait','⏳ Yeni şifrəni göndərənə qədər sifariş gözləmədədir. Əməkdaşlarımız sizi gözləyir 💛'));
  }
  box.dataset.spotifyCorrection=updated?'updated':'waiting';
  box.replaceChildren(...content);box.hidden=false;
 }
 function paintSpotify(card,pill,req,force){
  const updated=req.status==='customer_updated';
  if(pill&&['completed','cancelled','rejected','expired','partial'].includes(pill.dataset.status))return;
  if(pill&&pill.dataset.infoState!==req.customerStatus&&(updated||!pill.classList.contains('order-info-password-badge'))){
   if(updated){
    delete pill.dataset.infoState;pill.classList.remove('order-info-password-badge');
    if(pill.dataset.status!=='preparing'||pill.textContent.trim()!=='⏳ Hazırlanır'){
     pill.dataset.status='preparing';pill.textContent='Hazırlanır';
     import('/order-card-presentation.mjs?v=partialview-1').then(({orderBadgeIcon})=>{
      if(pill.isConnected&&!pill.dataset.infoState&&pill.dataset.status==='preparing'&&pill.textContent==='Hazırlanır')pill.insertAdjacentHTML('afterbegin',orderBadgeIcon({state:'preparing',simple:true}));
     }).catch(()=>{});
    }
   }else{
    pill.dataset.infoState=req.customerStatus;pill.textContent=req.statusLabel;
    pill.classList.add('order-info-password-badge');
   }
  }
  if(!card.open||document.hidden||window.MirpanelPreview||window.MirpanelStorefrontView||document.querySelector('meta[name="customer-view-mode"]'))return;
  const submitted=card.querySelector('[data-customer-inputs]');
  if(force||submitted.dataset.spotifyCorrection!==(updated?'updated':'waiting'))spotifyBox(submitted,req,updated);
 }
 function paintCard(req,force=false){
  const card=document.querySelector('[data-order-id="'+CSS.escape(req.orderId)+'"]');if(!card)return;
  const state=req.customerStatus||req.status;
  const pill=card.querySelector('.browser-order-status');
  if(req.deliveryCorrection){
   const old=card.querySelector('[data-delivery-correction]');
   if(old?.dataset.state===state&&!force)return;
   const next=box(req);next.dataset.deliveryCorrection='';
   if(old)old.replaceWith(next);else {const summary=card.querySelector('summary');if(summary)summary.after(next);else card.prepend(next);}
   return;
  }
  if(req.reason==='password'&&req.spotify&&card.querySelectorAll('[data-customer-inputs]').length===1){
   paintSpotify(card,pill,req,force);return;
  }
  if(pill&&(pill.dataset.infoState!==state||force)){pill.dataset.infoState=state;pill.textContent=req.statusLabel||'';pill.classList.toggle('order-info-password-badge',req.reason==='password'&&state==='needs_info');}
  const old=card.querySelector('[data-info-request]');if(old&&old.dataset.state===state&&!force)return;
  const next=box(req);
  // The box takes the place of "Təhvil məlumatı hazır olduqda..."; otherwise it goes right under the header.
  const placeholder=[...card.querySelectorAll('p,div,span')].find(x=>x.childElementCount===0&&x.textContent.trim()===WAITING_TEXT);
  if(old)old.replaceWith(next);else if(placeholder){placeholder.hidden=true;placeholder.after(next);}else{const sum=card.querySelector('summary');if(sum)sum.after(next);else card.prepend(next);}
 }
 function paint(){if(loaded)for(const req of requests)paintCard(req);}
 document.addEventListener('toggle',event=>{if(event.target.matches?.('[data-order-id][open]'))paint();},true);
 let queued=false;new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}}).observe(document.documentElement,{childList:true,subtree:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load);else load();
 setInterval(()=>{if(!document.hidden&&requests.some(req=>req.deliveryCorrection))void load();},15000);
})();
