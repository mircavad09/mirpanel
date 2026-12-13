// "Məlumat gözlənilir": the team asked the customer for new order details (e.g. a new password).
// On Sifarişlərim the order shows "Şifrənizi yeniləyin" (or "Məlumat tələb olunur"), the steps and one
// input with "Davam et". The server checks the owner, the status and the rate limit. Not cancelled.
(()=>{
 if(window.mirpanelOrderInfoRequest)return;window.mirpanelOrderInfoRequest=true;
 if(!document.querySelector('link[data-order-info-css]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/order-info-request.css?v=info-request-2';l.dataset.orderInfoCss='';document.head.append(l);}
 const LABELS={password:['Yeni şifrə','password','new-password'],email:['Yeni e-poçt ünvanı','email','email'],code:['Təsdiq kodu','code','one-time-code']};
 const WAITING_TEXT='Təhvil məlumatı hazır olduqda burada görünəcək.';
 let requests=[],loaded=false,busy=false;
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
 async function load(){
  try{const r=await fetch('/api/payments/my-orders/info-requests',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const d=await r.json();requests=Array.isArray(d.requests)?d.requests:[];loaded=true;paint();}catch{}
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
  if(req.customerStatus==='delivery_waiting'||req.status==='customer_updated'){wrap.append(el('p','order-info-request-done','Məlumatınız göndərildi. Sifarişiniz təhvil gözləyir.'));return wrap;}
  wrap.append(message(req.message));
  const form=el('form','order-info-request-form'),error=el('p','order-info-request-error');error.setAttribute('role','alert');
  const fields=req.reason==='password'?['password']:(req.fields||[]);
  for(const f of fields){const [label,name,auto]=LABELS[f]||[f,f,'off'];const l=el('label',null,label),i=el('input');i.name=name;i.type=name==='email'?'email':'text';i.autocomplete=auto;i.maxLength=200;i.required=true;i.spellcheck=false;i.autocapitalize='off';l.append(i);form.append(l);}
  if(!fields.length){const note=el('textarea');note.name='note';note.maxLength=500;note.rows=2;note.placeholder='Qeyd';form.append(note);}
  const send=el('button','order-info-request-send','Davam et');send.type='submit';form.append(error,send);
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;busy=true;send.disabled=true;error.textContent='';
   const body={};for(const i of form.querySelectorAll('input,textarea'))if(i.value.trim())body[i.name]=i.value.trim();
   try{const r=await fetch('/api/payments/my-orders/'+encodeURIComponent(req.orderId)+'/info-request',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Göndərilmədi. Yenidən cəhd edin.');
    req.status='customer_updated';req.customerStatus='delivery_waiting';req.statusLabel=d.statusLabel||'Təhvil gözlənilir';for(const i of form.querySelectorAll('input,textarea'))i.value='';paintCard(req,true);}
   catch(err){error.textContent=err.message;}finally{busy=false;send.disabled=false;}
  };
  wrap.append(form);return wrap;
 }
 function paintCard(req,force=false){
  const card=document.querySelector('[data-order-id="'+CSS.escape(req.orderId)+'"]');if(!card)return;
  const state=req.customerStatus||req.status;
  const pill=card.querySelector('.browser-order-status');
  if(pill&&(pill.dataset.infoState!==state||force)){pill.dataset.infoState=state;pill.textContent=req.statusLabel||'';}
  const old=card.querySelector('[data-info-request]');if(old&&old.dataset.state===state&&!force)return;
  const next=box(req);
  // The box takes the place of "Təhvil məlumatı hazır olduqda..."; otherwise it goes right under the header.
  const placeholder=[...card.querySelectorAll('p,div,span')].find(x=>x.childElementCount===0&&x.textContent.trim()===WAITING_TEXT);
  if(old)old.replaceWith(next);else if(placeholder){placeholder.hidden=true;placeholder.after(next);}else{const sum=card.querySelector('summary');if(sum)sum.after(next);else card.prepend(next);}
 }
 function paint(){if(loaded)for(const req of requests)paintCard(req);}
 let queued=false;new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}}).observe(document.documentElement,{childList:true,subtree:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load);else load();
})();
