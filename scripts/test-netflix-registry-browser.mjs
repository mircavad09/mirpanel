import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT??'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const files=new Set(['admin.css','netflix-registry-admin.js','netflix-registry-admin.css','team-i18n.js']);
const data={today:'2026-12-14',accounts:[
 {email:'jan9@example.com',endsOn:'2027-01-09'},
 {email:'expired@example.com',endsOn:'2026-12-10'},
 {email:'soon@example.com',endsOn:'2026-12-19'},
 {email:'jan1@example.com',endsOn:'2027-01-01',lastRenewal:{renewedOn:'2026-12-14',actorRole:'seller',actorLabel:'Sınaq təchizatçısı'}}
].map((a,i)=>({...a,id:'fixture-'+i,password:'Test-Pass-123',roomList:[{name:'1',pin:'0001',customerId:i?'1001':null,customerName:i?'Sınaq müştərisi':null,sellable:!i}]}))};
let saved,confirmed,december;
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://fixture'),file=url.pathname.slice(1);
 if(files.has(file)){res.setHeader('content-type',file.endsWith('.css')?'text/css':'text/javascript');return res.end(await fs.readFile('mirpanel-admin/public/'+file));}
 if(file==='api/team/netflix-registry'||file==='api/admin/team/netflix-registry'){
  res.setHeader('content-type','application/json');
  if(url.searchParams.get('decemberFix')==='1'){
   if(req.method==='POST'){let raw='';for await(const text of req)raw+=text;december=JSON.parse(raw);return res.end(JSON.stringify({applied:1,already:0,missing:0}));}
   return res.end(JSON.stringify({proposals:[{id:'fixture-1',login:'fixture',currentEndsOn:'2026-12-10',renewedOn:'2026-12-13',endsOn:'2027-01-12',status:'ready'}]}));
  }
  if(url.searchParams.get('stockHistory')==='1'){
   if(req.method==='POST'){let raw='';for await(const text of req)raw+=text;confirmed=JSON.parse(raw);return res.end(JSON.stringify({applied:1,skipped:0}));}
   const proposals=confirmed?[]:[{id:'fixture-1',localPart:'numune',endsOn:'2026-12-10',stockOn:'2026-12-13',newEndsOn:'2027-01-12',rooms:1}];
   return res.end(JSON.stringify({proposals}));
  }
  if(req.method==='POST'){let raw='';for await(const text of req)raw+=text;saved=JSON.parse(raw);return res.end(JSON.stringify({ok:true}));}
  return res.end(JSON.stringify(data));
 }
 if(file){res.writeHead(404);return res.end();}
 const role=url.searchParams.get('role'),lang=url.searchParams.get('lang')||'az';
 res.setHeader('content-type','text/html; charset=utf-8');
 res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><style>main{padding:14px;max-width:1180px;margin:auto}</style><main><div id="registry"></div></main><script>window.MirpanelTeam=${JSON.stringify(role==='owner'?null:{role,lang})};</script><script src="/team-i18n.js"></script><script type="module">import {mountNetflixRegistry} from '/netflix-registry-admin.js';mountNetflixRegistry(document.querySelector('#registry'),async (path,options)=>(await fetch(path,options)).json());</script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,out=process.env.MIRPANEL_REGISTRY_SCREENSHOTS||'outputs/netflix-registry-checks';
