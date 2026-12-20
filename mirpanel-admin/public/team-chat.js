// "Komanda çatı" in the admin shell (owner and team members). Each reader sees messages in
// their own chat language (translated on the server).
// Everything goes through /api/team/chat*; the server decides who may read and write.
(()=>{
 if(window.MirpanelTeamChat)return;
 const team=window.MirpanelTeam||null,i18n=window.MirpanelTeamI18n;
 const seller=team?.role==='seller',label=(az,en)=>seller?en:az;
 const AZ={'tchat.nav':'Komanda çatı','tchat.title':'Komanda çatı','tchat.lang':'Mənim dilim','tchat.placeholder':'Komandaya yazın…','tchat.send':'Göndər','tchat.today':'Bu gün','tchat.yesterday':'Dünən','tchat.pick':'Çat dilinizi seçin (sonra yalnız sahib dəyişə bilər)','tchat.failed':'tərcümə alınmadı','tchat.empty':'Hələ mesaj yoxdur. İlk mesajı siz yazın.','tchat.close':'Bağla','tchat.error':'Mesaj göndərilmədi.','tchat.you':'Siz'};
 const EN={'tchat.nav':'Team','tchat.title':'Team chat','tchat.lang':'Language','tchat.placeholder':'Write to the team…','tchat.send':'Send','tchat.today':'Today','tchat.yesterday':'Yesterday','tchat.failed':'Translation unavailable','tchat.empty':'No messages yet.','tchat.close':'Close','tchat.error':'Could not send the message.','tchat.you':'You'};
 const t=k=>seller?(EN[k]||k):(AZ[k]||k);
 const mobile=matchMedia('(max-width:768px)');
 const compact=matchMedia('(width < 768px)');
 const WIDTH_KEY='mirpanel.teamChat.width',clampW=w=>Math.min(760,Math.max(420,Math.round(w)||560));
 const el=(tag,attrs={},text)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{}))if(v!=null)n.setAttribute(k,v);if(text!=null)n.textContent=text;return n;};
 if(!document.querySelector('link[data-team-chat]')){const l=el('link',{rel:'stylesheet',href:'/team-chat.css?v=chat-notices-g-1','data-team-chat':''});document.head.append(l);}
 let csrfCache='';
 async function csrf(fresh=false){if(csrfCache&&!fresh)return csrfCache;const r=await fetch(team?'/api/team/me':'/api/session',{credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({}));csrfCache=d.csrfToken||'';return csrfCache;}
 async function call(method,path,data){
  const opt={method,credentials:'same-origin',cache:'no-store',headers:{}};
  if(method!=='GET'){opt.headers['Content-Type']='application/json';opt.headers['X-CSRF-Token']=await csrf();opt.body=JSON.stringify(data||{});}
  const r=await fetch(team?path:path.replace(/^\/api\/team\//,'/api/admin/team/'),opt),d=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(Error(seller?(r.status===403?'You do not have access to this conversation.':t('tchat.error')):d.error||t('tchat.error')),{status:r.status});return d;
 }
 const stamp=v=>{try{return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v));}catch{return '';}};
 const bakuDay=v=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
 const MONTHS='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
 const dayLabel=d=>{const today=bakuDay(Date.now()),y=bakuDay(Date.now()-864e5);if(d===today)return t('tchat.today');if(d===y)return t('tchat.yesterday');return team&&i18n?i18n.date(d+'T12:00:00+04:00',{day:'numeric',month:'long'}):Number(d.slice(8,10))+' '+MONTHS[Number(d.slice(5,7))-1];};
 let panel=null,list=null,input=null,sendBtn=null,state=null,timer=null,badgeTimer=null,denied=false,fingerprint='',unreadCount=0,loadTurn=0,adaptHeader=null;
 let room='main',channelUnread={},arrivalCount=0,channelList,channelTitle,typingStatus,problemTools,chatForm,chatTools,imageInput,headerClose,typingAt=0;
 const chatPath='/api/team/chat';
 const endpoint=path=>team?path:path.replace(/^\/api\/team\//,'/api/admin/team/');
 const navButton=()=>document.querySelector('.teamChatNav');
 function paintBadge(){const b=navButton();if(!b)return;const badge=b.querySelector('.teamChatBadge');badge.textContent=unreadCount>99?'99+':String(unreadCount);badge.hidden=!unreadCount;b.classList.toggle('is-unread',!!unreadCount);b.setAttribute('aria-label',t('tchat.nav')+(unreadCount?' · '+unreadCount:''));}
 function nav(){
  if(denied)return;const sidebar=document.querySelector('#adminSidebar .nav');if(!sidebar||sidebar.querySelector('.teamChatNav'))return;
  const b=el('button',{type:'button',class:'navBtn teamChatNav'});b.append(el('span',{'aria-hidden':'true'},'💬'),el('span',{class:'adminMenuLabel'},label('Komanda','Team chat')),el('b',{class:'teamChatBadge',hidden:''},'0'));
  b.onclick=()=>{document.querySelector('.mv2Backdrop.mv2Open')?.click();document.documentElement.classList.remove('mv2DrawerOpen');open();};
  const slot=sidebar.querySelector('[data-team-chat-slot]');
  const after=sidebar.querySelector('[data-view="liveSupport"]');
  if(slot){slot.hidden=false;slot.append(b);}else if(after)after.after(b);else sidebar.prepend(b);
  paintBadge();
 }
 let notifiedKey='',notificationTimer,audio,firstNotificationPoll=true;
 function notifyIncoming(data){
  const channels=Object.values(data.channels||{}),latest=channels.map(c=>c.latest).filter(Boolean).sort().at(-1);
  const initial=firstNotificationPoll;firstNotificationPoll=false;
  if(!latest||!data.unread)return;
  const key='mirpanel.team-notified.'+data.actor;
  let prior=notifiedKey;
  try{prior=localStorage.getItem(key)||prior;}catch{}
  if(prior&&Date.parse(prior)>=Date.parse(latest))return;
  notifiedKey=latest;try{localStorage.setItem(key,latest);}catch{}
  const problem=Date.parse(data.channels?.problems?.latest)===Date.parse(latest);
  const incoming=channels.find(c=>c.latest===latest);
  const toast=el('aside',{class:'teamChatIncomingToast'+(problem?' is-problem':''),role:'status'});
  toast.append(el('strong',{},!initial?(problem?label('Yeni problem','New problem'):label('Yeni mesaj','New message'))+(incoming?.author?' · '+incoming.author:''):label(data.unread+' yeni mesaj',data.unread+' new messages')));
  if(incoming?.preview)toast.append(el('span',{},incoming.preview));
  document.querySelector('.teamChatIncomingToast')?.remove();document.body.append(toast);
  clearTimeout(notificationTimer);notificationTimer=setTimeout(()=>toast.remove(),5000);
  audio??=new Audio('/sounds/admin-mesaj.mp3');audio.volume=.6;
  void audio.play().catch(()=>{
   const unlock=()=>{document.removeEventListener('pointerdown',unlock);document.removeEventListener('keydown',unlock);void audio.play().catch(()=>{});};
   document.addEventListener('pointerdown',unlock,{once:true});document.addEventListener('keydown',unlock,{once:true});
  });
 }
 async function pollUnread(){if(denied||document.visibilityState!=='visible')return;try{
  const data=await call('GET',chatPath+'/unread');channelUnread=data.channels||{};unreadCount=data.unread||0;paintBadge();notifyIncoming(data);
  if(panel&&last)renderChannels(last);
 }catch(e){if(e.status===401||e.status===403){denied=true;navButton()?.remove();}}}
 function render(d){
  const fp=JSON.stringify([room,d.messages.map(m=>[m.id,m.avatar,m.text,m.hasImage,m.translated,m.translationFailed,m.translationPending]),d.problems,d.lang,dayLabel(bakuDay(Date.now()))]);if(fp===fingerprint)return;fingerprint=fp;
  const near=list.scrollHeight-list.scrollTop-list.clientHeight<80;

  const appendOnly=mobile.matches&&d.messages.length>0&&!list.querySelector('.teamChatEmpty');
  const originalNodes=appendOnly?[...list.children]:[];
  const byId=new Map(originalNodes.filter(node=>node.dataset.messageId).map(node=>[node.dataset.messageId,node]));
  const days=new Map(originalNodes.filter(node=>node.dataset.day).map(node=>[node.dataset.day,node]));
  const next=[];
  if(!appendOnly)list.replaceChildren();
  if(!d.messages.length&&!d.problems?.length)list.append(el('p',{class:'teamChatEmpty'},t('tchat.empty')));
  let prev=null,prevDay=null;
  for(const [index,m] of d.messages.entries()){
   const dd=bakuDay(m.createdAt);if(dd!==prevDay){const text=dayLabel(dd),old=days.get(dd);next.push(old?.textContent===text?old:el('div',{class:'teamChatDay','data-day':dd},text));prevDay=dd;prev=null;}
   if(arrivalCount&&index===Math.max(0,d.messages.length-arrivalCount))next.push(el('div',{class:'teamChatNewMessages'},label(arrivalCount+' yeni mesaj',arrivalCount+' new messages')));
   const same=prev===m.authorKey;prev=m.authorKey;
   const version=JSON.stringify([m,same,d.lang]);
   const prior=byId.get(m.id);
   if(prior?.mpVersion===version){next.push(prior);continue;}
   const row=el('article',{class:'teamChatMsg'+(m.own?' is-own':'')+(same?' is-cont':''),'data-message-id':m.id});
   if(!m.own){const av=el('span',{class:'teamChatAvatar','aria-hidden':'true','data-i18n-skip':''});if(!same){if(m.avatar)av.append(el('img',{src:m.avatar,alt:'',loading:'lazy'}));else av.textContent=String(m.author||'?').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'?';}if(!same&&m.authorKey)av.dataset.workMember=m.authorKey;row.append(av);}
   const col=el('div',{class:'teamChatCol'});
   if(!m.own&&!same)col.append(el('div',{class:'teamChatName','data-i18n-skip':''},m.author));
   const bubble=el('div',{class:'teamChatBubble'});
   if(m.hasImage){
    const src=endpoint(chatPath+'/image')+'?'+new URLSearchParams({room,id:m.id});
    const link=el('a',{href:src,target:'_blank',rel:'noopener noreferrer'});
    link.append(el('img',{src,loading:'lazy',class:'teamChatMessageImage',alt:label('Şəkil','Image')}));
    bubble.append(link);
   }
   if(!m.hasImage||m.text!=='📎')bubble.append(el('p',{class:'teamChatText','data-i18n-skip':'',dir:'auto',lang:m.translated?d.lang:null},m.text));
   bubble.append(el('time',{class:'teamChatTime',datetime:m.createdAt},stamp(m.createdAt)));
   if(m.translationFailed)bubble.append(el('small',{class:'teamChatFailed'},t('tchat.failed')));
   col.append(bubble);row.append(col);row.mpVersion=version;next.push(row);
  }
  if(room==='problems'&&arrivalCount)next.push(el('div',{class:'teamChatNewMessages'},label(arrivalCount+' yeni mesaj',arrivalCount+' new messages')));
  for(const card of d.problems||[])next.push(problemCard(card));
  if(appendOnly){
   const retained=new Set(next);for(const node of originalNodes)if(!retained.has(node))node.remove();
   let cursor=list.firstElementChild;
   for(const node of next){if(node===cursor)cursor=cursor.nextElementSibling;else list.insertBefore(node,cursor);}
  }else if(next.length)list.append(...next);
  if(near||!list.dataset.ready){list.scrollTop=list.scrollHeight;list.dataset.ready='1';}
 }
 let last=null,memberList=null;
 let statuses={};
 const control=(text,click)=>{const button=el('button',{type:'button'},text);button.onclick=click;return button;};
 const problem=(path,data)=>call('POST',chatPath+'/'+path,{room,...data});
 const roomPreviews=new Map();
 function selectRoom(key){if(key===room&&last){arrivalCount=channelUnread[key]?.count||0;fingerprint='';void load();return;}detachImage();room=key;arrivalCount=channelUnread[key]?.count||0;last=null;typingAt=0;fingerprint='';list.replaceChildren();list.dataset.ready='';void load();}
 function renderChannels(d){
  const latest=d.messages.at(-1),latestProblem=d.problems?.[0];
  if(room==='problems'&&latestProblem)roomPreviews.set(room,latestProblem.product+' · №'+latestProblem.code);
  else if(latest)roomPreviews.set(room,latest.author+': '+latest.text);
  else roomPreviews.delete(room);
  const active=d.peers?.find(peer=>'dm:'+peer.id===room);
  const tagsFor=person=>person.role==='seller'?(person.productLabels||person.products||[]):[person.role==='owner'?label('Sahib','Owner'):label('Dəstək','Support')];
  const tagsOf=person=>{
   const tags=el('span',{class:'teamChatTags'});
   for(const tag of tagsFor(person))tags.append(el('span',{},tag));
   return tags;
  };
  const channel=(key,name,sub,person)=>{
   const b=control('',()=>{if(compact.matches)panel.classList.add('teamChatConversation');selectRoom(key);});b.className='teamChatChannel';b.dataset.channel=key.split(':')[0];b.setAttribute('aria-pressed',String(room===key));
   const initials=person?.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase();
   const colorIndex=person?Array.from(person.id).reduce((sum,char)=>sum+char.codePointAt(0),0)%4:0;
   const avatar=el('span',{class:'teamChatPeerAvatar','data-color':person?colorIndex:null,'aria-hidden':'true'},person?initials||'?':key==='problems'?'⚠':'#');
   if(person?.avatar){
    const image=el('img',{src:person.avatar,alt:'',loading:'lazy'});
    image.onerror=()=>image.remove();
    avatar.append(image);
   }
   if(person?.online)avatar.append(el('i'));
   const names=el('span');names.append(el('strong',{},name));
   if(channelUnread[key]?.preview||sub)names.append(el('small',{},channelUnread[key]?.preview||sub));
   if(person)names.append(tagsOf(person));
   const count=channelUnread[key]?.count||0;b.classList.toggle('is-unread',count>0);b.classList.toggle('is-problems',key==='problems');
   b.append(avatar,names);if(count)b.append(el('b',{class:'teamChatChannelBadge'},String(count)));return b;
  };
  const general=label('Ümumi','General'),problems=label('Problemlər','Problems');
  channelList.replaceChildren(el('small',{class:'teamChatSection'},label('Kanallar','Channels')),
   channel('main','#'+general,label('Hamı yaza bilər','Everyone can write')),
   channel('problems','#'+problems,label('Avtomatik əlavə olunur','Auto-added')),
   el('small',{class:'teamChatSection'},label('Şəxsi söhbətlər','Direct messages')),
   ...(d.peers||[]).map(peer=>channel('dm:'+peer.id,peer.name,'',peer)));
  const sub=active
   ?el('span',{class:'teamChatChannelMeta'},active.online?'● '+label('Onlayn','Online'):'')
   :el('span',{class:'teamChatChannelMeta'},room==='problems'?label('Avtomatik əlavə olunur','Auto-added'):label('Hamı yaza bilər','Everyone can write'));
  if(active)sub.append(tagsOf(active));
  const name=active?.name||(room==='problems'?problems:general);
  channelTitle.querySelector('.teamChatChannelIdentity').replaceChildren(el('strong',{},name),sub);
  const mobileIdentity=panel.querySelector('.teamChatMobileIdentity'),picture=channelList.querySelector('[aria-pressed=true] .teamChatPeerAvatar')?.cloneNode(true);
  const mobileSub=el('small',{class:active?.online?'is-online':''},active?[active.online?'● '+label('Onlayn','Online'):label('Oflayn','Offline'),...tagsFor(active)].join(' · '):sub.textContent);
  const mobileName=el('span');mobileName.append(el('strong',{},active?name:'#'+name),mobileSub);
  mobileIdentity.replaceChildren(...(picture?[picture]:[]),mobileName);
  chatForm.hidden=chatTools.hidden=d.canWrite===false;
  problemTools.hidden=!(active?.role==='seller'&&!seller);
  const names=(d.typing||[]).map(id=>d.peers?.find(peer=>peer.id===id)?.name).filter(Boolean);
  typingStatus.textContent=names.length?names.join(', ')+' '+label('yazır…','is typing…'):'';
 }
 const problemDateEnglish=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'short',year:'numeric'});
 function problemExpiry(value){
  if(!value)return '';
  const at=Date.parse(value);
  if(!Number.isFinite(at))return '';
  if(seller)return problemDateEnglish.format(at);
  const [year,month,day]=bakuDay(at).split('-');
  return Number(day)+' '+MONTHS[Number(month)-1]+' '+year;
 }
 function showProblemScreenshot(src){
  const dialog=el('dialog',{class:'teamChatProblemImageDialog','aria-label':label('Ekran şəkli','Screenshot')});
  const closeButton=control(label('Bağla','Close'),()=>dialog.close());
  dialog.append(closeButton,el('img',{src,alt:label('Ekran şəkli','Screenshot')}));
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  panel.append(dialog);
  dialog.showModal();
 }
 function problemCard(card){
  const item=el('div',{class:'teamChatProblemItem'});
  if(card.automatic){
   const caption=el('div',{class:'teamChatProblemMentions'},label('🤖 Avtomatik · müştəri problem bildirdi','🤖 Auto · customer reported a problem'));
   if(card.mentions?.length)caption.append(' → ',el('strong',{},card.mentions.map(name=>'@'+name).join(' ')));
   item.append(caption);
  }
  const message=el('div',{class:'teamChatProblemMessage'});
  const sender=card.sender;
  const initials=sender?.name?.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase();
  const avatar=el('span',{class:'teamChatPeerAvatar teamChatProblemAvatar',title:sender?.name||'MirPanel','aria-hidden':'true'},card.automatic?'🤖':initials||'MP');
  if(sender?.avatar){
   const image=el('img',{src:sender.avatar,alt:'',loading:'lazy'});
   image.onerror=()=>image.remove();
   avatar.append(image);
  }
  message.append(avatar);
  item.append(message);
  const row=el('article',{class:'teamChatProblem'+(card.status==='resolved'?' is-resolved':''),'data-problem':card.id});
  const title=el('header'),productTitle=card.product+' · №'+card.code;
  title.append(el('strong',{class:'teamChatDesktopLabel'},'⚠ Problem · '+productTitle),el('strong',{class:'teamChatMobileLabel'},'⚠ '+productTitle),el('span',{},card.status==='resolved'?label('Həll olundu','Resolved')+(card.resolvedBy?' · '+card.resolvedBy:''):card.status==='viewing'?label('Baxılır','Viewing'):label('Gözləyir','Waiting')));
  const identity=el('div',{class:'teamChatProblemPerson'});identity.append(el('span',{class:'teamChatProblemDesktopPrefix'},label('Müştəri: ','Customer: ')));
  identity.append(el('strong',{},card.customer||'—'));
  const expires=problemExpiry(card.expiresOn);
  if(expires)identity.append(label(' · bitir ',' · expires ')+expires);
  const fields=el('div',{class:'teamChatProblemFields'});
  const email=el('div',{},'—'),password=el('div',{},'••••••••');let revealed=false;
  const cardRoom=room;
  void call('POST',chatPath+'/problem-account',{id:card.id,room:cardRoom}).then(result=>{email.textContent=result.email||'—';}).catch(()=>{});
  const copyEmail=control('⧉',async()=>{try{const result=await problem('problem-account',{id:card.id});email.textContent=result.email||'—';if(result.email)await navigator.clipboard.writeText(result.email);}catch(error){state.textContent=error.message;}});
  copyEmail.setAttribute('aria-label',label('E-poçtu kopyala','Copy email'));
  const eye=control('👁',async()=>{try{if(revealed){revealed=false;password.textContent='••••••••';return;}const result=await problem('problem-account',{id:card.id,reveal:true});password.textContent=result.password||'—';revealed=!!result.password;}catch(error){state.textContent=error.message;}});
  eye.setAttribute('aria-label',label('Şifrəni göstər','Show password'));
  const copyPassword=control('⧉',()=>{if(revealed)void navigator.clipboard.writeText(password.textContent).catch(error=>{state.textContent=error.message;});});
  copyPassword.setAttribute('aria-label',label('Şifrəni kopyala','Copy password'));
  const buttons=el('span');buttons.append(eye,copyPassword);
  fields.append(el('span',{},label('E-poçt','Email')),email,copyEmail,el('span',{},label('Şifrə','Password')),password,buttons);
  row.append(title,identity,fields,el('div',{class:'teamChatProblemText'},card.description));
  if(card.files?.length){
   const screenshots=el('div',{class:'teamChatProblemScreenshots'});
   for(const file of card.files){
    const src=endpoint(chatPath+'/problem-file')+'?'+new URLSearchParams({id:card.id,file,room:cardRoom});
    const button=control('',()=>showProblemScreenshot(src));
    button.className='teamChatProblemScreenshot';
    button.append(el('img',{class:'teamChatProblemShot',src,width:'96',height:'64',alt:label('Ekran şəklini böyüt','Enlarge screenshot'),loading:'lazy'}));
    screenshots.append(button);
   }
   row.append(screenshots);
  }
  const actions=el('div',{class:'teamChatProblemActions'}),reply=el('form',{hidden:''}),replyText=el('textarea',{rows:'2',maxlength:'2000',placeholder:label('Cavab yaz','Write reply')});
  const act=action=>async()=>{try{await problem('problem-action',{id:card.id,action});await load();}catch(error){state.textContent=error.message;}};
  const actionButton=(full,short,handler)=>{const button=control(full,handler);button.replaceChildren(el('span',{class:'teamChatDesktopLabel'},full),el('span',{class:'teamChatMobileLabel'},short));return button;};
  actions.append(control(label('👀 Baxıram','👀 Viewing'),act('viewing')),actionButton(label('✅ Həll etdim','✅ Resolved'),label('✅ Həll','✅ Resolve'),act('resolved')),actionButton(label('💬 Cavab yaz','💬 Reply'),label('💬 Cavab','💬 Reply'),()=>{reply.hidden=!reply.hidden;if(!reply.hidden)replyText.focus();}));
  reply.append(replyText,el('button',{type:'submit'},t('tchat.send')));reply.onsubmit=async event=>{event.preventDefault();const button=reply.querySelector('button');if(button.disabled||!replyText.value.trim())return;button.disabled=true;try{await problem('problem-action',{id:card.id,action:'reply',body:replyText.value});await load();}catch(error){state.textContent=error.message;}finally{button.disabled=false;}};
  row.append(actions,reply);
  for(const message of card.replies||[]){
   const line=el('div',{class:'teamChatProblemText'});line.append(el('strong',{},message.author),el('div',{},message.text));
   if(!seller&&message.incoming)line.append(control('↪ Müştəriyə göndər',async()=>{try{const draft=await problem('problem-action',{id:card.id,action:'draft',replyId:message.id});close();window.dispatchEvent(new CustomEvent('mirpanel:team-problem-draft',{detail:draft}));}catch(error){if(state)state.textContent=error.message;}}));
   row.append(line);
  }
  message.append(row);
  return item;
 }
 function showPicker(title){
  const dialog=el('dialog',{class:'teamChatProblemPicker','aria-label':title});
  const header=el('header');
  header.append(el('h3',{},title),control(label('Bağla','Close'),()=>dialog.close()));
  const rows=el('div',{class:'teamChatPickerRows'}),feedback=el('p',{role:'status'});
  dialog.append(header,rows,feedback);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  panel.append(dialog);
  dialog.showModal();
  return {dialog,rows,feedback};
 }
 async function selectProblem(){
  const selectedRoom=room,peer=room.slice(3);
  const {dialog,rows,feedback}=showPicker('📤 Problem kartı əlavə et');
  feedback.textContent='Yüklənir…';
  try{
   const {choices}=await call('GET',chatPath+'/problem-choices?'+new URLSearchParams({peer}));
   if(!dialog.open)return;
   feedback.textContent=choices.length?'':'Açıq problemli sifariş yoxdur.';
   for(const choice of choices){
    const button=control('',async()=>{
     if(button.disabled||room!==selectedRoom)return;
     rows.querySelectorAll('button').forEach(item=>{item.disabled=true;});
     try{await problem('problem-share',{id:choice.id,peer});dialog.close();await load();}
     catch(error){feedback.textContent=error.message;rows.querySelectorAll('button').forEach(item=>{item.disabled=false;});}
    });
    button.append(el('strong',{},choice.product+' · №'+choice.code),el('small',{},choice.customer||''));
    rows.append(button);
   }
  }catch(error){feedback.textContent=error.message;}
 }
 function selectMention(){
  const {dialog,rows,feedback}=showPicker(label('@ Kimisə çağır','@ Mention'));
  const peers=last?.peers||[];
  for(const peer of peers)rows.append(control(peer.name,()=>{
   const start=input.selectionStart,end=input.selectionEnd;
   input.setRangeText('@'+(peer.login||peer.id)+' ',start,end,'end');
   dialog.close();
   input.focus();
   input.dispatchEvent(new Event('input'));
  }));
  if(!peers.length)feedback.textContent=label('Komanda üzvü yoxdur.','No team members.');
 }
 let pendingImage=null,attachmentLabel,imageTurn=0,encodingImage=false;
 function detachImage(){
  imageTurn++;
  encodingImage=false;
  pendingImage=null;
  imageInput.value='';
  attachmentLabel.hidden=true;
 }
 async function attachImage(){
  const file=imageInput.files[0],selectedRoom=room;
  detachImage();
  if(!file)return;
  const turn=imageTurn;
  encodingImage=true;
  try{
   if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>5*1024*1024)throw Error(label('JPG, PNG və ya WebP seçin (maksimum 5 MB).','Choose JPG, PNG or WebP (5 MB maximum).'));
   const bitmap=await createImageBitmap(file);
   let encoded;
   try{
    const canvas=document.createElement('canvas');
    let scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
    do{
     canvas.width=Math.max(1,Math.round(bitmap.width*scale));
     canvas.height=Math.max(1,Math.round(bitmap.height*scale));
     canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
     encoded=canvas.toDataURL('image/png').split(',')[1];
     scale*=0.65;
    }while(encoded.length>655360);
   }finally{bitmap.close();}
   if(!panel||room!==selectedRoom||turn!==imageTurn)return;
   pendingImage=encoded;
   attachmentLabel.querySelector('span').textContent=file.name;
   attachmentLabel.hidden=false;
   input.focus();
  }catch(error){if(panel&&room===selectedRoom&&turn===imageTurn)state.textContent=error.message;}
  finally{if(turn===imageTurn)encodingImage=false;}
 }
 function paintStatuses(){
  for(const item of list?.querySelectorAll('[data-work-member]')??[]){
   const key=item.dataset.workMember,value=statuses[key]||'';
   const existing=item.querySelector('.teamWorkStatus');
   if(!value){existing?.remove();continue;}
   const title=i18n?.settings?.(value)??value;
   const dot=existing??el('span',{class:'teamWorkStatus'});
   dot.dataset.state=value;dot.title=title;dot.setAttribute('aria-label',title);
   if(!existing)item.append(dot);
  }
  if(memberList?.open){
   const members=new Map((last?.messages||[]).map(m=>[m.authorKey,m]));
   const rows=memberList.querySelector('.teamChatMemberRows');
   if(rows){rows.replaceChildren();
    for(const m of members.values()){
     const avatar=el('span',{class:'teamChatAvatar'});if(m.avatar)avatar.append(el('img',{src:m.avatar,alt:''}));else avatar.textContent=String(m.author||'?').slice(0,1);
     const dot=el('span',{class:'teamWorkStatus','data-state':statuses[m.authorKey]||'offline'});
     const role={owner:'Sahib',staff:'İşçi',seller:'Satıcı'}[m.authorRole]||'Komanda üzvü';
     const row=el('div',{class:'teamChatMemberRow'});row.append(avatar,el('span',{},m.author+' · '+role),dot);rows.append(row);
    }
    if(!members.size)rows.append(el('p',{},'Hələ mesaj yazan üzv yoxdur.'));
   }
  }
 }
 async function load(){if(!panel)return;const turn=++loadTurn,selectedRoom=room;try{
  const d=await call('GET',chatPath+'?'+new URLSearchParams({room}));
  if(!panel||turn!==loadTurn)return;
  statuses=Object.fromEntries((d.peers||[]).filter(peer=>peer.online).map(peer=>[peer.id,'online']));last=d;renderChannels(d);render(d);paintStatuses();state.textContent='';if(document.visibilityState==='visible'&&(!compact.matches||panel.classList.contains('teamChatConversation'))&&channelUnread[room]?.count){const count=channelUnread[selectedRoom].count;await call('POST',chatPath+'/read',{room:selectedRoom});unreadCount=Math.max(0,unreadCount-count);delete channelUnread[selectedRoom];paintBadge();if(panel&&turn===loadTurn)renderChannels(d);}
 }catch(e){if(panel&&turn===loadTurn){state.textContent=e.message;if(e.status===401||e.status===403){sendBtn.disabled=true;input.disabled=true;}}}}
 function close(){++loadTurn;imageTurn++;encodingImage=false;if(adaptHeader)mobile.removeEventListener('change',adaptHeader);adaptHeader=null;memberList=null;panel?.remove();panel=null;clearInterval(timer);timer=null;fingerprint='';document.documentElement.classList.remove('teamChatOpen');}
 function open(){
  if(panel){input.focus();return;}
  arrivalCount=channelUnread[room]?.count||0;
  panel=el('section',{class:'teamChatPanel',role:'dialog','aria-label':t('tchat.title')});
  const head=el('header'),title=el('h2',{},label('Komanda','Team')),x=el('button',{type:'button',class:'teamChatClose','aria-label':t('tchat.close')},'✕');x.onclick=close;headerClose=x;
  const back=el('button',{class:'teamChatMobileBack',type:'button','aria-label':label('Geri','Back')},'←');back.onclick=()=>{if(!compact.matches)return close();panel.classList.remove('teamChatConversation');channelList.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});};
  const menu=el('details',{class:'teamChatMobileMenu'});menu.append(el('summary',{'aria-label':'Menyu'},'☰'));
  memberList=el('details',{class:'teamChatMemberList'});memberList.append(el('summary',{},'İstifadəçilər'),el('div',{class:'teamChatMemberRows'}));
  memberList.ontoggle=()=>{if(memberList.open)paintStatuses();};
  const setup=el('details');setup.append(el('summary',{},'Profil'));
  const dismiss=el('button',{type:'button'},'Bağla');dismiss.onclick=close;
  menu.append(memberList,setup,dismiss);
  const langLabel=el('span',{class:'teamChatLang'},label('🌐 AZ','🌐 EN'));
  head.append(back,title,el('div',{class:'teamChatMobileIdentity'}),langLabel,x,menu);
  const adapt=()=>{if(mobile.matches){title.after(langLabel);menu.before(headerClose);}else{sideHead.append(langLabel);channelTitle.append(headerClose);menu.open=false;}};
  adaptHeader=adapt;mobile.addEventListener('change',adapt);
  list=el('div',{class:'teamChatList','aria-live':'polite'});state=el('p',{class:'teamChatState',role:'status'});
  const form=el('form',{class:'teamChatForm'});chatForm=form;input=el('textarea',{maxlength:'2000',rows:'2',placeholder:t('tchat.placeholder'),'aria-label':t('tchat.placeholder')});sendBtn=el('button',{type:'submit'},t('tchat.send'));form.append(input,sendBtn);
  input.addEventListener('input',()=>{if(!input.value.trim()||Date.now()-typingAt<15000)return;typingAt=Date.now();void problem('typing',{}).catch(()=>{});});
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}});
  form.onsubmit=async e=>{e.preventDefault();const text=input.value.trim();if((!text&&!pendingImage)||sendBtn.disabled||encodingImage)return;const sentRoom=room;sendBtn.disabled=true;try{await call('POST',chatPath,{text,room,image:pendingImage});if(room===sentRoom){input.value='';detachImage();list.dataset.ready='';}await load();}catch(err){state.textContent=err.message;}finally{sendBtn.disabled=false;input.focus();}};
  // Desktop: drag the left edge to resize (360–720 px); the width is remembered.
  const grip=el('div',{class:'teamChatResize',role:'separator','aria-orientation':'vertical','aria-label':'Eni dəyiş'});
  // Default 560 px; an old saved width under 460 px is replaced by 560.
  let saved=560;try{const v=Number(localStorage.getItem(WIDTH_KEY));saved=v>=460?clampW(v):560;}catch{}
  panel.style.setProperty('--team-chat-w',saved+'px');
  grip.addEventListener('pointerdown',e=>{e.preventDefault();grip.setPointerCapture?.(e.pointerId);const right=panel.getBoundingClientRect().right;
   const move=ev=>{saved=clampW(right-ev.clientX);panel.style.setProperty('--team-chat-w',saved+'px');};
   const up=()=>{grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',up);grip.removeEventListener('pointercancel',up);try{localStorage.setItem(WIDTH_KEY,String(saved));}catch{}};
   grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',up);grip.addEventListener('pointercancel',up);});
  const layout=el('div',{class:'teamChatChannels'}),main=el('div',{class:'teamChatChannelMain'});
  channelList=el('nav',{class:'teamChatChannelList','aria-label':label('Kanallar','Channels')});
  channelTitle=el('div',{class:'teamChatChannelTitle'});channelTitle.append(el('div',{class:'teamChatChannelIdentity'}));typingStatus=el('small',{class:'teamChatTyping',role:'status'});
  problemTools=control(label('📤 Problem kartı əlavə et','📤 Share problem card'),()=>void selectProblem());problemTools.className='teamChatProblemTool';problemTools.hidden=true;
  imageInput=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp',hidden:''});
  imageInput.onchange=()=>void attachImage();
  attachmentLabel=el('div',{class:'teamChatAttachment',hidden:''});
  attachmentLabel.append(el('span'),control(label('Şəkli çıxar','Remove image'),detachImage));
  pendingImage=null;
  chatTools=el('div',{class:'teamChatTools'});
  chatTools.append(problemTools,control(label('@ Kimisə çağır','@ Mention'),selectMention),
   control(label('📎 Şəkil','📎 Image'),()=>imageInput.click()),imageInput,attachmentLabel);
  for(const [index,button] of [...chatTools.querySelectorAll(':scope > button')].entries()){
   button.dataset.mobileIcon=['📤','@','📎'][index];button.setAttribute('aria-label',button.textContent);
  }
  const side=el('div',{class:'teamChatSide'}),sideHead=el('header',{class:'teamChatSideHead'});
  sideHead.append(el('strong',{},label('Komanda','Team')));
  side.append(sideHead,channelList);
  adapt();
  const composerWrap=el('div',{class:'teamChatComposerWrap'});composerWrap.append(chatTools,form);
  main.append(channelTitle,list,typingStatus,state,composerWrap);layout.append(side,main);
  panel.append(grip,head,layout);document.body.append(panel);document.documentElement.classList.add('teamChatOpen');
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.querySelector('dialog[open]'))close();});
  if(!compact.matches)input.focus();void load();timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},15000);
 }
 let queued=false;
 new MutationObserver(()=>{if(!queued){queued=true;setTimeout(()=>{queued=false;nav();},200);}}).observe(document.documentElement,{childList:true,subtree:true});
 nav();void pollUnread();badgeTimer=setInterval(()=>void pollUnread(),20000);document.addEventListener('visibilitychange',()=>void pollUnread());
 document.addEventListener('mirpanel:team-chat-language',()=>void load());
 if(team)document.addEventListener('mirpanel:team-language',()=>{
  const label=navButton()?.querySelector('.adminMenuLabel');if(label)label.textContent=t('tchat.nav');paintBadge();
  if(!panel)return;
  panel.setAttribute('aria-label',t('tchat.title'));panel.querySelector('h2').textContent=t('tchat.title');
  input.placeholder=t('tchat.placeholder');input.setAttribute('aria-label',input.placeholder);sendBtn.textContent=t('tchat.send');
  fingerprint='';if(last)render(last);
 });
 window.MirpanelTeamChat={open,close,shareProblem:(source,deliveryId)=>problem('problem-share',{source,deliveryId})};
})();
