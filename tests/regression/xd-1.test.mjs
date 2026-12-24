import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read = path => readFileSync(new URL('../../'+path,import.meta.url),'utf8');
test('customer contact surfaces agree on Baku support hours',()=>{
 assert.match(read('mirpanel-admin/community/support-faq.mjs'),/start:'10:00',end:'00:00'/);
 for(const path of ['customer-footer.js','site-identity.mjs','mirpanel-admin/community/public/shop-ui.js','elaqe','haqqimizda','sertler','llms.txt']){
  assert.doesNotMatch(read(path),/11:00[–-](?:00:00|01:00)/);
  assert.match(read(path),/10:00–00:00/);
 }
});
test('Prime descriptions do not advertise static package prices',()=>{
 const page=read('mehsul/amazon-prime-video.page');
 for(const panel of page.matchAll(/<article id="product-panel-(?:about|rules)"[\s\S]*?<\/article>/g)){
  assert.doesNotMatch(panel[0],/<strong>[^<]+<\/strong>\s*—\s*[\d,.]+\s*₼/);
 }
});

test('Baku night: day boundaries, customer-wide deduplication and balance notices', {timeout:60000}, async()=>{
 const [{supportAdminFixture},{supportCustomer},{AFTER_HOURS,publishAfterHoursNotice},{publishTopupNotice}]=await Promise.all([
  import('../../scripts/support-admin-fixture.mjs'),
  import('../../mirpanel-admin/community/private-support.mjs'),
  import('../../mirpanel-admin/community/support-after-hours.mjs'),
  import('../../mirpanel-admin/community/balance-chat.mjs')
 ]);
 const f=await supportAdminFixture(),{pool,ids,identities,id}=f;
 const count=async(user)=>Number((await pool.query(`select count(*) n from mirpanel_community.support_messages m
  join mirpanel_community.support_threads t on t.id=m.thread_id
  where t.user_id=$1 and m.request_hash=$2 and m.created_at<'2026-01-01'`,[user,AFTER_HOURS])).rows[0].n);
 const at=(time,day='18')=>new Date('2025-12-'+day+'T'+time+':00+04:00');
 const send=(time,day)=>supportCustomer(pool,identities.a,'send',{threadId:ids.a,clientId:id(),body:'Sintetik mesaj'},{},{now:()=>at(time,day)});
 async function transact(fn){
  const c=await pool.connect();
  try{await c.query('begin');await fn(c);await c.query('commit');}
  catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }
 try{
  await send('23:59');await send('10:00');assert.equal(await count('a'),0);
  const other=id();
  await pool.query("insert into mirpanel_community.support_threads(id,user_id,status,mode) values($1,'a','closed','waiting')",[other]);
  await Promise.all([send('00:00'),transact(c=>publishAfterHoursNotice(c,other,identities.a,at('00:00')))]);
  await send('09:59');assert.equal(await count('a'),1);
  await send('09:59','19');assert.equal(await count('a'),2);
  await supportCustomer(pool,identities.b,'product-request',{clientId:id(),productName:'Sintetik məhsul'},{},{now:()=>at('00:01')});
  assert.equal(await count('b'),1);
  await transact(c=>publishTopupNotice(c,{id:id(),user_id:'c',requested_cents:500},{at:at('00:01'),afterHours:false}));
  assert.equal(await count('c'),0);
  await transact(c=>publishTopupNotice(c,{id:id(),user_id:'c',requested_cents:500},{at:at('00:02')}));
  assert.equal(await count('c'),1);
 }finally{await f.close();}
});

test('expense categories resolve to one public name and preserve totals',async()=>{
 const {buildExpenseReport}=await import('../../mirpanel-admin/community/expense-report.mjs');
 const now=new Date('2025-12-18T10:00:00+04:00');
 const products=[{id:'one',category:'design'}],categories=[{key:'design',name:'Dizayn proqramları'}];
 const row=(order_code,productId,category)=>({order_code,currency:'AZN',status:'approved',amountCents:300,created_at:now,
  snapshot:{cartVersion:2,items:[{productId,category,quantity:1,unitCents:300}]}});
 const result=buildExpenseReport([row('1','one','obsolete'),row('2','old','Dizayn proqramları'),row('3','old','legacy')],{products,categories},now);
 assert.equal(result.totalCents,900);
 assert.deepEqual(result.categories.map(({name,cents})=>[name,cents]),[['Dizayn proqramları',600],['Digər',300]]);
});

