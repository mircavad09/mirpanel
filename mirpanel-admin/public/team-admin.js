import {mountSellerBalance} from './team-seller-balance.js?v=1';
const h=(tag,attrs={},...kids)=>{
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs)){
  if(key==='on')for(const [event,listener] of Object.entries(value))node.addEventListener(event,listener);
  else if(value===true)node.setAttribute(key,'');
  else if(value!==undefined&&value!==null&&value!==false)node.setAttribute(key,value);
 }
 for(const child of kids.flat())if(child!=null&&child!==false)node.append(child?.nodeType?child:String(child));
 return node;
};
const mounted=new WeakSet();
const english=()=>document.documentElement.lang.toLowerCase().startsWith('en');
const label=(az,en)=>english()?en:az;
const btn=(text,click,kind='')=>h('button',{class:'btn '+kind,type:'button',on:{click}},text);
const field=(name,input)=>h('label',{},name,input);
const input=(name,attrs={})=>h('input',{name,...attrs});
const metrics=(title,value)=>h('div',{class:'ownerTeamMetric'},h('small',{},title),h('strong',{},value));
const baku={timeZone:'Asia/Baku'};
const time=value=>value?new Intl.DateTimeFormat(english()?'en-GB':'az',{...baku,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value)):'—';
const date=value=>value?new Intl.DateTimeFormat('en-GB',{...baku,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value)):'—';
const elapsed=seconds=>label(
 seconds<3600?Math.floor(seconds/60)+' dəq':Math.floor(seconds/3600)+' s '+Math.floor(seconds%3600/60)+' dəq',
 seconds<3600?Math.floor(seconds/60)+' min':Math.floor(seconds/3600)+' h '+Math.floor(seconds%3600/60)+' min');
function relative(value,now){
 if(!value)return label('Aktivlik yoxdur','No activity');
 const seconds=Math.max(0,Math.floor((now-Date.parse(value))/1000));
 return seconds<60?label('İndi','Now'):elapsed(seconds)+label(' əvvəl',' ago');
}

