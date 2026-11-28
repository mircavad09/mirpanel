import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const oldHeader=execFileSync('git',['-c','safe.directory='+process.cwd(),'show','0ad05315:site-header.js'],{encoding:'utf8'}),header=fs.readFileSync('customer-header.html','utf8');
const cats=[['subscriptions','Rəqəmsal abunəliklər'],['design','Dizayn proqramları'],['ai','Süni intellekt'],['games','Oyunlar']];
const catalog=cats.map(([key,name])=>`<a data-catalog-category="${key}" href="/mehsul?category=${key}">${name}</a>`).join('')+'<script id="catalogCartProducts" type="application/json">'+JSON.stringify(cats.map(([category])=>({id:category,category})))+'</script>';
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://fixture');if(['/','/mehsul'].includes(u.pathname)){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/site-header.css"><body style="margin:0;background:#090909;color:white">'+(u.searchParams.has('late')?'':header)+'<main style="min-height:1400px">MIRPANEL'+catalog+'</main><script>window.mirpanelDesktopHeader=true;'+(u.searchParams.has('late')?'setTimeout(()=>document.body.insertAdjacentHTML("afterbegin",'+JSON.stringify(header)+'),100);':'')+'</script><script src="/site-header.js"></script>');}
const file=u.pathname.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+u.pathname.slice(18):u.pathname.slice(1);try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{for(const engine of [chromium,webkit]){const b=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});try{
 for(const width of [320,390,430,1024,1280,1440,1920]){
  const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.name));let moduleAttempts=0,scriptAttempts=0;
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/browser-nav.js')return r.fulfill({contentType:'text/javascript',body:'window.mirpanelSharedNav=true; /* stale shell without desktop loader */'});
   if(u.pathname==='/desktop-header.js'&&++scriptAttempts===1)return r.abort();
   if(u.pathname==='/desktop-category-menu.js'&&++moduleAttempts===1)return r.abort();
   if(u.pathname.startsWith('/api/'))return r.fulfill({json:{}});if(u.origin!==origin)return r.abort();return r.continue();});
  await p.goto(origin+'/?late=1');
  if(width>=1000){
   await p.getByRole('button',{name:'Kateqoriyalar',exact:true}).waitFor();eq(await p.locator('.desktop-category-toggle').count(),1);eq(await p.locator('.desktop-apps-toggle').count(),1);eq(scriptAttempts,2);eq(moduleAttempts,2);
   await p.locator('.site-header-nav>a[href="/mehsul"]').focus();await p.getByRole('button',{name:'Kateqoriyalar',exact:true}).click();await p.locator('.desktop-category-item').first().waitFor();eq(await p.locator('.desktop-category-toggle').evaluate(n=>document.activeElement===n),true);eq(await p.locator('.desktop-category-item').count(),4);
   await p.getByRole('button',{name:'Apps',exact:true}).click();await p.waitForFunction(()=>document.querySelectorAll('.desktop-category-item').length===3);
   await p.evaluate(()=>{history.pushState({},'','/mehsul');dispatchEvent(new Event('mirpanel:route-ready'));});eq(await p.locator('.desktop-category-toggle').count(),1);
   await p.addScriptTag({url:origin+'/desktop-header.js?v=categories-bootstrap-20261128'});await p.addScriptTag({url:origin+'/site-header.js'});eq(await p.locator('.desktop-category-toggle').count(),1);
   await p.reload();await p.getByRole('button',{name:'Kateqoriyalar',exact:true}).waitFor();eq(await p.locator('.desktop-category-toggle').count(),1);
  }else{await p.waitForTimeout(600);eq(await p.locator('.desktop-category-toggle:visible,.desktop-apps-toggle:visible').count(),0);eq(moduleAttempts,0);}
  eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);eq(errors,[]);await p.close();console.log('PASS '+engine.name()+' '+width+' stale shell, delayed header, failed script/module, reload, no duplicates');
 }
 // Old dependency chain fails under the same stale browser-nav; new bootstrap above succeeds.
 const p=await b.newPage({viewport:{width:1440,height:900}});await p.route('**/site-header.js',r=>r.fulfill({contentType:'text/javascript',body:oldHeader}));await p.route('**/browser-nav.js?*',r=>r.fulfill({contentType:'text/javascript',body:'window.mirpanelSharedNav=true;'}));await p.route('**/api/**',r=>r.fulfill({json:{}}));await p.goto(origin);await p.waitForTimeout(600);eq(await p.locator('.desktop-category-toggle').count(),0);await p.close();
}finally{await b.close();}}console.log(JSON.stringify({checks,oldChainFailureReproduced:true,realWrites:0}));}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
