// BR-1 B (1-9, 11): the owner's and the operator's support chat while a phone keyboard is open. The keyboard and the
// 34 px of an iPhone's screen edge are imitated; the server, the page and the conversation are real, all names invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {data} from './ds1-data.mjs';
import {openPanel,STAFF} from './hm1-panel.mjs';
import {phoneKeyboard,settle,conversation,badTimes} from './br1-keyboard-page.mjs';

const SHOTS=process.env.MIRPANEL_BR1_SHOTS;
const visible=(page,selector)=>page.locator(selector).evaluateAll(all=>all.filter(n=>n.getClientRects().length).length);
const box=(page,selector)=>page.locator(selector).first().boundingBox();
const HIDDEN={balance:'.ps-chat-overview',emoji:'.ps-compose .sc-emoji-button',file:'.ps-compose .sc-attach',product:'.ps-compose .sc-link-toggle',bolt:'.ps-compose .sc-templates-button',reply:'.ps-log .sc-reply',dots:'.ps-log .sc-menu-trigger'};
const counts=async page=>Object.fromEntries(await Promise.all(Object.entries(HIDDEN).map(async([k,s])=>[k,await visible(page,s)])));

test('BR-1 phone keyboard: the operator sees the conversation while typing',{timeout:115000},async t=>{
 const p=await openPanel(),d=data(p.h.pool,p.h.security);
 try{
  await d.person('leyla','Leyla Həsənova-Məmmədzadə','Uzunadlı');const thread=await conversation(p.h.pool,'leyla');
  async function open(width,height,{who,phone=true,path='/admin.html'}={}){
   const c=await p.context({viewport:{width,height},hasTouch:phone,isMobile:phone});await p.login(c,who);const page=await c.newPage();if(phone)await phoneKeyboard(page);
   await page.goto(p.h.base+path+'#canli-destek',{waitUntil:'domcontentloaded'});
   const row=page.locator(`.ps-thread[data-thread-id="${thread}"]`);await row.waitFor({state:'attached'});const text=page.locator('.ps-compose textarea');
   if(!await text.isVisible())await row.evaluate(x=>x.click());await text.waitFor();
   await page.waitForFunction(()=>[...document.querySelectorAll('.ps-log .sc-media img')].filter(x=>x.naturalWidth).length===2);await settle(page);
   return {c,page,text,shot:name=>SHOTS&&page.screenshot({path:SHOTS+'/'+name+'.png'})};
  }
  // What the old page left for the messages: 185 of 390x844, 19 of 320x568.
  const sizes=[{w:390,h:844,keys:380,least:278},{w:375,h:667,keys:300,least:185},{w:320,h:568,keys:270,least:110}];
  await Promise.all(sizes.map(({w,h,keys,least})=>t.test('typing at '+w,async()=>{
   const s=await open(w,h),{page,text}=s,before=await counts(page),shut={title:await box(page,'.ps-chat-title'),bar:await box(page,'.sc-bar')};
   for(const [name,n] of Object.entries(before))assert(n>0,name+' is there without a keyboard');
   const dots=await box(page,'.ps-more>summary');assert(dots.x>=0&&dots.x+dots.width<=w,'⋯ is inside the screen, keyboard closed: '+JSON.stringify(dots));
   await s.shot('bagli-'+w);
   await text.focus();await settle(page);assert.deepEqual(await counts(page),before,'a focused box without a keyboard hides nothing');
   await page.evaluate(v=>keyboard(v),keys);await settle(page);const top=h-keys;
   assert.deepEqual(await counts(page),Object.fromEntries(Object.keys(HIDDEN).map(k=>[k,0])));
   const bar=await box(page,'.sc-bar'),gap=top-bar.y-bar.height;assert(gap>=0&&gap<=8,'gap over the keyboard '+gap);
   const title=await box(page,'.ps-chat-title'),log=await box(page,'.ps-log');assert(title.height>=44&&title.height<=50,'header '+title.height);
   assert(log.height>=least,'messages have '+log.height);if(SHOTS)console.log('MESSAGES',w,Math.round(log.height));
   for(const part of ['.ps-back','.ps-more>summary']){const b=await box(page,part);assert(b.x>=0&&b.x+b.width<=w&&b.y>=title.y&&b.y+b.height<=title.y+title.height,part+' '+JSON.stringify(b));}
   const name=page.locator('.ps-staff-person .ps-profile-trigger');assert.equal(await name.evaluate(n=>getComputedStyle(n).textOverflow+' '+(n.scrollWidth>n.clientWidth)),'ellipsis true');
   assert.equal(await page.locator('.ps-chat-state').innerText(),'Operator: MirPanel');assert((await box(page,'.ps-chat-state')).y>=(await box(page,'.ps-staff-person')).y+10,'the operator stands under the name');
   // The customer's last words are above the keyboard.
   const last=page.locator('.ps-log .ps-message').last();assert.match(await last.innerText(),/Kömək edin/);const l=await last.locator('.sc-bubble').boundingBox();assert(l.y>=log.y&&l.y+l.height<=log.y+log.height+1,JSON.stringify({l,log}));
   // Quick replies stay, with grey line icons.
   const strip=page.locator('.sc-quick-strip');assert(await strip.isVisible());assert.doesNotMatch(await strip.innerText(),/\p{Extended_Pictographic}/u);
   assert.equal(await strip.locator('strong svg').count(),1);const form=strip.getByRole('button',{name:'Problem formu',exact:true});assert.equal(await form.locator('svg').evaluate(n=>getComputedStyle(n).color),'rgb(164, 169, 179)');
   assert.deepEqual((await badTimes(page,'.ps-log .ps-message')).bad,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await s.shot('aciq-'+w);
   if(w!==375){await s.c.close();return;}
   // Text, focus, the answered message and the chosen picture survive the keyboard.
   await text.fill('Yarımçıq cavab');const input=page.locator('.ps-compose input[type=file]');
   await input.setInputFiles({name:'ekran.png',mimeType:'image/png',buffer:Buffer.from((await import('./br1-keyboard-page.mjs')).picture,'base64')});await page.locator('.sc-file-chip').waitFor();
   await last.locator('.sc-bubble').dispatchEvent('pointerdown',{pointerType:'touch',clientX:120,clientY:200,bubbles:true});const menu=last.locator('.sc-message-menu');await menu.waitFor();
   await menu.getByRole('button',{name:'Cavab ver',exact:true}).click();await page.locator('.ps-compose .sc-quote').first().waitFor();await settle(page);
   assert(await page.locator('.sc-file-chip').isVisible()&&await page.locator('.ps-compose .sc-quote').first().isVisible(),'both previews show while typing');
   await page.evaluate(()=>keyboard(0));await settle(page);
   assert.deepEqual(await counts(page),before,'everything returns');assert.equal(await text.inputValue(),'Yarımçıq cavab');assert.equal(await text.evaluate(n=>document.activeElement===n),true);
   assert(await page.locator('.sc-file-chip').isVisible()&&await page.locator('.ps-compose .sc-quote').first().isVisible());assert.equal((await box(page,'.ps-chat-title')).height,shut.title.height);
   // Leaving the box brings everything back even before the keyboard has slid away.
   await page.evaluate(v=>keyboard(v),keys);await settle(page);assert.equal((await counts(page)).emoji,0);await text.evaluate(n=>n.blur());await settle(page);assert.deepEqual(await counts(page),before);
   assert.equal(await text.inputValue(),'Yarımçıq cavab');await s.c.close();
  })));

  await Promise.all([t.test('reading, sending and open windows',async()=>{
   const s=await open(390,844),{page,text}=s,log=page.locator('.ps-log'),first=()=>log.evaluate(n=>{const top=n.getBoundingClientRect().top;return [...n.querySelectorAll('.ps-message')].find(x=>x.getBoundingClientRect().bottom>top+4).dataset.messageId;});
   await log.evaluate(n=>{n.scrollTop=140;});await settle(page);const reading=await first();
   await text.focus();await page.evaluate(()=>keyboard(380));await settle(page);assert.equal(await first(),reading,'an old message being read stays');
   await log.evaluate(n=>{n.scrollTop=300;});await settle(page);assert.equal(await log.evaluate(n=>n.scrollTop),300,'the conversation scrolls');
   assert.deepEqual(await page.evaluate(()=>[scrollY,getComputedStyle(document.documentElement).overflowY,getComputedStyle(document.querySelector('.ps-log')).overscrollBehaviorY]),[0,'hidden','contain']);
   const again=await first();await page.evaluate(()=>keyboard(0));await settle(page);assert.equal(await first(),again);
   await page.evaluate(()=>keyboard(380));await settle(page);
   // The send button keeps the keyboard: the box never loses the focus.
   await text.evaluate(n=>{window.blurs=0;n.addEventListener('blur',()=>window.blurs++);});await text.fill('Baxdım, düzəldi');await page.locator('.ps-compose .sc-send').tap();
   await page.locator('.ps-log .ps-operator-message',{hasText:'Baxdım, düzəldi'}).waitFor();await settle(page);
   assert.deepEqual(await page.evaluate(()=>[window.blurs,document.activeElement.matches('.ps-compose textarea')]),[0,true]);assert.equal((await counts(page)).emoji,0);
   // An open list of quick replies goes on working.
   await page.evaluate(()=>keyboard(0));await text.evaluate(n=>n.blur());await settle(page);await p.list(page);const sheet=page.locator('.sc-template-sheet');await text.focus();await page.evaluate(()=>keyboard(380));await settle(page);
   assert(await sheet.isVisible());await sheet.getByRole('option',{name:'Problem formu'}).click();assert.match(await text.inputValue(),/hansı məhsulla bağlı/);await s.c.close();
  }),
  t.test('a picture that grows late does not push the last message away',async()=>{
   const s=await open(390,844),{page,text}=s,log=page.locator('.ps-log'),left=()=>log.evaluate(n=>Math.round(n.scrollHeight-n.scrollTop-n.clientHeight));
   assert(await left()<=2);await log.evaluate(n=>{n.querySelector('.sc-media img').style.cssText='height:520px;max-height:none';n.dispatchEvent(new Event('scroll'));});await settle(page);
   await text.focus();await page.evaluate(()=>keyboard(380));await settle(page);assert(await left()<=2,'the last message is '+await left()+'px below');
   await log.evaluate(n=>{n.scrollTop-=320;});await settle(page);await page.evaluate(()=>keyboard(0));await settle(page);assert(await left()>80,'a scroll upwards is respected');await s.c.close();
  }),
  t.test('the operator has the same screen',async()=>{
   const s=await open(390,844,{who:STAFF,path:'/team'}),{page,text}=s;await text.focus();await page.evaluate(()=>keyboard(380));await settle(page);
   const bar=await box(page,'.sc-bar'),gap=464-bar.y-bar.height;assert(gap>=0&&gap<=8,String(gap));assert((await box(page,'.ps-log')).height>=278);const title=await box(page,'.ps-chat-title');assert(title.height>=44&&title.height<=50,String(title.height));
   const now=await counts(page);for(const k of ['balance','emoji','file','reply','dots'])assert.equal(now[k],0,k);assert.deepEqual((await badTimes(page,'.ps-log .ps-message')).bad,[]);await s.shot('isci-aciq-390');await s.c.close();
  }),
  t.test('a computer keeps its icons, the time stands at the bottom right',async()=>{
   const s=await open(1280,850,{phone:false}),{page,text}=s;await text.focus();await settle(page);const now=await counts(page);for(const [k,n] of Object.entries(now))assert(n>0,k);
   assert.equal(await page.locator('.ps-keyboard').count(),0);const times=await badTimes(page,'.ps-log .ps-message');assert.deepEqual(times.bad,[]);assert(times.seen>=15,String(times.seen));await s.shot('komputer-1280');await s.c.close();
  })]);
  assert.deepEqual(p.errors,[]);
 }finally{await p.close();}
});
