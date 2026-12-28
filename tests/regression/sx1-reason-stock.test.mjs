// SX-1: seller cancellation, account replacement and stock changes without a reason. Synthetic data only.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import test from 'node:test';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {planKey} from '../../mirpanel-admin/payment-profit.mjs';
import {createSellerRouting,ensureSellerRouting} from '../../mirpanel-admin/community/seller-routing.mjs';
import {ensureReadyStockManagement} from '../../mirpanel-admin/community/ready-stock-management.mjs';
import {setStaffRole} from '../../mirpanel-admin/community/staff-readonly.mjs';
import {supportMutation,supportCustomer,replacementPolicies} from '../../mirpanel-admin/community/staff-support.mjs';
import {recordDelivery} from '../../mirpanel-admin/community/order-delivery.mjs';
import {assignedStock,ensureAssignedStock} from '../../mirpanel-admin/community/assigned-stock.mjs';
import {saveNetflixRooms} from '../../mirpanel-admin/community/netflix-room-stock.mjs';
import {roomStates} from '../../mirpanel-admin/community/netflix-room-state.mjs';
import {bakuDate,shiftCalendarDays} from '../../mirpanel-admin/payment-order-lifecycle.mjs';
import {teamRule} from '../../mirpanel-admin/team/team-access.mjs';

const values=[undefined,'','  \n ','x','Sınaq səbəbi'],body=reason=>reason===undefined?{}:{reason};
async function setup(files){
 process.env.MIRPANEL_CART_V2_TEST='1';
 const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')},f=await shopFixture({paymentConfig:config}),{pool,db,shop,id}=f;
 await db.exec(db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 for(const file of files)await db.exec(db.read('mirpanel-admin/community/'+file+'.sql'));
 const rows=async(sql,args)=>(await pool.query(sql,args)).rows;
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000),('b',100000) on conflict(user_id) do update set cents=100000");
 const buy=async(user,productId)=>{
  // The shop answers an identical purchase made moments ago with the same order.
  await pool.query("update shop_checkouts set submitted_at=submitted_at-interval '1 day'");
  const hash=user.repeat(64),item={productId,planIndex:0,quantity:1},q=await shop.quote({user},[item],hash);
  return shop.checkout({user},hash,{mode:'wallet',consentAccepted:true,requestId:id(),items:[{...item,termsVersion:q.items[0].termsVersion}]});};
 return {...f,config,security:createPaymentSecurity(config),rows,buy};
}

test('a seller cancels only the own order, with or without a reason',{timeout:90000},async()=>{
 const f=await setup(['ready-stock-migration','ready-stock-product-messages-migration']),{pool,id,rows,buy,security}=f;
 const router=createSellerRouting({pool,security,roomStockSecret:randomBytes(32),origin:'https://mirpanel.com',loadCatalog:async()=>f.catalog,send:async()=>{throw Error('no mail');}});
 try{
  await buy('a','ordinary');await ensureSellerRouting(pool);await ensureReadyStockManagement(pool);
  const users=['seller-a','seller-b'].map(name=>({id:name,email:name+'@example.com',emailVerified:true}));
  for(const [i,user] of users.entries()){
   await pool.query('insert into "user"(id,name,email,"emailVerified") values($1,$1,$2,true)',[user.id,user.email]);
   const key=id();await router.admin({action:'invite',requestId:key,name:user.id,email:user.email},'fixture-admin');
   const [invite]=await rows('select * from seller_invitations where id=$1',[key]);await router.accept(user,security.decryptSecret(invite.token_cipher));
   await router.admin({action:'permissions',sellerId:invite.seller_id,products:[{productId:i?'unlimited':'ordinary',orders:true,stock:true,add:true,edit:true,delivery:true,cancellation:true,messaging:true}]},'fixture-admin');
  }
  for(const reason of values){
   const o=await buy('a','ordinary'),input={orderId:o.orderId,line:0,requestId:id(),...body(reason)};
   await assert.rejects(router.workspace.cancel(users[1],input),e=>[403,404].includes(e.status),'another seller');
   await assert.rejects(router.workspace.cancel(users[0],{...input,reason:'s'.repeat(1001)}),{status:400});
   await router.workspace.cancel(users[0],input);assert.equal((await router.workspace.cancel(users[0],input)).replayed,true);
   const [saved]=await rows('select status,fulfillment_cancellation c from public.payment_orders where id=$1',[o.orderId]);
   assert.equal(saved.status,'cancelled');assert.equal(saved.c.reason,reason?.trim()?reason:'');assert.equal(saved.c.reasonOmitted,!reason?.trim());assert.deepEqual(saved.c.by,{role:'seller'});
   assert.equal((await rows("select count(*)::int n from wallet_ledger where request_id=$1 and kind='purchase_refund'",[o.orderId]))[0].n,1);
  }
  for(const role of ['staff','seller'])for(const path of ['credit','debit'])assert.equal(teamRule(role,'POST','/api/admin/community/wallet/'+path,{},['ordinary']).allow,false,role+' '+path);
 }finally{await router.stop();await f.close();}
});

