// SR-1 (AGENTS 134): customers reach MirPanel through the live support window; no phone or messenger is shown.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {extractAdminState} from '../mirpanel-admin/core.mjs';
import {startSite} from '../tests/regression/sr1-site.mjs';
const live=process.argv.includes('--live');
const data=extractAdminState(readFileSync('app.js','utf8'));
for(const key of ['whatsappNumber','phoneDisplay'])assert.equal(data.cms.site[key],undefined,key);
assert.equal(data.cms.footer.whatsapp,undefined);
const site=live?null:await startSite(),origin=live?'https://mirpanel.com':site.origin,results=[];
const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
try{
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900}});
  if(!live)await page.route(url=>url.origin!==origin,route=>route.abort());
  for(const route of ['/','/elaqe']){
   await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   await page.locator('#aiSupportToggle').waitFor({state:'attached'});
   await page.locator('#customerFooter [data-footer-support]').waitFor({state:'attached'});
   assert.equal(await page.locator('a[href^="tel:"],a[href*="wa.me"],#waFab').count(),0);
   assert.ok(!/524\s*35\s*45|whatsapp/i.test(await page.locator('body').innerText()));
   if(route==='/')assert.ok((await page.locator('script[type="application/ld+json"]').allTextContents()).every(s=>!s.includes('"telephone"')));
   await page.locator('#customerFooter [data-footer-support]').evaluate(node=>node.click());
   await page.waitForFunction(()=>document.getElementById('aiSupportToggle').getAttribute('aria-expanded')==='true');
   results.push({width,route,ok:true});
  }
  await page.close();
 }
 console.log(JSON.stringify({live,results}));
}finally{await browser.close();await site?.close();}