export function mountOwnerTeam(main,request,getProducts){
 if(mounted.has(main))return;
 mounted.add(main);
 if(!document.getElementById('owner-team-css'))document.head.append(h('link',{id:'owner-team-css',rel:'stylesheet',href:'/team-owner.css?v=owner-team-1'}));
 const api=(path,method='GET',body)=>request(path,{method,timeoutMs:method==='GET'?10000:30000,...(body===undefined?{}:{body:JSON.stringify(body)})});
 const error=h('p',{class:'formError',role:'alert',hidden:true});
 const guarded=fn=>async(...args)=>{error.hidden=true;try{await fn(...args);}catch(e){error.textContent=e.message;error.hidden=false;}};
 const cards=h('div',{class:'ownerTeamGrid'}),overview=h('div',{class:'ownerTeamOverview'});
 const search=input('team-search',{type:'search',placeholder:label('Ad və ya Gmail axtar…','Search name or Gmail…'),'aria-label':label('Ad və ya Gmail axtar','Search name or Gmail')});
 const roster=h('div',{}),texts=h('div',{hidden:true}),status=h('p',{role:'status'});
 let accounts=[],langs={},stats=null,balances={},filter='all',read=null;
 const products=()=>getProducts()?.filter(p=>p?.id)||[];
 const roleName=role=>role==='staff'?label('İşçi','Staff'):label('Satıcı','Seller');
 const filters=[['all',label('Hamısı','All')],['staff',roleName('staff')],['seller',roleName('seller')],['online',label('Onlayn','Online')]];
 const filterButtons=filters.map(([id,text])=>btn(text,()=>{filter=id;draw();}));
 const showTexts=btn('💬 '+label('Hazır mesajlar','Quick replies'),()=>{
  if(!texts.hasChildNodes())texts.append(hoursForm(api,guarded),textList(api,guarded,'templates',label('Hazır mesajlar','Quick replies'),label('Canlı dəstək üçün.','For live support.'),500),textList(api,guarded,'quick-questions',label('Sürətli suallar','Quick questions'),label('Müştəri dəstək vidcetində görür.','Shown in the customer support widget.'),160));
  texts.hidden=!texts.hidden;
  roster.hidden=!texts.hidden;
  showTexts.setAttribute('aria-expanded',String(!texts.hidden));
 });
 showTexts.setAttribute('aria-expanded','false');
 const audit=h('details',{class:'ownerTeamAudit'},h('summary',{},label('Fəaliyyət jurnalı','Activity log')));
 const actor=h('select',{}),from=input('audit-from',{type:'date'}),to=input('audit-to',{type:'date'}),entries=h('ul');
 const readAudit=guarded(async()=>{
  const query=new URLSearchParams();
  if(actor.value)query.set('actor',actor.value);
  if(from.value)query.set('from',from.value+'T00:00:00+04:00');
  if(to.value)query.set('to',new Date(Date.parse(to.value+'T00:00:00+04:00')+86400000).toISOString());
  const result=await api('/api/admin/team/audit?'+query);
  entries.replaceChildren(...result.entries.map(e=>h('li',{},e.actor_login+' · '+date(e.created_at)+' '+time(e.created_at)+' · '+(e.actionLabel||e.action)+(e.target?' · '+e.target:''))));
 });
 audit.append(h('div',{class:'ownerTeamFilters'},field(label('Şəxs','Team member'),actor),field(label('Başlanğıc','From'),from),field(label('Son','To'),to),btn(label('Filtr','Filter'),readAudit)),entries);
 audit.addEventListener('toggle',()=>{if(audit.open&&!entries.hasChildNodes())void readAudit();});
 roster.append(overview,h('div',{class:'ownerTeamFilters'},h('div',{},filterButtons),search),status,cards,audit);
 main.replaceChildren(h('header',{class:'ownerTeamHeader'},h('h1',{},'👥 '+label('Komanda','Team')),h('div',{},showTexts,btn('＋ '+label('Yeni işçi','New employee'),create,'primary'))),error,roster,texts);
 search.addEventListener('input',draw);
 function modal(title,content){
  const dialog=h('dialog',{class:'ownerTeamDialog','aria-label':title},h('header',{},h('h2',{},title),btn('×',()=>dialog.close())));
  dialog.append(content);
  main.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();
  return dialog;
 }
 function form(title,fields,onSave,submitText=label('Yadda saxla','Save')){
  const feedback=h('p',{role:'alert',class:'formError',hidden:true});
  const save=h('button',{class:'btn primary',type:'submit'},submitText);
  const node=h('form',{},fields,feedback,h('footer',{},btn(label('Ləğv et','Cancel'),()=>dialog.close()),save));
  const dialog=modal(title,node);
  node.addEventListener('submit',async e=>{
   e.preventDefault();
   feedback.hidden=true;
   save.disabled=true;
   try{await onSave();dialog.close();await load();}
   catch(e){(dialog.open?feedback:error).textContent=e.message;(dialog.open?feedback:error).hidden=false;}
   finally{save.disabled=false;}
  });
  return dialog;
 }
 function chooser(initial=[]){
  const picked=new Set(initial),query=input('product-search',{type:'search',placeholder:label('Məhsul axtar…','Search products…')});
  const list=h('div',{class:'ownerTeamChecks'});
  const render=()=>{
   const q=query.value.trim().toLowerCase();
   const items=new Map(products().map(p=>[p.id,p.title||p.name||p.id]));
   for(const id of picked)if(!items.has(id))items.set(id,id);
   list.replaceChildren(...[...items].filter(([,name])=>name.toLowerCase().includes(q)).map(([id,name])=>{
    const box=h('input',{type:'checkbox',checked:picked.has(id)});
    box.onchange=()=>{if(box.checked)picked.add(id);else picked.delete(id);};
    return field(name,box);
   }));
  };
  query.oninput=render;render();
  return {element:h('div',{class:'ownerTeamChooser'},field(label('Məhsul axtar','Search products'),query),list),picked,render};
 }
 function create(){
  const login=input('login',{required:true,autocomplete:'off'}),password=input('password',{required:true,type:'password',minlength:8,autocomplete:'new-password'});
  const gmail=input('gmail',{type:'email'}),role=h('select',{},filters.slice(1,3).map(([id,text])=>h('option',{value:id},text)));
  const assignment=h('div',{hidden:true});let selection;
  role.onchange=()=>{
   assignment.hidden=role.value!=='seller';
   if(!assignment.hidden&&!selection){selection=chooser();assignment.append(selection.element);}
  };
  form(label('Yeni işçi','New employee'),[field(label('Ad (login)','Login'),login),field(label('Şifrə (min 8)','Password (min 8)'),password),field('Gmail',gmail),field(label('Rol','Role'),role),assignment],
   ()=>api('/api/admin/team/accounts','POST',{login:login.value,password:password.value,gmail:gmail.value,role:role.value,products:role.value==='seller'?[...selection.picked]:[]}),label('Yarat','Create'));
 }
 const update=(account,patch)=>api('/api/admin/team/accounts/'+account.id,'PATCH',patch);
 function card(account,activity={},now){
  const name=activity.name||account.login,initials=name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
  const available=activity.online===true;
  const avatar=h('div',{class:'ownerTeamAvatar','aria-hidden':'true'},initials,h('i',{class:available?'online':''}));
  if(activity.avatar){
   const image=h('img',{src:activity.avatar,alt:'',width:56,height:56,loading:'lazy'});
   image.onerror=()=>image.remove();avatar.prepend(image);
  }
  const seconds=activity.activeSeconds||0;
  const active=metrics(label('Bu gün aktiv','Active today'),elapsed(seconds));
  active.append(h('progress',{value:Math.min(seconds,43200),max:43200,'aria-label':label('12 saat üzrə aktivlik','Activity out of 12 hours')}));
  const presence=available?label('Onlayn','Online'):relative(activity.lastSeen,now);
  const title=h('header',{},avatar,h('div',{class:'ownerTeamIdentity'},h('h2',{},name),h('span',{class:'ownerTeamRole '+account.role},roleName(account.role)),h('p',{},'@'+account.login+' · '+(account.gmail||'—'))),h('span',{class:'ownerTeamPresence'+(available?' online':'')},(available?'● ':'○ ')+presence));
  const lang=h('select',{'aria-label':label('Çat dili','Chat language')},h('option',{value:'az'},'Azərbaycanca'),h('option',{value:'hi'},'हिन्दी'),h('option',{value:'ur'},'اردو'));
  const current=langs[account.id];
  lang.value=['ur','hi'].includes(current)?current:'az';
  lang.onchange=async()=>{
   try{await api('/api/admin/team/accounts/'+account.id+'/chat-lang','POST',{lang:lang.value});langs[account.id]=lang.value;}
   catch(e){lang.value=langs[account.id]||(['ur','hi'].includes(current)?current:'az');error.textContent=e.message;error.hidden=false;}
  };
  const labels=new Map(products().map(p=>[p.id,p.title||p.name||p.id]));
  const details=h('dl',{class:'ownerTeamDetails'});
  const fact=(name,value)=>details.append(h('div',{},h('dt',{},name),h('dd',{},value)));
  fact(label('İlk giriş','First login'),time(activity.firstSeen));
  fact(label('Bu gün','Today'),account.role==='seller'?(activity.sellerDeliveries||0)+label(' təhvil · qazanc ',' deliveries · profit ')+(activity.profit==null?'—':'$'+Number(activity.profit).toFixed(2)):(activity.replies||0)+label(' çat cavabı · ',' chat replies · ')+(activity.deliveries||0)+label(' təhvil',' deliveries'));
  fact(label('Dil','Language'),lang);
  const panelLanguage=h('select',{'aria-label':label('Panel dili','Panel language')},
   h('option',{value:'az'},'Azərbaycan dili'),h('option',{value:'en'},'English'));
  panelLanguage.value=account.panelLang||(account.role==='seller'?'en':'az');
  panelLanguage.onchange=async()=>{
   const preferred=panelLanguage.value;panelLanguage.disabled=true;
   try{await api('/api/admin/team/accounts/'+account.id+'/panel-language','POST',{lang:preferred});account.panelLang=preferred;}
   catch(e){panelLanguage.value=account.panelLang||(account.role==='seller'?'en':'az');error.textContent=e.message;error.hidden=false;}
   finally{panelLanguage.disabled=false;}
  };
  fact(label('Panel dili','Panel language'),panelLanguage);
  fact(label('Qoşulub','Joined'),date(account.createdAt));
  const assigned=account.products||[];
  const productLine=h('div',{class:'ownerTeamProducts'},assigned.map(id=>h('span',{},labels.get(id)||id)));
  if(account.role==='seller')productLine.append(btn('✎ '+label('Məhsullar','Products')+' ('+assigned.length+')',()=>{
   const choice=chooser(assigned);
   const dialog=form(label('Məhsullar','Products'),choice.element,()=>update(account,{products:[...choice.picked]}));
   if(!getProducts()){
    window.addEventListener('mirpanel:product-catalog-loaded',choice.render,{once:true});
    dialog.addEventListener('close',()=>window.removeEventListener('mirpanel:product-catalog-loaded',choice.render),{once:true});
   }
  }),btn('＄ '+label('Qiymətlər','Prices'),guarded(async()=>{
   const {mountSellerFinance}=await import('/team-seller-finance.js?v=renewal-problem-1');
   const content=h('div');modal(label('Satıcı qiymətləri','Seller prices'),content);
   mountSellerFinance(content,{owner:true,accountId:account.id,request:(path,body)=>api(path,body?'POST':'GET',body)});
  })));
  const password=()=>{const value=input('password',{type:'password',required:true,minlength:8,autocomplete:'new-password'});form(label('Şifrə','Password'),field(label('Yeni şifrə (min 8)','New password (min 8)'),value),()=>update(account,{password:value.value}));};
  const action=h('footer',{},btn('🔑 '+label('Şifrə','Password'),password),
   btn('🔓 '+label('Bloku aç','Unlock sign-in'),guarded(async()=>{await api('/api/admin/team/accounts/'+account.id+'/unlock','POST',{});await load();})),
   btn('⏸ '+(account.blocked?label('Aktivləşdir','Unblock'):label('Blokla','Block')),guarded(async()=>{await update(account,{blocked:!account.blocked});await load();})),
   btn('🗑 '+label('Sil','Delete'),()=>form(label('Hesabı sil','Delete account'),h('p',{},'@'+account.login),()=>api('/api/admin/team/accounts/'+account.id,'DELETE'),label('Sil','Delete')),'danger'));
  const wallet=account.role==='seller'?h('div'):null;
  if(wallet)mountSellerBalance(wallet,{owner:true,sellerId:account.id,initialBalance:balances[account.id],onBalance:cents=>{balances[account.id]=cents;},request:(path,data)=>api(path,data?'POST':'GET',data)});
  return h('article',{class:'ownerTeamCard'},title,h('div',{class:'ownerTeamStats'},active,metrics(label('Bu gün giriş','Logins today'),(activity.loginCount||0)+label(' dəfə',' times')),metrics(label('Son aktivlik','Last activity'),available?label('İndi','Now'):presence),),details,productLine,wallet,action);
 }
 function draw(){
  const now=Date.parse(stats?.asOf)||Date.now(),members=stats?.members||{};
  filterButtons.forEach((button,index)=>button.setAttribute('aria-pressed',String(filters[index][0]===filter)));
  const forAccount=accounts.map(a=>[a,members[a.id]||{}]);
  const sum=fn=>forAccount.reduce((total,[account,a])=>total+fn(a,account),0);
  overview.replaceChildren(metrics(label('Cəmi işçi','Team members'),accounts.length),metrics(label('İndi onlayn','Online now'),stats?sum(a=>Number(!!a.online)):'—'),
   metrics(label('Bu gün aktiv saat (cəmi)','Total active time today'),stats?elapsed(sum(a=>a.activeSeconds||0)):'—'),
   metrics(label('Bu gün təhvil','Deliveries today'),stats?sum((a,account)=>account.role==='seller'?a.sellerDeliveries||0:a.deliveries||0):'—'));
  const q=search.value.trim().toLowerCase();
  const results=forAccount.filter(([a,m])=>(filter==='all'||a.role===filter||filter==='online'&&m.online)&&[m.name,a.login,a.gmail].some(v=>v?.toLowerCase().includes(q)));
  cards.replaceChildren(...results.map(([a,m])=>card(a,m,now)));
  status.textContent=results.length?'':label('Uyğun hesab yoxdur.','No matching accounts.');
 }
 function load(){
  read??=Promise.allSettled([api('/api/admin/team/accounts'),api('/api/admin/team/accounts/chat-langs'),api('/api/admin/team/activity'),api('/api/admin/team/seller-balance/summary')])
    .then(([list,languages,activity,wallet])=>{
     if(list.status==='rejected')throw list.reason;
     accounts=list.value.accounts;
     const selectedActor=actor.value;
     actor.replaceChildren(h('option',{value:''},label('Hamısı','All')),...accounts.map(a=>h('option',{value:a.login},a.login)));
     actor.value=accounts.some(a=>a.login===selectedActor)?selectedActor:'';
     if(languages.status==='fulfilled')langs=languages.value.langs||{};
     if(activity.status==='fulfilled')stats=activity.value;
     if(wallet.status==='fulfilled')balances=wallet.value.balances||{};
     draw();
     if(activity.status==='rejected')status.textContent=label('Aktivlik statistikası yüklənmədi.','Activity statistics could not load.');
    }).finally(()=>{read=null;});
  return read;
 }
 window.addEventListener('mirpanel:product-catalog-loaded',()=>{if(!read&&accounts.length)draw();});
 setInterval(()=>{
  if(read||document.visibilityState!=='visible'||main.classList.contains('hidden')||roster.hidden||document.querySelector('dialog[open]'))return;
  void Promise.allSettled([api('/api/admin/team/activity'),api('/api/admin/team/seller-balance/summary')]).then(([activity,wallet])=>{
   if(activity.status==='fulfilled')stats=activity.value;
   if(wallet.status==='fulfilled')balances=wallet.value.balances||{};
   draw();
  });
 },60000);
 status.textContent=label('Komanda yüklənir…','Loading team…');
 void guarded(load)();
}

