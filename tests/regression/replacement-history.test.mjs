import assert from 'node:assert/strict';
import test from 'node:test';
import {latestProblemDelivery,problemStockMail} from '../../mirpanel-admin/community/problem-stock.mjs';
const orderId='00000000-0000-4000-8000-000000000001',deliveryId='00000000-0000-4000-8000-000000000002',userId='fixture';
const security={decryptSecret:token=>token};
const first='00000000-0000-4000-8000-000000000003',second='00000000-0000-4000-8000-000000000004';
const row=(id,oldEmail,email,when)=>({id,created_at:when,cipher:JSON.stringify({id,orderId,deliveryId,userId,oldEmail,credentials:{email,password:'synthetic-new-secret'},reason:'Fixture',credentialAudit:{fields:{password:{previous:'synthetic-retired-secret'}}}})});
const events=[row(second,'middle@example.test','new@example.test','2026-12-18'),row(first,'first@example.test','middle@example.test','2026-12-17')];
const db={async query(sql,args){
 if(sql.includes('to_regclass'))return {rows:[{name:'problem_stock_deliveries'}]};
 assert.deepEqual(args.slice(0,3),[deliveryId,orderId,userId]);
 const rows=args[3]?events.filter(e=>e.id===args[3]):events;
 return {rows:sql.includes('limit 1')?rows.slice(0,1):rows};
}};
test('each authorized replacement retains every prior account, without retired credentials',async()=>{
 const latest=await latestProblemDelivery(db,security,deliveryId,orderId,userId);
 assert.equal(latest.credentials.email,'new@example.test');
 assert.deepEqual(latest.history?.map(x=>x.oldEmail),['middle@example.test','first@example.test']);
 assert(!JSON.stringify(latest.history).includes('synthetic-retired-secret'));
 const email=await problemStockMail(db,security,{owner_user_id:userId,email:'numune@example.com',order_code:'101',product_title:'Synthetic',line_index:0},{event_key:'replacement:problem:'+second,delivery_id:deliveryId,order_id:orderId},'https://example.test');
 assert.match(email.htmlBody,/<s>middle@example.test<\/s>/);
 assert(!email.htmlBody.includes('synthetic-retired-secret'));
});
