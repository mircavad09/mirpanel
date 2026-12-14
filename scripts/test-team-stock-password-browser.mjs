import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch(process.env.MIRPANEL_TEST_CHROME?{executablePath:process.env.MIRPANEL_TEST_CHROME}:{});
const product=id=>({id,title:id==='netflix'?'Netflix Şəxsi':'Spotify Premium',message:'',plans:[{index:0,title:'1 ay',signature:'fixture',sales:5,ready:1}]});
const server=http.createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://fixture').pathname;
  if(path==='/stock'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css"><main id="stock"></main>
    <script type="module">import {mountReadyStock} from '/ready-stock-admin.js';mountReadyStock(document.querySelector('#stock'),async(url,options)=>{
     if(options?.method==='POST'&&JSON.parse(options.body).netflixRoomCards)return {released:1,roomOutcomes:[{name:'1',kind:'released'}],netflixBatch:{roomIds:['fixture-room']}};
     return {products:${JSON.stringify(['netflix','spotify'].map(product))},netflixRooms:[]};
    });</script>`);
  }
  if(path==='/delivery'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><script src="/unified-delivery-admin.js"></script>
    <button id="open" onclick="window.MirpanelUnifiedDelivery.open('fixture',{api:async()=>({lines:[{index:0,quantity:1,remaining:1,title:'Spotify Premium'}]}),apply(){},toast(){}})">Təhvil et</button>`);
  }
  const asset=path==='/team/login'?'team-login.html':path.slice(1);
  if(!/^[a-zA-Z0-9._-]+\.(?:html|css|js)$/.test(asset)){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',asset.endsWith('.html')?'text/html; charset=utf-8':asset.endsWith('.css')?'text/css':'text/javascript');return res.end(await fs.readFile('mirpanel-admin/public/'+asset));
 }catch{res.statusCode=404;res.end();}
});
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port,out=process.env.MIRPANEL_SUPPORT_SCREENSHOTS;
 if(out)await fs.mkdir(out,{recursive:true});
 const p=await browser.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(5000);
 p.on('pageerror',e=>console.error(e.message));
 async function check(field,eye){
  await field.waitFor();assert.equal(await field.getAttribute('type'),'text');
  await field.fill('Test-Pass-123');await eye.click();assert.equal(await field.getAttribute('type'),'password');
  await eye.click();assert.equal(await field.getAttribute('type'),'text');
  assert.equal(await field.inputValue(),'Test-Pass-123');
 }
 for(const [name,path] of [['team','/team/login'],['owner','/login.html']]){
  await p.goto(base+path);assert.equal(await p.locator('#password').getAttribute('autocomplete'),'current-password');
  await check(p.locator('#password'),p.locator('#togglePassword'));
  if(out)await p.screenshot({path:out+'/'+name+'-login-390.png'});
 }
 await p.goto(base+'/stock');
 for(const id of ['netflix','spotify']){
  await p.locator('select[name=product]').selectOption(id);
  const form=p.locator('[data-messages] .readyStockEntry').first();
  await check(form.locator('input[name=password]'),form.locator('[data-password-visibility]'));
  if(out)await p.screenshot({path:out+'/'+id+'-stock-390.png'});
  if(id==='netflix'){
   await form.locator('input[name=email]').fill('numune@example.com');
   await form.locator('input[name=name]').fill('1');await form.locator('input[name=pin]').fill('0012');
   await p.getByRole('button',{name:'Hesabları stoka əlavə et',exact:true}).click();
   await p.getByText('↻ Yenidən satışa',{exact:true}).waitFor();
   assert.match(await p.locator('[data-submit-status]').innerText(),/1 otaq stoka əlavə olundu — 0 yeni, 1 yenidən satışa/);
   assert.equal(await p.locator('[data-messages] input[name=confirmedEmpty]').count(),0);
   if(out)await p.screenshot({path:out+'/netflix-resell-390.png'});
  }
 }
 await p.goto(base+'/delivery');await p.locator('#open').click();
 await check(p.locator('dialog [name=password]'),p.locator('dialog [data-password-visibility]'));
 if(out)await p.screenshot({path:out+'/delivery-390.png'});
 console.log('T3 PASS: owner/team login, Netflix and Spotify stock and shared delivery toggle, autocomplete preserved');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
