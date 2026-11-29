import assert from 'node:assert/strict';import {createProductSalesRepository} from '../mirpanel-admin/product-sales-repository.mjs';
for(const delivered of [765,0,null,undefined,-1,'765']){
const client={rpc:async name=>({data:name==='product_sales_revision'?1:{initializedAt:'2026-10-14',baselines:[{product_id:'capcut',count:1871}],real:[{product_id:'capcut',count:529}],realTotal:4291,verifiedDeliveredUnits:delivered}})};
const repo=createProductSalesRepository(client,{loadCatalog:async()=>({products:[{id:'capcut',active:true}]})});const value=await repo.publicProduct('capcut');assert.equal(value.productTotal,2400);assert.equal(value.siteTotal,6162);assert.equal(value.completedTotal,4291);assert.equal(value.verifiedDeliveredUnits,Number.isSafeInteger(delivered)&&delivered>=0?delivered:null);
}console.log('PASS: delivery unit projection, known zero, missing/invalid values, existing counters preserved');