function hoursForm(api,guard){
 const from=h('input',{type:'time',required:true}),to=h('input',{type:'time',required:true}),state=h('span',{class:'muted',role:'status'});
 api('/api/admin/team/hours').then(d=>{from.value=d.from;to.value=d.to;}).catch(e=>{state.textContent=e.message;});
 return h('form',{class:'teamHours',on:{submit:guard(async e=>{e.preventDefault();const d=await api('/api/admin/team/hours','POST',{from:from.value,to:to.value});from.value=d.from;to.value=d.to;state.textContent=label('Saxlanıldı ','Saved ')+d.from+'–'+d.to;})}},
  h('h2',{},label('İş saatı','Working hours')),h('p',{class:'muted'},label('Bakı vaxtı. Müştəri operatorun statusunu bu saatlara uyğun görür.','Baku time. Customers see the operator status according to these hours.')),
  h('div',{class:'toolbar'},field(label('Başlanğıc','From'),from),field(label('Son','To'),to),h('button',{class:'btn primary',type:'submit'},label('Saxla','Save'))),state);
}
function textList(api,guard,kind,title,hint,max){
 const box=h('section',{class:'teamTextList','data-team-list':kind}),list=h('div',{class:'teamTextRows'});
 const az=h('textarea',{maxlength:max,rows:2,'aria-label':title+' · AZ',placeholder:'AZ mətn'}),en=h('textarea',{maxlength:max,rows:2,'aria-label':title+' · EN',placeholder:'EN text'});
 const kindSelect=()=>kind==='quick-questions'?h('select',{'aria-label':'Növ'},h('option',{value:'question'},'Sual'),h('option',{value:'operator'},'Operator')):null;
 const type=kindSelect(),key=kind==='templates'?'templates':'questions';
 let items=[];
 async function load(){const d=await api('/api/admin/team/'+kind);items=d[key]||[];list.replaceChildren(...items.map(row));}
 // Order (templates): move one row up/down, then store the new positions.
 const move=(x,step)=>guard(async()=>{const i=items.findIndex(y=>y.id===x.id),j=i+step;if(i<0||j<0||j>=items.length)return;const next=[...items];[next[i],next[j]]=[next[j],next[i]];for(const [n,y] of next.entries())await api('/api/admin/team/'+kind+'/'+y.id,'PATCH',{az:y.az,en:y.en,sort:n,...(y.kind?{kind:y.kind}:{})});await load();});
 function row(x){const ra=h('textarea',{maxlength:max,rows:2,'aria-label':'AZ'}),re=h('textarea',{maxlength:max,rows:2,'aria-label':'EN'}),rk=kindSelect();ra.value=x.az;re.value=x.en;if(rk)rk.value=x.kind;
  return h('div',{class:'teamTextRow','data-id':x.id},ra,re,rk||'',
   kind==='templates'?h('button',{class:'btn',type:'button','aria-label':'Yuxarı',title:'Yuxarı',on:{click:move(x,-1)}},'↑'):'',kind==='templates'?h('button',{class:'btn',type:'button','aria-label':'Aşağı',title:'Aşağı',on:{click:move(x,1)}},'↓'):'',
   h('button',{class:'btn',type:'button',on:{click:guard(async()=>{await api('/api/admin/team/'+kind+'/'+x.id,'PATCH',{az:ra.value,en:re.value,...(kind==='templates'?{sort:x.sort??0}:{}),...(rk?{kind:rk.value}:{})});await load();})}},'Saxla'),
   h('button',{class:'btn danger',type:'button',on:{click:guard(async()=>{if(!confirm('Silinsin?'))return;await api('/api/admin/team/'+kind+'/'+x.id,'DELETE');await load();})}},'Sil'));}
 const add=h('button',{class:'btn primary',type:'button',on:{click:guard(async()=>{await api('/api/admin/team/'+kind,'POST',{az:az.value,en:en.value,...(kind==='templates'?{sort:items.length}:{}),...(type?{kind:type.value}:{})});az.value='';en.value='';await load();})}},'Əlavə et');
 box.append(h('h2',{},title),h('p',{class:'muted'},hint),list,h('div',{class:'teamTextRow teamTextNew'},az,en,type||'',add));
 load().catch(e=>list.replaceChildren(h('p',{class:'formError'},e.message)));return box;
}
