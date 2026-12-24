import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read = path => readFileSync(new URL('../../'+path,import.meta.url),'utf8');
test('customer contact surfaces agree on Baku support hours',()=>{
 for(const path of ['customer-footer.js','site-identity.mjs','mirpanel-admin/community/public/shop-ui.js']){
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

