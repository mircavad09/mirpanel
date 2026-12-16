import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const pageHtml=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css">
<div id="root"></div><script type="module">
import {createStockBrowser} from '/ready-stock-browser.js';
import {openProblemStock} from '/problem-stock-admin.js';
const rows=Array.from({length:30},(_,i)=>({deliveryId:'synthetic-'+i,code:String(15040+i),customer:'Uzun sınaq müştəri adı '+i,expiresOn:'2027-01-14'}));
window.calls=[];
const browser=createStockBrowser({translate:s=>s,search:async()=>({matches:[]}),renderRow:()=>document.createElement('div'),onReady:row=>calls.push('ready:'+row.id),onProblem:(row,button)=>openProblemStock({
 endpoint:'/fixture',source:{kind:row.kind},button,productName:row.product,translate:s=>s,
 api:async(_endpoint,init)=>{const request=JSON.parse(init.body);calls.push(request.action);return request.action==='open'?{rows}:request.action==='stock'?{rows:[]}:{sent:request.rows.length};}
})});
document.querySelector('#root').append(browser.element);
browser.update('test',[{id:'one',kind:'account',bucket:'sold',email:'numune@example.com',product:'Sınaq məhsulu',orderCode:'15002',plan:'1 ay',manage:true,data:{assignedAt:'2026-12-15T15:49:00Z'}},{id:'review',kind:'account',bucket:'other',email:'numune@example.com',product:'Sınaq məhsulu',manage:true,data:{reviewNote:'Satışdan çıxarılıb: №15002 qismən ləğv, şifrəni dəyişib yenidən hazır edin'}}]);
</script>`;
const server=http.createServer(async(req,res)=>{
 try{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/'){res.setHeader('Content-Type','text/html');res.end(pageHtml);return;}
  if(!['/admin.css','/ready-stock-admin.css','/ready-stock-browser.js','/problem-stock-admin.js'].includes(p)){res.writeHead(404).end();return;}
  const body=await readFile('mirpanel-admin/public'+p);
  res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':'text/css');res.end(body);
 }catch{res.writeHead(500).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const width of [375,1280]){
  const page=await browser.newPage({viewport:{width,height:width===375?740:820}});page.setDefaultTimeout(3500);
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByRole('button',{name:'Satılıb · 1'}).click();
  const opener=page.getByRole('button',{name:'Problemli hesab',exact:true});
  assert.equal(await opener.textContent(),'⚠');
  const icon=await opener.boundingBox();assert.equal(icon.width,32);assert.equal(icon.height,32);
  await opener.click();
  const dialog=page.locator('.problemStockDialog'),list=dialog.locator('.problemStockTable');
  await dialog.getByText('Sınaq məhsulu · 30 sifariş').waitFor();
  assert.equal(await dialog.locator('thead').isVisible(),width>768);
  assert.equal(await dialog.locator('th').filter({hasText:'PIN'}).count(),0);
  await dialog.locator('.problemStockSelect input').uncheck();
  await dialog.locator('tbody input[type=checkbox]').first().check();
  assert.equal(await dialog.locator('.problemStockSelect span').textContent(),'1 / 30 seçilib');
  await dialog.locator('[name=commonEmail]').fill('numune@example.com');
  await dialog.locator('[name=commonPassword]').fill('Test-Pass-123');
  await dialog.getByRole('button',{name:'Seçilənlərə doldur'}).click();
  assert.equal(await dialog.locator('[name=email]').first().inputValue(),'numune@example.com');
  assert.equal(await dialog.locator('[name=password]').first().inputValue(),'Test-Pass-123');
  assert.equal(await list.evaluate(e=>e.scrollWidth<=e.clientWidth&&e.scrollHeight>e.clientHeight),true);
  await list.evaluate(e=>e.scrollTop=e.scrollHeight);
  const footer=await dialog.locator('.problemStockSend').boundingBox();assert(footer.y+footer.height<= (width===375?740:820));
  const size=await dialog.boundingBox();assert(size.width<=Math.min(width,720));
  assert(size.height<=(width===375?740:820*.85));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await dialog.locator('.problemStockSend').click();
  await dialog.getByText('1 sifarişə əvəzləmə göndərildi.').waitFor();
  await dialog.getByRole('button',{name:'Bağla',exact:true}).click();
  await page.getByRole('button',{name:'Hazır deyil · 1'}).click();
  const held=page.locator('[data-stock-record="account:review"]');
  await held.getByText('Satışdan çıxarılıb:',{exact:false}).waitFor();
  assert.equal(await held.getByRole('button',{name:'Redaktə et'}).isVisible(),true);
  await held.getByRole('button',{name:'Hazır et'}).click();
  assert.deepEqual(await page.evaluate(()=>calls),['open','send','ready:review']);
  await page.close();
 }
 console.log('PASS 375px and 1280px stock row, dialog, selection, fill, scroll, send and review action');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
