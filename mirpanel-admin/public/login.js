const form=document.getElementById('loginForm');
const password=document.getElementById('password');
const eye=document.getElementById('togglePassword');
const errorBox=document.getElementById('loginError');
const button=document.getElementById('loginBtn');
const text=window.MirpanelLoginText;
let lang='az', failure=null;
try{if(localStorage.getItem('mp_lang')==='en')lang='en';}catch{}
const labels={
 az:{show:'Şifrəni göstər',hide:'Şifrəni gizlət',unavailable:'Giriş hazırda mümkün deyil. Yenidən cəhd edin.',locked:'Çox sayda giriş cəhdi olub. Bir qədər sonra yenidən cəhd edin.',session:'Sessiya təsdiqlənmədi. Yenidən daxil olun.'},
 en:{show:'Show password',hide:'Hide password',unavailable:'Sign-in is unavailable. Please try again.',locked:'Too many sign-in attempts. Please try again later.',session:'Your session could not be verified. Please sign in again.'}
};
function render(){
 document.documentElement.lang=lang;
 document.title='MirPanel · '+text[lang].panel;
 document.querySelectorAll('[data-t]').forEach(el=>{el.textContent=text[lang][el.dataset.t];});
 document.querySelectorAll('[data-p]').forEach(el=>{el.placeholder=text[lang][el.dataset.p];});
 document.querySelectorAll('[data-l]').forEach(el=>{
  const selected=el.dataset.l===lang;
  el.classList.toggle('on',selected);
  el.setAttribute('aria-pressed',String(selected));
 });
 eye.setAttribute('aria-label',labels[lang][password.type==='password'?'show':'hide']);
 errorBox.hidden=!failure;
 errorBox.classList.toggle('show',!!failure);
 if(failure)document.getElementById('loginErrorText').textContent=labels[lang][failure]??text[lang].err;
}
document.querySelectorAll('[data-l]').forEach(el=>el.addEventListener('click',()=>{
 lang=el.dataset.l;
 try{localStorage.setItem('mp_lang',lang);}catch{}
 render();
}));
eye.addEventListener('click',()=>{
 const visible=password.type==='password';
 password.type=visible?'text':'password';
 eye.setAttribute('aria-pressed',String(visible));
 render();
});
const query=new URLSearchParams(location.search);
if(query.get('reason')==='session_required')failure='session';
render();
form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(button.disabled)return;
 button.disabled=true;
 button.setAttribute('aria-busy','true');
 failure=null;
 render();
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),20000);
 let navigating=false;
 try{
  // A panel tab may be extending its sign-in right now: its answer must not replace the new one.
  const inTurn=work=>navigator.locks?navigator.locks.request('mirpanel-team-sign-in',{signal:controller.signal},work):work();
  const response=await inTurn(()=>fetch('/api/login',{method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({username:form.elements.username.value,password:password.value,remember:document.getElementById('remember').checked,lang})}));
  errorBox.dataset.loginStatus=String(response.status);
  if(!response.ok){failure=response.status===429?'locked':response.status===401||response.status===403?'err':'unavailable';return;}
  const result=await response.json();
  if(result.ok!==true||!['admin','staff','seller'].includes(result.role)){failure='unavailable';return;}
  const owner=result.role==='admin';
  const session=await fetch(owner?'/api/session':'/api/team/me',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
  errorBox.dataset.sessionStatus=String(session.status);
  if(!session.ok){failure='session';return;}
  if(owner&&(await session.json()).ok!==true){failure='session';return;}
  try{localStorage.setItem('mp_lang',lang);}catch{}
  const next=query.get('next');
  const destination=new URL(owner?'/admin.html':'/team',location.origin);
  const teamThread=next?.match(/^\/team\?supportThread=([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:#canli-destek)?$/i)?.[1];
  if(!owner&&result.role==='staff'&&teamThread){
   destination.searchParams.set('supportThread',teamThread);
   destination.hash='canli-destek';
  }else if(owner&&next&&/^\/admin(?:\.html|\/isci-stok-maas)(?:[?#]|$)/.test(next)){
   const requested=new URL(next,location.origin);
   destination.pathname=requested.pathname;
   destination.search=requested.search;
   destination.hash=requested.hash;
  }
  if(owner&&destination.searchParams.has('supportThread'))destination.hash='canli-destek';
  if(!destination.hash)destination.hash=location.hash;
  navigating=true;
  location.assign(destination.href);
 }catch{
  failure='unavailable';
 }finally{
  clearTimeout(timeout);
  if(!navigating){button.disabled=false;button.removeAttribute('aria-busy');render();}
 }
});
