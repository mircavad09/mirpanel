// Guard: every submitted row becomes its own stock unit, even with identical credentials,
// and an outdated plan version from an open editor does not block adding new rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {saveReadyStock} from '../../mirpanel-admin/community/ready-stock.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {saveProductMessage} from '../../mirpanel-admin/community/ready-stock-product-messages.mjs';

const pg=!!process.env.MIRPANEL_SHOP_TEST_PORT;
test('bulk add: stale package has a retry code, five identical addresses are stored as distinct units',{skip:!pg&&'MIRPANEL_SHOP_TEST_PORT not set'},async()=>{
 const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
 const f=await shopFixture({paymentConfig:config}),{pool,db,id,catalog}=f,security=createPaymentSecurity(config);
 try{
  for(const name of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql'])await db.exec(db.read('mirpanel-admin/community/'+name));
  const p=catalog.products[0];p.plans[0]={label:'1 ay',months:1,price:5};
  await saveProductMessage(pool,security,catalog,{productId:p.id,message:'Synthetic instructions'});
  const save=input=>saveReadyStock(pool,security,config.tokenSecret,catalog,'synthetic:seller',{productId:p.id,index:0,requestId:id(),...input});
  const count=async()=>(await pool.query('select count(*)::int n from mirpanel_community.ready_stock_units where product_id=$1',[p.id])).rows[0].n;
  const first=await save({planSignature:signature(p.plans[0]),accounts:[{email:'numune1@example.com',password:'Test-Pass-123'}]});
  assert.equal(first.added,1);
  // Editor opened before the package changed: the server answers with a code the editor retries once.
  const stale=signature(p.plans[0]);p.plans[0]={...p.plans[0],label:'1 ay (yeni)'};
  await assert.rejects(save({planSignature:stale,accounts:[{email:'numune2@example.com',password:'Test-Pass-123'}]}),{status:409,code:'READY_STOCK_PLAN_CHANGED'});
  const late=await save({planSignature:signature(p.plans[0]),accounts:[{email:'numune2@example.com',password:'Test-Pass-123'}]});
  assert.equal(late.added,1);
  const requestId=id();
  const payload={requestId,planSignature:signature(p.plans[0]),accounts:Array.from({length:5},(_,i)=>({
   email:'numune1@example.com',password:i===4?'Test-Pass-456':'Test-Pass-123'
  }))};
  const batch=await save(payload);
  assert.equal(batch.added,5);
  assert.equal((await save(payload)).replayed,true);
  assert.equal(await count(),7);
  const {rows}=await pool.query('select id,message_cipher from mirpanel_community.ready_stock_units where batch_id=$1',[requestId]);
  assert.equal(new Set(rows.map(row=>row.id)).size,5);
  assert.equal(rows.every(row=>JSON.parse(security.decryptSecret(row.message_cipher)).account.email==='numune1@example.com'),true);
  assert.doesNotMatch(JSON.stringify(batch),/Test-Pass-123/);
 }finally{await f.close();}
});

test('editor retries a changed plan version once and has no duplicate-email warning',()=>{
 const ui=readFileSync(new URL('../../mirpanel-admin/public/ready-stock-admin.js',import.meta.url),'utf8');
 assert.doesNotMatch(ui,/Bu hesab artıq stokdadır|readyStockDuplicate|result\.duplicates/);
 assert.match(ui,/hesabı stoka əlavə et/);
 assert.match(ui,/READY_STOCK_PLAN_CHANGED/);
 assert.match(ui,/const addLabel=filled/);
 assert.match(ui,/role==='seller'\?ui\(addLabel\):addLabel/);
 assert.doesNotMatch(ui,/plans\?\.find[^\n]+\|\|selected\(\)\.item/);
});
