// SX-1: the reason is optional for balance, cancellation and top-up rejection. Real server code, synthetic data.
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import test from 'node:test';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {creditWallet,debitWallet,walletHistory} from '../../mirpanel-admin/community/wallet.mjs';
import {cancelFulfillment} from '../../mirpanel-admin/community/fulfillment-cancellation.mjs';
import {refundCompletedOrder} from '../../mirpanel-admin/community/completed-order-refund.mjs';
import {adminDelivery,createCustomerOrderMailer,deliveryRecords} from '../../mirpanel-admin/community/order-delivery.mjs';
import {createAccountOrders} from '../../mirpanel-admin/account-orders.mjs';
import {readOrderRefundEvidence} from '../../mirpanel-admin/order-refund-view.mjs';
import {adminOrderChatTimeline,orderChatHistory} from '../../mirpanel-admin/community/order-chat.mjs';
import {ensurePrivateSupport} from '../../mirpanel-admin/community/private-support.mjs';
import {balanceChatEvents} from '../../mirpanel-admin/community/balance-chat.mjs';
import * as cancellationInfo from '../../mirpanel-admin/order-cancellation-info.mjs';

const blanks=[undefined,'',' \n\t '],unknown='Ləğv səbəbi qeydə alınmayıb. Dəstəyə müraciət edin';
async function setup(){
 process.env.MIRPANEL_CART_V2_TEST='1';
 const f=await shopFixture(),{pool,db,shop,id}=f;
 await ensurePrivateSupport(pool);
 await db.exec(db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 for(const file of ['202611090905_admin_wallet_debit','202611090904_topup_emails'])await db.exec(db.read('supabase/migrations/'+file+'.sql'));
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000) on conflict(user_id) do update set cents=100000");
 const rows=async(sql,args)=>(await pool.query(sql,args)).rows,balance=async()=>Number((await rows("select cents from wallet_accounts where user_id='a'"))[0].cents);
 const buy=async items=>{
  // The shop answers an identical purchase made moments ago with the same order.
  await pool.query("update shop_checkouts set submitted_at=submitted_at-interval '1 day'");
  const hash='a'.repeat(64),wanted=items.map(([productId,quantity=1])=>({productId,planIndex:0,quantity})),q=await shop.quote({user:'a'},wanted,hash);
  return shop.checkout({user:'a'},hash,{mode:'wallet',consentAccepted:true,requestId:id(),items:wanted.map(x=>({...x,termsVersion:q.items.find(y=>y.productId===x.productId).termsVersion}))});
 };
 const payByCard=async()=>{
  const hash='a'.repeat(64),items=[{productId:'ordinary',planIndex:0,quantity:1}],q=await shop.quote({},items,hash);
  const card=await shop.checkout({user:'a'},hash,{mode:'card',methodId:f.method,consentAccepted:true,requestId:id(),items:[{...items[0],termsVersion:q.items[0].termsVersion}]});
  const receipt={path:'cart/'+card.id+'/s.png',mimeType:'image/png',size:3,sha256:createHash('sha256').update('abc').digest('hex')};f.files.set(receipt.path,Buffer.from('abc'));
  await shop.savedReceipt({user:'a'},hash,'cart',card.id,receipt);const o=await shop.submit({user:'a'},hash,card.id);
  await f.rpc('approve_payment_order_v7',[o.orderId,null,'fixture-admin']);
  await pool.query("update public.payment_orders set status='approved',payment_confirmed=true,completed_at=null where id=$1",[o.orderId]);return o;
 };
 return {...f,rows,balance,buy,payByCard};
}

