const labels=()=>window.MirpanelTeamI18n;
const t=k=>labels().settings(k);
const team=()=>window.MirpanelTeam;
const node=(tag,text,attrs={})=>{const n=document.createElement(tag);for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);if(text)n.textContent=text;return n;};
const button=(text,run,primary=false)=>{const n=node('button',text,{class:'btn'+(primary?' primary':''),type:'button'});n.onclick=run;return n;};
const field=(label,input)=>{const l=node('label',label);l.append(input);return l;};
const input=(type,attributes={})=>node('input',null,{type,...attributes});
const select=choices=>{const n=node('select');for(const [value,label] of choices)n.append(new Option(label,value));return n;};
const tabs=[['profile','👤'],['email','📧'],['sounds','🔔'],['status','🟢'],['language','🌐'],['security','🔒']];
let page,dispose;
export function openTeamSettings({api,profile,tab='profile',toast,token,onClose}){
 if(!team())return;
 if(!tabs.some(([k])=>k===tab))tab='profile';
 dispose?.();
 if(!document.getElementById('team-settings-page-style'))document.head.append(node('link',null,{id:'team-settings-page-style',rel:'stylesheet',href:'/team-settings-page.css?v=1'}));
 const shell=document.querySelector('.main')??document.querySelector('main')??document.body;
 page=node('section',null,{class:'teamSettingsPage','data-team-no-translate':''});
 const activePage=page;
 const nav=node('nav',null,{'aria-label':t('title')}),body=node('div'),header=node('h2',t('title')),content=node('section'),status=node('p',null,{role:'status'});
 const close=button(t('close'),()=>onClose?onClose():dispose?.());
 page.append(nav,body);body.append(header,close,content,status);shell.append(page);document.documentElement.classList.add('teamSettingsOpen');
 let current=tab,local=null,turn=0;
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
 const patch=async(data)=>{const result=await send('',data);local={...local,...result};window.MirpanelTeamPreferences?.apply(result);};
 function toggle(key,label){
  const box=input('checkbox',{role:'switch'});box.checked=!!local[key];
  box.onchange=()=>void perform(async()=>{box.disabled=true;try{await patch({[key]:box.checked});}catch(e){box.checked=!!local[key];throw e;}finally{box.disabled=false;}});
  return field(t(label),box);
 }
 function labelledSelect(key,label,values){
  const n=select(values);n.value=local[key]??(key==='second_currency'?'none':'online');
  n.onchange=()=>void perform(async()=>{n.disabled=true;try{await patch({[key]:n.value});}catch(e){n.value=local[key]??'none';throw e;}finally{n.disabled=false;}});
  return field(t(label),n);
 }
 async function draw(){
  if(!activePage.isConnected)return;
  const revision=++turn;
  header.textContent=t('title');close.textContent=t('close');
  nav.replaceChildren(...tabs.map(([k,icon])=>{
   const b=button(icon+' '+t(k),()=>{current=k;status.textContent='';void draw();});b.setAttribute('aria-current',String(k===current));return b;
  }));
  content.replaceChildren(node('h3',t(current)));
  if(!local)return;
  if(current==='profile'){
   const p=node('div');content.append(p);
   const role=team().role==='seller'?labels().t('role.seller'):labels().t('role.staff');
   const values=team().role==='seller'?[role,...(local.products??[]).map(x=>labels().display(x))].join(' · '):role;
   const roleInput=input('text',{readonly:'',value:values});content.append(field(t('role'),roleInput));await profile(p);
  }else if(current==='email'){
   const mail=input('email',{autocomplete:'email',maxlength:200});mail.value=local.email??'';
   const form=node('form');const save=button(t('verify'),()=>{},true);save.type='submit';
   form.append(field(t('gmail'),mail),save);form.onsubmit=e=>{e.preventDefault();void perform(async()=>{save.disabled=true;try{await send('/send-verification',{email:mail.value});await refresh();await draw();}finally{save.disabled=false;}},'verificationSent');};
   const test=button(t('testEmail'),()=>void perform(async()=>{test.disabled=true;try{await send('/test-email',{});}finally{test.disabled=false;}},'testSent'));
   test.disabled=!local.email_verified_at;
   const threshold=input('number',{min:1,max:100});threshold.value=local.stock_threshold;
   threshold.onchange=()=>void perform(()=>patch({stock_threshold:Number(threshold.value)}));
   content.append(form,node('p',t(local.email_verified_at?'verified':'unverified')),test,toggle('notify_order','newOrder'),toggle('notify_stock','stock'),
    field(t('threshold'),threshold),toggle('notify_expiry','expiry'),toggle('notify_daily','daily'));
  }else if(current==='sounds')content.append(toggle('sound_order','orderSound'),toggle('sound_chat','chatSound'));
  else if(current==='status')content.append(labelledSelect('status','status',['online','busy','offline'].map(k=>[k,t(k)])));
  else if(current==='language'){
   const lang=select([['az','AZ'],['en','EN']]);lang.value=labels().lang();
   lang.onchange=()=>document.querySelector('.teamLangSwitch [data-lang="'+lang.value+'"]')?.click();
   content.append(field(t('language'),lang),labelledSelect('second_currency','currency',[['none',t('none')],['INR','INR'],['PKR','PKR']]));
  }else{
   const form=node('form'),old=input('password',{autocomplete:'current-password',required:''}),next=input('password',{autocomplete:'new-password',required:'',minlength:10,maxlength:200});
   const save=button(t('changePassword'),()=>{},true);save.type='submit';
   async function change(path,payload){const r=await send(path,payload);team().csrfToken=r.csrfToken;document.dispatchEvent(new Event('mirpanel:team-session-renewed'));}
   form.append(field(t('currentPassword'),old),field(t('newPassword'),next),save);
   form.onsubmit=e=>{e.preventDefault();void perform(async()=>{save.disabled=true;try{await change('/password',{currentPassword:old.value,newPassword:next.value});form.reset();}finally{save.disabled=false;}});};
   const others=button(t('signout'),()=>void perform(async()=>{others.disabled=true;try{await change('/signout-others',{});}finally{others.disabled=false;}}));
   content.append(form,others);
  }
  if(revision!==turn)return;
 }
 const change=()=>void draw();
 const leave=e=>{if(e.target.closest('.navBtn:not(.teamSettingsNav)'))dispose?.();};
 dispose=()=>{document.removeEventListener('click',leave,true);document.removeEventListener('mirpanel:team-language',change);page?.remove();page=null;document.documentElement.classList.remove('teamSettingsOpen');dispose=null;};
 document.addEventListener('click',leave,true);document.addEventListener('mirpanel:team-language',change);
 void draw();
 void (async()=>{
  try{await refresh();await draw();
   if(current==='email'&&token&&activePage.isConnected){
    delete window.MirpanelTeamVerificationToken;
    await perform(async()=>{await send('/verify',{token});await refresh();await draw();},'verified');
   }
  }catch(e){status.textContent=codeText(e);toast?.(status.textContent,'error');}
 })();
 return ()=>{if(activePage.isConnected)dispose?.();};
}
