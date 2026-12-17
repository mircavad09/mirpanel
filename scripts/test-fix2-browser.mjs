import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const order='00000000-0000-4000-8000-000000000001';
const product=(id,ready)=>({id,title:id==='spotify'?'Spotify (öz hesabınız)':'Uzun sınaq məhsulu adı',readyTotal:ready,plans:[{index:0,title:'1 ay',ready,signature:'test'}]});
const stock={products:[product('zero',0),product('spotify',3),product('prime',1)],
 accounts:[{id:order,productId:'spotify',email:'numune@example.com',status:'sold',assigned:true,planName:'1 ay',orderCode:'14916',replacement:{at:'2026-12-17T05:00:00Z',orders:1}}]};
const historyId='00000000-0000-4000-8000-000000000002';
stock.soldHistory=Array.from({length:4},(_,i)=>({id:historyId,kind:'account',productId:'spotify',email:'numune@example.com',
 saleKey:'history-'+i,orderCode:String(16000+i),plan:'1 ay',soldAt:'2026-12-15T09:30:00Z',
 ...(i===0?{replacement:{at:'2026-12-16T05:00:00Z',orders:1},destination:'n•••@•••'}:{problemPending:true,pendingDeliveryId:'delivery-'+i})}));
const screenshots=process.env.MIRPANEL_SOLD_BUYERS_SCREENSHOTS;
if(screenshots)await mkdir(screenshots,{recursive:true});
const files=new Set(['ready-stock-admin.css','team-v2.css','ready-stock-admin.js','ready-stock-browser.js','problem-stock-admin.js','netflix-account-restock.js','netflix-stock-paste.js','team-v2.js','team-i18n.js','admin.css']);
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://fixture'),file=url.pathname.slice(1),role=url.searchParams.get('role');
  if(files.has(file)){
   res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');
   return res.end(await readFile('mirpanel-admin/public/'+file));
  }
  if(/^api\/(?:admin\/)?team\/info-requests$/.test(file)){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({requests:{[order]:{id:'review',reason:'password',customerUpdated:true}}}));}
  if(file.endsWith('/problem')&&url.searchParams.has('review')){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({review:{
   previous:'Test-Pass-123',current:'Test-Pass-123-new',email:{previous:'numune+old@example.com',current:'numune@example.com'}
  }}));}
  if(file.startsWith('api/')){res.setHeader('Content-Type','application/json');return res.end('{}');}
  const seller=role==='seller';
  const fields=seller?'<span data-review-field="password">Test-Pass-123-new</span><span data-review-field="email">numune@example.com</span>':
   '<div><span data-order-field-label>Spotify şifrəniz</span><span data-order-field-value>Test-Pass-123</span></div><div><span data-order-field-label>Gmail ünvanınız</span><span data-order-field-value>numune+old@example.com</span></div>';
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
   <link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/team-v2.css"><link rel="stylesheet" href="/ready-stock-admin.css">
   <main id="stock"></main><article data-payment-order-id="${order}" class="${seller?'sellerOrderCard':''}"><div class="paymentOrderCardDetails">${fields}</div></article>
   <script>${role==='owner'?'':'window.MirpanelTeam='+JSON.stringify({role,csrfToken:'fixture'})};window.replacementRequests=[];</script>
   <script src="/team-i18n.js"></script><script src="/team-v2.js" defer></script>
   <script type="module">
   import {mountReadyStock} from '/ready-stock-admin.js';
   const stock=${JSON.stringify(stock)};
   if(${seller})for(const row of stock.soldHistory){delete row.pendingDeliveryId;row.email='n•••@example.com';}
   mountReadyStock(document.querySelector('#stock'),async(path,options)=>{
    if(!options)return stock;
    const input=JSON.parse(options.body);if(path.endsWith('/search'))return {matches:stock.soldHistory.filter(row=>input.q==='numune@example.com').map(({kind,id,saleKey})=>({kind,id,saleKey}))};replacementRequests.push(input);
    if(input.action==='stock')return {rows:[]};
    if(input.action==='open')return {rows:input.id===${JSON.stringify(historyId)}
     ?stock.soldHistory.slice(1).map((row,i)=>({deliveryId:'delivery-'+(i+1),code:row.orderCode,expiresOn:'2027-01-01'}))
     :[{deliveryId:'fixture',code:'14916',expiresOn:'2027-01-01'}],repeatRequired:true};
    if(input.id===${JSON.stringify(historyId)}){
     const row=stock.soldHistory.find(row=>row.pendingDeliveryId===input.rows[0].deliveryId);
     delete row.problemPending;delete row.pendingDeliveryId;row.replacement={at:'2026-12-17T08:00:00Z',orders:1};
    }
    return {sent:1};
   });
   </script>`);
 }catch{res.statusCode=500;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const width of [375,1280])for(const role of ['owner','staff','seller']){
  const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(3500);
  const origin='http://127.0.0.1:'+server.address().port+'/?role='+role;
  await page.goto(origin);
  const cards=page.locator('.readyStockProduct');
  await cards.first().waitFor();
  assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(n=>n.dataset.product)),['spotify','prime','zero']);
  assert.equal(await cards.locator('[data-product-total]:visible').count(),1);
  assert.equal((await cards.first().locator('.readyStockImage').boundingBox()).width,36);
  assert((await cards.nth(1).boundingBox()).height<=66);
  if(width===375)assert.equal((await cards.first().boundingBox()).y,(await cards.nth(1).boundingBox()).y);
  await page.locator('select[name=product]').selectOption('spotify');
  await page.locator('[data-stock-tab=sold]').click();
  const archived=page.locator('[data-stock-record*=":history-"]');
  assert.equal(await archived.count(),4);
  const archivedFirst=archived.first();
  const positions=await archivedFirst.locator('.readyStockRecordActions > *').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect()));
  assert.equal(positions.length,4);
  assert(positions.every(rect=>Math.abs(rect.y+rect.height/2-positions[0].y-positions[0].height/2)<6));
  const replaced=archived.filter({has:page.locator('.readyStockReplaced')});
  assert.equal(await replaced.count(),1);
  assert.match(await replaced.locator('.readyStockReplaced').getAttribute('title'),/1 sifariş/);
  assert.equal(await archived.locator('.readyStockProblemPending').count(),3);
  assert.equal(await archived.locator('.readyStockReplace').count(),role==='seller'?0:3);
  assert.match(await page.locator('[data-stock-tab=sold]').textContent(),/ · 5$/);
  const search=page.locator('.readyStockSearch input');
  await search.fill('numune@example.com');
  await archived.nth(3).waitFor();
  assert.equal(await page.locator('.readyStockRecord').count(),role==='owner'?4:5);
  if(screenshots&&role==='owner')await page.locator('.readyStockBrowser').screenshot({path:screenshots+'/sold-buyers-'+width+'.png'});
  await search.fill('');
  await page.locator('[data-stock-tab=ready]').click();
  assert.equal(await archived.count(),0);
  await page.locator('[data-stock-tab=sold]').click();
  const tag=page.locator('[data-stock-record="account:'+order+'"] .readyStockReplaced');
  await tag.waitFor();assert.match(await tag.textContent(),/17\.12/);
  const opener=page.locator('[data-stock-record="account:'+order+'"] .readyStockProblem');assert.equal(await opener.textContent(),'⚠');
  await opener.click();
  const modal=page.locator('.problemStockDialog');
  await modal.getByText('Bu hesab artıq əvəzlənib. Yenə də əvəzləmək istəyirsiniz?').waitFor();
  await modal.getByRole('button',{name:'Xeyr'}).click();
  assert.deepEqual(await page.evaluate(()=>replacementRequests.map(r=>r.action)),['open']);
  await page.reload();await cards.first().waitFor();
  await page.locator('select[name=product]').selectOption('spotify');
  await page.locator('[data-stock-tab=sold]').click();
  await tag.waitFor();assert.equal(await archived.count(),4);
  await opener.click();await modal.getByRole('button',{name:'Bəli'}).click();
  await modal.locator('[name=email]').first().fill('numune@example.com');
  await modal.locator('[name=password]').first().fill('Test-Pass-123');
  await modal.locator('.problemStockSend').click();await modal.getByText('1 sifarişə əvəzləmə göndərildi.').waitFor();
  assert.equal(await page.evaluate(()=>replacementRequests.at(-1).confirmRepeat),true);
  await modal.locator('header button').click();
  if(role!=='seller'){
   const pending=archived.filter({hasText:'#16001'});
   await pending.locator('.readyStockReplace').click();
   await modal.getByRole('button',{name:'Bəli'}).click();
   assert.equal(await modal.locator('tbody tr').count(),1);
   assert.match(await modal.locator('tbody').textContent(),/#16001/);
   await modal.getByRole('button',{name:/Stokdan/}).click();
   await modal.getByText('Stokda uyğun hesab yoxdur.').waitFor();
   await modal.locator('[name=email]').fill('numune@example.com');
   await modal.locator('[name=password]').fill('Test-Pass-123');
   await modal.locator('.problemStockSend').click();
   await pending.locator('.readyStockReplaced').waitFor();
   assert.deepEqual(await page.evaluate(()=>replacementRequests.at(-1).rows.map(row=>row.deliveryId)),['delivery-1']);
   assert.equal(await archived.locator('.readyStockProblemPending').count(),2);
   await modal.locator('header button').click();
  }
  const fields=page.locator('[data-payment-order-id] .teamPasswordReview');
  await fields.nth(1).waitFor();
  assert.equal(await fields.filter({hasText:'Test-Pass-123-new'}).locator('s').textContent(),'Test-Pass-123');
  assert.equal(await fields.filter({hasText:'numune@example.com'}).locator('s').textContent(),'numune+old@example.com');
  assert.equal(await page.locator('p.teamPasswordReview').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.close();
 }
 console.log('PASS 375px and 1280px, owner/staff/seller: stock cards, replacement after reload and inline credential history');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
