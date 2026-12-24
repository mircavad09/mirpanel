import {mountIdentityCard,mountIdentityReview,settingsIcon} from './team-identity-ui.js?v=vs-1';
export const profilePhotoIcon=()=>settingsIcon('camera');
const labels=()=>window.MirpanelTeamI18n;
const team=()=>window.MirpanelTeam;
const t=k=>labels().t('team.settings.'+k,team()?.role==='seller'?'en':'az');
const node=(tag,text,attrs={})=>{const n=document.createElement(tag);for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);if(text)n.textContent=text;return n;};
const button=(text,run,primary=false)=>{const n=node('button',text,{class:'btn'+(primary?' primary':''),type:'button'});n.onclick=run;return n;};
const field=(label,input)=>{const l=node('label',label);l.append(input);return l;};
const input=(type,attributes={})=>node('input',null,{type,...attributes});
const select=choices=>{const n=node('select');for(const [value,label] of choices)n.append(new Option(label,value));return n;};
const storageKey='mirpanel.team.settings-tab';
const title=t;
function section(heading,...children){
 const box=node('section',null,{class:'teamSettingsCard'});
 if(heading)box.append(node('h4',heading));
 box.append(...children);
 return box;
}
function savedTab(){
 try{return localStorage.getItem(storageKey);}catch{return null;}
}
export function chatLanguageField(api,onError){
 const path='/api/team/chat/lang';
 const en=team()?.role==='seller';
 const control=select(en?[['az','Azerbaijani'],['hi','Hindi'],['ur','Urdu']]:[['az','Azərbaycanca'],['hi','हिन्दी'],['ur','اردو']]);
 const caption=en?'Chat language':'Çat dili';
 control.setAttribute('aria-label',caption);
 const row=field(caption,control);row.className='teamSettingsRow';
 control.disabled=true;
 let current='az';
 void api(path).then(({lang})=>{
  current=lang;control.value=lang;control.disabled=false;
 }).catch(onError);
 control.onchange=async()=>{
  control.disabled=true;
  try{
   const {lang}=await api(path,{method:'POST',body:{lang:control.value}});
   current=lang;document.dispatchEvent(new Event('mirpanel:team-chat-language'));
  }catch(e){control.value=current;onError(e);}
  finally{control.disabled=false;}
 };
 return row;
}
let page,dispose;
export function openTeamSettings({api,profile,tab,toast,token,onClose,ownerSecurity}){
 const owner=!team(),en=team()?.role==='seller';
 const tabs=['profile',...(owner?['id']:[]),'alerts',...(!owner||ownerSecurity?['security']:[])];
 const name=k=>k==='id'?'Vəsiqələr':title(k);
 tab=token||tab==='email'?'alerts':tab??savedTab();
 if(!tabs.includes(tab))tab='profile';
 dispose?.();
 let stylesheet=document.getElementById('team-settings-page-style');
 if(!stylesheet){stylesheet=node('link',null,{id:'team-settings-page-style',rel:'stylesheet',href:'/team-settings-page.css?v=vs-1'});document.head.append(stylesheet);}
 const modal=node('dialog',null,{class:'teamSettingsModal','aria-label':t('title')});
 page=node('section',null,{class:'teamSettingsPage','data-team-no-translate':''});
 const activePage=page;
 const nav=node('nav',null,{'aria-label':t('title')}),header=node('header',null,{class:'teamSettingsHeader'}),
  heading=node('h2',t('title')),content=node('div',null,{class:'teamSettingsContent'}),status=node('p',null,{role:'status'});
 const close=button('',()=>onClose?onClose():dispose?.());
 close.append(settingsIcon('x'));
 header.append(heading,close);page.append(header,nav,content,status);
 modal.append(page);document.body.append(modal);
 const reveal=()=>{if(modal.isConnected&&!modal.open)modal.showModal();};
 if(stylesheet.sheet)reveal();else{stylesheet.addEventListener('load',reveal,{once:true});stylesheet.addEventListener('error',reveal,{once:true});}
 modal.addEventListener('cancel',e=>{e.preventDefault();close.click();});
 let current=tab,local=null,identityCleanup,drawVersion=0,reviewCount=0,countBadge;
 const updateCount=count=>{reviewCount=count;if(countBadge){countBadge.textContent=String(count);countBadge.hidden=!count;}};
 const codeText=e=>t(e.code||'TEAM_SETTINGS_UNAVAILABLE');
 const send=(path,data)=>api('/api/team/settings'+path,{method:'POST',body:data});
 const refresh=async()=>{
  local=await api('/api/team/settings');
  window.MirpanelTeamPreferences?.apply(local);
 };
 async function perform(run,success='saved'){
  status.textContent='';
  try{await run();status.textContent=t(success);}
  catch(e){status.textContent=codeText(e);}
 }
 const patch=async(data)=>{const result=await send('',data);const applied=Object.fromEntries(Object.keys(data).map(key=>[key,result[key]]));local={...local,...applied};window.MirpanelTeamPreferences?.apply(applied);};
 function toggle(key,label,control){
  const box=input('checkbox',{role:'switch','aria-label':label});box.checked=!!local[key];
  box.onchange=()=>void perform(async()=>{box.disabled=true;try{await patch({[key]:box.checked});}catch(e){box.checked=!!local[key];throw e;}finally{box.disabled=false;}});
  const row=node('div',null,{class:'teamSettingsRow'});
  const switchLabel=node('label',label,{class:'teamSettingsToggle'});
  switchLabel.append(box);
  row.append(switchLabel);
  if(control)row.append(control);
  return row;
 }
 function labelledSelect(key,label,values){
  const n=select(values);n.value=local[key]??(key==='second_currency'?'none':'online');
  n.onchange=()=>void perform(async()=>{n.disabled=true;try{await patch({[key]:n.value});}catch(e){n.value=local[key]??'none';throw e;}finally{n.disabled=false;}});
  const row=field(title(label),n);row.className='teamSettingsRow';return row;
 }
 async function draw(){
  if(!activePage.isConnected)return;
  const version=++drawVersion;
  identityCleanup?.();identityCleanup=null;
  heading.textContent=en?'Settings':'Tənzimləmələr';close.setAttribute('aria-label',t('close'));
  nav.setAttribute('aria-label',t('title'));
  nav.replaceChildren(...tabs.map(k=>{
   const b=button('',()=>{
    current=k;status.textContent='';
    try{localStorage.setItem(storageKey,k);}catch{}
    void draw();
    nav.querySelector('[aria-current=true]')?.focus({preventScroll:true});
   });
   b.append(settingsIcon(k),name(k));
   if(k==='id'){countBadge=node('span',String(reviewCount),{class:'teamSettingsCount'});countBadge.hidden=!reviewCount;b.append(countBadge);}
   b.setAttribute('aria-current',String(k===current));return b;
  }));
  content.replaceChildren();
  if(!local)return;
  if(current==='profile'){
   const p=section();
   const role=owner?'Admin':labels().t(en?'role.seller':'role.staff',en?'en':'az');
   const values=en?[role,...(local.products??[]).map(x=>labels().display(x,'en'))].join(' · '):role;
   const work=node('div',null,{class:'teamSettingsWork',role:'group','aria-label':t('status')});
   for(const key of ['online','busy','offline']){
    const option=button(t(key),()=>void perform(async()=>{
     for(const item of work.children)item.disabled=true;
     try{await patch({status:key});}
     finally{for(const item of work.children){item.disabled=false;item.setAttribute('aria-pressed',String(item.dataset.value===(local.status??'online')));}}
    }));
    option.dataset.value=key;option.setAttribute('aria-pressed',String(key===(local.status??'online')));work.append(option);
   }
   const lang=select([['az','AZ'],['en','EN']]);lang.value=labels().lang();lang.setAttribute('aria-label',title('languageLabel'));
   lang.onchange=()=>document.querySelector('.teamLangSwitch [data-lang="'+lang.value+'"]')?.click();
   const language=field(title('languageLabel'),lang);language.className='teamSettingsRow';
   const chatLanguage=chatLanguageField(api,e=>{status.textContent=codeText(e);});
   const identity=section();
   content.append(p,...(owner?[section(null,chatLanguage)]:[identity,section(null,work,language,chatLanguage,labelledSelect('second_currency','currency',[['none',t('none')],['INR','INR'],['PKR','PKR']]))]));
   await profile(p,undefined,values);
   if(!owner&&version===drawVersion&&identity.isConnected){
    const badge=node('span',null,{class:'teamSettingsVerified teamSettingsProfileVerified',hidden:''});
    p.querySelector('.teamSettingsProfileHeader')?.append(badge);
    identityCleanup=mountIdentityCard(identity,{api,en,onStatus:(verified,label)=>{badge.hidden=!verified;badge.replaceChildren(settingsIcon('check'),label);}});
   }
  }else if(current==='id'){
   identityCleanup=mountIdentityReview(content,{api,onCount:updateCount});
  }else if(current==='alerts'){
   const mail=input('email',{autocomplete:'email',maxlength:200});mail.value=local.email??'';
   const form=node('form');const save=button(t('verify'),()=>{},true);save.type='submit';
   const gmail=node('label'),caption=node('span',t('gmail'));
   if(local.email_verified_at){caption.append(' ',node('span',title('verifiedBadge'),{class:'teamSettingsVerified'}));}
   gmail.append(caption,mail);
   form.onsubmit=e=>{e.preventDefault();void perform(async()=>{save.disabled=true;try{await send('/send-verification',{email:mail.value});await refresh();await draw();}finally{save.disabled=false;}},'verificationSent');};
   const test=button(title('test'),async()=>{
    status.textContent='';test.disabled=true;
    try{
     const result=await send('/test-email',{});
     status.textContent=result.queued?(en?'Test email queued.':'Sınaq məktubu növbəyə əlavə edildi.'):t('testSent');
    }catch(e){status.textContent=codeText(e);}
    finally{test.disabled=false;}
   });
   test.disabled=!local.email_verified_at;
   const actions=node('div',null,{class:'teamSettingsSplit'});actions.append(save,test);form.append(gmail,actions);
   const threshold=input('number',{min:1,max:100,'aria-label':t('threshold'),title:t('threshold'),class:'teamSettingsThreshold'});threshold.value=local.stock_threshold;
   threshold.onchange=()=>void perform(async()=>{threshold.disabled=true;try{await patch({stock_threshold:Number(threshold.value)});}catch(e){threshold.value=local.stock_threshold;throw e;}finally{threshold.disabled=false;}});
   const rows=[['notify_order',t('newOrder')],['notify_stock',title('stockAlert'),Object.hasOwn(local,'stock_threshold')?threshold:null],
    ['notify_expiry',t('expiry')],['notify_daily',t('daily')]];
   const sounds=[['sound_order',t('orderSound')],['sound_chat',title('chatAlert')]];
   const allowed=entries=>entries.filter(([key])=>Object.hasOwn(local,key)).map(args=>toggle(...args));
   content.append(owner?section(name('alerts'),...allowed(rows)):section(title('emailCard'),form,...allowed(rows)));
   const soundRows=allowed(sounds);if(soundRows.length)content.append(section(t('sounds'),...soundRows));
  }else if(owner){
   content.append(section(null,ownerSecurity()));
  }else{
   const form=node('form'),old=input('password',{autocomplete:'current-password',required:''}),next=input('password',{autocomplete:'new-password',required:'',minlength:10,maxlength:200});
   const save=button(t('changePassword'),()=>{},true);save.type='submit';
   async function change(path,payload){const r=await send(path,payload);team().csrfToken=r.csrfToken;document.dispatchEvent(new Event('mirpanel:team-session-renewed'));}
   form.append(field(t('currentPassword'),old),field(t('newPassword'),next),save);
   form.onsubmit=e=>{e.preventDefault();void perform(async()=>{save.disabled=true;try{await change('/password',{currentPassword:old.value,newPassword:next.value});form.reset();}finally{save.disabled=false;}});};
   const others=button(t('signout'),()=>void perform(async()=>{others.disabled=true;try{await change('/signout-others',{});}finally{others.disabled=false;}}));
   others.prepend(settingsIcon('exit'));
   content.append(section(t('changePassword'),form),section(title('devices'),others));
  }
 }
 const change=()=>void draw();
 const leave=e=>{if(e.target.closest('.navBtn:not(.teamSettingsNav)'))dispose?.();};
 dispose=()=>{identityCleanup?.();document.removeEventListener('click',leave,true);document.removeEventListener('mirpanel:team-language',change);modal.remove();page=null;dispose=null;};
 document.addEventListener('click',leave,true);document.addEventListener('mirpanel:team-language',change);
 void draw();
 void (async()=>{
  try{await refresh();await draw();
   if(owner&&activePage.isConnected&&current!=='id')void api('/api/team/identity').then(({rows})=>updateCount(rows.filter(row=>row.document?.state==='pending').length)).catch(()=>{});
   if(token&&activePage.isConnected){
    delete window.MirpanelTeamVerificationToken;
    await perform(async()=>{await send('/verify',{token});await refresh();await draw();},'verified');
   }
  }catch(e){status.textContent=codeText(e);toast?.(status.textContent,'error');}
 })();
 return ()=>{if(activePage.isConnected)dispose?.();};
}
