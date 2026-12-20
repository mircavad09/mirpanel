import {visiblePoll} from './visible-poll.js';
import {orderChatCard} from './order-chat-cards.js?v=replacement-history-1';
import {openSupportOrders,supportDate} from './support-orders.js?v=problem-form-1';
import {supportProfilePanel} from './support-profile-panel.js?v=rrn-copy-1';
import {supportLiveFeed} from './support-live-client.js?v=support-admin-20261128';
import {supportComposer,supportMessage,supportPendingMessage,highlightSupportMessage} from './support-chat-ui.js?v=problem-compose-1';
import {supportOutbox} from './support-outbox.js?v=support-outbox-20261201';
import {createSupportNotifier} from './support-notifications.js?v=notice-1';
import {supportListTime} from './support-list-time.js?v=list-time-1';
import {linkify} from './support-linkify.js?v=1';
import {typingBubble,typingReporter} from './support-typing.js?v=human-support-1';
const el=(t,text,cls)=>{const n=document.createElement(t);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const filterLabels={all:'Hamısı',unread:'Oxunmamışlar',problems:'🛠 Problemli müştərilər',redirected:'↪ Adminə yönləndirilənlər',newcustomers:'Yeni müştərilər',ordered:'Sifariş edənlər'};
const tr=(key,az)=>window.MirpanelTeamI18n?.dict?.az?.[key]||az;
const staffPhoto=/^\/api\/team\/avatar\/(?:[a-f0-9-]{36}|owner)\?v=\d+$|^\/api\/community\/media\/[a-f0-9-]{36}\.webp$|^\/community-assets\/avatar-[a-z]+\.webp$/i;
const operatorKey=m=>m?.sender==='staff'?(m.team_author_id||m.authorKey||m.authorId||JSON.stringify([m.name,m.avatarUrl])):null;
function decorateOperator(row,m,first,last){
 const name=m.authorName||m.name||tr('chat.staff','Əməkdaş'),bubble=row.querySelector('.sc-bubble');
 if(!bubble)return row;
 bubble.querySelector('.sc-author')?.remove();row.classList.add('ps-operator-message');
 const stack=el('div',null,'ps-operator-stack');
 if(first){const label=el('strong',name,'ps-operator-name');label.dataset.i18nSkip='';stack.append(label);}
 const anchor=bubble.closest('.sc-reaction-anchor')||bubble;anchor.replaceWith(stack);stack.append(anchor);
 if(last){
  const photo=el('span',null,'ps-operator-avatar'),initials=name.trim().split(/\s+/).slice(0,2).map(w=>[...w][0]||'').join('').toLocaleUpperCase();
  photo.setAttribute('aria-hidden','true');photo.textContent=initials;
  const src=m.authorAvatar||m.avatarUrl;
  if(staffPhoto.test(src||'')){const img=el('img');img.src=src;img.alt='';img.onerror=()=>photo.replaceChildren(initials);photo.replaceChildren(img);}
  row.append(photo);
 }
 return row;
}
// A cancelled poll / fetch (AbortError) is not an error for the operator: never show it.
const aborted=e=>e?.name==='AbortError'||/signal is aborted|aborted without reason|operation was aborted/i.test(String(e?.message??e??''));
const errorText=e=>['TypeError','SyntaxError','TimeoutError','NetworkError'].includes(e?.name)
 ?'Dəstək xidməti cavab vermədi. Yenidən cəhd edin.'
 :typeof e?.message==='string'?e.message:'Dəstək xidməti cavab vermədi.';
const stampLabels=()=>({yesterday:tr('time.yesterday','Dünən'),days:tr('time.daysAgo','{n} gün əvvəl'),week:tr('time.weekAgo','1 həftə əvvəl')});
const avatar=(name,url)=>{const n=el('i',name.startsWith('Qonaq')?'Q':name.split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join(''),'ps-avatar');if(/^\/api\/community\/media\/[a-f0-9-]{36}\.webp$/i.test(url||'')||/^\/community-assets\/avatar-[a-z]+\.webp$/.test(url||'')){const img=el('img');img.src=url;img.alt='';img.onerror=()=>{img.remove();n.textContent=name.split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join('');};n.replaceChildren(img);}return n;};
function listAvatar(url){
 const icon=el('i',null,'ps-avatar ps-list-avatar');icon.setAttribute('aria-hidden','true');
 icon.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2z"/></svg>';
 if(/^\/api\/admin\/community\/support\/avatar\?id=[a-f0-9-]{36}$/i.test(url||'')){
  const img=el('img');img.alt='';img.addEventListener('error',()=>img.remove(),{once:true});img.src=url;icon.append(img);
 }
 return icon;
}
const states={new:'Yeni',waiting:'Cavab gözləyir',in_progress:'Gözləyir',closed:'Bağlanmış'};
export function mountSupportDesk(root,{api,admin=false,scoped=false,initialFilter='all',mediaBase=''}={}){
 if(root.dataset.supportDesk)return;root.dataset.supportDesk='true';root.classList.add('private-support-desk','ps-staff-chat');if(admin)root.classList.add('ps-admin-desk');
 const meta=document.querySelector('meta[name=viewport]');
 if(meta&&!meta.content.includes('interactive-widget='))meta.content+=',interactive-widget=resizes-content';
 if(!document.querySelector('link[data-private-support]')){const css=el('link');css.rel='stylesheet';css.href='/community-assets/private-support.css?v=human-support-1';css.dataset.privateSupport='';document.head.append(css);}
 const status=el('p','','ps-status'),head=el('header'),filters=el('nav',null,'ps-filters'),layout=el('div',null,'ps-layout'),queue=el('section',null,'ps-queue'),detail=el('section',null,'ps-detail');head.append(el('h2','Canlı dəstək'));const searchBox=el('div',null,'ps-search'),searchInput=el('input');searchInput.type='search';searchInput.maxLength=80;searchInput.placeholder=tr('support.search','Ad, e-poçt və ya sifariş nömrəsi');searchInput.setAttribute('aria-label',searchInput.placeholder);searchInput.autocomplete='off';searchBox.append(searchInput);root.replaceChildren(head,status,searchBox,filters,layout);layout.append(queue,detail);
 const say=(e,prefix='')=>{if(!aborted(e))status.textContent=prefix+errorText(e);};status.setAttribute('role','status');detail.setAttribute('aria-label',tr('chat.conversation','Şəxsi yazışma'));
 root.dataset.teamNoTranslate='';
 const profile=admin&&!window.MirpanelTeam?supportProfilePanel(layout,api):null;
 const extraStates=new Map(),chatPositions=new Map();let composer;
 const reportTyping=typingReporter(api),typing=typingBubble();
 const mobile=matchMedia('(max-width:768px)'),viewport=window.visualViewport;
 let queuePosition=0;
 let fitFrame=0,unseenCustomers=0,forceLatest=false;
 const nearBottom=log=>log.scrollHeight-log.scrollTop-log.clientHeight<=80;
 const updateJump=log=>{
  const button=log.parentElement?.querySelector('.ps-jump-latest');if(!button)return;
  button.hidden=nearBottom(log);
  if(button.hidden)unseenCustomers=0;
  const counter=button.querySelector('b');counter.hidden=!unseenCustomers;counter.textContent=String(unseenCustomers);
 };
 function stickLatest(){
  cancelAnimationFrame(fitFrame);
  fitFrame=requestAnimationFrame(()=>{const log=detail.querySelector('.ps-log');if(log)log.scrollTop=log.scrollHeight;});
 }
 function fitChat(){
  if(viewport?.height)layout.style.setProperty('--ps-visible-height',viewport.height+'px');
  layout.style.setProperty('--ps-visible-top',Math.max(0,viewport?.offsetTop||0)+'px');
 }
 const viewportChanged=()=>{const log=detail.querySelector('.ps-log'),top=log?.scrollTop,pinned=log?.dataset.pinned!=='0';fitChat();if(log){if(pinned)stickLatest();else log.scrollTop=top;updateJump(log);}};
 // Desktop: the desk fills the window below its own top edge; the page stops scrolling, only the lists do.
 const deskFit=()=>{const html=document.documentElement,visible=root.isConnected&&root.offsetParent!==null&&!mobile.matches,was=html.classList.contains('ps-desk-lock');html.classList.toggle('ps-desk-lock',visible);if(!visible)return;if(!was)scrollTo(0,0);const se=document.scrollingElement||html,top=root.getBoundingClientRect().top+se.scrollTop;
  // The desk is a flex column from its real top edge to the bottom of the window; lists take the rest.
  root.style.setProperty('--ps-desk-top',Math.max(0,Math.round(top))+'px');};
 const deskObserver=typeof ResizeObserver==='function'?new ResizeObserver(deskFit):null;deskObserver?.observe(document.documentElement);window.addEventListener('resize',deskFit);const deskTimer=setInterval(deskFit,800);deskFit();
 fitChat();viewport?.addEventListener('resize',viewportChanged);viewport?.addEventListener('scroll',viewportChanged);window.addEventListener('resize',viewportChanged);
 let assist=null;
 function assistPanel(threadId){
  assist?.box.remove();
  const box=el('aside',null,'ps-assist'),head=el('header'),close=el('button','✕','ps-assist-close');box.dataset.threadId=threadId;box.dataset.teamNoTranslate='';box.setAttribute('aria-label',tr('chat.ai','AI köməkçi'));
  close.type='button';close.setAttribute('aria-label',tr('chat.close','Bağla'));close.onclick=()=>{box.remove();assist=null;};head.append(el('strong',tr('chat.ai','✨ AI köməkçi')),close);
  const form=el('form',null,'ps-assist-form'),q=el('textarea'),go=el('button',tr('chat.ask','Soruş'),'ps-primary'),state=el('p','','ps-assist-state'),out=el('div',null,'ps-assist-out');
  q.maxLength=2000;q.rows=3;q.placeholder=tr('chat.aiPrompt','Sualınızı yazın (məs.: müştəriyə necə cavab verim?)');q.setAttribute('aria-label',tr('chat.aiPrompt','AI-a sual'));
  go.type='submit';state.setAttribute('role','status');form.append(q,go);
  form.onsubmit=async e=>{e.preventDefault();if(go.disabled)return;go.disabled=true;out.replaceChildren();state.textContent=tr('chat.thinking','AI düşünür…');
   try{
    const d=await api('assist',{threadId,question:q.value.trim()});if(!box.isConnected)return;state.textContent='';
    const why=el('section',null,'ps-assist-part'),reply=el('section',null,'ps-assist-part ps-assist-reply'),put=el('button',tr('chat.useReply','Cavaba qoy'),'ps-assist-put');
    why.append(el('h4',tr('chat.reason','Səbəb')),el('p',d.reason||'—'));reply.append(el('h4',tr('chat.customerReply','Müştəriyə cavab')),el('p',d.reply||''));put.type='button';
    // Only fills the composer; the staff member reads, edits and sends it.
    put.onclick=()=>{const t=selected===threadId&&detail.querySelector('form textarea');if(!t){state.textContent='Əvvəl həmin yazışmanı açın.';return;}t.value=d.reply||'';t.dispatchEvent(new Event('input',{bubbles:true}));t.focus();state.textContent=tr('chat.inserted','Cavab yazı sahəsinə qoyuldu — yoxlayıb göndərin.');};
    out.append(why,reply,put);
   }catch(err){if(box.isConnected)state.textContent=aborted(err)?tr('chat.aiFailed','AI cavabı gecikdi. Yenidən cəhd edin.'):(err?.message||tr('chat.aiFailed','AI cavabı alınmadı.'));}finally{go.disabled=false;}};
  box.append(head,el('p',tr('chat.aiNote','AI müştəriyə heç nə göndərmir. Cavabı oxuyub özünüz göndərin.'),'ps-assist-note'),form,state,out);layout.append(box);assist={box,threadId};q.focus({preventScroll:true});
 }
 function returnToQueue(keepProfile=false){
  if(keepProfile)profile?.suspend();else profile?.close({focus:false});
  if(assist){assist.box.remove();assist=null;}
  const log=detail.querySelector('.ps-log');
  if(admin&&selected&&log)chatPositions.set(selected,log.scrollTop);
  viewEpoch++;selected=null;thread=null;
  root.classList.remove('ps-chat-open');
  if(admin)root.insertBefore(status,filters);
  detail.replaceChildren();
  if(admin){queueView();queue.scrollTop=queuePosition;if(mobile.matches)queue.querySelector('[data-thread-id="'+CSS.escape(lastThread)+'"]')?.focus({preventScroll:true});}
 }
 let lastThread='';

 let search='',searchTimer=0,selected=null,thread=null,messages=new Map(),filter=filterLabels[initialFilter]?initialFilter:'all',page=1,data={agents:[]},busy=false,loading=false,seqRead='',drafts=new Map(),sendKeys=new Map(),sendStates=new Map(),alive=true,viewEpoch=0,olderBusy=false,keepTop=false,loadedPrevious=new Set();
 const outbox=supportOutbox({changed:()=>{if(alive&&selected&&thread)detailView();},transmit:async p=>{await p.claim();p.payload??=await p.composer.payload(p.draft,b=>api('upload',{...b,threadId:p.threadId}));const d=await api('send',{threadId:p.threadId,clientId:p.id,body:p.body,...p.payload});if(d.acceptedClientId!==p.id&&!d.messages?.some(m=>m.sender==='staff'&&m.client_id===p.id))throw Error('Server cavabın saxlanmasını təsdiqləmədi.');return d;},accepted:async(p,d)=>{if(selected===p.threadId){thread={...thread,...d,revision:thread.revision};for(const m of d.messages||[])messages.set(m.id,m);}void load().catch(e=>say(e));}});
 const btn=(label,fn,primary=false)=>{const b=el('button',label,primary?'ps-primary':'');b.type='button';b.onclick=()=>{if(!busy)void act(fn);};return b;};
 async function act(fn){if(busy)return;busy=true;status.textContent='';try{await fn();}catch(e){say(e);if([401,403].includes(e.status)){returnToQueue();messages.clear();drafts.clear();chatPositions.clear();extraStates.clear();sendKeys.clear();sendStates.clear();detail.replaceChildren();}}finally{busy=false;detail.querySelector('form')?.dispatchEvent(new Event('support-idle'));}}
 for(const [id,label]of Object.entries(filterLabels)){const b=btn(label,async()=>{if(selected)returnToQueue();filter=id;page=1;queue.scrollTop=0;await load();});b.dataset.supportFilter=id;filters.append(b);}
 searchInput.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const v=searchInput.value.trim();if(v===search)return;search=v;page=1;queue.scrollTop=0;if(selected)returnToQueue();void load().catch(e=>say(e));},300);});
 const refresh=btn('Siyahını yenilə',load);head.append(refresh);
 let queueFingerprint='',detailFingerprint='';
 function queueView(){const fingerprint=JSON.stringify([data.threads,data.more,data.counts,selected,filter,page,search]);if(fingerprint===queueFingerprint)return;queueFingerprint=fingerprint;const previousScroll=queue.scrollTop;
  const oldRows=mobile.matches?new Map([...queue.querySelectorAll('[data-thread-id]')].map(row=>[row.dataset.threadId,row])):new Map();
  const nextRows=[];
  if(!mobile.matches)queue.replaceChildren();for(const b of filters.children){b.setAttribute('aria-pressed',String(b.dataset.supportFilter===filter));b.textContent=filterLabels[b.dataset.supportFilter]+' · '+(data.counts?.[b.dataset.supportFilter]??0);}
  for(const t of data.threads||[]){const version=JSON.stringify([t,selected===t.id,data.owner,data.actor,stampLabels()]);const old=oldRows.get(t.id);if(old?.mpVersion===version){nextRows.push(old);continue;}const b=btn('',()=>open(t.id));b.dataset.threadId=t.id;b.className='ps-thread'+(t.id===selected?' is-selected':'');const name=t.customer==='Qonaq'?'Qonaq · '+t.id.slice(0,8):t.customer;const stamp=t.notice_at&&(!t.last_message_at||Date.parse(t.notice_at)>=Date.parse(t.last_message_at))?t.notice_at:admin?t.last_message_at:t.updated_at,time=el('small',stamp?supportListTime(stamp,new Date(),stampLabels()):'');
   // A system notice (order completed, payment) newer than the last message is the row's preview, with its own ticks.
   const notice=t.notice_body&&t.notice_at&&(!t.last_message_at||Date.parse(t.notice_at)>=Date.parse(t.last_message_at));
   const preview=el('span',notice?'🔔 '+t.notice_body.replace(/^🔔\s*/,''):t.last_message||'Yeni yazışma');if(notice)preview.classList.add('ps-list-notice');
   if(notice){const tick=el('i',t.notice_read?'✓✓':'✓','ps-list-tick'+(t.notice_read?' is-read':''));tick.setAttribute('aria-label',t.notice_read?tr('chat.read','Oxundu'):tr('chat.sent','Göndərildi'));preview.prepend(tick,' ');}
   // Our last message: ✓✓ grey until the customer reads it, blue after (same customer_read_seq as the chat ticks).
   if(!notice&&t.last_sender==='staff'&&t.last_message){const tick=el('i','✓✓','ps-list-tick'+(t.last_read?' is-read':''));tick.setAttribute('aria-label',t.last_read?tr('chat.read','Oxundu'):tr('chat.delivered','Çatdırıldı'));preview.prepend(tick,' ');}
   const identity=el('strong',name);if(t.problem){identity.append(el('small',t.problem.product+' · №'+t.problem.orderCode,'ps-problem-badge'));preview.textContent=t.problem.description+' · 🖼 '+t.problem.images;}if(t.redirected)identity.append(el('small','Admində','ps-owner-label'));b.append(admin?listAvatar(t.listAvatarUrl):avatar(name,t.avatarUrl),identity,preview,time);if((scoped||t.redirected&&!data.owner)&&t.assigned_to&&t.assigned_to!==data.actor){b.append(el('small','Söhbəti götürüb: '+t.assignee));b.disabled=true;}if(t.unread){
    const count=el('b',admin?t.unread:t.unread+' yeni',admin?'ps-unread-count':null);
    if(admin)count.setAttribute('aria-label',t.unread+' oxunmamış mesaj');
    b.append(count);
   }
   if(admin)b.classList.add('ps-admin-thread');
   b.mpVersion=version;nextRows.push(b);}
  if(!data.threads?.length)nextRows.push(el('p',search?tr('support.searchNone','Axtarışa uyğun yazışma tapılmadı.'):'Bu bölmədə yazışma yoxdur.'));const pager=el('div',null,'ps-actions'),prev=btn('Əvvəlki',async()=>{page--;await load();}),next=btn('Növbəti',async()=>{page++;await load();});prev.disabled=page<=1;next.disabled=!data.more;pager.append(prev,next);nextRows.push(pager);
  if(mobile.matches){const retained=new Set(nextRows);for(const child of [...queue.children])if(!retained.has(child))child.remove();let cursor=queue.firstElementChild;
   for(const row of nextRows){if(row===cursor)cursor=cursor.nextElementSibling;else queue.insertBefore(row,cursor);}}
  else queue.append(...nextRows);
  if(admin&&!root.classList.contains('ps-chat-open'))queue.scrollTop=previousScroll;
 }
 let reloadQueued=false;
 async function load(){if(!alive)return;if(loading){reloadQueued=true;return;}loading=true;try{const asked=search,d=await api('list',null,'?filter='+filter+'&page='+page+(asked?'&search='+encodeURIComponent(asked):''));if(!alive)return;if(asked!==search){reloadQueued=true;return;}data=d;queueView();if(selected)try{await open(selected,false);}catch(error){if(![403,404].includes(error.status))throw error;returnToQueue();messages.clear();status.textContent='Bu söhbət artıq sizə açıq deyil.';}}finally{loading=false;if(reloadQueued&&alive){reloadQueued=false;queueMicrotask(()=>void load().catch(e=>say(e)));}}}
 async function open(id,reset=true){
  const turn=++viewEpoch,historyMore=thread?.more;
  const revision=thread?.revision,from=[...messages.values()].reduce((n,m)=>BigInt(m.seq)<BigInt(n)?m.seq:n,'999999999999999999');
  let d=await api('thread',null,'?id='+id+(reset||id!==selected||!messages.size?'':'&after='+[...messages.values()].reduce((n,m)=>BigInt(m.seq)>BigInt(n)?m.seq:n,'0')+(revision===undefined?'':'&revision='+revision+'&from='+from)));if(!alive||turn!==viewEpoch)return;
  const changes=d.changes||[],nextRevision=d.revision;
  const loadedIds=new Set(messages.keys());
  const counting=!reset&&id===selected&&detail.querySelector('.ps-log')?.dataset.pinned==='0';
  if(!reset&&id===selected){let count=0;while(d.more&&d.messages.length&&count++<20){for(const m of d.messages)messages.set(m.id,m);d=await api('thread',null,'?id='+id+'&after='+d.messages.at(-1).seq);if(!alive||turn!==viewEpoch)return;}}
  if(!reset&&id===selected){for(const m of [...d.messages,...changes])if(m.seq&&(!changes.includes(m)||messages.has(m.id)))messages.set(m.id,m);d.more=historyMore;d.revision=nextRevision;}
  if(admin&&!selected){queuePosition=queue.scrollTop;lastThread=id;}
  if(reset||id!==selected){messages.clear();loadedPrevious.clear();seqRead='';unseenCustomers=0;}selected=id;thread=d;for(const m of d.messages)messages.set(m.id,m);if(counting)unseenCustomers+=[...messages.values()].filter(m=>m.sender==='customer'&&!loadedIds.has(m.id)).length;for(const m of messages.values()){if(m.sender==='customer')m.read=BigInt(m.seq)<=BigInt(thread.thread.staffReadSeq||0);if(m.sender==='staff')m.read=BigInt(m.seq)<=BigInt(thread.thread.customerReadSeq||0);}const fingerprint=JSON.stringify([selected,thread.thread,data.threads?.find(t=>t.id===selected)?.assigned_to,thread.customerPresence?.online,thread.typingUntil,thread.aiFailure,thread.openProblem,thread.orderEvents,[...messages.values()]]);if(reset||(!detail.querySelector('.ps-more[open],.sc-message-menu:popover-open')&&fingerprint!==detailFingerprint)||!detail.querySelector('textarea')){detailFingerprint=fingerprint;detailView();}queueView();await acknowledge();
 }
 async function openProblemDraft(id,text){
  await open(id);
  const composer=detail.querySelector('textarea');
  if(!composer||composer.dataset.threadId!==id)return;
  drafts.set(id,text);composer.value=text;sendKeys.delete(id);sendStates.delete(id);
  composer.form?.dispatchEvent(new Event('support-idle'));
  composer.focus({preventScroll:true});void load().catch(say);
 }
 async function acknowledge(){if(document.hidden||!selected||!messages.size||root.closest('.hidden')||document.querySelector('dialog[open]'))return;const log=detail.querySelector('.ps-log'),rect=log?.getBoundingClientRect();if(!rect||rect.height<=0||rect.bottom<=0||rect.top>=innerHeight||log.scrollHeight-log.scrollTop-log.clientHeight>60)return;const max=Math.max(...[...messages.values()].map(x=>Number(x.seq))),key=selected+':'+max;if(key===seqRead)return;await api('read',{threadId:selected,seq:String(max)});seqRead=key;}
 function actionDialog(label, description, agents=null){
  return new Promise(resolve=>{
   const dialog=el('dialog',null,'ps-orders-dialog ps-admin-action-dialog'),form=el('form');
   const title=el('h2',label),titleId='ps-action-'+crypto.randomUUID();
   title.id=titleId;dialog.setAttribute('aria-labelledby',titleId);
   form.method='dialog';form.append(title,el('p',description));
   const options=el('div',null,'ps-agent-options');
   if(agents)for(const agent of agents){
    const choice=el('button',agent.name);choice.value=agent.id;options.append(choice);
   }
   else{const confirm=el('button',tr('chat.end','Söhbəti bitir'),'ps-primary');confirm.value='confirm';options.append(confirm);}
   const cancel=el('button',tr('chat.cancel','Ləğv et'));cancel.value='';options.append(cancel);
   form.append(options);dialog.append(form);document.body.append(dialog);
   dialog.addEventListener('close',()=>{const value=dialog.returnValue;dialog.remove();resolve(value);},{once:true});
   dialog.showModal();cancel.focus();
  });
 }

 async function closeThread(threadId){
  const confirmed=await actionDialog(tr('chat.end','Söhbəti bitir'),tr('chat.endConfirm','Bu söhbəti bitirmək istəyirsiniz?'));
  if(confirmed!=='confirm'||selected!==threadId||!alive)return;
  await api('close',{threadId,requestId:crypto.randomUUID()});returnToQueue();await load();
 }
 function showOrders(threadId,trigger,orderId){
  openSupportOrders({api,threadId,orderId,admin, name:thread.customerName||tr('chat.customer','Müştəri'),trigger,valid:()=>alive&&selected===threadId,detailAllowed:thread.canViewOrderDetails!==false&&!(admin&&window.MirpanelTeam)});
 }
 function adminThreadMenu(threadId,canOrders,canEnd){
  const menu=el('details',null,'ps-more'),toggle=el('summary','⋯'),items=el('div',null,'ps-menu-items');
  toggle.setAttribute('aria-label',tr('chat.actions','Söhbət əməliyyatları'));
  toggle.setAttribute('aria-expanded','false');
  menu.ontoggle=()=>toggle.setAttribute('aria-expanded',String(menu.open));
  const item=(icon,label,note,action,danger=false)=>{
   const b=btn('',async()=>{menu.open=false;toggle.focus();await action();});
   const text=el('span');text.append(el('strong',label),el('small',note));b.append(el('span',icon),text);
   if(danger)b.classList.add('ps-menu-danger');items.append(b);return b;
  };
  if(canOrders)item('📦','Müştəri sifarişləri','Bütün alışlar və təhvil məlumatları',()=>showOrders(threadId,toggle));
  if(profile&&thread.customerId)item('👤','Müştəri profili','Ad, ID, balans və qeydiyyat tarixi',()=>{
   return profile.show(threadId,toggle);
  });
  else if(admin&&thread.customerId&&window.MirpanelTeam?.role==='staff')item('👤','Müştəri profili','Mövcud profil səhifəsini aç',()=>{
   window.open('/admin.html?'+new URLSearchParams({topupUser:thread.customerId})+'#communityUsers','_blank','noopener');
  });
  if(thread.thread.status!=='closed'&&(data.owner||thread.canReply)){
   const requestId=crypto.randomUUID();
   item('↪','Adminə yönləndir','Söhbət adminə keçir, müştəriyə bildiriş gedir',async()=>{
    await api('redirect-owner',{threadId,requestId});returnToQueue();await load();
   });
  }
  if(canEnd)item('⏹','Söhbəti bitir','Müştəri yenidən yazsa, söhbət tarixçəsi ilə açılacaq',()=>closeThread(threadId),true);
  if(canEnd&&thread.assistAvailable&&['waiting','agent'].includes(thread.thread.mode))item('↺','AI-ya qaytar','MirPanel AI söhbəti davam etdirəcək',async()=>{
   await api('return-ai',{threadId,requestId:crypto.randomUUID()});await load();
  });
  menu.append(toggle,items);
  menu.onkeydown=e=>{if(e.key==='Escape'){menu.open=false;toggle.focus();}};
  return menu;
 }

 function detailView(){
  const old=detail.querySelector('textarea'),sameThread=old?.dataset.threadId===selected,focused=old&&sameThread&&document.activeElement===old,selection=focused?[old.selectionStart,old.selectionEnd]:null;if(old?.dataset.threadId)drafts.set(old.dataset.threadId,old.value);const logOld=detail.querySelector('.ps-log'),near=forceLatest||!keepTop&&(!sameThread||!logOld||logOld.dataset.pinned!=='0'&&nearBottom(logOld)),scrollTop=logOld?.scrollTop||0,fromBottom=logOld?logOld.scrollHeight-logOld.scrollTop:0,prepended=keepTop;keepTop=false;forceLatest=false;
  const menuFocused=admin&&sameThread&&document.activeElement?.matches(".ps-more summary");
  const previousForm=sameThread?old.closest('form'):null;
  const retainedForm=previousForm?.contains(document.activeElement)?previousForm:null;
  root.classList.add('ps-chat-open');fitChat();
  if(retainedForm){for(const child of [...detail.children])if(child!==retainedForm)child.remove();}
  else detail.replaceChildren();
  const append=node=>detail.insertBefore(node,retainedForm);
  const title=el('header',null,'ps-chat-title'),back=btn('←',async()=>returnToQueue(true));
  const first=el('div',null,'ps-staff-heading'),tools=el('div',null,'ps-title-strip'),id=selected;
  back.className='ps-back';back.setAttribute('aria-label',tr('chat.back','Söhbət siyahısına qayıt'));
  const listing=data.threads?.find(t=>t.id===id),details=thread.thread;
  const name=thread.customerName||listing?.customer||tr('chat.customer','Müştəri');
  const photo=avatar(name,thread.customerAvatarUrl),heading=el('h3'),person=el('div',null,'ps-staff-person');
  const identity=el('span',name);identity.dataset.i18nSkip='';heading.append(identity);
  const presence=thread.customerPresence;
  person.append(heading,el('small',presence?.online?'Onlayn':'Son aktivlik: '+supportDate(presence?.seenAt),'ps-presence'+(presence?.online?' is-online':'')));
  const assignee=details.assigned_to??listing?.assigned_to;
  const assigned=details.assigned===true||!!assignee;
  const mine=assigned&&(assignee&&data.actor?assignee===data.actor:thread.canReply===true);
  const closed=details.status==='closed',badgeState=closed?'closed':mine?'mine':assigned?'other':'waiting';
  const agent=listing?.assignee&&listing.assignee!=='—'?listing.assignee:details.operatorName||data.agents?.find(x=>x.id===assignee)?.name;
  const badgeLabel=assigned&&agent?'Operator: '+agent:closed?'Bitib':assigned?'Operator təyin olunub':'Gözləyir';
  const badge=el('small',badgeLabel,'ps-chat-state');badge.dataset.state=badgeState;
  const canOrders=!!thread.customerId&&thread.canViewOrders!==false;
  const canEnd=!closed&&(!scoped&&!window.MirpanelTeam||mine);
  first.append(back,photo,person,badge,adminThreadMenu(id,canOrders,canEnd));
  profile?.switchTo(thread.customerId?id:null);
  if(canOrders){
   const orders=btn('Sifarişlər',()=>showOrders(id,orders));
   orders.classList.add('ps-orders-open');tools.append(orders);
  }
  const ai=btn('AI cavab',()=>assistPanel(id));ai.classList.add('ps-assist-open');ai.disabled=thread.assistAvailable===false;tools.append(ai);
  if(assist&&assist.threadId!==selected){assist.box.remove();assist=null;}
  if(thread.openProblem){
   person.append(el('small','🛠 '+thread.openProblem.product+' · №'+thread.openProblem.order_code,'ps-problem-badge'));
   const done=btn('✅ Həll olundu',async()=>{await api('send',{threadId:id,problemAction:'resolve'});await load();});
   done.classList.add('ps-problem-done');done.disabled=!mine;tools.append(done);
  }
  title.append(first,tools);append(title);
  if(admin)append(status);
  if(menuFocused)title.querySelector('.ps-more summary')?.focus({preventScroll:true});
  const log=el('div',null,'ps-log');log.setAttribute('role','log');log.setAttribute('aria-live','polite');const older=async()=>{if(olderBusy)return;olderBusy=true;try{if(thread.more){const first=Math.min(...[...messages.values()].filter(x=>!x.previousThread).map(x=>Number(x.seq))),d=await api('thread',null,'?id='+selected+'&before='+first);for(const m of d.messages)messages.set(m.id,m);thread.more=d.more;}
   else{const prev=(thread.previousThreads||[]).find(p=>!loadedPrevious.has(p.id));if(!prev)return;loadedPrevious.add(prev.id);const d=await api('thread',null,'?id='+prev.id);for(const m of d.messages)messages.set(m.id,{...m,previousThread:prev.id,prevAt:prev.created_at});}
   keepTop=true;detailView();}catch{}finally{olderBusy=false;}};
  const hasOlder=thread.more||(thread.previousThreads||[]).some(p=>!loadedPrevious.has(p.id));
  if(hasOlder)log.append(btn(thread.more?tr('chat.olderMessages','Əvvəlki mesajlar'):tr('chat.olderChat','Əvvəlki yazışma'),older));
  log.addEventListener('scroll',()=>{if(log.scrollTop<80&&hasOlder)void older();});
  const jump=async id=>{for(let i=0;i<30;i++){const n=[...detail.querySelectorAll('[data-message-id]')].find(x=>x.dataset.messageId===id);if(n){n.scrollIntoView({block:'center'});highlightSupportMessage(n);return;}if(!thread.more)return;const first=Math.min(...[...messages.values()].map(x=>Number(x.seq))),d=await api('thread',null,'?id='+selected+'&before='+first);for(const m of d.messages)messages.set(m.id,m);thread.more=d.more;detailView();}};
  const ordered=[...messages.values()].sort((a,b)=>Number(a.seq)-Number(b.seq));let lastPrev=null;const events=admin?thread.orderEvents||[]:[];
  const deliveredIds=new Set(ordered.filter(m=>m.sender==='staff').map(m=>m.client_id));
  const pendingMessages=[...outbox.items.values()].filter(p=>p.threadId===selected&&!deliveredIds.has(p.id));
  const pendingKey=p=>p?.author?.team_author_id;
  const lastMessage=ordered.at(-1),joinsPending=!!pendingKey(pendingMessages[0])&&operatorKey(lastMessage)===pendingKey(pendingMessages[0])&&!lastMessage?.previousThread&&!events.some(e=>Date.parse(e.at)>Date.parse(lastMessage.created_at));
  let eventIndex=0;
  for(const [i,m] of ordered.entries()){
   while(eventIndex<events.length&&Date.parse(events[eventIndex].at)<=Date.parse(m.created_at))log.append(orderChatCard(events[eventIndex++],{admin:true}));
   if(m.previousThread!==lastPrev){if(m.previousThread)log.append(el('div',tr('chat.olderChat','Əvvəlki yazışma')+' · '+supportDate(m.prevAt),'ps-previous-divider'));else if(lastPrev)log.append(el('div',tr('chat.currentChat','Cari yazışma'),'ps-previous-divider'));lastPrev=m.previousThread;}
   const prev=ordered[i-1],next=ordered[i+1],key=operatorKey(m);
   const contiguous=(left,right)=>left&&right&&left.previousThread===right.previousThread&&!events.some(e=>Date.parse(e.at)>Date.parse(left.created_at)&&Date.parse(e.at)<=Date.parse(right.created_at));
   const grouped=key?operatorKey(prev)===key&&contiguous(prev,m):!!prev&&prev.sender===m.sender&&prev.name===m.name;
   const row=supportMessage(m.sender==='customer'?{...m,name:m.name||name,avatarUrl:m.avatarUrl||thread.customerAvatarUrl}:m,{rowNode:typing.take(m,selected),problemOrder:thread.canViewOrders?async(report,trigger)=>{
    if(thread.canViewOrderDetails&&report.deliveryId){
     try{
      const {openProblemStock}=await import('/problem-stock-admin.js?v=problem-account-1');
      const threadId=selected;
      const requestAdmin=async(path,options)=>{
       const session=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});
       if(!session.ok)throw Error('Admin sessiyası bitib.');
       const csrf=(await session.json()).csrfToken;
       const response=await fetch(path,{...options,credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}});
       const result=await response.json();if(!response.ok)throw Error(result.error||'Əvəzləmə açıla bilmədi.');return result;
      };
      await openProblemStock({api:requestAdmin,endpoint:'/api/admin/payment-ready-stock/problem',source:admin?report.replacementSource:null,button:trigger,productName:report.title,translate:x=>x,deliveryId:report.deliveryId,
       report:{...report,code:report.orderCode,customer:name},
       readCurrent:()=>window.MirpanelTeam?.role==='staff'?requestAdmin('/api/admin/payment-orders/'+encodeURIComponent(report.orderId)+'/delivered-accounts'):api('order',null,'?id='+encodeURIComponent(threadId)+'&order='+encodeURIComponent(report.orderId)+'&delivered=1'),
       resolveWorking:row=>api('problem-account-works',{threadId,orderId:report.orderId,deliveryId:row.deliveryId}),
       openDraft:openProblemDraft,onSent:load});return;
     }catch(e){say(e);}
    }
    showOrders(selected,trigger,report.orderId);
   }:null,grouped,own:m.sender==='staff',className:'ps-message is-'+m.sender,reply:m=>composer.reply(m),download:id=>api('file',null,'?id='+selected+'&fileId='+id),mediaUrl:mediaBase&&(id=>mediaBase+'file?raw=1&id='+encodeURIComponent(selected)+'&fileId='+encodeURIComponent(id)),jump,menu:{staff:true,allow:true,edit:m=>composer.edit(m),error:s=>status.textContent=s,mutate:async(messageAction,m,extra)=>{const threadId=selected;await api('send',{threadId,messageId:m.id,messageAction,...extra});await load();}}});
   if(m.sender==='bot'){
    const author=row.querySelector('.sc-author');if(author)author.textContent='MirPanel AI';
    const mark=el('img');mark.src='/community-assets/mirpanel-ai-logo.svg';mark.width=mark.height=26;mark.alt='';row.prepend(mark);
   }
   if(key)decorateOperator(row,m,!grouped,next?(operatorKey(next)!==key||!contiguous(m,next)):!joinsPending);
   if(m.sender==='bot')row.querySelector('.sc-author')?.replaceChildren(tr('chat.assistantName','MirPanel köməkçisi'));
   if(m.sender==='system'&&!row.classList.contains('sc-system-notice')&&!row.querySelector('.ps-system-name'))row.prepend(el('strong',tr('chat.assistantName','MirPanel köməkçisi'),'ps-system-name'));
   log.append(row);
  }
  while(eventIndex<events.length)log.append(orderChatCard(events[eventIndex++],{admin:true}));
  const wrap=el('div',null,'ps-log-wrap'),counter=el('b'),latest=btn('↓',()=>{
   unseenCustomers=0;updateJump(log);log.scrollTo({top:log.scrollHeight,behavior:'smooth'});
  });
  latest.className='ps-jump-latest';latest.setAttribute('aria-label','Son mesaja keç');latest.append(counter);wrap.append(log,latest);append(wrap);
  typing.show(log,thread.typingUntil,{threadId:selected,after:BigInt(lastMessage?.seq||0),sender:'customer',name,avatarUrl:thread.customerAvatarUrl,className:'ps-message is-customer'});
  if(thread.aiFailure){
   const reasons={AI_UNAVAILABLE:'müştəri açarı əlçatan deyil',AI_TIMEOUT:'cavab vaxtı bitdi',AI_REFUSED:'provayder cavabı rədd etdi',AI_FAILED:'provayder sorğusu uğursuz oldu'};
   append(el('p','MirPanel AI cavab verə bilmədi: '+(reasons[thread.aiFailure]||reasons.AI_FAILED),'ps-send-state'));
  }
  log.addEventListener('load',()=>{if(log.dataset.pinned!=='0')log.scrollTop=log.scrollHeight;updateJump(log);},true);
  log.addEventListener('scroll',()=>{log.dataset.pinned=nearBottom(log)?'1':'0';updateJump(log);if(nearBottom(log))void acknowledge();});
  const restorePosition=()=>{
   // Opening a conversation always lands on its latest message.
   if(!sameThread&&chatPositions.has(selected)){
    log.scrollTop=chatPositions.get(selected);chatPositions.delete(selected);
    log.dataset.pinned=log.scrollHeight-log.scrollTop-log.clientHeight<60?'1':'0';
   }else if(!sameThread||near)log.scrollTop=log.scrollHeight;
   else log.scrollTop=prepended?log.scrollHeight-fromBottom:scrollTop;
   log.dataset.pinned=nearBottom(log)?'1':'0';updateJump(log);
  };
  const renderPending=()=>{for(const [i,p] of pendingMessages.entries()){
   const key=pendingKey(p),grouped=!!key&&(i?pendingKey(pendingMessages[i-1])===key:joinsPending);
   const row=supportPendingMessage(p,'staff','ps-message is-staff',id=>outbox.retry(id));
   row.classList.toggle('sc-grouped',grouped);
   log.append(decorateOperator(row,p.author||{},!grouped,!key||pendingKey(pendingMessages[i+1])!==key));
  }};
  if(retainedForm){renderPending();restorePosition();retainedForm.dispatchEvent(new Event('support-idle'));return;}
  const form=el('form',null,'ps-compose'),text=el('textarea');text.setAttribute('aria-label',tr('chat.agentReply','Əməkdaş cavabı'));text.maxLength=2000;text.placeholder=tr('chat.write','Cavabınızı yazın…');text.value=drafts.get(selected)||'';
  const send=el('button',tr('chat.send','Cavabı göndər'),'ps-primary'),sendState=el('span',sendStates.get(selected)||(thread.needsClaim?tr('chat.claimOnSend','Göndərəndə söhbət sizə keçəcək'):thread.canReply===false?tr('chat.replyUnavailable','Bu söhbət bağlıdır və ya başqa əməkdaşdadır.'):''));sendState.setAttribute('role','status');sendState.className='ps-send-state';send.type='submit';send.setAttribute('aria-label',tr('chat.send','Cavabı göndər'));form.append(text,send,sendState);detail.append(form);
  if(!extraStates.has(selected))extraStates.set(selected,{});const composerId=selected,claimKeys=new Map();
  const composerThreadData=thread;const claimIfNeeded=async()=>{if(composerThreadData.thread.assigned)return;if(!claimKeys.has(composerId))claimKeys.set(composerId,crypto.randomUUID());await api('claim',{threadId:composerId,requestId:claimKeys.get(composerId)});composerThreadData.thread.assigned=true;composerThreadData.needsClaim=false;};
  composer=supportComposer(form,text,{state:extraStates.get(selected),download:id=>api('file',null,'?id='+encodeURIComponent(selected)+'&fileId='+encodeURIComponent(id)),upload:async b=>{await claimIfNeeded();return api('upload',{...b,threadId:composerId});},error:m=>{if(aborted(m))return;sendState.textContent=m;status.textContent=m;},changed:()=>{sendKeys.delete(composerId);syncSend();},templates:async o=>(await window.MirpanelSupportTemplates?.(o))||[],quickStrip:true,problemTemplate:{text:'🛠 Problem formu',body:'Zəhmət olmasa, problem olan məhsulu seçin.'}});const currentComposer=composer;
  text.addEventListener('focus',()=>{form.classList.add('ps-writing');if(mobile.matches&&nearBottom(log))stickLatest();});
  text.addEventListener('blur',()=>form.classList.remove('ps-writing'));
  function syncSend(){send.disabled=busy||(currentComposer.state.edit?!text.value.trim():(scoped&&thread.needsClaim)||thread.canReply===false||thread.thread.status==='closed'||(!text.value.trim()&&!currentComposer.state.file));}
  form.addEventListener('support-idle',syncSend);text.oninput=()=>{reportTyping(composerId,!!text.value.trim());drafts.set(composerId,text.value);sendKeys.delete(composerId);sendStates.delete(composerId);syncSend();};syncSend();
  renderPending();
  form.onsubmit=async e=>{
   e.preventDefault();if(send.disabled)return;
   const body=text.value.trim(),draft={...currentComposer.state};
   if(draft.edit){
    send.disabled=true;
    try{await api('send',{threadId:composerId,messageAction:'edit',messageId:draft.edit.id,body});currentComposer.cancelEdit();drafts.set(composerId,text.value);await load();}
    catch(error){say(error);}finally{syncSend();}
    return;
   }
   if(!body&&!draft.file)return;
   reportTyping(composerId,false);
   text.value='';text.style.height='';forceLatest=true;drafts.set(composerId,'');currentComposer.clear();text.focus({preventScroll:true});
   const files=draft.files?.length?draft.files:[{}];
   for(const [index,file] of files.entries())outbox.enqueue({body:index===0?body:'',draft:{...draft,...file},threadId:composerId,claim:claimIfNeeded,composer:currentComposer,author:thread?.me});
  };
  text.dataset.threadId=selected;
  if(focused){text.focus({preventScroll:true});text.setSelectionRange(...selection);}
  restorePosition();
 }
 const resume=event=>{if((!document.hidden||event?.type==='mirpanel:support-update')&&!busy&&!root.closest('.hidden,[hidden]'))void load().catch(e=>{say(e,'Bağlantı: ');if([401,403].includes(e.status)){returnToQueue();messages.clear();queue.replaceChildren();}});};
 const stopFallback=visiblePoll(()=>{if(!window.mirpanelSupportStreamReady)resume();});window.addEventListener('online',resume);window.addEventListener('focus',resume);window.addEventListener('mirpanel:support-update',resume);document.addEventListener('visibilitychange',resume);
 // Order changes do not necessarily emit a support-message event.
 const stopOrderPoll=admin?visiblePoll(()=>{if(selected&&window.mirpanelSupportStreamReady)resume();}):()=>{};
 const dismissMenu=e=>{const menu=detail.querySelector('.ps-more[open]');if(menu&&!menu.contains(e.target))menu.open=false;};
 if(admin)document.addEventListener('pointerdown',dismissMenu);
 const stop=()=>{profile?.destroy();clearInterval(deskTimer);deskObserver?.disconnect();window.removeEventListener('resize',deskFit);document.documentElement.classList.remove('ps-desk-lock');cancelAnimationFrame(fitFrame);viewport?.removeEventListener('resize',viewportChanged);viewport?.removeEventListener('scroll',viewportChanged);window.removeEventListener('resize',viewportChanged);if(admin)document.removeEventListener('pointerdown',dismissMenu);alive=false;outbox.clear();stopOrderPoll();stopFallback();viewEpoch++;drafts.clear();extraStates.clear();sendKeys.clear();sendStates.clear();messages.clear();window.removeEventListener('online',resume);window.removeEventListener('focus',resume);window.removeEventListener('mirpanel:support-update',resume);document.removeEventListener('visibilitychange',resume);};
 window.addEventListener('pagehide',stop,{once:true});window.addEventListener('mirpanel:admin-logout',()=>{stop();root.replaceChildren();delete root.dataset.supportDesk;},{once:true});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 window.addEventListener('mirpanel:support-modal-closed',()=>void acknowledge().catch(()=>{}));
 window.addEventListener('scroll',()=>{void acknowledge().catch(()=>{});},{passive:true});
 void load().catch(e=>{say(e);});return {refresh:load,destroy(){stop();delete root.dataset.supportDesk;},async openThread(id,draft){if(draft)return openProblemDraft(id,draft);filter='all';search='';searchInput.value='';page=1;await load();await open(id);detail.scrollIntoView({block:'nearest'});await acknowledge();}};
}
export function supportSummaryPolling({api,container,link,onThread,publicStaff=false}){
 const button=el('button'),test=el('button','Səsi sına'),status=el('span','','ps-sound-status'),note=el('small','Panel səsləri aktivdirsə, brauzer icazə verdikdə arxa planda da xəbərdarlıq gəlir.');container.append(link,button,test,status,note);container.classList.add('ps-notifications');const notifier=createSupportNotifier(button,status,test);let busy=false,stopped=false,lastUnread=null;
 const alerts=el('div',null,'ps-alerts'),shown=new Set();alerts.setAttribute('aria-live','polite');container.append(alerts);
 function show(event){if(!event.thread_id||shown.has(event.id))return;shown.add(event.id);const b=el('div',null,'ps-alert'),open=el('button',event.customer||'Yeni müştəri mesajı','ps-alert-open');open.type='button';b.dataset.supportThread=event.thread_id;b.append(open,linkify(el('span'),event.body||'Yeni mesaj'),el('small',event.created_at?new Date(event.created_at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}):''));b.onclick=e=>{if(e.target.closest('a'))return;if(onThread)onThread(event.thread_id);else{location.assign('/canli-destek?thread='+encodeURIComponent(event.thread_id));}b.remove();};alerts.append(b);while(alerts.children.length>3)alerts.firstElementChild.remove();setTimeout(()=>b.remove(),15000);}
 let pollQueued=false;
 async function poll(){if(stopped)return;if(busy){pollQueued=true;return;}busy=true;try{let pages=0,d;do{const before=notifier.cursor;d=await api('summary',null,before!==null?'?after='+before:'');container.hidden=false;link.textContent='Canlı dəstək'+(Number(d.unread)>0?' · '+d.unread:'');for(const n of document.querySelectorAll('[data-view="liveSupport"]'))n.dataset.unread=String(d.unread);const fresh=(d.events||[]).length>0||lastUnread!==d.unread;lastUnread=d.unread;await notifier.update(d);if(before!==null)for(const event of d.events||[])if(BigInt(event.seq)>BigInt(before))show(event);if(fresh)window.dispatchEvent(new Event('mirpanel:support-update'));}while(d.moreEvents&&++pages<20&&!stopped);}catch(e){notifier.disconnect();if([401,403].includes(e.status)){container.hidden=true;alerts.replaceChildren();notifier.stop();stopped=true;}}finally{busy=false;if(pollQueued&&!stopped){pollQueued=false;queueMicrotask(poll);}}}
 const feed=supportLiveFeed(publicStaff||location.pathname==='/canli-destek'?'/api/community/support/staff/events':'/api/admin/community/support/events',async()=>{window.mirpanelSupportStreamReady=true;await poll();window.dispatchEvent(new Event('mirpanel:support-update'));});
 const stopFallback=visiblePoll(()=>{window.mirpanelSupportStreamReady=feed.ready;if(!feed.ready)return poll();});
 const stopSafety=visiblePoll(()=>{if(feed.ready)return poll();},{interval:30000});
 const wake=()=>{if(!document.hidden)void poll();};
 const stop=()=>{stopped=true;feed.stop();notifier.stop();stopFallback();stopSafety();container.remove();window.mirpanelSupportStreamReady=false;
  window.removeEventListener('pagehide',stop);window.removeEventListener('mirpanel:admin-logout',stop);window.removeEventListener('online',poll);window.removeEventListener('focus',poll);document.removeEventListener('visibilitychange',wake);};
 void poll();window.addEventListener('pagehide',stop,{once:true});window.addEventListener('mirpanel:admin-logout',stop,{once:true});
 window.addEventListener('online',poll);window.addEventListener('focus',poll);document.addEventListener('visibilitychange',wake);
 return stop;
}
const root=document.querySelector('#privateSupportStaff');if(root){
 const api=async(action,body,query='')=>{const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);try{const r=await fetch('/api/community/support/staff/'+action+query,{credentials:'same-origin',cache:'no-store',signal:c.signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Yükləmə alınmadı.'),{status:r.status});return d;}finally{clearTimeout(timer);}};
 await import('/team-i18n.js?v=fix2-1').catch(()=>{});
 const bar=el('aside'),link=el('a','Canlı dəstək');link.href='/canli-destek';root.before(bar);const desk=mountSupportDesk(root,{api});supportSummaryPolling({api,container:bar,link,onThread:id=>void desk.openThread(id).catch(()=>{})});const requested=new URLSearchParams(location.search).get('thread');if(/^[a-f0-9-]{36}$/i.test(requested||''))void desk.openThread(requested).catch(()=>{});
}
