import assert from 'node:assert/strict';
import {createEpinbyStock} from '../mirpanel-admin/epinby-stock.mjs';import {epinbyPlan} from '../epinby-product.mjs';import {packageDeliveryText} from '../ready-delivery.mjs';
const binding=(id,g,c)=>({id:'epinby_'+id,price:1,active:true,supplier:{provider:'epinby',productId:id,type:'VOUCHER',gameId:g,categoryId:c,fields:[]}});
const products=Array.from({length:5},(_,i)=>({id:'sample_'+i,active:true,plans:[binding(100+i,12,150+i)]}));
const catalog={products},before=JSON.stringify(catalog),saved=new Map();let time=100000,version=1,mode='ok',calls=[],active=0,maxActive=0,finite=41;
const cache={async load(v){return [...saved].filter(([,r])=>r.version===v).map(([scope,r])=>({scope,checked_at:new Date(r.at).toISOString(),products:structuredClone(r.products)}));},async save(scope,v,at,items){assert.ok(items.every(x=>x.price===undefined));saved.set(scope,{version:v,at,products:structuredClone(items)});}};
const transport=async input=>{assert.equal(input.path,'/api/v1/products');assert(!input.body);calls.push(input.query.category_id);active++;maxActive=Math.max(maxActive,active);try{
 if(mode==='timeout')return await new Promise(()=>{});
 if(mode==='rate')throw Object.assign(Error('limited'),{supplierStatus:429,retryAfterMs:120000});
 if(mode==='error')throw Error('offline');
 await new Promise(r=>setTimeout(r,5));
 const i=input.query.category_id-150,p={id:100+i,type:'VOUCHER',fields:[],game_id:12,category_id:input.query.category_id,stock_status:finite===null?'INFINITE':'FINITE',stock_count:finite,price:'PRIVATE_COST'};
 if(mode==='mismatch')p.type='TOPUP';
 return {success:true,data:[p],meta:{current_page:1,last_page:1,total:1}};
 }finally{active--;}};
const create=()=>createEpinbyStock({pool:async()=>({query:async()=>({rows:[{credential_version:version,last_status:'confirmed',api_key_cipher:'cipher'}]})}),security:{decryptSecret:()=> 'secret'},catalog:async()=>catalog,transport,cache,now:()=>time,pause:async()=>{},requestTimeoutMs:25});
const state=(sync,i=0)=>sync.report(catalog).items.find(x=>x.productId==='sample_'+i);
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
const one=create();await one.refresh();eq(calls.length,5);eq(saved.size,5);eq(state(one).count,41);eq(maxActive,1);
const restarted=create();const previous=calls.length;await restarted.hydrate();eq(state(restarted).count,41);await restarted.refresh();eq(calls.length,previous);
// Every client shares one refresh; no local decrement on sale invalidation.
time+=60001;finite=40;await Promise.all(Array.from({length:20},()=>restarted.refresh({items:[{productId:'sample_0',planIndex:0}]})));eq(calls.length,previous+1);eq(state(restarted).count,40);eq(state(restarted,1).count,41);
restarted.invalidate(100);eq(state(restarted).count,40);time+=5001;await restarted.refresh({items:[{productId:'sample_0',planIndex:0}]});eq(state(restarted).count,40);
for(const count of [0,57,null]){time+=60001;finite=count;await restarted.refresh({items:[{productId:'sample_0',planIndex:0}]});eq(state(restarted).count,count);eq(state(restarted).status,count===0?'out':'available');}
time+=90001;eq(state(restarted).status,'unknown');eq(state(restarted).count,null);
mode='rate';await restarted.refresh({items:[{productId:'sample_0',planIndex:0}]});const limited=calls.length;await restarted.refresh();eq(calls.length,limited);time+=119999;await restarted.refresh();eq(calls.length,limited);time+=2;mode='ok';await restarted.refresh();eq(state(restarted).status,'available');
time+=60001;mode='timeout';const start=Date.now();await restarted.refresh({items:[{productId:'sample_0',planIndex:0}]});assert(Date.now()-start<250);checks++;eq(state(restarted).status,'unknown');
time+=300001;mode='mismatch';await restarted.refresh({items:[{productId:'sample_0',planIndex:0}]});eq(state(restarted).reason,'mapping_mismatch');
time+=60001;mode='ok';version=2;await restarted.hydrate();eq(state(restarted).status,'unknown');await restarted.refresh();eq(state(restarted).status,'available');
const product=products[0];eq(packageDeliveryText(product,0,null,{unavailable:true}),'⚡ Avtomatik təhvil');eq(packageDeliveryText(product,0,{supplierStock:{status:'unknown',reason:'connection'}},{unavailable:true}),'⚡ Avtomatik təhvil');
eq(packageDeliveryText(product,0,{supplierStock:{status:'unknown',reason:'mapping_mismatch'}}),'Təhvil növü yenidən yoxlanmalıdır');
eq(JSON.stringify(catalog),before);eq(epinbyPlan(product,product.plans[0]).productId,100);
one.stop();restarted.stop();console.log(JSON.stringify({passed:checks,persistentRestart:true,coalesced20Clients:true,noOrders:true}));
