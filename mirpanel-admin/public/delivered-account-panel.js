const el=(tag,text,cls)=>{const elem=document.createElement(tag);if(text!=null)elem.textContent=text;if(cls)elem.className=cls;return elem;};
const date=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'short',timeStyle:'short'});
const copy=(value,english)=>{const button=el('button',english?'Copy':'Kopyala','btn deliveredAccountCopy');button.type='button';button.onclick=async()=>{
 try{await navigator.clipboard.writeText(value);button.textContent=english?'Copied':'Kopyalandı';setTimeout(()=>button.textContent=english?'Copy':'Kopyala',1000);}
 catch{button.textContent=english?'Try again':'Yenidən cəhd et';}
};return button;};
let panelSequence=0;
const names={email:'Email',password:'Password',roomName:'Room',roomCode:'Room PIN',profile:'Profile',pin:'PIN',code:'Code'};
export function ensureDeliveredAccountStyle(){
 if(document.querySelector('link[data-delivered-account]'))return;
 const css=el('link');css.rel='stylesheet';css.href='/delivered-account-panel.css?v=tv-1';css.dataset.deliveredAccount='';document.head.append(css);
}

export function renderDeliveredAccounts(host,data,english=false){
 const t=(az,en)=>english?en:az;
 const body=el('div',null,'deliveredAccountContent');
 if(data.cancelled)body.append(el('strong',t('Ləğvdən əvvəl verilmiş hesab','Account delivered before cancellation'),'deliveredAccountCancelled'));
 else body.append(el('strong',t('Təhvil verilən hesab','Delivered account'),'deliveredAccountHeading'));
 for(const line of data.lines||[]){
  const section=el('section',null,'deliveredAccountProduct');
  const product=el('strong',[line.title,line.plan].filter(Boolean).join(' · '));product.dataset.i18nData='';section.append(product);
  if(!line.accounts.length)section.append(el('p',t('Təhvil qeydi yoxdur.','No delivery recorded.')));
  for(const account of line.accounts){
   const unit=el('article',null,'deliveredAccountUnit');
   if(account.unavailable){unit.append(el('p',t('Təhvil qeydi açıla bilmədi.','Delivery record unavailable.')));section.append(unit);continue;}
   const kind={stock:t('Stokdan','From stock'),own:t('Müştərinin öz hesabı · aktivləşdirildi','Customer account · activated'),code:t('Kod','Code'),manual:t('Əl ilə təhvil','Manual delivery')}[account.kind];
   const head=el('div',null,'deliveredAccountMeta');
   if(account.replaced)head.append(el('span',t('YENİ','NEW'),'deliveredAccountNew'));
   if(kind)head.append(el('span',kind,'deliveredAccountKind'));
   if(Number.isFinite(Date.parse(account.at)))head.append(el('time',date.format(new Date(account.at))));
   unit.append(head);
   for(const field of account.fields||[]){
    if(field.key==='password'&&field.value==='')continue;
    const row=el('div',null,'deliveredAccountField');
    const link=field.key==='password'&&/^https?:\/\/\S+$/i.test(field.value||'');
    const label=el('span',link?'Link':english?(names[field.key]||field.label):field.label),value=el('span',field.value,'deliveredAccountValue');value.dataset.i18nData='';
    if(link)value.classList.add('deliveredAccountLink');
    row.append(label,value,copy(field.value,english));unit.append(row);
   }
   if(account.message){
    const instructions=el('details',null,'deliveredAccountInstructions');
    const row=el('div',null,'deliveredAccountMessage'),message=el('span',account.message);message.dataset.i18nData='';
    row.append(message,copy(account.message,english));
    instructions.append(el('summary',english?'Instructions (hidden)':'Təlimat (gizli)'),row);unit.append(instructions);
   }
   for(const item of account.history||[]){
    const old=el('div',null,'deliveredAccountOld');
    const email=el('s',item.email||t('Məlumat saxlanılmayıb','Not recorded'));email.dataset.i18nData='';old.append(el('small',t('Köhnə hesab','Old account')),email);
    if(Number.isFinite(Date.parse(item.at)))old.append(el('time',date.format(new Date(item.at))));
    unit.append(old);
   }
   section.append(unit);
  }
  body.append(section);
 }
 if(!data.lines?.length)body.append(el('p',t('Təhvil qeydi yoxdur.','No delivery recorded.')));
 host.replaceChildren(body);
}

export function mountDeliveredAccountPanel(host,id,read,{english=false}={}){
 if(!host||host.dataset.deliveredMounted)return;
 ensureDeliveredAccountStyle();host.dataset.deliveredMounted='1';
 const details=el('details',null,'deliveredAccountPanel'),summary=el('summary',null,'deliveredAccountSummary'),body=el('div',null,'deliveredAccountBody');
 const mobile=matchMedia('(max-width:768px)');
 summary.textContent=mobile.matches?(english?'Account details ▾':'Hesab məlumatı ▾'):(english?'Delivered account':'Təhvil verilən hesab');
 details.append(summary,body);host.append(details);
 const actions=host.closest('.paymentOrderCardDetails')?.querySelector('.paymentOrderActions');
 let trigger;
 if(actions){
  host.dataset.inlineMobile='';
  body.id='delivered-account-'+(++panelSequence);
  trigger=el('button',english?'Account details ▾':'Hesab məlumatı ▾','btn deliveredAccountMobileTrigger');
  trigger.type='button';trigger.setAttribute('aria-controls',body.id);trigger.setAttribute('aria-expanded','false');
  trigger.onclick=()=>{details.open=!details.open;};
  actions.append(trigger);
 }
 let request,generation=0,loaded=false;
 function clear(){generation++;loaded=false;body.replaceChildren();}
 async function load(){
  if(loaded||request||!details.open||!host.isConnected)return;
  const turn=++generation;
  body.textContent=english?'Loading…':'Yüklənir…';
  request=Promise.resolve().then(()=>read(id));
  try{
   const data=await request;
   if(turn!==generation||!details.open||!host.isConnected)return;
   renderDeliveredAccounts(body,data,english);loaded=true;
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
  if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();if(!mobile.matches){details.open=true;void load();}}
 });
 observer.observe(host);
 return {details,load,clear};
}
