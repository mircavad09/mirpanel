import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:net';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';

const executable=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(executable?(executable.startsWith('file:')?executable:pathToFileURL(executable).href):'playwright');
const widths=[360,390,414,768,1280];

test('authenticated local owner, staff and seller sections fit every viewport',{timeout:105000},async()=>{
 // Disable job loops in this disposable local server. The real routes and role checks remain active.
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const portProbe=createServer();
 await new Promise((resolve,reject)=>{portProbe.once('error',reject);portProbe.listen(0,'127.0.0.1',resolve);});
 const port=portProbe.address().port;await new Promise(resolve=>portProbe.close(resolve));
 const h=await startTeamShell({port}),browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:(process.platform==='win32'?{channel:'chrome'}:{}));
 const out=process.env.MIRPANEL_MOBILE_ARTIFACTS;
 if(out)await mkdir(out,{recursive:true});
 try{
  await createTeamStore(async()=>h.pool).create({login:'owner',role:'owner'},{login:'qa.staff.b',password:'Synthetic-staff-2',role:'staff'});
  const users=[
   {owner:true,id:'owner'},
   {id:'staff-a',login:'qa.staff',password:'Synthetic-staff-1'},
   {id:'staff-b',login:'qa.staff.b',password:'Synthetic-staff-2'},
   {id:'seller-a',login:'qa.seller.a',password:'Synthetic-seller-1'},
   {id:'seller-b',login:'qa.seller.b',password:'Synthetic-seller-2'}
  ];
  let combinations=0;
  await Promise.all(users.map(async who=>{
   const page=await browser.newPage({viewport:{width:390,height:800}});
   try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===h.base?route.continue():route.abort());
    const errors=[];page.on('pageerror',e=>errors.push(e.message.split('\n')[0]));
    const response=await page.request.post(h.base+(who.owner?'/api/login':'/api/team/login'),{headers:{origin:h.base},data:who.owner?h.ownerLogin:{login:who.login,password:who.password}});
    assert.equal(response.status(),200,who.id+' signin');
    await page.goto(h.base+(who.owner?'/admin.html':'/team'),{waitUntil:'domcontentloaded',timeout:15000});
    await page.locator('.mpDrawerShell').waitFor({timeout:15000});
    // The shell can exist before CMS's deferred initial navigation commits.
    await page.locator('#adminSidebar [data-view].active').waitFor({state:'attached',timeout:15000});
    const routes=await page.locator('#adminSidebar [data-view]').evaluateAll(n=>[...new Set(n.map(x=>x.dataset.view))]);
    assert(routes.includes('paymentOrders'),who.id+' orders');
    if(!who.owner&&who.id.startsWith('seller'))assert(!routes.includes('liveSupport'));
    for(const width of widths){
     await page.setViewportSize({width,height:800});
     if(width<=768){
      const toggle=page.locator('.mobileMenuToggle');
      await toggle.click();await page.locator('#adminSidebar.mobileMenuOpen').waitFor({timeout:5000});
      await page.locator('#adminSidebar .mobileMenuClose').click();
      assert.equal(await toggle.getAttribute('aria-expanded'),'false');
     }
     for(const route of routes){
      const started=performance.now();
      await page.evaluate(route=>document.querySelector('#adminSidebar [data-view="'+route+'"]').click(),route);
      const view=page.locator('#'+route+'View');
      await view.waitFor({state:'visible',timeout:5000});
      assert(performance.now()-started<5000,who.id+' slow section '+route);
      assert(await page.locator('#adminSidebar [data-view="'+route+'"]').evaluate(n=>n.classList.contains('active')),who.id+' '+route);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),who.id+' '+route+' '+width);
      if(out&&width===390)await page.screenshot({path:join(out,'actual-'+who.id+'-'+route+'-390.png'),animations:'disabled'});
      combinations++;
     }
     if(out&&width===390)await page.screenshot({path:join(out,'actual-'+who.id+'-390.png')});
    }
    assert.deepEqual(errors,[],who.id+' page errors');
   }finally{await page.close();}
  }));
  console.log('AUTHENTICATED_ADMIN_MOBILE_COMBINATIONS',combinations);
 }finally{await browser.close();await h.close();}
});
