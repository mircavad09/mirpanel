// Checkout balance: shared pool with a background limit and unverified e-mail balance read (synthetic data only).
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {databasePool,workerDatabasePool,closeDatabasePool,poolStats} from '../mirpanel-admin/database-pool.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id}=f,owner='a'.repeat(64);
const o=pool.options,url=`postgres://${o.user}@${o.host}:${o.port}/${o.database}`;
const env={COMMUNITY_DATABASE_URL:url,COMMUNITY_TEST:'true'};
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
try{
 // One pool of 6 per process (old + new server on a deploy: 12 of 15); a setting can lower it, never raise it.
 const web=databasePool(env,{log:{info(){},warn(){}}}),worker=workerDatabasePool(env,{log:{info(){},warn(){}}});
 assert.notEqual(web,worker);checks++;
 eq(web.options.max,6,'one pool of 6');eq(worker.options.max,2,'worker default 2');
 const sized={...env,PG_WEB_POOL_MAX:'20',PG_WORKER_POOL_MAX:'3'};
 eq(databasePool(sized).options.max,6);eq(workerDatabasePool(sized).options.max,3);await closeDatabasePool(sized);
 eq(databasePool(env)===web&&workerDatabasePool(env)===worker,true,'one pool of each per env');
 // Synthetic customers: 'a' verified with 5,99 ₼; 'u' (numune@example.com) not verified with 5,99 ₼.
 await pool.query(`insert into "user"(id,name,email,"emailVerified") values('u','Numune','numune@example.com',false) on conflict do nothing`);
 await pool.query(`insert into wallet_accounts(user_id,cents) values('a',599),('u',599) on conflict(user_id) do update set cents=excluded.cents`);
 const shop=createShop({context:async r=>({pool:web,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config});
 const items=[{productId:'ordinary',planIndex:0,quantity:1}];
 await shop.quote({user:'a'},items,owner);// warm schema checks
 // Background limit fully used (2/2 in pg_sleep): customer requests still answer within 1 s.
 const busy=[0,1].map(()=>worker.query('select pg_sleep(4)'));
 await new Promise(r=>setTimeout(r,150));
 eq(poolStats(env).background,2,'background 2/2 busy');
 let t=performance.now();const q=await shop.quote({user:'a'},items,owner);const quoteMs=performance.now()-t;
 t=performance.now();const w=await shop.wallet({user:'a'},{summary:'1'});const walletMs=performance.now()-t;
 assert.ok(quoteMs<1000,'quote '+quoteMs.toFixed(0)+' ms');assert.ok(walletMs<1000,'wallet '+walletMs.toFixed(0)+' ms');checks+=2;
 eq(q.balanceCents,599);eq(w.cents,599);eq(w.emailVerified,true);
 console.log(`PASS worker 2/2 busy: /quote ${quoteMs.toFixed(0)} ms, /wallet ${walletMs.toFixed(0)} ms on the shared pool`);
 await Promise.all(busy);
 // Unverified e-mail: the summary reads only the session owner's own balance; paying with it is still refused.
 const own=await shop.wallet({user:'u'},{summary:'1'});eq(own,{accountId:'u',cents:599,emailVerified:false});
 await assert.rejects(shop.wallet({user:'u'},{}),e=>e.code==='CHECKOUT_EMAIL_UNVERIFIED'&&e.status===403);checks++;
 const uq=await shop.quote({user:'u'},items,owner);eq(uq.balanceCents,599);
 await assert.rejects(shop.checkout({user:'u'},owner,{items:[{...items[0],termsVersion:uq.items[0].termsVersion}],mode:'wallet',requestId:id(),consentAccepted:true,expectedTotalCents:uq.totalCents}),e=>e.code==='CHECKOUT_EMAIL_UNVERIFIED');checks++;
 eq(Number((await pool.query("select cents from wallet_accounts where user_id='u'")).rows[0].cents),599,'no balance taken');
 await assert.rejects(shop.wallet({user:null},{summary:'1'}),e=>e.status===401);checks++;
 console.log('PASS unverified e-mail: summary 200 + cents, balance payment CHECKOUT_EMAIL_UNVERIFIED, balance unchanged');
 // /quote timing (test DB), 20 runs each, idle pools.
 const runs=[];for(let i=0;i<20;i++){t=performance.now();await shop.quote({user:'a'},items,owner);runs.push(performance.now()-t);}runs.sort((a,b)=>a-b);
 console.log('QUOTE_MS median',runs[10].toFixed(1),'p90',runs[18].toFixed(1));
}finally{await closeDatabasePool(env);await f.close?.();}
console.log('test-checkout-balance-pools PASS',checks);
