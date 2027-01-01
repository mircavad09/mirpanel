// SS-1 A: the support button, the customer's calm messages, "Məhsulu seç" and the notification invitation.
// Real server and real pages; the browser's own push service is replaced, nothing leaves this computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes,randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {openProfile,addCustomer,CUSTOMER} from './pf1-site.mjs';
import {supportCustomer,supportStaff} from '../../mirpanel-admin/community/private-support.mjs';

const S='mirpanel_community.',out=process.env.MIRPANEL_SS1_SHOTS;
const GREETING='Salam, xoş gəlmisiniz! Sualınızı yazın, operator cavab verəcək.',INVITE='Cavab yazanda xəbəriniz olsun deyə bildirişləri aktiv edin.';
const person=n=>({id:'s'+n,email:'numune'+n+'@example.com',password:'Test-Pass-123'});
const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const curve=createECDH('prime256v1');curve.generateKeys();
// `answer`: what the person presses in the browser's own question; `none`: a browser without notifications.
const fakePush=({answer,none,endpoint,p256dh,auth})=>{
 if(window!==top||!location.protocol.startsWith('http'))return;
 if(none){delete window.PushManager;delete window.Notification;return;}
 let permission=sessionStorage.getItem('fake.permission')||'default';window.asked=0;
 Object.defineProperty(Notification,'permission',{configurable:true,get:()=>permission});
 Notification.requestPermission=async()=>{window.asked++;permission=answer;sessionStorage.setItem('fake.permission',answer);return answer;};
 const sub={endpoint,options:{},toJSON:()=>({endpoint,keys:{p256dh,auth}}),unsubscribe:async()=>true};
 PushManager.prototype.getSubscription=async()=>sessionStorage.getItem('fake.sub')?sub:null;
 PushManager.prototype.subscribe=async()=>{sessionStorage.setItem('fake.sub','1');return sub;};
};
async function run(check,people=0){
 const site=await openProfile(),{pool,front}=site;if(out)await mkdir(out,{recursive:true});
 for(let n=1;n<=people;n++)await addCustomer(pool,{...person(n),name:'Nümunə '+n});
 const open=async(who,{push={answer:'granted'},width=390,motion='reduce',...options}={})=>{
  const context=await site.context({viewport:{width,height:850},reducedMotion:motion,...options},who);
  if(push)await context.addInitScript(fakePush,{endpoint:'https://fcm.googleapis.com/fcm/send/'+(who?.id||'guest')+width,p256dh:curve.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url'),...push});
  const page=await context.newPage();await page.goto(front.origin+'/',{waitUntil:'domcontentloaded'});
  await page.locator('#aiSupportToggle').waitFor();await page.waitForFunction(()=>document.querySelector('#supportWidget')?.dataset.privateSupport);return page;
 };
 const chat=async page=>{await page.evaluate(()=>{const b=document.querySelector('#aiSupportToggle');if(b.getAttribute('aria-expanded')!=='true')b.click();});await page.locator('#aiSupportPanel.is-open').waitFor();return page.locator('#aiSupportPanel');};
 const thread=async id=>(await pool.query(`select id from ${S}support_threads where user_id=$1`,[id])).rows[0]?.id;
 const live=async id=>pool.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:id})]);
 const staff=async(id,body,extra={})=>{const t=await thread(id);await supportStaff(pool,'owner','claim',{threadId:t,requestId:randomUUID()});await supportStaff(pool,'owner','send',{threadId:t,clientId:randomUUID(),body,...extra});await live(t);};
 const shot=async(page,name)=>{if(out)await page.screenshot({path:out+'/chat-'+name+'.png'});};
 try{await check({site,pool,front,open,chat,thread,live,staff,shot});assert.deepEqual(site.errors,[]);}finally{await site.close();}
}

