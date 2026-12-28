// PL-1: the owner chooses how much of a delivered line returns to the balance.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import test from 'node:test';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {saveReadyStock} from '../../mirpanel-admin/community/ready-stock.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {adminDelivery,deliveryRecords} from '../../mirpanel-admin/community/order-delivery.mjs';
import {refundCompletedOrder,refundableLines,allocateRefund,remainingTerm} from '../../mirpanel-admin/community/completed-order-refund.mjs';
import {createAccountOrders} from '../../mirpanel-admin/account-orders.mjs';
import {readOrderRefundEvidence,orderRefundView} from '../../mirpanel-admin/order-refund-view.mjs';
import {reportOrderFinance} from '../../mirpanel-admin/payment-order-report.mjs';
import {expenseReport} from '../../mirpanel-admin/community/expense-report.mjs';
import {customerSubscriptions} from '../../mirpanel-admin/community/subscriptions.mjs';
import {customerPaymentHistory} from '../../mirpanel-admin/customer-payment-history.mjs';
import {buildOrderDocument} from '../../mirpanel-admin/order-document.mjs';
import {orderDocumentPDF} from '../../mirpanel-admin/order-document-pdf.mjs';
import {orderChatHistory} from '../../mirpanel-admin/community/order-chat.mjs';
import {userStatistics} from '../../mirpanel-admin/community/user-statistics.mjs';
import {createCustomerOrderMailer} from '../../mirpanel-admin/community/order-delivery.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../../mirpanel-admin/team/team-v2.mjs';
import {ensureReadyStockManagement} from '../../mirpanel-admin/community/ready-stock-management.mjs';

