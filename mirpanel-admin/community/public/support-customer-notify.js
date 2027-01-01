import {createSupportNotifier} from './support-notifications.js?v=notice-1';
import {pushSupported,pushObstacle,needsHomeScreen,currentSubscription,subscribeDevice,pushChanged} from './push-device.js?v=ss-1';
import {supportQuickQuestions} from './support-faq-ui.js?v=ms-1';
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const line=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
const homeScreenSteps=['Safari-də «Paylaş» düyməsinə basın.','«Ana ekrana əlavə et» (Add to Home Screen) seçin.','Saytı ana ekrandakı ikondan açıb bu düyməyə yenidən basın.'];
export function customerNotifications(host,{call,start,getData,needLogin,open,askQuestion,openHelp}){
 const panel=host.querySelector('#aiSupportPanel'),bar=document.createElement('div');bar.className='support-notification-options';
 const sound=document.createElement('button'),test=document.createElement('button'),push=document.createElement('button'),status=document.createElement('small'),alert=document.createElement('button');
 test.textContent='Səsi sına';push.textContent='Cavab gələndə mənə bildiriş göndər';alert.className='support-customer-alert';alert.textContent='Operator cavab yazdı';alert.hidden=true;alert.type='button';alert.onclick=()=>{alert.hidden=true;open();};
 const settings=document.createElement('details'),summary=document.createElement('summary');settings.className='support-settings';summary.setAttribute('aria-label','Yardım və ayarlar');summary.title='Yardım və ayarlar';summary.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5h.01M12 12h.01M12 19h.01"/></svg>';sound.className='support-sound-icon';const preference=document.createElement('button');preference.type='button';preference.className='support-sound-preference';preference.setAttribute('role','switch');preference.onclick=()=>sound.click();const label=()=>{sound.setAttribute('aria-label',sound.textContent);sound.title=sound.textContent;preference.textContent='Bildiriş səsi';preference.setAttribute('aria-label',sound.textContent);preference.setAttribute('aria-checked',sound.getAttribute('aria-pressed')||'false');};new MutationObserver(label).observe(sound,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-pressed']});settings.addEventListener('toggle',()=>{if(settings.open)alert.hidden=true;});bar.append(preference,test,push,status);settings.append(summary,bar);const header=panel.querySelector('header');if(header){const sizing=['#aiSupportMinimize','#aiSupportMaximize'].map(id=>header.querySelector(id)).filter(Boolean);header.insertBefore(settings,header.querySelector('#aiSupportClose'));sound.hidden=true;bar.append(sound,...sizing);}else panel.append(settings,sound);const outside=e=>{if(!settings.contains(e.target))settings.open=false;};const escape=e=>{if(e.key==='Escape'&&settings.open){e.preventDefault();e.stopPropagation();settings.open=false;summary.focus();}};document.addEventListener('pointerdown',outside);panel.addEventListener('keydown',escape,true);host.append(alert);status.setAttribute('role','status');const notifier=createSupportNotifier(sound,status,test,{site:true});let cursor=null,answered=null,actor=null,busy=false,alertTimer;const chatOpen=()=>host.querySelector('#aiSupportToggle')?.getAttribute('aria-expanded')==='true';const closeAlert=e=>{if(e.detail===true)alert.hidden=true;else if(pushOn===null&&invites().length)void readPush();};window.addEventListener('mirpanel:support-open',closeAlert);
 if(askQuestion){
  const heading=document.createElement('strong');heading.textContent='Tez-tez verilən suallar';
  const questions=supportQuickQuestions.map(question=>{
   const button=document.createElement('button');button.type='button';button.textContent=question;
   button.onclick=()=>{settings.open=false;askQuestion(question);};return button;
  });
  if(openHelp){const all=document.createElement('button');all.type='button';all.textContent='Bütün suallar və cavablar';all.onclick=()=>{settings.open=false;openHelp();};questions.push(all);}
  bar.prepend(heading,...questions);
 }
 push.setAttribute('role','switch');push.type='button';
 let pushOn=null,inviteNote=null;
 // The button inside a message (the greeting, or an operator's invitation) is this same switch.
 const invites=()=>[...panel.querySelectorAll('.sc-notify')];
 function paintInvite(box){
  if(pushOn){const done=node('div','Bildirişlər aktivdir','sc-notify-done');done.insertAdjacentHTML('afterbegin',line('m5 12.5 4.5 4.5L19 7.5'));box.replaceChildren(done);return;}
  const ask=node('button',null,'mp-problem-open sc-notify-button');ask.type='button';ask.disabled=busy;ask.append(node('span',box.dataset.greeting?'Cavab gələndə bildiriş al':'Bildirişləri aktiv et'));
  ask.insertAdjacentHTML('afterbegin',line('M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0'));ask.insertAdjacentHTML('beforeend',line('m9 5 7 7-7 7'));
  // A browser that already allowed it is asked first, so the finished state never follows a button.
  if(pushOn===null&&pushSupported()&&Notification.permission==='granted')ask.style.visibility='hidden';
  ask.onclick=()=>void inviteEnable(box.dataset.greeting);box.replaceChildren(ask);
  // The reason stands under the button that was pressed.
  if(inviteNote&&inviteNote.greeting===box.dataset.greeting){const note=node('div',null,'sc-notify-note');note.setAttribute('role','status');note.append(node('span',inviteNote.text));if(inviteNote.steps){const list=node('ol');for(const step of inviteNote.steps)list.append(node('li',step));note.append(list);}box.append(note);}
 }
 const paintInvites=()=>invites().forEach(paintInvite);
 async function inviteEnable(greeting){
  if(busy)return;
  if(getData().authenticated!==true&&!getData().thread){needLogin?.();return;}
  const reason=pushObstacle();
  if(reason){inviteNote=needsHomeScreen()?{text:'iPhone-da bildiriş üçün saytı ana ekrana əlavə edin:',steps:homeScreenSteps,greeting}:{text:reason+'.',greeting};paintInvites();return;}
  inviteNote=null;const failed=await enable();
  if(failed){inviteNote={text:failed,greeting};paintInvites();}
 }
 const paintPush=on=>{pushOn=on;if(on)inviteNote=null;paintInvites();push.setAttribute('aria-checked',String(on));push.textContent=on?'Cavab gələndə bildiriş göndər':'Cavab gələndə mənə bildiriş göndər';};paintPush(false);pushOn=null;
 if(!pushSupported()){push.disabled=true;status.textContent=pushObstacle()+'; sayt daxilində yazışma işləyir.';}
 // The switch shows what this browser really has, also when it was turned on or off in Profilim.
 async function readPush(){
  if(busy||!pushSupported())return;
  try{const sub=await currentSubscription(),on=sub&&Notification.permission==='granted'?(await call('push/state',{endpoint:sub.endpoint})).enabled===true:false;if(!busy)paintPush(on);}catch{/* The last known state stays. */if(pushOn===null)paintPush(false);}
 }
 const profileChange=e=>{if(e.detail?.source!=='chat')void readPush();};window.addEventListener('mirpanel:push-changed',profileChange);
 settings.addEventListener('toggle',()=>{if(settings.open)void readPush();});
 // Returns the reason when it did not work.
 async function enable(){
  if(busy||!pushSupported())return pushObstacle();busy=true;push.disabled=true;paintInvites();
  try{
   const permission=await Notification.requestPermission();if(permission!=='granted'){status.textContent='Bildiriş icazəsi verilmədi. Yazışma saytda davam edir.';return permission==='denied'?pushObstacle()+'.':'İcazə verilmədi. İstəsəniz, düyməyə yenidən basın.';}
   await start();const thread=getData().thread;if(!thread)throw Error('Əvvəl dəstək müraciəti açın.');
   const config=await call('push/config'),sub=await subscribeDevice(config.publicKey);
   await call('push/subscribe',{threadId:thread.id,subscription:sub.toJSON()});status.textContent='Cavab bildirişləri aktivdir. Çatdırılma cihaz və brauzer ayarlarından asılıdır.';busy=false;paintPush(true);pushChanged('chat');return '';
  }catch(e){return status.textContent=e.message||'Bildiriş qoşulmadı. Yazışma saytda işləyir.';}finally{busy=false;push.disabled=false;paintInvites();}
 }
 push.onclick=async()=>{if(busy||!pushSupported())return;if(push.getAttribute('aria-checked')!=='true'){await enable();return;}busy=true;push.disabled=true;try{
  {const sub=await currentSubscription();if(sub){await call('push/disable',{endpoint:sub.endpoint});await sub.unsubscribe();}paintPush(false);status.textContent='Sistem bildirişləri söndürüldü.';pushChanged('chat');}
 }catch(e){status.textContent=e.message||'Bildiriş söndürülmədi. Yenidən cəhd edin.';}finally{busy=false;push.disabled=false;}};
 return {playOrder:()=>notifier.playOrder(),invite(greeting){const box=node('div',null,'sc-notify');if(greeting)box.dataset.greeting='true';paintInvite(box);if(pushOn===null)void readPush();return box;},async update(data){const id=data.thread?.id;if(!id)return;const rows=(data.messages||[]).filter(m=>m.sender==='staff'||m.sender==='bot'),max=rows.reduce((n,m)=>BigInt(m.seq)>BigInt(n)?m.seq:n,'0');const last=rows.reduce((n,m)=>m.sender==='staff'&&BigInt(m.seq)>n?BigInt(m.seq):n,0n);if(actor!==id){actor=id;cursor=null;}const fresh=cursor!==null&&last>answered;answered=cursor===null||last>answered?last:answered;rows.sort((a,b)=>BigInt(a.seq)<BigInt(b.seq)?-1:1);await notifier.update({actor:'customer:'+id,event_seq:max,events:rows});if(cursor===null||BigInt(max)>BigInt(cursor))cursor=max;if(fresh&&!chatOpen()){alert.hidden=false;clearTimeout(alertTimer);alertTimer=setTimeout(()=>alert.hidden=true,5000);}},async accountChange(){alert.hidden=true;actor=null;cursor=null;paintPush(false);try{const sub=await currentSubscription();if(sub){await call('push/disable',{endpoint:sub.endpoint}).catch(()=>{});await sub.unsubscribe();}}catch{}},stop(){clearTimeout(alertTimer);window.removeEventListener('mirpanel:push-changed',profileChange);window.removeEventListener('mirpanel:support-open',closeAlert);document.removeEventListener('pointerdown',outside);panel.removeEventListener('keydown',escape,true);notifier.stop();alert.remove();settings.remove();sound.remove();}};
}
