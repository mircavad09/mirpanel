import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {EventEmitter} from 'node:events';
import fs from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {createSellerFinance} from '../mirpanel-admin/team/seller-finance.mjs';
import {adminUnifiedDelivery,customerStatus,deliveryRecords,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';

const test=process.argv[2];assert.match(test,/^T[1-6]$/);
const email='numune@example.com',password='Test-Pass-123',message='Sintetik hazır mesaj 💛\n\n  Sətir 2.\r\nSətir 3.';
process.env.MIRPANEL_CART_V2_TEST='1';
const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,db,shop,id,catalog}=f;
const security=createPaymentSecurity(config),getPool=async()=>pool,store=createTeamStore(getPool);
const plan={label:'Your own account · 1 month',months:1,price:6},product=test==='T6'?'netflix':'spotify';
const owner={role:'owner',login:'owner'},pg='mirpanel_community.';
let wakes=0,secondaryIncomplete='';
const finance=createSellerFinance({getPool,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,onDelivered:()=>{wakes++;},
 fetchRates:async()=>Response.json({result:'success',base_code:'USD',rates:{INR:80,PKR:280}})});
const row=async key=>(await pool.query('select * from public.payment_orders where id=$1',[key])).rows[0];
const json=(res,status,value,headers={})=>{res.statusCode=status;res.value=JSON.parse(JSON.stringify(value));Object.assign(res.headers,headers);};
const http=createTeamHttp({store,finance,secure:false,json,secret:'synthetic-local-session-secret',readRawBody:async req=>req.payload,
 sameOrigin:()=>true,safeEqual:(a,b)=>a===b,isOwnerSession:async req=>req.headers.cookie==='fixture-owner=1',ownerMutation:()=>true,
 getOrder:async key=>{const o=await row(key);return key===secondaryIncomplete?{...o,checkout_snapshot:{}}:o;}});
