const key='mirpanel-product-request-v1';
let dialog,busy=false,trigger,sessionUser=null,requestId=null,accepted=false;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
function read(){try{const d=JSON.parse(sessionStorage.getItem(key)||'null');return d&&Date.now()-d.at<3600000?d:null;}catch{return null;}}
function store(){if(!dialog||accepted)return;const f=dialog.querySelector('form');try{sessionStorage.setItem(key,JSON.stringify({name:f.elements.productName.value,note:f.elements.note.value,clientId:requestId,user:sessionUser,at:Date.now()}));}catch{}}
async function api(path,body){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(path,{credentials:'same-origin',cache:'no-store',signal:controller.signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Sorğu göndərilmədi. Yenidən cəhd edin.'),{status:r.status});return d;}catch(e){if(e.name==='AbortError')throw Error('Cavab gecikir. Məlumatlar saxlanıb; eyni sorğunu yenidən sınayın.');throw e;}finally{clearTimeout(timer);}}
function setup(){
 if(dialog)return;
 const css=el('link');css.rel='stylesheet';css.href='/product-request.css?v=20261129';document.head.append(css);
 dialog=el('dialog');dialog.className='product-request-dialog';dialog.setAttribute('aria-labelledby','productRequestTitle');dialog.setAttribute('aria-describedby','productRequestDescription');
 const form=el('form'),title=el('h2','Bu məhsulu satışa çıxarın'),description=el('p','Saytda görmək istədiyiniz məhsulu bizə bildirin.');title.id='productRequestTitle';description.id='productRequestDescription';
 const label=el('label','Məhsulun adı'),name=el('input');name.name='productName';name.required=true;name.maxLength=160;name.placeholder='Adobe Photoshop';label.append(name);
 const noteLabel=el('label','Qeyd (istəyə bağlı)'),note=el('textarea');note.name='note';note.maxLength=1000;note.rows=3;note.placeholder='Hansı versiya, paket və nə vaxt lazımdır?';noteLabel.append(note);
 const status=el('p');status.className='product-request-status';status.setAttribute('role','status');const actions=el('div'),send=el('button','Sorğu göndər'),close=el('button','Bağla');actions.className='product-request-actions';send.type='submit';close.type='button';send.className='primary';actions.append(send,close);form.append(title,description,label,noteLabel,status,actions);dialog.append(form);document.body.append(dialog);
 const finish=()=>{store();dialog.close();};close.onclick=finish;dialog.addEventListener('cancel',()=>store());dialog.addEventListener('close',()=>{if(trigger?.isConnected)trigger.focus({preventScroll:true});});
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish();}});
 for(const input of [name,note])input.oninput=()=>{requestId=crypto.randomUUID();accepted=false;store();};
 form.onsubmit=async event=>{event.preventDefault();if(busy||!form.reportValidity())return;const productName=name.value.trim();if(!productName){name.focus();return;}busy=true;name.disabled=note.disabled=send.disabled=true;status.textContent='Yoxlanılır…';store();
  try{const session=await api('/api/auth/get-session');if(!session?.user?.id){store();location.assign('/hesab?next='+encodeURIComponent('/?productRequest=1'));return;}
   if(sessionUser&&sessionUser!==session.user.id){requestId=crypto.randomUUID();}sessionUser=session.user.id;store();status.textContent='Göndərilir…';
   const result=await api('/api/community/support/product-request',{clientId:requestId,productName,note:note.value.trim()});
   if(result.acceptedClientId!==requestId||!result.thread?.id||!result.productRequestId)throw Error('Server sorğunun saxlanmasını təsdiqləmədi. Eyni sorğunu yenidən sınayın.');
   accepted=true;try{sessionStorage.removeItem(key);}catch{}name.value=note.value='';dialog.close();
   if(!document.getElementById('supportWidget')){await new Promise((resolve,reject)=>{const s=el('script');s.src='/support-widget.js?v=support-launcher-20261207';s.onload=resolve;s.onerror=reject;document.body.append(s);});}
   // The shared widget fetches the authorised conversation; no synthetic read
   // receipt or duplicate send is dispatched here.
   window.MirpanelProductRequestThread=result.thread.id;
   window.dispatchEvent(new CustomEvent('mirpanel:support-thread',{detail:{threadId:result.thread.id}}));
   // If its lazy customer module is still loading, the same thread is fetched
   // from this URL-independent event once that module announces readiness.
  }catch(e){status.textContent=e.message;if(e.status===401){store();location.assign('/hesab?next='+encodeURIComponent('/?productRequest=1'));}}
  finally{busy=false;name.disabled=note.disabled=send.disabled=false;}
 };
}
export function openProductRequest(source){setup();trigger=source||document.activeElement;if(dialog.open)return;const d=read(),f=dialog.querySelector('form');accepted=false;if(d){f.elements.productName.value=d.name||'';f.elements.note.value=d.note||'';requestId=d.clientId;sessionUser=d.user||null;}else{f.reset();requestId=crypto.randomUUID();sessionUser=null;}if(!/^[a-f0-9-]{36}$/i.test(requestId||''))requestId=crypto.randomUUID();dialog.querySelector('[role=status]').textContent='';dialog.showModal();f.elements.productName.focus();}
