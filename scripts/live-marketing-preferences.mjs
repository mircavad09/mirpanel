// Live guest guard + explicitly intercepted fixture consent state. No live writes.
import fs from 'node:fs';import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out=process.env.MARKETING_TEST_OUT||'../../outputs/marketing-consent-20261202';fs.mkdirSync(out,{recursive:true});const results=[];
for(const engine of [chromium,firefox,webkit]){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{
  const guest=await browser.newContext(),gp=await guest.newPage();await gp.goto('https://mirpanel.com/',{waitUntil:'domcontentloaded'});await gp.waitForTimeout(1200);assert.equal(await gp.locator('.mp-marketing-dialog').count(),0);
  const guard=await guest.request.get('https://mirpanel.com/api/community/marketing/preferences');assert.equal(guard.status(),401);await guest.close();
  const anonymous=await browser.newContext();
  const blockedPost=await anonymous.request.post('https://mirpanel.com/api/community/marketing/preferences',{headers:{Origin:'https://mirpanel.com'},data:{enabled:true,version:'email-updates-20261202-v1',source:'welcome'}});assert.equal(blockedPost.status(),401);
  const crossOrigin=await anonymous.request.post('https://mirpanel.com/api/community/marketing/preferences',{headers:{Origin:'https://example.test'},data:{enabled:true,version:'email-updates-20261202-v1',source:'welcome'}});assert.equal(crossOrigin.status(),403);await anonymous.close();
  for(const width of [390,1440]){
   const ctx=await browser.newContext({viewport:{width,height:1000}}),page=await ctx.newPage(),errors=[];let writes=0,preferenceReads=0;
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(process.argv.includes('--local-module')&&u.pathname==='/community-assets/marketing-preferences.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync('mirpanel-admin/community/public/marketing-preferences.js','utf8')});
    if(u.pathname==='/api/community/marketing/preferences'){
     if(req.method()!=='GET'){writes++;return route.abort();}preferenceReads++;return route.fulfill({contentType:'application/json',body:JSON.stringify({userId:'fixture-marketing-preview',emailVerified:true,subscribed:false,unsubscribed:false,blocked:false,promptAllowed:true,version:'email-updates-20261202-v1'})});
    }
    if(u.pathname==='/api/community/state')return route.fulfill({contentType:'application/json',body:JSON.stringify({profile:{user_id:'fixture-marketing-preview',display_name:'Sınaq hesabı',emailVerified:true,balanceCents:0,avatar:0},unread:0})});
    if(!['GET','HEAD','OPTIONS'].includes(req.method()))return route.abort();return route.continue();
   });
   await page.goto('https://mirpanel.com/',{waitUntil:'domcontentloaded'});
   const dialog=page.locator('.mp-marketing-dialog');try{await dialog.waitFor({timeout:10000});}catch(e){console.log(JSON.stringify({diagnostic:await page.evaluate(()=>({profile:!!window.mirpanelAccountProfile,loader:!!window.MirpanelMarketingLoader,controller:!!window[Symbol.for('mirpanel.marketing.preferences.v1')],dialogs:[...document.querySelectorAll('dialog[open],[aria-modal="true"]')].map(n=>({tag:n.tagName,cls:n.className,rect:n.getBoundingClientRect().toJSON(),ancestors:[n,n.parentElement,n.parentElement?.parentElement].filter(Boolean).map(p=>({cls:p.className,hidden:p.hidden,aria:p.getAttribute('aria-hidden'),display:getComputedStyle(p).display,visibility:getComputedStyle(p).visibility,opacity:getComputedStyle(p).opacity}))})),hidden:document.hidden,signup:!!sessionStorage.getItem('mirpanel:signup-confirmation'),scripts:[...document.scripts].map(n=>n.src).filter(s=>/site-header|browser-nav/.test(s))})),preferenceReads,errors}));throw e;}
   const bounds=await dialog.boundingBox();assert.ok(bounds.x>=20&&bounds.x+bounds.width<=width-20);assert.ok(bounds.width<=480);assert.equal(await dialog.locator('.mp-marketing-brand,.mp-marketing-note').count(),0);
   await page.mouse.click(width-5,5); // inert backdrop: do not activate any preference
   await page.screenshot({path:out+'/live-fixture-'+engine.name()+'-'+width+'.png'});
   await dialog.getByRole('button',{name:'Bağla',exact:true}).click();await page.reload({waitUntil:'domcontentloaded'});await page.waitForTimeout(1200);assert.equal(await dialog.count(),0);assert.equal(writes,0);
   results.push({engine:engine.name(),width,source:'mirpanel.com live assets, isolated consent/account responses',guestGuard:401,preferenceReads,writes,dialog:true,dismissRefresh:true,errors});
   console.log(JSON.stringify({engine:engine.name(),width,dialog:true,guestGuard:401,writes,errors}));await ctx.close();
  }
 }finally{await browser.close();}
}
fs.writeFileSync(out+'/live-fixture-results.json',JSON.stringify({results,authenticatedLiveSave:false,emailsSent:0},null,2));