const pathFor=key=>'/api/admin/payment-orders/'+key+'/delivery';
const payload=()=>({requestId:id(),line:0,quantity:1});
async function request(path,s={},body){
 const req={url:path,method:body===undefined?'GET':'POST',headers:{cookie:s.cookie,'x-csrf-token':s.csrf},payload:Buffer.from(JSON.stringify(body??{}))};
 const res=new EventEmitter();res.headers={};res.statusCode=200;res.setHeader=(k,v)=>{res.headers[k]=v;};
 res.writeHead=(status,headers)=>{res.statusCode=status;Object.assign(res.headers,headers);};
 res.write=()=>true;
 res.end=v=>{if(v)res.value=JSON.parse(String(v));};
 if(!await http.handle(req,res,path.split('?')[0])){
  const gate=await http.gate(req,res,path);
  if(!gate?.handled){
   if(!gate?.session&&!await httpOwner(req))json(res,403,{error:'No session'});
   else {
    const key=path.split('/')[4];
    const result=await adminUnifiedDelivery(pool,security,owner.login,key,body??null,{productMessage:true,roomStockSecret:config.tokenSecret});
    res.writeHead(200,{});res.end(JSON.stringify(result));
   }
  }
 }
 return {status:res.statusCode,data:res.value,cookie:res.headers['Set-Cookie']?.split(';')[0]};
}
const httpOwner=async req=>req.headers.cookie==='fixture-owner=1';
async function login(login){
 const r=await request('/api/team/login',{}, {login,password});assert.equal(r.status,200);
 const me=await request('/api/team/me',{cookie:r.cookie});return {cookie:r.cookie,csrf:me.data.csrfToken};
}
async function checkout(productId){
 const buyer={user:'a'},basket='a'.repeat(64),line={productId:productId==='netflix'?'ordinary':productId,planIndex:0,quantity:1};
 const quote=await shop.quote(buyer,[line],basket),termsVersion=quote.items[0].termsVersion;
 const draft=productId==='spotify'?await shop.saveDraft(buyer,basket,{id:id(),productId:'spotify',planIndex:0,values:{email,password},termsVersion}):null;
 const {orderId}=await shop.checkout(buyer,basket,{requestId:id(),mode:'wallet',items:[{...line,termsVersion,...(draft?{draftId:draft.draftId}:{})}],consentAccepted:true});
 if(productId==='netflix')await pool.query("update public.payment_orders set product_id='netflix',product_title='Netflix Private',checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',checkout_snapshot->'items'->0 || jsonb_build_object('productId','netflix','title','Netflix Private','netflixPurchase',true,'signature',$2::text)) where id=$1",[orderId,signature(plan)]);
 return orderId;
}
async function customer(key){
 const records=await deliveryRecords(pool,[key]),delivery=(await ownerCodes(pool,'a',records[0].id))[0];
 return {status:customerStatus(await row(key),records),message:JSON.parse(security.decryptSecret(delivery.message_cipher)).message};
}
const jobCount=async key=>(await pool.query(`select count(*)::int n from ${pg}customer_order_mail m join ${pg}customer_order_deliveries d on d.id=m.delivery_id where d.order_id=$1 and m.event_key='delivery:'||d.id`,[key])).rows[0].n;
try{
 const migrations=['ready-stock-product-messages-migration'];
 if(test==='T6')migrations.push('ready-stock-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form');
 for(const name of migrations)await db.exec(db.read('mirpanel-admin/community/'+name+'.sql'));
 catalog.products.push({id:product,title:product==='netflix'?'Netflix Private':'Spotify Premium',stockEnabled:product==='netflix',plans:[plan]});
 const loginName='synthetic-'+product;
 const member=await store.create(owner,{login:loginName,password,role:'seller',products:[product]});
 await saveProductMessage(pool,security,catalog,{productId:product,message});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 const order=await checkout(product),seller=await login(loginName),ownerSession={cookie:'fixture-owner=1'};
 const send=(key=order,body=payload(),session=seller)=>request(pathFor(key),session,body);
 if(test==='T6')await finance.stock({role:'seller',id:member.id},{productId:product,index:0,planSignature:signature(plan),netflixRoomCards:[{requestId:id(),email,password,name:'1',pin:'0001'}]});
 if(test==='T1'){
  await store.create(owner,{login:'synthetic-staff',password,role:'staff'});const staff=await login('synthetic-staff');
  secondaryIncomplete=order;
  assert.equal((await request(pathFor(order),seller)).status,403);
  const r=await send();assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.status,'completed');
  secondaryIncomplete='';
  for(const s of [ownerSession,staff,seller])assert.equal((await request(pathFor(order),s)).data.status,'completed');
  assert.deepEqual(await customer(order),{status:'completed',message});
 }else if(test==='T2'){
  const listed=await request('/api/team/seller-orders?tab=pending',seller);
  assert.equal(listed.data.items.find(o=>o.id===order).lines[0].delivery.message,message);
  const r=await send(order,{...payload(),message:'Ignored client text'});assert.equal(r.status,200,JSON.stringify(r.data));
  assert.deepEqual(Buffer.from((await customer(order)).message),Buffer.from(message));
  for(const name of ['seller-order-account.mjs','seller-orders.mjs','seller-finance.mjs'])assert.doesNotMatch(await fs.readFile('mirpanel-admin/team/'+name,'utf8'),/sellerActivationMessage|Aktiv edildi —/);
 }else if(test==='T3'){
  const ownerOrder=await checkout(product);
  const preview=await request(pathFor(ownerOrder),ownerSession);
  assert.equal(preview.data.lines[0].message,message);
  const admin=await send(ownerOrder,{...payload(),mode:'credentials',email,password,message:preview.data.lines[0].message},ownerSession);
  assert.equal(admin.status,200);
  const r=await send();assert.equal(r.status,200,JSON.stringify(r.data));
  assert.deepEqual(await customer(ownerOrder),await customer(order));
  assert.equal(await jobCount(ownerOrder),1);assert.equal(await jobCount(order),1);assert.equal(wakes,1);
 }else if(test==='T4'){
  assert.equal((await send(order,payload(),{})).status,403);
  await store.update(owner,member.id,{products:['ordinary']});
  const wrong=await login(loginName);assert.equal((await send(order,payload(),wrong)).status,403);
  await store.update(owner,member.id,{products:[product]});
  const valid=await login(loginName),same=payload();
  const results=await Promise.all([send(order,same,valid),send(order,same,valid)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,403],JSON.stringify(results));
  assert.equal((await send(order,payload(),valid)).status,403);
  assert.equal(await jobCount(order),1);
  assert.equal((await pool.query(`select count(*)::int n from ${pg}seller_sales where target_id=$1 and status='active'`,[order])).rows[0].n,1);
 }else if(test==='T5'){
  const unchanged=['mirpanel-admin/public/unified-delivery-admin.js','mirpanel-admin/public/payment-admin.js','mirpanel-admin/community/order-delivery.mjs','mirpanel-admin/team/team-access.mjs'];
  for(const file of unchanged)assert.equal((await fs.readFile(file,'utf8')).replaceAll('\r\n','\n'),execFileSync('git',['show','df01d818:'+file],{encoding:'utf8'}).replaceAll('\r\n','\n'),file);
  const changed=execFileSync('git',['diff','--name-only','df01d818'],{encoding:'utf8'});
  assert.doesNotMatch(changed,/(?:payment|wallet|ledger|refund)[^\n]*\.(?:mjs|js|sql)/i);
  await store.create(owner,{login:'synthetic-staff',password,role:'staff'});
  const staff=await login('synthetic-staff');
  assert.equal((await request(pathFor(order),staff)).data.lines[0].message,message);
  assert.equal((await send(order,{...payload(),mode:'credentials',email,password,message},staff)).data.status,'completed');
  assert.deepEqual(await customer(order),{status:'completed',message});
 }else {
  const r=await send();assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.status,'completed');
  assert.deepEqual(await customer(order),{status:'completed',message});
  assert.equal((await pool.query(`select count(*)::int n from ${pg}netflix_room_units u join ${pg}customer_order_deliveries d on d.id=u.delivery_id where d.order_id=$1`,[order])).rows[0].n,1);
 }
 if(test!=='T6')assert.equal((await pool.query("select to_regclass('mirpanel_community.netflix_room_units') and_stock")).rows[0].and_stock,null);
 console.log(test+' PASS');
}finally{await f.close();}
