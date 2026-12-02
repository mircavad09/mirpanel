import fs from 'node:fs';
import http from 'node:http';
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out='../../outputs/assigned-stock-20261202';fs.mkdirSync(out,{recursive:true});
const paths={'/ready-stock-admin.js':'mirpanel-admin/public/ready-stock-admin.js','/ready-stock-browser.js':'mirpanel-admin/public/ready-stock-browser.js','/ready-stock-admin.css':'mirpanel-admin/public/ready-stock-admin.css','/admin.css':'mirpanel-admin/public/admin.css'};
const assets={};for(const [url,path] of Object.entries(paths)){assets[url]=fs.readFileSync(path,'utf8');if(process.argv.includes('--live-assets')){const r=await fetch('https://mirpanel-frankfurt.onrender.com'+url);assert.equal(r.status,200);const body=await r.text();assert.equal(body.replaceAll('\r\n','\n'),assets[url].replaceAll('\r\n','\n'));assets[url]=body;}}
const server=http.createServer((req,res)=>{const path=req.url.split('?')[0];if(assets[path]){res.setHeader('content-type',path.endsWith('.js')?'text/javascript':'text/css');return res.end(assets[path]);}res.setHeader('content-type','text/html;charset=utf-8');res.end('<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css"><main style="padding:12px"><div id="stock"></div></main><script type="module">import {mountReadyStock} from "/ready-stock-admin.js";mountReadyStock(document.querySelector("#stock"),async(url,options)=>{const r=await fetch(url,options);const v=await r.json();if(!r.ok)throw Object.assign(Error(v.error),{status:r.status});return v;});</script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const results=[];
try{for(const [name,engine] of [['chrome',chromium],['firefox',firefox],['webkit',webkit]]){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{for(const width of [320,390,430,1440]){
  const page=await browser.newPage({viewport:{width,height:width===320?568:940}}),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
  const id='00000000-0000-4000-8000-000000000001',target='00000000-0000-4000-8000-000000000002',group='00000000-0000-4000-8000-000000000003';let failed=false;
  await page.route('**/api/admin/payment-ready-stock',async route=>{
   const x=route.request().method()==='POST'?route.request().postDataJSON().assignedStock:null;
   if(x){if(x.action==='open')return route.fulfill({json:{revision:'fixture-revision',email:'masked@example.test',password:'Fixture-only-password',name:'1',pin:'1234',paidUntil:'2027-01-01'}});
    if(x.action==='targets')return route.fulfill({json:{paidUntil:'2027-01-01',targets:[{id:target,email:'masked-target@example.test',name:'5',available:true,compatible:true,endsOn:'2027-03-01'}]}});
    writes.push(x);if(x.action==='save'&&!failed){failed=true;return route.fulfill({status:503,json:{error:'Sınaq: bağlantı bərpa olunur. Eyni sorğunu yenidən sınayın.'}});}return route.fulfill({json:{saved:true}});
   }
   return route.fulfill({json:{products:[{id:'netflix',title:'Netflix Şəxsi',message:'Sintetik qayda',plans:[{index:0,title:'1 ay',signature:'fixture',sales:5,ready:1}]}],accounts:[],netflixRooms:[{id,groupId:group,accountEmail:'masked@example.test',name:'1',endsOn:'2027-03-01',deliveryId:'00000000-0000-4000-8000-000000000004',status:'paid',active:true,paidUntil:'2027-01-01',customer:{name:'Sınaq müştərisi',id:'fixture',memberNumber:'TEST'}}]}});
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('.readyStockArchive > summary').click();
  await page.getByText('İdarə et',{exact:true}).first().click();
  await page.getByRole('button',{name:'Məlumatları düzəlt',exact:true}).click();let dialog=page.locator('.readyAssignedDialog[open]');await dialog.locator('[name=pin]').waitFor();
  assert.equal(await dialog.locator('[name=password]').inputValue(),'Fixture-only-password');assert.equal(await dialog.locator('[name=pin]').inputValue(),'1234');
  await dialog.locator('[name=name]').fill('5');await dialog.locator('[name=pin]').fill('9876');await dialog.locator('[name=reason]').fill('Sintetik düzəliş');
  await dialog.locator('[name=pin]').evaluate(x=>x.type='password');
  await dialog.screenshot({path:out+'/admin-edit-'+name+'-'+width+'.png'});
  await dialog.getByRole('button',{name:'Dəyişiklikləri saxla',exact:true}).click();await dialog.getByText(/Sınaq: bağlantı/).waitFor();
  assert.equal(await dialog.locator('[name=name]').inputValue(),'5');await dialog.getByRole('button',{name:'Yenidən cəhd et',exact:true}).click();await dialog.waitFor({state:'hidden'});
  assert.deepEqual(writes[0],writes[1]);
  await page.getByRole('button',{name:'Otağı / hesabı dəyiş',exact:true}).click();dialog=page.locator('.readyAssignedDialog[open]');await dialog.locator('[name=targetId]').waitFor();
  await dialog.locator('[name=search]').fill('olmayan');assert.equal(await dialog.locator('[name=targetId] option').count(),1);await dialog.locator('[name=search]').fill('target');await dialog.locator('[name=targetId]').selectOption(target);
  await dialog.locator('[name=reason]').fill('Sintetik takas');await dialog.locator('[name=disposition]').selectOption('review');
  const geometry=await dialog.evaluate(d=>({sw:d.scrollWidth,cw:d.clientWidth,right:d.getBoundingClientRect().right,left:d.getBoundingClientRect().left,height:d.getBoundingClientRect().height,iw:innerWidth,ih:innerHeight,overflow:[...d.querySelectorAll('*')].filter(n=>n.getBoundingClientRect().right>d.getBoundingClientRect().right).map(n=>({tag:n.tagName,name:n.name,w:n.getBoundingClientRect().width,display:getComputedStyle(n).display}))}));
  // WebKit counts native option text in scrollWidth even when every control is
  // inside the viewport. Verify both actual control bounds and horizontal clip.
  assert.ok(!geometry.overflow.length&&await dialog.evaluate(d=>getComputedStyle(d).overflowX==='hidden')&&geometry.right<=geometry.iw-15&&geometry.left>=15&&geometry.height<=geometry.ih-30,JSON.stringify({name,width,geometry}));
  await dialog.screenshot({path:out+'/admin-swap-'+name+'-'+width+'.png'});
  await dialog.getByRole('button',{name:'Dəyişməni təsdiqlə',exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(writes[2].targetId,target);assert.equal(writes[2].disposition,'review');
  await page.getByRole('button',{name:'Otağı / hesabı dəyiş',exact:true}).click();await page.locator('.readyAssignedDialog [name=targetId]').waitFor();await page.keyboard.press('Escape');await page.locator('.readyAssignedDialog').waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);results.push({engine:name,width,saveRetrySameId:true,swap:true,escape:true,overflow:false});await page.close();
 }}finally{await browser.close();}
}
 console.log(JSON.stringify({passed:results.length,fixtures:true,realStockWrites:0,results}));
}finally{await new Promise(r=>server.close(r));}
