import assert from 'node:assert/strict';
import fs from 'node:fs';
import {extractAdminState} from '../mirpanel-admin/core.mjs';
import {epinbyPlan} from '../epinby-product.mjs';
import {termsInfo} from '../mirpanel-admin/cart-drafts.mjs';
import {createEpinbyOrders} from '../mirpanel-admin/epinby-orders.mjs';
import {epinbyProduct} from '../epinby-product.mjs';
import {validateEpinbyDetails} from '../mirpanel-admin/community/public/checkout-fields.js';
let checked=0;const actual=extractAdminState(fs.readFileSync('app.js','utf8'));
for(const product of actual.products)for(const [index,plan] of (product.plans||[]).entries()){
 const supplier=epinbyPlan(product,plan);if(!supplier)continue;
 const shown=termsInfo(product,plan,index).fields;
 assert.deepEqual(shown.map(f=>[f.key,f.label,f.required,f.type,f.options]),supplier.fields.map(f=>[f.key,f.label,f.required,f.type,f.options]));checked++;
 if(supplier.type==='VOUCHER')assert.equal(shown.length,0);
}
console.log('PASS all current catalog supplier forms:',checked,'packages');
const field={key:'player_id',label:'Player ID',required:true};
const make=(sku,fields=[field],type='TOPUP')=>({id:'group',title:'Arbitrary title',plans:[{id:'epinby_'+sku,supplier:epinbyProduct({provider:'epinby',productId:sku,type,gameId:8,categoryId:9,fields})}]});
const p=make(91), optional=make(92,[field,{key:'server_id',label:'Server ID',required:false}]);
let calls=0,catalog=0,mode='verified',release;
const db={query:async()=>({rows:[{last_status:'confirmed',api_key_cipher:'synthetic-cipher',credential_version:1}]})};
const service=createEpinbyOrders({security:{decryptSecret:()=> 'synthetic'},transport:async input=>{
 if(input.path.endsWith('/products')){catalog++;return {success:true,data:[91,92,93].map(id=>({id,game_id:8,category_id:9,type:'TOPUP',fields:id===92?[field,{key:'server_id',label:'Server ID',required:false}]:[field],supports_player_validation:id!==93})),meta:{current_page:1,last_page:1}};}
 assert(input.path.endsWith('/validate-player'));calls++;
 if(release)await new Promise(r=>release=r);
 if(mode==='network')throw Error('offline');
 if(mode==='subscription')throw {supplierCode:'SUBSCRIPTION_REQUIRED',supplierStatus:403};
 if(mode==='invalid')return {success:true,data:{found:false}};
 return {success:true,data:{player_id:input.body.player_id,player_name:'Synthetic player',nickname_verified:true}};
}});
const check=(product,values)=>service.check(db,product,product.plans[0],values);
await assert.rejects(check(p,{}),{status:400});
await assert.rejects(check(p,{player_id:'1',password:'secret'}),{status:400});
await assert.rejects(check(make(94,[],'VOUCHER'),{}),{status:400});
assert.deepEqual(validateEpinbyDetails(optional.plans[0].supplier.fields,{player_id:' 00123 '},'not-a-game'),{player_id:'00123'});
assert.equal((await check(optional,{player_id:'00123'})).state,'verified');
release=true;const first=check(p,{player_id:'000001'}),second=check(p,{player_id:'000001'});
while(typeof release!=='function')await new Promise(r=>setTimeout(r,5));
const count=calls;release();release=null;const results=await Promise.all([first,second]);assert.equal(calls,count);assert.equal(results[0].name,results[1].name);
await check(p,{player_id:'000002'});assert.equal(calls,count+1);
mode='network';assert.equal((await check(p,{player_id:'000003'})).state,'retry');
mode='verified';assert.equal((await check(p,{player_id:'000003'})).state,'verified');
mode='invalid';assert.equal((await check(p,{player_id:'000003'})).state,'invalid');
mode='subscription';const blocked=await check(p,{player_id:'000003'});assert.equal(blocked.state,'unavailable');assert.equal(blocked.name,undefined);assert.equal(blocked.allowCheckout,true);
const prior=calls;assert.equal((await check(make(93),{player_id:'000003'})).state,'unavailable');assert.equal(calls,prior);
assert(catalog>=3);
console.log('PASS supplier fields, required/optional, leading zeros, no extra credentials, voucher, coalescing, changed ID, retry recovery, invalid, inactive subscription, unsupported validation');
