import {supportLiveFeed} from './support-live-client.js?v=customer-chat-20261206';
import {supportComposer,supportMessage,supportPendingMessage} from './support-chat-ui.js?v=support-outbox-20261201';
import {supportOutbox} from './support-outbox.js?v=customer-chat-20261206';
import {customerNotifications} from './support-customer-notify.js?v=order-chat-1';
import {orderChatCard,orderChatFeed} from './order-chat-cards.js?v=sender-layout-1';
import {playCheckoutSound} from '/checkout-sounds.js?v=bell-939-1';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const welcome='Salam! MirPanel dəstəyinə xoş gəlmisiniz 👋 Sizə hansı mövzuda kömək edək?';
const labels=[['payment','Ödəniş problemi'],['order','Sifarişim və təhvil'],['registration','Qeydiyyat kodu gəlmir'],['replacement','Hesabda problem / əvəzləmə'],['other','Digər sual']];
export function mountPrivateSupport(host){
 if(host.dataset.privateSupport)return;host.dataset.privateSupport='true';if(!document.querySelector('link[data-customer-chat-style]')){const css=el('link');css.rel='stylesheet';css.href='/community-assets/customer-chat.css?v=customer-chat-20261206';css.dataset.customerChatStyle='';document.head.append(css);}
 const panel=host.querySelector('#aiSupportPanel'),toggle=host.querySelector('#aiSupportToggle'),area=panel.querySelector('.support-messages');area.replaceChildren();
 const list=el('div',null,'support-private-log'),topics=el('div',null,'support-private-topics'),state=el('p','','support-private-status'),form=el('form',null,'support-private-compose'),text=el('textarea'),send=el('button','Göndər'),handoff=el('button','Operatorla danış','support-private-handoff'),badge=el('span','','support-private-unread'),older=el('button','Əvvəlki mesajlar');
 list.setAttribute('role','log');list.setAttribute('aria-live','polite');state.setAttribute('role','status');text.setAttribute('aria-label','Dəstək mesajınız');text.placeholder='Mesajınızı yazın...';text.maxLength=2000;text.rows=2;send.type='submit';send.setAttribute('aria-label','Mesajı göndər');handoff.type='button';badge.hidden=true;older.type='button';older.hidden=true;toggle.append(badge);
 topics.addEventListener('wheel',e=>{if(Math.abs(e.deltaX)>Math.abs(e.deltaY)||!e.deltaY)return;const next=Math.max(0,Math.min(topics.scrollWidth-topics.clientWidth,topics.scrollLeft+e.deltaY));if(next!==topics.scrollLeft){e.preventDefault();topics.scrollLeft=next;}},{passive:false});
 const history=el('select');history.setAttribute('aria-label','Əvvəlki dəstək müraciətləri');history.hidden=true;area.append(history,older,list);form.append(text,send);panel.insertBefore(state,panel.querySelector('.support-operator'));panel.insertBefore(form,panel.querySelector('.support-operator'));panel.insertBefore(topics,form);
 let data={thread:null,messages:[]},messages=new Map(),pending=new Map(),opened=toggle.getAttribute('aria-expanded')==='true',busy=false,reading=false,timer,epoch=0,life=new AbortController(),stopped=false,startTask,acked='',acking=false,jumpToLatest=false,chosenThread='';
 const extras=supportComposer(form,text,{upload:async b=>{await start();return call('upload',{...b,threadId:data.thread.id});},error:m=>state.textContent=m,changed:()=>syncSend()});
 const outbox=supportOutbox({strictOrder:true,changed:()=>{if(!stopped)render();},transmit:async p=>{p.threadId||=await start();if(!p.payload)p.payload=await extras.payload(p.draft,b=>call('upload',{...b,threadId:p.threadId}));const d=await call('send',{threadId:p.threadId,clientId:p.id,body:p.body,...p.extra,...p.payload});if(d.acceptedClientId!==p.id&&!d.messages?.some(m=>m.sender==='customer'&&m.client_id===p.id))throw Error('Server mesajın saxlanmasını təsdiqləmədi.');return d;},accepted:async(p,d)=>{void playCheckoutSound('chat-sent',p.id);if(data.thread?.id===p.threadId){absorb(d);state.textContent='';void mark();}}});pending=outbox.items;
 // Customer-only controls; the shared staff composer retains its existing icons.
 const svg=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
 send.innerHTML=svg('M12 19V5m-6 6 6-6 6 6');
 form.querySelector('[aria-label="Emoji seç"]').innerHTML=svg('M8 14s1.5 2 4 2 4-2 4-2M8 9h.01M16 9h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0');
 form.querySelector('[aria-label="Fayl əlavə et"]').innerHTML=svg('m8 13 7-7a3 3 0 0 1 4 4L9 20a5 5 0 0 1-7-7L13 2m-9 13 10-10');

 const login=document.createElement('div');login.className='support-login-required';login.hidden=true;login.append(document.createTextNode('Yazışmaya davam etmək üçün daxil olun və ya qeydiyyatdan keçin. '));const link=document.createElement('a');link.href='/hesab';link.textContent='Daxil ol / Qeydiyyat';login.append(link);panel.insertBefore(login,form);
 const requested=new URLSearchParams(location.search).get('support');if(/^[a-f0-9-]{36}$/i.test(requested||'')){chosenThread=requested;link.href='/hesab?next='+encodeURIComponent('/?support='+requested);}
 const paymentReference=new URLSearchParams(location.search).get('paymentReference'),paymentHelp=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(paymentReference||'');
 if(paymentHelp&&!text.value){text.value='Ödəniş üzrə kömək lazımdır. Əməliyyat istinadı: '+paymentReference;syncSend();}
 const notifications=customerNotifications(host,{call,start,getData:()=>data,open:()=>{if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();}});
 const cardStyles=el('link');cardStyles.rel='stylesheet';cardStyles.href='/community-assets/order-chat-cards.css?v=sender-layout-1';document.head.append(cardStyles);
 let orderCards=[];
 const orderHistory=el('button','Əvvəlki sifariş bildirişləri');orderHistory.type='button';orderHistory.hidden=true;area.insertBefore(orderHistory,list);
 const orderFeed=orderChatFeed({
  active:()=>data.authenticated===true&&!window.MirpanelPreview&&!window.MirpanelManagement,
  changed:(cards,nextPage)=>{orderCards=cards;orderHistory.hidden=nextPage==null;render();},
  present:event=>{
   if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();
   const showTime=()=>{const node=[...list.querySelectorAll('[data-order-chat]')].find(n=>n.dataset.orderChat===event.id);if(node&&toggle.getAttribute('aria-expanded')==='true'){node.dataset.chatRevealed='';node.scrollIntoView({block:'nearest'});}};
   requestAnimationFrame(showTime);void playCheckoutSound('order-'+event.kind,event.orderCode);window.dispatchEvent(new Event('mirpanel:notification-refresh'));
  }
 });
 orderHistory.onclick=()=>orderFeed.older();
 const fresh=el('button','Yeni mesaj ↓','sc-new');fresh.type='button';fresh.hidden=true;panel.insertBefore(fresh,topics);fresh.onclick=()=>{area.scrollTop=area.scrollHeight;fresh.hidden=true;void mark();};
 async function jump(id){for(let i=0;i<30;i++){const n=[...list.children].find(x=>x.dataset.messageId===id);if(n){n.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});n.tabIndex=-1;n.focus({preventScroll:true});return;}if(!data.more)break;await older.onclick();}state.textContent='İlkin mesaj yüklənmədi. Əvvəlki mesajları yenidən açın.';}
 const scroll=()=>area.scrollHeight-area.scrollTop-area.clientHeight<60;
 async function call(action,body,params=''){
  const controller=new AbortController(),abort=()=>controller.abort();life.signal.addEventListener('abort',abort,{once:true});const timeout=setTimeout(abort,12000);
  try{const r=await fetch('/api/community/support/'+action+params,{credentials:'same-origin',cache:'no-store',signal:controller.signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Bağlantı alınmadı.'),{status:r.status});return d;}catch(e){if(e.name==='AbortError')throw Error('Cavab gecikir. Mesajı eyni açarla yenidən sınaya bilərsiniz.');throw e;}finally{clearTimeout(timeout);life.signal.removeEventListener('abort',abort);}
 }
 function syncSend(){send.disabled=!text.value.trim()&&!extras.state.file;}
 text.addEventListener('input',syncSend);
 function render(){const atBottom=jumpToLatest||scroll(),top=area.scrollTop;list.replaceChildren();jumpToLatest=false;
  const rows=[...messages.values()].sort((a,b)=>Number(a.seq)-Number(b.seq));if(!rows.length)rows.push({id:'welcome',sender:'bot',body:welcome});
  let orderIndex=0;
  for(const [i,m] of rows.entries()){
   while(orderIndex<orderCards.length&&Date.parse(orderCards[orderIndex].at)<=Date.parse(m.created_at))list.append(orderChatCard(orderCards[orderIndex++]));
   const row=supportMessage(m,{own:m.sender==='customer',grouped:i>0&&rows[i-1].sender===m.sender&&rows[i-1].name===m.name,className:'support-private-message is-'+m.sender,reply:m=>extras.reply(m),download:id=>call('file',null,'?id='+data.thread.id+'&fileId='+id),jump});
   if(m.sender!=='system'){const author=row.querySelector('.sc-author'),meta=row.querySelector('.sc-meta');if(author)row.prepend(author);if(meta)row.append(meta);if(m.sender==='bot'){const avatar=el('span',null,'sc-avatar support-bot-avatar');avatar.setAttribute('aria-hidden','true');row.prepend(avatar);}}
   list.append(row);
  }
  while(orderIndex<orderCards.length)list.append(orderChatCard(orderCards[orderIndex++]));
  for(const p of pending.values())if((p.threadId===data.thread?.id||!p.threadId)&&!rows.some(m=>m.sender==='customer'&&m.client_id===p.id)){const row=supportPendingMessage(p,'customer','support-private-message is-customer',id=>outbox.retry(id));row.querySelector('.sc-author')?.remove();const retry=row.querySelector('[data-retry]');if(retry)retry.textContent='Yenidən göndər';if(!p.failed&&!p.sending)row.querySelector('.sc-pending').textContent='Növbədə…';const meta=row.querySelector('.sc-meta');if(meta)row.append(meta);list.append(row);}
  topics.replaceChildren(handoff);for(const [id,label]of labels){const b=el('button',label);b.type='button';b.disabled=busy;b.onclick=()=>queue(label,{topic:id});topics.append(b);}topics.hidden=data.thread?.mode==='agent'||data.thread?.status==='closed';
  syncSend();text.disabled=busy;for(const b of form.querySelectorAll('.sc-tools button'))b.disabled=busy;handoff.disabled=busy;handoff.hidden=data.thread?.mode==='agent'||data.thread?.status==='closed';panel.querySelector('#supportLiveState')?.replaceChildren(document.createTextNode(data.thread?.status==='closed'?'Yazışma bağlanıb':data.thread?.mode==='agent'?(data.thread.operatorName||'Əməkdaş')+' · Qoşulub':data.thread?.mode==='waiting'?'Operatora yönləndirilir':'Avtomatik köməkçi'));older.hidden=!data.more;badge.hidden=!(data.unread>0);badge.textContent=data.unread>99?'99+':String(data.unread||'');toggle.setAttribute('aria-label',data.unread?'Canlı dəstək, '+data.unread+' oxunmamış cavab':'Canlı dəstək');
  history.hidden=!(data.threads?.length>1);history.replaceChildren();for(const t of data.threads||[]){const o=el('option',new Date(t.createdAt).toLocaleDateString('az-AZ')+' · '+(t.status==='closed'?'Bağlanmış':'Açıq müraciət'));o.value=t.id;o.selected=t.id===data.thread?.id;history.append(o);}
  if(atBottom){area.scrollTop=area.scrollHeight;fresh.hidden=true;}else area.scrollTop=top;
 }
 function absorb(d,replace=false){if(d.thread?.id&&chosenThread&&d.thread.id!==chosenThread)return;if(!scroll()&&(d.messages||[]).some(m=>!messages.has(m.id)&&m.sender!=='customer'))fresh.hidden=false;if(d.thread?.id!==data.thread?.id)messages.clear();if(replace)messages.clear();
  const latest=rows=>rows.reduce((n,m)=>BigInt(m.seq||0)>n?BigInt(m.seq||0):n,0n),same=d.thread?.id===data.thread?.id;
  if(same&&d.messages?.length&&latest(d.messages)<latest([...messages.values()]))d={...d,thread:{...d.thread,mode:data.thread.mode,status:data.thread.status,assigned:data.thread.assigned,operatorName:data.thread.operatorName}};
  if(same&&d.thread)for(const key of ['staffReadSeq','customerReadSeq'])d.thread[key]=String(BigInt(d.thread[key]||0)>BigInt(data.thread[key]||0)?d.thread[key]||0:data.thread[key]||0);
  const signedIn=data.authenticated===true;data={...data,...d};if(signedIn!==Boolean(data.authenticated))orderFeed.reset();if(data.thread)connectFeed();login.hidden=!data.guestLimitReached||data.authenticated;void notifications.update({...data,messages:[...messages.values(),...(d.messages||[])]});if(!chosenThread&&d.thread?.id)chosenThread=d.thread.id;link.href='/hesab?next='+encodeURIComponent('/?support='+(chosenThread||''));for(const m of d.messages||[])messages.set(m.id,m);for(const m of messages.values()){if(m.sender==='customer')m.read=BigInt(m.seq||0)<=BigInt(data.thread?.staffReadSeq||0);if(m.sender==='staff')m.read=BigInt(m.seq||0)<=BigInt(data.thread?.customerReadSeq||0);}outbox.acknowledge(d.messages,'customer');render();}
 async function mark(){if(!opened||document.hidden||!data.thread||!scroll()||acking)return;const rows=[...messages.values()],max=rows.reduce((v,x)=>Math.max(v,Number(x.seq)||0),0),key=data.thread.id+':'+max;if(key===acked&&!data.unread)return;acking=true;try{const d=await call('read',{threadId:data.thread.id,seq:String(max)});acked=key;data.unread=d.unread||0;badge.hidden=!data.unread;badge.textContent=data.unread>99?'99+':String(data.unread||'');toggle.setAttribute('aria-label',data.unread?'Canlı dəstək, '+data.unread+' oxunmamış cavab':'Canlı dəstək');}catch{}finally{acking=false;}}
 let feed;function connectFeed(){feed??=supportLiveFeed('/api/community/support/events',refresh,{reconnectOnWake:true});}
 async function start(){if(data.thread&&data.thread.status!=='closed')return data.thread.id;if(!startTask){const before=chosenThread;startTask=call('start',{}).then(d=>{if(chosenThread===before){chosenThread=d.thread.id;absorb(d,true);}return d.thread.id;}).finally(()=>startTask=null);}const id=await startTask;connectFeed();feed.reconnect();return id;}
 function queue(body,extra={}){if(stopped)return;if(!extra.topic&&!extra.handoff&&data.guestLimitReached&&!data.authenticated){login.hidden=false;state.textContent='Yazışmaya davam etmək üçün daxil olun və ya qeydiyyatdan keçin';return;}const draft={...extras.state},threadId=data.thread?.status!=='closed'?data.thread?.id:null;if(!extra.topic&&!extra.handoff){text.value='';text.style.height='';extras.clear();text.focus({preventScroll:true});}jumpToLatest=true;outbox.enqueue({body,extra,draft,threadId,queueKey:'customer'});}
 form.onsubmit=e=>{e.preventDefault();if(!text.value.trim()&&!extras.state.file)return;queue(text.value.trim());};handoff.onclick=()=>queue('Canlı əməkdaşa qoşulmaq istəyirəm.',{handoff:true});
 let refreshQueued=false;
 async function refresh(){if(stopped)return;if(reading){refreshQueued=true;return;}reading=true;const turn=epoch;try{const forward=chosenThread===data.thread?.id&&messages.size>0,max=forward?[...messages.values()].reduce((n,m)=>BigInt(m.seq)>BigInt(n)?m.seq:n,'0'):null;let d=await call('session',null,chosenThread?'?id='+chosenThread+(forward?'&after='+max:''):'');if(turn!==epoch)return;
  let count=0;while(forward&&d.more&&d.messages.length&&count++<20){const next=d.messages.at(-1).seq;absorb({...d,more:data.more});d=await call('thread',null,'?id='+chosenThread+'&after='+next);if(turn!==epoch)return;}
  absorb(forward?{...d,more:data.more}:d);if(opened){if(![...pending.values()].some(p=>p.failed))state.textContent=d.thread?.status==='closed'?'Yazışma bağlanıb. Yeni mesaj yeni müraciət açacaq.':d.thread?.mode==='agent'?'':d.thread?.mode==='waiting'?'Mesajınız qəbul edildi, əməkdaş cavab verəcək.':'';await mark();}}catch(e){if(turn===epoch){if(requested&&!data.authenticated&&[401,404].includes(e.status))login.hidden=false;state.textContent='Bağlantı kəsilib. '+e.message;}}finally{reading=false;if(refreshQueued&&!stopped){refreshQueued=false;queueMicrotask(refresh);}}}
 history.onchange=()=>{if(text.value.trim()||extras.state.file){history.value=data.thread?.id||'';state.textContent='Əvvəl cari qaralamanı tamamlayın.';return;}chosenThread=history.value;jumpToLatest=true;void refresh();};
 older.onclick=async()=>{const first=[...messages.values()].reduce((n,x)=>Math.min(n,Number(x.seq)||Infinity),Infinity);try{const top=area.scrollTop,height=area.scrollHeight;const d=await call('thread',null,'?id='+data.thread.id+'&before='+first);absorb(d);area.scrollTop=top+area.scrollHeight-height;}catch(e){state.textContent=e.message;}};
 window.addEventListener('mirpanel:support-open',e=>{opened=e.detail===true;tick();if(opened){jumpToLatest=true;void refresh();}});area.addEventListener('scroll',()=>{if(scroll()){fresh.hidden=true;void mark();}});
 window.addEventListener('online',()=>void refresh());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 window.addEventListener('mirpanel:support-thread',event=>{const id=event.detail?.threadId;if(!/^[a-f0-9-]{36}$/i.test(id||''))return;const open=()=>{if(stopped)return;if(busy){setTimeout(open,100);return;}if(chosenThread!==id){messages.clear();data={thread:null,messages:[]};}chosenThread=id;jumpToLatest=true;void refresh();};open();});
 window.addEventListener('mirpanel:account',()=>{const guest=data.authenticated===false;epoch++;life.abort();life=new AbortController();void notifications.accountChange();feed?.stop();feed=null;data={thread:null,messages:[]};orderFeed.reset();messages.clear();pending.clear();if(!guest){extras.clear();text.value='';chosenThread=/^[a-f0-9-]{36}$/i.test(requested||'')?requested:'';}busy=false;startTask=null;render();void call('adopt',{}).catch(()=>{}).then(refresh);});
 function tick(){clearTimeout(timer);timer=setTimeout(async()=>{if(!document.hidden&&(opened||data.thread))await refresh();if(!stopped)tick();},feed?.ready?30000:opened?2000:15000);}tick();
 window.addEventListener('pagehide',()=>{stopped=true;epoch++;life.abort();clearTimeout(timer);feed?.stop();feed=null;},{once:true});window.addEventListener('pageshow',e=>{if(e.persisted){stopped=false;life=new AbortController();connectFeed();tick();void refresh();}});
 window.addEventListener('mirpanel:account',()=>outbox.clear());
 window.addEventListener('pagehide',()=>outbox.clear(),{once:true});
 window.addEventListener('beforeunload',e=>{if(text.value.trim()||extras.state.file||pending.size){e.preventDefault();e.returnValue='';}});
 const productRequestThread=window.MirpanelProductRequestThread;if(/^[a-f0-9-]{36}$/i.test(productRequestThread||'')){chosenThread=productRequestThread;delete window.MirpanelProductRequestThread;}
 render();void call('adopt',{}).catch(()=>{}).then(async()=>{await refresh();if(data.thread)connectFeed();if((requested||productRequestThread||paymentHelp)&&toggle.getAttribute('aria-expanded')!=='true')toggle.click();});
}