test('balance: empty, blank, short and written reasons; one key makes one entry',{timeout:90000},async()=>{
 const f=await setup(),{pool,id,rows,balance}=f;
 try{
  const entry=async key=>(await rows('select cents::int,reason,actor_id from wallet_ledger where request_id=$1',[key]));
  for(const [move,sign,ready] of [[creditWallet,1,'Admin tərəfindən balans əlavə edildi'],[debitWallet,-1,'Admin tərəfindən balansdan çıxıldı']]){
   const send=async(reason,key,was)=>move(pool,{id:'owner'},{userId:'a',amount:'2.50',confirmed:true,requestId:key,...(reason===undefined?{}:{reason}),...(sign<0?{expectedCents:was}:{})});
   for(const [reason,saved] of [[undefined,ready],['',ready],[' \n ',ready],['x','Səbəb: x'],['ok','Səbəb: ok'],['Sınaq səbəbi','Sınaq səbəbi'],['s'.repeat(300),'s'.repeat(300)]]){
    const key=id(),was=await balance();
    await send(reason,key,was);assert.equal(await balance(),was+sign*250);
    // The answer was lost: the same key, sent blank in any form, is the same operation.
    for(const again of reason?.trim()?[reason]:blanks)await send(again,key,was);
    assert.equal(await balance(),was+sign*250,'a repeated key moves no money');
    assert.deepEqual(await entry(key),[{cents:sign*250,reason:saved,actor_id:'owner'}]);
   }
   // Another written reason under a used key is still refused, exactly as before.
   const key=id(),was=await balance();await send(undefined,key,was);await assert.rejects(send('Başqa səbəb',key,was),{status:409});
   for(const wrong of ['s'.repeat(301),7,{}])await assert.rejects(send(wrong,id(),await balance()),{status:400});
   assert.equal(await balance(),was+sign*250);
  }
  const history=(await walletHistory(pool,'a')).items;
  assert(history.every(x=>x.reason&&x.actor_name));
 }finally{await f.close();}
});

