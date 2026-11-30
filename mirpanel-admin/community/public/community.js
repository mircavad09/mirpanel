import {getCommunityState,communityJson} from '/session-state.js?v=latency-1';import {applyPngTier} from '/community-assets/tier-png-component.js?v=public-community-v1';
import {tierLabel} from '/community-assets/tier-labels.js';
import {messageBubble,decorateInfluencer} from '/community-assets/chat-components.js?v=tokens-1';
import {openLiveGift,resumeInfluencerGift} from '/community-assets/live-gifts.js?v=tokens-1';
import {createGroupAdmin} from '/community-assets/group-admin.js?v=audit-20261102';
export function mountCommunity(){
const life=new AbortController(),on=(target,name,fn)=>target.addEventListener(name,fn,{signal:life.signal});
const app=document.getElementById('communityApp'),avatars=['🌙','🌟','🌿','🦁','💎','🦉','🚀','🌊'];let state=null,stopped=false;
function el(tag,attrs={},...children){const e=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(v!==undefined)e.setAttribute(k,String(v));}for(const c of children.flat())if(c!=null)e.append(typeof c==='string'?document.createTextNode(c):c);return e;}
const cleanups=[];const every=(fn,ms)=>{const id=setInterval(fn,ms);cleanups.push(()=>clearInterval(id));};
const requests=new Set();let groupTimer,groupTick,groupPause,groupResume,groupBlocked=false;
function closePublicGroup(){if(location.pathname!=='/qrup')return;groupBlocked=true;for(const fn of cleanups.splice(0))fn();for(const c of requests)c.abort();document.documentElement.classList.remove('community-chat-screen','chat-keyboard-open');setPage(el('section',{class:'community-panel','data-public-group-closed':''},el('h1',{},'Qrup söhbəti müvəqqəti bağlıdır'),el('p',{},'Sualınız və sifarişinizlə bağlı şəxsi dəstəyə yaza bilərsiniz.'),link('Şəxsi dəstəyə yaz','/elaqe'),link('Ana səhifə','/')));}
on(window,'mirpanel:public-group',e=>{if(e.detail?.open===false)closePublicGroup();});
const dispose=()=>{stopped=true;groupPause?.();for(const fn of cleanups.splice(0))fn();for(const c of requests)c.abort();life.abort();window.mirpanelProfileDispose?.();window.mirpanelProfileDispose=null;window.mirpanelAuthDispose?.();window.mirpanelAuthDispose=null;document.documentElement.classList.remove('community-chat-screen','chat-keyboard-open');document.body.classList.remove('profile-screen','auth-screen');};
on(window,'pagehide',dispose);
async function api(url,data,method='POST'){const controller=new AbortController();requests.add(controller);try{const r=await fetch(url,{method:data===undefined?'GET':method,credentials:'same-origin',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',signal:controller.signal});const v=await communityJson(r);if(!r.ok){if(v.code==='GROUP_TEMPORARILY_CLOSED'||v.error==='Qrup söhbəti müvəqqəti bağlıdır')closePublicGroup();throw Object.assign(Error(v.warning||v.error?.message||v.error||v.message||'Xidmət xətası. Yenidən cəhd edin.'),{status:r.status,blocked:v.blocked,code:v.code||v.error?.code});}return v;}finally{requests.delete(controller);}}
const money=n=>(n/100).toFixed(2)+' ₼',button=(text,fn,primary=false)=>el('button',{type:'button',class:primary?'primary':'',onclick:fn},text),link=(text,href,cls='button')=>el('a',{href,class:cls},text),alert=()=>el('p',{class:'community-alert',role:'status','aria-live':'polite'});
// Base avatar only; display frames are supplied by the shared PNG decorator.
function messageAvatar(author,tier){
 const frame=el('span',{class:'community-avatar-frame','aria-hidden':true},el('span',{class:'community-avatar'},author.avatarUrl?el('img',{src:author.avatarUrl,alt:'',loading:'lazy',decoding:'async',style:'width:100%;height:100%;object-fit:cover;border-radius:50%'}):avatars[author.avatar]||avatars[0]));
 return frame; // Standard has no ornament; the other tiers use the shared PNG component.
}
async function refresh(){const r=await getCommunityState({group:location.pathname==='/qrup'});if(!r.ok)throw Error(r.data.error||'Giriş tələb olunur.');state=r.data;return state;}
function setPage(...nodes){app.replaceChildren(...nodes);}
function sidebar(){const p=el('aside',{class:'community-sidebar'},el('section',{class:'community-panel'},el('h2',{},'MirPanel icması'),el('p',{class:'muted'},'Mətn söhbəti · hörmətli və təhlükəsiz ünsiyyət. Şəxsi sifariş, e-poçt və ödəniş məlumatlarını qrupda paylaşmayın.'),link(state.profile?'Profilim':'Daxil ol / Qeydiyyat',state.profile?'/profil':'/hesab?mode=signup'),el('p',{class:'community-notice'},'Səviyyə hədləri DEMO-dur və yekun təsdiqlənməyib. Standart üzvlər də yaza bilər.')));if(state.profile?.isModerator)p.append(link('Moderasiya auditi','/moderasiya'));return p;}
async function group(){
 if(state.groupClosed||groupBlocked){closePublicGroup();return;}
 document.documentElement.classList.add('community-chat-screen');document.title='Ümumi söhbət · MirPanel';document.querySelector('.community-demo')?.remove();
 document.querySelector('.community-brand')?.replaceChildren(el('img',{src:'/assets/logo.png',alt:'',width:28,height:28}),el('span',{},'MirPanel'));
 let fullViewport=window.visualViewport?.height||innerHeight,resizeComposer=()=>{};
 const viewport=()=>{
  const v=window.visualViewport,height=v?.height||innerHeight,root=document.documentElement;
  const editing=document.activeElement?.matches('.community-compose textarea');
  if(!editing)fullViewport=Math.max(fullViewport,height);
  const keyboard=editing&&matchMedia('(max-width:849px)').matches&&fullViewport-height>100;
  root.classList.toggle('chat-keyboard-open',!!keyboard);
  root.style.setProperty('--chat-visible-height',height+'px');root.style.setProperty('--chat-visible-top',(v?.offsetTop||0)+'px');
  resizeComposer();
 };
 viewport();on(window,'resize',viewport);if(window.visualViewport){on(visualViewport,'resize',viewport);on(visualViewport,'scroll',viewport);}
 on(document,'focusin',viewport);on(document,'focusout',()=>requestAnimationFrame(()=>{if(!stopped)viewport();}));
 const msgList=el('div',{class:'community-messages','aria-label':'Ümumi qrup mesajları',tabindex:'0'}),error=alert(),newButton=button('Yeni mesajlar ↓',()=>{msgList.scrollTop=msgList.scrollHeight;newButton.hidden=true;mark();});newButton.hidden=true;
 const olderStatus=el('span',{class:'community-older-status',role:'status','aria-live':'polite'},'Mesajlar yüklənir…');olderStatus.hidden=true;
 const refreshButton=button('Yenidən cəhd et',()=>msgList.scrollTop<=40&&hasOlder?loadOlder():poll(false,true));refreshButton.hidden=true;
 const bottom=el('div',{class:'community-chat-bottom'}),card=el('section',{class:'community-panel community-chat-card'},el('div',{class:'community-chat-head'},el('h1',{},'Ümumi söhbət'),olderStatus),msgList,el('div',{class:'community-chat-status'},newButton,error,refreshButton),bottom);
 newButton.classList.add('community-new');
 const publicChat=state.publicCommunity===true;const countLabel=el('small',{class:'group-counts',role:'status'},'');card.querySelector('h1').append(countLabel);
 const countFormat=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ');
 function showCounts(r){if(Number.isSafeInteger(r?.members)&&r.members>=0&&Number.isSafeInteger(r.online)&&r.online>=0)countLabel.replaceChildren(el('span',{class:'group-total'},countFormat(r.members)+' istifadəçi, '),el('span',{class:'group-online'},countFormat(r.online)+' istifadəçi onlayn'));}showCounts(state.counts);
 cleanups.push(()=>{window.removeEventListener('resize',viewport);window.visualViewport?.removeEventListener('resize',viewport);window.visualViewport?.removeEventListener('scroll',viewport);});
 const controls=createGroupAdmin({state,api,el,button,onChange:()=>poll(true)});if(controls.settingsButton)card.querySelector('.community-chat-head').append(controls.settingsButton);
 const groupInfo=el('div',{class:'group-information'});card.querySelector('.community-chat-head').after(groupInfo);
 let composeInput=null,composeSend=null;
 function updateSend(){if(composeSend)composeSend.disabled=busy||composeInput.disabled||!composeInput.value.trim();}
 function syncGroup(r){controls.updateSettings(r.settings);groupInfo.replaceChildren();if(r.settings?.rules)groupInfo.append(el('details',{},el('summary',{},'Qrup qaydaları'),el('p',{},r.settings.rules)));if(r.settings?.pinned)groupInfo.append(el('div',{class:'group-pinned'},'📌 '+r.settings.pinned.body));const muted=r.restrictions?.muted_permanent||r.restrictions?.muted_until&&new Date(r.restrictions.muted_until)>new Date(),locked=muted||r.settings?.muted&&!state.profile?.isModerator;if(composeInput)composeInput.disabled=!!locked;updateSend();if(locked)error.textContent=muted?'Mesaj yazmağınız məhdudlaşdırılıb.':'Qrup susdurulub. Mesajları oxuya bilərsiniz.';}
 let messages=new Map(),oldest=null,latest=0,busy=false,pollBusy=false,draftId=null,lastBody=null,readBusy=false,hasOlder=false,olderBusy=false,ready=false;
 const nearBottom=()=>msgList.scrollHeight-msgList.clientHeight-msgList.scrollTop<65;
 const readTags=new Set(),tagTimers=new Map();let highlighted=null,jumping=false;
 const tagsObserver=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.target.isConnected)continue;const id=entry.target.dataset.messageId;if(tagTimers.has(id)){clearTimeout(tagTimers.get(id));tagTimers.delete(id);}if(entry.isIntersecting&&entry.intersectionRatio>=.6&&!document.hidden&&!readTags.has(id)){tagTimers.set(id,setTimeout(async()=>{tagTimers.delete(id);if(!entry.target.isConnected||document.hidden)return;const r=entry.target.getBoundingClientRect(),v=msgList.getBoundingClientRect();if(r.bottom>v.bottom+1||r.top<v.top-1)return;readTags.add(id);try{await api('/api/community/notifications/read',{messageId:id});document.dispatchEvent(new Event('community-tag-read'));}catch{readTags.delete(id);}},700));}}},{root:msgList,threshold:[0,.6,1]});
 cleanups.push(()=>{tagsObserver.disconnect();for(const t of tagTimers.values())clearTimeout(t);});
 const recheckTags=()=>{if(!document.hidden){tagsObserver.disconnect();for(const node of msgList.querySelectorAll('[data-own-tag]'))tagsObserver.observe(node);}};document.addEventListener('visibilitychange',recheckTags);cleanups.push(()=>document.removeEventListener('visibilitychange',recheckTags));
 function flags(r){const values=new Map((r.authorFlags||[]).map(x=>[x.user_id,x.influencer]));for(const m of messages.values())if(m.author&&values.has(m.author.id))m.author.influencer=values.get(m.author.id);}
 async function mark(){/* Tags are marked individually by the visibility observer, not by opening the group. */}
 function message(m){
  const author=m.author||{name:'İştirakçı',avatar:0,tier:'standard'},own=Boolean(state.profile?.user_id&&author.id===state.profile.user_id),tier=['standard','bronze','silver','gold','vip'].includes(author.tier)?author.tier:'standard';
  const bubble=messageBubble(m),content=el('div',{class:'community-message-content'});
  if(m.author?.system===true&&m.tag&&m.body.startsWith('@'+m.tag.name+', ')){const text=bubble.querySelector('.community-message-body');text.replaceChildren(el('span',{class:'bot-user-tag','data-user-id':m.tag.userId},'@'+m.tag.name),m.body.slice(m.tag.name.length+1));}
  content.append(el('div',{class:'community-message-head'},el('strong',{},author.name),author.role==='bot'?el('span',{class:'community-badge'},'Nəzarətçi'):author.role==='admin'?el('span',{class:'community-badge'},'Admin'):author.influencer||tier==='standard'?null:el('span',{class:'community-badge'},tierLabel(tier))));
  content.append(bubble);
  const node=el('article',{class:'community-message tier-'+tier+(own?' is-own':' is-other'),'data-message-id':m.id,'data-author-role':author.role||'member','aria-label':own?'Sizin mesajınız':author.name+' adlı iştirakçının mesajı'});
  if(m.tag?.userId===state.profile?.user_id&&!m.hidden)node.dataset.ownTag='true';if(m.id===highlighted)node.classList.add('tag-jump-highlight');
  node.append(messageAvatar(author,tier));
  node.append(content);
  if(author.influencer)decorateInfluencer(node,author,{own,onGift:()=>openLiveGift(author)});else applyPngTier(node,author.role==='bot'?'moderator':author.role==='admin'?'admin':tier);
  const menu=controls.messageMenu(m);if(menu)content.append(menu);
  return node;
 }
 async function moderate(action,targetId){const reason=prompt('Moderasiya səbəbi (məcburi):');if(!reason)return;try{await api('/api/community/moderate',{action,targetId,reason,minutes:10});await poll(true);}catch(e){error.textContent=e.message;}}
 function render(keep=false){const top=msgList.scrollTop,height=msgList.scrollHeight;for(const t of tagTimers.values())clearTimeout(t);tagTimers.clear();tagsObserver.takeRecords();tagsObserver.disconnect();msgList.replaceChildren(...[...messages.values()].sort((a,b)=>Number(a.id)-Number(b.id)).map(message));msgList.scrollTop=keep?top+(msgList.scrollHeight-height):top;for(const node of msgList.querySelectorAll('[data-own-tag]'))tagsObserver.observe(node);}
 async function jumpToTag(){const id=new URLSearchParams(location.search).get('tag');if(!/^\d+$/.test(id||'')||!state.profile)return;jumping=true;try{const r=await api('/api/community/tag-message?messageId='+encodeURIComponent(id));messages.set(r.item.id,r.item);highlighted=id;render();const node=msgList.querySelector('[data-message-id="'+id+'"]');node?.scrollIntoView({block:'center',behavior:'instant'});setTimeout(()=>{jumping=false;highlighted=null;node?.classList.remove('tag-jump-highlight');},2500);}catch(e){jumping=false;error.textContent=e.message;}}
 async function loadOlder(){if(!ready||!hasOlder||!oldest||olderBusy)return;olderBusy=true;olderStatus.hidden=false;try{const r=await api('/api/community/messages?before='+oldest);for(const m of r.items)messages.set(m.id,m);oldest=r.items[0]?.id||oldest;hasOlder=r.more;render(true);error.textContent='';refreshButton.hidden=true;}catch(e){error.textContent=e.message;refreshButton.hidden=false;}finally{olderBusy=false;olderStatus.hidden=true;}}
 async function poll(initial=false,snapshot=false){if(pollBusy||stopped)return;initial=initial||!ready;pollBusy=true;try{const bottom=nearBottom(),query=new URLSearchParams({known:[...messages.keys()].slice(-500).join(',')});if(!initial&&!snapshot)query.set('after',String(latest));const r=await api('/api/community/messages?'+query);flags(r);for(const id of r.removed||[])messages.delete(id);let added=false;for(const m of r.items){if(!messages.has(m.id))added=true;messages.set(m.id,m);latest=Math.max(latest,Number(m.id));}if(initial){oldest=r.items[0]?.id;hasOlder=r.more;}render();if(initial||bottom){msgList.scrollTop=msgList.scrollHeight;if(initial)ready=true;await mark();}else if(added)newButton.hidden=false;error.textContent='';syncGroup(r);refreshButton.hidden=true;}catch(e){error.textContent='Bağlantı kəsildi. Mesajlarınız silinmir. '+e.message;refreshButton.hidden=false;if(e.message.includes('giriş bağlanıb')){if(composeInput)composeInput.disabled=true;if(composeSend)composeSend.disabled=true;}}finally{pollBusy=false;}}
 if(state.profile){
  const input=el('textarea',{rows:'1',maxlength:'2000',placeholder:'Mesajınızı yazın…','aria-label':'Mesaj'});
  const send=el('button',{type:'submit',class:'primary','aria-label':'Göndər',title:'Göndər'});
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
  const arrow=document.createElementNS('http://www.w3.org/2000/svg','path');arrow.setAttribute('d','m4 4 17 8-17 8 3-8-3-8Zm3 8h14');icon.append(arrow);send.append(icon);
  const form=el('form',{class:'community-compose'},input,send);
  resizeComposer=()=>{
   if(!input.isConnected)return;
   const pin=nearBottom(),top=msgList.scrollTop,style=getComputedStyle(input),line=parseFloat(style.lineHeight);
   const padding=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom),border=parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);
   const limit=Math.max(line*6+padding+border,(window.visualViewport?.height||innerHeight)/3);
   input.style.maxHeight=limit+'px';input.style.height='0px';
   input.style.height=Math.max(44,Math.min(input.scrollHeight+border,limit))+'px';
   input.style.overflowY=input.scrollHeight>input.clientHeight+1?'auto':'hidden';
   if(input.style.overflowY==='hidden')input.scrollTop=0;
   else if(input.selectionEnd===input.value.length)input.scrollTop=input.scrollHeight;
   msgList.scrollTop=pin?msgList.scrollHeight:top;
  };
  input.addEventListener('input',()=>{resizeComposer();updateSend();});
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy||input.disabled||!input.value.trim())return;
   busy=true;updateSend();send.setAttribute('aria-label','Göndərilir');send.setAttribute('aria-busy','true');
   const value=input.value;if(lastBody!==value){draftId=crypto.randomUUID();lastBody=value;}
   try{
    await api('/api/community/messages',{body:value,clientId:draftId});
    if(stopped)return;
    if(input.value===value)input.value='';draftId=null;lastBody=null;resizeComposer();
    if(!publicChat)await poll();
   }catch(e){if(!stopped){if(e.blocked)await poll();error.textContent=e.message;}}
   finally{busy=false;updateSend();send.setAttribute('aria-label','Göndər');send.removeAttribute('aria-busy');}
  });
  bottom.append(form);
  if(state.profile.blocked||state.profile.muted_until&&new Date(state.profile.muted_until)>new Date()){input.disabled=true;error.textContent='Mesaj yazma icazəniz məhdudlaşdırılıb.';}
 }
 else bottom.append(el('div',{class:'community-guest'},el('p',{},'Söhbətə qoşulmaq üçün əvvəlcə qeydiyyatdan keçin.'),link('Qeydiyyatdan keç','/hesab?mode=signup')));
 composeInput=bottom.querySelector('textarea');composeSend=bottom.querySelector('button[type=submit]');updateSend();
 function receive(r,initial=false){const bottom=nearBottom();let added=false;flags(r);for(const id of r.removed||[])messages.delete(id);for(const m of r.items||[]){if(m.hidden){messages.delete(m.id);continue;}if(!messages.has(m.id))added=true;messages.set(m.id,m);latest=Math.max(latest,Number(m.id));}if(initial){oldest=r.items?.[0]?.id;hasOlder=!!r.more;}render();if(initial||bottom)msgList.scrollTop=msgList.scrollHeight;else if(added)newButton.hidden=false;ready=true;if(r.settings)syncGroup(r);error.textContent='';refreshButton.hidden=true;if(r.items?.some(m=>m.tag?.userId===state.profile?.user_id)||r.removed?.length)document.dispatchEvent(new Event('community-tag-read'));}
 let stream=null,reconnect=null,delay=500;
 function connect(){if(stopped||groupBlocked)return;stream?.close();const known=[...messages.keys()].slice(-500).join(',');stream=new EventSource('/api/community/events?after='+latest+'&known='+encodeURIComponent(known));stream.addEventListener('group-closed',closePublicGroup);stream.addEventListener('open',()=>{delay=500;});stream.addEventListener('messages',e=>{if(!stopped&&!groupBlocked)receive(JSON.parse(e.data));});stream.addEventListener('counts',e=>showCounts(JSON.parse(e.data)));stream.addEventListener('settings',()=>{void poll(false,true);});stream.onerror=()=>{stream?.close();if(groupBlocked)return;error.textContent='Bağlantı bərpa olunur. Yazdığınız mətn saxlanılır.';clearTimeout(reconnect);reconnect=setTimeout(connect,delay);delay=Math.min(15000,delay*2);};}
 cleanups.push(()=>{stream?.close();clearTimeout(reconnect);});
 msgList.addEventListener('scroll',()=>{if(nearBottom()){newButton.hidden=true;mark();}if(!jumping&&ready&&msgList.scrollTop<=40)void loadOlder();});setPage(el('div',{class:'community-chat-layout'},card));resumeInfluencerGift();resizeComposer();if(state.initialMessages){receive(state.initialMessages,true);void jumpToTag();connect();}else void poll(true).then(()=>{void jumpToTag();if(publicChat)connect();});
}
async function account(){const {renderAuthForms}=await import('/community-assets/auth-forms.js?v=address-retention-20261130');if(!stopped)await renderAuthForms({app,state,api,el,button,link,alert});}
async function profile(){const {mountProfile}=await import('/community-assets/profile-entry.js?v=provider-timeout-20261130-2');if(!stopped){cleanups.push(mountProfile(app,state));window.mirpanelPageDispose=dispose;}}
async function moderation(){if(!state.profile?.isModerator){setPage(el('p',{role:'alert'},'Bu bölməyə icazəniz yoxdur.'));return;}const r=await api('/api/community/audit');setPage(el('section',{class:'community-panel'},el('h1',{},'Moderasiya auditi'),...r.items.map(m=>el('p',{},`${m.action} · ${m.reason} · ${new Date(m.created_at).toLocaleString('az-AZ')}`)),link('Mesajları idarə etmək üçün qrupa keç','/qrup')));}
const boot=async()=>{try{if(location.pathname==='/hesab'){state={googleEnabled:true};await account();return;}await refresh();if(stopped)return;if(location.pathname==='/qrup')await group();else if(location.pathname==='/profil')await profile();else if(location.pathname==='/hesab')await account();else if(location.pathname==='/moderasiya')await moderation();else location.replace('/');}catch(e){if(!stopped)setPage(el('section',{class:'community-panel'},el('h1',{},'Yükləmə alınmadı'),el('p',{role:'alert'},e.message),button('Yenidən cəhd et',boot)));}};void boot();
// Keep the composer above the software keyboard without locking the page when closed.
if(window.visualViewport){const size=()=>{document.documentElement.style.setProperty('--community-viewport',visualViewport.height+'px');};on(visualViewport,'resize',size);size();}
window.mirpanelPageDispose=dispose;return dispose;
}
if(!new URL(import.meta.url).searchParams.get('v')?.startsWith('shell-')&&!window.mirpanelNavigationMounting&&document.getElementById('communityApp'))mountCommunity();
