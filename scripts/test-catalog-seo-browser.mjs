import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {extractAdminState} from '../mirpanel-admin/core.mjs';
const root=process.cwd(),state=JSON.parse(fs.readFileSync('outputs/seo/prepared.json','utf8'));
const manifest={products:[{id:'gta6_ps5',slug:'gta6-ps5'},{id:'gta6_xbox',slug:'gta6-xbox'}]};
const out=path.resolve(root,'outputs/seo/isolated');
fs.mkdirSync(out,{recursive:true});
const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
let uploads=0;const server=http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://fixture.test').pathname;
 const json=value=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(value));};
 if(pathname==='/api/upload-product-image'){let raw='';for await(const c of req)raw+=c;const body=JSON.parse(raw);assert.equal(body.mimeType,'image/png');assert(Buffer.from(body.contentBase64,'base64').length>0);uploads++;return json({ok:true,staged:true,path:'uploads/products/isolated.png?v=1',previewDataUrl:'data:image/png;base64,'+body.contentBase64});}
 if(pathname==='/api/admin/state')return json({data:state,sha:'isolated-game-drafts',csrfToken:'synthetic'});
 if(pathname.startsWith('/api/'))return json({items:[],rows:[],products:[],stories:[],banners:[],orders:[],counts:{},pagination:{total:0,totalPages:1},connection:{}});
 const file=path.resolve(root,pathname==='/community-assets/checkout-fields.js'?'mirpanel-admin/community/public/checkout-fields.js':pathname.startsWith('/uploads/')?'.'+pathname:'mirpanel-admin/public/'+(pathname==='/'?'admin.html':pathname.slice(1)));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch(name==='chromium'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   const page=await browser.newPage();
   await page.route('https://mirpanel.com/**',route=>{
    const file=path.resolve(root,'.'+new URL(route.request().url()).pathname);
    return fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:204,body:''});
   });
   await page.goto('http://127.0.0.1:'+server.address().port+'/admin.html');
   await page.locator('.navBtn[data-view="products"]').click();
   await page.waitForFunction(()=>Boolean(state.data));
   for(const width of [320,390,430,1440]){
    await page.setViewportSize({width,height:width<600?850:1000});
    for(const definition of manifest.products){
     await page.evaluate(id=>{state.selectedId=id;renderProductForm();},definition.id);
     assert.equal(await page.locator('#productActive').isChecked(),false);
     assert.equal(await page.locator('#productDesc').inputValue(),state.products.find(p=>p.id===definition.id).desc);
     await page.locator('.productEditorNav').getByRole('button',{name:'Qiymət və paketlər',exact:true}).click();
     assert.equal(await page.locator('#plans .planRow').count(),state.products.find(p=>p.id===definition.id).plans.length);assert.equal(await page.locator('#plans input[data-field=price]').first().inputValue(),'');assert.equal(await page.locator('#plans input[data-planmeta=active]:checked').count(),0);
     await page.locator('#plans .planRow summary').first().click();
     assert.equal(await page.locator('#plans .planDuration:visible').count(),0);
     assert.equal(await page.locator('#plans .packageExtras:visible').filter({hasText:'Zəmanət'}).count(),0);

     await page.locator('.productEditorNav').getByRole('button',{name:'Əsas məlumatlar',exact:true}).click();
     if(name==='chromium'&&[390,1440].includes(width))await page.screenshot({path:path.join(out,definition.slug+'-admin-'+width+'.png'),fullPage:false});
    }
   }
   await page.locator('#addProductBtn').click();
   await page.locator('#newProductTitle').fill('Grand Theft Auto 6 — PS5');
   const suggested=await page.locator('#newProductId').inputValue();assert(suggested);assert.equal(await page.locator('#newProductSlug').inputValue(),'grand-theft-auto-6-ps5-2');await page.locator('#newProductSlug').fill('custom-game-path');await page.locator('#newProductTitle').fill('Grand Theft Auto 6 — PS5');assert.equal(await page.locator('#newProductSlug').inputValue(),'custom-game-path');assert.equal(await page.locator('#newProductImage').getAttribute('type'),'file');
   await page.locator('#newProductId').fill('my_custom_id');await page.locator('#newProductTitle').fill('Updated name');assert.equal(await page.locator('#newProductId').inputValue(),'my_custom_id');
   await page.locator('#newProductId').fill('');await page.locator('#newProductTitle').fill('Spotify');assert.notEqual(await page.locator('#newProductId').inputValue(),'spotify');
   await page.locator('#modalConfirm').click();assert.equal(await page.evaluate(()=>state.data.products.at(-1).active),false);assert.equal(await page.evaluate(()=>state.data.products.at(-1).image),'');
   await page.locator('#addProductBtn').click();await page.locator('#newProductTitle').fill('Image draft');await page.locator('#newProductImage').setInputFiles('C:/Users/user/Documents/Codex/2026-10-25/salam-h-r-vaxt-n-xeyirli/outputs/gta6-ps5/gta6-ps5-editions.png');const beforeUploads=uploads;await page.locator('#modalConfirm').click();await page.waitForFunction(()=>state.data.products.at(-1).image==='uploads/products/isolated.png?v=1');assert.equal(uploads,beforeUploads+1);

  }finally{await browser.close();}
 }
 console.log('PASS catalog SEO and preserved game draft admin UI: 2 manual game drafts, 2 blank inactive editions each; no duration/warranty, unique editable ID, file picker, section navigation; Chromium/WebKit at 320/390/430/1440. No live admin writes.');
}finally{await new Promise(r=>server.close(r));}