test('cancellation: customer, chat, mail and archive without and with a reason',{timeout:110000},async()=>{
 const f=await setup(),{pool,id,rows,balance,buy,payByCard}=f;
 try{
  const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
  const api=createAccountOrders({security,store:{},resolve:async()=>({userId:'a',catalog:async()=>f.catalog,refundEvidence:ids=>readOrderRefundEvidence(pool,'a',ids),deliveries:ids=>deliveryRecords(pool,ids),
   page:async()=>rows("select o.* from public.payment_orders o join community_order_owners l on l.order_id=o.id where l.user_id='a' order by o.created_at desc limit 21")})});
  const mails=[],mailer=createCustomerOrderMailer(pool,async(_kind,mail)=>{mails.push(mail);return {id:'synthetic-'+mails.length};},'https://mirpanel.com');
  const see=async order=>{
   await pool.query("delete from customer_order_mail where event_key not like 'cancellation:%'");mails.length=0;
   for(let i=0;i<3;i++)await mailer.wake();
   const seen=(await api.list({})).orders.find(o=>o.id===order),pick=items=>items.find(e=>e.id===order+':cancelled');
   const [raw]=await rows('select * from public.payment_orders where id=$1',[order]);
   return {seen,raw,mail:mails.map(m=>m.textBody),html:mails.map(m=>m.htmlBody).join(''),customer:pick((await orderChatHistory(pool,'a',{includeCancellations:true})).items),panel:pick(await adminOrderChatTimeline(pool,'a'))};
  };
  const silent=async(order,text)=>{
   const {seen,raw,mail,html,customer,panel}=await see(order);
   assert.equal(seen.cancellationInfo.reason,text);assert.equal(seen.cancellation.reasonOmitted,true);assert(seen.statusMessage.startsWith(text),seen.statusMessage);
   assert.equal(customer.reason,text);assert.equal(panel.reason,text);assert.equal(customer.refundCents,undefined);
   assert.equal(mail.length,1,'exactly one letter');const [happened,money]=text.split(/(?<=edildi\.) /);
   assert(mail[0].includes(happened),mail[0]);if(money)assert(mail[0].includes(money),mail[0]);else assert.doesNotMatch(mail[0],/balansınıza/);
   for(const shown of [JSON.stringify([seen,customer,panel]),mail[0],html])assert.doesNotMatch(shown,/Səbəb —|qeydə alınmayıb|Səbəb və növbəti|Səbəb yazılmayıb|undefined|"role"/);
   assert.doesNotMatch(html,/<p>\s*<\/p>/);
   return raw;
  };
  // Not delivered yet: full cancellation, blank in every form, and a repeated answer.
  for(const [n,reason] of blanks.entries()){
   const o=await buy([['ordinary']]),was=await balance(),{previewToken}=await cancelFulfillment(pool,'fixture-admin',o.orderId);
   const send=value=>cancelFulfillment(pool,'fixture-admin',o.orderId,{previewToken,...(value===undefined?{}:{reason:value})},...(n?[{by:{role:'staff',name:'qa.staff'}}]:[]));
   await send(reason);for(const again of blanks)await send(again);
   const [{cents}]=await rows("select cents::int from wallet_ledger where request_id=$1 and kind='purchase_refund'",[o.orderId]);
   assert(cents>0);assert.equal(await balance(),was+cents);
   const raw=await silent(o.orderId,'Sifarişiniz ləğv edildi. '+(cents/100).toFixed(2).replace('.',',')+' ₼ balansınıza qaytarıldı.');
   const archive=cancellationInfo.archivedCancellation(raw);
   assert.equal(archive.reason,'Səbəb yazılmayıb');assert.deepEqual(archive.by,n?{role:'staff',name:'qa.staff'}:{role:'admin'});
   assert.equal((await rows("select actor_ref from public.payment_audit_log where entity_id=$1 and action='order.fulfillment_cancelled'",[o.orderId]))[0].actor_ref,'fixture-admin');
  }
  // Paid by card: nothing went to the balance, so the money sentence must not appear.
  {
   const o=await payByCard();
   const was=await balance(),{previewToken}=await cancelFulfillment(pool,'fixture-admin',o.orderId);await cancelFulfillment(pool,'fixture-admin',o.orderId,{previewToken});
   assert.equal(await balance(),was);await silent(o.orderId,'Sifarişiniz ləğv edildi.');
   assert.match((await see(o.orderId)).seen.statusMessage,/Kart üzrə geri ödəniş gözlənilir/);
  }
  // Delivered: one of two parts, then the rest.
  {
   const o=await buy([['ordinary',2]]);
   await adminDelivery(pool,security,'fixture-admin',o.orderId,{requestId:id(),line:0,quantity:2,message:'Sintetik təhvil'});
   const part=async reason=>{const q=await refundCompletedOrder(pool,'fixture-admin',o.orderId,{quote:true,lines:[{index:0,quantity:1}]}),body={previewToken:q.previewToken,lines:q.selected,...(reason===undefined?{}:{reason})};
    await refundCompletedOrder(pool,'fixture-admin',o.orderId,body);return {cents:q.refundCents,body};};
   const was=await balance(),first=await part();
   assert.equal(await balance(),was+first.cents);
   await silent(o.orderId,'Sifarişinizin bir hissəsi ləğv edildi. '+(first.cents/100).toFixed(2).replace('.',',')+' ₼ balansınıza qaytarıldı.');
   await assert.rejects(refundCompletedOrder(pool,'fixture-admin',o.orderId,{...first.body,reason:' '}),/artıq/);assert.equal(await balance(),was+first.cents);
   await part(' x ');const {seen,raw}=await see(o.orderId);
   assert.equal(raw.fulfillment_cancellation.reason,' x ');assert.equal(seen.cancellationInfo.reason,'x');assert.equal(seen.cancellation.reasonOmitted,undefined);
  }
  // Written reasons, one character included, are shown as before; the limit stays.
  for(const reason of ['x','Sınaq səbəbi','s'.repeat(1000)]){
   const o=await buy([['ordinary']]),{previewToken}=await cancelFulfillment(pool,'fixture-admin',o.orderId);
   await assert.rejects(cancelFulfillment(pool,'fixture-admin',o.orderId,{previewToken,reason:'s'.repeat(1001)}),{status:400});
   await assert.rejects(cancelFulfillment(pool,'fixture-admin',o.orderId,{previewToken,reason:5}),{status:400});
   await cancelFulfillment(pool,'fixture-admin',o.orderId,{previewToken,reason});
   const {seen,mail,customer}=await see(o.orderId);
   assert.equal(seen.cancellationInfo.reason,reason);assert.equal(seen.cancellation.reason,reason);assert.equal(mail.length,1);assert.match(mail[0],/Səbəb — /);
   assert.equal(customer.reason,'Səbəb və növbəti addımlar sifarişin təfərrüatlarında göstərilir.');assert(customer.refundCents>0);
   assert.equal(cancellationInfo.archivedCancellation((await rows('select * from public.payment_orders where id=$1',[o.orderId]))[0]).reason,reason);
  }
  // An older cancellation without any recorded reason keeps its former text.
  {
   const o=await buy([['ordinary']]),{previewToken}=await cancelFulfillment(pool,'fixture-admin',o.orderId);await cancelFulfillment(pool,'fixture-admin',o.orderId,{previewToken,reason:'Köhnə'});
   await pool.query("update public.payment_orders set fulfillment_cancellation=fulfillment_cancellation-'reason'-'reasonOmitted'-'by' where id=$1",[o.orderId]);
   const {seen,customer,raw}=await see(o.orderId);
   assert(seen.cancellationInfo.reason.startsWith(unknown.slice(0,30)),seen.cancellationInfo.reason);assert.equal(seen.cancellationInfo.code,'reason_not_recorded');
   assert.equal(customer.reason,'Səbəb və növbəti addımlar sifarişin təfərrüatlarında göstərilir.');
   assert.equal(cancellationInfo.archivedCancellation(raw).reason,seen.cancellationInfo.reason);
  }
 }finally{await f.close();}
});

