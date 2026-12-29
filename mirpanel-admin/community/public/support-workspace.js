import './team-i18n.js?v=ds-1-2';
import {mountSupportDesk,supportSummaryPolling} from './private-support-staff.js?v=ds-1-2';
import {visiblePoll} from './visible-poll.js';

const $=id=>document.getElementById(id);
const nav=$('workspaceNav'),content=$('workspaceContent'),chat=$('workspaceChat'),status=$('workspaceStatus');
const definitions={users:'İstifadəçilər',orders:'Sifarişlər',support:'Canlı dəstək',topups:'Balans müraciətləri'};
const element=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;};
const button=(text,click)=>{const node=element('button',text);node.type='button';node.onclick=()=>void run(click);return node;};
const money=cents=>(Number(cents)/100).toLocaleString('az-AZ',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₼';
const date=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'medium',timeStyle:'short'});
const state={completed:'Tamamlandı',approved:'Təsdiqlənib',reviewing:'Yoxlanılır',pending:'Gözləyir',preparing:'Hazırlanır',rejected:'Rədd edilib',cancelled:'Ləğv edilib',expired:'Müddəti bitib',partial:'Qismən təhvil verilib'};
let permissions={},current=null,desk,stopNotices,requestVersion=0,checking=false,sessionActive=false;
let invite=new URLSearchParams(location.hash.slice(1)).get('invite');
if(invite&&/^[a-f0-9]{64}$/.test(invite))sessionStorage.setItem('mirpanel-support-invite',invite);
if(invite)history.replaceState(null,'',location.pathname+location.search);
invite=sessionStorage.getItem('mirpanel-support-invite');

