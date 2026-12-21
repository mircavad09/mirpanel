// "Məlumat gözlənilir": the team asked the customer for new order details (e.g. a new password).
// On Sifarişlərim the order shows "Şifrənizi yeniləyin" (or "Məlumat tələb olunur"), the steps and one
// input with "Davam et". The server checks the owner, the status and the rate limit. Not cancelled.
(()=>{
 if(window.mirpanelOrderInfoRequest)return;window.mirpanelOrderInfoRequest=true;
 if(!document.querySelector('link[data-order-info-css]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/order-info-request.css?v=order-problem-o-1';l.dataset.orderInfoCss='';document.head.append(l);}
 const LABELS={password:['Yeni şifrə','password','new-password'],email:['Yeni e-poçt ünvanı','email','email'],code:['Təsdiq kodu','code','one-time-code']};
 const WAITING_TEXT='Təhvil məlumatı hazır olduqda burada görünəcək.';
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
  wrap.dataset.requestId=req.id;
  wrap.append(el('strong',null,(password?'🔑 ':'')+(req.reasonLabel||req.statusLabel)));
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
    i.type='password';
    const eye=el('button','order-info-password-eye','👁');eye.type='button';eye.setAttribute('aria-label','Şifrəni göstər');
    eye.onclick=()=>{i.type=i.type==='text'?'password':'text';eye.setAttribute('aria-label',i.type==='text'?'Şifrəni gizlət':'Şifrəni göstər');};const control=el('span','order-info-password-control');control.append(i,eye);l.append(control);
   }
   form.append(l);}
  if(!fields.length){const note=el('textarea');note.name='note';note.maxLength=500;note.rows=2;note.placeholder='Qeyd';form.append(note);}
  const send=el('button','order-info-request-send',password?'✓ Göndər':'Davam et');send.type='submit';form.append(error,send);
  bindSubmit(form,req,send,error,password);
  if(password){
   const editor=el('details','order-info-password-editor');
   editor.append(el('summary',null,'🔑 Şifrəni yenilə'),form);wrap.append(editor);
  }else wrap.append(form);
  return wrap;
 }
 function bindSubmit(form,req,send,error,password){
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;busy=true;send.disabled=true;error.textContent='';
   const body=req.productLineId?{productLineId:req.productLineId}:{};for(const i of form.querySelectorAll('input,textarea'))if(i.value.trim())body[i.name]=i.value.trim();
   try{const r=await fetch('/api/payments/my-orders/'+encodeURIComponent(req.orderId)+'/info-request',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Göndərilmədi. Yenidən cəhd edin.');
    req.status='customer_updated';req.customerStatus='delivery_waiting';req.statusLabel=d.statusLabel||(password?'Hazırlanır':'Təhvil gözlənilir');
    for(const i of form.querySelectorAll('input,textarea'))i.value='';paintCard(req,true);}
   catch(err){error.textContent=err.message;}finally{busy=false;send.disabled=false;}
  };
 }
 function paintCard(req,force=false){
  const card=document.querySelector('[data-order-id="'+CSS.escape(req.orderId)+'"]');if(!card)return;
  const state=req.customerStatus||req.status;
  const pill=card.querySelector('.browser-order-status');
  if(req.deliveryCorrection){
   card.classList.toggle('browser-order-has-problem',state==='needs_info');
   const old=card.querySelector('[data-delivery-correction]');
   if(old?.dataset.state===state&&!force)return;
   const next=box(req);next.dataset.deliveryCorrection='';
   if(old)old.replaceWith(next);else {const summary=card.querySelector('summary');if(summary)summary.after(next);else card.prepend(next);}
   observeRead(next,req);
   return;
  }
  card.classList.toggle('browser-order-has-problem',state==='needs_info');
  if(pill&&(pill.dataset.infoState!==state||force)){pill.dataset.infoState=state;pill.textContent=req.statusLabel||'';pill.classList.toggle('order-info-password-badge',state==='needs_info');if(state==='delivery_waiting')pill.dataset.status='preparing';}
  const old=card.querySelector('[data-info-request]');if(old&&old.dataset.state===state&&old.dataset.requestId===req.id&&!force)return;
  const next=box(req);
  // The box takes the place of "Təhvil məlumatı hazır olduqda..."; otherwise it goes right under the header.
  const placeholder=[...card.querySelectorAll('p,div,span')].find(x=>x.childElementCount===0&&x.textContent.trim()===WAITING_TEXT);
  if(old)old.replaceWith(next);else if(placeholder){placeholder.hidden=true;placeholder.after(next);}else{const sum=card.querySelector('summary');if(sum)sum.after(next);else card.prepend(next);}
  observeRead(next,req);
 }
 function observeRead(node,req){
  if(req.status!=='waiting_customer'||req.readAt||window.MirpanelPreview||window.MirpanelStorefrontView||document.querySelector('meta[name="customer-view-mode"]'))return;
  const observer=new IntersectionObserver(entries=>{
   if(!node.isConnected){observer.disconnect();return;}
   if(document.hidden||!entries.some(entry=>entry.isIntersecting))return;
   observer.disconnect();
   void fetch('/api/community/notifications/read',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({messageId:'info:'+req.id})})
    .then(response=>{if(response.ok){req.readAt=true;document.dispatchEvent(new Event('community-tag-read'));}}).catch(()=>{});
  });
  observer.observe(node);
 }
 function paint(){if(loaded)for(const req of requests)paintCard(req);}
 document.addEventListener('toggle',event=>{if(event.target.matches?.('[data-order-id][open]'))paint();},true);
 let queued=false;new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}}).observe(document.documentElement,{childList:true,subtree:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load);else load();
 setInterval(()=>{if(!document.hidden&&requests.some(req=>req.deliveryCorrection))void load();},15000);
})();
