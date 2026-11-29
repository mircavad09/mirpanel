import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {supportCustomer,supportStaff,ensurePrivateSupport} from '../mirpanel-admin/community/private-support.mjs';
const f=await shopFixture(),{pool}=f,identity={userId:'a',guestHash:null},other={userId:'b',guestHash:null};
try{
 const guest={userId:null,guestHash:'a'.repeat(64)};await assert.rejects(()=>supportCustomer(pool,guest,'product-request',{clientId:randomUUID(),productName:'Adobe Photoshop'}),{status:401});
 const existing=await supportCustomer(pool,identity,'start'),before=await supportStaff(pool,'owner','summary');
 const input={clientId:randomUUID(),productName:'Adobe Photoshop',note:'2027 versiyası · aylıq paket'};
 const results=await Promise.all(Array.from({length:5},()=>supportCustomer(pool,identity,'product-request',input)));
 assert(results.every(r=>r.thread.id===existing.thread.id&&r.acceptedClientId===input.clientId));assert.equal(results.filter(r=>!r.replayed).length,1);
 const req=(await pool.query('select * from support_product_requests where user_id=$1',['a'])).rows;assert.equal(req.length,1);assert.equal(req[0].kind,'product_request');assert.equal(req[0].product_name,input.productName);assert.equal(req[0].note,input.note);
 const customer=(await supportCustomer(pool,identity,'session')).messages.filter(m=>m.sender==='customer');assert.equal(customer.length,1);assert.equal(customer[0].body,'Məhsul sorğusu\nMəhsul: Adobe Photoshop\nQeyd: '+input.note);assert.equal(customer[0].read,false);
 const admin=await supportStaff(pool,'owner','summary',{}, {after:before.event_seq});assert(admin.events.some(e=>e.id===req[0].message_id));assert(Number(admin.unread)>Number(before.unread));
 await supportCustomer(pool,identity,'read',{threadId:existing.thread.id,seq:customer[0].seq});assert.equal((await supportStaff(pool,'owner','summary')).unread,admin.unread);
 await assert.rejects(()=>supportCustomer(pool,other,'thread',{}, {id:existing.thread.id}),{status:404});
 await assert.rejects(()=>supportCustomer(pool,identity,'product-request',{...input,note:'Başqa'}),{status:409});
 await supportStaff(pool,'owner','claim',{threadId:existing.thread.id,requestId:randomUUID()});await supportStaff(pool,'owner','close',{threadId:existing.thread.id,requestId:randomUUID()});
 await ensurePrivateSupport(pool);const replay=await supportCustomer(pool,identity,'product-request',input);assert(replay.replayed);assert.equal(replay.thread.id,existing.thread.id);assert.equal((await pool.query('select count(*)::int n from support_product_requests')).rows[0].n,1);
 const next=await supportCustomer(pool,identity,'product-request',{clientId:randomUUID(),productName:'Figma'});assert.notEqual(next.thread.id,existing.thread.id);assert(!next.messages.find(m=>m.sender==='customer').body.includes('Qeyd:'));
 await assert.rejects(()=>supportCustomer(pool,identity,'product-request',{clientId:randomUUID(),productName:'  '}),{status:400});
 await assert.rejects(()=>supportCustomer(pool,identity,'product-request',{clientId:randomUUID(),productName:'X',note:'a'.repeat(1001)}),{status:400});
 const acl=(await pool.query("select not has_table_privilege('anon','mirpanel_community.support_product_requests','select') and not has_table_privilege('authenticated','mirpanel_community.support_product_requests','select') ok")).rows[0].ok;assert(acl);
 assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,0);assert.equal((await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,0);
 console.log(JSON.stringify({structured:true,existingPrivateThread:true,parallelFiveOneMessage:true,adminUnread:true,notificationEvent:true,customerOpeningNotStaffRead:true,restartAndClosedReplay:true,wrongUserDenied:true,guestLoginRequired:true,validation:true,noFinancialWrites:true,realCustomerMessages:0}));
}finally{await f.close();}