async function request(path,body,{signal,keepalive=false}={}){
 const response=await fetch(path,{cache:'no-store',signal,keepalive,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data=await response.json();
 if(!response.ok)throw Object.assign(new Error(data.error||'Sorğu alınmadı.'),{status:response.status});
 return data;
}
const api=(path,body)=>request('/api/community/support-workspace'+path,body);
const support=(action,body,query='',options)=>request('/api/community/support/staff/'+action+query,body,action==='upload'?{...options,signal:options?.signal?AbortSignal.any([options.signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000)}:options);
async function run(fn){status.textContent='';try{await fn();}catch(error){status.textContent=error.message;}}
function clear(){
 current=null;requestVersion++;nav.replaceChildren();content.replaceChildren();desk?.destroy?.();desk=null;stopNotices?.();stopNotices=null;chat.replaceChildren();chat.hidden=true;sessionActive=false;$('workspaceLogout').hidden=true;
}

async function view(key,{q='',user='',page=1,thread=''}={}){
 if(!permissions[key])return;
 const version=++requestVersion;current=key;
 for(const control of nav.children)control.setAttribute('aria-current',control.dataset.section===key?'page':'false');
 $('workspaceTitle').textContent=definitions[key];
 if(current!=='support')desk?.leave();
 chat.hidden=key!=='support';
 content.replaceChildren();
 if(key==='support'){
  desk??=mountSupportDesk(chat,{api:support,mediaBase:'/api/community/support/staff/',scoped:true,startView:userId=>request('/api/community/support-view/start',{userId})});
  if(!stopNotices){
   const bar=element('aside'),link=element('a','Canlı dəstək');link.href='#support';chat.before(bar);
   stopNotices=supportSummaryPolling({api:support,container:bar,link,publicStaff:true,onThread:id=>void run(()=>view('support',{thread:id}))});
  }
  if(thread)await desk.openThread(thread);
  return;
 }
 const form=element('form'),query=element('input'),submit=element('button','Axtar');
 query.value=q;query.placeholder=key==='orders'?'Sifariş №, ad, e-poçt və ya müştəri ID-si':'Ad, e-poçt və ya nömrə';
 query.setAttribute('aria-label',query.placeholder);form.append(query,submit);
 form.onsubmit=event=>{event.preventDefault();void run(()=>view(key,{q:query.value.trim(),user}));};
 content.append(form);
 const result=await api('/'+key+'?'+new URLSearchParams({q,user,page}));
 if(version!==requestVersion)return;
 for(const row of result.rows){
  const card=element('article');
  if(key==='users'){
   card.append(element('strong',row.name),element('p',row.email+' · #'+(row.number||row.id)));
   for(const order of row.recent)card.append(element('p','№ '+order.number+' · '+order.product+' · '+(state[order.status]||order.status)));
   if(permissions.orders)card.append(button('Sifarişlərə bax',()=>view('orders',{user:row.id})));
   if(permissions.preview)card.append(button('İstifadəçinin gözündən bax',async()=>{
    const data=await request('/api/community/support-view/start',{userId:row.id});location.assign(data.url);
   }));
  }else if(key==='orders'){
   card.append(element('strong','№ '+row.number+' · '+row.customer),element('p',(state[row.status]||row.status)+' · '+(row.paid?'Ödəniş təsdiqlənib':'Ödəniş təsdiqlənməyib')));
   for(const line of row.lines)card.append(element('p',line.product+' · '+line.package+' · Təhvil '+line.delivered+'/'+line.quantity));
   if(row.thread&&permissions.support)card.append(button('Yazışmaya keç',()=>view('support',{thread:row.thread})));
  }else card.append(element('strong','№ '+row.number+' · '+row.customer),element('p',money(row.cents)+' · '+(state[row.status]||row.status)),element('time',date.format(new Date(row.date))));
  content.append(card);
 }
 if(!result.rows.length)content.append(element('p','Nəticə tapılmadı.'));
 if(page>1)content.append(button('Əvvəlki',()=>view(key,{q,user,page:page-1})));
 if(result.more)content.append(button('Növbəti',()=>view(key,{q,user,page:page+1})));
}
async function refresh(){
 if(checking)return;
 checking=true;
 try{
  const data=await api('/session');
  const changed=JSON.stringify(permissions)!==JSON.stringify(data.permissions)||!sessionActive;
  permissions=data.permissions;
  $('workspaceLogin').hidden=true;$('workspaceLogout').hidden=false;sessionActive=true;
  if(changed){
   desk?.destroy?.();desk=null;stopNotices?.();stopNotices=null;chat.replaceChildren();chat.hidden=true;
   nav.replaceChildren(...Object.entries(definitions).filter(([key])=>permissions[key]).map(([key,label])=>{
    const item=button(label,()=>view(key));item.dataset.section=key;return item;
   }));
   const saved=new URLSearchParams(location.search).get('supportThread');
   const savedSupport=permissions.support&&matchMedia('(min-width:1024px)').matches&&/^[a-f0-9-]{36}$/i.test(saved||'');
   const next=permissions[current]?current:savedSupport?'support':Object.keys(definitions).find(key=>permissions[key]);
   if(next)await view(next);else{content.replaceChildren();status.textContent='Hazırda açıq bölmə yoxdur.';}
  }
  if(permissions.support){
   const queue=await support('count');
   const link=nav.querySelector('[data-section=support]');if(link)link.textContent='Canlı dəstək · '+queue.unanswered;
  }
 }catch(error){
  if([401,403].includes(error.status)){
   clear();$('workspaceLogin').hidden=false;
   if(invite&&error.status===403)content.append(button('Dəvəti qəbul et',async()=>{
    await api('/invite',{token:invite});sessionStorage.removeItem('mirpanel-support-invite');invite=null;await refresh();
   }));
  }
  status.textContent=error.message;
 }finally{checking=false;}
}
$('workspaceLogout').onclick=()=>void run(async()=>{await request('/api/auth/sign-out',{});clear();location.assign('/hesab');});
const stopRefresh=visiblePoll(refresh);
window.addEventListener('pagehide',()=>{stopRefresh();clear();});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
void refresh();
