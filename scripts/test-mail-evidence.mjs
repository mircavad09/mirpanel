import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {ensureSellerRouting} from '../mirpanel-admin/community/seller-routing.mjs';
import {mailMonitor,retryMail} from '../mirpanel-admin/community/mail-monitor.mjs';
import {authMailAttempt} from '../mirpanel-admin/community/auth-mail-telemetry.mjs';
import {createCustomerOrderMailer,adminDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {verifyOrderMailWebhook} from '../mirpanel-admin/community/order-mail-webhook.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';const f=await shopFixture(),{pool,db,shop,id,method,rpc}=f;
const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});
try{
 await ensureSellerRouting(pool);
 await pool.query(db.read('mirpanel-admin/community/payment-history-number-migration.sql'));
 await pool.query(db.read('supabase/migrations/202611090904_topup_emails.sql'));
 await pool.query(db.read('mirpanel-admin/community/mail-queue-telemetry.sql'));
 const inputs=[{productId:'ordinary',planIndex:0,quantity:2}],quote=await shop.quote({},inputs,'a'.repeat(64)),items=inputs.map(x=>({...x,termsVersion:quote.items[0].termsVersion}));
 const card=await shop.checkout({user:'a'},'a'.repeat(64),{items,mode:'card',methodId:method,requestId:id(),consentAccepted:true});
 const path='cart/'+card.id+'/synthetic.png';f.files.set(path,Buffer.from('abc'));await shop.savedReceipt({user:'a'},'a'.repeat(64),'cart',card.id,{path,mimeType:'image/png',size:3,sha256:crypto.createHash('sha256').update('abc').digest('hex')});
 const order=await shop.submit({user:'a'},'a'.repeat(64),card.id);
 await pool.query('delete from customer_order_mail where order_id=$1',[order.orderId]); // isolate payment/delivery; receipt tested separately
 await rpc('approve_payment_order_v7',[order.orderId,null,'synthetic-admin']);
 const sent=[];const send=async(_,m)=>{const providerId=id();sent.push({...m,providerId});return {id:providerId};};
 const worker=()=>createCustomerOrderMailer(pool,send,'https://mirpanel.com',{requireDeliveryNotice:true,historicalReview:true});
 const first=worker();await Promise.all([first.wake(),worker().wake()]);assert.equal(sent.length,1);
 const deliveryId=id();await adminDelivery(pool,security,'owner',order.orderId,{requestId:deliveryId,line:0,quantity:1,message:'Synthetic delivery only'});
 await first.wake();assert.equal(sent.length,1); // waits for verified payment delivery notice
 await first.notice({providerId:sent[0].providerId,reason:'RESEND_DELIVERED',code:String(order.orderCode)});await first.wake();assert.equal(sent.length,2);
 assert.match(sent[1].textBody,/aşağıdakı məhsullar istifadəyə hazırdır/);assert.doesNotMatch(sent[1].textBody,/bütün sifariş.*tamamlandı/i);
 const secret=crypto.randomBytes(32),svixId='msg_Evidence',timestamp=String(Math.floor(Date.now()/1000));
 const raw=Buffer.from(JSON.stringify({type:'email.delivered',data:{email_id:sent[1].providerId,subject:sent[1].subject}}));
 const signature=crypto.createHmac('sha256',secret).update(svixId+'.'+timestamp+'.').update(raw).digest('base64');
 const event=verifyOrderMailWebhook(raw,{'svix-id':svixId,'svix-timestamp':timestamp,'svix-signature':'v1,'+signature},'whsec_'+secret.toString('base64'));
 assert(event);await Promise.all([first.notice(event),first.notice(event)]);
 assert.equal((await pool.query('select reason from customer_order_mail where delivery_id=$1',[deliveryId])).rows[0].reason,'RESEND_DELIVERED');
 await first.notice({...event,reason:'RESEND_DELIVERY_DELAYED'});assert.equal((await pool.query('select reason from customer_order_mail where delivery_id=$1',[deliveryId])).rows[0].reason,'RESEND_DELIVERED');
 assert.throws(()=>verifyOrderMailWebhook(Buffer.concat([raw,Buffer.from(' ')]),{'svix-id':svixId,'svix-timestamp':timestamp,'svix-signature':'v1,'+signature},'whsec_'+secret.toString('base64')));
 await pool.query("insert into customer_order_mail(event_key,order_id,created_at) values('receipt:historical',$1,now()-interval '3 days'),('receipt:undated',$1,null)",[order.orderId]);
 await worker().wake();assert.equal(sent.length,2);assert.equal((await pool.query("select count(*)::int n from customer_order_mail where reason='HISTORICAL_REVIEW_REQUIRED'")).rows[0].n,2);
 const monitor=await mailMonitor(pool);assert.equal(monitor.totals.delivered,2);assert.equal(monitor.totals.failed,2);assert(!JSON.stringify(monitor).includes('a@example.test'));
 const before=(await pool.query('select count(*)::int n from customer_order_deliveries')).rows[0].n;
 const raced=await Promise.allSettled([retryMail(pool,'owner',{source:'customer',id:'receipt:historical',confirm:true}),retryMail(pool,'owner',{source:'customer',id:'receipt:historical',confirm:true})]);assert.equal(raced.filter(r=>r.status==='fulfilled').length,1);
 await assert.rejects(()=>retryMail(pool,'owner',{source:'customer',id:'payment:'+order.orderId,confirm:true}),{status:409});
 await assert.rejects(()=>retryMail(pool,'owner',{source:'auth',id:id(),confirm:true}),{status:400});
 await worker().wake();assert.equal(sent.length,3);await worker().wake();assert.equal(sent.length,3);assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries')).rows[0].n,before);
 const attempt=id();await authMailAttempt(pool,attempt,'a','sending');await authMailAttempt(pool,attempt,'a','accepted',{providerId:'synthetic-gmail'});assert.equal((await pool.query('select state from auth_mail_attempts where id=$1',[attempt])).rows[0].state,'accepted');
 const after=await mailMonitor(pool);assert.equal(after.totals.accepted,2);assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,0);
 assert(first.status().lastSuccessAt);console.log(JSON.stringify({signedDeliveryWebhook:true,allKindsTracked:true,parallelWebhookIdempotent:true,partialNotFull:true,restartNoReplay:true,historicalHeld:true,oneReviewedRetry:true,acceptedNeverResent:true,authNotReplayed:true,noSensitiveFields:true,noFinancialOrDeliverySideEffects:true,workerHeartbeat:true,realEmails:0}));
}finally{await f.close();}
