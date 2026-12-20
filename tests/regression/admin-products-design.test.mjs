import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,join,extname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {extractAdminState} from '../../mirpanel-admin/core.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const publicDir=join(root,'mirpanel-admin','public');
const pw=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
const shots=process.env.MIRPANEL_PRODUCT_DESIGN_SHOTS;
const read=path=>readFileSync(join(root,path),'utf8');

test('product editor preserves drafts, publishing, product sort and responsive navigation',{timeout:90000},async()=>{
 const data=extractAdminState(read('app.js'));
 const product=data.products.find(p=>p.id==='prime');
 product.title='Sınaq məhsulu — Amazon Prime Video';product.bestSeller=true;product.order=1;
 const other=data.products.find(p=>p.id==='spotify');other.order=2;other.bestSeller=false;
 const invalid=data.products.find(p=>p!==product&&p!==other);invalid.bestSeller='false';
 const ordered=data.products.filter(p=>p!==product&&p!==other).sort((a,b)=>a.order-b.order);
 ordered.forEach((p,i)=>p.order=i+3);
 let savedData=structuredClone(data),previewData,saveData;
 const moves=[],features=[],uploads=[];
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.hostname==='mirpanel.com'&&req.resourceType()==='image'){
    const fixture=join(root,p.slice(1));
    if(existsSync(fixture))return route.fulfill({path:fixture});
    return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="#17385b"/><text x="160" y="95" text-anchor="middle" fill="white">Sınaq</text></svg>'});
   }
   if(url.hostname!=='127.0.0.1')return route.abort();
   if(p==='/api/admin/state')return route.fulfill({json:{data:savedData,sha:'fixture-sha',csrfToken:'fixture',loadedAt:new Date().toISOString()}});
   if(p==='/api/admin/payment-sale-state')return route.fulfill({json:{paused:false}});
   if(p==='/api/admin/home-featured'&&req.method()==='POST'){
    const payload=req.postDataJSON();
    if(payload.operation==='move'){
     moves.push(payload);
     const list=[...savedData.products].sort((a,b)=>a.order-b.order),moved=list.find(p=>p.id===payload.productId);
     list.splice(list.indexOf(moved),1);
     const anchor=list.find(p=>p.id===payload.anchorId);
     list.splice(anchor?list.indexOf(anchor)+(payload.after?1:0):list.length,0,moved);
     list.forEach((p,i)=>p.order=i+1);savedData.products=list;
     return route.fulfill({json:{orders:list.map(({id,order})=>({id,order}))}});
    }
    features.push(payload);savedData.products.find(p=>p.id===payload.productId).bestSeller=payload.selected;
    return route.fulfill({json:{selected:payload.selected}});
   }
   if(p==='/api/upload-product-image'){
    const payload=req.postDataJSON();uploads.push(payload);
    return route.fulfill({json:{ok:true,staged:true,path:'uploads/products/fixture.png',previewDataUrl:'data:image/png;base64,'+payload.contentBase64}});
   }
   if(p==='/api/admin/preview'&&req.method()==='POST'){
    previewData=req.postDataJSON().data;
    return route.fulfill({json:{previewDigest:'fixture-digest',productCount:data.products.length,activeProductCount:data.products.length,pageCount:2,warnings:[]}});
   }
   if(p==='/api/admin/save'&&req.method()==='POST'){
    saveData=req.postDataJSON();
    savedData=saveData.data;
    return route.fulfill({json:{sha:'fixture-new-sha',commitSha:'a'.repeat(40),committedAt:new Date().toISOString()}});
   }
   if(p.startsWith('/api/')){
    if(p==='/api/admin/payment-orders')return route.fulfill({json:{orders:[],counts:{},statistics:{products:[{id:'prime',count:41}]}}});
    if(p==='/api/session')return route.fulfill({json:{csrfToken:'fixture',pendingUploads:[]}});
    if(p==='/api/admin/product-sales')return route.fulfill({json:{products:[],total:0}});
    return route.fulfill({json:{items:[],products:[],orders:[],counts:{},banners:[],stories:[]}});
   }
   if(p.startsWith('/community-assets/')){
    const file=join(root,'mirpanel-admin','community','public',p.slice('/community-assets/'.length));
    if(existsSync(file))return route.fulfill({path:file});
   }
   const file=resolve(publicDir,'.'+(p==='/'?'/admin.html':p));
   if(file.startsWith(publicDir)&&existsSync(file))return route.fulfill({path:file});
   if(p.startsWith('/assets/')||p.startsWith('/images/'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="#17385b"/><text x="160" y="95" text-anchor="middle" fill="white">Sınaq</text></svg>'});
   return route.fulfill({status:404,body:''});
  });
  await page.addInitScript({content:read('mirpanel-admin/public/admin-draft.js')});
  await page.goto('http://127.0.0.1:48391/admin.html#products');
  await page.waitForFunction(()=>globalThis.document.querySelector('#productList .productItem')!==null);
  await page.locator('.navBtn[data-view=products]').first().evaluate(n=>n.click());
  await page.locator('.productItem[data-id=prime]').click();
  await page.locator('#productTitle').waitFor();
  const layoutIssues=[];
  async function checkList(width){
   const result=await page.evaluate(()=>{
    const title=document.querySelector('[data-product-row=prime] .productRowName strong');
    const badge=document.querySelector('[data-product-row=prime] .productFeaturedBadge');
    const chips=document.querySelector('.productFilterChips');
    return {
     name:getComputedStyle(title).whiteSpace==='normal'&&title.scrollWidth<=title.clientWidth,
     badge:!badge||badge.getBoundingClientRect().top>=title.getBoundingClientRect().bottom,
     filters:new Set([...chips.children].map(chip=>chip.offsetTop)).size===1&&
      (chips.scrollWidth<=chips.clientWidth||getComputedStyle(chips).overflowX==='auto')
    };
   });
   for(const [key,ok] of Object.entries(result))if(!ok)layoutIssues.push(width+' '+key);
  }
  await checkList(1280);
  for(const p of [other,invalid]){
   if(await page.locator(`[data-product-row="${p.id}"] .productFeaturedBadge`).count())layoutIssues.push(p.id+' badge');
  }
  const image=page.locator('.productImagePair');
  if(await image.locator('#productImageUploadStatus').textContent()!=='JPG, PNG, WEBP, SVG · maks. 5 MB'||
   await image.locator('#productImage').isVisible())layoutIssues.push('initial image field');
  assert.equal(await page.locator('#productList .featuredToggle').count(),0);
  assert.equal(await page.locator('[data-product-row=prime] .productFeaturedBadge').count(),1);
  assert.equal(await page.locator('#publishProduct').isDisabled(),true);
  await page.locator('#productTitle').fill('Sınaq məhsulu 2');
  assert.equal(await page.locator('.productLivePreview [data-preview-name]').textContent(),'Sınaq məhsulu 2');
  assert.match(await page.locator('#productChangeCount').textContent(),/1 dəyişiklik/);
  if(shots){mkdirSync(shots,{recursive:true});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:join(shots,'products-1280.png')});}
  await page.setViewportSize({width:1600,height:1000});
  await checkList(1600);
  if(shots){await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:join(shots,'products-1600.png')});};
  await page.locator('#saveProductDraft').click();
  await page.waitForFunction(()=>document.getElementById('toasts').textContent.includes('Qaralama bu brauzerdə saxlanıldı'));
  const draft=await page.evaluate(()=>MirpanelAdminDraft.read());
  assert.equal(draft.data.products.find(p=>p.id==='prime').title,'Sınaq məhsulu 2');
  await page.locator('#publishProduct').click();
  await page.getByText('Təsdiqlə və yayımla',{exact:true}).waitFor();
  await page.locator('#modalConfirm').click();
  await page.waitForFunction(()=>!state.dirty);
  assert.equal(saveData.previewDigest,'fixture-digest');
  assert.equal(saveData.data.products.find(p=>p.id==='prime').title,'Sınaq məhsulu 2');
  assert.deepEqual(saveData.data.products.find(p=>p.id==='prime').plans,previewData.products.find(p=>p.id==='prime').plans);
  await page.locator('#modalCancel').click();
  await page.locator('.navBtn[data-view=products]').first().evaluate(n=>n.click());
  const from=await page.locator('[data-product-row=prime] .productDragHandle').boundingBox(),to=await page.locator('[data-product-row=spotify]').boundingBox();
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
  await page.mouse.down();await page.waitForTimeout(80);await page.mouse.move(to.x+20,to.y+to.height-3,{steps:5});await page.mouse.up();
  await page.waitForFunction(()=>document.getElementById('productPositionStatus')?.textContent==='Saxlanıldı');
  assert.deepEqual(moves.at(-1),{operation:'move',productId:'prime',anchorId:'spotify',after:true});
  await page.locator('#productBestSeller').click();
  await page.waitForFunction(()=>!document.querySelector('[data-product-row=prime] .productFeaturedBadge'));
  assert.equal(features.at(-1).selected,false);
  await page.setViewportSize({width:390,height:844});
  await page.locator('.productMobileBack').click();
  assert.equal(await page.locator('#productForm').isVisible(),false);
  const chips=page.locator('.productFilterChips');
  if(!await chips.evaluate(n=>{n.scrollLeft=n.scrollWidth;return n.scrollLeft>0;}))layoutIssues.push('390 filter scroll');
  await checkList(390);
  if(shots)await page.locator('#productsView').screenshot({path:join(shots,'products-mobile-list.png')});
  await page.locator('.productItem[data-id=prime]').click();
  assert.equal(await page.locator('#productList').isVisible(),false);
  await page.locator('#productTitle').fill('Mobil sınaq');
  if(await page.locator('#productPositionStatus').isVisible())layoutIssues.push('390 saved position confirmation');
  if(!await page.locator('#productChangeCount').evaluate(n=>{
   const range=document.createRange();range.selectNodeContents(n);return range.getClientRects().length===1&&range.getBoundingClientRect().right<=innerWidth;
  }))layoutIssues.push('390 one-line draft status');
  await page.locator('#toasts .toast').last().waitFor({state:'hidden',timeout:5000}).catch(()=>{});
  if(shots)await page.locator('#productsView').screenshot({path:join(shots,'products-mobile-edit.png')});
  await page.getByRole('button',{name:'👁 Önizləmə',exact:true}).click();
  await page.locator('.productPreviewSheet[open]').waitFor();
  assert.equal(await page.locator('.productSheetCard [data-preview-name]').textContent(),'Mobil sınaq');
  if(shots)await page.screenshot({path:join(shots,'products-mobile-preview.png')});
  await page.locator('.productPreviewSheet button').click();
  await page.locator('#cancelProductDraft').click();
  assert.equal(await page.locator('#productTitle').inputValue(),'Sınaq məhsulu 2');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('#productImageFile').setInputFiles({name:'fixture.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="blue"/></svg>')});
  await page.waitForFunction(()=>document.getElementById('productImage').value==='uploads/products/fixture.png'&&document.getElementById('toasts').textContent.includes('Şəkil yükləndi.'));
  if((await image.innerText()).includes(uploads.at(-1).fileName))layoutIssues.push('uploaded file name');
  assert.equal(uploads.at(-1).mimeType,'image/png');
  assert.match(uploads.at(-1).fileName,/\.png$/);
  assert.equal(Buffer.from(uploads.at(-1).contentBase64,'base64').subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual(errors,[]);
  assert.deepEqual(layoutIssues,[]);
 }finally{await browser.close();}
});
