const el=(t,text,cls)=>{const n=document.createElement(t);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;},money=v=>(Number(v)/100).toFixed(2)+' AZN',button=(t,fn)=>{const n=el('button',t);n.type='button';n.className='btn';n.onclick=fn;return n;};
import {renderUserOrders} from '/admin-user-orders.js?v=support-q-1';
import {staffSupportSettings,mountSupportInvite} from '/admin-staff-support.js?v=profile-s-1';
import {renderControlsTab} from '/admin-user-controls.js?v=profile-s2-1';
const ledgerDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const ledgerMoney=cents=>cents==null?'—':(Number(cents)/100).toFixed(2).replace('.',',')+' ₼';
const dayNumber=value=>Math.floor((Date.parse(value)+14400000)/86400000);
import {bakuDayText} from '/admin-user-controls.js?v=profile-s2-1';
const dayLabel=(value,today=Date.now())=>{
 const difference=dayNumber(new Date(today).toISOString())-dayNumber(value);
 return difference===0?'Bu gün':difference===1?'Dünən':Number.isFinite(difference)?bakuDayText(value):'Tarix məlum deyil';
};
const paths={
 back:'m15 6-6 6 6 6',copy:'M9 9h11v12H9z M15 9V3H4v12h5',plus:'M12 5v14M5 12h14',minus:'M5 12h14',
 balance:'M3 6h17v13H3z M3 6l13-3v3 M20 10h-5v5h5',date:'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18',
 orders:'M5 7h14l1 14H4z M9 8V6a3 3 0 0 1 6 0v2',replace:'M3 7h17l-4-4 M21 17H4l4 4',
 prices:'M3 3h9l9 9-9 9-9-9z M8 8h.01',referrals:'M3 20a6 6 0 0 1 12 0 M16 14a5 5 0 0 1 5 6 M12 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 stats:'M4 20h17 M7 17v-5 M12 17V4 M17 17V8',search:'M15 15l5 5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
 refund:'M4 9a8 8 0 1 1 0 6 M4 4v5h5',account:'M4 4h16v16H4z M8 16h8 M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0'
};
const decorate=(node,kind)=>{node.prepend(icon(kind));return node;};
const pendingWallet=new Map();
const balanceCents=value=>{
 const cents=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;
 return Number.isSafeInteger(cents)&&cents>=0?cents:null;
};
function walletCard(entry,memberNumber){
 const card=el('article'),top=el('div'),body=el('div'),value=el('div'),meta=el('div');
 const delta=entry.cents==null?null:Number(entry.cents),unit=entry.currency&&entry.currency!=='AZN'?entry.currency:'₼';
 const formatted=c=>(Math.abs(c)/100).toFixed(2).replace('.',',')+' '+unit;
 const labels={pending:'Gözləyir',failed:'Uğursuz',cancelled:'Ləğv edildi'};
 card.className='wu-ledger-card';top.className='wu-ledger-top';value.className='wu-ledger-value';meta.className='wu-ledger-meta';
 body.append(el('strong',entry.title));
 const subtitle=[entry.method,entry.product,entry.orderCode?'Sifariş №'+entry.orderCode:'',entry.number?'Əməliyyat №'+entry.number:''].filter(Boolean);
 if(entry.epointEvidence)subtitle.push(...[entry.epointEvidence.rrn?'RRN '+entry.epointEvidence.rrn:null,entry.epointEvidence.transaction?'Əməliyyat '+entry.epointEvidence.transaction:null].filter(Boolean));
 if(subtitle.length){
  const line=el('p',subtitle.join(' · ')),rrn=entry.epointEvidence?.rrn;
  if(rrn){
   const copy=button('Kopyala',async()=>{try{await navigator.clipboard.writeText(rrn);copy.textContent='Kopyalandı';}catch{copy.textContent='Kopyalama alınmadı';}});
   copy.setAttribute('aria-label','RRN kopyala');line.append(' ',copy);
  }
  body.append(line);
 }
 if(entry.epointEvidence&&['failed','error','returned','canceled','cancelled'].includes(entry.epointEvidence.status)){
  const {code,message,rrn}=entry.epointEvidence;
  body.append(el('p',['Ödəniş alınmadı',code?'Kod '+code:null,message,rrn?'RRN '+rrn:null].filter(Boolean).join(' · '),'wu-ledger-epoint-failed'));
 }
 if(labels[entry.status])meta.append(el('span',labels[entry.status],'wu-ledger-status'));
 if(entry.actor_name&&['admin_credit','admin_debit','topup_credit'].includes(entry.kind))meta.append(el('span','Admin · '+entry.actor_name));
 if(memberNumber!=null)meta.append(el('span','Üzv #'+memberNumber,'wu-ledger-member'));
 if(meta.childNodes.length)body.append(meta);
 const amount=el('strong',delta==null?(entry.attemptCents==null?'—':'Cəhd: '+formatted(entry.attemptCents)):(delta>0?'+':delta<0?'−':'')+formatted(delta),'wu-ledger-amount');
 amount.dataset.sign=delta>0?'positive':delta<0?'negative':'neutral';value.append(amount);
 const when=Date.parse(entry.created_at);
 if(Number.isFinite(when)){
  const parts=Object.fromEntries(ledgerDate.formatToParts(when).map(({type,value})=>[type,value]));
  const time=el('time',parts.hour+':'+parts.minute);
  time.dateTime=new Date(when).toISOString();time.title='Bakı vaxtı';value.append(time);
 }
 const symbol=el('span',null,'wu-history-icon');symbol.append(icon(entry.kind==='purchase_refund'?'refund':entry.kind==='purchase_debit'?'orders':'balance'));top.append(symbol,body,value);card.append(top);
 if(entry.reason&&!/^Admin tərəfindən balans(?:dan çıxıldı| əlavə edildi)$/.test(entry.reason)&&['admin_credit','admin_debit'].includes(entry.kind))card.append(el('p',entry.reason,'wu-ledger-note'));
 if(entry.before_cents!=null&&entry.after_cents!=null&&Number(entry.before_cents)!==Number(entry.after_cents)){
  const change=el('div',null,'wu-ledger-change');
  const balance=(label,cents)=>{const n=el('span');n.append(el('span',label),el('strong',ledgerMoney(cents)));return n;};
  change.append(balance('Əvvəlki balans',entry.before_cents),el('span','→','wu-ledger-arrow'),balance('Yeni balans',entry.after_cents));card.append(change);
 }
 return card;
}

