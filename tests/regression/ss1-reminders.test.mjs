// SS-1 C: one letter, one phone notice and one bell row a day before a subscription ends. Synthetic senders only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,createHash,randomBytes} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {openProfile,addCustomer,addOrder,signedIn,bakuDay,day} from './pf1-site.mjs';
import {createCustomerOrderMailer} from '../../mirpanel-admin/community/order-delivery.mjs';
import {createOrderPush} from '../../mirpanel-admin/community/order-push.mjs';
import {createSupportPush} from '../../mirpanel-admin/community/support-push.mjs';
import {dueReminderPush,queueSubscriptionReminders,resolveSubscriptionReminder} from '../../mirpanel-admin/community/subscription-reminders.mjs';
import {endsTomorrowMail,mailPicture,reminderPush} from '../../mirpanel-admin/community/reminder-mail.mjs';
import {netflixReminderMail} from '../../mirpanel-admin/community/netflix-registry.mjs';
import {subscriptionBellItems} from '../../mirpanel-admin/community/subscription-bell.mjs';
import {azDay,azDayIn} from '../../mirpanel-admin/team/spotify-wait-text.mjs';

const S='mirpanel_community.',T="event_key like 'subscription-reminder:%'",origin='https://mirpanel.com',capcut='/uploads/products/capcut-1.png';
const letterData={email:'numune@example.com',name:'Aysel',title:'CapCut Pro',plan:'1 ay',productId:'capcut',image:'/assets/capcut.png',orderCode:'10001',boughtOn:'2026-12-05',expiresOn:'2027-01-05',id:'11111111-1111-4111-8111-111111111111'};
const other={orderCode:'10002',boughtOn:'2026-12-31',expiresOn:'2027-01-31'};

test('the letter: its own order, the product picture as png or jpg, the green line only when there is another order',()=>{
 const one=endsTomorrowMail(letterData,origin),two=endsTomorrowMail({...letterData,other},origin);
 for(const mail of [one,two]){
  assert.equal(mail.subject,'CapCut Pro abunəliyiniz sabah bitir · Sifariş № 10001');
  for(const words of ['Salam, Aysel!','Bu xatırlatma № 10001 sifarişinizə aiddir.','5 dekabr','5 yanvar','1 ay','CapCut Pro'])assert.ok(mail.htmlBody.includes(words)&&mail.textBody.includes(words),words);
  assert.doesNotMatch(mail.htmlBody+mail.textBody,/2026|2027|webp/);
  assert.match(mail.htmlBody,/href="https:\/\/mirpanel\.com\/profil\?tab=abuneliklerim&amp;renewSource=11111111-1111-4111-8111-111111111111"/);
  assert.match(mail.htmlBody,/src="https:\/\/mirpanel\.com\/assets\/capcut\.png"/);
  for(const [img] of mail.htmlBody.matchAll(/<img[^>]*>/g))assert.match(img,/src="https:\/\/[^"]+\.(?:png|jpe?g)[^"]*"/);
 }
 assert.ok(!/Digər|f0f8f4/.test(one.htmlBody+one.textBody),'no green box and no empty place for it');
 assert.ok(two.textBody.includes('Digər CapCut Pro sifarişiniz aktivdir\n№ 10002 · 31 dekabrda alınıb · 31 yanvarda bitir'));
 assert.equal(mailPicture('/uploads/products/capcut.webp','capcut',origin),origin+'/assets/capcut.png');
 assert.equal(mailPicture('/uploads/products/x.webp','x',origin),null);assert.equal(mailPicture('https://example.com/a.png','x',origin),null);
 assert.match(mailPicture('uploads/products/a.png?v=2','x',origin),/^https:\/\/mirpanel\.com\/uploads\/products\/a\.png\?v=2$/);
 assert.ok(endsTomorrowMail({...letterData,title:'<b>x</b>',image:null,productId:'x'},origin).htmlBody.includes('&lt;b&gt;'));
});

test('the two other Netflix letters stay byte for byte',()=>{
 const hash=stage=>createHash('sha256').update(JSON.stringify(netflixReminderMail(stage,'numune@example.com','2027-01-20'))).digest('hex');
 assert.equal(hash('3d'),'fb21c05e0be58c2cc8351f3ac84895278310623a561b79ae97076bb634981524');assert.equal(hash('after'),'c249fe158e442ef0a759088e77a4eb2bd6acb4d11de3ee8b0f9c495dd1e3bccd');
});