test('retired tokens have a direct page but are absent from public catalog and sitemap',async()=>{
 const {extractAdminState}=await import('../../mirpanel-admin/core.mjs');
 const {activeProductsWithSlugs,generateProductPageFiles}=await import('../../mirpanel-admin/product-pages.mjs');
 const {products,siteSections,cms,content}=extractAdminState(read('app.js'));
 assert.equal(products.find(p=>p.id.replace('_','-')==='mirpanel-token').active,false);
 assert(!activeProductsWithSlugs(products).some(x=>x.slug==='mirpanel-token'));
 assert.match(generateProductPageFiles(products,siteSections,cms,content).get('mehsul/mirpanel-token.page'),/Bu məhsul artıq satılmır\./);
 for(const file of ['index.html','mehsul.page','sitemap.xml'])assert.doesNotMatch(read(file),/\/mehsul\/mirpanel-token/);
});


test('new token orders are rejected and existing payment confirmation credits its tokens once',{timeout:60000},async()=>{
 const [{supportAdminFixture},{ensureTokens,recordTokenPurchase,tokenWallet}]=await Promise.all([
  import('../../scripts/support-admin-fixture.mjs'),import('../../mirpanel-admin/community/tokens.mjs')
 ]);
 const f=await supportAdminFixture(),{pool,shop,id}=f,customer={user:'a'},owner='a'.repeat(64);
 try{
  await ensureTokens(pool);
  const items=[{productId:'mirpanel-token',planIndex:0,quantity:1}];
  await assert.rejects(shop.quote(customer,items,owner,null,50),{status:409});
  await assert.rejects(shop.saveDraft(customer,owner,items[0]),{status:409});
  await pool.query("insert into mirpanel_community.token_accounts(user_id,balance) values('a',25)");
  const order={orderId:await f.order('a',{paid:false,status:'reviewing'})};
  await pool.query('update public.payment_orders set amount=1 where id=$1',[order.orderId]);
  await recordTokenPurchase(pool,order.orderId,'a',50);
  assert.equal((await tokenWallet(pool,'a')).balance,25);
  await pool.query('update public.payment_orders set payment_confirmed=true where id=$1',[order.orderId]);
  await pool.query('select mirpanel_community.sync_token_purchase($1)',[order.orderId]);
  assert.equal((await tokenWallet(pool,'a')).balance,75);
 }finally{await f.close();}
});


