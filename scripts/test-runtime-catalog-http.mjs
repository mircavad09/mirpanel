import assert from 'node:assert/strict';import {receiptFixture} from './receipt-gate-fixture.mjs';import {createPaymentSystem} from '../mirpanel-admin/payment-api.mjs';import {createRuntimeCatalog,gitBlob} from '../mirpanel-admin/runtime-catalog.mjs';import {createHomepageBannersRepository} from '../mirpanel-admin/homepage-banners-repository.mjs';
let time=100000,mode='ok',reads=0;
const catalog={products:[{id:'canva',title:'Canva Premium',active:true,seoSlug:'canva-premium',confirmationModal:{enabled:true,description:'Published rules'},plans:[{label:'1 ay',price:2.99}]}]},source=JSON.stringify(catalog),file={source,sha:gitBlob(source)};
const cache=createRuntimeCatalog({bootstrap:file,extract:JSON.parse,now:()=>time,fetchCurrent:async()=>{reads++;if(mode==='401')throw Object.assign(Error('Bad credentials'),{upstreamStatus:401});if(mode==='timeout')throw Object.assign(Error('Timeout'),{name:'TimeoutError'});return file;}});await cache.start();await cache.refresh();const loadCatalog=async()=>JSON.parse((await cache.read()).source);
const fixture=await receiptFixture({createSystem:o=>createPaymentSystem({...o,loadCatalog,loadCheckoutCatalog:async()=>JSON.parse((await cache.read({fresh:true})).source),shopContext:async()=>{throw Error('No test financial context');}})});
const row={id:'00000000-0000-4000-8000-000000000001',active:true,legacy_image:'assets/logo.png',title:'Sınaq banneri',options:{linkType:'product',productId:'canva',placement:'main'}};
const client={from:table=>{const q={select:()=>q,eq:()=>q,order:()=>q,single:async()=>({data:{initialized:true}}),then:resolve=>Promise.resolve({data:table==='homepage_banners'?[row]:[]}).then(resolve)};return q;}};
const banners=createHomepageBannersRepository(client,{loadCatalog,now:()=>time});let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 for(const stage of ['ok','401','timeout','recovered']){
  if(stage==='401'){time+=30000;mode='401';await assert.rejects(cache.refresh());}
  if(stage==='timeout'){time+=300001;mode='timeout';await assert.rejects(cache.refresh());}
  if(stage==='recovered'){time+=10000;mode='ok';await cache.refresh();}
  const inventory=await fetch(fixture.origin+'/api/payments/inventory');eq(inventory.status,200);eq((await inventory.json()).products[0].productId,'canva');
  const terms=await fetch(fixture.origin+'/api/payments/shop/terms?productId=canva&planIndex=0');eq(terms.status,200);eq((await terms.json()).items[0].terms,'Published rules');
  const list=await banners.list();eq(list.banners.length,1);eq(list.banners[0].url,'/mehsul/canva-premium');
  eq(cache.status().checkoutReady,stage==='ok'||stage==='recovered');
 }
 eq(fixture.state.orderCalls,0);eq(fixture.state.reservationCalls,0);eq(fixture.state.uploadCalls,0);
 console.log(JSON.stringify({checks,apiInventoryAndTerms:true,realBannerRepository:true,github401TimeoutRecovery:true,realFinancialWrites:0}));
}finally{cache.stop();await new Promise(r=>fixture.server.close(r));}