test('server: 5/3/2 days send nothing, one day sends one of each, never another customer’s order',{timeout:110000},async()=>{
 const out=process.env.MIRPANEL_SS1_SHOTS,site=await openProfile(),{pool,fixture,front}=site;
 try{
  await pool.query(await readFile(new URL('../../supabase/migrations/202611090904_topup_emails.sql',import.meta.url),'utf8'));
  await addCustomer(pool,{id:'p2',email:'basqa@example.com',password:'Test-Pass-123',name:'Başqa Müştəri'});
  const order=(user,left,{at=day(-25),product='capcut',title='CapCut Pro',expires=bakuDay(left),...rest}={})=>addOrder(fixture,user,{at,expiresOn:expires,items:[{productId:product,title,planName:'1 ay',image:capcut}],...rest});
  const ending=await order('p1',1),later=await order('p1',20,{at:day(-10)}),latest=await order('p1',29,{at:day(-1)});
  const far=[await order('p1',5,{product:'canva',title:'Canva Pro'}),await order('p1',3,{product:'adobe',title:'Adobe'}),await order('p1',2,{product:'zoom',title:'Zoom'})];
  const cancelled=await order('p1',1,{product:'grok',title:'Grok',status:'cancelled'});
  const single=await order('p2',1);await order('p2',-3,{at:day(-40)});
  const undated=await order('p2',0,{at:day(-2),expires:null});// its end is only calculated from the package
  const mail=[],worker=createCustomerOrderMailer(pool,async(_,m)=>{mail.push(m);return {id:'synthetic-'+mail.length};},origin,{subscriptionReminders:true,loadCatalog:async()=>({products:[{id:'capcut',image:'/uploads/products/capcut-new.png'}]})});
  await pool.query(`update ${S}customer_order_mail set next_at=now()+interval '1 year'`);
  // Left in the queue by the previous version.
  for(const [i,days] of [[0,5],[1,3],[2,2]])await pool.query(`insert into ${S}customer_order_mail(event_key,order_id) values($1,$2)`,[`subscription-reminder:${far[i].deliveries[0]}:${bakuDay(days)}:${days}`,far[i].id]);
  await worker.wake();await worker.wake();await worker.wake();
  const rows=(await pool.query(`select event_key,order_id,state,reason from ${S}customer_order_mail where ${T}`)).rows;
  assert.deepEqual(rows.filter(r=>r.state==='accepted').map(r=>r.order_id).sort(),[ending.id,single.id].sort());
  for(const o of far){const r=rows.filter(x=>x.order_id===o.id);assert.equal(r.length,1);assert.equal(r[0].reason,'SUBSCRIPTION_REMINDER_STALE');}
  assert.ok(!rows.some(r=>r.order_id===cancelled.id));assert.equal(mail.length,2);
  const mine=mail.find(m=>m.user.email==='numune@example.com'),theirs=mail.find(m=>m.user.email==='basqa@example.com');
  assert.ok(mine.textBody.includes('№ '+ending.code)&&mine.textBody.includes(`№ ${latest.code} · ${azDayIn(bakuDay(-1))} alınıb · ${azDayIn(bakuDay(29))} bitir`),'the one that ends last');
  assert.ok(!mine.textBody.includes(later.code)&&mine.htmlBody.includes('/uploads/products/capcut-new.png'));
  assert.ok(theirs.textBody.includes('№ '+single.code)&&!/Digər/.test(theirs.textBody+theirs.htmlBody),'an ended order and one without an exact date are not "active"');
  for(const code of [ending.code,later.code,latest.code])assert.ok(!(theirs.textBody+theirs.htmlBody).includes(code));
  for(const code of [single.code,undated.code])assert.ok(!(mine.textBody+mine.htmlBody).includes(code));
  assert.ok(mine.textBody.includes('Bitir: '+azDay(bakuDay(1))));

  // Phone: only after 10:00 in Baku, once, only to the device switched on in the profile.
  const curve=createECDH('prime256v1');curve.generateKeys();
  const a=await signedIn(site),sent=[],send=async(s,json)=>{sent.push(JSON.parse(json));},support=createSupportPush({pool,security:fixture.security,send});
  const at=time=>new Date(bakuDay(0)+'T'+time+':00+04:00'),push=time=>createOrderPush({pool,security:fixture.security,keys:support.keys,send,now:()=>at(time)});
  assert.equal((await a('/api/community/profile-push/enable',{subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/one',keys:{p256dh:curve.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}}})).status,200);
  const jobs=async()=>(await pool.query(`select * from ${S}customer_notice_push_jobs where kind='reminder'`)).rows;
  await push('09:00').drain();sent.length=0;
  await pool.query(`delete from ${S}customer_notice_push_jobs`);
  await queueSubscriptionReminders(pool,bakuDay(0),at('09:59'));assert.equal((await jobs()).length,0,'not before ten');
  for(const time of ['10:00','10:15','18:00'])await queueSubscriptionReminders(pool,bakuDay(0),at(time));
  const [job]=await jobs();assert.equal((await jobs()).length,1);assert.equal(job.user_id,'p1');assert.equal(job.order_code,ending.code);
  await push('10:16').drain();await push('10:17').drain();assert.equal(sent.length,1);assert.deepEqual(Object.keys(sent[0]).sort(),['id','kind']);
  const due=await dueReminderPush(pool,'p1',job.ref,at('10:16'));
  assert.deepEqual(reminderPush(due),{title:'CapCut Pro sabah bitir',text:`Sifariş № ${ending.code} · ${azDayIn(bakuDay(-25))} alınıb`});
  assert.equal(await dueReminderPush(pool,'p2',job.ref,at('10:16')),null,'another account');
  assert.equal(await dueReminderPush(pool,'p1',job.ref,new Date(bakuDay(1)+'T12:00:00+04:00')),null,'the next day it is no longer true');
  const check=(await a('/api/community/profile-push/check?event='+sent[0].id)).data,hour=(new Date().getUTCHours()+4)%24;
  if(hour>=10){assert.equal(check.title,'CapCut Pro sabah bitir');assert.equal(check.subscription,ending.deliveries[0]);}else assert.deepEqual(check,{allowed:false});
  assert.ok(!/Numune-Sifre|hesab\d+@/.test(JSON.stringify([check,job,due&&reminderPush(due)])));

  // Bell: rows of 3 and 2 days stay stored, are not shown and not counted.
  for(const days of [3,2])await subscriptionBellItems(pool,'p1').then(()=>pool.query(`insert into ${S}subscription_bell_events(user_id,source_id,expires_on,days,title,event_at) values('p1',$1,$2,$3,'CapCut Pro',now())`,[ending.deliveries[0],bakuDay(1),days]));
  const bell=await subscriptionBellItems(pool,'p1');
  assert.equal(bell.unread,1);assert.equal(bell.items.length,1);assert.equal(bell.items[0].text,'CapCut Pro');assert.equal(bell.items[0].product,`Sifariş № ${ending.code} · sabah bitir`);assert.equal(bell.items[0].image,capcut);
  assert.equal((await pool.query(`select 1 from ${S}subscription_bell_events where user_id='p1' and days in (2,3)`)).rowCount,2,'nothing is deleted');
  const ended=(await subscriptionBellItems(pool,'p2')).items.find(i=>i.kind==='expired');assert.match(ended.product,/^Sifariş № \S+ · 3 gün əvvəl bitib$/);

  // Switched off: the waiting letter and the phone notice both stop. A paid renewal stops them too.
  const key={event_key:`subscription-reminder:${ending.deliveries[0]}:${bakuDay(1)}:1`,order_id:ending.id};assert.ok(await resolveSubscriptionReminder(pool,key));
  assert.equal((await a('/api/community/subscription-reminders',{enabled:false})).status,200);
  assert.equal(await resolveSubscriptionReminder(pool,key),null);assert.equal(await dueReminderPush(pool,'p1',job.ref,at('11:00')),null);

  for(const width of [1280,390]){
   const context=await site.context({viewport:{width,height:850}}),page=await context.newPage();
   await page.route('**/uploads/products/**',route=>route.fulfill({path:'assets/capcut.png'}));
   await page.goto(front.origin+'/profil');await page.locator('.account-bell').first().click();
   const row=page.locator('#accountNotifications .bell-row').filter({hasText:'sabah bitir'});await row.waitFor();
   await row.locator('.has-picture img').waitFor();assert.equal(await page.locator('#accountNotifications').getByText(/gün qalıb/).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   if(out){await mkdir(out,{recursive:true});await page.screenshot({path:out+'/bell-'+width+'.png'});}
   const letter=await context.newPage();
   for(const [name,data] of [['one',letterData],['two',{...letterData,other}]]){
    await letter.setContent(endsTomorrowMail(data,origin).htmlBody.replaceAll(origin+'/assets/',front.origin+'/assets/'));await letter.waitForTimeout(150);
    assert.equal(await letter.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(out)await letter.screenshot({path:out+'/mail-'+name+'-'+width+'.png',fullPage:true});
   }
   await context.close();
  }
 }finally{await site.close();}
});