test('chat menu leaves reactions visible and staff link pills align on phone and desktop',{timeout:60000},async()=>{
 const {chromium}=await import('playwright');
 const {execFileSync}=await import('node:child_process');
 const {mkdir}=await import('node:fs/promises');
 const shots=process.env.MIRPANEL_XD1_SHOTS;
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  if(shots)await mkdir(shots,{recursive:true});
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:720},reducedMotion:'reduce'});
   let before=false;
   await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/community-assets/private-support.css"><style>body{background:#16181c;margin:0;color:white}#chat{padding:24px;max-width:600px;margin:auto}.placed-bottom{position:fixed;bottom:30px;width:min(85vw,560px)}</style><main id="chat" class="ps-staff-chat"></main><script type="module">
     import {supportMessage} from '/community-assets/support-chat-ui.js';
     const links=[{type:'page',id:'orders'},{type:'page',id:'wallet'}];
     const menu={allow:true,mutate:async()=>{},error:()=>{}};
     for(const id of ['top','bottom']){
      const node=supportMessage({id,body:'',sender:'staff',created_at:'2025-12-18T00:00:00Z',orderReply:{links},reactions:['💛'],myReaction:'💛'},{own:true,menu,reply:()=>{},className:'ps-message',staffLink:()=>{}});
      if(id==='bottom')node.classList.add('placed-bottom');
      document.querySelector('#chat').append(node);
     }
    </script>`});
    if(path.startsWith('/api/'))return route.fulfill({json:{products:[],categories:[],pages:[
     {id:'orders',title:'Sifarişlərim',href:'/profil?tab=sifarislerim'},{id:'wallet',title:'Balans',href:'/balans'}
    ]}});
    const local=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.split('/').at(-1):path.slice(1);
    try{
     const content=before&&['support-chat-ui.js','support-chat-next.css'].some(name=>local.endsWith('/'+name))?
      execFileSync('git',['show','origin/main:'+local]):read(local);
     return route.fulfill({body:content,contentType:local.endsWith('.css')?'text/css':'text/javascript'});
    }catch{return route.fulfill({status:404});}
   });
   const open=async id=>{
    const row=page.locator('[data-message-id='+id+']');
    const badge=row.locator('.sc-reactions');
    await badge.waitFor();
    await row.locator('.sc-link-chip').nth(1).waitFor();
    await row.hover();
    await row.locator('.sc-menu-trigger').click();
    const menu=row.locator('.sc-message-menu');
    await menu.waitFor();
    return {row,badge,menu};
   };
   if(shots){
    before=true;await page.goto('http://xd.fixture/?before');
    await open('top');await page.screenshot({path:shots+'/'+width+'-before.png'});
   }
   before=false;await page.goto('http://xd.fixture/');
   for(const id of ['top','bottom']){
    const {row,badge,menu}=await open(id);
    const reaction=await badge.boundingBox(),popup=await menu.boundingBox(),bubble=await row.locator('.sc-bubble').boundingBox();
    assert(popup.y>=Math.max(bubble.y+bubble.height,reaction.y+reaction.height)||popup.y+popup.height<=Math.min(bubble.y,reaction.y));
    assert(popup.x>=0&&popup.x+popup.width<=width&&popup.y>=0&&popup.y+popup.height<=720);
    const widths=await menu.locator('.sc-menu-reactions button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().width));
    assert.equal(widths[0],widths[1]);
    await row.locator('.sc-link-chip').nth(1).waitFor();
    const heights=await row.locator('.sc-link-chip').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
    assert.equal(heights[0],heights[1]);
    assert.equal(await row.locator('.sc-link-list').evaluate(n=>getComputedStyle(n).marginTop),'0px');
    if(shots)await page.screenshot({path:shots+'/'+width+'-after-'+id+'.png'});
    await page.keyboard.press('Escape');
   }
   await page.close();
  }
 }finally{await browser.close();}
});


test('cart keeps ordinary products and header shows only populated badges; Apps opens by keyboard and click',{timeout:60000},async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.addInitScript(()=>{
   localStorage.setItem('mirpanel.cart.v1',JSON.stringify([
    {productId:'mirpanel-token',planIndex:0,quantity:1,tokenCount:50},
    {productId:'synthetic',planIndex:0,quantity:3}
   ]));
  });
  await page.route('**/*',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/desktop-header.css"><link rel="stylesheet" href="/decorative-backgrounds.css"><header class="site-header"><nav class="site-header-nav"></nav><div class="account-header-controls"><button class="desktop-balance">Balans<small></small></button><span class="desktop-cart"><small data-count="0">0</small></span><a id="cartHeaderLink"><small></small></a></div></header><a data-catalog-category="design" href="/mehsul?category=design">Dizayn</a><script type="application/json" id="catalogCartProducts">[{"id":"synthetic","active":true,"category":"design"}]</script><script src="/cart-store.js"></script><script type="module">
    import {mountDesktopMenu} from '/desktop-category-menu.js';
    mountDesktopMenu(document.querySelector('header'),document.querySelector('nav'));
   </script>`});
   if(path==='/top-notifications.js')return route.fulfill({contentType:'text/javascript',body:'export function notify(text){window.testNotice=text;}'});
   if(path.startsWith('/api/'))return route.fulfill({status:401});
   try{return route.fulfill({body:read(path.slice(1)),contentType:path.endsWith('.css')?'text/css':'text/javascript'});}
   catch{return route.fulfill({status:404});}
  });
  await page.goto('http://xd.fixture/');
  await page.waitForFunction(()=>typeof window.testNotice==='string');
  assert.match(await page.evaluate(()=>window.testNotice),/səbətdən çıxarıldı/);
  assert.deepEqual(await page.evaluate(()=>window.MirpanelCart.read().map(({productId,quantity})=>[productId,quantity])),[['synthetic',3]]);
  const badge=page.locator('#cartHeaderLink small');
  await page.waitForFunction(()=>document.querySelector('#cartHeaderLink small').textContent==='3');
  assert(await badge.isVisible());
  assert(!(await page.locator('.desktop-cart small').isVisible()));
  const noCount=page.locator('.desktop-balance small');
  assert(!(await noCount.isVisible()));
  const category=page.getByRole('button',{name:'Kateqoriyalar'});
  await category.click();
  const apps=page.locator('.desktop-category-shortcuts').getByRole('button',{name:'Tətbiqlər'});
  await apps.waitFor();
  const color=await apps.evaluate(n=>getComputedStyle(n).backgroundColor);
  assert(['rgba(0, 0, 0, 0)','rgb(36, 39, 45)'].includes(color));
  await apps.press('Enter');await apps.waitFor({state:'detached'});
  await page.keyboard.press('Escape');await category.click();
  await apps.click();await apps.waitFor({state:'detached'});
 }finally{await browser.close();}
});
