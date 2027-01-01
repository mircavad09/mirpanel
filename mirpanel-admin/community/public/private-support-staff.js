import {visiblePoll} from './visible-poll.js';
import {orderChatCard,createNoticeMotion,createNoticeWave} from './order-chat-cards.js?v=ss-1';
import {openSupportOrders,supportDate} from './support-orders.js?v=br-1a';
import {supportProfilePanel} from './support-profile-panel.js?v=br-1a';
import {supportLiveFeed,threadMark} from './support-live-client.js?v=ds-1';
import {supportComposer,resumeQuickReplyDraft,supportMessage,supportPendingMessage,highlightSupportMessage,supportUpdateBanner} from './support-chat-ui.js?v=ss-1';
import {staffSupportDay,reactionPreview,supportNotifyInvite} from './support-staff-display.js?v=ss-1';
import {supportOutbox} from './support-outbox.js?v=support-send-p-1';
import {createSupportNotifier} from './support-notifications.js?v=pl-1';
import {linkify} from './support-linkify.js?v=1';
import {typingBubble,typingReporter} from './support-typing.js?v=ss-1';
const el=(t,text,cls)=>{const n=document.createElement(t);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const filterLabels={all:'Hamısı',unread:'Oxunmamış',problems:'Problemli'};
const audienceLabels={all:'Hamısı',newcustomers:'Yeni müştərilər',ordered:'Sifariş edənlər'};
const listColors=[['#3b2a4a','#e7c6ff'],['#1d3b2e','#7ef0b5'],['#14304a','#8ab8ff'],['#4a1f2a','#ffadc0'],['#2a2f45','#b9c3ff'],['#3b3a14','#f0e27a']];
function smallIcon(path){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),line=document.createElementNS(svg.namespaceURI,'path');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'16',height:'16',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 line.setAttribute('d',path);svg.append(line);return svg;
}
const warningIcon=()=>smallIcon('M12 3l9 16H3zM12 10v4m0 3h.01');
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
function listAvatar(name,url,online){
 const initials=String(name||'M').trim().split(/\s+/).slice(0,2).map(part=>[...part][0]||'').join('').toLocaleUpperCase('az');
 const index=[...String(name||'M')].reduce((sum,c)=>sum+c.codePointAt(0),0)%listColors.length;
 const icon=el('i',initials,'ps-avatar ps-list-avatar');icon.setAttribute('aria-hidden','true');
 [icon.style.backgroundColor,icon.style.color]=listColors[index];
 if(staffPhoto.test(url||'')||/^\/api\/admin\/community\/support\/avatar\?id=[a-f0-9-]{36}$/i.test(url||'')){
  const img=el('img');img.alt='';img.addEventListener('error',()=>img.replaceWith(initials),{once:true});img.src=url;icon.replaceChildren(img);
 }
 if(online)icon.append(el('span',null,'ps-avatar-online'));
 return icon;
}
const states={new:'Yeni',waiting:'Cavab gözləyir',in_progress:'Gözləyir',closed:'Bağlanmış'};
export function mountSupportDesk(root,{api,admin=false,scoped=false,mutateWallet,startView,initialFilter='all',mediaBase=''}={}){
 if(root.dataset.supportDesk)return;root.dataset.supportDesk='true';root.classList.add('private-support-desk','ps-staff-chat');if(admin)root.classList.add('ps-admin-desk');
 const meta=document.querySelector('meta[name=viewport]');
 if(meta&&!meta.content.includes('interactive-widget='))meta.content+=',interactive-widget=resizes-content';
 if(!document.querySelector('link[data-private-support]')){const css=el('link');css.rel='stylesheet';css.href='/community-assets/private-support.css?v=cx-1';css.dataset.privateSupport='';document.head.append(css);}
 const status=el('p','','ps-status'),head=el('header'),filters=el('nav',null,'ps-filters'),layout=el('div',null,'ps-layout'),queue=el('section',null,'ps-queue'),detail=el('section',null,'ps-detail');head.append(el('h2','Canlı dəstək'),el('span','● Canlı','ps-live'));const searchBox=el('div',null,'ps-search'),searchInput=el('input');searchInput.type='search';searchInput.maxLength=80;searchInput.placeholder='Ad, e-poçt və ya sifariş №';searchInput.setAttribute('aria-label',searchInput.placeholder);searchInput.autocomplete='off';searchBox.append(smallIcon('M20 20l-4-4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0'),searchInput);head.append(searchBox);
 const bar=el('div',null,'ps-filter-bar'),dropdown=el('details',null,'ps-audience'),filterSummary=el('summary'),audienceText=el('span','Filtr: Hamısı ▾'),filterMenu=el('div',null,'ps-audience-menu'),hint=el('p','Bütün söhbətlər, ən yenisi üstdə.','ps-filter-hint');
 filterSummary.append(smallIcon('M4 5h16l-6 8v6l-4-2v-4z'),audienceText);
 dropdown.append(filterSummary,filterMenu);bar.append(filters,dropdown);root.replaceChildren(head,status,bar,hint,layout);layout.append(queue,detail);
 const empty=el('p','💬 Söhbət seçin','ps-empty-chat');detail.append(empty);
 const say=(e,prefix='')=>{if(!aborted(e))status.textContent=prefix+errorText(e);};status.setAttribute('role','status');detail.setAttribute('aria-label',tr('chat.conversation','Şəxsi yazışma'));
 root.dataset.teamNoTranslate='';
 const profile=window.MirpanelTeam?.role==='seller'?null:supportProfilePanel(api,{mutateWallet,showOrders,
  startView:startView||(admin&&!window.MirpanelTeam?userId=>adminRequest('/api/admin/community/customer-view',{method:'POST',body:JSON.stringify({userId,surface:'storefront'})}):null)});
 const extraStates=new Map(),chatPositions=new Map();let composer;
 let noticeMotion=createNoticeMotion(),noticeWave=createNoticeWave();const previousBalanceEvents=new Map();
 if(!document.querySelector('link[data-order-chat-style]')){const css=el('link');css.rel='stylesheet';css.href='/community-assets/order-chat-cards.css?v=ss-1';css.dataset.orderChatStyle='';document.head.append(css);}
 const reportTyping=typingReporter(api),typing=typingBubble();
 const mobile=matchMedia('(width < 1024px)'),phone=matchMedia('(width < 768px),(height < 500px) and (width < 1024px)'),viewport=window.visualViewport;
 const tablet=matchMedia('(768px <= width < 1280px)'),english=window.MirpanelTeam?.role==='seller';
 const side=document.getElementById('adminSidebar')||document.getElementById('workspaceNav');
 const drawerButton=el('button','☰','ps-tablet-menu'),drawerCount=el('b'),scrim=el('button',null,'ps-tablet-backdrop');
 drawerButton.type=scrim.type='button';drawerButton.setAttribute('aria-label',english?'Menu':'Menyu');drawerButton.setAttribute('aria-expanded','false');
 scrim.setAttribute('aria-label',english?'Close menu':'Menyunu bağla');scrim.hidden=true;drawerCount.hidden=true;
 drawerButton.append(drawerCount);
 let sideClose,watchCounts,wasInert=false;
 const shutDrawer=(focus=false)=>{if(side?.classList.contains('ps-tablet-drawer-open')){side.classList.remove('ps-tablet-drawer-open');side.inert=wasInert;}drawerButton.setAttribute('aria-expanded','false');scrim.hidden=true;if(focus&&drawerButton.offsetWidth)drawerButton.focus();};
 const drawerKey=e=>{if(e.key==='Escape'&&!scrim.hidden)shutDrawer(true);};
 const drawerNav=e=>{if(e.target.closest('.mobileMenuClose'))shutDrawer(true);else if(e.target.closest('[data-view],[data-section],a,.teamChatNav'))shutDrawer();};
 const onSection=e=>{if(e.detail!=='liveSupport')shutDrawer();};
 if(side){
  root.classList.add('ps-has-tablet-menu');side.classList.add('ps-tablet-nav');
  drawerButton.setAttribute('aria-controls',side.id);head.prepend(drawerButton);root.append(scrim);
  if(!side.querySelector('.mobileMenuClose')){sideClose=el('button','✕','ps-tablet-nav-close');sideClose.type='button';sideClose.setAttribute('aria-label',scrim.getAttribute('aria-label'));side.prepend(sideClose);sideClose.onclick=()=>shutDrawer(true);}
  const counts=()=>{
   const sum=[...side.querySelectorAll('[data-pending-count],.mpDrawerCount,.teamChatBadge')]
    .filter(n=>!n.hidden&&!n.closest('[hidden],[data-view=liveSupport]'))
    .reduce((total,n)=>total+(parseInt(n.dataset.pendingCount||n.textContent,10)||0),0);
   drawerCount.hidden=!sum;drawerCount.textContent=sum>99?'99+':String(sum);
  };
  watchCounts=new MutationObserver(counts);watchCounts.observe(side,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-pending-count','hidden']});counts();
  drawerButton.onclick=()=>{if(!tablet.matches)return;if(!scrim.hidden)return shutDrawer(true);wasInert=side.inert;side.inert=false;side.classList.add('ps-tablet-drawer-open');drawerButton.setAttribute('aria-expanded','true');scrim.hidden=false;(sideClose||side.querySelector('.mobileMenuClose'))?.focus();};
  scrim.onclick=()=>shutDrawer(true);side.addEventListener('click',drawerNav);document.addEventListener('keydown',drawerKey);window.addEventListener('admin-community-view',onSection);
 }
 const tabletText=(az,en)=>english&&tablet.matches?en:az;
 const englishFilters={all:'All',unread:'Unread',problems:'Problems'};
 const labelTablet=()=>{
  head.querySelector('h2').textContent=tabletText('Canlı dəstək','Live support');
  searchInput.placeholder=tabletText('Ad, e-poçt və ya sifariş №','Name, email or order number');
  searchInput.setAttribute('aria-label',searchInput.placeholder);
  empty.textContent=tabletText('💬 Söhbət seçin','💬 Select a conversation');
  if(english){queueFingerprint='';queueView();}
 };
 const onTablet=()=>{shutDrawer();labelTablet();};tablet.addEventListener('change',onTablet);
 const placeToolbar=()=>{if(mobile.matches)root.insertBefore(bar,hint);else head.insertBefore(bar,searchBox);};
 placeToolbar();mobile.addEventListener('change',placeToolbar);
 function rememberThread(id){
  const url=new URL(location.href);
  if(id)url.searchParams.set('supportThread',id);else url.searchParams.delete('supportThread');
  if(url.href!==location.href)history.replaceState(history.state,'',url);
 }
 let queuePosition=0;
 let fitFrame=0,unseenCustomers=0,forceLatest=false,unreadDivider=null;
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
 // The one place that knows the phone's keyboard is open: a field of the composer is focused and part of the screen is covered.
 function phoneTyping(){
  const field=document.activeElement,covered=Math.max(innerHeight,document.documentElement.clientHeight)-(viewport?.height??innerHeight);
  root.classList.toggle('ps-keyboard',phone.matches&&covered>100&&(viewport?.scale??1)<1.05&&!!field?.matches('.ps-compose :is(textarea,input)')&&detail.contains(field));
 }
 function fitChat(){
  phoneTyping();
  if(viewport?.height)layout.style.setProperty('--ps-visible-height',viewport.height+'px');
  layout.style.setProperty('--ps-visible-top',Math.max(0,viewport?.offsetTop||0)+'px');
 }
 const viewportChanged=()=>{const log=detail.querySelector('.ps-log'),top=log?.scrollTop,pinned=log?.dataset.pinned!=='0';fitChat();if(log){if(pinned)stickLatest();else log.scrollTop=top;updateJump(log);}};
 // Desktop: the desk fills the window below its own top edge; the page stops scrolling, only the lists do.
 const deskFit=()=>{const html=document.documentElement,visible=root.isConnected&&root.offsetParent!==null&&!mobile.matches,was=html.classList.contains('ps-desk-lock');html.classList.toggle('ps-desk-lock',visible);if(!visible)return;if(!was)scrollTo(0,0);const se=document.scrollingElement||html,top=root.getBoundingClientRect().top+se.scrollTop;
  // The desk is a flex column from its real top edge to the bottom of the window; lists take the rest.
  root.style.setProperty('--ps-desk-top',Math.max(0,Math.round(top))+'px');};
 const deskObserver=typeof ResizeObserver==='function'?new ResizeObserver(deskFit):null;deskObserver?.observe(document.documentElement);window.addEventListener('resize',deskFit);const deskTimer=setInterval(deskFit,800);deskFit();
 const fieldChanged=()=>requestAnimationFrame(()=>{if(alive)viewportChanged();});for(const name of ['focusin','focusout'])detail.addEventListener(name,fieldChanged);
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
  saveThread();
  threadRead?.abort();historyRead?.abort();threadRead=null;opening=false;
  if(selected)updateView(null);
  const log=detail.querySelector('.ps-log');
  if(admin&&selected&&log)chatPositions.set(selected,log.scrollTop);
  viewEpoch++;selected=null;thread=null;
  root.classList.remove('ps-chat-open');
  if(admin)root.insertBefore(status,mobile.matches?bar:hint);
  rememberThread(null);detail.replaceChildren(empty);
  if(!mobile.matches)markSelection();
  else if(admin){queueView();queue.scrollTop=queuePosition;queue.querySelector('[data-thread-id="'+CSS.escape(lastThread)+'"]')?.focus({preventScroll:true});}
 }
 let lastThread='';
 let threadRead=null,historyRead=null,opening=false;
 const recentThreads=new Map(),viewTab=crypto.randomUUID(),viewerMap=new Map();
 let viewTurn=0,viewerKey='',self=null,lastActivity=0,lastHeartbeat=0,reportedActivity=0,idleTimer,expiryTimer;
 function saveThread(){
  const input=detail.querySelector('textarea[data-thread-id]');
  if(input)drafts.set(input.dataset.threadId,input.value);
  if(!selected||!thread||thread.provisional)return;
  recentThreads.delete(selected);
  recentThreads.set(selected,{thread,messages:[...messages.values()].slice(-80),at:Date.now()});
  if(recentThreads.size>8)recentThreads.delete(recentThreads.keys().next().value);
 }
 const viewActive=()=>alive&&!document.hidden&&!root.closest('.hidden,[hidden]');
 const pushViewMs=20000;
 const pushVisible=()=>viewActive()&&document.hasFocus();
 let pendingPushActivity;
 function updateView(id,keepalive=false,idle=0,visible=pushVisible()){
  clearTimeout(pendingPushActivity);
  const turn=++viewTurn;
  if(id){if(!idle){lastActivity=Date.now();if(self)self={...self,since:lastActivity};}lastHeartbeat=Date.now();reportedActivity=lastActivity;armIdle();}
  else clearTimeout(idleTimer);
  paintViewers();
  void api('view',{tab:viewTab,turn,threadId:id,idle,pushVisible:visible},'',{keepalive}).then(result=>{
   if(!alive||turn!==viewTurn)return;
   viewerKey=result.viewerKey||viewerKey;
   if(id){const viewers=result.viewers?.[id]||[];viewerMap.set(id,viewers);self=viewers.find(v=>v.key===viewerKey)||self;}
   paintViewers();
  }).catch(()=>{});
 }
 function armIdle(){
  clearTimeout(idleTimer);
  idleTimer=setTimeout(paintViewers,Math.max(0,120000-(Date.now()-lastActivity)));
 }
 function recordActivity(){
  if(!selected||thread?.thread.status==='closed'||!pushVisible())return;
  const idle=Date.now()-lastActivity;
  lastActivity=Date.now();armIdle();
  const sinceReport=lastActivity-reportedActivity;
  if(idle>=pushViewMs||sinceReport>=1000){updateView(selected);return;}
  clearTimeout(pendingPushActivity);
  pendingPushActivity=setTimeout(()=>{
   if(selected&&pushVisible()&&thread?.thread.status!=='closed')updateView(selected,false,Math.max(1,Date.now()-lastActivity));
  },1000-sinceReport);
 }
 function leaseQuery(){
  const now=Date.now(),idle=now-lastActivity;
  if(!selected||!pushVisible()||thread?.thread.status==='closed'||idle>=120000||now-lastHeartbeat<60000)return '';
  lastHeartbeat=now;reportedActivity=lastActivity;
  return '&'+new URLSearchParams({viewTab,viewTurn,viewThread:selected,viewIdle:idle});
 }
 function viewersFor(id){
  const now=Date.now(),viewers=(viewerMap.get(id)||[]).filter(v=>v.key!==viewerKey&&v.until>now);
  if(id===selected&&self&&now-lastActivity<120000&&thread?.thread.status!=='closed')viewers.unshift(self);
  return viewers;
 }
 function viewerStack(id,heading=false){
  const viewers=viewersFor(id),stack=el('span',null,'ps-viewer-stack');
  if(heading&&viewers.length)stack.append(el('span','👁 baxır:','ps-viewer-label'));
  for(const v of viewers){
   const initials=v.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('az');
   const avatar=el('span',initials,'ps-viewer-avatar'+(v.key===viewerKey?' is-self':''));
   avatar.title=v.name+' · '+Math.max(0,Math.floor((Date.now()-v.since)/60000))+' dəq-dir baxır';
   avatar.setAttribute('aria-label',avatar.title);
   if(staffPhoto.test(v.avatar||'')){const image=el('img');image.src=v.avatar;image.alt='';image.onerror=()=>image.remove();avatar.append(image);}
   stack.append(avatar);
  }
  stack.hidden=!viewers.length;
  return stack;
 }
 function paintViewers(){
  clearTimeout(expiryTimer);
  const now=Date.now();
  let next=Infinity;
  for(const viewers of viewerMap.values())for(const viewer of viewers){
   if(viewer.key!==viewerKey&&viewer.until>now)next=Math.min(next,viewer.until,viewer.typingUntil>now?viewer.typingUntil:Infinity);
  }
  if(Number.isFinite(next))expiryTimer=setTimeout(paintViewers,next-now);
  for(const row of queue.querySelectorAll('[data-thread-id]')){
   const stack=row.querySelector('.ps-viewer-stack');stack?.replaceWith(viewerStack(row.dataset.threadId));
  }
  const header=detail.querySelector('.ps-viewer-heading'),warning=detail.querySelector('.ps-viewer-warning');
  if(!header||!warning||!selected)return;
  header.replaceChildren(viewerStack(selected,true));
  const others=viewersFor(selected).filter(v=>v.key!==viewerKey);
  const names=others.map(v=>v.name).join(', '),writing=others.filter(v=>v.typingUntil>Date.now()).map(v=>v.name).join(', ');
  warning.textContent=names?'⚠ '+names+' də bu söhbətdədir'+(writing?' · '+writing+' yazır…':''):'';
  warning.hidden=!names;
 }


 let search='',searchTimer=0,selected=null,thread=null,messages=new Map(),filter=filterLabels[initialFilter]?initialFilter:'all',audience='all',page=1,data={agents:[]},busy=false,loading=false,seqRead='',drafts=new Map(),sendKeys=new Map(),sendStates=new Map(),alive=true,viewEpoch=0,olderBusy=false,keepTop=false,loadedPrevious=new Set();
 const warning=el('button','','sc-send-banner');warning.type='button';warning.hidden=true;root.insertBefore(warning,layout);
 const sendPacket=p=>api('send',{threadId:p.threadId,clientId:p.id,body:p.body,claimOnSend:true,...p.payload},'',{keepalive:true});
 const outbox=supportOutbox({startReady:true,changed:()=>{
  if(!alive)return;
  const failures=[...outbox.items.values()].filter(p=>p.failed);
  warning.hidden=!failures.length;warning.textContent=failures.length+' mesaj göndərilmədi';
  for(const row of queue.querySelectorAll('[data-thread-id]'))paintSendIndicator(row,failures);
  if(selected&&thread)detailView();
 },exitSend:p=>{if(!p.payload)return false;void sendPacket(p).catch(()=>{});},
 transmit:async p=>{if(!p.payload){await p.claim();p.payload=await p.composer.payload(p.draft,b=>api('upload',{...b,threadId:p.threadId}));}const d=await sendPacket(p);if(d.acceptedClientId!==p.id&&!d.messages?.some(m=>m.sender==='staff'&&m.client_id===p.id))throw Error('Server cavabın saxlanmasını təsdiqləmədi.');return d;},accepted:async(p,d)=>{if(selected===p.threadId){thread={...thread,...d,revision:thread.revision};for(const m of d.messages||[])messages.set(m.id,m);}void load().catch(e=>say(e));}});
 warning.onclick=()=>{const item=[...outbox.items.values()].find(p=>p.failed);if(item)void open(item.threadId).then(()=>detail.querySelector('[data-retry="'+item.id+'"]')?.scrollIntoView({block:'nearest'})).catch(say);};
 // Who is typing now comes with the live event and ends by itself; the list is not read again for it.
 const writers=new Map(),typingWord=()=>english?'typing':'yazır';let writingTimer=0,bubble=null,typedHeader=null;
 const isWriting=id=>(writers.get(id)?.until||0)>Date.now();
 function typingChanged({id,ms,by}){
  if(!alive||!id)return;
  const left=Math.min(Math.max(Number(ms)||0,0),15000),until=Date.now()+left;
  if(by){
   const viewer=by!==viewerKey&&(viewerMap.get(id)||[]).find(v=>v.key===by);
   if(viewer){viewer.typingUntil=left?until:0;paintViewers();}
   return;
  }
  writers.delete(id);
  if(left)writers.set(id,{until,seen:data.threads?.find(t=>t.id===id)?.last_message_at});
  if(writers.size>300)writers.delete(writers.keys().next().value);
  // The dots stay a moment longer, so the new message takes their place without a jump.
  paintWriting(id===selected&&!left?2000:0);
 }
 function paintWriting(linger=0){
  if(!alive)return;
  clearTimeout(writingTimer);const now=Date.now();let next=Infinity;
  for(const [id,entry] of writers){if(entry.until<=now)writers.delete(id);else next=Math.min(next,entry.until);}
  if(Number.isFinite(next))writingTimer=setTimeout(paintWriting,next-now+20);
  for(const row of queue.querySelectorAll('[data-thread-id]'))paintWritingRow(row);
  typedHeader?.();bubble?.(linger);
 }
 function paintWritingRow(row){
  const on=isWriting(row.dataset.threadId),mark=row.querySelector('.ps-thread-typing');
  row.classList.toggle('is-typing',on);
  if(!on){mark?.remove();return;}
  if(mark)return;
  const node=el('span',typingWord(),'ps-thread-typing'),dots=el('span',null,'support-typing-dots');dots.setAttribute('aria-hidden','true');
  for(let i=0;i<3;i++)dots.append(el('i'));
  node.append(dots);row.querySelector('.ps-thread-preview')?.after(node);
 }
 function paintSendIndicator(row,failures=[...outbox.items.values()].filter(p=>p.failed)){
  const line=row.querySelector('.ps-thread-line');if(!line)return;
  const show=failures.some(p=>p.threadId===row.dataset.threadId),indicator=line.querySelector('.sc-send-indicator');
  if(show&&!indicator){const flag=el('span','⚠','sc-send-indicator');flag.title='Mesaj göndərilmədi';line.append(flag);}
  if(!show)indicator?.remove();
 }
 const btn=(label,fn,primary=false)=>{const b=el('button',label,primary?'ps-primary':'');b.type='button';b.onclick=()=>{if(!busy)void act(fn);};return b;};
 async function act(fn){if(busy)return;busy=true;status.textContent='';try{await fn();}catch(e){say(e);if([401,403].includes(e.status)){returnToQueue();messages.clear();recentThreads.clear();drafts.clear();chatPositions.clear();extraStates.clear();resumeQuickReplyDraft();sendKeys.clear();sendStates.clear();detail.replaceChildren();}}finally{busy=false;detail.querySelector('form')?.dispatchEvent(new Event('support-idle'));}}
 for(const [id,label]of Object.entries(filterLabels)){const b=btn(label,async()=>{if(selected)returnToQueue();filter=id;page=1;queue.scrollTop=0;await load();});b.dataset.supportFilter=id;filters.append(b);}
 searchInput.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const v=searchInput.value.trim();if(v===search)return;search=v;page=1;queue.scrollTop=0;if(selected)returnToQueue();void load().catch(e=>say(e));},300);});
 for(const [id,label] of Object.entries(audienceLabels)){const b=btn(label,async()=>{if(selected)returnToQueue();audience=id;audienceText.textContent='Filtr: '+label+' ▾';dropdown.open=false;page=1;await load();});b.dataset.supportAudience=id;filterMenu.append(b);}
 let queueFingerprint='',detailFingerprint='';
 function markSelection(){for(const row of queue.querySelectorAll('[data-thread-id]'))row.classList.toggle('is-selected',row.dataset.threadId===selected);}
 function queueView(){const fingerprint=JSON.stringify([data.threads,data.more,data.counts,mobile.matches?selected:null,filter,audience,page,search,staffSupportDay(new Date())]);if(fingerprint===queueFingerprint)return;queueFingerprint=fingerprint;const previousScroll=queue.scrollTop;
  const oldRows=new Map([...queue.querySelectorAll('[data-thread-id]')].map(row=>[row.dataset.threadId,row]));
  const nextRows=[];
  for(const b of filters.children){const key=b.dataset.supportFilter;b.setAttribute('aria-pressed',String(key===filter));b.replaceChildren(...(key==='problems'?[warningIcon()]:[]),tabletText(filterLabels[key],englishFilters[key]),el('span',data.counts?.[key]??0,'ps-tab-count'));}
  for(const b of filterMenu.children){const key=b.dataset.supportAudience;b.replaceChildren(audienceLabels[key],el('span',data.counts?.[key]??0));b.setAttribute('aria-pressed',String(key===audience));}
  hint.textContent=filter==='unread'?'Hələ oxunmamış mesajı olan söhbətlər.':filter==='problems'?'Problem bildirən və ya adminə yönləndirilən müştərilər. "✅ Həll olundu" basanda buradan çıxır.':'Bütün söhbətlər, ən yenisi üstdə.';
  let lastDay='';
  for(const t of data.threads||[]){
   const stamp=t.last_activity_at||t.last_message_at||t.updated_at,day=staffSupportDay(stamp);if(day&&lastDay!==day){nextRows.push(el('div',day,'ps-queue-day'));lastDay=day;}
   const version=JSON.stringify([t,selected===t.id,data.owner,data.actor]),old=oldRows.get(t.id);if(old?.mpVersion===version){nextRows.push(old);continue;}
   const b=el('button');b.type='button';b.onclick=()=>void open(t.id).catch(say);b.dataset.threadId=t.id;b.className='ps-thread'+(t.id===selected?' is-selected':'')+(t.problem||t.redirected?' is-problem':'')+(t.unread?' is-unread':'');
   const name=t.customer==='Qonaq'?'Qonaq · '+t.id.slice(0,8):t.customer;
   const time=el('small',stamp?new Date(stamp).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}):'','ps-thread-time');
   const notice=t.notice_body&&t.notice_at&&(!t.last_message_at||Date.parse(t.notice_at)>=Date.parse(t.last_message_at));
   const preview=el('span',t.last_message||'Yeni yazışma','ps-thread-preview');
   // A report shows what the customer wrote; everything after it is an ordinary last message.
   if(t.last_reaction)preview.textContent=reactionPreview(t.last_reaction,english);
   else if(!notice&&t.last_report)preview.textContent=(t.last_report.description||'Problem bildirişi')+(t.last_report.images?' · '+t.last_report.images+' şəkil':'');
   else if(notice||['bot','system'].includes(t.last_sender)){const plain=notice||/^Balans artırma · /.test(t.last_message||'');preview.classList.add(plain?'ps-thread-notice':'ps-thread-auto');preview.textContent=plain?(notice?t.notice_body:t.last_message).replace(/^🔔 */,''):'🤖 Avtomatik: '+(t.last_message||'');const read=notice?t.notice_read:t.last_read;const tick=el('i','✓✓','ps-list-tick'+(read?' is-read':''));tick.setAttribute('aria-label',read?'Oxundu':'Çatdırıldı');preview.prepend(tick,' ');}
   else if(t.last_sender==='staff'){const tick=el('i','✓✓','ps-list-tick'+(t.last_read?' is-read':''));tick.setAttribute('aria-label',t.last_read?'Oxundu':'Çatdırıldı');preview.prepend(tick,' ',el('span',(t.last_author_id===data.actor?'Siz':t.last_author_name||'Əməkdaş')+': ','ps-thread-who'));}
   const body=el('div',null,'ps-thread-body'),line=el('div',null,'ps-thread-line'),sub=el('div',null,'ps-thread-line');
   line.append(el('strong',name),viewerStack(t.id));sub.append(preview,time);
   if(t.unread){const count=el('b',t.unread,'ps-unread-count');count.setAttribute('aria-label',t.unread+' oxunmamış mesaj');sub.append(count);}
   body.append(line,sub);
   if(t.problem)body.append(el('small','⚠ '+t.problem.product+(t.problem.orderCode?' · №'+t.problem.orderCode:''),'ps-problem-badge'));
   b.append(listAvatar(name,t.listAvatarUrl||t.avatarUrl,t.online),body);
   if((scoped||t.redirected&&!data.owner)&&t.assigned_to&&t.assigned_to!==data.actor)b.disabled=true;
   if(admin)b.classList.add('ps-admin-thread');b.mpVersion=version;paintSendIndicator(b);paintWritingRow(b);nextRows.push(b);
  }
  if(!data.threads?.length)nextRows.push(el('p',search?tr('support.searchNone','Axtarışa uyğun yazışma tapılmadı.'):'Bu bölmədə yazışma yoxdur.'));const pager=el('div',null,'ps-actions ps-queue-pager'),prev=btn('Əvvəlki',async()=>{page--;await load();}),next=btn('Növbəti',async()=>{page++;await load();});prev.disabled=page<=1;next.disabled=!data.more;pager.append(prev,next);nextRows.push(pager);
  {const retained=new Set(nextRows);for(const child of [...queue.children])if(!retained.has(child))child.remove();let cursor=queue.firstElementChild;
   for(const row of nextRows){if(row===cursor)cursor=cursor.nextElementSibling;else queue.insertBefore(row,cursor);}}
  if(!mobile.matches||admin&&!root.classList.contains('ps-chat-open'))queue.scrollTop=previousScroll;
 }
 const canAutoOpen=()=>alive&&admin&&!document.hidden&&
  !detail.querySelector('.ps-compose textarea')?.value.trim()&&!composer?.state?.file&&!document.querySelector('dialog[open]');
 async function adminRequest(path,options){
  const session=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});
  if(!session.ok)throw Error('Admin sessiyası bitib.');
  const csrf=(await session.json()).csrfToken;
  const response=await fetch(path,{...options,credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}});
  const result=await response.json();
  if(!response.ok)throw Object.assign(Error(result.error||'Əvəzləmə açıla bilmədi.'),{status:response.status});
  return result;
 }
 async function openReportedProblem(threadId,data,report,trigger,automatic=false){
  if(report.assignment&&data.canViewOrderDetails&&report.state!=='expired'){
   if(automatic&&!canAutoOpen())return;
   try{
    const {openProblemStock}=await import('./problem-stock-admin.js?v=br-1a');
    // Only the owner changes accounts; everyone else reads what the order window already shows them.
    const owner=admin&&!window.MirpanelTeam;
    await openProblemStock({button:trigger,productName:report.title,translate:x=>x,
     report:{...report,code:report.orderCode,customer:data.customerName},
     binding:{...report.assignment,swap:owner?input=>adminRequest('/api/admin/payment-ready-stock',{method:'POST',body:JSON.stringify({assignedStock:input})}):null,
      readSaved:async()=>{
       const order=await api('order',null,'?'+new URLSearchParams({id:threadId,order:report.assignment.id})).catch(()=>null);
       const saved=new Map((order?.deliveries?.[0]?.fields||[]).map(field=>[field.label,field.value]));
       return {email:saved.get('E-poçt'),password:saved.get('Şifrə'),name:saved.get('Otaq adı'),pin:saved.get('Otaq kodu (PIN)'),at:order?.deliveries?.[0]?.at};
      }},
     resolveWorking:row=>api('problem-account-works',{threadId,assignmentId:row.assignmentId}),openDraft:openProblemDraft,onSent:load});return;
   }catch(error){say(error);}
  }
  if(!report.assignment&&data.canViewOrderDetails&&(admin||report.deliveryId&&!['expired','preparing'].includes(report.state))){
   try{
    const {openProblemStock}=await import('./problem-stock-admin.js?v=br-1a');
    if(automatic&&(!canAutoOpen()||!report.replacementSource))return;
    await openProblemStock({api:adminRequest,endpoint:'/api/admin/payment-ready-stock/problem',source:admin?report.replacementSource:null,button:trigger,
     ownerAnchor:admin?{orderId:report.orderId,deliveryId:report.deliveryId,productLineId:report.productLineId,productId:report.productId}:null,
     productName:report.title,translate:x=>x,deliveryId:report.deliveryId,report:{...report,code:report.orderCode,customer:data.customerName},
     readCurrent:(row,reveal)=>{
      const query=new URLSearchParams({problemDelivery:row.deliveryId,reveal:reveal?'1':'0'});
      return window.MirpanelTeam?.role==='staff'?adminRequest('/api/admin/payment-orders/'+encodeURIComponent(report.orderId)+'/delivered-accounts?'+query):
       api('order',null,'?'+new URLSearchParams({id:threadId,order:report.orderId,delivered:'1',...Object.fromEntries(query)}));
     },
     resolveWorking:row=>api('problem-account-works',{threadId,orderId:report.orderId,deliveryId:row.deliveryId}),
     refund:admin,openDraft:openProblemDraft,onSent:load});return;
   }catch(error){say(error);}
  }
  if(!automatic)showOrders(threadId,trigger,report.orderId);
 }
 let openingReport=false;
 async function openNewReport(event){
  if(openingReport||!canAutoOpen())return;
  openingReport=true;
  try{
   const data=await api('thread',null,'?id='+encodeURIComponent(event.thread_id));
   const report=data.messages.find(message=>message.id===event.id&&message.sender==='customer')?.problemPayload;
   if(report?.kind==='report'&&canAutoOpen())await openReportedProblem(event.thread_id,data,report,null,true);
  }finally{openingReport=false;}
 }
 // marks: which conversations changed; null means unknown, and then the open one is always read.
 let reloadQueued=false,queuedMarks=new Set(),rereadThread='';const loadWaiters=[];
 async function load(marks=null,after=null){
  if(!alive)return;
  if(loading){reloadQueued=true;queuedMarks=marks&&queuedMarks?new Set([...queuedMarks,...marks]):null;return;}
  loading=true;
  try{
   const asked=search,wanted=filter+':'+audience+':'+page;
   const d=await api('list',null,'?filter='+filter+'&audience='+audience+'&page='+page+(asked?'&search='+encodeURIComponent(asked):'')+(after===null?'':'&after='+after)+leaseQuery());
   if(!alive)return d;
   if(asked!==search||wanted!==filter+':'+audience+':'+page){reloadQueued=true;queuedMarks=null;return d;}
   data=d;viewerKey=d.viewerKey||viewerKey;
   // The message itself ends the typing state.
   for(const t of d.threads||[]){const entry=writers.get(t.id);if(entry&&t.last_sender==='customer'&&t.last_message_at!==entry.seen)writers.delete(t.id);}
   const entries=d.viewers||{};
   for(const item of d.threads||[])viewerMap.set(item.id,entries[item.id]||[]);
   queueView();paintViewers();paintReplyMail();
   // The running read may have been answered before this event: read once more when it ends.
   const changed=selected&&(!marks||marks.has(threadMark(selected)));
   if(changed&&(opening||threadRead))rereadThread=selected;
   else if(changed)void open(selected,false).catch(say);
   return d;
  }finally{loading=false;for(const done of loadWaiters.splice(0))done();if(reloadQueued&&alive){const next=queuedMarks;reloadQueued=false;queuedMarks=new Set();queueMicrotask(()=>void load(next).catch(say));}}
 }
 async function open(id,reset=true){
  if(reset){
   if(selected===id&&(opening||!thread?.provisional))return;
   saveThread();profile?.switchTo(id);historyRead?.abort();historyRead=new AbortController();
   if(admin&&!selected)queuePosition=queue.scrollTop;
   lastThread=id;selected=id;noticeMotion=createNoticeMotion();noticeWave=createNoticeWave();previousBalanceEvents.clear();
   if(!mobile.matches)rememberThread(id);
   const previous=recentThreads.get(id),cached=previous&&Date.now()-previous.at<120000?previous:null,listing=data.threads?.find(t=>t.id===id);
   thread={...(cached?.thread||{thread:{status:listing?.status,assigned_to:listing?.assigned_to},customerName:listing?.customer,
     customerAvatarUrl:listing?.listAvatarUrl||listing?.avatarUrl,customerPresence:{online:listing?.online}}),provisional:true,canReply:false};
   messages=new Map((cached?.messages||[]).map(m=>[m.id,m]));
   loadedPrevious.clear();seqRead='';unseenCustomers=0;detailFingerprint='';
   opening=true;
   detailView();markSelection();
   if(thread.thread.status!=='closed')updateView(id);
   else updateView(null);
  }
  const full=reset||thread?.provisional;
  threadRead?.abort();
  const controller=new AbortController(),turn=++viewEpoch,historyMore=thread?.more;
  threadRead=controller;rereadThread='';
  const active=()=>alive&&turn===viewEpoch&&selected===id&&!controller.signal.aborted;
  const fetchThread=query=>api('thread',null,'?id='+encodeURIComponent(id)+query,{signal:controller.signal});
  const revision=thread?.revision,from=[...messages.values()].reduce((n,m)=>BigInt(m.seq)<BigInt(n)?m.seq:n,'999999999999999999');
  try{
   let d=await fetchThread(full?'&overview=1':!messages.size?'':'&after='+[...messages.values()].reduce((n,m)=>BigInt(m.seq)>BigInt(n)?m.seq:n,'0')+(revision===undefined?'':'&revision='+revision+'&from='+from));
   if(!active())return;
   const changes=d.changes||[],nextRevision=d.revision,viewers=d.viewers;
   const loadedIds=new Set(messages.keys()),counting=!full&&detail.querySelector('.ps-log')?.dataset.pinned==='0';
   if(full)messages.clear();
   else{
    let count=0;
    while(d.more&&d.messages.length&&count++<20){
     for(const m of d.messages)messages.set(m.id,m);
     d=await fetchThread('&after='+d.messages.at(-1).seq);
     if(!active())return;
    }
    for(const m of [...d.messages,...changes])if(m.seq&&(!changes.includes(m)||messages.has(m.id)))messages.set(m.id,m);
    d.more=historyMore;d.revision=nextRevision;d.overview??=thread?.overview;d.orderEvents??=thread?.orderEvents;
    if(d.infoEvents&&d.orderEvents)d.orderEvents=[...d.orderEvents.filter(event=>event.kind!=='info'),...d.infoEvents];
    if(d.readOrderEvents?.length&&d.orderEvents){
     // 'id|time' is a card without its own row: a later event under the same id stays unread.
     const read=new Set(d.readOrderEvents),timed=new Map(d.readOrderEvents.filter(x=>x.includes('|')).map(x=>x.split('|')));
     d.orderEvents=d.orderEvents.map(event=>read.has(event.id)||Date.parse(timed.get(event.id))>=Date.parse(event.at)?{...event,customerRead:true}:event);
    }
   }
   thread=d;
   {const left=Date.parse(d.typingUntil)-Date.now();if(left>0&&!isWriting(id)){writers.set(id,{until:Date.now()+Math.min(left,15000),seen:data.threads?.find(t=>t.id===id)?.last_message_at});queueMicrotask(paintWriting);}}
   if(d.thread.status==='closed'&&full)updateView(null);
   if(viewers)viewerMap.set(id,viewers);
   for(const m of d.messages)messages.set(m.id,m);
   if(full){
    unreadDivider=null;
    const count=Number(data.threads?.find(t=>t.id===id)?.unread||0),customer=d.messages.filter(m=>m.sender==='customer');
    if(count&&customer.length)unreadDivider={id:customer[Math.max(0,customer.length-count)].id,count};
   }else{
    const arrived=[...messages.values()].filter(m=>m.sender==='customer'&&!loadedIds.has(m.id));
    if(arrived.length)unreadDivider={id:arrived[0].id,count:arrived.length};
   }
   if(counting)unseenCustomers+=[...messages.values()].filter(m=>m.sender==='customer'&&!loadedIds.has(m.id)).length;
   for(const m of messages.values()){
    if(m.sender==='customer')m.read=BigInt(m.seq)<=BigInt(thread.thread.staffReadSeq||0);
    if(['staff','system','bot'].includes(m.sender))m.read=BigInt(m.seq)<=BigInt(thread.thread.customerReadSeq||0);
   }
   const fingerprint=JSON.stringify([id,thread.thread,data.threads?.find(t=>t.id===id)?.assigned_to,thread.customerPresence?.online,thread.typingUntil,thread.aiFailure,thread.openProblem,thread.orderEvents,thread.balanceEvents,[...messages.values()]]);
   const editor=detail.querySelector('.mp-topup-inline');
   const editing=editor&&d.balanceEvents?.some(event=>event.id===editor.closest('[data-order-chat]')?.dataset.orderChat&&event.status==='reviewing'&&event.canDecide);
   if(!editing&&(full||(!detail.querySelector('.ps-more[open],.sc-message-menu:popover-open,.sc-link-picker:not([hidden])')&&fingerprint!==detailFingerprint)||!detail.querySelector('textarea'))){detailFingerprint=fingerprint;detailView();}
   outbox.acknowledge([...messages.values()],'staff');saveThread();paintViewers();paintReplyMail();await acknowledge();
  }catch(error){
   if(!active())return;
   if([401,403,404].includes(error.status)){thread=null;recentThreads.delete(id);returnToQueue();messages.clear();status.textContent='Bu söhbət artıq sizə açıq deyil.';return;}
   throw error;
  }finally{if(threadRead===controller){
   threadRead=null;opening=false;
   const again=alive&&rereadThread===id&&selected===id;rereadThread='';
   if(again)void open(id,false).catch(say);
  }}
 }
 // "E-poçtla xəbər ver": the server says what may be shown; the page only remembers a press that is under way.
 const mailPress=new Map();let mailSlot=null,mailRow=null;
 const mailTime=at=>new Date(at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'});
 function paintReplyMail(){
  const slot=mailSlot,row=mailRow;if(!row?.isConnected||slot.dataset.threadId!==selected||!thread)return;
  const id=selected,press=mailPress.get(id),online=thread.customerPresence?.online||data.threads?.find(t=>t.id===id)?.online,stored=thread.replyMail?.state;
  let state=press?.busy||stored==='sending'?'sending':stored;
  if(['ready','failed','sending'].includes(state)&&!press?.busy&&(online||thread.provisional))state=undefined;
  if(state==='ready'&&press?.failed)state='failed';
  const blocked=thread.replyMail?.reason==='complained'?'Müştəri məktubları spam sayıb':'Bu ünvana e-poçt çatmır',
   text={sent:'E-poçt göndərildi · '+(stored==='sent'?mailTime(thread.replyMail.at):''),blocked,uncertain:'E-poçtun getdiyi dəqiq deyil',failed:'Göndərilmədi, yenidən basın'}[state]||'',
   key=[state,text].join('|');
  if(slot.dataset.view===key)return;
  const focused=slot.contains(document.activeElement);slot.dataset.view=key;slot.dataset.state=state||'';slot.replaceChildren();if(!state)slot.remove();else if(slot.parentNode!==row)row.append(slot);
  row.classList.toggle('has-mail-note',['failed','blocked','uncertain'].includes(state));
  if(!state)return;
  const button=['ready','failed','sending'].includes(state);
  if(text){const note=el('span',null,'ps-mail-note');if(!button)note.append(smallIcon(state==='sent'?'m5 12.5 4.5 4.5L19 7.5':'M12 8v5m0 3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18'));note.append(el('span',text));note.title=text;
   if(state==='sent'){note.setAttribute('role','img');note.setAttribute('aria-label',text);}slot.append(note);}
  if(button){const b=el('button',null,'ps-mail-tell');b.type='button';b.disabled=state==='sending';b.title='E-poçtla xəbər ver';b.setAttribute('aria-label',state==='sending'?'Göndərilir…':'E-poçtla xəbər ver');
   b.append(smallIcon('M3.5 6h17v12.5h-17zM4 6.5l8 6.5 8-6.5'),el('span',state==='sending'?'Göndərilir…':'E-poçtla xəbər ver'));b.onclick=()=>void tellByMail(id);slot.append(b);if(focused&&!b.disabled)b.focus({preventScroll:true});}
 }
 async function tellByMail(id){
  if(mailPress.get(id)?.busy)return;
  mailPress.set(id,{busy:true});paintReplyMail();
  let failed=false,answer=null;
  try{answer=(await api('notify-email',{threadId:id})).replyMail;failed=answer?.state==='failed';}
  // Refused: nothing was sent. No answer at all: the conversation itself is asked what happened.
  catch(e){if(e.status&&e.status!==409)failed=true;else if(e.status===409&&selected===id)say(e);}
  if(answer&&selected===id&&thread)thread.replyMail=answer;
  if(!answer&&selected===id)await open(id,false).catch(()=>{});
  if(failed)mailPress.set(id,{failed:true});else mailPress.delete(id);
  paintReplyMail();
 }
 async function openProblemDraft(id,text){
  await open(id);
  const composer=detail.querySelector('textarea');
  if(!composer||composer.dataset.threadId!==id)return;
  drafts.set(id,text);composer.value=text;sendKeys.delete(id);sendStates.delete(id);
  composer.form?.dispatchEvent(new Event('support-idle'));
  composer.focus({preventScroll:true});void load().catch(say);
 }
 async function acknowledge(){if(document.hidden||!selected||thread?.provisional||!messages.size||root.closest('.hidden')||document.querySelector('dialog[open]'))return;const log=detail.querySelector('.ps-log'),rect=log?.getBoundingClientRect();if(!rect||rect.height<=0||rect.bottom<=0||rect.top>=innerHeight||log.scrollHeight-log.scrollTop-log.clientHeight>60)return;const max=Math.max(...[...messages.values()].map(x=>Number(x.seq))),key=selected+':'+max;if(key===seqRead)return;const id=selected;await api('read',{threadId:id,seq:String(max)});if(id===selected)seqRead=key;}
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
  openSupportOrders({api,threadId,orderId,admin, name:thread.customerName||tr('chat.customer','Müştəri'),trigger,valid:()=>alive&&selected===threadId,detailAllowed:thread.canViewOrderDetails!==false});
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
  if(profile&&thread.customerId&&thread.canViewOrders!==false)item('👤','Müştəri profili','Ad, ID, balans və qeydiyyat tarixi',()=>profile.show(threadId,toggle,thread.customerPresence));
  if(thread.thread.status!=='closed'&&(data.owner||thread.canReply)){
   let redirecting=false;
   item('↪','Adminə yönləndir','Söhbət adminə keçir, müştəriyə bildiriş gedir',async()=>{
    if(redirecting)return;redirecting=true;
    try{const response=await api('redirect-owner',{threadId,requestId:crypto.randomUUID()});if(!response?.ok&&!response?.redirected)throw Error('Yönləndirmə təsdiqlənmədi.');}catch(error){say(error);return;}finally{redirecting=false;}
    returnToQueue();filter='problems';page=1;await load();status.textContent='Söhbət adminə yönləndirildi';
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
  const old=detail.querySelector('.ps-compose textarea'),sameThread=old?.dataset.threadId===selected,focused=old&&sameThread&&document.activeElement===old,selection=focused?[old.selectionStart,old.selectionEnd]:null;if(old?.dataset.threadId)drafts.set(old.dataset.threadId,old.value);const logOld=detail.querySelector('.ps-log'),near=forceLatest||!keepTop&&(!sameThread||!logOld||logOld.dataset.pinned!=='0'&&nearBottom(logOld)),scrollTop=logOld?.scrollTop||0,fromBottom=logOld?logOld.scrollHeight-logOld.scrollTop:0,prepended=keepTop;keepTop=false;forceLatest=false;
  const editor=detail.querySelector('.mp-topup-inline');
  if(sameThread&&editor&&thread.balanceEvents?.some(e=>e.id===editor.closest('[data-order-chat]')?.dataset.orderChat&&e.status==='reviewing'&&e.canDecide))return;
  const menuFocused=admin&&sameThread&&document.activeElement?.matches(".ps-more summary");
  const previousForm=sameThread?old.closest('form'):null;
  const retainedForm=previousForm?.dataset.provisional!=='true'&&previousForm?.contains(document.activeElement)?previousForm:null;
  root.classList.add('ps-chat-open');fitChat();
  if(retainedForm){for(const child of [...detail.children])if(child!==retainedForm)child.remove();}
  else detail.replaceChildren();
  const append=node=>detail.insertBefore(node,retainedForm);
  const title=el('header',null,'ps-chat-title'),back=btn('←',async()=>returnToQueue(true));
  const first=el('div',null,'ps-staff-heading'),tools=el('div',null,'ps-title-strip'),id=selected;
  back.className='ps-back';back.setAttribute('aria-label',tr('chat.back','Söhbət siyahısına qayıt'));
  const listing=data.threads?.find(t=>t.id===id),details=thread.thread;
  const name=thread.customerName||listing?.customer||tr('chat.customer','Müştəri');
  const photo=listAvatar(name,thread.customerAvatarUrl,thread.customerPresence?.online),heading=el('h3'),person=el('div',null,'ps-staff-person');
  const identity=el('span',name);identity.dataset.i18nSkip='';heading.append(identity);
  const presence=thread.customerPresence;
  const viewerHeading=el('span',null,'ps-viewer-heading');heading.append(viewerHeading);
  const presenceText=presence?.online?'● Onlayn':presence?.seenAt?Math.max(1,Math.floor((Date.now()-Date.parse(presence.seenAt))/60000))+' dəq əvvəl':'Oflayn',presenceLine=el('small');
  typedHeader=()=>{const on=isWriting(id);if(on&&presenceLine.classList.contains('is-typing'))return;presenceLine.textContent=on?typingWord():presenceText;presenceLine.className='ps-presence'+(on?' is-online is-typing':presence?.online?' is-online':'');};
  typedHeader();person.append(heading,presenceLine);
  const assignee=details.assigned_to??listing?.assigned_to;
  const assigned=details.assigned===true||!!assignee;
  const mine=assigned&&(assignee&&data.actor?assignee===data.actor:thread.canReply===true);
  const closed=details.status==='closed',badgeState=closed?'closed':mine?'mine':assigned?'other':'waiting';
  const agent=details.operatorName||(listing?.assignee&&listing.assignee!=='—'?listing.assignee:data.agents?.find(x=>x.id===assignee)?.name);
  const badgeLabel=assigned&&agent?'Operator: '+agent:closed?'Bitib':assigned?'Operator təyin olunub':'Gözləyir';
  const badge=el('small',badgeLabel,'ps-chat-state');badge.dataset.state=badgeState;
  const canOrders=!!thread.customerId&&thread.canViewOrders!==false;
  const canEnd=!closed&&(!scoped&&!window.MirpanelTeam||mine);
  first.append(back,photo,person,badge,adminThreadMenu(id,canOrders,canEnd));
  profile?.switchTo(thread.customerId?id:null);
  if(profile&&canOrders){const customer=btn(name,()=>profile.show(id,customer,presence));customer.className='ps-profile-trigger';customer.dataset.i18nSkip='';identity.replaceWith(customer);}
  if(assist&&assist.threadId!==selected){assist.box.remove();assist=null;}
  if(thread.openProblem||thread.redirected||listing?.redirected){
   if(canOrders&&thread.openProblem){const problem=btn('Problemli hesab',()=>showOrders(id,problem,thread.openProblem.order_id));problem.classList.add('ps-problem-open');problem.prepend(warningIcon());tools.append(problem);}
   const done=btn('✅ Həll olundu',async()=>{await api('send',{threadId:id,problemAction:'resolve'});await load();});
   done.classList.add('ps-problem-done');done.disabled=!mine&&!(data.owner&&(thread.redirected||listing?.redirected));tools.append(done);
  }
  title.append(first,tools);append(title);
  const viewerWarning=el('div',null,'ps-viewer-warning');viewerWarning.hidden=true;append(viewerWarning);paintViewers();
  const mail=el('div',null,'ps-mail');mail.dataset.threadId=id;mail.setAttribute('aria-live','polite');mailSlot=mail;
  if(canOrders||thread.overview){
   const summary=el('div',null,'ps-chat-overview'),{balanceCents,orderCount,registeredAt}=thread.overview||{};
   const age=registeredAt?Math.max(0,Math.floor((Date.now()-Date.parse(registeredAt))/86400000)):null;
   summary.setAttribute('aria-label','Söhbət məlumatları');
   const wallet=profile&&canOrders?btn('',()=>profile.showBalance(id,wallet,name)):el('span');
   wallet.setAttribute('aria-label','Balans');wallet.append(smallIcon('M4 7l12-3v3M3 7h18v13H3zM15 11h6v5h-6z'),el('b',(Number(balanceCents||0)/100).toFixed(2).replace('.',',')+' ₼'));
   const orders=btn('',()=>showOrders(id,orders));orders.className='ps-orders-open';
   orders.setAttribute('aria-label',orderCount==null?'Sifarişləri aç':orderCount+' sifariş');orders.append(smallIcon('M5 8h14v13H5zM9 8V6a3 3 0 0 1 6 0v2'),el('b',orderCount??'—'),el('span','sifariş','ps-overview-label'));
   const customer=el('span');customer.append(smallIcon('M4 6h16v15H4zM8 3v5m8-5v5M4 11h16'),el('b',age===null?'—':age>=30?Math.floor(age/30)+' ay':age+' gün'),el('span','müştəri','ps-overview-label'));
   summary.append(wallet,orders,customer);mailRow=summary;append(summary);
  }else if(thread.customerId){const summary=el('div',null,'ps-chat-overview is-mail-only');mailRow=summary;append(summary);}
  paintReplyMail();
  if(admin)append(status);
  if(menuFocused)title.querySelector('.ps-more summary')?.focus({preventScroll:true});
  const log=el('div',null,'ps-log');log.setAttribute('role','log');log.setAttribute('aria-live','polite');const older=async()=>{if(olderBusy||thread.provisional)return;const signal=historyRead?.signal;olderBusy=true;try{if(thread.more){const first=Math.min(...[...messages.values()].filter(x=>!x.previousThread).map(x=>Number(x.seq))),d=await api('thread',null,'?id='+id+'&before='+first,{signal});if(id!==selected||signal?.aborted)return;for(const m of d.messages)messages.set(m.id,m);thread.more=d.more;}
   else{const prev=(thread.previousThreads||[]).find(p=>!loadedPrevious.has(p.id));if(!prev)return;loadedPrevious.add(prev.id);const d=await api('thread',null,'?id='+prev.id,{signal});if(id!==selected||signal?.aborted)return;for(const m of d.messages)messages.set(m.id,{...m,previousThread:prev.id,prevAt:prev.created_at});for(const event of d.balanceEvents||[])previousBalanceEvents.set(event.id,event);}
   keepTop=true;detailView();}catch{}finally{olderBusy=false;}};
  const hasOlder=thread.more||(thread.previousThreads||[]).some(p=>!loadedPrevious.has(p.id));
  if(hasOlder)log.append(btn(thread.more?tr('chat.olderMessages','Əvvəlki mesajlar'):tr('chat.olderChat','Əvvəlki yazışma'),older));
  log.addEventListener('scroll',()=>{if(log.scrollTop<80&&hasOlder)void older();});
  const jump=async messageId=>{const signal=historyRead?.signal;for(let i=0;i<30&&id===selected&&!signal?.aborted;i++){const n=[...detail.querySelectorAll('[data-message-id],[data-order-chat]')].find(x=>(x.dataset.messageId===messageId||x.dataset.orderChat===messageId));if(n){n.scrollIntoView({block:'center'});highlightSupportMessage(n);return;}if(!thread.more||thread.provisional)return;const first=Math.min(...[...messages.values()].map(x=>Number(x.seq))),d=await api('thread',null,'?id='+id+'&before='+first,{signal});if(id!==selected||signal?.aborted)return;for(const m of d.messages)messages.set(m.id,m);thread.more=d.more;detailView();}};
  const balanceEvents=[...(thread.balanceEvents||[]),...previousBalanceEvents.values()],markerIds=new Set(balanceEvents.map(e=>e.topupId));
  const ordered=[...messages.values()].filter(m=>!markerIds.has(m.id)).sort((a,b)=>Number(a.seq)-Number(b.seq));let lastPrev=null,dayLabel='';const events=[...(thread.orderEvents||[]),...balanceEvents].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const animate=thread.provisional?new Set():noticeMotion(events);
  const wave=noticeWave(events);
  const divider=stamp=>{const day=staffSupportDay(stamp);if(day&&day!==dayLabel){dayLabel=day;log.append(el('div',day,'ps-message-day'));}};
  const appendEvent=event=>{divider(event.at);log.append(orderChatCard(event,{admin:true,english,animate:animate.has(event.id),wave:wave(event),customerName:name,...(admin&&!window.MirpanelTeam?{topupAction:input=>api('topup',input),onEditorClose:()=>{if(id===selected)detailView();},onDecision:async()=>{const fresh=await api('thread',null,'?id='+id+'&overview=1');if(id===selected){thread.overview=fresh.overview;await open(id,false);}await load();}}:{}),reply:m=>composer.reply(m),...(!admin&&canOrders?{openOrder:(orderId,trigger)=>showOrders(id,trigger,orderId)}:{})}));};
  const deliveredIds=new Set(ordered.filter(m=>m.sender==='staff').map(m=>m.client_id));
  const pendingMessages=[...outbox.items.values()].filter(p=>p.threadId===selected&&!deliveredIds.has(p.id));
  const pendingKey=p=>p?.author?.team_author_id;
  const lastMessage=ordered.at(-1),joinsPending=!!pendingKey(pendingMessages[0])&&operatorKey(lastMessage)===pendingKey(pendingMessages[0])&&!lastMessage?.previousThread&&!events.some(e=>Date.parse(e.at)>Date.parse(lastMessage.created_at));
  let eventIndex=0;
  for(const [i,m] of ordered.entries()){
   while(eventIndex<events.length&&Date.parse(events[eventIndex].at)<=Date.parse(m.created_at))appendEvent(events[eventIndex++]);
   divider(m.created_at);
   if(m.id===unreadDivider?.id)log.append(el('div','── '+unreadDivider.count+(english?(unreadDivider.count===1?' new message':' new messages'):' yeni mesaj')+' ──','ps-tablet-unread-divider'));
   if(m.previousThread!==lastPrev){if(m.previousThread)log.append(el('div',tr('chat.olderChat','Əvvəlki yazışma')+' · '+supportDate(m.prevAt),'ps-previous-divider'));else if(lastPrev)log.append(el('div',tr('chat.currentChat','Cari yazışma'),'ps-previous-divider'));lastPrev=m.previousThread;}
   const prev=ordered[i-1],next=ordered[i+1],key=operatorKey(m);
   const contiguous=(left,right)=>left&&right&&left.previousThread===right.previousThread&&!events.some(e=>Date.parse(e.at)>Date.parse(left.created_at)&&Date.parse(e.at)<=Date.parse(right.created_at));
   const grouped=key?operatorKey(prev)===key&&contiguous(prev,m):!!prev&&prev.sender===m.sender&&prev.name===m.name;
   const row=supportMessage(m.sender==='customer'?{...m,name:m.name||name,avatarUrl:m.avatarUrl||thread.customerAvatarUrl}:m,{rowNode:typing.take(m,selected),problemOrder:thread.canViewOrders?(report,trigger)=>openReportedProblem(selected,thread,report,trigger):null,grouped,linkCatalog:()=>api('linkcatalog'),staffLink:canOrders?(key,trigger)=>{
    if(id!==selected)return;
    if(key==='orders')showOrders(id,trigger);
    else if(thread.customerId)profile?.show(id,trigger,thread.customerPresence);
   }:null,own:m.sender==='staff',className:'ps-message is-'+m.sender,reply:m=>composer.reply(m),download:id=>api('file',null,'?id='+selected+'&fileId='+id),mediaUrl:mediaBase&&(id=>mediaBase+'file?raw=1&id='+encodeURIComponent(selected)+'&fileId='+encodeURIComponent(id)),jump,menu:{staff:true,allow:true,edit:m=>composer.edit(m),error:s=>status.textContent=s,mutate:async(messageAction,m,extra)=>{const threadId=selected;await api('send',{threadId,messageId:m.id,messageAction,...extra});await load();}}});
   if(m.sender==='bot'&&!m.supportNotice){
    const author=row.querySelector('.sc-author');if(author)author.textContent='MirPanel AI';
    const mark=el('img');mark.src='/community-assets/mirpanel-ai-logo.svg';mark.width=mark.height=26;mark.alt='';row.prepend(mark);
   }
   if(key)decorateOperator(row,m,!grouped,next?(operatorKey(next)!==key||!contiguous(m,next)):!joinsPending);
   if(m.sender==='bot')row.querySelector('.sc-author')?.replaceChildren(tr('chat.assistantName','MirPanel köməkçisi'));
   if(m.sender==='system'&&!row.classList.contains('sc-system-notice')&&!row.querySelector('.ps-system-name'))row.prepend(el('strong',tr('chat.assistantName','MirPanel köməkçisi'),'ps-system-name'));
   log.append(row);
  }
  while(eventIndex<events.length)appendEvent(events[eventIndex++]);
  const wrap=el('div',null,'ps-log-wrap'),counter=el('b'),latest=btn('↓',()=>{
   unseenCustomers=0;updateJump(log);log.scrollTo({top:log.scrollHeight,behavior:'smooth'});
  });
  latest.className='ps-jump-latest';latest.setAttribute('aria-label','Son mesaja keç');latest.append(counter);wrap.append(log,latest);append(wrap);
  const lastSeq=BigInt(lastMessage?.seq||0);
  bubble=(linger=0)=>{
   if(selected!==id||!log.isConnected&&log.parentNode==null)return;
   const until=isWriting(id)?writers.get(id).until:linger&&log.querySelector('.support-typing-bubble')?Date.now()+linger:0,bottom=nearBottom(log);
   if(!until&&linger===0&&log.querySelector('.support-typing-bubble.is-leaving'))return;
   typing.show(log,until?new Date(until).toISOString():null,{threadId:id,after:lastSeq,sender:'customer',name,className:'ps-message is-customer',dotsOnly:true});
   log.querySelector('.support-typing-bubble')?.classList.toggle('is-leaving',!!linger);
   if(bottom&&until)log.scrollTop=log.scrollHeight;
  };
  bubble();
  log.addEventListener('load',()=>{if(log.dataset.pinned!=='0')log.scrollTop=log.scrollHeight;updateJump(log);},true);
  // Only a scroll upwards leaves the latest message; a picture that grows below it does not.
  let lastTop=0;
  log.addEventListener('scroll',()=>{
   if(nearBottom(log))log.dataset.pinned='1';else if(log.dataset.pinned!=='1'||log.scrollTop<lastTop-1)log.dataset.pinned='0';else log.scrollTop=log.scrollHeight;
   lastTop=log.scrollTop;updateJump(log);if(nearBottom(log))void acknowledge();
  });
  const restorePosition=()=>{
   // Opening a conversation always lands on its latest message.
   if(!sameThread&&chatPositions.has(selected)){
    log.scrollTop=chatPositions.get(selected);chatPositions.delete(selected);
    log.dataset.pinned=log.scrollHeight-log.scrollTop-log.clientHeight<60?'1':'0';
   }else if(!sameThread||near)log.scrollTop=log.scrollHeight;
   else log.scrollTop=prepended?log.scrollHeight-fromBottom:scrollTop;
   log.dataset.pinned=nearBottom(log)?'1':'0';lastTop=log.scrollTop;updateJump(log);
  };
  const renderPending=()=>{for(const [i,p] of pendingMessages.entries()){
   const key=pendingKey(p),grouped=!!key&&(i?pendingKey(pendingMessages[i-1])===key:joinsPending);
   const row=supportPendingMessage(p,'staff','ps-message is-staff',id=>outbox.retry(id));
   row.classList.toggle('sc-grouped',grouped);
   log.append(decorateOperator(row,p.author||{},!grouped,!key||pendingKey(pendingMessages[i+1])!==key));
  }};
  if(retainedForm){renderPending();restorePosition();retainedForm.dispatchEvent(new Event('support-idle'));return;}
  const form=el('form',null,'ps-compose'),text=el('textarea');form.dataset.provisional=String(!!thread.provisional);text.setAttribute('aria-label',tr('chat.agentReply','Əməkdaş cavabı'));text.maxLength=2000;text.placeholder=tr('chat.write','Cavabınızı yazın…');text.value=drafts.get(selected)||'';
  const send=el('button',tr('chat.send','Cavabı göndər'),'ps-primary'),sendState=el('span',sendStates.get(selected)||(thread.needsClaim?tr('chat.claimOnSend','Göndərəndə söhbət sizə keçəcək'):thread.canReply===false?tr('chat.replyUnavailable','Bu söhbət bağlıdır və ya başqa əməkdaşdadır.'):''));sendState.setAttribute('role','status');sendState.className='ps-send-state';send.type='submit';send.setAttribute('aria-label',tr('chat.send','Cavabı göndər'));form.append(text,send,sendState);detail.append(form);
  send.addEventListener('pointerdown',event=>{if(event.button===0)event.preventDefault();});
  if(!extraStates.has(selected))extraStates.set(selected,{});const composerId=selected,claimKeys=new Map();
  const composerThreadData=thread;const claimIfNeeded=async()=>{if(composerThreadData.thread.assigned)return;if(!claimKeys.has(composerId))claimKeys.set(composerId,crypto.randomUUID());await api('claim',{threadId:composerId,requestId:claimKeys.get(composerId)});composerThreadData.thread.assigned=true;composerThreadData.needsClaim=false;};
  composer=supportComposer(form,text,{state:extraStates.get(selected),linkCatalog:()=>api('linkcatalog'),download:id=>api('file',null,'?id='+encodeURIComponent(selected)+'&fileId='+encodeURIComponent(id)),upload:async b=>{await claimIfNeeded();return api('upload',{...b,threadId:composerId});},error:m=>{if(aborted(m))return;sendState.textContent=m;status.textContent=m;},changed:()=>{sendKeys.delete(composerId);syncSend();},templates:async o=>(await window.MirpanelSupportTemplates?.(o))||[],quickStrip:true,problemTemplate:{text:'Problem formu',icon:'wrench',body:'Salam, hansı məhsulla bağlı kömək edək?'},inviteTemplate:{text:'Bildiriş dəvəti',icon:'bell',body:supportNotifyInvite}});const currentComposer=composer;
  text.addEventListener('focus',()=>{form.classList.add('ps-writing');if(mobile.matches&&nearBottom(log))stickLatest();});
  text.addEventListener('blur',()=>form.classList.remove('ps-writing'));
  function syncSend(){send.disabled=!!currentComposer.state.preparing||(currentComposer.state.edit?(busy||!text.value.trim()):(thread.canReply===false||thread.thread.status==='closed'||(!text.value.trim()&&!currentComposer.state.file&&!currentComposer.state.links?.length)));}
  form.addEventListener('support-idle',syncSend);text.oninput=()=>{recordActivity();if(!thread.provisional)reportTyping(composerId,!!text.value.trim());drafts.set(composerId,text.value);sendKeys.delete(composerId);sendStates.delete(composerId);syncSend();};syncSend();
  renderPending();
  form.onsubmit=async e=>{
   e.preventDefault();if(send.disabled)return;
   const body=text.value.trim(),draft={...currentComposer.state};
   if(draft.preparing)return;
   if(draft.edit){
    send.disabled=true;
    try{await api('send',{threadId:composerId,messageAction:'edit',messageId:draft.edit.id,body});currentComposer.cancelEdit();drafts.set(composerId,text.value);await load();}
    catch(error){say(error);}finally{syncSend();}
    return;
   }
   if(!body&&!draft.file&&!draft.links?.length)return;
   reportTyping(composerId,false);
   text.value='';text.style.height='';forceLatest=true;drafts.set(composerId,'');currentComposer.clear();text.focus({preventScroll:true});
   const files=draft.files?.length?draft.files:[{}];
   for(const [index,file] of files.entries())outbox.enqueue({body:index===0?body:'',draft:{...draft,...file,...(index===0?{}:{links:[]})},threadId:composerId,payload:file.file||draft.problemPrompt?undefined:{...(index===0&&draft.links?.length?{links:draft.links.map(x=>({type:x.type,id:x.id}))}:{}),...(draft.reply?{[draft.reply.order?'orderEventId':'replyTo']:draft.reply.id}:{}),...(draft.attachmentId?{attachmentId:draft.attachmentId}:{})},claim:claimIfNeeded,composer:currentComposer,author:thread?.me});
  };
  text.dataset.threadId=selected;
  if(focused){text.focus({preventScroll:true});text.setSelectionRange(...selection);}
  restorePosition();
 }
 // A hidden window keeps its notifications (the summary poll) and reads the list once it is shown again.
 const showing=()=>alive&&!document.hidden&&!busy&&!root.closest('.hidden,[hidden]');
 const lost=e=>{say(e,'Bağlantı: ');if([401,403].includes(e.status)){returnToQueue();messages.clear();recentThreads.clear();queue.replaceChildren();}};
 const resume=event=>{if(showing())void load(event?.type==='mirpanel:support-update'?event.detail:null).catch(lost);};
 // On a live event the visible desk reads its list and the notifications together; null: read them separately.
 // A refused read is the poll's own error: it must not close a window with unsaved text (HM-1).
 const readNotices=async(after,marks)=>{if(!showing())return null;
  // A list read under way is waited for; a second, separate read of the notifications would double the requests.
  if(loading)await new Promise(done=>loadWaiters.push(done));
  if(!showing()||loading)return null;return await load(marks,after)||null;};
 deskNotices=readNotices;deskTyping=typingChanged;
 const draftKey='mirpanel.support.staff-update:'+location.pathname;
 const updated=supportUpdateBanner(layout,{hasPending:()=>outbox.items.size||[...extraStates.values()].some(state=>state.file||state.preparing),saveDraft:()=>{
  const input=detail.querySelector('textarea[data-thread-id]');
  if(input)drafts.set(input.dataset.threadId,input.value);
  try{sessionStorage.setItem(draftKey,JSON.stringify({selected,drafts:[...drafts]}));}catch{}
 }});
 const request=api;
 api=async(...args)=>{const result=await request(...args);updated(result.supportChatVersion);return result;};
 const stopFallback=visiblePoll(()=>{if(!window.mirpanelSupportStreamReady||!admin&&selected)resume();});window.addEventListener('online',resume);window.addEventListener('focus',resume);window.addEventListener('mirpanel:support-update',resume);document.addEventListener('visibilitychange',resume);
 // Order changes do not necessarily emit a support-message event.
 const stopOrderPoll=admin?visiblePoll(()=>{if(selected&&window.mirpanelSupportStreamReady)resume();}):()=>{};
 const dismissMenu=e=>{const menu=detail.querySelector('.ps-more[open]');if(menu&&!menu.contains(e.target))menu.open=false;};
 if(admin)document.addEventListener('pointerdown',dismissMenu);
 const visibility=()=>{
  if(!selected||thread?.thread.status==='closed')return;
  const idle=Date.now()-lastActivity;
  if(pushVisible())updateView(selected,false,Math.max(1,idle));
  else updateView(selected,true,Math.max(1,idle));
 };
 window.addEventListener('focus',visibility);
 window.addEventListener('blur',visibility);
 const dismissPushView=()=>{if(selected&&thread?.thread.status!=='closed')updateView(selected,true,Math.max(1,Date.now()-lastActivity),false);};
 window.addEventListener('pagehide',dismissPushView);
 const panelChanged=event=>{if(event.detail!=='liveSupport'&&selected){profile?.close();updateView(null,true);}else if(selected&&!document.hidden&&thread?.thread.status!=='closed')updateView(selected);};
 for(const event of ['pointerdown','keydown','touchstart','scroll'])root.addEventListener(event,recordActivity,{passive:true,capture:true});
 document.addEventListener('visibilitychange',visibility);window.addEventListener('admin-community-view',panelChanged);
 const stopTablet=()=>{shutDrawer();watchCounts?.disconnect();sideClose?.remove();side?.removeEventListener('click',drawerNav);document.removeEventListener('keydown',drawerKey);window.removeEventListener('admin-community-view',onSection);tablet.removeEventListener('change',onTablet);};
 const stop=()=>{if(!alive)return;stopTablet();if(selected)updateView(null,true);threadRead?.abort();historyRead?.abort();clearTimeout(idleTimer);clearTimeout(expiryTimer);recentThreads.clear();viewerMap.clear();
  document.removeEventListener('visibilitychange',visibility);window.removeEventListener('focus',visibility);window.removeEventListener('blur',visibility);window.removeEventListener('pagehide',dismissPushView);window.removeEventListener('admin-community-view',panelChanged);
  for(const event of ['pointerdown','keydown','touchstart','scroll'])root.removeEventListener(event,recordActivity,true);
  clearTimeout(writingTimer);if(deskTyping===typingChanged)deskTyping=null;profile?.destroy();mobile.removeEventListener('change',placeToolbar);clearInterval(deskTimer);deskObserver?.disconnect();window.removeEventListener('resize',deskFit);document.documentElement.classList.remove('ps-desk-lock');cancelAnimationFrame(fitFrame);viewport?.removeEventListener('resize',viewportChanged);viewport?.removeEventListener('scroll',viewportChanged);window.removeEventListener('resize',viewportChanged);if(admin)document.removeEventListener('pointerdown',dismissMenu);alive=false;if(deskNotices===readNotices)deskNotices=null;window.removeEventListener('beforeunload',warnExit);outbox.clear();stopOrderPoll();stopFallback();viewEpoch++;drafts.clear();extraStates.clear();sendKeys.clear();sendStates.clear();messages.clear();window.removeEventListener('online',resume);window.removeEventListener('focus',resume);window.removeEventListener('mirpanel:support-update',resume);document.removeEventListener('visibilitychange',resume);};
 const warnExit=e=>{
  if(!outbox.items.size)return;
  outbox.flush();
  e.preventDefault();e.returnValue='';
 };
 window.addEventListener('beforeunload',warnExit);
 window.addEventListener('pagehide',()=>{outbox.flush();stop();},{once:true});window.addEventListener('mirpanel:admin-logout',()=>{stop();rememberThread(null);root.replaceChildren();delete root.dataset.supportDesk;},{once:true});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 window.addEventListener('mirpanel:support-modal-closed',()=>void acknowledge().catch(()=>{}));
 window.addEventListener('scroll',()=>{void acknowledge().catch(()=>{});},{passive:true});
 if(english)labelTablet();
 let resumeDraft=null;
 try{resumeDraft=JSON.parse(sessionStorage.getItem(draftKey));sessionStorage.removeItem(draftKey);}catch{}
 const saved=resumeDraft?.selected||new URLSearchParams(location.search).get('supportThread');
 void load().then(async()=>{if(alive&&!viewEpoch&&(resumeDraft||!mobile.matches)&&/^[a-f0-9-]{36}$/i.test(saved||''))try{
  await open(saved);
  if(resumeDraft&&selected===saved&&!thread?.provisional){
   for(const [id,text] of resumeDraft.drafts)drafts.set(id,text);
   const input=detail.querySelector('textarea[data-thread-id]');
   if(input&&input.dataset.threadId===saved){input.value=drafts.get(saved)||'';input.dispatchEvent(new Event('input'));}
  }
 }catch(e){if([403,404].includes(e.status))rememberThread(null);else throw e;}}).catch(e=>{say(e);});
 return {refresh:load,openNewReport,leave:()=>{if(selected)returnToQueue();},destroy(){stop();delete root.dataset.supportDesk;},async openThread(id,draft){if(draft)return openProblemDraft(id,draft);filter='all';search='';searchInput.value='';page=1;await open(id);void load().catch(say);detail.scrollIntoView({block:'nearest'});await acknowledge();}};
}
let deskNotices=null,deskTyping=null;
export function supportSummaryPolling({api,container,link,onThread,onProblem,publicStaff=false}){
 const button=el('button'),test=el('button','Səsi sına'),status=el('span','','ps-sound-status'),note=el('small','Panel səsləri aktivdirsə, brauzer icazə verdikdə arxa planda da xəbərdarlıq gəlir.');container.append(link,button,test,status,note);container.classList.add('ps-notifications');const notifier=createSupportNotifier(button,status,test);let busy=false,stopped=false,lastUnread=null;
 const alerts=el('div',null,'ps-alerts'),shown=new Set();alerts.setAttribute('aria-live','polite');
 // The panel moves this bar into a closed menu, so the cards live on the page itself.
 document.body.append(alerts);
 // Newest first. Only the front card is live; the ones behind show that more is waiting.
 let held=false;
 const stack=[],seller=()=>window.MirpanelTeam?.role==='seller';
 function lay(){
  stack.forEach((card,i)=>{card.style.zIndex=String(20-i);card.style.setProperty('--ps-alert-depth',String(Math.min(i,3)));card.classList.toggle('is-behind',i>0);card.inert=i>0;
   card.querySelector('.ps-alert-more').textContent=!i&&stack.length>1?(seller()?'and '+(stack.length-1)+' more':'və daha '+(stack.length-1)+' mesaj'):'';});
  alerts.style.setProperty('--ps-alert-height',(stack[0]?.offsetHeight||0)+'px');
 }
 function dismiss(card,to=''){
  const at=stack.indexOf(card);if(at<0)return;stack.splice(at,1);card.classList.remove('is-dragging');card.classList.add('is-leaving');card.style.transform=to;card.inert=true;
  setTimeout(()=>card.remove(),matchMedia('(prefers-reduced-motion:reduce)').matches?0:260);lay();
 }
 function show(event){if(!event.thread_id||shown.has(event.id))return;shown.add(event.id);
  // Opening the problem window must never cost the customer's notification card.
  if(event.problem_report&&!document.hidden)try{onProblem?.(event);}catch(error){console.error('SUPPORT_PROBLEM_OPEN',error?.name);}
  const name=(event.notice_name!=='Qonaq'&&event.notice_name)||event.customer||'Yeni müştəri mesajı',code=event.notice_order_code||event.open_problem;
  const b=el('div',null,'ps-alert is-entering'),body=el('div',null,'ps-alert-body'),head=el('div',null,'ps-alert-head'),open=el('button',name,'ps-alert-open');open.type='button';b.dataset.supportThread=event.thread_id;
  const time=el('time',event.created_at?new Date(event.created_at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):'');
  head.append(open,time);body.append(head,linkify(el('span',null,'ps-alert-text'),event.report_text||event.body||'Yeni mesaj'));
  if(event.open_problem||event.problem_report){b.classList.add('is-problem');const tag=el('em',null,'ps-alert-problem');tag.append(warningIcon(),el('span',[event.notice_product||'Problem',code?'№'+code:''].filter(Boolean).join(' · ')));body.append(tag);}
  body.append(el('small','','ps-alert-more'));
  const hide=el('button',null,'ps-alert-close');hide.type='button';hide.append(smallIcon('m6 6 12 12M18 6 6 18'));hide.setAttribute('aria-label',seller()?'Close notification':'Bildirişi bağla');hide.onclick=e=>{e.stopPropagation();dismiss(b);};
  b.append(listAvatar(name),body,hide);
  // Five seconds; a hidden tab, an open window, the mouse over the card or a finger on it stops the clock.
  let left=5000,start=null,dx=0,dy=0,moved=false;
  const timer=setInterval(()=>{if(!stack.includes(b)){clearInterval(timer);return;}if(held||stack[0]?.matches(':hover')||document.hidden||document.querySelector('dialog[open]')||stack[0]?.contains(document.activeElement))return;if((left-=250)<=0){clearInterval(timer);dismiss(b);}},250);
  b.onpointerdown=e=>{if(e.button||e.target.closest('.ps-alert-close,a'))return;start=[e.clientX,e.clientY];held=true;dx=dy=0;moved=false;};
  b.onpointermove=e=>{if(!start)return;const x=e.clientX-start[0],y=e.clientY-start[1];if(!moved&&Math.hypot(x,y)<8)return;
   if(!moved){moved=true;b.classList.add('is-dragging');try{b.setPointerCapture(e.pointerId);}catch{}}
   if(Math.abs(x)>Math.abs(y)){dx=Math.max(0,x);dy=0;}else{dy=Math.min(0,y);dx=0;}b.style.transform='translate('+dx+'px,'+dy+'px)';b.style.opacity=String(1-Math.min(.6,dx/420-dy/160));};
  b.onpointerup=b.onpointercancel=()=>{if(!start)return;start=null;held=false;b.classList.remove('is-dragging');b.style.opacity='';if(dx>80)dismiss(b,'translateX(115%)');else if(dy<-32)dismiss(b,'translateY(-130%)');else b.style.transform='';};
  // The click that ends a drag is not a press.
  b.onclick=e=>{if(moved){moved=false;return;}if(e.target.closest('a'))return;if(onThread)onThread(event.thread_id);else{location.assign('/canli-destek?thread='+encodeURIComponent(event.thread_id));}dismiss(b);};
  alerts.append(b);stack.unshift(b);while(stack.length>20)dismiss(stack.at(-1));lay();requestAnimationFrame(()=>b.classList.remove('is-entering'));}
 let pollQueued=false,dirty=false,marks=new Set();
 const changedThread=data=>{let mark;try{mark=JSON.parse(data).t;}catch{}if(!mark)marks=null;else marks?.add(mark);};
 async function poll(change){if(stopped)return;if(busy){if(change===true)pollQueued=true;return;}busy=true;try{let pages=0,d;do{const before=notifier.cursor;const seen=marks,changed=dirty&&seen?.size?seen:null;marks=new Set();let listed=false;try{d=dirty&&before!==null&&deskNotices?await deskNotices(before,changed):null;listed=!!d;d??=await api('summary',null,before!==null?'?after='+before:'');}catch(error){marks=null;throw error;}container.hidden=false;link.textContent='Canlı dəstək'+(Number(d.unread)>0?' · '+d.unread:'');for(const n of document.querySelectorAll('[data-view="liveSupport"]'))n.dataset.unread=String(d.unread);const fresh=(d.events||[]).length>0||lastUnread!==d.unread;lastUnread=d.unread;if(before!==null)for(const event of d.events||[])if(BigInt(event.seq)>BigInt(before))show(event);await notifier.update(d);if(listed)dirty=false;else if(fresh||dirty){dirty=false;window.dispatchEvent(new CustomEvent('mirpanel:support-update',{detail:changed}));};}while(d.moreEvents&&++pages<20&&!stopped);}catch(e){notifier.disconnect();if([401,403].includes(e.status)){container.hidden=true;alerts.replaceChildren();notifier.stop();stopped=true;}}finally{busy=false;if(pollQueued&&!stopped){pollQueued=false;queueMicrotask(poll);}}}
 const feed=supportLiveFeed(publicStaff||location.pathname==='/canli-destek'?'/api/community/support/staff/events':'/api/admin/community/support/events',async()=>{window.mirpanelSupportStreamReady=true;dirty=true;await poll(true);},{minGap:1000,onChange:changedThread,onTyping:event=>deskTyping?.(event)});
 const stopFallback=visiblePoll(()=>{window.mirpanelSupportStreamReady=feed.ready;if(!feed.ready)return poll();});
 const stopSafety=visiblePoll(()=>{if(feed.ready)return poll();},{interval:30000});
 const wake=()=>{if(!document.hidden)void poll();};
 const openNotice=e=>{if(!e.detail)return;if(onThread)onThread(e.detail);else location.assign('/canli-destek?thread='+encodeURIComponent(e.detail));};
 window.addEventListener('mirpanel:open-support-notice',openNotice);
 const stop=()=>{stopped=true;feed.stop();notifier.stop();stopFallback();stopSafety();container.remove();alerts.remove();window.mirpanelSupportStreamReady=false;
  window.removeEventListener('mirpanel:open-support-notice',openNotice);
  window.removeEventListener('pagehide',stop);window.removeEventListener('mirpanel:admin-logout',stop);window.removeEventListener('online',poll);window.removeEventListener('focus',poll);document.removeEventListener('visibilitychange',wake);};
 void poll();
 window.addEventListener('pagehide',stop,{once:true});window.addEventListener('mirpanel:admin-logout',stop,{once:true});
 window.addEventListener('online',poll);window.addEventListener('focus',poll);document.addEventListener('visibilitychange',wake);
 return stop;
}
const root=document.querySelector('#privateSupportStaff');if(root){
 const api=async(action,body,query='',{signal,keepalive=false}={})=>{const c=new AbortController(),timer=setTimeout(()=>c.abort(),action==='upload'?60000:12000);try{const r=await fetch('/api/community/support/staff/'+action+query,{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([c.signal,signal]):c.signal,keepalive,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Yükləmə alınmadı.'),{status:r.status});return d;}finally{clearTimeout(timer);}};
 await import('./team-i18n.js?v=ss-1').catch(()=>{});
 const bar=el('aside'),link=el('a','Canlı dəstək');link.href='/canli-destek';root.before(bar);const desk=mountSupportDesk(root,{api});supportSummaryPolling({api,container:bar,link,onThread:id=>void desk.openThread(id).catch(()=>{})});const requested=new URLSearchParams(location.search).get('thread');if(/^[a-f0-9-]{36}$/i.test(requested||''))void desk.openThread(requested).catch(()=>{});
}