test('an account is replaced with or without a reason',{timeout:90000},async()=>{
 const f=await setup(['ready-stock-migration','subscriptions-migration']),{pool,id,rows,buy,security,catalog}=f;
 try{
  const plan=catalog.products[0].plans[0];Object.assign(plan,{warrantyMode:'guaranteed',warrantyDuration:20,warrantyUnit:'day'});
  await ensureReadyStockManagement(pool);await setStaffRole(pool,'owner',{userId:'a',enabled:true,support:true,replacement:true});
  await replacementPolicies(pool,catalog,'owner',{productId:'ordinary',index:0,signature:signature(plan),enabled:true});
  const batch=id();await pool.query("insert into ready_stock_batches(id,fingerprint,actor,units) values($1,'synthetic','owner',20)",[batch]);
  const scope=['ordinary',planKey(plan,0),signature(plan)];await pool.query('insert into ready_stock_plans(product_id,plan_key,plan_signature) values($1,$2,$3)',scope);
  const stock=async()=>{const unit=id();await pool.query('insert into ready_stock_units(id,product_id,plan_key,plan_signature,batch_id,message_cipher) values($1,$2,$3,$4,$5,$6)',[unit,...scope,batch,security.encryptSecret(JSON.stringify({id:unit,scope,account:{email:unit+'@example.com',password:'Test-Pass-123'}}))]);return unit;};
  for(const reason of values){
   const o=await buy('b','ordinary'),delivery=id(),unit=await stock();
   await recordDelivery(pool,security,'synthetic',o.orderId,delivery,0,1,'Sintetik təlimat',{email:'numune@example.com',password:'Test-Pass-123'});
   await pool.query('update ready_stock_units set delivery_id=$2 where id=$1',[unit,delivery]);await stock();
   const input={userId:'b',deliveryId:delivery,requestId:id(),confirmed:true,...body(reason)},send=x=>supportMutation(pool,security,catalog,'a','/replace',x);
   await assert.rejects(send({...input,reason:'s'.repeat(501)}),{status:400});await assert.rejects(send({...input,confirmed:false}),{status:400});
   assert.equal((await send(input)).state,'completed');assert.equal((await send(input)).replayed,true);
   assert.deepEqual(await rows('select reason,actor_id from staff_replacements where delivery_id=$1',[delivery]),[{reason:reason?.trim()||'',actor_id:'a'}]);
  }
  assert((await supportCustomer(pool,security,catalog,'a','b')).history.every(h=>h.reason!==null&&h.actor));
 }finally{await f.close();}
});

test('a sold room is corrected and exchanged with or without a reason',{timeout:90000},async()=>{
 const f=await setup(['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','netflix-room-sheets','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale']),{pool,id,rows,buy,security,catalog,config}=f;
 try{
  await ensureReadyStockManagement(pool);await ensureAssignedStock(pool);
  catalog.products.push({id:'netflix',title:'Netflix sınaq',plans:[{months:1,label:'1 ay',price:5}]});
  const group=id();await saveNetflixRooms(pool,security,config.tokenSecret,'owner',{requestId:group,email:'numune@example.com',password:'Test-Pass-123',endsOn:shiftCalendarDays(bakuDate(),90),rooms:Array.from({length:5},(_,i)=>({name:String(i+1),pin:'0000'}))});
  await buy('a','netflix');
  const call=x=>assignedStock(pool,security,catalog,'synthetic:owner',x),sold=async()=>(await roomStates(pool,{groupId:group})).find(r=>r.user_id==='a'),free=async()=>(await roomStates(pool,{groupId:group})).find(r=>!r.delivery_id&&r.sellable);
  const open=async room=>(await call({kind:'room',id:room.id,action:'open'})).revision;
  for(const [n,reason] of values.entries()){
   const room=await sold(),fix={kind:'room',id:room.id,action:'save',requestId:id(),revision:await open(room),name:'Otaq '+n,pin:'000'+n,password:'Test-Pass-123',...body(reason)};
   await assert.rejects(call({...fix,reason:'s'.repeat(501)}),{status:400});await call(fix);
   for(const again of reason?.trim()?[reason]:[undefined,'',' '])assert.equal((await call({...fix,reason:again})).replayed,true);
   assert.deepEqual(await rows('select reason,actor_ref from assigned_stock_events where id=$1',[fix.requestId]),[{reason:reason?.trim()||'',actor_ref:'synthetic:owner'}]);
  }
  const room=await sold(),swap={kind:'room',id:room.id,action:'swap',targetId:(await free()).id,revision:await open(room),requestId:id(),disposition:'review'};
  await call(swap);assert.equal((await call({...swap,reason:'  '})).replayed,true);assert.equal((await sold()).id,swap.targetId);
  // The security confirmations themselves stay required.
  const next=await sold();await assert.rejects(call({kind:'room',id:next.id,action:'swap',targetId:(await free()).id,revision:await open(next),requestId:id(),disposition:'return'}),{status:409});
 }finally{await f.close();}
});
