// SV-1 guards: the stock notice reads only counts, and a member's sign-in is checked by one query on every request.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {readyStockView,saveReadyStock} from '../../mirpanel-admin/community/ready-stock.mjs';
import {saveNetflixRoomCards} from '../../mirpanel-admin/community/netflix-room-stock.mjs';
import {saveProductMessage} from '../../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {createTeamNotifyWorker} from '../../mirpanel-admin/team/team-notify-worker.mjs';
import {stockDigestMail} from '../../mirpanel-admin/team/seller-notice-email.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';

const skip=process.env.MIRPANEL_SHOP_TEST_PORT?false:'MIRPANEL_SHOP_TEST_PORT not set';
// Records every statement sent through the pool, also on checked-out clients.
function recorded(pool){
 const seen=[],text=q=>typeof q==='string'?q:q.text;
 return {seen,pool:{query:(q,...a)=>{seen.push(text(q));return pool.query(q,...a);},
  connect:async()=>{const c=await pool.connect();return {query:(q,...a)=>{seen.push(text(q));return c.query(q,...a);},release:e=>c.release(e)};}}};
}

test('the stock notice has the same names, packages and counts without reading accounts or sold history',{skip},async()=>{
 const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
 process.env.MIRPANEL_CART_V2_TEST='1';
 const f=await shopFixture({paymentConfig:config}),{pool,db,id,catalog}=f,security=createPaymentSecurity(config);
 try{
  for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
  await db.exec(db.read('supabase/migrations/202611090902_product_sale_overrides.sql'));
  await db.exec(db.read('supabase/migrations/202611090904_topup_emails.sql'));
  for(const file of ['netflix-room-sale.sql','netflix-room-form.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
  const ordinary=catalog.products[0];ordinary.plans[0]={label:'1 ay',months:1,price:5};
  catalog.products.push({id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,plans:[{label:'1 ay',months:1,price:5},{label:'3 ay',months:3,price:12}]});
  await saveProductMessage(pool,security,catalog,{productId:ordinary.id,message:'Synthetic instructions'});
  await saveReadyStock(pool,security,config.tokenSecret,catalog,'synthetic:admin',{productId:ordinary.id,index:0,requestId:id(),planSignature:signature(ordinary.plans[0]),accounts:[1,2].map(n=>({email:'numune'+n+'@example.com',password:'Test-Pass-123'}))});
  await saveNetflixRoomCards(pool,security,config.tokenSecret,'admin',[1,2,3].map(n=>({requestId:id(),email:'numune'+n+'@example.com',password:'Test-Pass-123',name:String(n),pin:'0000'})));
  const notice=async readStock=>{
   const calls=[],member={id:'synthetic-staff',role:'staff',login:'staff',notify_stock:true,stock_threshold:3};
   const settings={pool:async()=>({query:async sql=>({rows:sql.includes('team_product_access')?[]:[member]})}),notify:async()=>{throw Error('unexpected');}};
   await createTeamNotifyWorker({settings,readStock,queueStockDigest:async(who,items)=>calls.push(items),log:e=>{throw Error(e);}}).wake();
   assert.equal(calls.length,1);
   const {subject,textBody,htmlBody}=stockDigestMail(calls[0],{role:'staff',gmail:'numune@example.com'});
   return {items:calls[0],subject,textBody,htmlBody};
  };
  // The open orders are still counted (waiting numbers); no account text, room card or sold history is read.
  const accounts=/_cipher|sold/i,full=recorded(pool);
  const before=await notice(()=>readyStockView(full.pool,catalog,[],security));
  assert.match(full.seen.join('\n'),accounts,'the full view reads the accounts');
  const light=recorded(pool),after=await notice(()=>readyStockView(light.pool,catalog,[],null,{summary:true,titles:true}));
  assert.deepEqual(after,before);
  assert.deepEqual(after.items.filter(x=>x.productId==='netflix').map(x=>[x.product,x.plan,x.count]),[['Netflix Şəxsi','1 ay',3],['Netflix Şəxsi','3 ay',3]]);
  assert.equal(after.items.find(x=>x.productId===ordinary.id).count,2);
  assert.doesNotMatch(light.seen.join('\n'),accounts);
  // The server's own once-a-minute reader uses this light path.
  assert.match(readFileSync(new URL('../../mirpanel-admin/server.mjs',import.meta.url),'utf8'),/readStock:async\(\)=>ownerCommunity\.readyStock\([^\n]*\{summary:true,titles:true\}\)/);
 }finally{await f.close();}
});

test('blocked, signed-out and re-scoped members are seen on the very next request, with one query each',{skip},async()=>{
 const f=await shopFixture();
 try{
  const spy=recorded(f.pool),store=createTeamStore(async()=>spy.pool),owner={role:'owner',login:'synthetic-owner'};
  const make=async(login,role,products=[])=>(await store.create(owner,{login,role,password:'Test-Pass-123',products})).id;
  const seller=await make('qa.seller','seller',['product-b','product-a']),staff=await make('qa.staff','staff');
  const version=async id=>(await f.pool.query('select session_version v from mirpanel_community.team_accounts where id=$1',[id])).rows[0].v;
  const ask=async(id,hash=null,v)=>{v??=await version(id);spy.seen.length=0;const r=await store.resolve(id,v,hash);assert.equal(spy.seen.length,1,'queries per request');return r;};
  assert.deepEqual((await ask(seller)).products,['product-a','product-b']);
  assert.deepEqual((await ask(staff)).products,[]);
  await store.update(owner,seller,{products:['product-b']});
  assert.deepEqual((await ask(seller)).products,['product-b'],'only own products, at once');
  for(const id of [seller,staff]){
   const hash=crypto.randomBytes(32).toString('hex'),v=await version(id);
   assert.ok(await ask(id,hash));
   await store.revoke(hash);
   assert.equal(await ask(id,hash),null,'signed out');
   assert.ok(await ask(id,crypto.randomBytes(32).toString('hex')),'another device stays signed in');
   await store.update(owner,id,{blocked:true});
   assert.equal(await ask(id,null,v),null,'blocked, old version');
   assert.equal(await ask(id),null,'blocked, current version');
  }
 }finally{await f.close();}
});
