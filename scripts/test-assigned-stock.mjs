import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {assignedStock,ensureAssignedStock} from '../mirpanel-admin/community/assigned-stock.mjs';
import {saveNetflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {roomStates} from '../mirpanel-admin/community/netflix-room-state.mjs';
import {ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {replacementNotices,markReplacementNotice} from '../mirpanel-admin/community/replacement-notices.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {ensureReadyStockManagement,manageReadyAccount,readyAccountList} from '../mirpanel-admin/community/ready-stock-management.mjs';
import {withLegacyHistory,assignLegacyRoom} from '../mirpanel-admin/community/netflix-room-legacy.mjs';
import {saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,db,id,shop,catalog}=f,security=createPaymentSecurity(config),day=n=>shiftCalendarDays(bakuDate(),n);
const call=x=>assignedStock(pool,security,catalog,'synthetic:owner',x),credentials=createAccountOrders({security,store:f.store,resolve:async r=>({userId:r.user,codes:d=>ownerCodes(pool,r.user,d)})});
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;},reject=async(p)=>{await assert.rejects(p,{status:409});checks++;};
try{
 for(const name of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','netflix-room-sale.sql'])await db.exec(db.read('mirpanel-admin/community/'+name));
 await ensureReadyStockManagement(pool);await ensureAssignedStock(pool);await ensureAssignedStock(pool);
 for(const role of ['anon','authenticated'])eq((await pool.query("select has_table_privilege($1,'mirpanel_community.assigned_stock_events','SELECT') ok",[role])).rows[0].ok,false);
 catalog.products.push({id:'netflix',title:'Netflix synthetic',plans:[{months:1,label:'1 ay',price:5}]});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000),('b',10000)");
 async function batch(email,n,days=90){const requestId=id();await saveNetflixRooms(pool,security,config.tokenSecret,'owner',{requestId,email,password:'Synthetic-original',endsOn:day(days),rooms:Array.from({length:n},(_,i)=>({name:String(i+1),pin:'0408'}))});return (await roomStates(pool,{groupId:requestId}));}
 const stock=await batch('fixture-one@example.test',5);
 const buy=async(user)=>{const items=[{productId:'netflix',planIndex:0,quantity:1}],hash='a'.repeat(64),q=await shop.quote({user},items,hash);return shop.checkout({user},hash,{mode:'wallet',items:items.map((x,i)=>({...x,termsVersion:q.items[i].termsVersion})),requestId:id(),consentAccepted:true});};
 await buy('a');await buy('b');
 const other=await batch('fixture-two@example.test',3),short=await batch('fixture-short@example.test',1,2);
 const source=(await roomStates(pool,{groupId:stock[0].group_id})).find(x=>x.user_id==='a'),sibling=(await roomStates(pool,{groupId:stock[0].group_id})).find(x=>x.user_id==='b');
 const stats=async()=> (await pool.query('select (select count(*)::int from payment_orders) orders,(select sum(cents)::int from wallet_accounts) wallet,(select count(*)::int from customer_order_deliveries) deliveries')).rows[0];
 const originalStats=await stats(),period=source.period;
 let current=await call({kind:'room',id:source.id,action:'open'});
 const correction={kind:'room',id:source.id,action:'save',requestId:id(),revision:current.revision,name:'Corrected',pin:'1234',password:'Synthetic-corrected',reason:'Synthetic correction'};
 await call(correction);eq((await call(correction)).replayed,true);
 const value=await credentials.codes({user:'a'},source.delivery_id);eq(value.netflixRoom,{name:'Corrected',code:'1234'});eq(value.password,'Synthetic-corrected');eq((await credentials.codes({user:'b'},sibling.delivery_id)).password,'Synthetic-corrected');eq((await credentials.codes({user:'b'},sibling.delivery_id)).netflixRoom.code,'0408');
 eq((await roomStates(pool,{roomId:source.id}))[0].period,period);eq(await stats(),originalStats);
 await assert.rejects(credentials.codes({user:'b'},source.delivery_id),{status:404});checks++;
 const notices=await replacementNotices(pool,'a');eq(notices.items[0].text,'Hesab məlumatlarınız yeniləndi');eq(notices.unread,1);await markReplacementNotice(pool,'a',notices.items[0].messageId);eq((await replacementNotices(pool,'a')).unread,0);
 let free=(await roomStates(pool,{groupId:stock[0].group_id})).find(x=>!x.delivery_id);
 const make=async(old,target,extra={})=>({kind:'room',id:old,action:'swap',targetId:target,revision:(await call({kind:'room',id:old,action:'open'})).revision,requestId:id(),reason:'Synthetic swap',disposition:'review',...extra});
 await reject(call(await make(source.id,sibling.id)));await reject(call(await make(source.id,short[0].id)));await reject(call(await make(source.id,free.id,{disposition:'return'})));
 const same=await make(source.id,free.id,{disposition:'return',accessSecured:true});
 const parallel=await Promise.all([call(same),call(same)]);eq(parallel.filter(x=>x.replayed).length,1);
 eq((await roomStates(pool,{roomId:source.id}))[0].sellable,true);eq((await credentials.codes({user:'a'},source.delivery_id)).netflixRoom.name,free.room_name);
 const cross=await make(free.id,other[0].id);await call(cross);
 eq((await roomStates(pool,{roomId:free.id}))[0].state,'review');eq((await credentials.codes({user:'a'},source.delivery_id)).email,'fixture-two@example.test');eq((await roomStates(pool,{roomId:other[0].id}))[0].period,period);
 // Reservation and concurrency are checked under the same checkout lock.
 const reservation=id();await pool.query("insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,status,expires_at,capacity_shadow) values($1,$2,'finite','0',5,$3,'reserved',now()+interval '10 minutes',false)",[reservation,f.method,id()]);
 await pool.query('update netflix_room_units set sale_reservation_id=$2 where id=$1',[other[1].id,reservation]);
 await reject(call(await make(other[0].id,other[1].id)));
 const competing=await Promise.allSettled([call(await make(other[0].id,other[2].id)),call(await make(sibling.id,other[2].id))]);eq(competing.filter(x=>x.status==='fulfilled').length,1);
 // Roll back after the old room has been released, before event persistence.
 const live=(await roomStates(pool)).find(x=>x.delivery_id===source.delivery_id),target=(await roomStates(pool)).find(x=>x.sellable&&(x.stock_end||x.group_end)>=period.expiresOn);
 await pool.query("create function reject_assigned_event() returns trigger language plpgsql as $$begin raise exception 'SYNTHETIC_ROLLBACK'; end$$; create trigger reject_assigned_event before insert on assigned_stock_events for each row execute function reject_assigned_event()");
 await assert.rejects(call(await make(live.id,target.id)),/SYNTHETIC_ROLLBACK/);checks++;
 eq((await roomStates(pool,{roomId:live.id}))[0].delivery_id,source.delivery_id);eq((await roomStates(pool,{roomId:target.id}))[0].sellable,true);
 await pool.query('drop trigger reject_assigned_event on assigned_stock_events;drop function reject_assigned_event()');
 eq(await stats(),originalStats);
 // Manually linked generic account keeps assignment ID, paid period and owner.
 const p=catalog.products[0];p.plans[0]={label:'1 ay',months:1,price:5};
 await saveProductMessage(pool,security,catalog,{productId:p.id,message:'Synthetic instructions'});
 await saveReadyStock(pool,security,config.tokenSecret,catalog,'owner',{productId:p.id,index:0,planSignature:signature(p.plans[0]),requestId:id(),accounts:[{email:'generic-one@example.test',password:'Synthetic-one'},{email:'generic-two@example.test',password:'Synthetic-two'}]});
 // Both accounts are saved in one instant, so their stored order is arbitrary: name them by e-mail.
 const units=(await readyAccountList(pool,security,catalog)).filter(r=>r.productId===p.id).sort((x,y)=>x.email<y.email?-1:1);
 await manageReadyAccount(pool,security,catalog,'owner',{action:'bind',id:units[0].id,revision:0,userId:'a',paidUntil:day(20),planSignature:units[0].planSignature});
 const g=await call({kind:'account',id:units[0].id,action:'open'});
 const generic={kind:'account',id:units[0].id,action:'swap',targetId:units[1].id,requestId:id(),revision:g.revision,reason:'Synthetic generic swap',disposition:'review'};
 await reject(call(generic));await call({...generic,targetEndsOn:day(80),targetExpiryConfirmed:true});
 eq((await readyAccountList(pool,security,catalog)).find(r=>r.id===units[1].id).paidUntil,day(20));
 const history=withLegacyHistory(pool,'a',{codes:async()=>[],owned:async()=>null,deliveries:async()=>[],page:async()=>[],byCode:async()=>null});
 const genericOrder=(await history.page())[0];const genericView=createAccountOrders({security,store:f.store,resolve:async()=>({userId:'a',codes:history.codes})});
 eq((await genericView.codes({},genericOrder.id)).email,'generic-two@example.test');
 const next=await call({kind:'account',id:units[1].id,action:'open'});await call({kind:'account',id:units[1].id,action:'save',requestId:id(),revision:next.revision,email:'generic-corrected@example.test',password:'Synthetic-corrected-generic',message:'Updated synthetic instructions',reason:'Synthetic account correction'});
 eq((await genericView.codes({},genericOrder.id)).email,'generic-corrected@example.test');
 // Imported historical subscriptions retain their original logical ID/date.
 const legacyStock=await batch('legacy-fixture@example.test',2);
 await assignLegacyRoom(pool,security,catalog,{id:legacyStock[0].id,action:'confirm',userId:'a',paidUntil:day(40)});
 const legacy=(await roomStates(pool,{roomId:legacyStock[0].id}))[0],legacyId=legacy.legacy_assignment_id;
 const beforeLegacy=(await pool.query('select created_at,paid_until from netflix_room_legacy where id=$1',[legacyId])).rows[0];
 await call(await make(legacy.id,legacyStock[1].id));
 const legacyAfter=(await pool.query('select room_id,created_at,paid_until from netflix_room_legacy where id=$1',[legacyId])).rows[0];eq(legacyAfter.room_id,legacyStock[1].id);eq(legacyAfter.created_at,beforeLegacy.created_at);eq(legacyAfter.paid_until,beforeLegacy.paid_until);
 const legacyApi=createAccountOrders({security,store:f.store,resolve:async()=>({userId:'a',codes:history.codes})});eq((await legacyApi.codes({},legacyId)).netflixRoom.name,legacyStock[1].room_name);
 const audit=(await pool.query("select metadata from public.payment_audit_log where action like 'ready.assigned_%'")).rows;assert.ok(audit.length);assert.doesNotMatch(JSON.stringify(audit),/Synthetic-corrected|1234|9876|password|pin_cipher/i);checks++;
 console.log(JSON.stringify({passed:checks,isolated:true,noLiveWrites:true}));
}finally{await f.close();}
