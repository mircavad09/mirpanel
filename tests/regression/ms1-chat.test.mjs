// MS-1 (6-12): the customer's support chat on the real page. Only the support API is synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile} from './pf1-site.mjs';

const thread='00000000-0000-4000-8000-000000000001',day='2026-12-29T';
const msg=(n,sender,body,at,extra={})=>({id:'10000000-0000-4000-8000-'+String(n).padStart(12,'0'),seq:String(n),sender,body,name:sender==='staff'?'Nümunə Operator':sender==='customer'?'Nümunə Müştəri':null,created_at:day+at+':00Z',...extra});
const orders=[{id:'o1',title:'Netflix Şəxsi',plan:'1 aylıq',orderCode:'15743',image:'/assets/netflix.png',state:'active',expiresOn:'2027-01-22',days:24},
 {id:'o2',title:'CapCut Pro',plan:'7 gün',orderCode:'15001',state:'expired',expiresOn:'2026-11-16'},
 {id:'o3',title:'HBO Max',plan:'1 aylıq',orderCode:'14001',state:'expired'}];
const run=()=>[msg(1,'customer','Salam','13:33'),msg(2,'customer','Hesaba girə bilmirəm','13:33'),msg(3,'staff','Narahat olmayın','13:34'),msg(4,'staff','İndi baxıram','13:34'),msg(5,'staff','Salam, hansı məhsulla bağlı kömək edək?','13:34',{problemPayload:{kind:'prompt'}})];
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');

