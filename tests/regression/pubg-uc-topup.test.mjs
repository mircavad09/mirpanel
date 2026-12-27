import {generateProductPageFiles,generateSitemap,generateLlmsTxt} from '../../mirpanel-admin/product-pages.mjs';
import test from 'node:test';
import {assertPubgUcPrice,buildPubgUc,readPubgCatalog} from '../../mirpanel-admin/pubg-uc-catalog.mjs';
import assert from 'node:assert/strict';
import {validateEpinbyDetails} from '../../mirpanel-admin/community/public/checkout-fields.js';
import {gameTopupTerms} from '../../mirpanel-admin/game-topup-terms.mjs';

const productId='pubg_mobile_uc_topup';
const fields=[{key:'player_id',label:'Oyunçu ID',required:true,maxLength:400}];

test('PU-1 requires a numeric player ID, keeps leading zeroes and never assumes a game-specific length',()=>{
 for(const value of ['', 'a123', '12 34','12.3','１２３'])assert.throws(()=>validateEpinbyDetails(fields,{player_id:value},productId),/Oyunçu ID/);
 for(const value of ['7','0001042','0123456789012345'])assert.deepEqual(validateEpinbyDetails(fields,{player_id:value},productId),{player_id:value});
 assert.deepEqual(validateEpinbyDetails(fields,{player_id:'A123'},'pubg_mobile_prime'),{player_id:'A123'});
});

test('PU-1 terms identify the purchased credit as UC',()=>{
 const terms=gameTopupTerms({id:productId,title:'PUBG Mobile UC (ID ilə yükləmə)'},fields);
 assert.match(terms.warning,/^UC /);
 assert(terms.rules.some(rule=>rule.includes('UC geri qaytarılmır')));
 assert.match(gameTopupTerms({id:'pubg_mobile_prime'},fields).warning,/^Seçilmiş paket /);
});

const ucAmounts=[10,30,60,120,180,325,385,660,720,985,1320,1800,1920,2460,3850,5650,8100];
const voucher={id:'pubg_mobile',category:'games',order:33,plans:[
 {id:'voucher-1800',label:'PUBG Mobile 1800 UC',price:39.99,supplier:{type:'VOUCHER'}},
 {id:'voucher-3850',label:'PUBG Mobile 3850 UC',price:81.92,supplier:{type:'VOUCHER'}}
]};
const rows=()=>new Map(ucAmounts.map((uc,index)=>{
 const id=8065+index,out=[985,3850,5650,8100].includes(uc);
 return [id,{id,name:uc+' UC',type:'TOPUP',gameId:4,categoryId:401,fields,currency:'USD',
  price:String([13,17,20,23,29,45.60,65,85][index-9]??0.1),stockStatus:out?'OUT_OF_STOCK':'INFINITE',
  stockCount:out?0:null,supportsPlayerValidation:index===0?true:null}];
}));

test('PU-1 imports all 17 verified packs without changing vouchers and keeps empty stock dynamic',()=>{
 const previous=structuredClone(voucher);
 const {product,summary}=buildPubgUc([voucher],rows());
 assert.deepEqual(voucher,previous);
 assert.deepEqual(summary.map(row=>row.uc),ucAmounts);
 assert.deepEqual(summary.slice(0,9).map(row=>row.price),[.45,1.09,1.77,3.49,5.19,8.52,10.19,16.81,18.49]);
 assert.deepEqual(product.plans.map(plan=>plan.id),ucAmounts.map((_,i)=>'epinby_'+(8065+i)));
 assert.equal(summary[0].supportsPlayerValidation,true);
 assert.equal(summary[1].supportsPlayerValidation,null);
 assert.equal(summary[11].price,39.99);
 assert.equal(summary[14].price,85.29);
 assert.equal(summary[9].stockCount,0);
 assert.equal(product.plans[9].active,true);
 assert(!JSON.stringify(product).includes('"cost"'));
});

test('PU-1 rejects cross-category and duplicate catalog results and prices below the execution floor',async()=>{
 const live=rows(),row=live.get(8065);
 live.set(row.id,{...row,categoryId:32});
 assert.throws(()=>buildPubgUc([voucher],live),/8065/);
 const catalog=async({page})=>({connection:{lastStatus:'confirmed'},meta:{page,lastPage:2,total:2},products:[row]});
 await assert.rejects(readPubgCatalog(catalog,401),/SKU/);
 assert.doesNotThrow(()=>assertPubgUcPrice({price:'1.00',currency:'USD'},'USD',181));
 assert.throws(()=>assertPubgUcPrice({price:'1.00',currency:'USD'},'USD',180),{code:'EPINBY_QUOTE_UNAVAILABLE'});
});

test('PU-1 trims a larger pack only when it costs more than a bundle and hides it when margin cannot hold',()=>{
 const live=rows();
 live.get(8074).price='14';
 live.get(8075).price='100';
 const {summary,product}=buildPubgUc([voucher],live);
 assert.equal(summary[9].price,25.32);
 assert.equal(product.plans[10].active,false);
 assert(summary[10].reason);
});

test('PU-1 generates distinct SEO entries and reciprocal links to the existing voucher',()=>{
 const {product}=buildPubgUc([voucher],rows());
 const products=[{...voucher,title:'PUBG Mobile UC Kodu',seoSlug:'pubg-mobile'},product];
 const files=generateProductPageFiles(products);
 const topup=files.get('mehsul/pubg-mobile-uc-id.page');
 assert.match(topup,/href="\/mehsul\/pubg-mobile">UC kodu almaq istəyirsiniz/);
 assert.match(topup,/"@type":"Product"/);
 assert.match(topup,/UC birbaşa yazdığınız oyunçu ID-sinə yüklənir/);
 assert.match(files.get('mehsul/pubg-mobile.page'),/href="\/mehsul\/pubg-mobile-uc-id">ID-yə birbaşa yükləmə/);
 assert.match(generateSitemap(products),/https:\/\/mirpanel\.com\/mehsul\/pubg-mobile-uc-id/);
 assert.match(generateLlmsTxt(products),/https:\/\/mirpanel\.com\/mehsul\/pubg-mobile-uc-id/);
});
