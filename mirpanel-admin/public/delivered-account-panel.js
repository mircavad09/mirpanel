const el=(tag,text,cls)=>{const elem=document.createElement(tag);if(text!=null)elem.textContent=text;if(cls)elem.className=cls;return elem;};
const date=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'short',timeStyle:'short'});
const copyIcon='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
const copy=(value,english,inline=false,words=false)=>{const text=english?'Copy':'Kopyala',button=el('button',inline&&!words?null:text,words?'deliveredAccountCopy moCopyText':inline?'deliveredAccountCopy moCopy':'btn deliveredAccountCopy');button.type='button';
 if(words)inline=false;
 if(inline){button.innerHTML=copyIcon;button.title=text;button.setAttribute('aria-label',text);}
 const say=done=>{if(inline){button.title=done;button.setAttribute('aria-label',done);}else button.textContent=done;};
 button.onclick=async()=>{
 try{await navigator.clipboard.writeText(value);say(english?'Copied':'Kopyalandı');if(inline)window.toast?.('Kopyalandı.');setTimeout(()=>say(text),1000);}
 catch{say(english?'Try again':'Yenidən cəhd et');}
};return button;};
let panelSequence=0;
const names={email:'Email',password:'Password',roomName:'Room',roomCode:'Room PIN',profile:'Profile',pin:'PIN',code:'Code'};
export function ensureDeliveredAccountStyle(){
 if(document.querySelector('link[data-delivered-account]'))return;
 const css=el('link');css.rel='stylesheet';css.href='/delivered-account-panel.css?v=ms-1';css.dataset.deliveredAccount='';document.head.append(css);
}

export function renderDeliveredAccounts(host,data,english=false,inline=false){
 const t=(az,en)=>english?en:az;
 const body=el('div',null,'deliveredAccountContent');
 // Inside an order card the box already has its own heading; where it came from belongs to "Ətraflı" there.
 const words=inline&&!!host.closest('.moOrder'),facts=words?host.closest('.moOrder').querySelector('[data-account-facts]'):null;facts?.replaceChildren();
 const extra=(unit,name,value,line)=>{
  if(facts){const several=data.lines.length>1;facts.append(el('div'));facts.lastChild.append(el('span',(several?line.title+': ':'')+name),el('b',value));return;}
  const row=el('div',null,'deliveredAccountField deliveredAccountFrom');row.append(el('span',name),el('span',value,'deliveredAccountValue'));unit.append(row);
 };
 if(inline)body.classList.add('isInline');
 else if(data.cancelled)body.append(el('strong',t('Ləğvdən əvvəl verilmiş hesab','Account delivered before cancellation'),'deliveredAccountCancelled'));
 else body.append(el('strong',t('Təhvil verilən hesab','Delivered account'),'deliveredAccountHeading'));
 for(const line of data.lines||[]){
  const section=el('section',null,'deliveredAccountProduct');
  const twins=data.lines.filter(other=>other.title===line.title).length>1;
  const product=el('strong',[line.title,words&&!twins?'':line.plan].filter(Boolean).join(' · '));product.dataset.i18nData='';if(!inline||data.lines.length>1)section.append(product);
  if(!line.accounts.length)section.append(el('p',inline&&data.cancelled?'Hesab verilməyib.':t('Təhvil qeydi yoxdur.','No delivery recorded.')));
  for(const account of line.accounts){
   const unit=el('article',null,'deliveredAccountUnit');
   if(account.unavailable){unit.append(el('p',t('Təhvil qeydi açıla bilmədi.','Delivery record unavailable.')));section.append(unit);continue;}
   const kind={stock:t('Stokdan','From stock'),own:t('Müştərinin öz hesabı · aktivləşdirildi','Customer account · activated'),code:t('Kod','Code'),manual:t('Əl ilə təhvil','Manual delivery')}[account.kind];
   const head=el('div',null,'deliveredAccountMeta');
   if(account.replaced)head.append(el('span',t('YENİ','NEW'),'deliveredAccountNew'));
   if(kind)head.append(el('span',kind,'deliveredAccountKind'));
   if(Number.isFinite(Date.parse(account.at)))head.append(el('time',date.format(new Date(account.at))));
   if(!inline)unit.append(head);
   else if(account.replaced)unit.append(head.firstElementChild);
   for(const field of account.fields||[]){
    if(field.key==='password'&&field.value==='')continue;
    const row=el('div',null,'deliveredAccountField');
    const link=field.key==='password'&&/^https?:\/\/\S+$/i.test(field.value||'');
    const label=el('span',link?'Link':english?(names[field.key]||field.label):field.label),value=el('span',field.value,'deliveredAccountValue');value.dataset.i18nData='';
    if(link)value.classList.add('deliveredAccountLink');
    row.append(label,value,copy(field.value,english,inline,words));unit.append(row);
   }
   if(inline&&kind)extra(unit,'Haradan',kind,line);
   if(inline&&account.replaced&&Number.isFinite(Date.parse(account.at)))extra(unit,'Dəyişdirilib',date.format(new Date(account.at)),line);
   if(account.message){
    const instructions=el('details',null,'deliveredAccountInstructions');
    const row=el('div',null,'deliveredAccountMessage'),message=el('span',account.message);message.dataset.i18nData='';
    row.append(message,copy(account.message,english,inline,words));
    instructions.append(el('summary',english?'Instructions (hidden)':'Təlimat (gizli)'),row);unit.append(instructions);
   }
   for(const item of account.history||[]){
    const old=el('div',null,'deliveredAccountOld');
    const email=el('s',item.email||t('Məlumat saxlanılmayıb','Not recorded'));email.dataset.i18nData='';old.append(el('small',t('Köhnə hesab','Old account')),email);
    if(item.email&&account.fields?.some(field=>field.key==='email'&&String(field.value).trim().toLowerCase()===item.email.trim().toLowerCase()))
     old.replaceChildren(el('small',t('Hesab eynidir, giriş məlumatı yenilənib','Same account, login details renewed')));
    if(Number.isFinite(Date.parse(item.at)))old.append(el('time',date.format(new Date(item.at))));
    unit.append(old);
   }
   section.append(unit);
  }
  body.append(section);
 }
 if(!data.lines?.length)body.append(el('p',inline&&data.cancelled?'Hesab verilməyib.':t('Təhvil qeydi yoxdur.','No delivery recorded.')));
 host.replaceChildren(body);
}

