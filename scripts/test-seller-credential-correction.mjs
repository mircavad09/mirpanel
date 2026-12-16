import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';
import {createSellerFinance} from '../mirpanel-admin/team/seller-finance.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {ensureStaffReaders} from '../mirpanel-admin/community/staff-readonly.mjs';
import {ownerCodes,recordDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {appendSellerBalance,ensureSellerBalance} from '../mirpanel-admin/team/seller-balance.mjs';
import {withDatabaseTransaction} from '../mirpanel-admin/database-pool.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture(),{pool,id}=f;
const email='numune@example.com',old='Test-Pass-123',next=old+'@@@';
const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
const now=()=>new Date(),catalog=f.catalog;
try{
 const store=createTeamStore(async()=>pool),team=createTeamV2(async()=>pool,{security});
 const create=login=>store.create({role:'owner',login:'fixture'},{login,role:'seller',password:old,products:['ordinary']});
 const a=await create('synthetic-a'),b=await create('synthetic-b');
 const actor=s=>({id:s.id,login:s.id===a.id?'synthetic-a':'synthetic-b',role:'seller',version:1,token:'synthetic'});
 await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
 await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-product-messages-migration.sql'));
 await ensureStaffReaders(pool);
 await ensureSellerBalance(pool);
 const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security,now,fetchRates:async()=>Response.json({rates:{INR:80,PKR:280}})});
 await finance.save({role:'owner'},a.id,{items:[{productId:'ordinary',signature:signature(catalog.products[0].plans[0]),sellUsd:2.28}]});
 await saveProductMessage(pool,security,catalog,{productId:'ordinary',message:'Synthetic delivery'});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 async function seed(code,quantity,cartItems){
  const buyer={user:'a'},key='a'.repeat(64),items=[{productId:'ordinary',planIndex:0,quantity:Number(code)-5000}];
  const quote=await f.shop.quote(buyer,items,key);
  const orderId=(await f.shop.checkout(buyer,key,{requestId:id(),mode:'wallet',items:[{...items[0],termsVersion:quote.items[0].termsVersion}],consentAccepted:true})).orderId;
  await pool.query(`update public.payment_orders set order_code=$2,product_id='ordinary',product_title='Synthetic Spotify',plan_name='1 aylıq',quantity=$3,checkout_snapshot=$4 where id=$1`,
   [orderId,code,quantity,cartItems?{cartVersion:2,items:cartItems}:{quantity,signature:signature(catalog.products[0].plans[0])}]);
  return orderId;
 }
 const fixtureItem={productId:'ordinary',title:'Synthetic Spotify',planName:'1 ay',quantity:1,unitCents:250};
 const order=await seed('5001',1),multi=await seed('5002',2,[fixtureItem,fixtureItem]),foreign=await seed('5003',1),duplicate=await seed('5004',2);
 assert.equal(new Set([order,multi,foreign,duplicate]).size,4,'Fixture checkouts must create independent orders');
 const delivery=id();
 // Start with a paid, delivered order and its already committed debit.
 // The unchanged seller-balance test separately exercises original delivery + debit.
 await recordDelivery(pool,security,'team-seller:'+a.id,order,delivery,0,1,'Synthetic delivery',{email,password:old});
 await withDatabaseTransaction(pool,c=>appendSellerBalance(c,{sellerId:a.id,kind:'order',cents:-228,refKey:'order:'+order+':0',orderId:order,productId:'ordinary'}));
 const debit=async()=> (await pool.query('select amount_cents,ref_key from seller_balance_ledger where order_id=$1',[order])).rows;
 const before=await debit();assert.deepEqual(before.map(r=>r.amount_cents),['-228']);
 await recordDelivery(pool,security,'team-seller:'+a.id,multi,id(),0,1,'Synthetic delivery',{email,password:old});
 await recordDelivery(pool,security,'team-seller:'+a.id,multi,id(),1,1,'Synthetic delivery',{email,password:old});
 await recordDelivery(pool,security,'team-seller:'+b.id,foreign,id(),0,1,'Synthetic delivery',{email,password:old});
 const list=(s,tab,search)=>finance.orders(actor(s),tab,{search});
 assert.deepEqual((await list(a,'all',multi)).items[0].lines.map(l=>l.account),[{email,password:old},{email,password:old}]);
 assert.equal((await list(b,'all',multi)).items.length,0);
 // A partially fulfilled order of another seller must not leak that line.
 await recordDelivery(pool,security,'team-seller:'+b.id,duplicate,id(),0,1,'Synthetic delivery',{email,password:old});
 assert.equal((await list(a,'pending',duplicate)).items[0].lines[0].account.password,'••••');
 console.log('T1 PASS');
 const tabs=async (pending,today)=>{
  const p=await list(a,'pending',order),d=await list(a,'today',order);
  assert.equal(p.items.length,pending);assert.equal(d.items.length,today);
  assert.equal(p.counts.pending,pending);assert.equal(d.counts.today,today);
  assert.equal(p.items.length+d.items.length,1);
 };
 await tabs(0,1);console.log('T2 PASS');
 const raw=(await pool.query('select * from public.payment_orders where id=$1',[order])).rows[0];
 await team.report(actor(a),raw,{reason:'password',note:'Synthetic request'});
 assert.equal((await team.customerRequests('a')).some(r=>r.orderId===order),true);
 await assert.rejects(team.customerUpdate('b',order,{password:next}),{status:404});
 await team.customerUpdate('a',order,{password:'Test-Pass-123@'});
 await tabs(1,0);
 assert.equal((await list(a,'pending',order)).items[0].correction,true);
 const orderCount=async()=> (await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n;
 const beforeOrders=await orderCount();
 const input={requestId:id(),quantity:1,line:0,email,password:next};
 await assert.rejects(finance.deliver(actor(b),order,input),{status:403});
 const result=await Promise.all([finance.deliver(actor(a),order,input),finance.deliver(actor(a),order,input)]);
 assert.equal(result.filter(r=>r.replayed).length,1);await tabs(0,1);
 assert.equal(await orderCount(),beforeOrders);
 assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[order])).rows[0].n,1);
 assert.equal((await pool.query("select count(*)::int n from customer_order_mail where order_id=$1 and event_key like 'seller-correction:%'",[order])).rows[0].n,1);
 assert.deepEqual(await debit(),before);
 console.log('T3 PASS: same order, same delivery, one correction event, one seller debit');
 const codes=await ownerCodes(pool,'a',delivery),cipher=codes[0].message_cipher;
 assert(!cipher.includes(old));assert.equal(JSON.parse(security.decryptSecret(cipher)).credentialAudit.fields.password.previous,old);
 assert.deepEqual((await list(a,'today',order)).items[0].lines[0].account,{email,password:next});
 const api=createAccountOrders({security,resolve:async()=>({userId:'a',deliveryDatabase:pool,codes:id=>ownerCodes(pool,'a',id)})});
 const dto=await api.codes({},delivery);
 assert.equal(dto.password,next);assert(!JSON.stringify(dto).includes('credentialAudit'));
 console.log('T4 PASS: customer and seller read the amended encrypted delivery');
}finally{await f.close();}
