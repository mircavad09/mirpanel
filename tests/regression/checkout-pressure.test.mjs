import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {databasePool,poolStats,closeDatabasePool} from '../../mirpanel-admin/database-pool.mjs';
import {createShop} from '../../mirpanel-admin/shop.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';

test('six competing checkouts leave room for session and quote, once per customer',{timeout:35000},async()=>{
 process.env.MIRPANEL_CART_V2_TEST='1';
 Object.assign(process.env,{EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'});
 const f=await shopFixture(),url=new URL('postgresql://127.0.0.1');
 url.port=f.connection.port;url.username=f.connection.user;url.pathname='/'+f.database;
 if(f.connection.password)url.password=f.connection.password;
 const env={COMMUNITY_TEST:'true',COMMUNITY_DATABASE_URL:url.href};
 const pool=databasePool(env),store=createTeamStore(async()=>pool);
 const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
 let release,started;
 const blocked=new Promise(r=>{release=r;}),first=new Promise(r=>{started=r;});
 const opens=[];
 const shop=createShop({context:async req=>({pool,user:req.user}),catalog:async()=>f.catalog,
  snapshot:async()=> (await pool.query('select public.inventory_snapshot() v')).rows[0].v,
  store:f.store,config,epointTransport:async(url,options)=>{
   if(url.endsWith('/get-status'))return Response.json({status:'new'});
   const request=JSON.parse(Buffer.from(options.body.get('data'),'base64'));
   opens.push(request.order_id);started();await blocked;
   return Response.json({status:'success',transaction:'tx_'+request.order_id.slice(6),redirect_url:'https://epoint.az/test'});
  }});
 const users=Array.from({length:6},(_,i)=>({user:'bt-'+i})),owner='a'.repeat(64);
 let payments;
 try{
  await store.ready();
  const team=f.id();
  await pool.query("insert into team_accounts(id,login,password_hash,role) values($1,'fixture','fixture','staff')",[team]);
  for(const {user} of users)await pool.query('insert into "user"(id,name,email,"emailVerified") values($1,$1,$2,true)',[user,user+'@example.test']);
  const item={productId:'ordinary',planIndex:0,quantity:1},quote=await shop.quote(users[0],[item],owner);
  const buy={items:[{...item,termsVersion:quote.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:quote.totalCents,epointMethod:'card'};
  const requests=users.map(()=>({...buy,requestId:f.id()}));
  payments=Promise.allSettled(users.map((req,i)=>shop.startProductPayment(req,String(i).repeat(64),requests[i])));
  const start=performance.now();
  const report=()=>JSON.stringify({ms:Math.round(performance.now()-start),openings:opens.length,...poolStats(env)});
  await Promise.race([first,new Promise((_,reject)=>setTimeout(()=>reject(Error(report())),8000).unref())]);
  const until=Date.now()+3000;
  while(opens.length<6&&Date.now()<until)await new Promise(r=>setTimeout(r,10));
  assert.equal(opens.length,6,report());
  assert.equal(poolStats(env).max,6);
  assert.equal(poolStats(env).active,0,'provider I/O must not retain any connection');
  console.info('CHECKOUT_PRESSURE',report());
  const [session,current]=await Promise.all([store.resolve(team,1),shop.quote(users[0],[item],owner)]);
  assert.equal(session.id,team);assert.equal(current.totalCents,quote.totalCents);
  await assert.rejects(shop.startProductPayment(users[0],'0'.repeat(64),requests[0]),{status:409,code:'PAYMENT_PREVIOUS_PENDING'});
  assert.equal(opens.length,6,'a repeated request cannot start a second provider payment');
  release();
  const results=await payments;
  assert.equal(results.filter(r=>r.status==='fulfilled').length,6);
  assert.equal(new Set(opens).size,6);
  assert.equal((await pool.query('select count(*)::int n from epoint_purchases')).rows[0].n,6);
 }finally{release();await payments;await closeDatabasePool(env);await f.close();}
});