function activity(u,full=false,now=Date.now()){const seen=Date.parse(u.lastSeen);if(!Number.isFinite(seen))return'Aktivlik qeydə alınmayıb';const m=Math.max(1,Math.floor((now-seen)/60000)),day=dayLabel(u.lastSeen,now);return 'Son aktivlik: '+(full?(['Bu gün','Dünən'].includes(day)?day.toLowerCase()+' ':day+' · ')+ledgerDate.format(seen):(m<60?m+' dəqiqə':Math.floor(m/60)+' saat')+' əvvəl');}
function avatar(u){const n=el('span');n.className='wu-avatar';if(u.avatarUrl){const img=el('img');img.src=u.avatarUrl;img.alt='';n.append(img);}else n.textContent=['🌙','🌟','🌿','🦁','💎','🦉','🚀','🌊'][u.avatar]||'🌙';return n;}
function icon(kind){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',paths[kind]||(kind==='cart'?'M3 3h2l3 12h11l2-8H6 M9 20h.01 M18 20h.01':'M10 3h4l1 3 3 1 3 3v4l-3 1-1 3-3 3h-4l-1-3-3-1-3-3v-4l3-1 1-3 3-3Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'));svg.append(p);return svg;}
export async function mountUsers({root,call,alive,userFilter='all'}){
 const css=document.createElement('link');css.rel='stylesheet';css.href='/admin-wallet-users.css?v=profile-s2-1';document.head.append(css);
 let closed=false,page=1,q='',selected,historyPage=1,historyQ='',historyView='history',historyKind='all';const valid=()=>!closed&&alive(),errors=el('p'),wrap=el('div'),detail=el('section'),list=el('div'),query=el('input'),pager=el('span');detail.hidden=true;query.placeholder='Ad, e-poçt və üzv ID-si';const safe=fn=>async(...a)=>{try{await fn(...a);}catch(e){errors.textContent=e.message;}};
 const prev=button('Əvvəlki',()=>{page--;load();}),next=button('Növbəti',()=>{page++;load();});
 function userRow(u,now){
  const tr=el('tr'),identity=el('td'),open=button('',safe(()=>show(u.id)));
  identity.className='wu-identity-cell';open.classList.add('wu-identity');
  open.append(avatar(u),el('strong',u.name),el('small',activity(u,false,now)));identity.append(open);
  const moneyCell=(label,value)=>{const td=el('td'),caption=el('small',label),amount=el('span',money(value));td.className='wu-money-cell';caption.className='wu-mobile-label';amount.className='wu-money';td.append(caption,amount);return td;};
  const discount=el('td','—'),referrals=el('td','—');discount.className=referrals.className='wu-desktop-cell';
  tr.append(identity,discount,referrals,moneyCell('Xərclənib',u.spentCents),moneyCell('Balans',u.balanceCents));
  const actions=el('td'),orders=button('',safe(()=>show(u.id,'orders'))),settings=button('',safe(()=>show(u.id)));
  actions.className='wu-desktop-cell';
  for(const [b,k,label] of [[orders,'cart','sifarişlər'],[settings,'gear','ayarlar']]){b.classList.add('wu-icon');b.append(icon(k));b.setAttribute('aria-label',u.name+' — '+label);}
  actions.append(orders,settings);tr.append(actions);
  const cell=el('td'),details=el('details'),extra=el('div'),links=el('div');
  cell.className='wu-mobile-cell';details.className='wu-mobile-details';extra.className='wu-mobile-extra';links.className='wu-mobile-actions';
  if(u.memberNumber)extra.append(el('span','Üzv ID-si · #'+u.memberNumber));
  if(u.email)extra.append(el('span',u.email));
  links.append(button('Profilə bax',safe(()=>show(u.id))),button('Sifarişlər',safe(()=>show(u.id,'orders'))));
  extra.append(links);details.append(el('summary','Ətraflı və əməliyyatlar'),extra);cell.append(details);tr.append(cell);return tr;
 }
 let listRequest=0,searchTimer,showRequest=0,activeTab='balance',profileRead,refreshTimer;const tabsCache=new Map(),reads=new Map();
 const coalesced=path=>{if(reads.has(path))return reads.get(path);const promise=Promise.resolve().then(()=>call(path)).finally(()=>{if(reads.get(path)===promise)reads.delete(path);});reads.set(path,promise);return promise;};
 async function load(){
  const request=++listRequest, requestedPage=page;
  errors.textContent='';list.setAttribute('aria-busy','true');prev.disabled=next.disabled=true;
  try{
   const r=await coalesced('/users?'+new URLSearchParams({q,page:requestedPage,filter:userFilter}));
   if(!valid()||request!==listRequest)return;
   if(requestedPage>1&&!r.users.length){
    page=Math.max(1,Math.ceil(r.total/20));return load();
   }
   const now=Date.parse(r.asOf)||Date.now();
   const table=el('table'),head=el('tr');table.className='wu-user-list';
   for(const label of ['İstifadəçi','Endirim və qiymətlər','Referallar','Xərclənib','Balans',''])head.append(el('th',label));
   table.append(head);for(const u of r.users)table.append(userRow(u,now));list.replaceChildren(table);
   if(!r.users.length)list.append(el('p','İstifadəçi tapılmadı.'));
   pager.textContent=`Səhifə ${requestedPage} · ${r.total}`;prev.disabled=requestedPage===1;next.disabled=!r.hasMore;
  }catch(e){if(valid()&&request===listRequest)errors.replaceChildren(el('span',e.message+' '),button('Yenidən cəhd et',load));}
  finally{if(valid()&&request===listRequest)list.removeAttribute('aria-busy');}
 }
 function searchUsers(delay=0){
  clearTimeout(searchTimer);++listRequest;q=query.value.trim().replace(/^#(?=\d+$)/,'');page=1;
  prev.disabled=next.disabled=true;
  if(delay)searchTimer=setTimeout(load,delay);else void load();
 }
 const content=el('div');detail.className='wu-profile';let returnY=0;
 function snapshotControls(panel){return {orderSearch:panel?.querySelector('[data-order-search]')?.value,orderStatus:panel?.querySelector('[data-order-status]')?.value,from:panel?.querySelector('[aria-label="Başlanğıc tarix"]')?.value,to:panel?.querySelector('[aria-label="Son tarix"]')?.value};}
 const signature=(tab,data)=>JSON.stringify([...data])+ (tab==='orders'?JSON.stringify(selected.orders):tab==='other'?JSON.stringify([selected.user,selected.profile]):'');
 function editing(entry){return entry.dirty||entry.saving||entry.panel.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select,button')||document.querySelector('dialog[open],#modal:not(.hidden)');}
 function preservePosition(work){const x=scrollX,y=scrollY,positions=[...detail.querySelectorAll('*')].filter(n=>n.scrollTop||n.scrollLeft).map(n=>[n,n.scrollTop,n.scrollLeft]);work();window.scrollTo(x,y);for(const[n,top,left]of positions){n.scrollTop=top;n.scrollLeft=left;}}
 function setCount(key,value){
  const count=detail.querySelector('[data-user-tab="'+key+'"] .wu-tab-count');
  if(count&&value!=null){count.textContent=String(value);count.hidden=false;}
 }
 function updateIdentity(){
  if(!selected)return;
  const {user,totalCents,tabCounts={}}=selected;
  detail.querySelector('h2').textContent=user.name;
  detail.querySelector('.wu-seen').textContent=activity(user,true);
  const values={balance:ledgerMoney(user.balanceCents),orders:Number(user.orderCount||0),spent:ledgerMoney(totalCents),
   date:bakuDayText(user.createdAt,true)};
  for(const [key,value] of Object.entries(values))detail.querySelector('[data-wu-stat="'+key+'"]').textContent=value;
  for(const [key,value] of Object.entries({orders:values.orders,other:1,...tabCounts}))setCount(key,value);
 }
 async function show(id,tab='balance'){
  if(selected?.user.id===id&&!detail.hidden)return renderTab(tab);
  const run=++showRequest;if(detail.hidden)returnY=window.scrollY;const r=await coalesced('/users/'+encodeURIComponent(id));if(!valid()||run!==showRequest)return;
  for(const entry of tabsCache.values())entry.lease.active=false;tabsCache.clear();selected=r;activeTab=tab;historyQ='';historyView='history';historyKind='all';wrap.hidden=true;detail.hidden=false;detail.replaceChildren();content.replaceChildren();
  const header=el('header',null,'wu-detail-head'),identity=el('div',null,'wu-detail-identity'),contact=el('div',null,'wu-contact'),stats=el('div',null,'wu-profile-stats');
  const back=decorate(button('',()=>{++showRequest;detail.querySelector('[data-one-time-password]')?.dispatchEvent(new Event('profile-password-clear'));detail.hidden=true;wrap.hidden=false;if(!list.childElementCount)void load();window.scrollTo(0,returnY);}), 'back');
  back.setAttribute('aria-label','Geri');
  const portrait=avatar(r.user);
  if(!r.user.avatarUrl)portrait.textContent=String(r.user.name||'').trim().split(/\s+/).slice(0,2).map(word=>word[0]||'').join('').toLocaleUpperCase('az');
  if(r.user.memberNumber){
   const id=el('span','Üzv #'+r.user.memberNumber);
   const copy=decorate(button('',safe(()=>navigator.clipboard.writeText(String(r.user.memberNumber)))),'copy');
   copy.setAttribute('aria-label','Üzv ID-sini kopyala');
   id.append(copy);contact.append(id);
  }
  if(r.user.email){const email=el('span',r.user.email,'wu-profile-email');email.title=r.user.email;contact.append(email);}
  if(r.loginMethod)contact.append(el('span',r.loginMethod==='google'?'Google ilə giriş':'E-poçt ilə giriş','wu-login-method'));
  if(r.profile?.phone)contact.append(el('span',r.profile.phone));
  contact.append(el('small',null,'wu-seen'));identity.append(el('h2'),contact);
  for(const [key,label,kind] of [['balance','Balans','balance'],['spent','Xərclənib','orders'],['orders','Sifarişlər','orders'],['date','Qeydiyyat','date']]){
   const item=el('div',null,'wu-stat'),value=el('strong');item.dataset.stat=key;value.dataset.wuStat=key;
   item.append(decorate(el('span',label),kind),value);stats.append(item);
  }
  header.append(back,portrait,identity);detail.append(header,stats);
  const tabs=el('nav',null,'wu-tabs');
  for(const [key,label,kind] of [['balance','Balans','balance'],['orders','Sifarişlər','orders'],['replacements','Əvəzləmələr','replace'],['prices','Xüsusi qiymətlər','prices'],['referrals','Referallar','referrals'],['stats','Statistika','stats'],['other','Hesab','account']]){
   const b=decorate(button(label,safe(()=>renderTab(key))),kind);
   const count=el('span','…','wu-tab-count');b.append(count);
   b.dataset.userTab=key;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(key===tab));tabs.append(b);
  }
  detail.append(tabs,content);updateIdentity();historyPage=1;await renderTab(tab);
  if(tab!=='balance')void coalesced('/wallet?'+new URLSearchParams({userId:r.user.id})).then(data=>{if(valid()&&run===showRequest)setCount('balance',data.historyTotal??data.total);}).catch(()=>{});
 }
 async function renderTab(tab){
  if(tab!=='other')detail.querySelector('[data-one-time-password]')?.dispatchEvent(new Event('profile-password-clear'));
  activeTab=tab;for(const b of detail.querySelectorAll('[data-user-tab]'))b.setAttribute('aria-pressed',String(b.dataset.userTab===tab));
  for(const[key,entry]of tabsCache)entry.panel.hidden=key!==tab;
  if(tabsCache.has(tab))return tabsCache.get(tab).pending;
  const panel=el('div');panel.dataset.userTabPanel=tab;panel.append(el('p','Yüklənir…'));content.append(panel);
  tabsCache.set(tab,{panel,dirty:false,editVersion:0,saving:0,revision:0,lease:{active:true},responses:new Map(),loaded:false});return refreshTab(tab);
 }
 async function refreshTab(tab,{automatic=false,force=false}={}){
  const entry=tabsCache.get(tab);if(!entry||!selected)return;if(entry.pending){if(force){await entry.pending;return refreshTab(tab,{automatic,force});}return entry.pending;}
  // The controls are stateful (the price editor also sets values from an edit
  // button, which does not emit input/change). Polling cannot remount them.
  if(automatic&&entry.loaded&&(editing(entry)||tab==='prices'&&activeTab===tab||tab==='other'&&entry.panel.querySelector('[data-one-time-password]:not([hidden])')))return;
  const revision=entry.revision,userId=selected.user.id,lease={active:true},stage=el('div'),responses=new Map();stage.dataset.userTabPanel=tab;
  const current=()=>valid()&&selected?.user.id===userId&&tabsCache.get(tab)===entry&&lease.active;
  const read=async(path,body)=>{
   if(body===undefined){const value=await coalesced(path);responses.set(path,value);return value;}
   const version=entry.editVersion;entry.revision++;entry.saving++;try{const result=await call(path,body);reads.clear();if(current()&&version===entry.editVersion)entry.dirty=false;return result;}finally{entry.saving--;}
  };
  const run=Promise.resolve().then(async()=>{try{
   if(tab==='balance')await drawHistory(stage,read,current);
   else if(tab==='replacements'){
    const data=await read('/user-replacements?'+new URLSearchParams({userId}));
    if(!current())return;
    setCount('replacements',data.total);
    let page=1;
    const rows=el('div'),more=button('Daha çox',safe(async()=>{
     more.disabled=true;
     try{
      const next=await read('/user-replacements?'+new URLSearchParams({userId,page:page+1}));
      if(current()){page++;appendReplacements(next);}
     }finally{more.disabled=false;}
    }));
    function appendReplacements(result){
     for(const item of result.items)rows.append(el('p',[item.order_code?'Sifariş №'+item.order_code:'',item.state==='completed'?'Əvəzlənib':item.state,item.created_at?bakuDayText(item.created_at):''].filter(Boolean).join(' · ')));
     more.hidden=!result.more;
    }
    appendReplacements(data);
    if(!data.items.length)rows.append(el('p','Əvəzləmə qeydi yoxdur.'));
    stage.append(rows,more);
   }else if(['prices','stats','referrals','other'].includes(tab)){
    await renderControlsTab({content:stage,tab,selected,call:read,valid:current,initialState:snapshotControls(entry.panel)});
    if(tab==='other'&&!window.MirpanelTeam){
     const rolePanel=el('section');stage.append(rolePanel);
     void staffSupportSettings(rolePanel,read,userId,current);
    }
   }
   else renderUserOrders({target:stage,orders:selected.orders,user:selected.user,call,valid:current,initialState:snapshotControls(entry.panel)});
   if(!current())return;
   if(entry.revision!==revision){lease.active=false;return;}
   if(entry.loaded&&signature(tab,responses)===entry.signature){lease.active=false;return;}
   // Fetch while editing, but never replace a form or an open operation dialog.
   if(entry.loaded&&!force&&editing(entry)){lease.active=false;preservePosition(()=>{errors.textContent='Məlumat arxa planda alındı. Formadakı dəyişiklikləriniz qorunur.';});return;}
   preservePosition(()=>{entry.lease.active=false;entry.lease=lease;stage.hidden=tab!==activeTab;entry.panel.replaceWith(stage);entry.panel=stage;entry.responses=responses;entry.signature=signature(tab,responses);entry.loaded=true;if(force&&tab==='balance')entry.dirty=false;});
   for(const name of ['input','change'])stage.addEventListener(name,()=>{entry.dirty=true;entry.editVersion++;});
   if(tab==='prices')stage.addEventListener('click',e=>{if(e.target.closest('button')?.textContent==='Redaktə et'){entry.dirty=true;entry.editVersion++;}});
  }catch(e){lease.active=false;if(valid()&&selected?.user.id===userId){preservePosition(()=>{errors.textContent=e.message;});if(!entry.loaded)entry.panel.replaceChildren(el('p',e.message),button('Yenidən cəhd et',safe(()=>refreshTab(tab))));}}
  finally{if(entry.pending===run)entry.pending=null;}});entry.pending=run;return run;
 }
 async function history(){return refreshTab('balance',{force:true});}
 async function refreshProfile({automatic=false}={}){
  if(!valid()||detail.hidden||!selected)return;if(profileRead)return profileRead;
  const userId=selected.user.id,runId=showRequest;
  const run=Promise.resolve().then(async()=>{try{const r=await coalesced('/users/'+encodeURIComponent(userId));if(!valid()||selected?.user.id!==userId||runId!==showRequest)return;Object.assign(selected,r);preservePosition(updateIdentity);await Promise.all([...tabsCache.keys()].map(tab=>refreshTab(tab,{automatic})));}catch(e){if(valid())preservePosition(()=>{errors.textContent=e.message;});}finally{if(profileRead===run)profileRead=null;}});profileRead=run;return run;
 }
 async function drawHistory(target,read,current){
  const r=await read('/wallet?'+new URLSearchParams({userId:selected.user.id,page:historyPage,q:historyQ,view:historyView,kind:historyKind}));
  if(!current())return;
  detail.querySelector('[data-wu-stat=balance]').textContent=ledgerMoney(r.cents);
  setCount('balance',r.historyTotal??r.total);
  const summary=el('div',null,'wu-balance'),balance=el('div',null,'wu-balance-display'),cents=balanceCents(r.cents);
  balance.append(el('span','Hazırkı balans'),el('strong',cents===null?'Balans məlum deyil':ledgerMoney(cents)));
  summary.append(balance);
  if(!window.MirpanelTeam){
   const add=decorate(button('Əlavə et',safe(()=>manage(cents,'credit'))),'plus');
   const subtract=decorate(button('Çıx',safe(()=>manage(cents,'debit'))),'minus');
   add.classList.add('wu-add');subtract.classList.add('wu-subtract');add.dataset.manageBalance='';
   add.disabled=cents===null;subtract.disabled=cents===null||!r.debitAvailable;
   const actions=el('div',null,'wu-balance-actions');actions.append(add,subtract);summary.append(actions);
  }
  const search=el('input'),tools=el('form',null,'wu-history-filters'),chips=el('div',null,'wu-history-chips');
  search.type='search';search.placeholder='Sifariş №, RRN və ya səbəb';search.setAttribute('aria-label',search.placeholder);search.value=historyQ;
  const refresh=({view=historyView,kind=historyKind}={})=>{
   historyView=view;historyQ=search.value.trim();historyKind=kind;historyPage=1;void safe(history)();
  };
  for(const [kind,label] of [['all','Hamısı'],['credit','Artırma'],['admin_debit','Çıxma'],['purchase_debit','Alış'],['purchase_refund','Geri qaytarma']]){
   const chip=button(label,()=>refresh({kind}));chip.setAttribute('aria-pressed',String(historyKind===kind));chips.append(chip);
  }
  const mode=el('select');mode.setAttribute('aria-label','Tarixçə görünüşü');
  for(const [key,label] of [['history','Tarix'],['payments','Ödənişlər']]){const option=el('option',label);option.value=key;mode.append(option);}
  mode.value=historyView;mode.onchange=()=>refresh({view:mode.value,kind:'all'});
  tools.onsubmit=event=>{event.preventDefault();refresh();};
  const searchField=decorate(el('label',null,'wu-history-search'),'search');searchField.append(search);
  tools.append(chips,mode,searchField);
  const rows=el('div',null,'wu-ledger');let lastDay;
  for(const item of r.items){
   const day=dayNumber(item.created_at);
   if(!Object.is(day,lastDay)){rows.append(el('h3',dayLabel(item.created_at),'wu-history-day'));lastDay=day;}
   rows.append(walletCard(item,selected.user.memberNumber));
  }
  if(!r.items.length)rows.append(el('p',r.total>0?'Bu səhifədə əməliyyat yoxdur.':'Əməliyyat yoxdur.'));
  const previous=button('Əvvəlki',()=>{historyPage--;void safe(history)();}),more=button('Növbəti',()=>{historyPage++;void safe(history)();});
  previous.disabled=historyPage===1;more.disabled=!r.more;target.replaceChildren(summary,tools,rows,previous,more);
 }

 function manage(cents,kind){
  const user=selected.user,storageKey='mirpanel.wallet.pending.v1:'+user.id;
  const dialog=el('dialog');dialog.className='wu-dialog';dialog.setAttribute('aria-label','Balansı idarə et');
  const amount=el('input'),error=el('p'),actions=el('div'),confirm=el('div'),description=el('p'),reason=el('textarea');
  reason.maxLength=300;reason.placeholder='Səbəb (istəyə görə)';reason.setAttribute('aria-label',reason.placeholder);
  actions.className='wu-operation-actions';confirm.hidden=true;error.setAttribute('role','alert');
  amount.inputMode='decimal';amount.placeholder='0.00';amount.setAttribute('aria-label','AZN məbləği');
  let busy=false,op;
  const savePending=value=>{
   if(value)pendingWallet.set(storageKey,value);else pendingWallet.delete(storageKey);
   try{if(value)sessionStorage.setItem(storageKey,JSON.stringify(value));else sessionStorage.removeItem(storageKey);}catch{}
  };
  const submit=button('Təsdiqlə',async()=>{
   if(busy||!op)return;
   busy=true;submit.disabled=true;error.textContent='';savePending(op);
   try{
    const result=await call('/wallet/'+op.kind,op.payload);
    if(!result?.id)throw Error('Server əməliyyatın nəticəsini təsdiqləmədi.');
   }catch(e){
    error.textContent=e.message;
    if([400,409].includes(e.status)){savePending(null);submit.hidden=true;error.append(' ',button('Balansı yenilə',()=>{dialog.close();void safe(history)();}));}
    else{submit.textContent='Eyni əməliyyatı təkrar yoxla';error.append(' Eyni əməliyyat açarı saxlanılıb.');}
    return;
   }finally{busy=false;submit.disabled=false;}
   savePending(null);dialog.close();
   if(valid()&&selected?.user.id===user.id){
    historyPage=1;historyView='history';historyKind='all';historyQ='';
    await safe(history)();
    await load();
   }
  });
  function preview(value,retry=false){
   const debit=value.kind==='debit',before=balanceCents(value.before),delta=Math.round(Number(value.payload.amount)*100);
   if(before===null||!Number.isSafeInteger(delta)||delta<=0)return;
   op={...value,before,payload:{...value.payload,...(debit?{expectedCents:before}:{})}};
   amount.value=op.payload.amount;amount.readOnly=true;reason.value=op.payload.reason||'';reason.readOnly=true;reason.hidden=!reason.value;actions.hidden=true;confirm.hidden=false;
   submit.textContent=retry?'Eyni əməliyyatı təkrar yoxla':debit?'Balansdan çıx':'Təsdiqlə və əlavə et';
   submit.classList.toggle('wu-danger',debit);submit.classList.toggle('wu-primary',!debit);
   description.textContent=(debit?'Çıxılacaq: ':'Əlavə olunacaq: ')+ledgerMoney(delta)+' · '+ledgerMoney(before)+(debit?' − ':' + ')+ledgerMoney(delta)+' = '+ledgerMoney(before+(debit?-delta:delta));
  }
  function prepare(kind){
   const raw=amount.value.trim();
   const validAmount=/^\d{1,7}(?:[.,]\d{1,2})?$/.test(raw);
   const [whole,fraction='']=raw.split(/[.,]/);
   const value=validAmount?Number(whole)*100+Number(fraction.padEnd(2,'0')):0;
   error.textContent='';
   if(!raw){error.textContent='Məbləği yazın.';amount.focus();return;}
   if(value<=0||value>100000000){error.textContent='0-dan böyük, ən çox 1 000 000 ₼ və iki qəpik rəqəmli məbləğ yazın.';amount.focus();return;}
   if(kind==='debit'&&value>cents){error.textContent='Balans kifayət etmir. Cari balans: '+ledgerMoney(cents)+'.';amount.focus();return;}
   preview({kind,before:cents,payload:{userId:user.id,...(reason.value.trim()?{reason:reason.value.trim()}:{}),amount:(value/100).toFixed(2),requestId:crypto.randomUUID(),confirmed:true,...(kind==='debit'?{expectedCents:cents}:{})}});
  }
  const proceed=button('Davam et',()=>prepare(kind));
  proceed.classList.add(kind==='debit'?'wu-danger':'wu-primary');
  actions.append(proceed);confirm.append(description,submit);
  const close=button('×',()=>{if(!busy)dialog.close();});close.classList.add('wu-close');close.setAttribute('aria-label','Pəncərəni bağla');
  const who=el('div');who.className='wu-dialog-identity';who.append(avatar(user),el('strong',user.name),el('small','#'+user.memberNumber));
  const field=el('label');field.className='wu-amount';field.append(amount,el('span','AZN'));
  dialog.append(close,el('h2',kind==='credit'?'Balansa əlavə et':'Balansdan çıx'),who,el('small','Cari balans'),el('strong',ledgerMoney(cents)),field,reason,actions,error,confirm);
  try{
   const stored=pendingWallet.get(storageKey)||JSON.parse(sessionStorage.getItem(storageKey)||'null');
   if(stored?.payload?.userId===user.id&&['credit','debit'].includes(stored.kind)&&balanceCents(stored.before)!==null){
    preview(stored,true);error.textContent='Əvvəlki əməliyyatın nəticəsi yoxlanılmayıb. Eyni sorğu ilə yoxlayın.';
   }
  }catch{}
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
 }
 const toolbar=el('div'),filters=el('nav'),search=el('form');toolbar.className='wu-toolbar';filters.className='wu-filters';
 for(const [key,label]of [['all','Hamısı'],['active30','Son 30 dəqiqədə aktiv'],['online','Onlayn'],['banned','Qadağan olunmuş']]){
  const b=button(label,()=>{userFilter=key;for(const n of filters.children)n.setAttribute('aria-pressed',String(n===b));searchUsers();});
  b.setAttribute('aria-pressed',String(key===userFilter));filters.append(b);
 }
 query.type='search';query.maxLength=100;query.setAttribute('aria-label',query.placeholder);
 query.addEventListener('input',()=>searchUsers(matchMedia('(max-width:768px)').matches?300:250));search.append(query);
 search.onsubmit=event=>{event.preventDefault();searchUsers();};
 toolbar.append(filters,search);wrap.append(el('h1','İstifadəçilər'),mountSupportInvite(call),toolbar,list,prev,pager,next);
 root.classList.add('wallet-users');root.replaceChildren(errors,wrap,detail);
 const deepLink=new URL(location.href),target=deepLink.searchParams.get('topupUser');
 if(userFilter==='all'&&target&&target.length<=128){
  await safe(()=>show(target))();
  if(detail.hidden)await load();
  else if(valid()&&selected?.user.id===target&&deepLink.searchParams.get('manageBalance')==='1'){
   detail.querySelector('[data-manage-balance]:not(:disabled)')?.click();
   deepLink.searchParams.delete('manageBalance');
   window.history.replaceState(window.history.state,'',deepLink);
  }
 }
 else await load();
 const refreshBalance=()=>{
  if(!valid()||document.hidden||detail.hidden||activeTab!=='balance')return;
  const form=detail.querySelector('.wu-history-filters');
  if(form){
   if(form.querySelector('input').value.trim()!==historyQ)return;
  }
  void refreshTab('balance',{automatic:true});
 };
 const balanceTimer=setInterval(refreshBalance,15000);
 const refreshActive=()=>{if(valid()&&detail.hidden&&userFilter==='active30'&&!list.hasAttribute('aria-busy'))void load();};
 refreshTimer=setInterval(()=>{if(valid()&&!document.hidden&&!detail.hidden)void refreshProfile({automatic:true});},600000);
 const refreshButton=document.getElementById('refreshBtn'),manualRefresh=event=>{if(!valid()||root.closest('.hidden'))return;event.stopImmediatePropagation();void safe(()=>detail.hidden?load():refreshProfile())();};refreshButton?.addEventListener('click',manualRefresh,true);
 if(valid())window.addEventListener('admin-topup-poll',refreshActive);
 return()=>{detail.querySelector('[data-one-time-password]')?.dispatchEvent(new Event('profile-password-clear'));closed=true;++showRequest;clearInterval(refreshTimer);clearInterval(balanceTimer);refreshButton?.removeEventListener('click',manualRefresh,true);for(const entry of tabsCache.values())entry.lease.active=false;tabsCache.clear();reads.clear();window.removeEventListener('admin-topup-poll',refreshActive);clearTimeout(searchTimer);root.classList.remove('wallet-users');for(const d of document.querySelectorAll('.wu-dialog'))d.remove();};
}