test('top-up rejection without a reason: one letter, one chat notice, no error on repeat',{timeout:60000},async()=>{
 const f=await setup(),{pool,db,shop,id,method,rows}=f;
 try{
  for(const file of ['mirpanel-admin/community/payment-history-number-migration.sql','supabase/migrations/202611100001_topup_rejection_email.sql'])await db.exec(db.read(file));
  await pool.query('update topup_mail_release set enabled=true');
  const mails=[],mailer=createCustomerOrderMailer(pool,async(_kind,mail)=>{mails.push(mail);return {id:'synthetic-'+mails.length};},'https://mirpanel.com');
  const reject=(topup,reason)=>shop.admin(pool,{id:'owner'},{action:'reject',id:topup,...(reason===undefined?{}:{reason})});
  for(const [reason,again] of [[undefined,blanks],['',blanks],['  \n ',blanks],['x',['x',' x ']],['Çek oxunmur',['Çek oxunmur']],['s'.repeat(1000),[]]]){
   const topup=(await shop.topup({user:'a'},{amount:'5',methodId:method,requestId:id()})).id,receipt={path:'topup/'+topup+'/s.png',size:3,mimeType:'image/png'};
   f.files.set(receipt.path,Buffer.from('abc'));await shop.savedReceipt({user:'a'},null,'topup',topup,receipt);await shop.submitTopup({user:'a'},topup);
   const messages=async()=>Number((await rows("select count(*) n from support_messages m join support_threads t on t.id=m.thread_id where t.user_id='a'"))[0].n),before=await messages();
   await assert.rejects(reject(topup,'s'.repeat(1001)),{status:400});
   await Promise.all([reject(topup,reason),reject(topup,reason)]);for(const value of again)await reject(topup,value);
   await assert.rejects(reject(topup,'Tam başqa səbəb'),{status:409});
   const jobs=await rows('select topup_snapshot from customer_order_mail where event_key=$1',['topup-rejected:'+topup]);assert.equal(jobs.length,1);
   assert.equal(await messages(),before,'the one existing chat card changes');
   const thread=(await rows("select id from support_threads where user_id='a'"))[0].id,cards=(await balanceChatEvents(pool,thread,'a',{customer:true})).filter(e=>e.topupId===topup);
   assert.equal(cards.length,1);assert.equal(cards[0].status,'rejected');assert.equal(cards[0].reason,reason?.trim()||'');
   mails.length=0;await pool.query("update customer_order_mail set state='failed' where event_key<>$1",['topup-rejected:'+topup]);await mailer.wake();await mailer.wake();
   assert.equal(mails.length,1);assert.match(mails[0].textBody,/Müraciətiniz ləğv olundu/);
   if(reason?.trim())assert(mails[0].textBody.includes('Səbəb — '+reason.trim()));else for(const body of [mails[0].textBody,mails[0].htmlBody])assert.doesNotMatch(body,/Səbəb|undefined|null/);
   const audit=await rows("select actor_id,reason from community_audit where action='topup.rejected' and details->>'topup'=$1",[topup]);
   assert.deepEqual(audit,[{actor_id:'owner',reason:reason?.trim()||'Səbəb yazılmayıb'}]);
  }
  assert.equal(Number((await rows("select count(*) n from wallet_ledger where kind='topup_credit'"))[0].n),0);
 }finally{await f.close();}
});
