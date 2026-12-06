import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out='outputs/renewal-summary-20261206';fs.mkdirSync(out,{recursive:true});
const live=process.argv.includes('--live-assets'),assets=new Map();let writes=0;
const server=http.createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://local').pathname;
 if(req.method!=='GET'){writes++;res.statusCode=405;return res.end();}
 if(path==='/'){res.setHeader('content-type','text/html; charset=utf-8');return res.end('<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/community-assets/shop.css"><body style="background:#101010;color:white"><main class="shop-page"><section class="checkout-unified-card" id="test"></section></main>');}
 const file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.slice(18):path.slice(1);
 if(file.includes('..')||!fs.existsSync(file)){res.statusCode=404;return res.end();}
 res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'image/png');
 if(live&&/\.(js|css)$/.test(file)){if(!assets.has(path)){const r=await fetch('https://mirpanel.com'+path+'?v=renewal-summary-20261206');assert.equal(r.status,200);const t=await r.text();assert.equal(t.replaceAll('\r\n','\n'),fs.readFileSync(file,'utf8').replaceAll('\r\n','\n'));assets.set(path,t);}return res.end(assets.get(path));}
 res.end(fs.readFileSync(file));
 }catch(e){res.statusCode=500;res.end();console.error(e.message);}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const cap={productId:'capcut',title:'CapCut Pro',planName:'1 Ay (endirim)',quantity:1,unitCents:499,oldUnitCents:2000,image:'/uploads/products/capcut-1792446915889-2c0554fd.png',renewalKind:'existing',renewalExpiresOn:'2026-12-07',detailsMissing:false,warrantyMode:'none'};
try{for(const engine of[chromium,webkit]){const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});try{for(const width of[320,390,430,1440]){const p=await browser.newPage({viewport:{width,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(base);for(const mixed of[false,true]){
 const items=mixed?[cap,{...cap,productId:'netflix',title:'Netflix SINAQ',unitCents:600,oldUnitCents:null,detailsMissing:true,image:'/assets/spotify.png'},{...cap,title:'Adi alış',renewalKind:undefined,renewalExpiresOn:undefined}]:[cap];
 await p.evaluate(async items=>{const {renderCheckoutSummary}=await import('/community-assets/checkout-summary.js');window.edited=[];document.querySelector('#test').replaceChildren(renderCheckoutSummary({items,totalCents:items.reduce((s,x)=>s+x.unitCents*x.quantity,0)},{onRenewalEdit:item=>window.edited.push(item.productId)}));},items);
 await p.waitForFunction(()=>!!document.querySelector('link[data-checkout-summary-style]')?.sheet);await p.locator('.order-summary-art img').first().evaluate(i=>i.decode());
 assert.equal(await p.locator('.order-summary-renewal').count(),mixed?2:1);assert.equal(await p.locator('.checkout-renewal-fields').count(),0);assert(!(await p.locator('#test').innerText()).includes('Mövcud hesab / otaq'));assert.equal(await p.getByText('Mövcud bitmə: 07.12.2026',{exact:true}).count(),mixed?2:1);
 const edit=p.locator('.order-summary-renewal-edit').first();assert.equal(await edit.innerText(),'Redaktə et');await edit.focus();await p.keyboard.press('Enter');assert.deepEqual(await p.evaluate(()=>window.edited),['capcut']);
 assert.equal(await p.locator('.order-summary-renewal .order-summary-art img').first().evaluate(i=>getComputedStyle(i).objectFit),'cover');if(mixed)assert.equal(await p.locator('.order-summary-item:not(.order-summary-renewal) img').evaluate(i=>getComputedStyle(i).objectFit),'contain');
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 if(engine===chromium&&[390,1440].includes(width))await p.locator('#test').screenshot({path:out+'/'+(mixed?'mixed':'renewal')+'-'+width+'.png'});
 }await p.close();console.log('PASS '+engine.name()+' '+width+' renewal/mixed, date, row edit, keyboard, cover, ordinary image unchanged, no overflow');}}finally{await browser.close();}}assert.equal(writes,0);console.log('PASS zero business writes; published assets '+assets.size);
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
