import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {teamViewsFor} from '../../mirpanel-admin/team/team-access.mjs';

const playwright=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(playwright?(playwright.startsWith('file:')?playwright:pathToFileURL(playwright).href):'playwright');
const publicDir='mirpanel-admin/public/';
const assets=['admin.css','admin-mobile-menu.css','admin-mobile-v2.css','admin-mobile-menu.js','admin-mobile-v2.js'];
const roles=[
 {id:'owner',role:'owner'},
 {id:'staff-a',role:'staff'},
 {id:'staff-b',role:'staff'},
 {id:'seller-a',role:'seller',products:['netflix']},
 {id:'seller-b',role:'seller',products:['spotify']}
];
const widths=[360,390,414,768,1280];
const screenshots=process.env.MIRPANEL_MOBILE_ARTIFACTS;
const baseRef=process.env.MIRPANEL_MOBILE_BASELINE;
const baselineAssets=baseRef?new Map(assets.map(name=>[name,execFileSync('git',['-c','safe.directory='+process.cwd().replaceAll('\\','/'),'show',baseRef+':'+publicDir+name])])):null;
const html=await readFile(publicDir+'admin.html','utf8');
const cms=await readFile(publicDir+'cms-admin.js','utf8');
const ownerShellViews=[...cms.slice(cms.indexOf('const viewGroups'),cms.indexOf('const ownerLabels')).matchAll(/\[\s*"([a-z][a-zA-Z]+)"\s*,\s*"[^"\n]+"/g)].map(m=>m[1]).filter(id=>id!=='sellerFinance');
const ownerViews=[...new Set([...html.matchAll(/<(?:a|button)\b(?=[^>]*\bclass="[^"]*\bnavBtn\b)(?=[^>]*\bdata-view="([^"]+)")[^>]*>/g)].map(m=>m[1]).concat(ownerShellViews,['paymentCosts','supportFaq','supportKnowledge']))];
assert.ok(ownerViews.includes('paymentOrders'));
const payload='synthetic-identifier-'.repeat(12)+'@example.test';

function fixture(profile,baseline){
 const views=profile.role==='owner'?ownerViews:teamViewsFor(profile).map(([id])=>id);
 for(const id of ['teamChat','settings'])if(!views.includes(id))views.push(id);
 const link=name=>'<button class="navBtn" data-view="'+name+'">'+name+'</button>';
 const panel=name=>'<section class="panel" data-fixture-view="'+name+'" hidden><h1>'+name+'</h1><div class="formGrid"><label>Axtar<input type="search"></label><label>Tarix<input type="date"></label></div>'+
  '<table><thead><tr><th>Hesab</th><th>Status</th><th>Əməliyyat</th></tr></thead><tbody><tr><td>'+payload+'</td><td>Gözləyir</td><td><button class="btn open-dialog">Aç</button></td></tr></tbody></table></section>';
 const prefix=baseline?'/baseline/':'/';
 return '<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+
  assets.filter(a=>a.endsWith('.css')).map(a=>'<link rel="stylesheet" href="'+prefix+a+'">').join('')+
  '<body><div class="app"><header class="topbar adminMenuHeader"><button class="mobileMenuToggle" aria-controls="adminSidebar">Menyu</button><div><h1 class="mobileTitle">MirPanel</h1><span class="crumb">Sınaq</span></div></header>'+
  '<aside id="adminSidebar" class="sidebar"><button class="mobileMenuClose">×</button><nav class="nav"><div class="navGroup" data-primary-navigation>'+views.map(link).join('')+'</div></nav><button class="logout">Çıxış</button></aside>'+
  '<main class="workspace">'+views.map(panel).join('')+'</main></div>'+
  '<dialog class="teamDialog"><h2>Sınaq pəncərəsi</h2><textarea aria-label="Qeyd"></textarea><p style="min-block-size:110vh">Sınaq</p><form method="dialog"><button class="btn">Bağla</button></form></dialog>'+
  '<script>window.MirpanelTeam='+JSON.stringify(profile.role==='owner'?null:profile)+';document.addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(b)for(const v of document.querySelectorAll("[data-fixture-view]"))v.hidden=v.dataset.fixtureView!==b.dataset.view;if(e.target.closest(".open-dialog"))document.querySelector("dialog").showModal();});document.querySelector("[data-fixture-view]").hidden=false;</script>'+
  assets.filter(a=>a.endsWith('.js')).map(a=>'<script defer src="'+prefix+a+'"></script>').join('')+'</body>';
}
const server=createServer(async(req,res)=>{
 const {pathname}=new URL(req.url,'http://localhost');
 if(pathname.startsWith('/api/')){res.setHeader('Content-Type','application/json');res.end('{}');return;}
 const baseline=pathname.startsWith('/baseline/'),name=pathname.split('/').at(-1),role=roles.find(r=>r.id===name);
 if(role){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fixture(role,baseline));return;}
 if(['login.html','team-login.html'].includes(name)){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await readFile(publicDir+name));return;}
 if(name==='metal-button.css'){res.setHeader('Content-Type','text/css');res.end(await readFile('metal-button.css'));return;}
 if(name==='panel-login.css'){res.setHeader('Content-Type','text/css');res.end(await readFile(publicDir+name));return;}
 if(!assets.includes(name)){res.writeHead(204).end();return;}
 res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript');
 res.end(baseline?baselineAssets.get(name):await readFile(publicDir+name));
});

test('admin mobile menu, cards, controls and full-screen dialog across role fixtures',{timeout:105000},async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:(process.platform==='win32'?{channel:'chrome'}:{})),args:['--disable-gpu','--force-color-profile=srgb']});
 let checked=0;
 try{
  if(screenshots)await mkdir(screenshots,{recursive:true});
  await Promise.all(roles.map(async profile=>{
   const page=await browser.newPage({viewport:{width:360,height:800}});
   try{
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    for(const width of widths){
     await page.setViewportSize({width,height:800});
     await page.goto(origin+'/'+profile.id);
     await page.locator('.mpDrawerShell').waitFor();
     const toggle=page.locator('.mobileMenuToggle');
     const routes=await page.locator('#adminSidebar [data-view]').evaluateAll(ns=>ns.map(n=>n.dataset.view));
     if(width<=768){
      await toggle.click();await page.locator('#adminSidebar.mobileMenuOpen').waitFor();
      assert((await toggle.boundingBox()).width>=44);
      await page.locator('#adminSidebar [data-view]').first().click();
      assert.equal(await toggle.getAttribute('aria-expanded'),'false');
     }
     for(const route of routes){
      const elapsed=await page.evaluate(name=>{const started=performance.now();document.querySelector('[data-view="'+name+'"]').click();return performance.now()-started;},route);
      const section=page.locator('[data-fixture-view="'+route+'"]');
      assert(await section.isVisible());assert(elapsed<2000);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),profile.id+' '+route+' '+width);
      if(width<=768){
       assert.equal(await section.locator('input[type=search]').evaluate(e=>getComputedStyle(e).fontSize),'16px');
       assert.equal(await section.locator('td').first().getAttribute('data-mp-column'),'Hesab');
       assert((await section.locator('.open-dialog').boundingBox()).height>=44);
      }
      checked++;
     }
     if(width<=768){
      await page.locator('[data-fixture-view]:visible .open-dialog').click();
      const modal=page.locator('dialog[open]');
      const box=await modal.boundingBox();assert.equal(Math.round(box.width),width);assert.equal(Math.round(box.height),800);
      await modal.evaluate(e=>{e.scrollTop=e.scrollHeight;});
      const close=modal.locator('.mpMobileDialogClose');const closeBox=await close.boundingBox();
      assert(closeBox.y>=0&&closeBox.y+closeBox.height<=800);
      await close.click();assert.equal(await modal.count(),0);
     }
     assert.deepEqual(errors,[]);
     if(width===1280&&baseRef){
      const capture=async(prefix)=>{
       await page.goto(origin+prefix+'/'+profile.id);await page.locator('.mpDrawerShell').waitFor();
       await page.mouse.move(1279,799);
       await page.evaluate(()=>{for(const section of document.querySelectorAll('[data-fixture-view]'))section.hidden=false;window.scrollTo(0,0);});
       return page.screenshot({fullPage:true,animations:'disabled',...(screenshots?{path:join(screenshots,profile.id+(prefix?'-before':'-after')+'-1280.png')}:{})});
      };
      const before=await capture('/baseline'),after=await capture('');
      const fingerprint=buffer=>createHash('sha256').update(buffer).digest('hex');
      if(fingerprint(before)!==fingerprint(after)){
       const delta=await page.evaluate(async ([a,b])=>{
        const pixels=async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(0,0,canvas.width,canvas.height).data;};
        const [x,y]=await Promise.all([pixels(a),pixels(b)]);let changed=0,max=0;
        for(let i=0;i<x.length;i+=4){const difference=Math.max(...[0,1,2,3].map(j=>Math.abs(x[i+j]-y[i+j])));if(difference){changed++;max=Math.max(max,difference);}}
        return {changed,max};
       },[before.toString('base64'),after.toString('base64')]);
       assert.equal(delta.changed,0,profile.id+' desktop screenshot: '+JSON.stringify(delta));
      }
      console.log('DESKTOP_SECTION_PIXELS',profile.id,routes.length,0);
     }
     if(screenshots)await page.screenshot({path:resolve(join(screenshots,profile.id+'-'+width+'.png')),animations:'disabled'});
    }
   }finally{await page.close();}
  }));
  const login=await browser.newPage({viewport:{width:360,height:800}});
  try{for(const route of ['login.html','team-login.html'])for(const width of widths){
   await login.setViewportSize({width,height:800});await login.goto(origin+'/'+route);
   const input=login.locator('#username');assert(await input.isVisible());
   assert(await login.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(width<=768){assert.equal(await input.evaluate(e=>getComputedStyle(e).fontSize),'16px');assert((await login.locator('#loginBtn').boundingBox()).height>=44);}
  }}finally{await login.close();}
  console.log('ADMIN_MOBILE_FIXTURE_COMBINATIONS',checked,'LOGIN_LAYOUTS',widths.length*2);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
