import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {extractAdminState,patchAppSource} from '../mirpanel-admin/core.mjs';
import {expandedDrafts} from './expanded-epinby-drafts.mjs';
const plain=x=>JSON.parse(JSON.stringify(x));
const root=process.cwd(),source=fs.readFileSync('app.js','utf8'),base=plain(extractAdminState(source));
const engines=await import(pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT_PATH));
const engine=process.env.MIRPANEL_TEST_ENGINE||'chromium';
let saved=structuredClone(base),writes=0;
const publication={commitSha:'a'.repeat(40),sha:'b'.repeat(40),version:'admin-sort-test'};
const server=http.createServer(async(req,res)=>{
 const json=v=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};
 if(req.url==='/api/admin/state')return json({data:saved,sha:'local-sha',csrfToken:'test',loadedAt:new Date().toISOString()});
 if(req.url==='/api/admin/preview')return json({previewDigest:'local-preview',warnings:[]});
 if(req.url==='/api/admin/save'){let body='';for await(const c of req)body+=c;saved=JSON.parse(body).data;writes++;return json({...publication,committedAt:new Date().toISOString()});}
 if(req.url.startsWith('/api/admin/deploy-status'))return json({cloudflare:{live:true},render:{live:true,commit:publication.commitSha}});
 if(req.url==='/api/admin/history?latest')return json({publication});
 if(req.url.startsWith('/api/'))return json({items:[],products:[],orders:[],counts:{},pagination:{total:0,totalPages:1}});
 const name=req.url.split('?')[0],file=name==='/community-assets/checkout-fields.js'?path.join(root,'mirpanel-admin/community/public/checkout-fields.js'):path.join(root,'mirpanel-admin/public',name);
 if(!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'});res.end(name==='/admin.html'?fs.readFileSync(file,'utf8').replace('</head>','<script src="/admin-draft.js"></script></head>'):fs.readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await engines[engine].launch({headless:true,...(engine==='chromium'?{executablePath:process.env.MIRPANEL_BROWSER_PATH}:{})});
const out='../../outputs/package-sort-20261130';fs.mkdirSync(out,{recursive:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},hasTouch:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://mirpanel.com/**',r=>r.fulfill({status:204,body:''}));
 await page.goto(`http://127.0.0.1:${server.address().port}/admin.html`);
 await page.locator('.navBtn[data-view="products"]').click();await page.waitForFunction(()=>!!state.data);
 const show=async id=>{await page.evaluate(id=>{state.selectedId=id;renderProductForm();},id);await page.locator('.productEditorNav button').nth(1).click();};
 const ids=()=>page.evaluate(()=>selectedProduct().plans.map(p=>String(p.id)));
 for(const productId of ['pubg_mobile','playstation_gbp','prime']){
  if(!base.products.some(p=>p.id===productId))continue;
  await show(productId);const initial=await ids();assert(initial.length);
  assert.equal(await page.locator('[data-package-handle]').count(),initial.length);
  assert(await page.locator('[data-package-step="-1"]').first().isDisabled());assert(await page.locator('[data-package-step="1"]').last().isDisabled());
  if(initial.length>1){
   await page.locator('#plans .planRow').first().evaluate(r=>{r.open=true;r.dataset.testIdentity='preserved';});
   await page.locator('#plans [data-field="price"]').first().fill('24.99');
   const expected=await page.evaluate(()=>structuredClone(selectedProduct().plans));
   await page.locator('[data-package-step="1"]').first().click();
   assert.equal((await ids())[1],initial[0]);
   assert(await page.locator('#plans .planRow').nth(1).evaluate(r=>r.open&&r.dataset.testIdentity==='preserved'));
   assert.equal(await page.locator('#plans .planRow').nth(1).locator('[data-field="price"]').inputValue(),'24.99');
   await page.locator('[data-package-step="-1"]').nth(1).click();
   assert.deepEqual(await page.evaluate(()=>selectedProduct().plans),expected);
  }
 }
 // Synthetic six-row subscription fixture keeps all production data untouched.
 await page.evaluate(()=>{const p=selectedProduct();p.plans=Array.from({length:6},(_,i)=>({...structuredClone(p.plans[0]),id:'sort-fixture-'+i,pricingId:'sort-price-'+i,label:'Sınaq paketi '+i,price:i+1}));renderProductForm();});
 await page.locator('.productEditorNav button').nth(1).click();
 for(const width of [320,390,430,1440]){
  await page.setViewportSize({width,height:1000});await page.locator('#plans').scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'overflow '+width);
  await page.locator('#plans').screenshot({path:out+'/'+engine+'-'+width+'.png'});
 }
 await page.setViewportSize({width:1440,height:1000});await page.locator('#plans').scrollIntoViewIfNeeded();
 const before=await ids();
 const a=await page.locator('[data-package-handle]').first().boundingBox(),z=await page.locator('#plans .planRow').last().boundingBox();
 await page.mouse.move(a.x+a.width/2,a.y+10);await page.mouse.down();await page.mouse.move(a.x+20,z.y+z.height-3,{steps:15});assert.equal(await page.locator('.packageSortGhost').count(),1);await page.mouse.up();
 assert.deepEqual(await ids(),[...before.slice(1),before[0]],'mouse first to last');
 // Touch pointer events exercise the identical handle-only path in both engines.
 await page.locator('[data-package-handle]').last().evaluate(h=>{const r=h.getBoundingClientRect(),target=document.querySelector('#plans .planRow').getBoundingClientRect();h.setPointerCapture=()=>{};h.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:42,pointerType:'touch',clientX:r.x+10,clientY:r.y+10}));h.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,pointerId:42,pointerType:'touch',clientX:r.x+10,clientY:target.y+1}));h.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:42,pointerType:'touch'}));});
 assert.deepEqual(await ids(),before,'touch last to first');
 // Cancel, ordinary row click, and input pointer operations do not reorder.
 await page.locator('#plans .planRow > summary').first().click();assert(await page.locator('#plans .planRow').first().evaluate(r=>r.open));
 await page.locator('[data-package-handle]').first().click();assert(await page.locator('#plans .planRow').first().evaluate(r=>r.open));
 await page.locator('#plans .planRow').first().evaluate(r=>r.open=false);
 const h=await page.locator('[data-package-handle]').first().boundingBox();await page.mouse.move(h.x+10,h.y+10);await page.mouse.down();await page.mouse.move(h.x+10,h.y+90);await page.keyboard.press('Escape');await page.mouse.up();assert.deepEqual(await ids(),before);assert.equal(await page.locator('.packageSortGhost').count(),0);
 await page.evaluate(()=>{const p=selectedProduct();p.plans=Array.from({length:36},(_,i)=>({...structuredClone(p.plans[0]),id:'long-'+i,pricingId:'long-price-'+i,label:'Uzun sınaq siyahısı '+i}));renderProductForm();});
 await page.locator('.productEditorNav button').nth(1).click();await page.locator('[data-package-handle]').first().scrollIntoViewIfNeeded();
 const edgeHandle=await page.locator('[data-package-handle]').first().boundingBox();
 await page.mouse.move(edgeHandle.x+10,edgeHandle.y+10);await page.mouse.down();await page.mouse.move(edgeHandle.x+10,995,{steps:5});
 const scrollBefore=await page.evaluate(()=>scrollY);await page.waitForTimeout(350);assert(await page.evaluate(()=>scrollY)>scrollBefore,'edge auto-scroll');await page.keyboard.press('Escape');await page.mouse.up();
 assert.equal(writes,0,'ordering never auto-publishes');
 await page.locator('#saveProductDraft').click();
 const draft=await page.evaluate(async()=>structuredClone((await MirpanelAdminDraft.read()).data));assert.deepEqual(draft.products.map(p=>p.plans.map(x=>x.id)),await page.evaluate(()=>state.data.products.map(p=>p.plans.map(x=>x.id))));
 // Persist through the real source serialization, retaining IDs and every field.
 const data=await page.evaluate(()=>structuredClone(state.data)),roundtrip=plain(extractAdminState(patchAppSource(source,data)));
 for(const p of data.products){const actual=roundtrip.products.find(x=>x.id===p.id);assert.deepEqual(actual.plans.map(x=>String(x.id)),p.plans.map(x=>String(x.id)));}
 await page.locator('#publishProduct').click();await page.locator('#modalConfirm').click();await page.waitForFunction(()=>!!state.lastPublishResult&&!state.dirty);assert.equal(writes,1);
 const persisted=await ids(),selected=await page.evaluate(()=>state.selectedId);await page.waitForTimeout(400);await page.reload();await page.waitForFunction(()=>!!state.data);await show(selected);assert.deepEqual(await ids(),persisted,'saved order after reload');
 const reordered=structuredClone(base);for(const p of reordered.products)p.plans.reverse();
 const round=plain(extractAdminState(patchAppSource(source,reordered)));
 for(const p of reordered.products)for(const plan of p.plans){const found=round.products.find(x=>x.id===p.id).plans.find(x=>String(x.id)===String(plan.id));for(const key of ['pricingId','supplier','price','active','stock','stockIdentityId','deliveryType'])assert.deepEqual(found[key],plan[key],p.id+'/'+plan.id+'/'+key);}
 const imported=expandedDrafts(reordered.products,JSON.parse(fs.readFileSync('catalog/epinby-expanded-20261130.json','utf8')));
 for(const p of reordered.products){const actual=imported.products.find(x=>x.id===p.id);assert.deepEqual(actual.plans.slice(0,p.plans.length).map(x=>x.id),p.plans.map(x=>x.id));}
 assert.deepEqual(errors.filter(e=>!e.includes('due to access control checks.')),[]);console.log(JSON.stringify({engine,widths:[320,390,430,1440],products:base.products.length,plans:base.products.reduce((s,p)=>s+p.plans.length,0),mouse:true,touchPointer:true,edgeAutoScroll:true,preservedDrafts:true,publishReload:true,sourceRoundtrip:true,supplierAppend:true}));
}finally{await browser.close();server.close();}
