import {openProblemForm} from './support-problem-ui.js?v=ss-1';
import {supportLiveFeed} from './support-live-client.js?v=ds-1';
import {supportComposer,supportMessage,messageMenu,supportPendingMessage,highlightSupportMessage,supportUpdateBanner} from './support-chat-ui.js?v=ss-1';
import {staffSupportAfterHours,staffSupportDay,supportProblemConfirmation} from './support-staff-display.js?v=ss-1';
import {supportOutbox} from './support-outbox.js?v=support-send-p-1';
import {customerNotifications} from './support-customer-notify.js?v=ss-1';
import {orderChatCard,orderChatFeed,readChatBell,createNoticeMotion,createNoticeWave} from './order-chat-cards.js?v=ss-1';
import {receiptVisible,createReadQueue} from './support-read-receipts.js?v=pl-1';
import {playCheckoutSound} from '/checkout-sounds.js?v=bell-939-1';
import {mountSupportFaq} from './support-faq-ui.js?v=ms-1';
import {typingBubble,typingReporter} from './support-typing.js?v=ss-1';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};

// Presence for the team chat header: a light POST every 30 s while this page is open and visible.
// The server records only signed-in customers and writes at most every 20 s; nothing is shown to other customers.
let presenceTimer=0;
export function supportPresenceHeartbeat(){
 if(presenceTimer||window.__mirpanelPresence)return;const ping=()=>{if(document.visibilityState!=='visible')return;fetch('/api/community/support/ping',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:'{}',keepalive:true}).catch(()=>{});};
 ping();presenceTimer=setInterval(ping,60000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')ping();});
}
export function mountPrivateSupport(host){
 if(host.dataset.privateSupport)return;host.dataset.privateSupport='true';supportPresenceHeartbeat();if(!document.querySelector('link[data-customer-chat-style]')){const css=el('link');css.rel='stylesheet';css.href='/community-assets/customer-chat.css?v=ss-1';css.dataset.customerChatStyle='';document.head.append(css);}
 const panel=host.querySelector('#aiSupportPanel'),toggle=host.querySelector('#aiSupportToggle'),area=panel.querySelector('.support-messages');area.replaceChildren();
 const readOnly=()=>!!window.MirpanelPreview;
 // A request card is answered by the customer alone, in no kind of "as the customer" view (as order-info-request.js).
 const answerLocked=()=>readOnly()||!!(window.MirpanelManagement||window.MirpanelStorefrontView||document.querySelector('meta[name="customer-view-mode"]'));
 const list=el('div',null,'support-private-log'),topics=el('div',null,'support-private-topics'),state=el('p','','support-private-status'),form=el('form',null,'support-private-compose'),text=el('textarea'),send=el('button','Göndər'),handoff=el('button','Operatorla danış','support-private-handoff'),badge=el('span','','support-private-unread'),older=el('button','Əvvəlki mesajlar');
 list.setAttribute('role','log');list.setAttribute('aria-live','polite');state.setAttribute('role','status');text.setAttribute('aria-label','Dəstək mesajınız');text.placeholder='Mesajınızı yazın';text.maxLength=2000;text.rows=1;send.type='submit';send.setAttribute('aria-label','Mesajı göndər');handoff.type='button';badge.hidden=true;older.type='button';older.hidden=true;toggle.append(badge);
 topics.addEventListener('wheel',e=>{if(Math.abs(e.deltaX)>Math.abs(e.deltaY)||!e.deltaY)return;const next=Math.max(0,Math.min(topics.scrollWidth-topics.clientWidth,topics.scrollLeft+e.deltaY));if(next!==topics.scrollLeft){e.preventDefault();topics.scrollLeft=next;}},{passive:false});
 const typing=typingBubble(),reportTyping=typingReporter(call);
 let optimisticTyping=null;
 const aiEnabled=()=>data.config?.aiEnabled===true;
 const waiting=el('div',null,'support-waiting');
 waiting.append(el('span','Operator gözlənilir'));waiting.hidden=true;
 panel.insertBefore(waiting,panel.querySelector('.support-operator'));
 const awayHint=el('p','Mesajınızı yazın — növbədə qalacaq','support-queue-hint');awayHint.hidden=true;
 panel.insertBefore(awayHint,panel.querySelector('.support-operator'));
 text.addEventListener('input',()=>reportTyping(data.thread?.id,!!text.value.trim()));
 const history=el('select');history.setAttribute('aria-label','Əvvəlki dəstək müraciətləri');history.hidden=true;area.append(history,older,list);form.append(text,send);panel.insertBefore(state,panel.querySelector('.support-operator'));panel.insertBefore(form,panel.querySelector('.support-operator'));panel.insertBefore(topics,form);
 let data={thread:null,messages:[]},messages=new Map(),pending=new Map(),opened=toggle.getAttribute('aria-expanded')==='true',busy=false,reading=false,timer,epoch=0,life=new AbortController(),stopped=false,startTask,jumpToLatest=false,chosenThread='';
 const faq=mountSupportFaq(area,topics,handoff,{
  askAI:()=>text.focus({preventScroll:true}),
  send:body=>{if(readOnly())return;if(data.authenticated!==true){guestGate(true);return;}faq.showConversation();queue(body);},
  write:()=>{if(readOnly())return;if(data.authenticated!==true){guestGate(true);return;}text.focus({preventScroll:true});},
  load:()=>call('faq'),
  handoff:(body,choice)=>{
   if(readOnly())return false;
   if(data.authenticated!==true){guestGate(true);return false;}
   queue(body,{handoff:true,faqHandoff:choice});return true;
  }
 });
 const cacheKey='mirpanel.support.view.v1',accountId=profile=>profile?.user_id??profile?.id??null;
 let account=accountId(window.mirpanelAccountProfile),guestView=null,restoring=false,placed=false,position=null;
 const viewKey=()=>account?'account:'+account:guestView?'guest:'+guestView:null;
 const extras=supportComposer(form,text,{download:id=>call('file',null,'?id='+data.thread.id+'&fileId='+id),upload:async b=>{await start();return call('upload',{...b,threadId:data.thread.id});},error:m=>state.textContent=m,changed:()=>{syncSend();saveView();}});
 const warning=el('button','','sc-send-banner');warning.type='button';warning.hidden=true;area.before(warning);
 warning.onclick=()=>list.querySelector('[data-retry]')?.scrollIntoView({block:'nearest'});
 const sendPacket=p=>call('send',{threadId:p.threadId,clientId:p.id,body:p.body,...p.extra,...p.payload},'',{keepalive:true});
 const outbox=supportOutbox({startReady:true,strictOrder:true,exitSend:p=>{if(!p.threadId||!p.payload)return false;void sendPacket(p).catch(()=>{});},changed:()=>{
  if(stopped)return;
  const n=[...outbox.items.values()].filter(p=>p.failed).length;
  warning.hidden=!n;warning.textContent=n+' mesaj göndərilmədi';render();
 },transmit:async p=>{p.threadId||=await start();if(!p.payload)p.payload=await extras.payload(p.draft,b=>call('upload',{...b,threadId:p.threadId}));const d=await sendPacket(p);if(d.acceptedClientId!==p.id&&!d.messages?.some(m=>m.sender==='customer'&&m.client_id===p.id))throw Error('Server mesajın saxlanmasını təsdiqləmədi.');return d;},accepted:async(p,d)=>{void playCheckoutSound('chat-sent',p.id);if(data.thread?.id===p.threadId){absorb({...d,revision:data.revision});state.textContent='';void mark();}}});pending=outbox.items;
 const updated=supportUpdateBanner(area,{hasPending:()=>outbox.items.size||extras.state.file||extras.state.preparing,saveDraft:()=>{
  saveView();
  try{sessionStorage.setItem('mp-support-reopen','update');}catch{}
 }});
 window.MirpanelChatStale=()=>{if(stopped||!updated.stale()||!viewKey()&&text.value.trim())return false;saveView();if(toggle.getAttribute('aria-expanded')==='true')try{sessionStorage.setItem('mp-support-reopen','update');}catch{}return true;};
 // Customer-only controls; the shared staff composer retains its existing icons.
 const svg=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
 // File on the left, text, emoji on its own on the right, then the paper plane.
 {const bar=form.querySelector('.sc-bar'),attach=form.querySelector('.sc-attach'),emoji=form.querySelector('.sc-emoji-button');bar?.prepend(attach);text.after(emoji);send.innerHTML=svg('M20.5 3.5 10.5 13.5M20.5 3.5l-6.3 17-3.7-7-7-3.7Z');}

 // Guests cannot write (owner decision, server answers 401 SUPPORT_LOGIN_REQUIRED). Same-site return path only.
 const gate=el('div',null,'support-guest-gate');gate.hidden=true;gate.setAttribute('role','region');gate.setAttribute('aria-label','Canlı dəstək girişi');
 {const icon=el('span',null,'support-guest-icon');icon.setAttribute('aria-hidden','true');icon.innerHTML=svg('M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.2A8 8 0 1 1 20 11.5ZM8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01');
  const here=location.pathname+location.search,next=/^\/(?!\/)[^\s\\]*$/.test(here)?here:'/';
  const go=mode=>{const a=el('a',mode==='login'?'Daxil ol':'Qeydiyyatdan keç','support-guest-'+mode);a.href='/hesab?mode='+mode+'&next='+encodeURIComponent(next);a.onclick=()=>{try{sessionStorage.setItem('mp-support-reopen','1');}catch{}};return a;};
  const back=el('button','← Əsas menyu','support-guest-back');back.type='button';back.onclick=()=>{guestGate(false);faq.reset();};
  gate.append(icon,el('h3','Canlı Dəstəyə Xoş Gəlmisiniz'),el('p','Canlı dəstək xidmətimizə daxil olmaq üçün hesabınıza giriş etməli və ya qeydiyyatdan keçməlisiniz.'),go('login'),go('signup'),back);}
 area.parentNode.insertBefore(gate,area);
 const guestGate=on=>{gate.hidden=!on;panel.classList.toggle('is-guest-gate',on);};
 const login=document.createElement('div');login.className='support-login-required';login.hidden=true;login.append(document.createTextNode('Yazışmaya davam etmək üçün daxil olun və ya qeydiyyatdan keçin. '));const link=document.createElement('a');link.href='/hesab';link.textContent='Daxil ol / Qeydiyyat';login.append(link);panel.insertBefore(login,form);
 const requested=new URLSearchParams(location.search).get('support');if(/^[a-f0-9-]{36}$/i.test(requested||'')){chosenThread=requested;link.href='/hesab?next='+encodeURIComponent('/?support='+requested);}
 const paymentReference=new URLSearchParams(location.search).get('paymentReference'),paymentHelp=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(paymentReference||'');
 if(paymentHelp&&!text.value){text.value='Ödəniş üzrə kömək lazımdır. Əməliyyat istinadı: '+paymentReference;syncSend();}
 // An order's "Operatora yaz" only types the order number; the customer writes and sends the message.
 const takeDraft=()=>{const note=window.MirpanelSupportDraft;if(typeof note!=='string'||!note||readOnly()||data.authenticated!==true)return;delete window.MirpanelSupportDraft;if(!text.value.includes(note.trim())){text.value=text.value.trim()?text.value.trimEnd()+'\n'+note:note;syncSend();}if(opened)requestAnimationFrame(()=>{text.focus({preventScroll:true});text.setSelectionRange(text.value.length,text.value.length);});};
 window.addEventListener('mirpanel:support-draft',takeDraft);
 const cardParam=new URLSearchParams(location.search).get('chatCard');let wantedCard=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cardParam||'')?cardParam.toLowerCase()+':info':null;
 const previewNote=el('p','Müştəri kimi baxış · çat yalnız oxumaq üçündür.','support-private-status');previewNote.hidden=!readOnly();panel.insertBefore(previewNote,form);
 const notifications=customerNotifications(host,{call,start,getData:()=>data,needLogin:()=>guestGate(true),askQuestion:question=>{
  if(readOnly())return;
  if(data.authenticated!==true){guestGate(true);return;}
  faq.showConversation();queue(question);
 },openHelp:()=>faq.openHelp(),open:()=>{if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();}});
 const cardStyles=el('link');cardStyles.rel='stylesheet';cardStyles.href='/community-assets/order-chat-cards.css?v=ss-1';document.head.append(cardStyles);
 let orderCards=[],motionAccount=null,motionThread=null,orderMotion=createNoticeMotion(),balanceMotion=createNoticeMotion(),firstOrderFeed=true;
 let noticeWave=createNoticeWave();
 // Cards with a form keep their node while nothing about them changed, so a half-written answer survives new messages.
 const infoNodes=new Map(),shownInfo=new Set();let infoKnown,seekInfo=false;
 const infoNode=event=>{
  const key=JSON.stringify([event.state,event.answered,event.note,event.resetLink,event.image,event.lines,event.orderCode,event.at,event.changedAt,answerLocked()]),old=infoNodes.get(event.id);
  if(old?.key===key)return old.node;
  const node=orderChatCard(event,{send:answerLocked()?null:sendInfo});infoNodes.set(event.id,{key,node});return node;
 };
 const answered=()=>({state:'sent',answered:true,note:undefined,resetLink:undefined,customerRead:true});
 async function sendInfo(event,values){
  let r,d={};
  try{r=await fetch('/api/payments/my-orders/'+encodeURIComponent(event.orderId)+'/info-request',{method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:event.requestId,...(event.productLineId?{productLineId:event.productLineId}:{}),...values})});d=await r.json().catch(()=>({}));}
  catch{orderFeed.refresh();throw Error('Bağlantı alınmadı. Yenidən cəhd edin.');}
  if(!r.ok){if(r.status===409)orderFeed.refresh();throw Error(d.error||'Göndərilmədi. Yenidən cəhd edin.');}
  orderFeed.patch(event.id,answered());
  // The answered card is shorter: its green title stays in sight.
  {const top=infoNodes.get(event.id)?.node.getBoundingClientRect().top-area.getBoundingClientRect().top;if(chatVisible()&&top<8){area.scrollTop+=top-8;recordScroll();}}
  window.dispatchEvent(new CustomEvent('mirpanel:order-info-sent',{detail:{requestId:event.requestId,orderId:event.orderId,from:'chat'}}));
  orderFeed.refresh();
 }
 window.addEventListener('mirpanel:order-info-sent',e=>{if(e.detail?.from==='chat'||!e.detail?.requestId)return;orderFeed.patch(e.detail.requestId+':info',answered());orderFeed.refresh();});
 // Opening the chat shows the unanswered card once, wherever its day is.
 function showInfo(){
  if(!seekInfo||!chatVisible())return;
  const waiting=orderCards.filter(card=>card.kind==='info'&&card.state==='waiting'&&card.customerRead!==true&&!shownInfo.has(card.id));
  const target=orderCards.find(card=>card.id===wantedCard)||waiting.at(-1),node=target&&infoNodes.get(target.id)?.node;
  if(!node?.isConnected)return;
  seekInfo=false;wantedCard=null;shownInfo.add(target.id);
  const box=node.getBoundingClientRect(),root=area.getBoundingClientRect();
  area.scrollTop+=box.top-root.top-Math.max(8,(root.height-box.height)/2);position={top:area.scrollTop,bottom:scroll()};
 }
 for(const type of ['wheel','touchmove','keydown'])area.addEventListener(type,()=>{seekInfo=false;},{passive:true});
 const orderHistory=el('button','Əvvəlki sifariş bildirişləri');orderHistory.type='button';orderHistory.hidden=true;area.insertBefore(orderHistory,list);
 const orderFeed=orderChatFeed({
  account:()=>account,
  active:()=>data.authenticated===true&&!window.MirpanelPreview&&!window.MirpanelManagement,
  changed:(cards,nextPage,history)=>{
   orderCards=cards;firstOrderFeed=history;orderHistory.hidden=nextPage==null;render();saveView();
   // The badge counts these cards too; without an open conversation nothing else would ask for the new number.
   const known=JSON.stringify(cards.filter(card=>card.kind==='info').map(card=>[card.id,card.state]));
   if(known!==infoKnown){const first=infoKnown===undefined;infoKnown=known;if(!first||known!=='[]')void refresh();}
  },
  present:event=>{
   if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();
   const showTime=()=>{const node=[...list.querySelectorAll('[data-order-chat]')].find(n=>n.dataset.orderChat===event.id);if(node&&toggle.getAttribute('aria-expanded')==='true'){node.dataset.chatRevealed='';node.scrollIntoView({block:'nearest'});}};
   if(!position||position.bottom)requestAnimationFrame(showTime);void playCheckoutSound('order-'+event.kind,event.orderCode);window.dispatchEvent(new Event('mirpanel:notification-refresh'));
  }
 });
 orderHistory.onclick=()=>orderFeed.older();
 const fresh=el('button','Yeni mesaj ↓','sc-new');fresh.type='button';fresh.hidden=true;panel.insertBefore(fresh,topics);fresh.onclick=()=>{area.scrollTop=area.scrollHeight;fresh.hidden=true;void mark();};
 async function jump(id){for(let i=0;i<30;i++){const n=[...list.children].find(x=>(x.dataset.messageId===id||x.dataset.orderChat===id));if(n){n.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});n.tabIndex=-1;n.focus({preventScroll:true});highlightSupportMessage(n);return;}if(!data.more)break;await older.onclick();}state.textContent='İlkin mesaj yüklənmədi. Əvvəlki mesajları yenidən açın.';}
 const scroll=()=>area.scrollHeight-area.scrollTop-area.clientHeight<60;
 async function call(action,body,params='',{keepalive=false}={}){
  const controller=new AbortController(),abort=()=>controller.abort();if(!keepalive)life.signal.addEventListener('abort',abort,{once:true});const timeout=setTimeout(abort,action==='upload'?60000:12000);
  try{const r=await fetch('/api/community/support/'+action+(params?params+'&':'?')+'typedLinks=1',{credentials:'same-origin',cache:'no-store',signal:controller.signal,keepalive,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json();updated(r.headers.get('X-MirPanel-Chat-Version')||d.supportChatVersion);if(!r.ok)throw Object.assign(Error(d.error||'Bağlantı alınmadı.'),{status:r.status});return d;}catch(e){if(e.name==='AbortError')throw Error('Cavab gecikir. Mesajı eyni açarla yenidən sınaya bilərsiniz.');throw e;}finally{clearTimeout(timeout);life.signal.removeEventListener('abort',abort);}
 }
 function syncSend(){send.disabled=readOnly()||!!extras.state.preparing||!text.value.trim()&&!extras.state.file;}
 function saveView(){
  const owner=viewKey();
  if(restoring||!owner||(account?data.accountId!==account:data.guestView!==guestView)||window.MirpanelPreview||window.MirpanelManagement)return;
  try{sessionStorage.setItem(cacheKey,JSON.stringify({owner,data:{...data,messages:[]},messages:[...messages.values()],
   order:orderFeed.snapshot(),position,draft:text.value,reply:extras.state.reply&&{id:extras.state.reply.id,body:extras.state.reply.body,order:extras.state.reply.order,card:extras.state.reply.card}}));}catch{}
 }
 function restoreView(threadId,{update=false}={}){
  if(!viewKey()||!update&&(requested||productRequestThread||paymentHelp)||window.MirpanelPreview||window.MirpanelManagement)return;
  try{
   const cached=JSON.parse(sessionStorage.getItem(cacheKey));
   if(cached?.owner!==viewKey()||(threadId||update&&requested)&&(threadId||requested)!==cached.data?.thread?.id)return;
   restoring=true;
   data=cached.data;chosenThread=data.thread?.id||'';messages=new Map(cached.messages.map(m=>[m.id,m]));
   position=cached.position;text.value=cached.draft||'';
   if(cached.reply)extras.reply(cached.reply,{focus:false});
   orderFeed.restore(cached.order.cards,cached.order.page);
  }catch{}finally{restoring=false;}
 }
 function clearView(){try{sessionStorage.removeItem(cacheKey);}catch{}}
 function chatVisible(){return opened&&!panel.hidden&&area.clientHeight>0;}
 function place(){
  if(!chatVisible())return;
  area.scrollTop=!position||position.bottom?area.scrollHeight:position.top;
  placed=true;showInfo();
 }
 text.addEventListener('input',()=>{syncSend();saveView();});
 let logFingerprint,loadFailed=false;
 function render(){const visible=chatVisible(),atBottom=jumpToLatest||(!placed?!position||position.bottom:scroll()),top=placed?area.scrollTop:position?.top||0;if(jumpToLatest)position={bottom:true,top:0};jumpToLatest=false;
  waiting.hidden=!aiEnabled()||!(data.thread?.status!=='closed'&&['waiting','agent'].includes(data.thread?.mode)&&!data.thread?.operator);
  awayHint.hidden=!staffSupportAfterHours()||data.authenticated!==true||readOnly();

  // Until the first answer the screen stays empty: no welcome flashes over an open conversation.
  panel.classList.toggle('is-loading',data.authenticated===undefined&&!loadFailed);
  const rows=[...messages.values()].filter(m=>(m.sender!=='system'||(m.body===supportProblemConfirmation||/^✅?\s*Təşəkkürlər[!,]? Məlumatlar operatora çatdı/i.test(m.body)))&&(aiEnabled()||!m.supportIntake)).sort((a,b)=>a.seq===b.seq?0:BigInt(a.seq)<BigInt(b.seq)?-1:1);
  const balanceEvents=data.balanceEvents||[],timeline=[...orderCards,...balanceEvents].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const fingerprint=JSON.stringify([aiEnabled(),rows,timeline,[...pending.values()].map(p=>[p.id,p.body,p.threadId,p.failed,p.sending,p.error,p.draft?.reply,Boolean(p.draft?.file)])]);
  if(fingerprint!==logFingerprint&&!list.querySelector('.sc-message-menu:popover-open')){
   if(motionAccount!==account){motionAccount=account;orderMotion=createNoticeMotion();firstOrderFeed=true;}
   if(motionThread!==data.thread?.id){motionThread=data.thread?.id;balanceMotion=createNoticeMotion();noticeWave=createNoticeWave();}
   const animate=new Set([...orderMotion(orderCards,{history:firstOrderFeed}),...balanceMotion(balanceEvents)]);
   const wave=noticeWave(timeline);
   const appendEvent=event=>{
    if(event.kind==='info'){
     const day=staffSupportDay(event.at);if(day!=='Bu gün'){list.append(el('div',day,'mp-info-day'));openDay=day;}
     list.append(infoNode(event));return;
    }
    dayAfterInfo(event.at);
    const node=orderChatCard(event,{reply:m=>extras.reply(m),animate:animate.has(event.id),wave:wave(event)});
    if(event.readSeq)node.dataset.readSeq=event.readSeq;
    // Reply to a notice from the same press-and-hold menu as a message.
    const answer=node.querySelector('.mp-chat-order-reply');
    if(answer){const box=el('div',null,'sc-message-actions');messageMenu(node,box,{id:event.id},{reply:()=>answer.click(),error:s=>state.textContent=s,lift:true,target:()=>node.querySelector('.mp-chat-order')||node});answer.hidden=true;node.append(box);}
    list.append(node);
   };
   // An older card stands under its own day; what follows it gets its day back.
   let openDay='';const dayAfterInfo=at=>{if(!openDay)return;const day=staffSupportDay(at);if(day!==openDay)list.append(el('div',day,'mp-info-day'));openDay='';};
   logFingerprint=fingerprint;
   const typed=list.contains(document.activeElement)&&document.activeElement.closest('.mp-info-form')?document.activeElement:null,caret=typed&&[typed.selectionStart,typed.selectionEnd];
   list.replaceChildren();
   let orderIndex=0,above=null;
   // One run of the same sender: the name stands over the first message, the picture beside the last.
   const same=(a,b)=>!!a&&!!b&&a.sender===b.sender&&a.name===b.name&&!a.supportNotice&&!b.supportNotice&&a.sender!=='system';
   const cardBetween=(a,b)=>timeline.some(t=>Date.parse(t.at)>Date.parse(a.created_at)&&Date.parse(t.at)<=Date.parse(b.created_at));
   for(const [i,m] of rows.entries()){
    while(orderIndex<timeline.length&&Date.parse(timeline[orderIndex].at)<=Date.parse(m.created_at)){appendEvent(timeline[orderIndex++]);above=null;}
    const below=rows[i+1],joined=same(above,m),more=same(m,below)&&!cardBetween(m,below);
    const row=supportMessage(m,{own:m.sender==='customer',rowNode:typing.take(m,data.thread?.id),problemForm:!readOnly()&&data.authenticated?promptId=>{const threadId=data.thread?.id,owner=account;void openProblemForm({api:call,threadId,promptId,valid:()=>!readOnly()&&account===owner&&data.thread?.id===threadId,complete:d=>{absorb(d);void refresh();}});}:null,notifyInvite:readOnly()?null:notifications.invite,grouped:joined,className:'support-private-message is-'+m.sender,reply:m=>extras.reply(m),download:id=>call('file',null,'?id='+data.thread.id+'&fileId='+id),jump,menu:{lift:true,allow:data.authenticated===true&&!readOnly(),error:s=>state.textContent=s,mutate:async(messageAction,m,extra)=>{await call('send',{threadId:data.thread.id,messageId:m.id,messageAction,...extra});await refresh();}}});
   if(m.sender==='bot'){
    const author=row.querySelector('.sc-author');
    if(author){const ai=aiEnabled()&&!m.supportNotice;author.classList.toggle('support-ai-reply-label',ai);author.textContent=ai?'✨ AI köməkçi':'MirPanel dəstək';}
    for(const a of row.querySelectorAll('a')){
     if(a.origin!=='https://mirpanel.com')continue;
     if(a.pathname.startsWith('/mehsul/')){a.setAttribute('aria-label',a.href);a.textContent='Məhsula bax →';}
     else if(a.pathname==='/mehsul')a.textContent='Məhsullar →';
     else continue;
     a.classList.add('support-ai-product-link');
    }
   }
    if(m.sender!=='system'&&!m.supportNotice){const author=row.querySelector('.sc-author');if(author)row.prepend(author);if(m.sender==='bot'){const avatar=el('span',null,'sc-avatar support-bot-avatar');avatar.setAttribute('aria-hidden','true');const logo=el('img');logo.src='/community-assets/mirpanel-ai-logo.svg';logo.alt='';logo.width=logo.height=24;avatar.append(logo);row.prepend(avatar);}}
    row.classList.toggle('sc-greeting',m.problemPayload?.greeting===true);
    if(m.sender!=='customer'&&m.seq)row.dataset.readSeq=m.seq;
    row.classList.toggle('sc-run-more',more);
    // The time and the ticks stand once under a run, unless they really differ.
    row.classList.toggle('sc-run-quiet',more&&Boolean(m.read)===Boolean(below.read)&&Date.parse(below.created_at)-Date.parse(m.created_at)<300000);
    above=m;
    dayAfterInfo(m.created_at);
    list.append(row);
   }
   while(orderIndex<timeline.length)appendEvent(timeline[orderIndex++]);
   for(const p of pending.values())if((p.threadId===data.thread?.id||!p.threadId)&&!rows.some(m=>m.sender==='customer'&&m.client_id===p.id)){const row=supportPendingMessage(p,'customer','support-private-message is-customer',id=>outbox.retry(id));row.querySelector('.sc-author')?.remove();dayAfterInfo(Date.now());list.append(row);}
   if(typed?.isConnected&&document.activeElement!==typed){typed.focus({preventScroll:true});try{typed.setSelectionRange(...caret);}catch{/* E-mail fields keep no caret. */}}
  }
  const aiTyping=aiEnabled()&&(optimisticTyping||data.typingIsAI);
  const typeSender=aiTyping?'bot':'staff';
  if(opened)typing.show(list,aiTyping?(optimisticTyping||data.typingUntil):data.typingIsAI?null:data.typingUntil,{
   threadId:data.thread?.id,after:BigInt(rows.at(-1)?.seq||0),sender:typeSender,
   name:typeSender==='bot'?'MirPanel AI':data.thread?.typingOperator?.name||data.thread?.operatorName||'Əməkdaş',
   avatarUrl:data.thread?.typingOperator?.avatar||data.thread?.operator?.avatarUrl,
   className:'support-private-message is-'+typeSender
  });
  else typing.clear();
  faq.sync(data.thread?.status!=='closed'&&['waiting','agent'].includes(data.thread?.mode),busy,rows.some(m=>m.sender==='customer'||m.sender==='staff'),rows.findLast(m=>m.sender==='bot')?.id,aiEnabled());
  syncSend();previewNote.hidden=!readOnly();text.disabled=busy||readOnly();for(const b of form.querySelectorAll('.sc-tools button'))b.disabled=busy||readOnly();handoff.disabled=busy||readOnly();paintHeader();older.hidden=!data.more;badge.hidden=!(data.unread>0);badge.textContent=data.unread>99?'99+':String(data.unread||'');toggle.setAttribute('aria-label',data.unread?'Canlı dəstək, '+data.unread+' oxunmamış cavab':'Canlı dəstək');
  history.hidden=!(data.threads?.length>1);history.replaceChildren();for(const t of data.threads||[]){const o=el('option',new Date(t.createdAt).toLocaleDateString('az-AZ')+' · '+(t.status==='closed'?'Bağlanmış':'Açıq müraciət'));o.value=t.id;o.selected=t.id===data.thread?.id;history.append(o);}
  if(visible){if(atBottom){area.scrollTop=area.scrollHeight;fresh.hidden=true;}else area.scrollTop=top;placed=true;}
  showInfo();mark();
 }
 let headerTimer;
 function paintHeader(){
  const title=panel.querySelector('#aiSupportTitle'),live=panel.querySelector('#supportLiveState'),heading=panel.querySelector('.support-heading');if(!title||!live)return;
  clearTimeout(headerTimer);
  // One header for everyone: the shop's logo, its name and whether operators work now (Baku time).
  const now=Date.now(),thread=data.thread,bot=aiEnabled()&&!thread?.lastStaffMessage,away=staffSupportAfterHours(now);
  headerTimer=setTimeout(paintHeader,3600000-now%3600000+500);
  let photo=heading?.querySelector('.support-heading-logo');
  if(heading&&!photo){photo=el('span',null,'support-heading-logo');const logo=el('img',null,'support-bot-logo');logo.alt='';photo.append(logo,el('i'));heading.prepend(photo);}
  const logo=photo?.querySelector('img'),src=bot?'/community-assets/mirpanel-ai-logo.svg':'/assets/logo.png';if(logo&&logo.getAttribute('src')!==src)logo.src=src;
  title.textContent=bot?'MirPanel AI':'MirPanel dəstək';panel.classList.toggle('is-away',away&&!bot);
  live.className=away&&!bot?'':'support-online';live.textContent=bot?'Dərhal cavab verir':away?'10:00-da cavab verəcəyik':'Onlayn';
 }
 function absorb(d,replace=false){if(d.thread?.id&&chosenThread&&d.thread.id!==chosenThread)return;if(!scroll()&&(d.messages||[]).some(m=>!messages.has(m.id)&&m.sender!=='customer'))fresh.hidden=false;if(d.thread?.id!==data.thread?.id)messages.clear();if(replace)messages.clear();
  if(['waiting','agent'].includes(d.thread?.mode)||(d.messages||[]).some(m=>['bot','staff'].includes(m.sender)&&!messages.has(m.id)))optimisticTyping=null;
  const latest=rows=>rows.reduce((n,m)=>BigInt(m.seq||0)>n?BigInt(m.seq||0):n,0n),same=d.thread?.id===data.thread?.id;
  if(same&&d.thread&&Date.parse(data.thread?.lastCustomerAt)>(Date.parse(d.thread.lastCustomerAt)||0))d.thread.lastCustomerAt=data.thread.lastCustomerAt;
  if(same&&d.messages?.length&&latest(d.messages)<latest([...messages.values()]))d={...d,thread:{...d.thread,mode:data.thread.mode,status:data.thread.status,assigned:data.thread.assigned,operatorName:data.thread.operatorName,operator:data.thread.operator}};
  if(same&&d.thread)for(const key of ['staffReadSeq','customerReadSeq'])d.thread[key]=String(BigInt(d.thread[key]||0)>BigInt(data.thread[key]||0)?d.thread[key]||0:data.thread[key]||0);
  const signedIn=data.authenticated===true,infoChanged=d.infoMark!==undefined&&d.infoMark!==(data.infoMark??'');const revision=d.revision===undefined?data.revision:d.revision;data={...data,...d,revision};if(signedIn!==Boolean(data.authenticated))guestGate(false);if(signedIn!==Boolean(data.authenticated))orderFeed.reset();else if(infoChanged)orderFeed.refresh();if(data.thread)connectFeed();login.hidden=!data.guestLimitReached||data.authenticated;void notifications.update({...data,messages:[...messages.values(),...(d.messages||[])]});if(!chosenThread&&d.thread?.id)chosenThread=d.thread.id;link.href='/hesab?next='+encodeURIComponent('/?support='+(chosenThread||''));for(const m of d.messages||[])messages.set(m.id,m);for(const m of d.changes||[])if(messages.has(m.id))messages.set(m.id,m);for(const m of messages.values()){if(m.problemPayload?.kind==='prompt')m.formSent=[...messages.values()].some(x=>x.problemPayload?.kind==='report'&&BigInt(x.seq||0)>BigInt(m.seq||0));if(m.sender==='customer')m.read=BigInt(m.seq||0)<=BigInt(data.thread?.staffReadSeq||0);if(['staff','system','bot'].includes(m.sender))m.read=BigInt(m.seq||0)<=BigInt(data.thread?.customerReadSeq||0);}outbox.acknowledge(d.messages,'customer');render();saveView();}
 const readOrderCards=new Set();
 const queuedReadSeq=new Map();
 let receiptFrame;
 const canRead=()=>!stopped&&!document.hidden&&!readOnly()&&chatVisible();
 const receipts=createReadQueue(async batch=>{
  const turn=epoch;
  const cards=[...batch.keys()].filter(key=>key.startsWith('card:')).map(key=>key.slice(5)).filter(id=>!readOrderCards.has(id));
  const results=await Promise.allSettled([...batch].filter(([key])=>key.startsWith('thread:')).map(async ([key,max])=>{
   const threadId=key.slice(7);
   if(threadId===data.thread?.id&&max<=BigInt(data.thread.customerReadSeq||0))return;
   const d=await call('read',{threadId,seq:String(max)});
   if(epoch!==turn||threadId!==data.thread?.id)return;
   const seq=BigInt(d.customerReadSeq??max);
   if(seq>BigInt(data.thread.customerReadSeq||0))data.thread.customerReadSeq=String(seq);
   for(const m of messages.values())if(m.sender!=='customer'&&BigInt(m.seq)<=seq)m.read=true;
   data.unread=d.unread??data.unread;render();
  }).concat(cards.length?[Promise.all(Array.from({length:Math.ceil(cards.length/100)},(_,i)=>readChatBell(cards.slice(i*100,(i+1)*100).map(key=>key.split('|')[0])))).then(ok=>{
   if(ok.includes(false))throw Error('ORDER_RECEIPT');
   if(epoch!==turn)return;
   for(const id of cards)readOrderCards.add(id);
   // System notices count on the badge; once seen, the number is asked again.
   if(cards.some(id=>id.startsWith('notice:')))void refresh();
   if(cards.some(id=>id.split('|')[0].endsWith(':info')))void refresh();
  })]:[]));
  if(results.some(result=>result.status==='rejected'))throw Error('READ_RECEIPT_RETRY');
 },canRead);
 function mark(){
  if(receiptFrame||!canRead())return;
  receiptFrame=requestAnimationFrame(()=>{
   receiptFrame=null;if(!canRead())return;
   const root=area.getBoundingClientRect(),viewport={top:Math.max(0,root.top),left:Math.max(0,root.left),
    bottom:Math.min(innerHeight,root.bottom),right:Math.min(innerWidth,root.right)};
   const thread=data.thread;
   let max=BigInt(thread?.customerReadSeq||0);
   const cards=new Map(orderCards.filter(card=>card.customerRead!==true&&!readOrderCards.has(card.id+'|'+card.at)).map(card=>[card.id,card.id+'|'+card.at]));
   for(const node of list.querySelectorAll('[data-read-seq],[data-order-chat]')){
    if(!receiptVisible(node.getBoundingClientRect(),viewport))continue;
    if(node.dataset.readSeq&&BigInt(node.dataset.readSeq)>max)max=BigInt(node.dataset.readSeq);
    const id=node.dataset.orderChat;if(cards.has(id))receipts.add('card:'+cards.get(id),1);
   }
   if(thread&&max>BigInt(thread.customerReadSeq||0)&&max>(queuedReadSeq.get(thread.id)||0n)){
    queuedReadSeq.set(thread.id,max);receipts.add('thread:'+thread.id,max);
   }
   void receipts.flush();
  });
 }
 new ResizeObserver(mark).observe(list);
 // The phone's keyboard makes the chat shorter: the button under the field stays in sight.
 new ResizeObserver(()=>{const active=document.activeElement;if(list.contains(active))active.closest('.mp-info-form')?.querySelector('.mp-info-send')?.scrollIntoView({block:'nearest'});}).observe(area);
 let feed;function connectFeed(){feed??=supportLiveFeed('/api/community/support/events',refresh,{reconnectOnWake:true});}
 async function start(){if(data.thread&&data.thread.status!=='closed')return data.thread.id;if(!startTask){const before=chosenThread;startTask=call('start',{},'',{keepalive:true}).then(d=>{if(!stopped&&chosenThread===before){chosenThread=d.thread.id;if(!account)guestView=d.guestView||null;absorb(d,true);}return d.thread.id;}).finally(()=>startTask=null);}const id=await startTask;if(!stopped){connectFeed();feed.reconnect();}return id;}
 function queue(body,extra={}){if(stopped||readOnly()||extras.state.preparing)return;if(data.authenticated===false){guestGate(true);return;}if(!extra.topic&&!extra.handoff&&data.guestLimitReached&&!data.authenticated){login.hidden=false;state.textContent='Yazışmaya davam etmək üçün daxil olun və ya qeydiyyatdan keçin';return;}const draft=extra.faqHandoff!==undefined?{}:{...extras.state,...(extras.state.reply?.order&&(extra.topic||extra.handoff)?{reply:null}:{})},threadId=data.thread?.status!=='closed'?data.thread?.id:null;if(!extra.topic&&!extra.handoff){text.value='';text.style.height='';extras.clear();reportTyping.sent();text.focus({preventScroll:true});}if(aiEnabled()&&!draft.file&&!extra.handoff&&!extra.topic&&(!data.thread||data.thread.mode==='bot'||data.thread.mode==='agent'&&!data.thread.operator)){optimisticTyping=new Date(Date.now()+22000).toISOString();}jumpToLatest=true;const files=!extra.topic&&!extra.handoff&&draft.files?.length?draft.files:[{}];for(const [i,file] of files.entries())outbox.enqueue({body:i===0?body:'',extra,draft:{...draft,...file},payload:file.file||draft.problemPrompt?undefined:{...(draft.reply?{[draft.reply.order?'orderEventId':'replyTo']:draft.reply.id}:{}),...(draft.attachmentId?{attachmentId:draft.attachmentId}:{})},threadId,queueKey:'customer'});}
 form.onsubmit=e=>{e.preventDefault();if(!text.value.trim()&&!extras.state.file)return;queue(text.value.trim());};
 let refreshQueued=false;
 async function refresh(){if(stopped)return;if(reading){refreshQueued=true;return;}reading=true;const turn=epoch;try{const forward=chosenThread===data.thread?.id&&messages.size>0,max=forward?[...messages.values()].reduce((n,m)=>BigInt(m.seq)>BigInt(n)?m.seq:n,'0'):null;const from=forward?[...messages.values()].reduce((n,m)=>BigInt(m.seq)<BigInt(n)?m.seq:n,'999999999999999999'):null;let d=await call('session',null,chosenThread?'?id='+chosenThread+(forward?'&after='+max+(data.revision===undefined?'':'&revision='+data.revision+'&from='+from):''):'');if(turn!==epoch)return;
  if(Object.hasOwn(d,'accountId')&&d.accountId!==account){
   switchAccount(d.accountId);return;
  }
  if(!account&&d.guestView!==guestView){
   if(guestView)resetView();
   guestView=d.guestView||null;
   if(guestView&&d.thread?.id&&!messages.size)restoreView(d.thread.id);
  }
  let count=0;while(forward&&d.more&&d.messages.length&&count++<20){const next=d.messages.at(-1).seq;absorb({...d,more:data.more});d=await call('thread',null,'?id='+chosenThread+'&after='+next);d.revision=data.revision;if(turn!==epoch)return;}
  absorb(forward?{...d,more:data.more}:d);if(opened){if(![...pending.values()].some(p=>p.failed))state.textContent=d.thread?.status==='closed'?'Yazışma bağlanıb. Yeni mesaj yeni müraciət açacaq.':'';await mark();}}catch(e){if(turn===epoch){if(data.accountId&&[401,404].includes(e.status)){resetView();refreshQueued=true;return;}
   if(e.code==='SUPPORT_LOGIN_REQUIRED')guestGate(true);if(requested&&!data.authenticated&&[401,404].includes(e.status))login.hidden=false;state.textContent='Bağlantı kəsilib. '+e.message;loadFailed=true;panel.classList.remove('is-loading');}}finally{reading=false;if(refreshQueued&&!stopped){refreshQueued=false;queueMicrotask(refresh);}}}
 history.onchange=()=>{if(text.value.trim()||extras.state.file||extras.state.reply){history.value=data.thread?.id||'';state.textContent='Əvvəl cari qaralamanı tamamlayın.';return;}chosenThread=history.value;jumpToLatest=true;void refresh();};
 older.onclick=async()=>{const first=[...messages.values()].reduce((n,x)=>n===null||BigInt(x.seq)<BigInt(n)?x.seq:n,null);try{const top=area.scrollTop,height=area.scrollHeight;const d=await call('thread',null,'?id='+data.thread.id+'&before='+first);absorb({...d,revision:data.revision});area.scrollTop=top+area.scrollHeight-height;recordScroll();}catch(e){state.textContent=e.message;}};
 function recordScroll(){if(chatVisible()&&placed){position={top:area.scrollTop,bottom:scroll()};saveView();}}
 let greetingCheckedFor;
 async function checkFirstOpen(){
  if(!opened||!data.authenticated||!data.accountId||greetingCheckedFor===data.accountId)return;
  const accountId=data.accountId;
  greetingCheckedFor=accountId;
  if(!data.thread){try{await start();}catch{if(greetingCheckedFor===accountId)greetingCheckedFor=null;}return;}
  try{
   const result=await call('start',{openOnly:true});
   if(data.accountId===accountId&&data.thread?.id===result.thread?.id)absorb(result);
  }catch{if(greetingCheckedFor===accountId)greetingCheckedFor=null;}
 }
 window.addEventListener('mirpanel:support-open',e=>{opened=e.detail===true;seekInfo=opened;tick();placed=false;if(opened){requestAnimationFrame(place);void refresh().then(()=>{takeDraft();return checkFirstOpen();});}else{typing.clear();saveView();}});
 area.addEventListener('scroll',()=>{recordScroll();if(scroll())fresh.hidden=true;mark();});
 window.addEventListener('online',()=>{receipts.wake();mark();void refresh();});document.addEventListener('visibilitychange',()=>{if(!document.hidden){receipts.wake();mark();void refresh();}});
 window.addEventListener('mirpanel:support-thread',event=>{const id=event.detail?.threadId;if(!/^[a-f0-9-]{36}$/i.test(id||''))return;const open=()=>{if(stopped)return;if(busy){setTimeout(open,100);return;}if(chosenThread!==id){messages.clear();data={thread:null,messages:[]};}chosenThread=id;jumpToLatest=true;void refresh();};open();});
 function resetView({keepGuestDraft=false}={}){
  delete window.MirpanelSupportDraft;epoch++;life.abort();life=new AbortController();void notifications.accountChange();feed?.stop();feed=null;
  data={thread:null,messages:[]};faq.reset();guestView=null;messages.clear();outbox.clear();position=null;placed=false;chosenThread='';
  guestGate(false);if(!keepGuestDraft){text.value='';extras.clear();}
  busy=false;startTask=null;receipts.reset();queuedReadSeq.clear();readOrderCards.clear();fresh.hidden=true;infoNodes.clear();shownInfo.clear();infoKnown=undefined;orderFeed.reset();clearView();render();
 }
 function switchAccount(next){
  if(next===account)return;
  if(!account&&data.authenticated!==true&&!data.thread&&!messages.size){
   account=next;restoreView();if(chosenThread)requestAnimationFrame(place);
  }else{
   const keepGuestDraft=!account&&data.authenticated===false;
   account=next;resetView({keepGuestDraft});
  }
  void call('adopt',{}).catch(()=>{}).then(refresh);
 }
 window.addEventListener('mirpanel:account',e=>switchAccount(accountId(e.detail)));
 function tick(){clearTimeout(timer);timer=setTimeout(async()=>{if(!document.hidden&&opened)await refresh();if(!stopped)tick();},feed?.ready?30000:15000);}tick();
 window.addEventListener('pagehide',()=>{outbox.flush();saveView();stopped=true;epoch++;life.abort();clearTimeout(timer);clearTimeout(headerTimer);feed?.stop();feed=null;});
 window.addEventListener('pageshow',e=>{if(e.persisted){stopped=false;life=new AbortController();if(data.thread)connectFeed();paintHeader();tick();void refresh();}});
 window.addEventListener('beforeunload',e=>{outbox.flush();saveView();if((!viewKey()&&text.value.trim())||extras.state.file||pending.size){e.preventDefault();e.returnValue='';}});
 const productRequestThread=window.MirpanelProductRequestThread;if(/^[a-f0-9-]{36}$/i.test(productRequestThread||'')){chosenThread=productRequestThread;delete window.MirpanelProductRequestThread;}
 // Reopen after login or a user-requested chat update.
 let reopen=null;
 try{
  reopen=sessionStorage.getItem('mp-support-reopen');
  if(reopen){
   sessionStorage.removeItem('mp-support-reopen');
   if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();
  }
 }catch{}
 // Signing in returns to /?support=<id> without loading the page again: open that conversation, once.
 let openedLink='';
 window.addEventListener('mirpanel:route-ready',()=>{const id=new URLSearchParams(location.search).get('support');if(stopped||!/^[a-f0-9-]{36}$/i.test(id||'')||id===openedLink||!(account||data.authenticated))return;openedLink=id;window.dispatchEvent(new CustomEvent('mirpanel:support-thread',{detail:{threadId:id}}));if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();});
 void faq.load();restoreView(undefined,{update:reopen==='update'});render();if(opened)requestAnimationFrame(place);void call('adopt',{}).catch(()=>{}).then(async()=>{await refresh();if(data.authenticated)openedLink=requested;takeDraft();if(data.thread)connectFeed();void checkFirstOpen();if((requested||productRequestThread||paymentHelp||wantedCard)&&toggle.getAttribute('aria-expanded')!=='true')toggle.click();if(wantedCard&&data.authenticated===false)guestGate(true);});
}
