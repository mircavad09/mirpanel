// "Məlumat gözlənilir": the team asked the customer for new order details (e.g. a new password).
// On Sifarişlərim the order shows "Şifrənizi yeniləyin" (or "Məlumat tələb olunur"), the steps and one
// input with "Davam et". The server checks the owner, the status and the rate limit. Not cancelled.
(()=>{
 if(window.mirpanelOrderInfoRequest)return;window.mirpanelOrderInfoRequest=true;
 if(!document.querySelector('link[data-order-info-css]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/order-info-request.css?v=pf-1';l.dataset.orderInfoCss='';document.head.append(l);}
 const LABELS={password:['Yeni şifrə','password','new-password'],email:['Yeni e-poçt ünvanı','email','email'],code:['Təsdiq kodu','code','one-time-code']};
 let requests=[],loaded=false,busy=false,loading=false,loadAgain=false,accountKey,epoch=0;
 const originalPills=new WeakMap();
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
 const preview=()=>!!(window.MirpanelPreview||window.MirpanelStorefrontView||document.querySelector('meta[name="customer-view-mode"]'));
 async function load(){
  if(preview()||busy)return;
  if(loading){loadAgain=true;return;}loading=true;
  const run=epoch;
  try{const r=await fetch('/api/payments/my-orders/info-requests',{credentials:'same-origin',cache:'no-store'});if(!r.ok||run!==epoch)return;const d=await r.json();if(run!==epoch)return;requests=Array.isArray(d.requests)?d.requests:[];loaded=true;
   const active=new Set(requests.filter(req=>req.deliveryCorrection).map(req=>req.orderId));for(const node of document.querySelectorAll('[data-delivery-correction]'))if(!active.has(node.dataset.infoRequest))node.remove();
   paint();}catch{}finally{loading=false;if(loadAgain){loadAgain=false;void load();}}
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
  wrap.append(el('strong',null,req.reasonLabel||req.statusLabel));
  if(req.customerStatus==='delivery_waiting'||req.status==='customer_updated'){
   wrap.append(el('p','order-info-request-done',password?'Şifrəniz göndərildi, əməkdaşlarımız yoxlayır.':'Məlumatınız göndərildi. Sifarişiniz təhvil gözləyir.'));return wrap;
  }
  if(req.parts||password){
   const red=el('div','order-info-request-message'+(password?' order-info-password-message':''));
   for(const part of req.parts||[{text:req.message}]){
    if(part.href&&/^https:\/\//i.test(part.href)){const a=el('a','order-info-request-link',part.text);a.href=part.href;a.target='_blank';a.rel='noopener noreferrer';red.append(a);}
    else red.append(document.createTextNode(part.text||''));
   }
   wrap.append(red);
  }else wrap.append(message(req.message));
  const form=el('form','order-info-request-form'),error=el('p','order-info-request-error');error.setAttribute('role','alert');
  const fields=password?['password','email']:(req.fields||[]);
  for(const f of fields){const [fallback,name,auto]=LABELS[f]||[f,f,'off'];const label=f==='email'&&password?'Yeni e-poçt ünvanı (istəyə bağlı)':spotify?'Yeni Spotify şifrəniz':fallback;const l=el('label',null,label),i=el('input');i.name=name;i.setAttribute('aria-label',label);i.type=name==='email'?'email':'text';i.autocomplete=auto;i.maxLength=200;i.required=!(f==='email'&&password);i.spellcheck=false;i.autocapitalize='off';l.append(i);
   if(password&&f==='password'){
    i.type='password';
    const eye=el('button','order-info-password-eye');eye.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';eye.type='button';eye.setAttribute('aria-label','Şifrəni göstər');
    eye.onclick=()=>{i.type=i.type==='text'?'password':'text';eye.setAttribute('aria-label',i.type==='text'?'Şifrəni gizlət':'Şifrəni göstər');};const control=el('span','order-info-password-control');control.append(i,eye);l.append(control);
   }
   form.append(l);}
  if(!fields.length){const note=el('textarea');note.name='note';note.maxLength=500;note.rows=2;note.placeholder='Qeyd';form.append(note);}
  const send=el('button','order-info-request-send',password?'Göndər':'Davam et');send.type='submit';form.append(error,send);
  bindSubmit(form,req,send,error,password);
  if(password){
   const editor=el('details','order-info-password-editor');
   editor.append(el('summary',null,'Şifrəni yenilə'),form);wrap.append(editor);
  }else wrap.append(form);
  return wrap;
 }
 function bindSubmit(form,req,send,error,password){
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;busy=true;send.disabled=true;error.textContent='';
   const body={...(req.id?{requestId:req.id}:{}),...(req.productLineId?{productLineId:req.productLineId}:{})};for(const i of form.querySelectorAll('input,textarea'))if(i.value.trim())body[i.name]=i.value.trim();
   try{const r=await fetch('/api/payments/my-orders/'+encodeURIComponent(req.orderId)+'/info-request',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Göndərilmədi. Yenidən cəhd edin.');
    req.status='customer_updated';req.customerStatus='delivery_waiting';req.statusLabel=d.statusLabel||(password?'Hazırlanır':'Təhvil gözlənilir');
    requests=requests.map(r=>r.id===req.id?req:r);
    for(const i of form.querySelectorAll('input,textarea'))i.value='';paintCard(req,true);cardRefresh(req.orderId);
    if(req.id)window.dispatchEvent(new CustomEvent('mirpanel:order-info-sent',{detail:{requestId:req.id,orderId:req.orderId,from:'order'}}));}
   catch(err){error.textContent=err.message;}finally{busy=false;send.disabled=false;void load();}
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
  if(pill&&(pill.dataset.infoState!==state||force)){if(!originalPills.has(pill))originalPills.set(pill,pill.cloneNode(true));pill.dataset.infoState=state;pill.textContent=req.statusLabel||'';pill.classList.toggle('order-info-password-badge',state==='needs_info');if(state==='delivery_waiting')pill.dataset.status='preparing';}
  const old=card.querySelector('[data-info-request]');if(old&&old.dataset.state===state&&old.dataset.requestId===String(req.id)&&!force)return;
  const next=box(req);
  if(old)old.replaceWith(next);else{const sum=card.querySelector('summary');if(sum)sum.after(next);else card.prepend(next);}
  observeRead(next,req);
 }
 function observeRead(node,req){
  if(req.status!=='waiting_customer'||req.readAt||preview())return;
  const observer=new IntersectionObserver(entries=>{
   if(!node.isConnected){observer.disconnect();return;}
   if(document.hidden||!node.closest('[data-order-id]')?.open||!entries.some(entry=>entry.isIntersecting))return;
   observer.disconnect();
   void fetch('/api/community/notifications/read',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({messageId:'info:'+req.id})})
    .then(response=>{if(response.ok){req.readAt=true;document.dispatchEvent(new Event('community-tag-read'));}}).catch(()=>{});
  });
  observer.observe(node);
 }
 const cardRefresh=id=>document.dispatchEvent(new CustomEvent('mirpanel:order-inputs-changed',{detail:id}));
 function paint(){if(!loaded)return;
  for(const req of requests)paintCard(req);
  const list=document.getElementById('browserOrders');if(!list)return;
  const current=new Set(requests.map(r=>r.orderId));
  for(const el of list.querySelectorAll('[data-info-request]:not([data-delivery-correction])'))if(!current.has(el.dataset.infoRequest)){
   const card=el.closest('[data-order-id]'),pill=card?.querySelector('.browser-order-status'),original=pill&&originalPills.get(pill);
   el.remove();card?.classList.remove('browser-order-has-problem');if(original)pill.replaceWith(original);
  }
  const pending=requests.filter(r=>r.customerStatus==='needs_info'&&!r.deliveryCorrection).map(r=>list.querySelector('[data-order-id="'+CSS.escape(r.orderId)+'"]')).filter(Boolean);
  for(let i=0;i<pending.length;i++)if(list.children[i]!==pending[i])list.insertBefore(pending[i],list.children[i]||null);
  const target=new URLSearchParams(location.search).get('order');
  const next=pending.find(card=>requests.some(r=>r.orderId===card.dataset.orderId&&String(r.orderCode)===target))||(!target?pending[0]:null);
  const key=next?.querySelector('[data-request-id]')?.dataset.requestId;
  if(key&&list.dataset.activeProblem!==key){list.dataset.activeProblem=key;next.open=true;}
 }
 document.addEventListener('toggle',event=>{if(event.target.matches?.('[data-order-id][open]'))paint();},true);
 let queued=false;new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}}).observe(document.documentElement,{childList:true,subtree:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load);else load();
 window.addEventListener('mirpanel:orders-loaded',()=>{if(!loaded)void load();else paint();});
 window.addEventListener('mirpanel:account',event=>{const key=event.detail?.user_id||event.detail?.id||null;if(key===accountKey)return;accountKey=key;epoch++;requests=[];loaded=true;paint();loaded=false;if(key&&document.getElementById('browserOrders'))void load();});
 // The same request answered in the chat card of this page.
 window.addEventListener('mirpanel:order-info-sent',event=>{
  const req=event.detail?.from==='chat'&&requests.find(r=>r.id===event.detail.requestId);if(!req)return;
  req.status='customer_updated';req.customerStatus='delivery_waiting';req.statusLabel=req.reason==='password'?'Hazırlanır':'Təhvil gözlənilir';paintCard(req,true);cardRefresh(req.orderId);void load();
 });
 setInterval(()=>{if(!document.hidden&&document.getElementById('browserOrders'))void load();},15000);
})();
