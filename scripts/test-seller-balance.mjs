import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire,registerHooks} from 'node:module';
import {createSellerBalance,encodeSellerReceipt} from '../mirpanel-admin/team/seller-balance.mjs';
import {createSellerFinance} from '../mirpanel-admin/team/seller-finance.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';
import {createSellerNotifications} from '../mirpanel-admin/team/seller-notifications.mjs';
import {recordCompletedSellerSale} from '../mirpanel-admin/team/seller-sale-hook.mjs';
import {withDatabaseTransaction} from '../mirpanel-admin/database-pool.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
registerHooks({load(url,context,next){
 const entry=next(url,context);
 return url.endsWith('/community/owner-auth.mjs')?{...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")}:entry;
}});
const {shopFixture}=await import('./shop-test-fixture.mjs');
const sharp=createRequire(import.meta.url)('../receipt-worker/node_modules/sharp');
const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config});
try{
 const {pool,db,id,catalog,shop}=f,security=createPaymentSecurity(config),owner={role:'owner',login:'owner'},store=createTeamStore(async()=>pool);
 for(const n of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])
  await db.exec(db.read('mirpanel-admin/community/'+n+'.sql'));
 const make=(login,role='seller',gmail=null)=>store.create(owner,{login,role,password:'Test-Pass-123',gmail,products:['netflix','spotify','ordinary']});
 const a=await make('fixture-seller','seller','numune@example.com'),other=await make('fixture-other');await make('fixture-staff','staff');
 const v2=createTeamV2(async()=>pool);
 await v2.saveProfile({id:a.id,role:'seller'},{firstName:'Sample',lastName:'Seller'});
 const avatar=await sharp({create:{width:12,height:12,channels:3,background:'#ffd84d'}}).png().toBuffer();
 await pool.query('update mirpanel_community.team_profiles set avatar=$2 where account_id=$1',[a.id,avatar]);
 const mail=[],enqueues=[];
 const worker=createSellerNotifications({pool,send:async(kind,m)=>{mail.push({kind,m});return {id:'synthetic'};},loadCatalog:async()=>catalog,readRegistry:async()=>({accounts:[]})});
 let start;
 const paused=new Promise(resolve=>{start=resolve;});
 const wallet=createSellerBalance({getPool:async()=>pool,enqueueTopUp:args=>{
  const queued=paused.then(async()=>{
   assert((await wallet.history(args.sellerId)).rows.some(r=>r.kind==='topup'),'ledger committed before enqueue');
   return worker.sendSellerBalanceTopUp(args);
  });
  enqueues.push(queued);return queued;
 }});
 function res(){return {headers:{},setHeader(k,v){this.headers[k]=v;},end(x){this.data=x;}};}
 const http=createTeamHttp({store,sellerBalance:wallet,secret:'synthetic-session-secret',json:(res,status,data,headers)=>{Object.assign(res.headers,headers);res.status=status;res.data=data;},
  sameOrigin:()=>true,isOwnerSession:req=>req.owner===true,ownerMutation:(req,r)=>{if(req.headers['x-csrf-token']==='fixture')return true;r.status=403;return false;},
  readRawBody:async req=>Buffer.from(JSON.stringify(req.data??{}))});
 async function call(method,url,{data,headers={},owner=false}={}){
  const r=res();await http.handle({method,url,data,headers,owner},r,new URL(url,'http://fixture').pathname);return r;
 }
 const ownerPath='/api/admin/team/seller-balance',sellerPath='/api/team/seller-balance';
 const ownerOptions={owner:true,headers:{'x-csrf-token':'fixture'}};
 const image=await sharp({create:{width:1840,height:1120,channels:3,background:'#ffd84d'}}).withMetadata({orientation:6}).jpeg().toBuffer();
 assert((await sharp(image).metadata()).exif);
 const input={amount:'100.00',requestId:id(),note:'Synthetic receipt',mime:'image/jpeg',receipt:image.toString('base64')};
 const topup=(data,seller=a)=>call('POST',ownerPath+'/topup?sellerId='+seller.id,{...ownerOptions,data});
 const result=await Promise.all([topup(input),topup(input)]);
 assert(result.every(r=>r.status===200));assert.equal(result.filter(r=>r.data.replayed).length,1);
 const ledger=(await wallet.history(a.id)).rows;
 assert.equal(ledger.length,1);assert.equal(ledger[0].balance_after_cents,'10000');
 assert.equal(mail.length,0);assert.equal(enqueues.length,1,'duplicate must not enqueue a second notification');
 start();await Promise.all(enqueues);
 const {rows:queued}=await pool.query("select status,payload from mirpanel_community.seller_notifications where seller_id=$1 and kind='balance'",[a.id]);
 assert.equal(queued.length,1);assert.equal(queued[0].status,'queued');assert.equal(queued[0].payload.newBalance,'100.00');
 await worker.dispatch();
 assert.equal(mail.length,1);assert.equal(mail[0].m.user.email,'numune@example.com');
 assert.deepEqual(mail[0].m.attachments.map(x=>x.content_id),['seller-avatar','seller-receipt']);
 for(const content of [/Hi, Sample Seller/,/Added: \+\$100\.00/,/cid:seller-receipt/,/View my balance/])assert.match(mail[0].m.htmlBody,content);
 assert.equal((await pool.query("select count(*)::int n from mirpanel_community.team_audit_log where action='seller.balance_topup'")).rows[0].n,1);
 console.log('T1/T2 PASS: one credited row, one audit, one attached email to seller, concurrent retry idempotent');
 const login=async login=>({cookie:(await call('POST','/api/team/login',{data:{login,password:'Test-Pass-123'}})).headers['Set-Cookie'].split(';')[0]});
 const staff=await login('fixture-staff'),supplier=await login('fixture-seller'),otherSeller=await login('fixture-other');
 for(const headers of [staff,supplier]){
  assert.equal((await call('POST',sellerPath+'/topup?sellerId='+a.id,{data:input,headers})).status,403);
  assert.equal((await call('POST',ownerPath+'/topup?sellerId='+a.id,{data:input,headers})).status,403);
 }
 assert.equal((await call('POST',ownerPath+'/topup?sellerId='+a.id,{data:input,owner:true})).status,403);
 const receiptRoute='/receipt/'+ledger[0].id;
 assert.equal((await call('GET',sellerPath+receiptRoute,{headers:otherSeller})).status,403);
 const ownReceipt=await call('GET',sellerPath+receiptRoute,{headers:supplier});
 assert.equal(ownReceipt.headers['Cache-Control'],'private, no-store');
 assert(Buffer.isBuffer(ownReceipt.data));assert(Buffer.isBuffer((await call('GET',ownerPath+receiptRoute,ownerOptions)).data));
 console.log('T3 PASS: owner+CSRF required; seller can only read their receipt');
 const metadata=await sharp(ownReceipt.data).metadata();
 assert.equal(metadata.exif,undefined);assert.equal(metadata.format,'webp');assert.equal(Math.max(metadata.width,metadata.height),1600);
 for(const payload of [Buffer.alloc(6*1024*1024).toString('base64'),Buffer.from('MZ executable').toString('base64')])await assert.rejects(encodeSellerReceipt(payload,'image/jpeg'),e=>[400,413].includes(e.status));
 await assert.rejects(encodeSellerReceipt(input.receipt,'image/png'),{status:400});
 console.log('T9 PASS: oversized, executable and mismatched MIME rejected; EXIF removed');
 const spotify={id:'spotify',title:'Spotify',plans:[{label:'1 ay',months:1,price:6}]},netflix={id:'netflix',title:'Netflix',stockEnabled:true,plans:[{label:'1 ay',months:1,price:8}]};
 catalog.products.push(spotify,netflix);
 const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,fetchRates:async()=>Response.json({})});
 const seller={role:'seller',id:a.id};
 for(const [p,price] of [[spotify,2.28],[netflix,3]])await finance.save(owner,a.id,{items:[{productId:p.id,signature:signature(p.plans[0]),sellUsd:price}]});
 await saveProductMessage(pool,security,catalog,{productId:'spotify',message:'Synthetic activation'});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 const buyer={user:'a'},key='a'.repeat(64);
 async function buy(productId){
  const items=[{productId,planIndex:0,quantity:1}],q=await shop.quote(buyer,items,key);
  const draft=productId==='spotify'?await shop.saveDraft(buyer,key,{id:id(),productId,planIndex:0,values:{email:'numune@example.com',password:'Test-Pass-123'},termsVersion:q.items[0].termsVersion}):null;
  return (await shop.checkout(buyer,key,{requestId:id(),mode:'wallet',items:[{...items[0],termsVersion:q.items[0].termsVersion,...(draft?{draftId:draft.draftId}:{})}],consentAccepted:true})).orderId;
 }
 const orderId=await buy('spotify');
 const delivery={requestId:id(),line:0,quantity:1,message:'Synthetic activation'};
 const beforeDelivery=Number((await wallet.history(a.id)).balance);
 const delivered=await finance.deliver(seller,orderId,delivery);
 assert.equal(delivered.status,'completed');assert.equal(delivered.deliveryCreditCents,228);
 assert.equal(Number((await wallet.history(a.id)).balance),beforeDelivery+228);
 assert.equal((await finance.deliver(seller,orderId,delivery)).replayed,true);
 await assert.rejects(finance.deliver({role:'seller',id:other.id},orderId,{...delivery,requestId:id()}),{status:403});
 async function hook(orderId){await withDatabaseTransaction(pool,async c=>{
  const order=(await c.query('select * from public.payment_orders where id=$1',[orderId])).rows[0];
  const records=(await c.query('select * from customer_order_deliveries where order_id=$1',[orderId])).rows;
  await recordCompletedSellerSale(c,order,records,catalog);
 });}
 await hook(orderId);
 const movements=async order=>(await pool.query('select kind,amount_cents,quantity,description from mirpanel_community.seller_balance_ledger where order_id=$1',[order])).rows;
 assert.deepEqual((await movements(orderId)).map(r=>[r.kind,r.amount_cents]),[['order','228']]);
 console.log('T4 PASS: real seller delivery credits $2.28 and replay is a no-op');
 const group=await finance.stock(seller,{productId:'netflix',index:0,planSignature:signature(netflix.plans[0]),netflixRoomCards:Array.from({length:5},(_,i)=>({requestId:id(),email:'numune@example.com',password:'Test-Pass-123',name:String(i+1),pin:'0001'}))});
 const netflixOrder=await buy('ordinary');
 await withDatabaseTransaction(pool,async c=>{
  await c.query("update public.payment_orders set product_id='netflix',product_title='Netflix',plan_name='1 ay',quantity=5,checkout_snapshot='{}' where id=$1",[netflixOrder]);
  for(const unit of group.netflixBatch.roomIds){
   const delivery=id();await c.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,$3,'owner')",[delivery,netflixOrder,security.encryptSecret('{}')]);
   await c.query('update netflix_room_units set delivery_id=$2 where id=$1',[unit,delivery]);
  }
 });
 await hook(netflixOrder);await hook(netflixOrder);
 assert.deepEqual(await movements(netflixOrder),[{kind:'netflix',amount_cents:'-1500',quantity:5,description:'5 otaq satıldı · 5 × $3.00'}]);
 console.log('T5 PASS: five Netflix rooms from one group debit once');
 const logs=[],warn=console.warn;console.warn=(...v)=>logs.push(v[0]);
 try{
  const free=await buy('spotify');
  await finance.deliver({role:'seller',id:other.id},free,{requestId:id(),line:0,quantity:1,message:'Synthetic activation'});
  assert.equal((await movements(free)).length,0);
  assert(logs.includes('SELLER_PRICE_MISSING'));
 }finally{console.warn=warn;}
 console.log('T6 PASS: delivered without seller price; unchanged balance and safe log marker');
 await Promise.all(Array.from({length:20},()=>topup({...input,requestId:id(),amount:'1.00',email:false},other)));
 const parallel=(await wallet.history(other.id)).rows;
 assert.deepEqual(parallel.map(x=>Number(x.balance_after_cents)),Array.from({length:20},(_,i)=>(20-i)*100));
 console.log('T7 PASS: twenty concurrent operations preserve sequential balances');
 await pool.query("update owner_identity set verified_email='numune@example.com' where id=true");
 await pool.query("update team_accounts set gmail='numune@example.com' where id=$1",[other.id]);
 const beforeMail=mail.length;
 assert.equal((await topup({...input,requestId:id(),amount:'1.00'},other)).status,200);
 await Promise.all(enqueues);await worker.dispatch();
 const blocked=(await pool.query("select status,reason from mirpanel_community.seller_notifications where seller_id=$1 and kind='balance'",[other.id])).rows;
 assert.deepEqual(blocked,[{status:'skipped',reason:'OWNER_ADDRESS'}]);assert.equal(mail.length,beforeMail);
 assert.equal((await wallet.history(other.id)).balance,'2100');
 console.log('T10 PASS: exactly one queued balance row for the retry pair; existing OWNER_ADDRESS prevents mail after a committed credit');
}finally{await f.close();}
