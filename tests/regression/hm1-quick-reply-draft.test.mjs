// HM-1: an unsaved quick reply is never lost, every failure has its own name, and work keeps the sign-in alive.
// Real server with a test clock, real panel in a real browser, synthetic accounts.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import test from 'node:test';
import {openPanel,ONCE,STAFF} from './hm1-panel.mjs';
import {randomUUID} from 'node:crypto';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';

const HOUR=3600000,shots=process.env.MIRPANEL_HM1_SHOTS;
let p;
test.before(async()=>{p=await openPanel();if(shots)await mkdir(shots,{recursive:true});},{timeout:60000});
test.after(async()=>{await p?.close();},{timeout:20000});
test.afterEach(()=>{assert.deepEqual(p.errors.splice(0),[]);});
const editor=page=>page.locator('.sc-template-editor textarea'),save=page=>page.locator('.sc-template-save');
const problem=async(page,text)=>{const e=page.locator('.sc-template-error:not([hidden])');await e.waitFor();assert.equal(await e.textContent(),text);};
// The sign-in ends for good: a background write already on its way would bring a renewed cookie back.
const endSignIn=async(c,page,keep)=>{await page.route('**/api/**',route=>keep(route.request())?route.fallback():route.abort());await page.waitForTimeout(500);await c.clearCookies({name:'mirpanel_session'});};
// The page's own 15-second check also notices the end of the sign-in and closes the chat (the text is kept for the
// next sign-in). Whether it falls on the measured step was chance; only this check is held back.
const quiet=page=>page.addInitScript(()=>{const real=window.setTimeout;window.setTimeout=(f,ms,...a)=>real(f,ms===15000?3600000:ms,...a);});
const REPLIES='**/api/{admin/,}team/personal-replies*';

// The chat rebuilds its writing area when something new arrives. The area it replaced used to go on listening for
// clicks "outside" and told the new one to close its list, so the next rebuild came back without the editor.
test('the open editor survives two rebuilds of the chat with a press between them',{timeout:60000},async()=>{
 const c=await p.context();await p.login(c);const page=await c.newPage();await quiet(page);
 await p.chat(page,'/admin.html');await p.list(page);await page.locator('.sc-template-add').click();
 const text='İki dəfə yenidən çəkilən söhbət';await editor(page).fill(text);
 const rebuild=async()=>{
  await page.evaluate(()=>{document.activeElement?.blur();document.querySelector('.ps-detail .ps-compose').dataset.old='1';});
  await supportCustomer(p.h.pool,{userId:'a'},'send',{threadId:p.threadId,clientId:randomUUID(),body:'Sintetik mesaj'});
  await page.locator('.ps-detail .ps-compose:not([data-old])').waitFor();await editor(page).waitFor();assert.equal(await editor(page).inputValue(),text);
 };
 const fail=route=>route.request().method()==='POST'?route.abort('internetdisconnected'):route.fallback();await page.route(REPLIES,fail);
 await rebuild();await save(page).click();await problem(page,'İnternet bağlantısı yoxdur. Yenidən cəhd edin.');
 await rebuild();await problem(page,'İnternet bağlantısı yoxdur. Yenidən cəhd edin.');
 await page.locator('.sc-template-cancel').click();await editor(page).waitFor({state:'detached'});await c.close();
});