import {startEpointCheckout} from '../../mirpanel-admin/epoint-checkout.mjs';
import {settleEpointResult} from '../../mirpanel-admin/epoint-result.mjs';
import {drainEpointPurchases} from '../../mirpanel-admin/epoint-purchase.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
// Synthetic gateway settings: every bank answer below is a local stand-in.
const bankEnv={EPOINT_PUBLIC_KEY:'test',EPOINT_PRIVATE_KEY:'test',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true'};
Object.assign(process.env,bankEnv);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const OWNER={owner:true};
async function setup(){
 const f=await shopFixture({paymentConfig:config}),{pool,db,id,shop,catalog}=f,security=createPaymentSecurity(config);
 catalog.products[0].plans[0].price=5.99;catalog.products[0].plans[0].months=1;catalog.products[0].plans[0].label='1 ay';
 catalog.products.push({id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,plans:[{months:1,label:'1 ay',price:5.99}]});
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 for(const file of ['202611090902_product_sale_overrides','202611090904_topup_emails','202611090911_fulfillment_cancellation'])await db.exec(db.read('supabase/migrations/'+file+'.sql'));
 for(const file of ['netflix-room-sale.sql','ready-stock-sales.sql','netflix-room-form.sql','payment-history-number-migration.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 await pool.query('alter table public.payment_orders add column if not exists cost_lines_snapshot jsonb');
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000)");
 const rows=async(sql,args)=>(await pool.query(sql,args)).rows,hash='a'.repeat(64),buyer={user:'a'};
 const balance=async()=>Number((await rows("select cents from wallet_accounts where user_id='a'"))[0].cents);
 const order=async orderId=>(await rows('select * from public.payment_orders where id=$1',[orderId]))[0];
 async function buy(productId,quantity=1){
  await pool.query("update shop_checkouts set submitted_at=submitted_at-interval '1 minute' where submitted_at is not null");
  const items=[{productId,planIndex:0,quantity}],q=await shop.quote(buyer,items,hash);
  const result=await shop.checkout(buyer,hash,{mode:'wallet',consentAccepted:true,requestId:id(),items:[{...items[0],termsVersion:q.items[0].termsVersion}]});
  if(productId!=='netflix')for(let i=0;i<quantity;i++)await adminDelivery(pool,security,'fixture-admin',result.orderId,{requestId:id(),line:0,quantity:1,message:'Sintetik təhvil '+(i+1)});
  return result.orderId;
 }
 // Delivered 12 days ago with a 30 day period, Baku calendar.
 const age=(orderId,days=12,total=30)=>pool.query(`with moved as (update customer_order_deliveries set delivered_at=delivered_at-make_interval(days=>$2)+interval '1 minute' where order_id=$1)
  update public.payment_orders set completed_at=completed_at-make_interval(days=>$2),service_expires_on=public.payment_baku_date()+($3::int-$2::int) where id=$1`,[orderId,days,total]);
 const ask=(orderId,input,who=OWNER)=>refundCompletedOrder(pool,'fixture-admin',orderId,input,who);
 const quote=(orderId,extra={},lines=[{index:0,quantity:1}],who)=>ask(orderId,{quote:true,lines,...extra},who);
 const confirm=(orderId,q,extra={},who)=>ask(orderId,{previewToken:q.previewToken,lines:q.selected.map(({index,quantity,ordinals})=>({index,quantity,ordinals})),refundCents:q.refundCents,reason:'Sınaq səbəbi',...extra},who);
 return {...f,security,rows,balance,order,buy,age,ask,quote,confirm};
}

test('the amount is split without losing a cent and unused days need one exact term',()=>{
 const lines=[{index:0,quantity:1,cents:333},{index:1,quantity:1,cents:666}];
 for(let cents=1;cents<=999;cents++){
  const split=allocateRefund(lines,cents);
  assert.equal(split.reduce((n,l)=>n+l.cents,0),cents);
  assert(split.every((l,i)=>l.cents+(l.retainedCents||0)===lines[i].cents));
 }
 const term=(ordinal,remainingDays,totalDays=30)=>({index:0,ordinal,remainingDays,totalDays}),unit=ordinal=>({index:0,ordinal});
 assert.deepEqual(remainingTerm([term(0,18)],[unit(0)],599,599),{remainingDays:18,totalDays:30,cents:359});
 assert.equal(remainingTerm([term(0,18)],[unit(0)],599,200).cents,200,'never above the remaining money');
 assert.equal(remainingTerm([term(0,0)],[unit(0)],599,599).cents,0);
 assert.equal(remainingTerm([],[unit(0)],599,599),null);
 assert.equal(remainingTerm([term(0,18),term(1,17)],[unit(0),unit(1)],1198,1198),null);
 const order={amount:'11.98',product_title:'A',plan_name:'1 ay',quantity:2,checkout_snapshot:{cartVersion:2,items:[{title:'A',quantity:2,unitCents:599}]}};
 const [line]=refundableLines(order,{lines:[{index:0,quantity:1,cents:200,retainedCents:399}]},1198);
 assert.equal(line.remainingCents,599,'money kept from the first unit is not refundable later');
});

test('unused days, limits, permissions, one credit and every report on real PostgreSQL',{timeout:110000},async()=>{
 const f=await setup(),{pool,rows,balance,order,buy,age,ask,quote,confirm,catalog}=f;
 try{
  const first=await buy('ordinary');await age(first);
  const start=await balance(),opened=await ask(first,null);
  assert.equal(opened.refundCents,599,'the first answer already has the amount');
  assert.deepEqual(opened.term,{remainingDays:18,totalDays:30,cents:359});
  const mine=(await customerSubscriptions(pool,'a',async()=>catalog)).subscriptions.find(x=>x.orderCode===opened.orderCode);
  assert.equal(mine.days,18,'the customer sees the same day count');
  // Limits: the server checks its own cents, never the screen.
  for(const refundCents of [0,-1,600,3.59,'359',null,Number.NaN])await assert.rejects(quote(first,{refundCents}),{status:400});
  for(const refundCents of [1,599])assert.equal((await quote(first,{refundCents})).refundCents,refundCents);
  const staff={owner:false};
  assert.equal((await ask(first,null,staff)).canEditAmount,false);
  assert.equal((await quote(first,{},undefined,staff)).refundCents,599);
  await assert.rejects(quote(first,{refundCents:359},undefined,staff),{status:403});
  const partial=await quote(first,{refundCents:359});
  await assert.rejects(confirm(first,partial,{},staff),{status:403});
  await assert.rejects(confirm(first,partial,{refundCents:599}),{status:409},'screen and written amount are one');
  const {refundCents:_,...legacy}=await quote(first);assert.ok(legacy.previewToken);
  assert.equal(await balance(),start);
  const both=await Promise.allSettled([confirm(first,partial),confirm(first,partial)]);
  assert.equal(both.filter(r=>r.status==='fulfilled'&&!r.value.idempotent).length,1);
  assert.equal(await balance(),start+359);
  await confirm(first,partial).catch(e=>assert.equal(e.status,409));
  assert.equal(await balance(),start+359,'no trigger or retry adds the difference');
  const saved=await order(first),event=saved.fulfillment_cancellation.events[0];
  assert.equal(saved.status,'cancelled');
  assert.equal(saved.fulfillment_cancellation.refundCents,359);assert.equal(saved.fulfillment_cancellation.retainedCents,240);
  assert.deepEqual(saved.fulfillment_cancellation.lines,[{index:0,quantity:1,cents:359,retainedCents:240}]);
  assert.deepEqual([event.refundCents,event.retainedCents,event.fullCents,event.actor,event.reason,event.term.remainingDays],[359,240,599,'fixture-admin','Sınaq səbəbi',18]);
  assert.equal(Number((await rows('select cents from community_refunds where order_id=$1',[first]))[0].cents),359);
  assert.deepEqual((await rows("select cents::int from wallet_ledger where request_id=$1 and kind='purchase_refund'",[first])).map(r=>r.cents),[359]);
  // Customer pages, expenses and the panel show the same real money.
  const evidence=await readOrderRefundEvidence(pool,'a',[first]);
  assert.equal(orderRefundView(saved,evidence.get(first)).cents,359);
  const account=createAccountOrders({security:f.security,store:{},resolve:async()=>({userId:'a',page:async()=>[await order(first)],deliveries:ids=>deliveryRecords(pool,ids)})});
  const view=(await account.list({})).orders[0];
  assert.equal(view.cancellation.refundCents,359);assert.match(view.statusMessage,/3,59 ₼ MirPanel balansına/);
  assert.doesNotMatch(JSON.stringify(view),/tam qaytar/i);
  await pool.query('update public.payment_orders set cost_price_snapshot=1 where id=$1',[first]);
  const finance=reportOrderFinance(await order(first),359);
  assert.equal(Number(finance.sale_price_snapshot),2.4);
  assert.equal(Number(finance.profit_snapshot),1.4);
  const document=buildOrderDocument(await order(first));
  assert.equal(document.refundCents,359);assert((await orderDocumentPDF(document)).length>1000);
  const chat=await orderChatHistory(pool,'a',{includeCancellations:true});
  assert.match(JSON.stringify(chat),/"refundCents":359/);
  const spent=await expenseReport(pool,'a',async()=>catalog);
  const row=spent.orders.find(x=>x.refundCents===359);assert.equal(row.cents,240,'the expense report counts only the kept money');
  const today=new Date(Date.now()+4*3600000).toISOString().slice(0,10); // the report counts Baku days
  const stats=await userStatistics(pool,'a',{from:'2026-01-01',to:today});
  assert.match(JSON.stringify(stats),/"revenue_cents":"?240"?/i);
  const sent=[];
  await pool.query("update customer_order_mail set next_at=now()+interval '1 day' where event_key not like 'cancellation:%'");
  await createCustomerOrderMailer(pool,async(_kind,message)=>{sent.push(message);return {id:'synthetic'};},'https://mirpanel.test').wake();
  assert.equal(sent.length,1);assert.match(sent[0].textBody,/3,59/);assert.doesNotMatch(sent[0].textBody,/5,99 ₼ MirPanel/);

  // Two units: the money kept from the first one never comes back with the second.
  const two=await buy('ordinary',2),before=await balance();
  const one=await quote(two,{refundCents:200},[{index:0,quantity:1,ordinals:[0]}]);
  await confirm(two,one);
  const old=await quote(two,{},[{index:0,quantity:1,ordinals:[1]}]);
  assert.equal(old.refundCents,599);assert.equal(old.availableCents,599);
  await assert.rejects(confirm(two,one),{status:409});
  await confirm(two,old);
  assert.equal(await balance(),before+799);
  const done=(await order(two)).fulfillment_cancellation;
  assert.equal(done.full,true);assert.deepEqual([done.refundCents,done.retainedCents],[799,399]);
  assert.deepEqual(done.lines,[{index:0,quantity:2,cents:799,retainedCents:399}]);
  assert.equal(Number((await rows('select cents from community_refunds where order_id=$1',[two]))[0].cents),799);

  // A quote never waits for the shared delivery lock; a confirmation still does.
  const third=await buy('ordinary'),holder=await pool.connect();
  try{
   await holder.query('begin');await holder.query('select pg_advisory_xact_lock(714025001)');
   const at=Date.now(),free=await quote(third);assert.equal(free.refundCents,599);
   assert(Date.now()-at<2000,'the amount waited for the shared lock');
   const waiting=confirm(third,free);
   assert.equal(await Promise.race([waiting.then(()=>'done'),new Promise(r=>setTimeout(r,300,'waits'))]),'waits');
   await holder.query('rollback');assert.equal((await waiting).refundCents,599);
  }finally{holder.release();}
  // Bank payment: the chosen part goes to the balance once, nothing goes to the bank.
  const hash='a'.repeat(64),items=[{productId:'ordinary',planIndex:0,quantity:1}],offer=await f.shop.quote({user:'a'},items,hash);
  const card=await f.shop.checkout({user:'a'},hash,{mode:'epoint',epointMethod:'apple-pay',consentAccepted:true,requestId:randomUUID(),items:[{...items[0],termsVersion:offer.items[0].termsVersion}]}),tx='test_'+card.id,bankCalls=[];
  await startEpointCheckout(pool,'a',{requestId:card.id,method:'apple-pay'},{env:bankEnv,purchaseId:card.id,send:async url=>{bankCalls.push(url);return Response.json(url.endsWith('/wallet/status')?{'9':'m10','10':'Birbank'}:{status:'success',payment:{merchant_order_id:'mp_ep_'+card.id,total:offer.totalCents/100,transaction:tx,widget_url:'https://epoint.az/test'}});}});
  await settleEpointResult(pool,{id:card.id,status:'success',transaction:tx,cents:offer.totalCents});
  await pool.query("update epoint_checkout_requests set result_status='success',result_code='000' where id=$1",[card.id]);
  await drainEpointPurchases(pool,config);
  await pool.query("update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{epointPayment,state}','\"ready\"') where id=$1",[card.orderId]);
  await adminDelivery(pool,f.security,'fixture-admin',card.orderId,{requestId:randomUUID(),line:0,quantity:1,message:'Sintetik təhvil'});
  const bankBefore=await balance(),calls=bankCalls.length,bankQuote=await quote(card.orderId,{refundCents:150});
  const raced=await Promise.allSettled([confirm(card.orderId,bankQuote),confirm(card.orderId,bankQuote)]);
  assert.equal(raced.filter(x=>x.status==='fulfilled'&&!x.value.idempotent).length,1);
  assert.equal(await balance(),bankBefore+150);assert.equal(bankCalls.length,calls);
  assert.equal((await order(card.orderId)).fulfillment_cancellation.retainedCents,449);
  const payment=(await customerPaymentHistory(pool,'a',new URLSearchParams())).items.find(x=>x.orderId===card.orderId);
  assert.deepEqual([payment.cents,payment.refundedCents],[599,150]);
 }finally{await f.close();}
});

test('days are never guessed: last day, ended, no term, extended and replaced accounts',{timeout:60000},async()=>{
 const f=await setup(),{pool,buy,age,ask}=f;
 try{
  const today=await buy('ordinary');await age(today,30);
  assert.deepEqual((await ask(today,null)).term,{remainingDays:0,totalDays:30,cents:0});
  const ended=await buy('ordinary');await age(ended,31);assert.equal((await ask(ended,null)).term,null);
  const replaced=await buy('ordinary');await age(replaced);
  // A replacement rewrites the account of the same delivery, not its dates.
  await pool.query("update customer_order_deliveries set message_cipher=message_cipher where order_id=$1",[replaced]);
  assert.equal((await ask(replaced,null)).term.remainingDays,18);
  const extended=await buy('ordinary');await age(extended);
  const later=await buy('ordinary');
  const [{id:source}]=await deliveryRecords(pool,[extended]);
  const [{id:checkout}]=(await pool.query('select id from shop_checkouts where order_id=$1',[later])).rows;
  await pool.query(`insert into subscription_renewals(checkout_id,source_id,user_id,order_id,line_index,base_expires_on,period_unit,period_count,expires_on)
   values($1,$2,'a',$3,0,public.payment_baku_date()+18,'months',1,public.payment_baku_date()+48)`,[checkout,source,later]);
  assert.equal((await ask(extended,null)).term,null,'an extended period is not offered');
  f.catalog.products.find(p=>p.id==='unlimited').plans[0]={...f.catalog.products.find(p=>p.id==='unlimited').plans[0],label:'100 UC',months:undefined};
  const code=await buy('unlimited');assert.equal((await ask(code,null)).term,null);
 }finally{await f.close();}
});

test('a problem refund keeps the account out of sale and closes only its own problem',{timeout:90000},async()=>{
 const f=await setup(),{pool,rows,balance,buy,quote,confirm,ask,catalog}=f;
 try{
  const rooms=async()=>Number((await f.rpc('inventory_snapshot')).find(x=>x.productId==='netflix').available);
  await saveReadyStock(pool,f.security,config.tokenSecret,catalog,'fixture-admin',{netflixRoomCards:['1','3','5'].map(name=>({requestId:randomUUID(),email:'numune@example.com',password:'Test-Pass-123',name,pin:'0000'}))});
  await pool.query(f.db.read('mirpanel-admin/community/private-support.sql'));
  await createTeamStore(async()=>pool).list();await createTeamV2(async()=>pool,{security:f.security}).ready();
  await ensureReadyStockManagement(pool);
  const thread=randomUUID();await pool.query("insert into support_threads(id,user_id) values($1,'a')",[thread]);
  const report=async(orderId,deliveryId)=>{
   const message=randomUUID();
   await pool.query("insert into support_messages(id,thread_id,client_id,sender,body) values($1,$2,$1,'customer','Sınaq problemi')",[message,thread]);
   await pool.query(`insert into support_problem_reports(thread_id,request_id,message_id,prompt_id,subscription_id,user_id,order_id,product_line_id,delivery_id,description,files,product,order_code)
    values($1,$2,$2,$2,$4,'a',$3,'0',$4,'Sınaq problemi','[]','Sınaq','1')`,[thread,message,orderId,deliveryId]);
   await pool.query("insert into order_info_requests(id,order_id,user_id,reason,requested_by,requested_role) values($1,$2,'a','other','fixture','owner') on conflict do nothing",[message,orderId]);
   return message;
  };
  const state=async message=>(await rows('select p.resolved_at is not null closed,r.status from support_problem_reports p left join order_info_requests r on r.id=p.message_id where p.message_id=$1',[message]))[0];
  const bad=await buy('netflix',2),[one,two]=await deliveryRecords(pool,[bad]);
  assert.equal(await rooms(),1);
  const opened=await ask(bad,null,{owner:true,delivery:one.id});
  assert.equal(opened.units.find(u=>u.ordinal===opened.selected[0].ordinals[0]).deliveryId,one.id,'the reported room is selected');
  await assert.rejects(ask(bad,null,{owner:true,delivery:randomUUID()}),{status:409});
  await assert.rejects(quote(bad,{problem:{deliveryId:two.id}},[{index:0,quantity:1,ordinals:opened.selected[0].ordinals}]),{status:400});
  const reported=await report(bad,one.id),other=await report(bad,two.id);
  const before=await balance();
  await confirm(bad,opened,{problem:{deliveryId:one.id}});
  assert.equal(await balance(),before+599);
  assert.equal(await rooms(),1,'a possibly broken room must not be sold');
  assert.deepEqual(await state(reported),{closed:true,status:'resolved'});
  assert.deepEqual(await state(other),{closed:false,status:null},'another account keeps its own problem');
  const kept=await rows("select availability,delivery_id from netflix_room_units where availability='review'");
  assert.equal(kept.length,1);
  assert.match(JSON.stringify(await rows("select metadata from public.payment_audit_log where entity_id=$1",[bad])),/Problemli hesab/);
  assert.equal((await rows('select count(*)::int n from customer_order_mail where order_id=$1 and event_key like $2',[bad,'cancellation:%']))[0].n,1);
  await confirm(bad,await quote(bad));
  assert.equal(await rooms(),2,'an ordinary cancellation still returns the room');
  // Ready account: withheld for review, with the reason, until the owner checks it.
  await f.rpc('inventory_set_nullable_quantity',['ordinary',1,'fixture-admin',randomUUID(),0,null]);
  await saveReadyStock(pool,f.security,config.tokenSecret,catalog,'fixture-admin',{requestId:randomUUID(),productId:'ordinary',index:0,planSignature:signature(catalog.products[0].plans[0]),autoWallet:true,messages:['Sınaq hazır hesab 1']});
  const hash='a'.repeat(64),q=await f.shop.quote({user:'a'},[{productId:'ordinary',planIndex:0,quantity:1}],hash);
  const ready=await f.shop.checkout({user:'a'},hash,{mode:'wallet',consentAccepted:true,requestId:randomUUID(),items:[{productId:'ordinary',planIndex:0,quantity:1,termsVersion:q.items[0].termsVersion}]});
  const [account]=await deliveryRecords(pool,[ready.orderId]);assert.ok(account,'the ready account was delivered automatically');
  await confirm(ready.orderId,await quote(ready.orderId,{problem:{deliveryId:account.id},refundCents:200}),{problem:{deliveryId:account.id}});
  assert.equal(Number((await f.rpc('inventory_snapshot')).find(x=>x.productId==='ordinary').available),0,'the account must not be offered');
  assert.deepEqual(await rows("select review_reason from ready_stock_units where product_id='ordinary'"),[{review_reason:'Problemli hesab · ödəniş qaytarılıb'}]);
 }finally{await f.close();}
});