test('greeting and invitation: once, asked only on a press, and a plain reason when it cannot work',{timeout:115000},()=>run(async({pool,front,open,chat,thread,staff,shot})=>{
 // First visit: one greeting with the button; the browser is not asked before the press.
 const page=await open(CUSTOMER),panel=await chat(page);
 const button=panel.getByRole('button',{name:'Cavab gələndə bildiriş al'});await button.waitFor();await panel.getByText(GREETING,{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>asked),0);await shot(page,'1-first-390');
 await button.click();await panel.getByText('Bildirişlər aktivdir',{exact:true}).waitFor();assert.equal(await button.count(),0);assert.equal(await page.evaluate(()=>asked),1);
 assert.equal((await pool.query(`select 1 from ${S}support_push_devices`)).rowCount,1,'the existing subscription is used');await shot(page,'2-active-390');
 // Opened again: active at once, no second greeting.
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#supportWidget')?.dataset.privateSupport);await chat(page);await panel.getByText('Bildirişlər aktivdir',{exact:true}).waitFor();
 const greetings=async id=>(await pool.query(`select 1 from ${S}support_messages m join ${S}support_threads t on t.id=m.thread_id where t.user_id=$1 and m.sender='bot' and m.body like 'Salam%'`,[id])).rowCount;
 assert.equal(await greetings(CUSTOMER.id),1);
 // The operator's invitation shows the finished state to a customer who already has it.
 await staff(CUSTOMER.id,INVITE,{problemAction:'notify'});await panel.getByText(INVITE,{exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('#aiSupportPanel .sc-notify-done').length===2);assert.equal(await panel.locator('.sc-notify-button').count(),0);await page.context().close();

 // A customer greeted with the earlier words gets no second greeting.
 const old=(await supportCustomer(pool,{userId:'s1'},'start')).thread.id;
 await pool.query(`update ${S}support_messages set body='Salam 👋 MirPanel-ə xoş gəlmisiniz. Nə ilə kömək edə bilərəm?',problem_payload=null where thread_id=$1 and sender='bot'`,[old]);
 await pool.query(`update ${S}support_threads set status='closed' where id=$1`,[old]);await supportCustomer(pool,{userId:'s1'},'start');
 assert.equal(await greetings('s1'),1);

 const reason=async(who,options,text)=>{
  const p=await open(who,options),box=await chat(p),ask=box.getByRole('button',{name:'Cavab gələndə bildiriş al'});await ask.click();await box.locator('.sc-notify-note').getByText(text).waitFor();
  assert.equal(await box.locator('.sc-notify-note').count(),1,'only under the button that was pressed');assert.equal(await box.getByText('Bildirişlər aktivdir',{exact:true}).count(),0);return p;
 };
 const denied=await reason(CUSTOMER,{push:{answer:'denied'}},'Brauzer bildirişləri bağlayıb');await shot(denied,'3-denied-390');await denied.context().close();
 const later=await reason(CUSTOMER,{push:{answer:'default'}},'İcazə verilmədi');await later.context().close();
 const none=await reason(CUSTOMER,{push:{none:true}},'Bu brauzer bildirişləri dəstəkləmir');await none.context().close();
 const apple=await reason(CUSTOMER,{push:{none:true},userAgent:iphone},'saytı ana ekrana əlavə edin');assert.equal(await apple.locator('.sc-notify-note li').count(),3);await shot(apple,'4-iphone-390');await apple.context().close();
 // A guest: whatever is pressed leads to the sign-in question, never to an error or a dead button.
 const guest=await open(null),box=await chat(guest);await guest.waitForTimeout(600);
 for(const ask of await box.locator('.sc-notify-button').all()){await ask.click();await box.locator('.sc-notify-note, a[href*="hesab"]').first().waitFor();}
 assert.equal(await guest.evaluate(()=>asked),0);await shot(guest,'5-guest-390');await guest.context().close();
},1));

for(const width of [1280,390])test('button, number, five second line and message colours at '+width+' px',{timeout:115000},()=>run(async({site,pool,open,chat,thread,live,staff,shot})=>{
 const page=await open(CUSTOMER,{width,motion:'no-preference'}),toggle=page.locator('#aiSupportToggle');
 const place=()=>toggle.evaluate(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);});
 await page.waitForTimeout(1500);const still=await place();
 // No operator at the desk: no green dot. The circle is flat gold.
 assert.equal(await toggle.locator('.support-launcher-dot').isVisible(),await toggle.getAttribute('data-operator-here')==='true');
 assert.equal(await toggle.locator('.support-launcher-circle').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(245, 201, 61)');await shot(page,'button-1-'+width);
 await supportCustomer(pool,{userId:CUSTOMER.id},'start');const id=await thread(CUSTOMER.id);
 await supportCustomer(pool,{userId:CUSTOMER.id},'send',{threadId:id,clientId:randomUUID(),body:'Hesabıma girə bilmirəm'});
 let panel=await chat(page);await panel.getByText('Hesabıma girə bilmirəm',{exact:true}).waitFor();
 // Found and measured in one step: a chat that is being redrawn swaps its nodes.
 const colours=text=>page.waitForFunction(text=>{
  const n=[...document.querySelectorAll('#aiSupportPanel .sc-bubble *')].find(x=>x.isConnected&&!x.children.length&&x.textContent.trim()===text);if(!n)return null;
  let b=n;while(b&&getComputedStyle(b).backgroundColor==='rgba(0, 0, 0, 0)')b=b.parentElement;
  return [getComputedStyle(b).backgroundColor,getComputedStyle(n).color,getComputedStyle(n).fontFamily];},text).then(x=>x.jsonValue());
 const [back,ink,font]=await colours('Hesabıma girə bilmirəm');assert.equal(back,'rgb(19, 77, 55)');assert.ok(ink.match(/\d+/g).slice(0,3).every(x=>Number(x)>=220),ink);assert.match(font,/system-ui|Segoe|Roboto|apple/i);
 await page.evaluate(()=>document.querySelector('#aiSupportToggle').click());await page.locator('#aiSupportPanel.is-open').waitFor({state:'detached'}).catch(()=>{});
 if(await toggle.getAttribute('aria-expanded')==='true')await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.querySelector('#aiSupportToggle').getAttribute('aria-expanded')!=='true');
 // The answer comes while the chat is closed.
 const alert=page.locator('.support-customer-alert'),badge=page.locator('.support-private-unread');
 await page.waitForTimeout(700);await staff(CUSTOMER.id,'Salam, baxıram.');await alert.waitFor({timeout:20000});const shown=Date.now();
 assert.equal((await alert.innerText()).trim(),'Operator cavab yazdı');await badge.waitFor();await shot(page,'button-2-'+width);
 const look=await page.evaluate(()=>{const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,r:r.right,b:r.bottom};},b=document.querySelector('.support-private-unread').getBoundingClientRect(),gaps=[];
  // Every drawn line of the headset, point by point, against the circle of the number.
  for(const shape of document.querySelectorAll('#aiSupportToggle .support-launcher-circle svg *'))for(let i=0;i<=40;i++){const p=shape.getPointAtLength(shape.getTotalLength()*i/40).matrixTransform(shape.getScreenCTM());gaps.push(Math.hypot(p.x-(b.x+b.width/2),p.y-(b.y+b.height/2))-Math.max(b.width,b.height)/2);}
  return {alert:box('.support-customer-alert'),button:box('#aiSupportToggle'),gap:Math.min(...gaps)};});
 assert.ok(look.alert.r<=look.button.x&&look.alert.x>=0,'left of the button');assert.ok(look.alert.y<look.button.b&&look.alert.b>look.button.y,'beside it');
 assert.ok(look.gap>1,'the number does not touch the picture: '+look.gap);
 assert.equal(await page.getByText('MirPanel dəstəyi sizə cavab verdi').count(),0,'the old notice is gone');
 await alert.waitFor({state:'hidden',timeout:9000});const lasted=Date.now()-shown;assert.ok(lasted>=3500&&lasted<=8000,'about five seconds: '+lasted);
 assert.equal(await badge.isVisible(),true,'the number stays until it is read');assert.deepEqual(await place(),still,'the button never moves');await shot(page,'button-3-'+width);
 // A press on the line opens the chat.
 await staff(CUSTOMER.id,'Bir dəqiqə.');await alert.waitFor({timeout:20000});await alert.click();await page.locator('#aiSupportPanel.is-open').waitFor();
 await panel.getByText('Salam, baxıram.',{exact:true}).waitFor();assert.notEqual((await colours('Salam, baxıram.'))[0],'rgb(19, 77, 55)');

 // "Məhsulu seç": calls quietly until the form is sent, opens the form, stands still for reduced motion.
 await staff(CUSTOMER.id,'Salam, hansı məhsulla bağlı kömək edək?',{problemAction:'prompt'});
 const pick=panel.getByRole('button',{name:'Məhsulu seç'});await pick.waitFor();assert.equal(await panel.getByText('Məhsullarıma bax').count(),0);
 const moving=()=>page.evaluate(()=>{const n=[...document.querySelectorAll('#aiSupportPanel .mp-problem-open')].find(x=>x.textContent.includes('Məhsulu seç'));return [n,...n.querySelectorAll('*')].map(x=>getComputedStyle(x).animationName).filter(x=>x!=='none').length;});
 assert.ok(await moving()>=2,'the edge and the arrow');await shot(page,'problem-'+width);
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await moving(),0);await page.emulateMedia({reducedMotion:'no-preference'});
 await pick.click();await page.getByRole('dialog').last().waitFor();await page.keyboard.press('Escape');
 await pool.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body,problem_payload) values($1,$2,$1,'customer','Problem bildirişi',$3)`,[randomUUID(),id,{kind:'report',description:'Hesab açılmır',files:[],orderCode:'10001',title:'Sınaq məhsulu'}]);await live(id);
 await page.waitForFunction(()=>{const b=[...document.querySelectorAll('#aiSupportPanel .mp-problem-open')].find(x=>x.textContent.includes('Məhsulu seç'));return b&&!b.classList.contains('is-calling');},null,{timeout:20000});assert.equal(await moving(),0);
 await staff(CUSTOMER.id,INVITE,{problemAction:'notify'});await panel.getByRole('button',{name:'Bildirişləri aktiv et'}).waitFor();await shot(page,'invite-'+width);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
}));
