import assert from 'node:assert/strict';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(5000);
  await page.route('https://seller-correction.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path!=='/')return route.fulfill({path:'mirpanel-admin/public'+path,contentType:path.endsWith('.css')?'text/css':'text/javascript'});
   return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><section id="orders"></section><script type="module">
    import {mountSellerOrderTabs} from '/team-seller-finance.js';
    const money={USD:[9,7,2],INR:[],PKR:[]}; let completed=false;
    const item={id:'synthetic',code:'5001',day:'2026-12-16',createdAt:'2026-12-16T08:00:00Z',customer:{name:'Synthetic Customer'},
     lines:[{id:'ordinary',title:'Synthetic Spotify',plan:'1 month',quantity:1,remaining:0,account:{email:'numune@example.com',password:'Test-Pass-123'},delivery:{mode:'credentials',message:'Synthetic delivery'},money}]};
    mountSellerOrderTabs(document.querySelector('#orders'),async (url,payload)=>{
     if(payload){window.sent=payload;completed=true;return {status:'completed'};}
     const tab=new URL(url,location.href).searchParams.get('tab'),items=(completed?tab==='today':tab==='pending')?[{...item,state:completed?'completed':'pending',correction:!completed,canDeliver:!completed,passwordUpdatedAt:!completed?item.createdAt:null,completedAt:completed?item.createdAt:null}]:[];
     return {items,counts:{pending:+!completed,today:+completed,all:+completed,cancelled:0},options:{products:[]},today:item.day,groups:items.map(o=>({day:o.day})),summary:{...money,count:items.length}};
    });
   </script></html>`});
  });
  await page.goto('https://seller-correction.test/');
  await page.locator('.sellerOrderArrival').getByText('Updated password',{exact:true}).waitFor();
  await page.locator('[data-seller-deliver]').click();
  const dialog=page.locator('dialog.sellerDeliverySheet');
  const password=dialog.locator('input[name=password]'),email=dialog.locator('input[name=email]');
  await dialog.locator('.sellerCredentialRow').last().getByText('✎',{exact:true}).click();
  assert.equal(await password.getAttribute('type'),'text');
  assert.equal(await password.getAttribute('autocomplete'),'off');
  assert.equal(await password.getAttribute('spellcheck'),'false');
  assert(await password.evaluate(n=>document.activeElement===n&&!n.readOnly));
  await password.fill('Test-Pass-123@@@');
  await dialog.locator('.sellerCredentialRow').last().getByText('✓',{exact:true}).click();
  await dialog.locator('.sellerCredentialRow').first().getByText('✎',{exact:true}).click();
  await email.fill('numune@example.com');
  await dialog.locator('.teamDialogActions .primary').click();
  await page.getByText('✓ Completed',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.sent.password),'Test-Pass-123@@@');
  assert.equal(await page.locator('[data-seller-tab=pending] strong').textContent(),'0');
  assert.equal(await page.locator('[data-seller-tab=today] strong').textContent(),'1');
  assert.equal(await page.locator('[data-seller-tab=today] small').textContent(),'Today Done');
  await page.close();console.log('T5 PASS',width);
 }
}finally{await browser.close();}
