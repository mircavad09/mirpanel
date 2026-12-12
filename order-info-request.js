// "Məlumat gözlənilir": the team asked the customer for new order details (e.g. a new password).
// Shows the request on the order card and sends the new details. The order is not cancelled.
(()=>{
 if(window.mirpanelOrderInfoRequest)return;window.mirpanelOrderInfoRequest=true;
 const LABELS={password:['Yeni şifrə','password','new-password'],email:['Yeni e-poçt ünvanı','email','email'],code:['Təsdiq kodu','code','one-time-code']};
 let requests=[],loaded=false,busy=false;
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
 async function load(){
  try{const r=await fetch('/api/payments/my-orders/info-requests',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const d=await r.json();requests=Array.isArray(d.requests)?d.requests:[];loaded=true;paint();}catch{}
 }
 // URLs in the notice (password-reset link) become links; the rest stays plain text.
 const linked=(p,text)=>{for(const part of String(text||'').split(/(https:\/\/[^\s]+)/)){if(/^https:\/\//.test(part)){const a=el('a',null,part);a.href=part;a.target='_blank';a.rel='noopener noreferrer';p.append(a);}else p.append(part);}return p;};
 function box(req){
  const wrap=el('section','order-info-request');wrap.dataset.infoRequest=req.orderId;wrap.setAttribute('aria-live','polite');
  wrap.append(el('strong','order-info-request-status',req.statusLabel),linked(el('p','order-info-request-message'),req.message));
  if(req.status==='customer_updated'){wrap.append(el('p','order-info-request-done','Məlumatınız göndərildi. Satıcı yoxlayıb təhvil verəcək.'));return wrap;}
  const form=el('form','order-info-request-form'),error=el('p','order-info-request-error');error.setAttribute('role','alert');
  form.append(el('b',null,'Yeni məlumatı qeyd et'));
  for(const f of req.fields||[]){const [label,name,auto]=LABELS[f]||[f,f,'off'];const l=el('label',null,label),i=el('input');i.name=name;i.type=name==='email'?'email':'text';i.autocomplete=auto;i.maxLength=200;i.required=true;i.spellcheck=false;i.autocapitalize='off';l.append(i);form.append(l);}
  const note=el('textarea');note.name='note';note.maxLength=500;note.rows=2;note.placeholder='Qeyd (istəyə bağlı)';form.append(note);
  const send=el('button','order-info-request-send',(req.fields||[]).length?'Göndər':'Yenidən təsdiq et');send.type='submit';form.append(error,send);
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;busy=true;send.disabled=true;error.textContent='';
   const body={};for(const i of form.querySelectorAll('input,textarea'))if(i.value.trim())body[i.name]=i.value.trim();
   try{const r=await fetch('/api/payments/my-orders/'+encodeURIComponent(req.orderId)+'/info-request',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Göndərilmədi. Yenidən cəhd edin.');
    req.status='customer_updated';req.statusLabel=d.statusLabel||'Təsdiq gözlənilir';for(const i of form.querySelectorAll('input,textarea'))i.value='';wrap.replaceWith(box(req));}
   catch(err){error.textContent=err.message;}finally{busy=false;send.disabled=false;}
  };
  wrap.append(form);return wrap;
 }
 function paint(){
  if(!loaded)return;
  for(const req of requests){
   const card=document.querySelector('[data-order-id="'+CSS.escape(req.orderId)+'"]');if(!card)continue;
   const old=card.querySelector('[data-info-request]');if(old&&old.dataset.state===req.status)continue;
   const next=box(req);next.dataset.state=req.status;if(old)old.replaceWith(next);else card.prepend(next);
  }
 }
 let queued=false;new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}}).observe(document.documentElement,{childList:true,subtree:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load);else load();
})();
