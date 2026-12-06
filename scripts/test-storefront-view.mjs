import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {createAdminSessions} from '../mirpanel-admin/admin-sessions.mjs';
import {createCustomerView} from '../mirpanel-admin/customer-view.mjs';
import {createStorefrontView} from '../mirpanel-admin/storefront-view.mjs';

const localFixture=process.env.MIRPANEL_SHOP_TEST_PORT?await (await import('./shop-test-fixture.mjs')).shopFixture():null;
const {customerViewGrants}=await import('../mirpanel-admin/community/customer-view-grants.mjs');
const grants=new Map();
const memoryStore=async(action,id,data)=>{
 if(action==='save')grants.set(id,data);
 if(action==='load')return grants.get(id);
 if(action==='list')return [...grants].filter(([,g])=>g.binding===id);
 if(action==='remove')return grants.delete(id);
 if(action==='exchange'){
  const g=grants.get(id);
  if(g.identity.handoffHash!==data.codeHash)return null;
  delete g.identity.handoffHash;g.identity.tabHash=data.tabHash;
  return g;
 }
};
const store=localFixture?(...args)=>customerViewGrants(localFixture.pool,...args):memoryStore;
try {
const admin=createAdminSessions({username:'synthetic',password:'synthetic'});
const {id:adminId}=await admin.create();
const json=(res,status,data)=>Object.assign(res,{status,data});
const start=createCustomerView({authorize:async()=> 'owner',mutation:()=>true,sessionBinding:()=>adminId,
 open:(_,id)=>({name:id}),store,storefront:true,json,manage:()=>{}});
async function launch(userId,mode){
 const req=Readable.from([Buffer.from(JSON.stringify({userId,mode,confirmReal:true,surface:'storefront'}))]);
 Object.assign(req,{url:'/api/admin/community/customer-view',method:'POST',headers:{}});
 const res={};await start(req,res);assert.equal(res.status,200);return res.data.url;
}
const previewUrl=await launch('Synthetic A','preview');
const manageUrl=await launch('Synthetic B','manage');
const reads=[],writes=[];
const sourceId=randomUUID(),expiry='2026-12-31';
const subscription={id:sourceId,expiresOn:expiry,productId:'ordinary',currentTitle:'Synthetic subscription',options:[{canRenew:true,cents:500,index:0,label:'Yeniləmə paketi'}]};
const gateway=createStorefrontView({store,authorize:async g=>!!await admin.readHash(g.binding),readBody:req=>req.body,json,
 read:async(user,path,data)=>{
  reads.push({user,path});
  if(path==='/api/community/state')return {profile:{user_id:user,emailVerified:true,display_name:user}};
  if(path==='/api/payments/shop/quote')return {items:data.items.map(x=>({...x,fields:[],title:'Synthetic product',planName:'1 ay',unitCents:500,standardCents:500})),totalCents:500};
  if(path.startsWith('/api/payments/shop/wallet'))return {cents:5000};
  if(path==='/api/payments/shop/renewal'&&data.sourceId===sourceId){
   if(data.action==='options')return subscription;
   return {productId:subscription.productId,planIndex:0,source:subscription,renewalSourceId:sourceId,renewalExpiresOn:expiry,termsVersion:'synthetic',values:{}};
  }
  if(path==='/api/preview/confirm')return {preview:true,message:'Sınaq'};
  throw Error(path);
 },
 manage:async(req,g,id,path,data)=>{
  assert.ok(await gateway.authorized(req,g));
  if(path==='/api/community/state')return {profile:{user_id:g.userId,emailVerified:true,display_name:g.userId}};
  if(path==='/api/manage/prepare')return {confirmationId:randomUUID(),customer:g.userId,cents:500};
  assert.ok(data.managementConfirmation);writes.push({id,path,user:g.userId});return {synthetic:true};
 }});
async function transmit(body,origin='https://mirpanel.com'){
 const response={};const req={method:'POST',headers:{origin,'content-type':'application/json'},body};
 assert.equal(await gateway(req,response,'/api/community/storefront-view'),true);
 return response;
}
const handoff=url=>{const [id,key]=new URL(url).hash.split('=')[1].split('.');return {id,key};};
assert.equal(new URL(previewUrl).origin,'https://mirpanel.com');
assert.equal(new URL(manageUrl).pathname,'/');
assert.equal((await transmit({...handoff(previewUrl),action:'exchange'},'https://other.invalid')).status,403);
assert.equal((await store('list',admin.scope(adminId).hash)).length,2);
const {chromium,webkit}=await import(process.env.MIRPANEL_PLAYWRIGHT||'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const js=readFileSync(new URL('../storefront-view.js',import.meta.url),'utf8');
for(const [browserType,viewport,params] of [[chromium,{width:1440,height:900},{channel:'chrome'}],[webkit,{width:390,height:844},{}]]){
 const browser=await browserType.launch({headless:true,...params});
 try{
  const context=await browser.newContext({viewport});
  const attempts=new Set();
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin==='https://mirpanel.onrender.com'){
    if(url.pathname==='/admin-user-controls.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:readFileSync('mirpanel-admin/public/admin-user-controls.js')});
    if(url.pathname==='/start')return route.fulfill({json:{url:await launch('Synthetic '+(req.postDataJSON().mode==='manage'?'B':'A'),req.postDataJSON().mode||'preview')}});
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><main></main><script type="module">
     import {renderControlsTab} from '/admin-user-controls.js';
     await renderControlsTab({content:document.querySelector('main'),tab:'other',selected:{user:{id:'synthetic',name:'QA',memberNumber:1}},valid:()=>true,
      call:async(path,body)=>body?fetch('/start',{method:'POST',body:JSON.stringify(body)}).then(r=>r.json()):{identity:{id:'synthetic'}}});
    </script>`});
   }
   if(url.origin!=='https://mirpanel.com')return route.abort();
   if(url.pathname==='/storefront-view.js')return route.fulfill({contentType:'application/javascript; charset=utf-8',body:js});
   if(url.pathname==='/api/community/storefront-view'){
    const body=req.postDataJSON();
    if(body.action==='exchange')attempts.add(body.id);
    const result=await transmit(body);
    return route.fulfill({status:result.status,json:result.data});
   }
   if(url.pathname.startsWith('/api/'))return route.fulfill({json:{profile:{user_id:'Normal shopper'}}});
   if(/\.(?:m?js|css)$/.test(url.pathname)){
    const file=url.pathname.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+url.pathname.slice(18):url.pathname.slice(1);
    if(existsSync(file))return route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript; charset=utf-8',body:readFileSync(file)});
    return route.fulfill({status:404,body:''});
   }
   if(url.pathname==='/odenis'&&url.searchParams.has('native'))return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="az"><head><meta charset="utf-8"><script src="/storefront-view.js"></script><script src="/request-recovery.js"></script><link rel="stylesheet" href="/community-assets/shop.css"><script defer src="/cart-store.js"></script></head><body><main class="shop-page" id="shopApp"></main><script type="module" src="/community-assets/shop-ui.js"></script></body></html>`});
   return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html lang="az"><head><meta charset="utf-8"><script charset="utf-8" src="/storefront-view.js"></script></head><body><main>MIRPANEL</main></body></html>'});
  });
  const adminPage=await context.newPage(),normal=await context.newPage();
  await Promise.all([adminPage.goto('https://mirpanel.onrender.com/admin.html'),normal.goto('https://mirpanel.com/')]);
  const [preview]=await Promise.all([context.waitForEvent('page'),adminPage.getByRole('button',{name:'Sınaq önbaxışı'}).click()]);
  adminPage.once('dialog',dialog=>dialog.accept());
  const [managed]=await Promise.all([context.waitForEvent('page'),adminPage.getByRole('button',{name:'Müştərinin adından idarə et'}).click()]);
  await Promise.all([preview.waitForURL('https://mirpanel.com/'),managed.waitForURL('https://mirpanel.com/')]);
  const self=page=>page.evaluate(async()=> (await (await fetch('/api/community/state')).json()).profile?.user_id);
  assert.deepEqual(await Promise.all([self(preview),self(managed),self(normal)]),['Synthetic A','Synthetic B','Normal shopper']);
  assert.equal(preview.url(),'https://mirpanel.com/');
  assert.equal(managed.url(),'https://mirpanel.com/');
  assert.equal(attempts.size,2);
  const oneUse=await launch('Synthetic A','preview');
  assert.equal((await transmit({...handoff(oneUse),action:'exchange'})).status,200);
  assert.equal((await transmit({...handoff(oneUse),action:'exchange'})).status,403);
  await preview.evaluate(()=>window.MirpanelStorefrontView.storage.setItem('cart-test','only preview'));
  assert.equal(await managed.evaluate(()=>window.MirpanelStorefrontView.storage.getItem('cart-test')),null);
  for(const path of ['/mehsul/ordinary','/sebet','/odenis','/profil?tab=abuneliklerim']){
   await preview.goto('https://mirpanel.com'+path);assert.equal(await self(preview),'Synthetic A');
  }
  assert.equal(await preview.evaluate(()=>window.MirpanelStorefrontView.storage.getItem('cart-test')),'only preview');
  const simulate=async page=>page.evaluate(async()=>{
   const post=(path,data)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}).then(r=>r.json());
   const items=[{productId:'ordinary',planIndex:0,quantity:1}];
   const q=await post('/api/payments/shop/quote',{items});
   return post('/api/payments/shop/checkout',{items,mode:'wallet',expectedTotalCents:500,consentAccepted:true,checkoutConsentVersion:q.checkoutConsentVersion,documentPolicyVersion:q.documentPolicyVersion});
  });
  assert.equal((await simulate(preview)).preview,true);
  const renewal=await preview.evaluate(async row=>{
   const {openSubscriptionPicker}=await import('/community-assets/subscription-picker.js');
   const el=(tag,attrs={},...children)=>{
    const n=document.createElement(tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);n.append(...children);return n;
   };
   const button=(label,fn)=>{const n=el('button',{},label);n.onclick=fn;return n;};
   openSubscriptionPicker({root:document.body,row,el,button,api:async(path,data)=>{
    const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    if(!response.ok)throw Error('Could not open synthetic renewal');
    return response.json();
   }});
   return row.id;
  },subscription);
  await preview.getByRole('button',{name:/Yeniləmə paketi/}).click();
  await preview.waitForFunction(id=>window.MirpanelCart?.read().some(x=>x.renewalSourceId===id),renewal);
  const before=writes.length;
  managed.once('dialog',dialog=>{assert.ok(dialog.message().includes('Synthetic B'));assert.ok(dialog.message().includes('5,00'));return dialog.dismiss();});
  assert.match((await simulate(managed)).error,/təsdiqlənmədi/);
  assert.equal(writes.length,before);
  assert.ok(reads.some(x=>x.path==='/api/preview/confirm'));
  await preview.evaluate(()=>window.MirpanelStorefrontView.storage.setItem('mirpanel.cart.v1',JSON.stringify([{productId:'ordinary',planIndex:0,quantity:1,termsVersion:'synthetic'}])));
  await preview.goto('https://mirpanel.com/odenis?mode=wallet&native');
  const submit=preview.getByRole('button',{name:/Sifarişi tamamla.*5,00/});
  await submit.waitFor({timeout:9000});
  await preview.locator('.checkout-tile').filter({has:preview.locator('input[value=wallet]')}).click();
  await preview.locator('.checkout-consent input').check();
  const completed=preview.waitForResponse(response=>response.url().endsWith('/storefront-view')&&response.request().postDataJSON().path==='/api/payments/shop/checkout',{timeout:6500});
  try{const [result]=await Promise.all([completed,submit.click({timeout:5000})]);assert.equal((await result.json()).preview,true);}catch(e){console.error((await preview.locator('#shopApp').innerText()).slice(-1800));throw e;}

 }finally{await browser.close();}
}
await admin.revoke(adminId);
assert.equal((await transmit({...handoff(manageUrl),action:'exchange'})).status,403);
}finally{await localFixture?.close();}
console.log('Storefront handoff, profile identity, separate tabs, preview dispatch, denied real confirmation and admin revocation passed.');
