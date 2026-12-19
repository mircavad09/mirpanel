// "Komanda çatı" in the admin shell (owner and team members). One room; each reader sees messages in
// their own chat language (translated on the server).
// Everything goes through /api/team/chat*; the server decides who may read and write.
(()=>{
 if(window.MirpanelTeamChat)return;
 const team=window.MirpanelTeam||null,i18n=window.MirpanelTeamI18n;
 const AZ={'tchat.nav':'Komanda çatı','tchat.title':'Komanda çatı','tchat.lang':'Mənim dilim','tchat.placeholder':'Komandaya yazın…','tchat.send':'Göndər','tchat.today':'Bu gün','tchat.yesterday':'Dünən','tchat.pick':'Çat dilinizi seçin (sonra yalnız sahib dəyişə bilər)','tchat.failed':'tərcümə alınmadı','tchat.empty':'Hələ mesaj yoxdur. İlk mesajı siz yazın.','tchat.close':'Bağla','tchat.error':'Mesaj göndərilmədi.','tchat.you':'Siz'};
 const t=k=>{const v=team&&i18n?i18n.t(k):null;return v&&v!==k?v:(AZ[k]||k);};
 const mobile=matchMedia('(max-width:768px)');
 const LANGS=[['az','Azərbaycanca'],['hi','हिन्दी'],['ur','اردو']];
 const WIDTH_KEY='mirpanel.teamChat.width',clampW=w=>Math.min(760,Math.max(420,Math.round(w)||560));
 const el=(tag,attrs={},text)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{}))if(v!=null)n.setAttribute(k,v);if(text!=null)n.textContent=text;return n;};
 if(!document.querySelector('link[data-team-chat]')){const l=el('link',{rel:'stylesheet',href:'/team-chat.css?v=admin-compact-1','data-team-chat':''});document.head.append(l);}
 let csrfCache='';
 async function csrf(fresh=false){if(csrfCache&&!fresh)return csrfCache;const r=await fetch(team?'/api/team/me':'/api/session',{credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({}));csrfCache=d.csrfToken||'';return csrfCache;}
 async function call(method,path,data){
  const opt={method,credentials:'same-origin',cache:'no-store',headers:{}};
  if(method!=='GET'){opt.headers['Content-Type']='application/json';opt.headers['X-CSRF-Token']=await csrf();opt.body=JSON.stringify(data||{});}
  const r=await fetch(team?path:path.replace(/^\/api\/team\//,'/api/admin/team/'),opt),d=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(Error((team&&i18n?.error(d.error,r.status,d.code))||d.error||t('tchat.error')),{status:r.status});return d;
 }
 const stamp=v=>{try{return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v));}catch{return '';}};
 const bakuDay=v=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
 const MONTHS='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
 const dayLabel=d=>{const today=bakuDay(Date.now()),y=bakuDay(Date.now()-864e5);if(d===today)return t('tchat.today');if(d===y)return t('tchat.yesterday');return team&&i18n?i18n.date(d+'T12:00:00+04:00',{day:'numeric',month:'long'}):Number(d.slice(8,10))+' '+MONTHS[Number(d.slice(5,7))-1];};
 let panel=null,list=null,langSelect=null,input=null,sendBtn=null,state=null,timer=null,badgeTimer=null,denied=false,fingerprint='',unreadCount=0,loadTurn=0,adaptHeader=null;
 const navButton=()=>document.querySelector('.teamChatNav');
 function paintBadge(){const b=navButton();if(!b)return;const badge=b.querySelector('.teamChatBadge');badge.textContent=unreadCount>99?'99+':String(unreadCount);badge.hidden=!unreadCount;b.setAttribute('aria-label',t('tchat.nav')+(unreadCount?' · '+unreadCount:''));}
 function nav(){
  if(denied)return;const sidebar=document.querySelector('#adminSidebar .nav');if(!sidebar||sidebar.querySelector('.teamChatNav'))return;
  const b=el('button',{type:'button',class:'navBtn teamChatNav'});b.append((()=>{const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('class','adminMenuIcon');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');const p=document.createElementNS(ns,'path');p.setAttribute('d','M4 4h16v12H8l-4 4z M8 9h8 M8 12h5');svg.append(p);return svg;})(),el('span',{class:'adminMenuLabel'},t('tchat.nav')),el('b',{class:'teamChatBadge',hidden:''},'0'));
  b.onclick=()=>{document.querySelector('.mv2Backdrop.mv2Open')?.click();document.documentElement.classList.remove('mv2DrawerOpen');open();};
  const slot=sidebar.querySelector('[data-team-chat-slot]');
  const after=sidebar.querySelector('[data-view="liveSupport"]');
  if(slot){slot.hidden=false;slot.append(b);}else if(after)after.after(b);else sidebar.prepend(b);
  paintBadge();
 }
 async function pollUnread(){if(denied||panel||document.visibilityState!=='visible')return;try{unreadCount=(await call('GET','/api/team/chat/unread')).unread||0;paintBadge();}catch(e){if(e.status===401||e.status===403){denied=true;navButton()?.remove();}}}
 function render(d){
  const fp=JSON.stringify([d.messages.map(m=>[m.id,m.avatar,m.text,m.translated,m.translationFailed,m.translationPending]),d.lang,dayLabel(bakuDay(Date.now()))]);if(fp===fingerprint)return;fingerprint=fp;
  const near=list.scrollHeight-list.scrollTop-list.clientHeight<80;
  if(langSelect&&langSelect.value!==d.lang)langSelect.value=d.lang;
  const expanded=new Set([...list.querySelectorAll('details[open]')].map(item=>item.closest('[data-message-id]').dataset.messageId));
  const appendOnly=mobile.matches&&d.messages.length>0&&!list.querySelector('.teamChatEmpty');
  const originalNodes=appendOnly?[...list.children]:[];
  const byId=new Map(originalNodes.filter(node=>node.dataset.messageId).map(node=>[node.dataset.messageId,node]));
  const days=new Map(originalNodes.filter(node=>node.dataset.day).map(node=>[node.dataset.day,node]));
  const next=[];
  if(!appendOnly)list.replaceChildren();
  if(!d.messages.length)list.append(el('p',{class:'teamChatEmpty'},t('tchat.empty')));
  let prev=null,prevDay=null;
  for(const m of d.messages){
   const dd=bakuDay(m.createdAt);if(dd!==prevDay){const text=dayLabel(dd),old=days.get(dd);next.push(old?.textContent===text?old:el('div',{class:'teamChatDay','data-day':dd},text));prevDay=dd;prev=null;}
   const same=prev===m.authorKey;prev=m.authorKey;
   const version=JSON.stringify([m,same,d.lang]);
   const prior=byId.get(m.id);
   if(prior?.mpVersion===version){next.push(prior);continue;}
   const row=el('article',{class:'teamChatMsg'+(m.own?' is-own':'')+(same?' is-cont':''),'data-message-id':m.id});
   if(!m.own){const av=el('span',{class:'teamChatAvatar','aria-hidden':'true','data-i18n-skip':''});if(!same){if(m.avatar)av.append(el('img',{src:m.avatar,alt:'',loading:'lazy'}));else av.textContent=String(m.author||'?').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'?';}if(!same&&m.authorKey)av.dataset.workMember=m.authorKey;row.append(av);}
   const col=el('div',{class:'teamChatCol'});
   if(!m.own&&!same)col.append(el('div',{class:'teamChatName','data-i18n-skip':''},m.author));
   const bubble=el('div',{class:'teamChatBubble'});
   bubble.append(el('p',{class:'teamChatText','data-i18n-skip':'',dir:'auto',lang:m.translated?d.lang:null},m.text),el('time',{class:'teamChatTime',datetime:m.createdAt},stamp(m.createdAt)));
   if(m.translated&&!m.own){
    const original=el('details',{class:'teamChatOriginal',open:expanded.has(m.id)?'':null});
    original.append(el('summary',{'data-i18n-skip':''},'🌐 Original'),
     el('p',{class:'teamChatText',dir:'auto','data-i18n-skip':''},m.original));
    bubble.append(original);
   }
   if(m.translationFailed)bubble.append(el('small',{class:'teamChatFailed'},t('tchat.failed')));
   col.append(bubble);row.append(col);row.mpVersion=version;next.push(row);
  }
  if(appendOnly){
   const retained=new Set(next);for(const node of originalNodes)if(!retained.has(node))node.remove();
   let cursor=list.firstElementChild;
   for(const node of next){if(node===cursor)cursor=cursor.nextElementSibling;else list.insertBefore(node,cursor);}
  }else if(next.length)list.append(...next);
  if(near||!list.dataset.ready){list.scrollTop=list.scrollHeight;list.dataset.ready='1';}
 }
 let last=null,memberList=null;
 let statuses={};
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
 async function load(){if(!panel)return;const turn=++loadTurn;try{
  const [d,work]=await Promise.all([call('GET','/api/team/chat'),call('GET','/api/team/work-status').catch(()=>null)]);
  if(!panel||turn!==loadTurn)return;
  const previous=last?.messages?.at(-1)?.id,next=d.messages.at(-1);
  if(previous&&next?.id&&previous!==next.id&&!next.own)window.MirpanelTeamPreferences?.sound?.('chat');
  statuses=work?.statuses??{};last=d;render(d);paintStatuses();state.textContent='';if(document.visibilityState==='visible'){await call('POST','/api/team/chat/read');unreadCount=0;paintBadge();}
 }catch(e){if(panel&&turn===loadTurn){state.textContent=e.message;if(e.status===401||e.status===403){sendBtn.disabled=true;input.disabled=true;}}}}
 function close(){++loadTurn;if(adaptHeader)mobile.removeEventListener('change',adaptHeader);adaptHeader=null;memberList=null;panel?.remove();panel=null;clearInterval(timer);timer=null;fingerprint='';document.documentElement.classList.remove('teamChatOpen');}
 function open(){
  if(panel){input.focus();return;}
  panel=el('section',{class:'teamChatPanel',role:'dialog','aria-label':t('tchat.title')});
  const head=el('header'),title=el('h2',{},t('tchat.title')),x=el('button',{type:'button',class:'teamChatClose','aria-label':t('tchat.close')},'✕');x.onclick=close;
  const back=el('button',{class:'teamChatMobileBack',type:'button','aria-label':'Geri'},'←');back.onclick=close;
  const menu=el('details',{class:'teamChatMobileMenu'});menu.append(el('summary',{'aria-label':'Menyu'},'☰'));
  memberList=el('details',{class:'teamChatMemberList'});memberList.append(el('summary',{},'İstifadəçilər'),el('div',{class:'teamChatMemberRows'}));
  memberList.ontoggle=()=>{if(memberList.open)paintStatuses();};
  const setup=el('details');setup.append(el('summary',{},'Profil'));
  const dismiss=el('button',{type:'button'},'Bağla');dismiss.onclick=close;
  menu.append(memberList,setup,dismiss);
  const langLabel=el('label',{class:'teamChatLang'});
  const choice=el('select',{'aria-label':t('tchat.lang')});langSelect=choice;
  for(const [v,n] of LANGS)choice.append(el('option',{value:v},n));
  langLabel.append(el('span',{},t('tchat.lang')),choice);
  choice.onchange=async()=>{
   choice.disabled=true;
   try{await call('POST','/api/team/chat/lang',{lang:choice.value});if(choice.isConnected)await load();}
   catch(e){if(choice.isConnected){choice.value=last?.lang??'az';state.textContent=e.message;}}
   finally{choice.disabled=false;}
  };
  head.append(back,title,langLabel,x,menu);
  const adapt=()=>{if(mobile.matches)setup.append(langLabel);else{x.before(langLabel);menu.open=false;}};
  adapt();adaptHeader=adapt;mobile.addEventListener('change',adapt);
  list=el('div',{class:'teamChatList','aria-live':'polite'});state=el('p',{class:'teamChatState',role:'status'});
  const form=el('form',{class:'teamChatForm'});input=el('textarea',{maxlength:'2000',rows:'2',placeholder:t('tchat.placeholder'),'aria-label':t('tchat.placeholder')});sendBtn=el('button',{type:'submit'},t('tchat.send'));form.append(input,sendBtn);
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}});
  form.onsubmit=async e=>{e.preventDefault();const text=input.value.trim();if(!text||sendBtn.disabled)return;sendBtn.disabled=true;try{await call('POST','/api/team/chat',{text});input.value='';list.dataset.ready='';await load();}catch(err){state.textContent=err.message;}finally{sendBtn.disabled=false;input.focus();}};
  // Desktop: drag the left edge to resize (360–720 px); the width is remembered.
  const grip=el('div',{class:'teamChatResize',role:'separator','aria-orientation':'vertical','aria-label':'Eni dəyiş'});
  // Default 560 px; an old saved width under 460 px is replaced by 560.
  let saved=560;try{const v=Number(localStorage.getItem(WIDTH_KEY));saved=v>=460?clampW(v):560;}catch{}
  panel.style.setProperty('--team-chat-w',saved+'px');
  grip.addEventListener('pointerdown',e=>{e.preventDefault();grip.setPointerCapture?.(e.pointerId);const right=panel.getBoundingClientRect().right;
   const move=ev=>{saved=clampW(right-ev.clientX);panel.style.setProperty('--team-chat-w',saved+'px');};
   const up=()=>{grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',up);grip.removeEventListener('pointercancel',up);try{localStorage.setItem(WIDTH_KEY,String(saved));}catch{}};
   grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',up);grip.addEventListener('pointercancel',up);});
  panel.append(grip,head,list,state,form);document.body.append(panel);document.documentElement.classList.add('teamChatOpen');
  panel.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  input.focus();void load();timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},15000);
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
 window.MirpanelTeamChat={open,close};
})();
