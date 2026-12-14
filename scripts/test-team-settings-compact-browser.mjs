import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const output='outputs/team-settings-compact';
const email='numune@example.com',password='Test-Pass-123';
const assets=new Set(['admin.css','team-v2.css','team-i18n.js','team-shell.js','team-v2.js','team-settings-page.js','team-settings-page.css']);
await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const [fixture,role,locale] of [['staff','staff','az'],['seller-a','seller','en'],['seller-b','seller','en']]){
  const page=await browser.newPage({viewport:{width:375,height:812}});
  page.setDefaultTimeout(3500);
  let lang=locale;
  let chatLang='az';
  const profile={firstName:'Test',lastName:'Account',displayName:'Test Account',initials:'TA',hasAvatar:false};
  const settings={status:'online',second_currency:null,email,email_verified_at:'2026-12-15T00:00:00Z',
   products:['Netflix','Prime'],notify_order:false,notify_stock:false,notify_expiry:false,notify_daily:false,
   stock_threshold:3,sound_order:false,sound_chat:true};
  if(fixture==='seller-b')delete settings.notify_daily;
  const posts=[];
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url()),asset=url.pathname.slice(1);
   if(assets.has(asset))return route.fulfill({path:'mirpanel-admin/public/'+asset});
   if(url.pathname==='/team')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/team-v2.css">
    <header class="topbar"><div class="headerActions"></div></header><main class="main"><section class="workspace"></section></main>
    <script>window.MirpanelTeam=${JSON.stringify({id:fixture,login:fixture,role,lang,csrfToken:'synthetic',routes:[],views:[]})};</script>
    <script src="/team-i18n.js"></script><script src="/team-shell.js"></script><script src="/team-v2.js" defer></script>`});
   let result={};
   if(request.method()==='POST'){
    const body=request.postDataJSON();posts.push([url.pathname,body]);
    if(url.pathname==='/api/team/settings')Object.assign(settings,body);
    if(url.pathname==='/api/team/lang')lang=body.lang;
    if(url.pathname==='/api/team/chat/lang')chatLang=body.lang;
    if(url.pathname==='/api/team/profile')Object.assign(profile,body,{displayName:body.firstName+' '+body.lastName});
    if(url.pathname==='/api/team/settings/password'||url.pathname==='/api/team/settings/signout-others')result={csrfToken:'renewed'};
   }
   if(url.pathname==='/api/team/settings')result=settings;
   if(url.pathname==='/api/team/chat/lang')result={lang:chatLang};
   if(url.pathname==='/api/team/profile')result=profile;
   return route.fulfill({json:result});
  });
  await page.goto('https://fixture.test/team#team-settings');
  const panel=page.locator('.teamSettingsPage');
  const tabs=panel.locator('nav button');
  await panel.locator('[name=firstName]').waitFor();
  assert.equal(await tabs.count(),3);
  assert.equal(await panel.locator('input[readonly]').count(),1);
  assert.equal(await panel.locator('nav').evaluate(nav=>new Set([...nav.children].map(el=>el.offsetTop)).size),1);
  for(const [index,tab] of ['profile','alerts','security'].entries()){
   if(index)await tabs.nth(index).click();
   assert.equal(await tabs.nth(index).getAttribute('aria-current'),'true');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
   await page.screenshot({path:`${output}/${fixture}-${tab}-375.png`,fullPage:true});
   if(index===1){
    const threshold=await panel.locator('.teamSettingsThreshold').boundingBox();
    const stock=await panel.getByRole('switch',{name:locale==='az'?'📦 Stok bitib':'📦 Out of stock',exact:true}).boundingBox();
    assert.equal(threshold.width,52);
    assert(threshold.x>0&&threshold.x+threshold.width<stock.x);
    assert.equal(await panel.locator('input[aria-label*="chat" i],input[aria-label*="çat" i]').count(),role==='staff'?1:0);
    if(fixture==='seller-b')assert.equal(await panel.getByText('📊 Daily summary',{exact:true}).count(),0);
   }
  }
  await page.reload();
  await panel.locator('input[autocomplete=current-password]').waitFor();
  assert.equal(await tabs.nth(2).getAttribute('aria-current'),'true');
  await panel.getByRole('button',{name:locale==='az'?'Bağla':'Close',exact:true}).click();
  await panel.waitFor({state:'detached'});
  if(fixture==='seller-a'){
   const expectPost=async(path,body,action)=>{
    await Promise.all([
     page.waitForResponse(res=>res.url().endsWith(path)&&res.request().method()==='POST'),action()
    ]);
    assert.deepEqual(posts.filter(([url])=>url===path).at(-1),[path,body]);
   };
   await page.evaluate(()=>window.MirpanelTeamV2.openSettings());
   await tabs.nth(0).click();
   await panel.getByLabel('First name',{exact:true}).fill('Example');
   await expectPost('/api/team/profile',{firstName:'Example',lastName:'Account'},()=>panel.getByRole('button',{name:'Save',exact:true}).click());
   await expectPost('/api/team/settings',{status:'busy'},()=>panel.getByRole('button',{name:/Busy/}).click());
   await expectPost('/api/team/settings',{second_currency:'INR'},()=>panel.getByLabel('Second currency').selectOption('INR'));
   await expectPost('/api/team/lang',{lang:'az'},()=>panel.getByLabel('Language',{exact:true}).selectOption('az'));
   await expectPost('/api/team/lang',{lang:'en'},()=>panel.getByLabel('Dil',{exact:true}).selectOption('en'));
   await expectPost('/api/team/chat/lang',{lang:'ur'},()=>panel.getByLabel('Chat language',{exact:true}).selectOption('ur'));
   await tabs.nth(1).click();
   await expectPost('/api/team/settings/send-verification',{email},()=>panel.getByRole('button',{name:'Save & verify'}).click());
   await expectPost('/api/team/settings/test-email',{},()=>panel.getByRole('button',{name:'Send test',exact:true}).click());
   for(const [label,key] of [['🛒 New order','notify_order'],['📦 Out of stock','notify_stock'],['⏰ Account expiry','notify_expiry'],['📊 Daily summary','notify_daily'],['New order sound','sound_order']]){
    await expectPost('/api/team/settings',{[key]:true},()=>panel.getByRole('switch',{name:label,exact:true}).check());
   }
   await expectPost('/api/team/settings',{stock_threshold:4},async()=>{
    const threshold=panel.getByLabel('Stock threshold');await threshold.fill('4');await threshold.blur();
   });
   await tabs.nth(2).click();
   await panel.getByLabel('Current password').fill(password);
   await panel.getByLabel('New password').fill(password);
   await expectPost('/api/team/settings/password',{currentPassword:password,newPassword:password},()=>panel.getByRole('button',{name:'Change password',exact:true}).click());
   await expectPost('/api/team/settings/signout-others',{},()=>panel.getByRole('button',{name:/Sign out on all other devices/}).click());
  }
  await page.close();
 }
 console.log('T1–T5 PASS: three synthetic accounts, nine 375px screenshots, unchanged request payloads, role visibility, persistence and no horizontal scroll');
}finally{await browser.close();}