await fs.mkdir(out,{recursive:true});
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.MIRPANEL_CHROME??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const role of ['owner','staff','seller'])for(const width of [1440,390]){
  confirmed=null;
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(2500);
  const methods=[];page.on('request',r=>{if(r.url().includes('/api/'))methods.push(r.method());});
  await page.goto(origin+'/?role='+role);
  const root=page.locator('.netflixRegistry'),groups=root.locator('.nrAccount');
  await groups.nth(3).waitFor();
  assert.equal(await root.locator('form,input[type=date],input[type=email],input[type=password],textarea').count(),0);
  assert.equal(await root.getByText('Sıfırla və satışa çıxar',{exact:true}).count(),0);
  const renewal=page.getByRole('button',{name:'↻ Yenilənib (tarix)',exact:true});
  const history=page.getByRole('button',{name:'↻ Stok tarixinə görə yenilə',exact:true});
  const fixFive=page.getByRole('button',{name:'↻ 5 hesabı düzəlt (10/13 dekabr)',exact:true});
  assert.equal(await renewal.count(),role==='owner'?4:0);
  assert.equal(await history.count(),role==='owner'?1:0);
  assert.equal(await fixFive.count(),role==='owner'?1:0);
  assert.deepEqual(await root.locator('.nrBadge').allTextContents(),['Bitib · 10 dekabr','5 gün qalıb · 19 dekabr','18 gün qalıb · 1 yanvar 2027','26 gün qalıb · 9 yanvar 2027']);
  assert.equal(await root.locator('.nrCredentials code').count(),4);
  assert.equal(await root.locator('.nrCustomerId').first().isVisible(),width>800);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await root.getByText('Son yenilənmə: 14 dekabr · Sınaq təchizatçısı (stokdan)',{exact:true}).waitFor();
  await page.screenshot({path:out+'/'+role+'-'+width+'.png',fullPage:true});
  await root.getByRole('searchbox').fill('1001');assert.equal(await groups.count(),3);
  await root.getByRole('searchbox').fill('');
  await root.getByRole('combobox').selectOption('free');assert.equal(await groups.count(),1);
  assert.deepEqual(methods,['GET']);
  if(role==='owner'){
   await root.getByRole('combobox').selectOption('all');
   await renewal.first().click();
   await page.locator('dialog input[type=date]').fill('2026-12-15');
   await page.getByText('Yenilənmə tarixi bu gündən sonra ola bilməz. Bitmə tarixini sistem özü hesablayır.',{exact:true}).waitFor();
   await page.locator('dialog input[type=date]').fill('2026-12-10');
   await page.getByText('Bitmə tarixi: 09.01.2027 (30 gün)',{exact:true}).waitFor();
   const post=page.waitForResponse(r=>r.request().method()==='POST');
   await page.getByRole('button',{name:'Yadda saxla'}).click();await post;
   assert.deepEqual(saved,{id:'fixture-1',renewedOn:'2026-12-10',expectedEndsOn:'2026-12-10'});
   await page.locator('dialog').waitFor({state:'detached'});
   await history.click();
   const pick=page.getByRole('checkbox',{name:'numune'}),confirm=page.getByRole('button',{name:'Təsdiqlə',exact:true});
   await pick.waitFor();assert(await pick.isChecked());
   assert.equal(confirmed,null,'preview must not send a mutation');
   await pick.uncheck();assert(await confirm.isDisabled());
   await pick.check();await confirm.click();
   await page.locator('dialog').waitFor({state:'detached'});
   assert.deepEqual(confirmed,{selected:[{id:'fixture-1',stockOn:'2026-12-13',endsOn:'2026-12-10'}]});
   await history.click();await page.getByText('Yenilənəcək hesab yoxdur',{exact:true}).waitFor();
   assert(await confirm.isDisabled());await page.keyboard.press('Escape');
   december=null;await fixFive.click();
   await page.getByText('12.01.2027',{exact:true}).waitFor();
   assert.equal(december,null);
   await page.getByRole('button',{name:'Təsdiq et',exact:true}).click();
   await page.getByText('✓ 1 hesab yeniləndi, 0 artıq yenilənmişdi, 0 tapılmadı.',{exact:true}).waitFor();
   assert.deepEqual(december,{confirm:true,reviewed:[{id:'fixture-1',currentEndsOn:'2026-12-10'}]});
  }
  await page.close();
 }
 // Current team language policy falls back to English for Urdu and Hindi.
 for(const [lang,label] of [['en','Account registry'],['ur','Account registry'],['hi','Account registry']]){
  const page=await browser.newPage();await page.goto(origin+'/?role=seller&lang='+lang);await page.getByRole('heading',{name:label}).waitFor({timeout:2500});await page.close();
 }
 console.log('T7–T9 PASS DOM read-only, exact expiry order/badges, 3 roles at 1440/390, 4 languages');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