test('every failure keeps the text and names its cause; one message is created',{timeout:90000},async()=>{
 const c=await p.context();await p.login(c);const page=await c.newPage();
 await quiet(page);
 await p.chat(page,'/admin.html');await p.list(page);await page.locator('.sc-template-add').click();
 const text='Bir dəfə yazılan mətn',count=async()=>(await p.rows('owner')).filter(x=>x===text).length;
 await editor(page).fill(text);
 const failing=async(handler,message)=>{
  const only=route=>route.request().method()==='POST'?handler(route):route.fallback();
  await page.route(REPLIES,only);await save(page).click();await problem(page,message);await page.unroute(REPLIES,only);
  assert.equal(await editor(page).inputValue(),text);assert.equal(await save(page).isEnabled(),true);
 };
 const answer=(status,body)=>route=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 await failing(route=>route.abort('internetdisconnected'),'İnternet bağlantısı yoxdur. Yenidən cəhd edin.');
 await failing(answer(503,{error:'Sessiya bitib. Yenidən daxil ol.'}),'Server hazırda məşğuldur. Bir az sonra yenidən cəhd edin.');
 await failing(answer(403,{code:'TEAM_FORBIDDEN'}),'Bu əməliyyata icazəniz yoxdur.');
 await failing(answer(401,{error:'Sessiya bitib. Yenidən daxil ol.'}),'Bu əməliyyata icazəniz yoxdur.');
 if(shots)await page.screenshot({path:shots+'/xeta-1280.png'});
 assert.equal(await count(),0);
 // The server saved it, the answer was lost: pressing again must not create a second one.
 await failing(async route=>{await route.fetch();await route.abort('connectionreset');},'İnternet bağlantısı yoxdur. Yenidən cəhd edin.');
 assert.equal(await count(),1);
 // Two quick presses at once.
 await save(page).evaluate(b=>{b.click();b.click();});await p.row(page,text).waitFor();assert.equal(await count(),1);
 // Limits are said plainly.
 await page.locator('.sc-template-add').click();
 await editor(page).evaluate((x,v)=>{x.removeAttribute('maxlength');x.value=v;x.dispatchEvent(new Event('input'));},'x'.repeat(501));
 await save(page).click();await problem(page,'Mesaj maksimum 500 simvol ola bilər.');
 await p.h.pool.query("insert into mirpanel_community.account_quick_replies(id,account_key,text) select gen_random_uuid(),'owner','Dolu '||n from generate_series(1,50-(select count(*)::int from mirpanel_community.account_quick_replies where account_key='owner')) n");
 await editor(page).fill('Əlli birinci');await save(page).click();await problem(page,'Ən çox 50 hazır mesaj saxlamaq olar. Əvvəl birini silin.');
 assert.equal((await p.rows('owner')).length,50);
 // The sign-in really ended.
 await endSignIn(c,page,q=>q.method()==='GET'||q.url().includes('personal-replies'));await save(page).click();await problem(page,'Sessiya bitib. Yenidən daxil ol.');
 assert.equal(await editor(page).inputValue(),'Əlli birinci');
 await c.close();
});

test('a live conversation event after the sign-in ended does not close the window with the unsaved text',{timeout:60000},async()=>{
 const c=await p.context();await p.login(c);const page=await c.newPage();
 await quiet(page);
 await p.chat(page,'/admin.html');await p.list(page);await page.locator('.sc-template-add').click();
 await editor(page).fill('Yarımçıq mətn');
 await page.waitForFunction(()=>window.mirpanelSupportStreamReady===true);
 // Reads started by opening the chat finish first; only the event below meets the ended sign-in.
 await page.waitForTimeout(1500);
 await endSignIn(c,page,q=>q.method()==='GET'||q.url().includes('personal-replies'));
 const refused=page.waitForResponse(r=>/\/support\/(?:list|summary)/.test(r.url())&&[401,403].includes(r.status()));
 await supportCustomer(p.h.pool,{userId:'a'},'send',{threadId:p.threadId,clientId:randomUUID(),body:'Yeni sınaq mesajı'});
 await refused;await page.waitForTimeout(300);
 assert.equal(await editor(page).isVisible(),true);assert.equal(await editor(page).inputValue(),'Yarımçıq mətn');
 await save(page).click();await problem(page,'Sessiya bitib. Yenidən daxil ol.');
 await c.close();
});

