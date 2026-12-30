// BR-1 B (10, 11): the customer's chat on the real page. Nothing empty under the text box while typing;
// the time and the ticks stand inside the message at its bottom right. Only the support API is synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile} from './pf1-site.mjs';
import {phoneKeyboard,settle,badTimes,picture} from './br1-keyboard-page.mjs';

const SHOTS=process.env.MIRPANEL_BR1_SHOTS,thread='00000000-0000-4000-8000-000000000001',day='2026-12-30T';
const msg=(n,sender,body,at,extra={})=>({id:'10000000-0000-4000-8000-'+String(n).padStart(12,'0'),seq:String(n),sender,body,name:sender==='staff'?'Nümunə Operator':sender==='customer'?'Nümunə Müştəri':null,created_at:day+at+':00Z',...extra});
const image=n=>({attachment:{id:'20000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:'ekran.png',mime:'image/png',size:400}});
const messages=[msg(1,'customer','Ok','10:00',{read:true}),msg(2,'staff','Hə','10:06'),
 msg(3,'customer','Salam, Spotify hesabım açılmır, şifrəni bir neçə dəfə yazdım, yenə eyni xəta çıxır. Zəhmət olmasa baxın.','10:12',{read:true}),
 msg(4,'staff','Ekranın şəklini göndərin, baxaq. Köhnə şifrə dəyişdirilibsə, yenisini də yazacağam.','10:18'),
 msg(5,'customer','','10:24',{read:true,...image(5)}),msg(6,'customer','Ekran belədir','10:30',image(6)),
 msg(7,'staff','Baxdım, düzəldi','10:36',{reply:{id:'10000000-0000-4000-8000-000000000001',sender:'customer',name:'Nümunə Müştəri',body:'Ok'}}),msg(8,'customer','Çox sağ olun','10:42')];

test('BR-1 customer chat: no empty strip over the keyboard, the time at the bottom right',{timeout:110000},async t=>{
 const site=await openProfile({});
 async function open(width,height,phone=true){
  const c=await site.context({viewport:{width,height},hasTouch:phone,isMobile:phone});
  await c.route('**/api/community/order-chat*',r=>r.fulfill({json:{accountId:'p1',items:[],pending:[],nextPage:null}}));
  await c.route('**/api/community/support/**',r=>{
   const a=new URL(r.request().url()).pathname.split('/support/')[1];
   if(a==='events')return r.fulfill({contentType:'text/event-stream',body:'retry: 60000\n\n'});
   if(a==='availability')return r.fulfill({json:{online:true}});if(a==='faq')return r.fulfill({json:{categories:[]}});
   if(a==='file')return r.fulfill({json:{mime:'image/png',name:'ekran.png',base64:picture}});
   return r.fulfill({json:{config:{aiEnabled:false},authenticated:true,accountId:'p1',revision:'8',threads:[],unread:0,messages,changes:[],thread:{id:thread,status:'in_progress',mode:'agent',assigned:true,operatorName:'Nümunə Operator',lastCustomerAt:day+'10:42:00Z',staffReadSeq:'5',customerReadSeq:'9'}}});
  });
  const page=await c.newPage();page.setDefaultTimeout(9000);if(phone)await phoneKeyboard(page);await page.clock.setFixedTime(new Date(day+'11:00:00Z'));
  await page.goto(site.front.origin+'/',{waitUntil:'domcontentloaded'});await page.locator('#aiSupportToggle').waitFor();await page.waitForFunction(()=>document.querySelector('#supportWidget').dataset.privateSupport);
  await page.evaluate(()=>document.querySelector('#aiSupportToggle').click());await page.locator('#aiSupportPanel.is-open').waitFor();await page.locator('.support-private-message').nth(7).waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll('#aiSupportPanel .sc-media img')].filter(x=>x.naturalWidth).length===2);await page.waitForTimeout(300);return page;
 }
 const times=async page=>{const x=await badTimes(page,'#aiSupportPanel .support-private-message');assert.deepEqual(x.bad,[]);assert.equal(x.seen,8,'each message of this conversation shows its time');};
 try{
  await Promise.all([[390,844,380],[375,667,300],[320,568,270]].map(([w,h,keys])=>t.test('phone '+w,async()=>{
   const page=await open(w,h),bar=page.locator('#aiSupportPanel .sc-bar'),shut=await bar.boundingBox();await times(page);if(SHOTS)await page.screenshot({path:SHOTS+'/musteri-bagli-'+w+'.png'});
   await page.locator('#aiSupportPanel .support-messages').evaluate(n=>{n.scrollTop=n.scrollHeight;});await settle(page);
   const text=page.locator('.support-private-compose textarea');await text.focus();await page.evaluate(v=>keyboard(v),keys);await settle(page);
   const b=await bar.boundingBox(),gap=h-keys-b.y-b.height;assert(gap>=0&&gap<=8,'gap over the keyboard '+gap);await times(page);
   const last=await page.locator('.support-private-message .sc-bubble').last().boundingBox();assert(last.y+last.height<=b.y,'the last message is above the text box');
   if(SHOTS)await page.screenshot({path:SHOTS+'/musteri-aciq-'+w+'.png'});
   await page.evaluate(()=>keyboard(0));await settle(page);assert.deepEqual(await bar.boundingBox(),shut,'nothing moved once the keyboard is gone');await page.context().close();
  })));
  await t.test('computer',async()=>{const page=await open(1280,850,false);await times(page);if(SHOTS)await page.screenshot({path:SHOTS+'/musteri-1280.png'});await page.context().close();});
 }finally{await site.close();}
});
