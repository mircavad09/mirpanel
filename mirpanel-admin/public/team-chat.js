// "Komanda çatı" in the admin shell (owner and team members). One room; each reader sees messages in
// their own chat language (translated on the server), with "Orijinalı göstər" under translated ones.
// Everything goes through /api/team/chat*; the server decides who may read and write.
(()=>{
 if(window.MirpanelTeamChat)return;
 const team=window.MirpanelTeam||null,i18n=window.MirpanelTeamI18n;
 const AZ={'tchat.nav':'Komanda çatı','tchat.title':'Komanda çatı','tchat.lang':'Mənim dilim','tchat.placeholder':'Komandaya yazın…','tchat.send':'Göndər','tchat.original':'Orijinalı göstər','tchat.translation':'Tərcüməni göstər','tchat.failed':'tərcümə alınmadı','tchat.empty':'Hələ mesaj yoxdur. İlk mesajı siz yazın.','tchat.close':'Bağla','tchat.error':'Mesaj göndərilmədi.','tchat.you':'Siz'};
 const t=k=>{const v=team&&i18n?i18n.t(k):null;return v&&v!==k?v:(AZ[k]||k);};
 const LANGS=[['az','Azərbaycanca'],['en','English'],['ur','اردو'],['hi','हिन्दी'],['tr','Türkçe'],['ru','Русский']];
 const el=(tag,attrs={},text)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{}))if(v!=null)n.setAttribute(k,v);if(text!=null)n.textContent=text;return n;};
 if(!document.querySelector('link[data-team-chat]')){const l=el('link',{rel:'stylesheet',href:'/team-chat.css?v=team-chat-2','data-team-chat':''});document.head.append(l);}
 let csrfCache='';
 async function csrf(fresh=false){if(csrfCache&&!fresh)return csrfCache;const r=await fetch(team?'/api/team/me':'/api/session',{credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({}));csrfCache=d.csrfToken||'';return csrfCache;}
 async function call(method,path,data){
  const opt={method,credentials:'same-origin',cache:'no-store',headers:{}};
  if(method!=='GET'){opt.headers['Content-Type']='application/json';opt.headers['X-CSRF-Token']=await csrf();opt.body=JSON.stringify(data||{});}
  const r=await fetch(path,opt),d=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(Error(d.error||t('tchat.error')),{status:r.status});return d;
 }
 const stamp=v=>{try{return new Date(v).toLocaleString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'});}catch{return '';}};
 let panel=null,list=null,langSelect=null,input=null,sendBtn=null,state=null,timer=null,badgeTimer=null,denied=false,fingerprint='',showOriginal=new Set(),unreadCount=0;
 const navButton=()=>document.querySelector('.teamChatNav');
 function paintBadge(){const b=navButton();if(!b)return;const badge=b.querySelector('.teamChatBadge');badge.textContent=unreadCount>99?'99+':String(unreadCount);badge.hidden=!unreadCount;b.setAttribute('aria-label',t('tchat.nav')+(unreadCount?' · '+unreadCount:''));}
 function nav(){
  if(denied)return;const sidebar=document.querySelector('#adminSidebar .nav');if(!sidebar||sidebar.querySelector('.teamChatNav'))return;
  const b=el('button',{type:'button',class:'navBtn teamChatNav'});b.append(el('span',{},t('tchat.nav')),el('b',{class:'teamChatBadge',hidden:''},'0'));
  b.onclick=()=>{document.querySelector('.mv2Backdrop.mv2Open')?.click();document.documentElement.classList.remove('mv2DrawerOpen');open();};
  const after=sidebar.querySelector('[data-view="liveSupport"]');if(after)after.after(b);else sidebar.prepend(b);paintBadge();
 }
 async function pollUnread(){if(denied||panel||document.visibilityState!=='visible')return;try{unreadCount=(await call('GET','/api/team/chat/unread')).unread||0;paintBadge();}catch(e){if(e.status===401||e.status===403){denied=true;navButton()?.remove();}}}
 function render(d){
  const fp=JSON.stringify([d.messages.map(m=>[m.id,m.avatar,m.text,m.translationFailed,m.translationPending]),[...showOriginal],d.lang]);if(fp===fingerprint)return;fingerprint=fp;
  const near=list.scrollHeight-list.scrollTop-list.clientHeight<80;
  if(langSelect.value!==d.lang)langSelect.value=d.lang;
  list.replaceChildren();
  if(!d.messages.length)list.append(el('p',{class:'teamChatEmpty'},t('tchat.empty')));
  let prev=null;
  for(const m of d.messages){
   const same=prev===m.authorKey;prev=m.authorKey;
   const row=el('article',{class:'teamChatMsg'+(m.own?' is-own':'')+(same?' is-cont':''),'data-message-id':m.id}),head=el('header');
   const av=el('span',{class:'teamChatAvatar','aria-hidden':'true'});if(!same){if(m.avatar)av.append(el('img',{src:m.avatar,alt:'',loading:'lazy'}));else av.textContent=String(m.author||'?').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'?';}row.append(av);
   if(!same)head.append(el('strong',{'data-team-no-translate':''},m.own?t('tchat.you'):m.author));head.append(el('time',{datetime:m.createdAt},stamp(m.createdAt)));
   const orig=showOriginal.has(m.id),body=el('p',{class:'teamChatText','data-team-no-translate':'',dir:'auto'},orig?m.original:m.text);
   row.append(head,body);
   if(m.translationFailed)row.append(el('small',{class:'teamChatFailed'},t('tchat.failed')));
   if(m.translated){const b=el('button',{type:'button',class:'teamChatToggle'},orig?t('tchat.translation'):t('tchat.original'));b.onclick=()=>{if(showOriginal.has(m.id))showOriginal.delete(m.id);else showOriginal.add(m.id);fingerprint='';render(d);};row.append(b);}
   list.append(row);
  }
  if(near||!list.dataset.ready){list.scrollTop=list.scrollHeight;list.dataset.ready='1';}
 }
 let last=null;
 async function load(){if(!panel)return;try{const d=await call('GET','/api/team/chat');last=d;render(d);state.textContent='';if(document.visibilityState==='visible'){await call('POST','/api/team/chat/read');unreadCount=0;paintBadge();}}catch(e){state.textContent=e.message;if(e.status===401||e.status===403){sendBtn.disabled=true;input.disabled=true;}}}
 function close(){panel?.remove();panel=null;clearInterval(timer);timer=null;fingerprint='';document.documentElement.classList.remove('teamChatOpen');}
 function open(){
  if(panel){input.focus();return;}
  panel=el('section',{class:'teamChatPanel',role:'dialog','aria-label':t('tchat.title')});
  const head=el('header'),title=el('h2',{},t('tchat.title')),x=el('button',{type:'button',class:'teamChatClose','aria-label':t('tchat.close')},'✕');x.onclick=close;
  const langLabel=el('label',{class:'teamChatLang'});langSelect=el('select',{'aria-label':t('tchat.lang')});for(const [v,n] of LANGS)langSelect.append(el('option',{value:v},n));langLabel.append(el('span',{},t('tchat.lang')),langSelect);
  langSelect.onchange=async()=>{try{await call('POST','/api/team/chat/lang',{lang:langSelect.value});fingerprint='';await load();}catch(e){state.textContent=e.message;}};
  head.append(title,langLabel,x);
  list=el('div',{class:'teamChatList','aria-live':'polite'});state=el('p',{class:'teamChatState',role:'status'});
  const form=el('form',{class:'teamChatForm'});input=el('textarea',{maxlength:'2000',rows:'2',placeholder:t('tchat.placeholder'),'aria-label':t('tchat.placeholder')});sendBtn=el('button',{type:'submit'},t('tchat.send'));form.append(input,sendBtn);
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}});
  form.onsubmit=async e=>{e.preventDefault();const text=input.value.trim();if(!text||sendBtn.disabled)return;sendBtn.disabled=true;try{await call('POST','/api/team/chat',{text});input.value='';list.dataset.ready='';await load();}catch(err){state.textContent=err.message;}finally{sendBtn.disabled=false;input.focus();}};
  panel.append(head,list,state,form);document.body.append(panel);document.documentElement.classList.add('teamChatOpen');
  panel.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  input.focus();void load();timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},4000);
 }
 let queued=false;
 new MutationObserver(()=>{if(!queued){queued=true;setTimeout(()=>{queued=false;nav();},200);}}).observe(document.documentElement,{childList:true,subtree:true});
 nav();void pollUnread();badgeTimer=setInterval(()=>void pollUnread(),20000);document.addEventListener('visibilitychange',()=>void pollUnread());
 window.MirpanelTeamChat={open,close};
})();
