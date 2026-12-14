// Team sign-in (staff / seller). Separate from the owner sign-in; does not need an owner session.
const form=document.getElementById('loginForm'),errorBox=document.getElementById('loginError'),button=document.getElementById('loginBtn'),wake=document.getElementById('loginWake');
const i18n=window.MirpanelTeamI18n,t=k=>i18n?.t(k)||k;
const passwordInput=document.getElementById('password'),passwordToggle=document.getElementById('togglePassword');
function paintPassword(){
 const mask=passwordInput.type==='password';
 passwordToggle?.setAttribute('aria-pressed',String(mask));
 passwordToggle?.setAttribute('aria-label',t(mask?'login.showPassword':'login.hidePassword'));
}
passwordToggle?.addEventListener('click',()=>{passwordInput.type=passwordInput.type==='text'?'password':'text';paintPassword();});
function paint(){
 paintPassword();
 const lang=i18n?.lang()||'az';document.documentElement.lang=lang;document.title=t('login.title');
 for(const n of document.querySelectorAll('[data-i18n]'))n.textContent=t(n.dataset.i18n);
 for(const b of document.querySelectorAll('.teamLangSwitch [data-lang]'))b.setAttribute('aria-pressed',String(b.dataset.lang===lang));
}
for(const b of document.querySelectorAll('.teamLangSwitch [data-lang]'))b.addEventListener('click',()=>{i18n?.remember(b.dataset.lang);window.__teamLangPicked=b.dataset.lang;paint();});
paint();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// A sleeping or restarting server (503 / 502 / 504 / network error) gets up to 5 retries, 2 s apart.
async function post(body){
 for(let attempt=0;;attempt++){
  let r=null;try{r=await fetch('/api/team/login',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body});}catch{r=null;}
  if(r&&![502,503,504].includes(r.status)){wake.hidden=true;return r;}
  if(attempt>=5){wake.hidden=true;throw Error(t('server.down'));}
  wake.textContent=t('server.waking');wake.hidden=false;await sleep(2000);
 }
}
form.addEventListener('submit',async e=>{
 e.preventDefault();if(button.disabled)return;errorBox.textContent='';button.disabled=true;button.textContent=t('login.checking');
 try{
  // Login names are not case-sensitive: "Semaye" signs in as "semaye".
  const r=await post(JSON.stringify({login:document.getElementById('username').value.trim().toLowerCase(),password:document.getElementById('password').value,lang:window.__teamLangPicked||undefined}));
  const d=await r.json().catch(()=>({}));
  if(!r.ok){
   if(d.code==='TEAM_LOCKED'&&Number.isInteger(d.retryMinutes)){
    const n=d.retryMinutes,az=(i18n?.lang()||'az')==='az';
    throw Error(az?`Çox sayda səhv cəhd. ${n} dəqiqə sonra yenidən yoxlayın və ya rəhbərə müraciət edin.`:
     `Too many failed attempts. Try again in ${n} min or contact your administrator.`);
   }
   throw Error(d.error||t('login.failed'));
  }
  const destination=/^#(?:verify-email=[a-z0-9_-]{43}|hazir-hesab-stoku|netflix-hesablari|maya-deyeri-ve-qazanc)$/i.test(location.hash)?location.hash:'';
  location.replace('/team'+destination);
 }catch(err){errorBox.textContent=err.message||t('login.failed');}
 finally{button.disabled=false;button.textContent=t('login.submit');}
});
