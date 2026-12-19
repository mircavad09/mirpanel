// Guard: bulk "add accounts to stock" adds the new rows even if some e-mails are already in stock,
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
test('bulk add: stale package has a retry code, duplicates are skipped per row',{skip:!pg&&'MIRPANEL_SHOP_TEST_PORT not set'},async()=>{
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
  // One duplicate (case-insensitive) and one repeated row: only those are rejected.
  const mixed=await save({planSignature:signature(p.plans[0]),accounts:[
   {email:'NUMUNE1@Example.com',password:'Test-Pass-123'},{email:'numune3@example.com',password:'Test-Pass-123'},{email:'numune3@example.com',password:'Test-Pass-123'}]});
  assert.equal(mixed.added,1);
  assert.deepEqual(mixed.duplicates.map(d=>d.row),[0,2]);
  assert.equal(await count(),3);
  assert.doesNotMatch(JSON.stringify(mixed),/Test-Pass-123/);
 }finally{await f.close();}
});

test('editor retries a changed plan version once and preserves the Azerbaijani stock labels for owner and staff',()=>{
 const ui=readFileSync(new URL('../../mirpanel-admin/public/ready-stock-admin.js',import.meta.url),'utf8');
 assert.match(ui,/Bu hesab artıq stokdadır/);
 assert.match(ui,/hesabı stoka əlavə et/);
 assert.match(ui,/READY_STOCK_PLAN_CHANGED/);
 assert.match(ui,/const addLabel=filled\+' hesabı stoka əlavə et'/);
 assert.match(ui,/submit\.textContent=window\.MirpanelTeam\?\.role==='seller'\?ui\(addLabel\):addLabel/);
 assert.match(ui,/if\(window\.MirpanelTeam\?\.role!=='seller'\)note\.dataset\.i18nSkip=''/);
 assert.match(ui,/note\.textContent='Bu hesab artıq stokdadır'/);
 assert.doesNotMatch(ui,/plans\?\.find[^\n]+\|\|selected\(\)\.item/);
});