export function mountDeliveredAccountPanel(host,id,read,{english=false}={}){
 if(!host||host.dataset.deliveredMounted)return;
 ensureDeliveredAccountStyle();host.dataset.deliveredMounted='1';
 const details=el('details',null,'deliveredAccountPanel'),summary=el('summary',null,'deliveredAccountSummary'),body=el('div',null,'deliveredAccountBody');
 const mobile=matchMedia('(max-width:768px)'),inline=host.classList.contains('moAccount');
 summary.textContent=mobile.matches?(english?'Account details ▾':'Hesab məlumatı ▾'):(english?'Delivered account':'Təhvil verilən hesab');
 details.append(summary,body);host.append(details);
 const actions=host.closest('.paymentOrderCardDetails')?.querySelector('.paymentOrderActions');
 let trigger;
 if(actions&&!inline){
  host.dataset.inlineMobile='';
  body.id='delivered-account-'+(++panelSequence);
  trigger=el('button',english?'Account details ▾':'Hesab məlumatı ▾','btn deliveredAccountMobileTrigger');
  trigger.type='button';trigger.setAttribute('aria-controls',body.id);trigger.setAttribute('aria-expanded','false');
  trigger.onclick=()=>{details.open=!details.open;};
  actions.append(trigger);
 }
 let request,generation=0,loaded=false;
 function clear(){generation++;loaded=false;body.replaceChildren();host.closest('.moOrder')?.querySelector('[data-account-facts]')?.replaceChildren();}
 async function load(){
  if(loaded||request||!details.open||!host.isConnected)return;
  const turn=++generation;
  body.textContent=english?'Loading…':'Yüklənir…';
  request=Promise.resolve().then(()=>read(id));
  try{
   const data=await request;
   if(turn!==generation||!details.open||!host.isConnected)return;
   renderDeliveredAccounts(body,data,english,inline);loaded=true;
  }catch{
   if(turn!==generation||!details.open)return;
   body.replaceChildren(el('p',english?'Account details could not be loaded.':'Hesab məlumatı açıla bilmədi.'));
   const retry=el('button',english?'Try again':'Yenidən cəhd et','btn');
   retry.type='button';retry.onclick=()=>void load();body.append(retry);
  }finally{request=null;if(turn!==generation&&details.open&&host.isConnected)void load();}
 }
 details.addEventListener('toggle',()=>{
  trigger?.setAttribute('aria-expanded',String(details.open));
  if(trigger)trigger.textContent=details.open?(english?'Account details ▴':'Hesab məlumatı ▴'):(english?'Account details ▾':'Hesab məlumatı ▾');
  if(details.open)void load();else clear();
 });
 const observer=new IntersectionObserver(entries=>{
  if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();if(inline||!mobile.matches){details.open=true;void load();}}
 },{rootMargin:'120px 0px'});
 observer.observe(host);
 return {details,load,clear};
}