test('work extends the sign-in without touching the page; after a real end the text comes back to its own account',{timeout:110000},async()=>{
 const c=await p.context();await p.login(c,STAFF);const page=await c.newPage(),second=await c.newPage(),extended=[],refused=[];
 for(const x of [page,second])x.on('response',async r=>{
  const path=new URL(r.url()).pathname;if(path==='/api/team/session/extend')extended.push(r.status());
  if(r.status()===403&&path.startsWith('/api/team/'))refused.push(path);
 });
 await p.chat(page,'/team');await second.goto(p.h.base+'/team',{waitUntil:'domcontentloaded'});
 await p.list(page);await page.locator('.sc-template-add').click();const text='Yarımçıq qalan mətn';await editor(page).fill(text);
 await page.evaluate(()=>{window.__same=document.querySelector('.sc-template-editor textarea');});
 const cookie=async()=>(await c.cookies(p.h.base)).find(x=>x.name==='mirpanel_team')?.value;
 // Eleven hours: only background requests → the cookie does not change.
 await p.clock(11*HOUR,page,second);const before=await cookie(),calls=extended.length;
 await page.evaluate(()=>Promise.all(['/api/team/me','/api/team/settings','/api/team/personal-replies'].map(x=>fetch(x))));
 await page.evaluate(()=>{document.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true}));window.dispatchEvent(new Event('focus'));});
 await page.waitForTimeout(400);assert.equal(await cookie(),before);assert.equal(extended.length,calls);
 // A real key press in one tab, a click and parallel saves in the other.
 await editor(page).press('End');
 for(let n=0;n<40&&await cookie()===before;n++)await page.waitForTimeout(100);
 assert.notEqual(await cookie(),before);
 await second.mouse.click(5,5);
 await Promise.all([page,second].map(x=>x.evaluate(()=>Promise.all([1,2,3].map(()=>fetch('/api/team/presence',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':window.MirpanelTeam.csrfToken},body:'{}'}).then(r=>r.status)))).then(list=>assert.deepEqual(list,[200,200,200]))));
 assert.equal(extended.length,calls+1,'both tabs share one extension');
 assert.equal(await editor(page).inputValue(),text);assert.equal(await page.evaluate(()=>document.querySelector('.sc-template-editor textarea')===window.__same),true,'nothing was redrawn');
 // Past the first twelve hours the person is still signed in.
 await p.clock(13*HOUR,page,second);assert.equal((await c.request.get(p.h.base+'/api/team/me',{headers:ONCE})).status(),200);assert.deepEqual(refused,[]);
 // Nobody touches the panel until the sign-in really ends.
 await p.clock(24*HOUR,page,second);
 await page.waitForTimeout(100);assert.equal(await c.request.get(p.h.base+'/api/team/me',{headers:ONCE}).then(r=>r.status()),401);
 const signIn=async who=>{
  await page.goto(p.h.base+'/login.html');await page.locator('#username').fill(who.username);await page.locator('#password').fill(who.password);
  await page.locator('#loginBtn').click();await page.waitForURL(/\/(?:team|admin\.html)/,{waitUntil:'domcontentloaded'});
 };
 const chat=async()=>{await page.evaluate(()=>{location.hash='canli-destek';});await page.reload({waitUntil:'domcontentloaded'});await p.open(page);};
 // Another account in the same tab does not see it.
 await signIn(p.h.ownerLogin);await chat();await p.list(page);await page.waitForTimeout(500);
 assert.equal(await page.locator('.sc-template-editor').count(),0);assert.equal((await page.locator('body').innerText()).includes(text),false);
 await c.clearCookies();
 // The same account gets it back in the window, and saves it.
 await signIn(STAFF);await chat();await editor(page).waitFor();assert.equal(await editor(page).inputValue(),text);
 await save(page).click();await p.row(page,text).waitFor();
 const kept=()=>page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('mirpanel.quick-reply-draft:')));
 assert.deepEqual(await kept(),[]);
 // "Ləğv et" removes it as well.
 await page.locator('.sc-template-add').click();await editor(page).fill('Ləğv ediləcək');assert.equal((await kept()).length,1);
 await page.locator('.sc-template-cancel').click();assert.deepEqual(await kept(),[]);
 // Signing out closes the sign-in for good.
 const last=await cookie();await page.evaluate(()=>document.querySelector('#logoutBtn').click());await page.waitForURL(/login/);
 assert.equal((await fetch(p.h.base+'/api/team/me',{headers:{cookie:'mirpanel_team='+last}})).status,401);
 await p.clock(0);await c.close();
});

for(const width of [390,1280])test('the window fits and its buttons work at '+width+' px',{timeout:60000},async()=>{
 const phone=width===390,c=await p.context({viewport:{width,height:844},...(phone?{hasTouch:true,isMobile:true}:{})});
 await p.login(c,STAFF);const page=await c.newPage();await p.chat(page,'/team');await p.list(page);
 const press=x=>phone?x.tap():x.click();
 await press(page.locator('.sc-template-add'));
 const text='Uzunsözboşluqsuz'.repeat(12)+' '+width;await editor(page).fill(text);
 const only=route=>route.request().method()==='POST'?route.abort('internetdisconnected'):route.fallback();
 await page.route(REPLIES,only);await press(save(page));await problem(page,'İnternet bağlantısı yoxdur. Yenidən cəhd edin.');
 for(const part of ['.sc-template-sheet','.sc-template-editor textarea','.sc-template-error','.sc-template-save','.sc-template-cancel']){
  const box=await page.locator(part).boundingBox();
  assert.ok(box.x>=0&&box.x+box.width<=width+.5&&box.y>=0&&box.y+box.height<=844.5,part+' '+JSON.stringify(box));
 }
 const inside=await page.evaluate(()=>{const a=document.querySelector('.sc-template-sheet:not([hidden])').getBoundingClientRect(),b=document.querySelector('.sc-template-sheet:not([hidden]) .sc-template-search').getBoundingClientRect();return b.left>=a.left&&b.right<=a.right;});
 assert.equal(inside,true,'the search field stays inside the window');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 if(shots)await page.screenshot({path:shots+'/pencere-'+width+'.png'});
 await page.unroute(REPLIES,only);await press(save(page));await p.row(page,text).waitFor();
 if(shots)await page.screenshot({path:shots+'/saxlandi-'+width+'.png'});
 await press(p.row(page,text).locator('.sc-template-tool').nth(1));await p.row(page,text).waitFor({state:'detached'});
 await c.close();
});
