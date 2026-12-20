const el=(t,text,cls)=>{const n=document.createElement(t);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;},money=v=>(Number(v)/100).toFixed(2)+' AZN',button=(t,fn)=>{const n=el('button',t);n.type='button';n.className='btn';n.onclick=fn;return n;};
import {renderUserOrders} from '/admin-user-orders.js?v=partialview-1';
import {staffSupportSettings,mountSupportInvite} from '/admin-staff-support.js?v=staff-profile-scope-1';
import {renderControlsTab} from '/admin-user-controls.js?v=admin-compact-1';
const ledgerDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const ledgerMoney=cents=>cents==null?'—':(Number(cents)/100).toFixed(2).replace('.',',')+' ₼';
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
  const time=el('time',parts.day+'.'+parts.month+'.'+parts.year+' · '+parts.hour+':'+parts.minute);
  time.dateTime=new Date(when).toISOString();time.title='Bakı vaxtı';value.append(time);
 }
 top.append(body,value);card.append(top);
 if(entry.reason&&['admin_credit','admin_debit'].includes(entry.kind))card.append(el('p',entry.reason,'wu-ledger-note'));
 if(entry.before_cents!=null&&entry.after_cents!=null&&Number(entry.before_cents)!==Number(entry.after_cents)){
  const change=el('div',null,'wu-ledger-change');
  const balance=(label,cents)=>{const n=el('span');n.append(el('span',label),el('strong',ledgerMoney(cents)));return n;};
  change.append(balance('Əvvəlki balans',entry.before_cents),el('span','→','wu-ledger-arrow'),balance('Yeni balans',entry.after_cents));card.append(change);
 }
 return card;
}

const activityDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function activity(u,full=false,now=Date.now()){const seen=Date.parse(u.lastSeen);if(!Number.isFinite(seen))return'Aktivlik qeydə alınmayıb';const m=Math.max(1,Math.floor((now-seen)/60000));return 'Son aktivlik · '+(full?activityDate.format(seen)+' (Bakı vaxtı)':(m<60?m+' dəqiqə':Math.floor(m/60)+' saat')+' əvvəl');}
function avatar(u){const n=el('span');n.className='wu-avatar';if(u.avatarUrl){const img=el('img');img.src=u.avatarUrl;img.alt='';n.append(img);}else n.textContent=['🌙','🌟','🌿','🦁','💎','🦉','🚀','🌊'][u.avatar]||'🌙';return n;}
function icon(kind){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',kind==='cart'?'M3 3h2l3 12h11l2-8H6 M9 20h.01 M18 20h.01':'M10 3h4l1 3 3 1 3 3v4l-3 1-1 3-3 3h-4l-1-3-3-1-3-3v-4l3-1 1-3 3-3Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0');svg.append(p);return svg;}
export async function mountUsers({root,call,alive,userFilter='all'}){
 const css=document.createElement('link');css.rel='stylesheet';css.href='/admin-wallet-users.css?v=admin-compact-1';document.head.append(css);
 let closed=false,page=1,q='',selected,historyPage=1,historyQ='',historyView='history',historyKind='all',historyFrom='',historyTo='';const valid=()=>!closed&&alive(),errors=el('p'),wrap=el('div'),detail=el('section'),list=el('div'),query=el('input'),pager=el('span');detail.hidden=true;query.placeholder='Ad, e-poçt və üzv ID-si';const safe=fn=>async(...a)=>{try{await fn(...a);}catch(e){errors.textContent=e.message;}};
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
 const content=el('div');let returnY=0;
 function snapshotControls(panel){return {orderSearch:panel?.querySelector('[data-order-search]')?.value,orderStatus:panel?.querySelector('[data-order-status]')?.value,from:panel?.querySelector('[aria-label="Başlanğıc tarix"]')?.value,to:panel?.querySelector('[aria-label="Son tarix"]')?.value};}
 const signature=(tab,data)=>JSON.stringify([...data])+ (tab==='orders'?JSON.stringify(selected.orders):tab==='other'?JSON.stringify([selected.user,selected.profile]):'');
 function editing(entry){return entry.dirty||entry.saving||entry.panel.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select,button')||document.querySelector('dialog[open],#modal:not(.hidden)');}
 function preservePosition(work){const x=scrollX,y=scrollY,positions=[...detail.querySelectorAll('*')].filter(n=>n.scrollTop||n.scrollLeft).map(n=>[n,n.scrollTop,n.scrollLeft]);work();window.scrollTo(x,y);for(const[n,top,left]of positions){n.scrollTop=top;n.scrollLeft=left;}}
 function updateIdentity(){if(!selected)return;const head=detail.querySelector('.wu-detail-identity');if(head){head.querySelector('h2').textContent=selected.user.name;head.querySelector('small').textContent=activity(selected.user,true);}const stats=detail.querySelector('.wu-detail-stats');if(stats){stats.querySelector('strong').textContent=money(selected.totalCents);stats.querySelector('span').textContent=String(selected.user.orderCount);const balance=stats.querySelector('.mpProfileBalance');if(balance)balance.textContent=selected.user.balanceCents==null?'—':money(selected.user.balanceCents);}}
 async function show(id,tab='balance'){
  if(selected?.user.id===id&&!detail.hidden)return renderTab(tab);
  const run=++showRequest;if(detail.hidden)returnY=window.scrollY;const r=await coalesced('/users/'+encodeURIComponent(id));if(!valid()||run!==showRequest)return;
  for(const entry of tabsCache.values())entry.lease.active=false;tabsCache.clear();selected=r;activeTab=tab;historyQ=historyFrom=historyTo='';historyView='history';historyKind='all';wrap.hidden=true;detail.hidden=false;detail.replaceChildren();content.replaceChildren();
  const header=el('header'),back=button('← Geri',()=>{++showRequest;detail.hidden=true;wrap.hidden=false;if(!list.childElementCount)void load();window.scrollTo(0,returnY);}),identity=el('div'),stats=el('div');header.className='wu-detail-head';identity.className='wu-detail-identity';identity.append(el('h2',r.user.name),el('small',activity(r.user,true)));stats.className='wu-detail-stats';stats.append(el('strong',money(r.totalCents)),el('small','Ümumi xərclənib'),el('span',String(r.user.orderCount)),el('small','Sifarişlər'),el('b',r.user.balanceCents==null?'—':money(r.user.balanceCents),'mpProfileBalance'),el('small','Balans','mpProfileBalanceLabel'));header.append(back,avatar(r.user),identity,stats,button('Yenilə',safe(()=>refreshProfile())));detail.append(header);
  const rolePanel=el('section');detail.append(rolePanel);
  void staffSupportSettings(rolePanel,call,id,()=>valid()&&showRequest===run);
  const tabs=el('nav');tabs.className='wu-tabs';for(const[key,label]of [['balance','Balans'],['prices','Xüsusi qiymətlər'],['stats','Statistika'],['referrals','Referallar'],['other','Digər'],['orders','Sifarişlər']]){const b=button(label,safe(()=>renderTab(key)));b.dataset.userTab=key;b.setAttribute('aria-pressed',String(key===tab));tabs.append(b);}detail.append(tabs,content);historyPage=1;await renderTab(tab);
 }
 async function renderTab(tab){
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
  if(automatic&&entry.loaded&&(editing(entry)||tab==='prices'&&activeTab===tab))return;
  const revision=entry.revision,userId=selected.user.id,lease={active:true},stage=el('div'),responses=new Map();stage.dataset.userTabPanel=tab;
  const current=()=>valid()&&selected?.user.id===userId&&tabsCache.get(tab)===entry&&lease.active;
  const read=async(path,body)=>{
   if(body===undefined){const value=await coalesced(path);responses.set(path,value);return value;}
   const version=entry.editVersion;entry.revision++;entry.saving++;try{const result=await call(path,body);reads.clear();if(current()&&version===entry.editVersion)entry.dirty=false;return result;}finally{entry.saving--;}
  };
  const run=Promise.resolve().then(async()=>{try{
   if(tab==='balance')await drawHistory(stage,read);
   else if(['prices','stats','referrals','other'].includes(tab))await renderControlsTab({content:stage,tab,selected,call:read,valid:current,initialState:snapshotControls(entry.panel)});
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
 async function drawHistory(target,read){
  const r=await read('/wallet?'+new URLSearchParams({userId:selected.user.id,page:historyPage,q:historyQ,view:historyView,kind:historyKind,from:historyFrom,to:historyTo}));
  if(!valid())return;
  const summary=el('div');summary.className='wu-balance';
  const cents=balanceCents(r.cents);
  const manageButton=button('Balansı idarə et',safe(()=>manage(cents,r.debitAvailable)));
  manageButton.disabled=cents===null;
  manageButton.dataset.manageBalance='';
  summary.append(el('strong',cents===null?'Balans məlum deyil':money(cents)));
  if(!window.MirpanelTeam)summary.append(manageButton);
  const search=el('input'),from=el('input'),to=el('input'),filter=el('select'),tools=el('form',null,'wu-history-filters');
  search.placeholder='Əməliyyat və ya səbəb axtar';search.setAttribute('aria-label',search.placeholder);search.value=historyQ;
  from.type=to.type='date';from.setAttribute('aria-label','Başlanğıc tarix');to.setAttribute('aria-label','Son tarix');from.value=historyFrom;to.value=historyTo;
  filter.setAttribute('aria-label','Əməliyyat növü');
  for(const [value,name] of [['all','Hamısı'],['topup_credit','Balans artırma'],['purchase_debit','Alış'],['purchase_refund','Geri ödəniş'],['admin_credit','Admin əlavəsi'],['admin_debit','Admin çıxarışı']]){
   const option=el('option',name);option.value=value;filter.append(option);
  }
  filter.value=historyKind;
  const refresh=(view=historyView)=>{
   if(from.value&&to.value&&from.value>to.value){to.setCustomValidity('Son tarix başlanğıc tarixdən əvvəl ola bilməz.');to.reportValidity();return;}
   to.setCustomValidity('');historyView=view;historyQ=search.value.trim();historyFrom=from.value;historyTo=to.value;historyKind=filter.value;historyPage=1;void safe(history)();
  };
  const mode=(label,key)=>{const n=button(label,()=>refresh(key));n.setAttribute('aria-pressed',String(historyView===key));return n;};
  const submit=button('Axtar');submit.type='submit';
  tools.onsubmit=event=>{event.preventDefault();refresh();};filter.onchange=()=>refresh();for(const input of [from,to])input.oninput=()=>to.setCustomValidity('');
  const dateField=(name,input)=>{const label=el('label',name,'wu-history-date');label.append(input);return label;};
  tools.append(mode('Tarix','history'),mode('Ödənişlər','payments'),search,dateField('Başlanğıc tarix',from),dateField('Son tarix',to),filter,submit);
  const rows=el('div',null,'wu-ledger');for(const item of r.items)rows.append(walletCard(item,selected.user.memberNumber));
  if(!r.items.length)rows.append(el('p',r.total>0?'Bu səhifədə əməliyyat yoxdur.':'Əməliyyat yoxdur.'));
  const previous=button('Əvvəlki',()=>{historyPage--;void safe(history)();}),more=button('Növbəti',()=>{historyPage++;void safe(history)();});
  previous.disabled=historyPage===1;more.disabled=!r.more;target.replaceChildren(summary,tools,rows,previous,more);
 }

 function manage(cents,debitAvailable){
  const user=selected.user,storageKey='mirpanel.wallet.pending.v1:'+user.id;
  const dialog=el('dialog');dialog.className='wu-dialog';dialog.setAttribute('aria-label','Balansı idarə et');
  const amount=el('input'),error=el('p'),actions=el('div'),confirm=el('div'),description=el('p');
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
    if(op.kind==='debit'){historyPage=1;historyView='history';historyKind='all';historyQ=historyFrom=historyTo='';}
    await safe(history)();
    await load();
   }
  });
  function preview(value,retry=false){
   const debit=value.kind==='debit',before=balanceCents(value.before),delta=Math.round(Number(value.payload.amount)*100);
   if(before===null||!Number.isSafeInteger(delta)||delta<=0)return;
   op={...value,before,payload:{...value.payload,...(debit?{expectedCents:before}:{})}};
   amount.value=op.payload.amount;amount.readOnly=true;actions.hidden=true;confirm.hidden=false;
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
   preview({kind,before:cents,payload:{userId:user.id,amount:(value/100).toFixed(2),requestId:crypto.randomUUID(),confirmed:true,...(kind==='debit'?{expectedCents:cents}:{})}});
  }
  const credit=button('Əlavə et',()=>prepare('credit')),debit=button('Balansdan çıx',()=>prepare('debit'));
  credit.classList.add('wu-primary');debit.classList.add('wu-danger');debit.disabled=!debitAvailable;
  if(!debitAvailable)debit.title='Balansdan çıxılma hazırda aktiv deyil.';
  actions.append(credit,debit);confirm.append(description,submit);
  const close=button('×',()=>{if(!busy)dialog.close();});close.classList.add('wu-close');close.setAttribute('aria-label','Pəncərəni bağla');
  const who=el('div');who.className='wu-dialog-identity';who.append(avatar(user),el('strong',user.name),el('small','#'+user.memberNumber));
  const field=el('label');field.className='wu-amount';field.append(amount,el('span','AZN'));
  dialog.append(close,el('h2','Balansı idarə et'),who,el('small','Cari balans'),el('strong',money(cents)),field,actions,error,confirm);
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
   const [search,from,to]=form.querySelectorAll('input');
   if(search.value.trim()!==historyQ||from.value!==historyFrom||to.value!==historyTo)return;
  }
  void refreshTab('balance',{automatic:true});
 };
 const balanceTimer=setInterval(refreshBalance,15000);
 const refreshActive=()=>{refreshBalance();if(valid()&&detail.hidden&&userFilter==='active30'&&!list.hasAttribute('aria-busy'))void load();};
 refreshTimer=setInterval(()=>{if(valid()&&!document.hidden&&!detail.hidden)void refreshProfile({automatic:true});},600000);
 const refreshButton=document.getElementById('refreshBtn'),manualRefresh=event=>{if(!valid()||root.closest('.hidden'))return;event.stopImmediatePropagation();void safe(()=>detail.hidden?load():refreshProfile())();};refreshButton?.addEventListener('click',manualRefresh,true);
 if(valid())window.addEventListener('admin-topup-poll',refreshActive);
 return()=>{closed=true;++showRequest;clearInterval(refreshTimer);clearInterval(balanceTimer);refreshButton?.removeEventListener('click',manualRefresh,true);for(const entry of tabsCache.values())entry.lease.active=false;tabsCache.clear();reads.clear();window.removeEventListener('admin-topup-poll',refreshActive);clearTimeout(searchTimer);root.classList.remove('wallet-users');for(const d of document.querySelectorAll('.wu-dialog'))d.remove();};
}