test('MS-1 chat: first screen, runs, list, form, header and the press-and-hold menu',{timeout:110000},async t=>{
 const site=await openProfile({});const O=site.front.origin;
 async function open({width=390,messages=[],now=day+'13:51:00Z',slow=0}={}){
  const uid='p1',phone=width<700,c=await site.context({viewport:{width,height:phone?844:800},hasTouch:phone,isMobile:phone}),calls={send:[],upload:0};
  await c.route('**/api/community/order-chat*',r=>r.fulfill({json:{accountId:uid,items:[],pending:[],nextPage:null}}));
  await c.route('**/api/community/support/**',async r=>{
   const u=new URL(r.request().url()),a=u.pathname.split('/support/')[1],b=r.request().method()==='POST'?JSON.parse(r.request().postData()||'{}'):{};
   if(a==='events')return r.fulfill({contentType:'text/event-stream',body:'retry: 60000\n\n'});
   if(a==='availability')return r.fulfill({json:{online:true}});if(a==='faq')return r.fulfill({json:{categories:[]}});
   if(a==='file')return r.fulfill({json:{mime:'image/png',name:'a.png',base64:png.toString('base64')}});
   if(u.searchParams.get('problemPrompt'))return r.fulfill({json:{orders}});
   if(a==='upload'){calls.upload++;return r.fulfill({json:{id:'00000000-0000-4000-9000-'+String(calls.upload).padStart(12,'0')}});}
   if(a==='send'){calls.send.push(b);if(slow)await new Promise(ok=>setTimeout(ok,slow));
    messages.push(b.problemReport?msg(messages.length+1,'customer','Problem','13:51',{client_id:b.clientId,problemPayload:{kind:'report',...orders[0],description:b.description,files:b.files.map(id=>({id,name:'a.png',mime:'image/png'}))}}):msg(messages.length+1,'customer',b.body,'13:51',{client_id:b.clientId}));
    if(b.problemReport)messages.push(msg(messages.length+1,'system','✅ Təşəkkürlər, məlumatlar operatora çatdı. Gün ərzində həll ediləcək.','13:51'));}
   return r.fulfill({json:{config:{aiEnabled:false},authenticated:true,accountId:uid,revision:String(messages.length),threads:[],unread:0,messages,changes:[],acceptedClientId:b.clientId,thread:messages.length||a==='start'?{id:thread,status:'in_progress',mode:'agent',assigned:true,operatorName:'Nümunə Operator',lastCustomerAt:day+'13:51:00Z',staffReadSeq:'2',customerReadSeq:'9'}:null}});
  });
  await c.addInitScript(()=>window.addEventListener('mirpanel:recovery',e=>{if(e.detail.id!=='x')e.stopImmediatePropagation();}));
  const page=await c.newPage();page.setDefaultTimeout(9000);await page.clock.setFixedTime(new Date(now));
  await page.goto(O+'/',{waitUntil:'domcontentloaded'});await page.locator('#aiSupportToggle').waitFor();await page.waitForFunction(()=>document.querySelector('#supportWidget').dataset.privateSupport);
  await page.evaluate(()=>document.querySelector('#aiSupportToggle').click());await page.locator('#aiSupportPanel.is-open').waitFor();
  return {page,calls,close:()=>c.close()};
 }
 const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('#aiSupportPanel *')].filter(n=>n.getClientRects().length&&getComputedStyle(n).position!=='fixed'&&!n.closest('.sc-message-menu')).every(n=>{const r=n.getBoundingClientRect(),p=document.querySelector('#aiSupportPanel').getBoundingClientRect();return r.width<2||r.left>=p.left-1&&r.right<=p.right+1;}));
 try{
  await Promise.all([390,1280].map(width=>t.test('first screen '+width,async()=>{
   const s=await open({width}),p=s.page;await p.locator('.support-hero').waitFor();
   assert.deepEqual(await p.locator('.support-hello').allTextContents(),['Salam! Xoş gəldiniz','Sizə necə kömək edə bilərik?']);
   assert.deepEqual(await p.locator('.support-chips button').allTextContents(),['Sifarişim haqqında','Məhsul seçmək','Balans və ödəniş']);
   assert.match(await p.locator('.support-hero').innerText(),/MirPanel dəstək[\s\S]*Hər gün 10:00–00:00/);assert.equal(await p.getByText('Hesabıma giriş').count(),0);
   const box=await p.locator('#aiSupportPanel').boundingBox();
   if(width===390)assert.deepEqual([box.x,box.y,box.width,box.height].map(Math.round),[0,0,390,844],'the whole phone screen');else assert(box.width>=390&&box.width<=400,String(box.width));
   assert(await fits(p));
   // Sound, help and size live in ⋯; nothing else stands in the header.
   assert.equal(await p.locator('#aiSupportPanel>header button:visible').count(),1);await p.locator('.support-settings summary').click();
   for(const name of ['Tez-tez verilən suallar'])await p.getByText(name,{exact:true}).waitFor();
   assert.equal(await p.locator('.support-sound-preference').isVisible(),true);await p.locator('#aiSupportMinimize').waitFor();assert.equal(await p.locator('#aiSupportMaximize').isVisible(),width>850);
   await p.locator('.support-settings summary').click();
   await p.getByRole('button',{name:'Operatorla danışmaq'}).click();assert.equal(await p.evaluate(()=>document.activeElement.matches('.support-private-compose textarea')),true,'the text box opens');assert.equal(s.calls.send.length,0,'nothing is sent by itself');
   await p.getByRole('button',{name:'Məhsul seçmək'}).click();await p.locator('.support-private-message.is-customer').filter({hasText:'Məhsul seçmək'}).waitFor();
   assert.deepEqual(s.calls.send.map(x=>x.body),['Məhsul seçmək']);await s.close();
  })));

  await Promise.all([390,1280].map(width=>t.test('runs, list and form '+width,async()=>{
   const s=await open({width,messages:run(),slow:400}),p=s.page,staff=p.locator('.support-private-message.is-staff');await staff.nth(2).waitFor();
   const shown=sel=>staff.locator(sel).evaluateAll(all=>all.map(n=>n.getClientRects().length>0&&getComputedStyle(n).visibility==='visible'));
   assert.deepEqual(await shown('.sc-author'),[true,false,false],'the name stands over the first message');assert.deepEqual(await shown('.sc-avatar'),[false,false,true],'the picture beside the last');
   assert.equal(await p.locator('.support-private-message.is-customer .sc-bubble').first().evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 210, 31)');
   assert.equal(await p.locator('.support-private-message.is-customer .sc-receipt.is-read').count(),2);assert.equal(await p.getByText('Görüldü').count(),0);
   const order=await p.locator('.sc-bar').evaluate(bar=>[...bar.querySelectorAll('button,textarea')].filter(n=>n.getClientRects().length).map(n=>n.matches('.sc-attach')?'fayl':n.matches('textarea')?'yazı':n.matches('.sc-emoji-button')?'emoji':'göndər'));assert.deepEqual(order,['fayl','yazı','emoji','göndər']);
   assert.equal(await p.locator('.mp-problem-dialog').count(),0,'the list never opens by itself');
   await p.getByRole('button',{name:'Məhsullarıma bax'}).click();await p.getByRole('heading',{name:'Hansı məhsulla bağlı kömək edək?'}).waitFor();await p.locator('.mp-problem-choice').first().waitFor();
   assert.deepEqual(await p.locator('.mp-problem-section').allTextContents(),['Aktiv · 1','Əvvəlki alışlar · 2']);assert.deepEqual(await p.locator('.mp-problem-choice em').allTextContents(),['24 gün','Bitib','Bitib']);
   assert.match(await p.locator('.mp-problem-choice').nth(1).innerText(),/16 noyabrda bitib/);assert.equal(await p.locator('.mp-problem-content').evaluate(n=>getComputedStyle(n).overflowY),'auto');
   await p.locator('.mp-problem-choice').first().click();await p.getByRole('heading',{name:'Nə ilə bağlı kömək edək?'}).waitFor();
   const send=p.locator('.mp-problem-send'),input=p.locator('.mp-problem-dialog input[type=file]'),files=n=>Array.from({length:n},(_,i)=>({name:i+'.png',mimeType:'image/png',buffer:png}));
   assert.equal(await p.locator('.mp-problem-dialog textarea').getAttribute('placeholder'),'Məsələn: şifrə yanlışdır yazır');
   await p.locator('.mp-problem-dialog textarea').fill('Şifrə yanlışdır');await send.click();await p.getByText('Ən azı 1 ekran şəkli əlavə edin').waitFor();assert.equal(s.calls.send.length,0);
   await input.setInputFiles(files(6));await p.getByText('Maksimum 5 ekran şəkli əlavə edin.').waitFor();assert.equal(await p.locator('.mp-problem-thumb').count(),5);assert.equal(await p.locator('.mp-problem-add').count(),0);
   await send.evaluate(n=>{n.click();n.click();});await p.locator('.mp-problem-send[data-state=sending]').waitFor();await p.locator('.mp-problem-send[data-state=sent]').waitFor();await send.evaluate(n=>n.click());
   assert.equal(s.calls.send.length,1,'two presses make one report');assert.equal(s.calls.send[0].files.length,5);
   await p.evaluate(()=>document.querySelector('.mp-problem-dialog')?.close());await p.locator('.sc-support-problem-thanks').waitFor();
   assert.match(await p.locator('.sc-support-problem-thanks').innerText(),/^Problem qəbul edildi\s+Təşəkkürlər, məlumatlar operatora çatdı\. Gün ərzində həll ediləcək\./);
   assert.equal(await p.locator('.mp-problem-own').count(),1,'the report is shown once');assert.equal(await p.locator('.mp-problem-own .mp-problem-report,.sc-problem-row .sc-bubble>p').count(),0);
   assert.equal(await p.getByText(/Operator baxacaq|Müraciətinizi aldıq/).count(),0);assert(await fits(p));await s.close();
  })));

  await t.test('day and night header, reconnect words and one image',async()=>{
   for(const [now,words,away] of [[day+'06:00:00Z','Onlayn',false],[day+'19:59:00Z','Onlayn',false],[day+'20:00:00Z','10:00-da cavab verəcəyik',true],[day+'05:59:00Z','10:00-da cavab verəcəyik',true]]){
    const s=await open({messages:run(),now});assert.equal(await s.page.locator('#supportLiveState').textContent(),words,now);assert.equal(await s.page.locator('#aiSupportTitle').textContent(),'MirPanel dəstək');assert.equal(await s.page.locator('#aiSupportPanel.is-away').count(),away?1:0);
    if(!away){await s.page.evaluate(()=>window.dispatchEvent(new CustomEvent('mirpanel:recovery',{detail:{id:'x',phase:'retry'}})));
     assert.equal(await s.page.locator('#supportLiveState').getAttribute('data-recovery'),'Bağlantı bərpa olunur…');assert.equal(await s.page.getByRole('status').filter({hasText:'Bağlantı bərpa olunur…'}).evaluate(n=>getComputedStyle(n).opacity),'0','no floating strip over the text box');
     await s.page.evaluate(()=>window.dispatchEvent(new CustomEvent('mirpanel:recovery',{detail:{id:'x',phase:'done'}})));assert.equal(await s.page.locator('#supportLiveState[data-recovery]').count(),0);}
    await s.close();
   }
  });

  await t.test('reply, copy and reactions open by holding a message, or from the button a mouse reveals',async()=>{
   const phone=await open({messages:run()}),p=phone.page,row=p.locator('.support-private-message.is-staff').nth(1);await row.waitFor();
   assert.equal(await p.locator('.sc-reply:visible,.sc-copy:visible').count(),0);assert(await p.locator('.sc-menu-trigger').evaluateAll(all=>all.every(n=>n.getBoundingClientRect().width<=1)),'no standing buttons beside messages');
   await row.locator('.sc-bubble').dispatchEvent('pointerdown',{pointerType:'touch',clientX:120,clientY:300,bubbles:true});const menu=row.locator('.sc-message-menu');await menu.waitFor();
   assert.deepEqual(await menu.locator('.sc-menu-reactions button').allTextContents(),['👍','💛']);assert.deepEqual(await menu.locator('.sc-menu-items button').allTextContents(),['Cavab ver','Kopyala']);
   const [m,b]=[await menu.locator('.sc-menu-items').boundingBox(),await row.locator('.sc-bubble').boundingBox()];assert(m.y>=b.y+b.height&&m.x>=0&&m.x+m.width<=390);
   await menu.getByRole('button',{name:'Cavab ver'}).click();await p.locator('.sc-compose .sc-quote').waitFor();await phone.close();
   const desk=await open({width:1280,messages:run()}),mine=desk.page.locator('.support-private-message.is-customer').first();await mine.waitFor();
   const seen=()=>mine.locator('.sc-message-actions').evaluate(n=>getComputedStyle(n).opacity);await desk.page.mouse.move(5,5);assert.equal(await seen(),'0');await mine.hover();assert.equal(await seen(),'1');
   await mine.locator('.sc-menu-trigger').click();await mine.locator('.sc-message-menu').getByRole('button',{name:'Kopyala'}).waitFor();await desk.close();
  });
 }finally{await site.close();}
});
