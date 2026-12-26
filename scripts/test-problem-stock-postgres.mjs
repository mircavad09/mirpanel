import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {problemStock,latestProblemDelivery,problemStockChatCards,replacementSummary} from '../mirpanel-admin/community/problem-stock.mjs';
import {createCustomerOrderMailer,deliveryRecords,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {searchReadyStock} from '../mirpanel-admin/community/ready-stock-search.mjs';
import {soldStockHistory} from '../mirpanel-admin/community/sold-stock-history.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {filterStock} from '../mirpanel-admin/team/team-access.mjs';
import {freeManagementClause,readyAccountList} from '../mirpanel-admin/community/ready-stock-management.mjs';
import {createOrderMailTransport} from '../mirpanel-admin/community/order-mail-transport.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';

const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);
assert(port>1024&&port<65536,'Set the isolated PostgreSQL test port');
const config={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',connectionTimeoutMillis:3000,
 options:'-c search_path=mirpanel_community,public -c statement_timeout=5000'};
const database='mirpanel_p9_'+randomBytes(6).toString('hex'),control=new pg.Client({...config,database:'postgres'});
await control.connect();
try{await control.query('create database '+database);}finally{await control.end();}
const pool=new pg.Pool({...config,database});
const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
const encode=value=>security.encryptSecret(JSON.stringify(value));
const decode=value=>JSON.parse(security.decryptSecret(value));
const email=process.env.MIRPANEL_P9_FIXTURE_EMAIL,password=process.env.MIRPANEL_P9_FIXTURE_PASSWORD;
assert(/^[a-z]+@example\.com$/.test(email||'')&&typeof password==='string'&&password.length>=8,'Set synthetic email and password for the fixture');
const mailbox=tag=>email.replace('@','+'+tag+'@');
const seller=randomUUID(),other=randomUUID(),staff=randomUUID(),batch=randomUUID(),foreignBatch=randomUUID(),buyers=[];
const owner={role:'owner',login:'fixture'},staffActor={role:'staff',id:staff,version:1};
const run=(actor,input)=>problemStock(pool,security,actor,input);
const sent=[];
const transport=createOrderMailTransport({ORDER_MAIL_PROVIDER:'resend',ORDER_MAIL_FROM:'support@mirpanel.com',ORDER_MAIL_RESEND_API_KEY:'fixture'},null,
 {fetcher:async(_url,options)=>{sent.push(JSON.parse(options.body));return Response.json({id:'fixture-'+sent.length});}});
const mailer=createCustomerOrderMailer(pool,transport,'https://example.test',{passwordSecurity:security,requireDeliveryNotice:true});
try{
 await pool.query(`
 create schema mirpanel_community;
 create table "user"(id text primary key,name text,email text,"emailVerified" boolean);
 create table public.payment_orders(id uuid primary key,order_code text,product_id text,product_title text,plan_name text,
  checkout_snapshot jsonb,amount numeric,currency text,quantity int,service_expires_on date,duration_months int,
  completed_at timestamptz,created_at timestamptz default now(),status text,payment_source text,payment_confirmed boolean);
 create table community_order_owners(order_id uuid primary key,user_id text);
 create table customer_order_deliveries(id uuid primary key,order_id uuid,line_index int,quantity int,delivered_at timestamptz,message_cipher text,actor text);
 create table customer_order_contacts(order_id uuid,name text,email text,phone text);
 create table customer_order_mail(event_key text primary key,order_id uuid,delivery_id uuid,topup_id uuid,legacy_id uuid,
  state text not null default 'queued',attempts int not null default 0,next_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),accepted_at timestamptz,provider_id text,reason text);
 create table ready_stock_batches(id uuid primary key,actor text);
 create table ready_stock_units(id uuid primary key,product_id text,plan_key text,plan_signature text,message_cipher text,
  delivery_id uuid unique,batch_id uuid,review_reason text,review_original_cipher text,created_at timestamptz default now());
 create table ready_stock_management(unit_id uuid primary key,assignment_id uuid,user_id text,deleted_at timestamptz,
  paid_until date,assigned_at timestamptz,message_cipher text,plan_snapshot jsonb,actor_ref text,revision int not null default 0);
 create table ready_stock_release(id boolean primary key,enabled boolean);
 insert into ready_stock_release values(true,true);
 create table community_member_numbers(user_id text primary key,member_number bigint);
 create table netflix_room_groups(id uuid primary key,account_cipher text);
 create table netflix_room_units(id uuid primary key,group_id uuid,room_name text,pin_cipher text,availability text,delivery_id uuid);
 create table netflix_room_assignment_history(id uuid primary key,room_id uuid,delivery_id uuid,created_at timestamptz default now());
 create table team_accounts(id uuid primary key,role text,blocked boolean,session_version int,login text);
 create table team_product_access(account_id uuid,product_id text);
 create table seller_balance_ledger(seller_id uuid,amount_cents bigint);
 create table subscription_renewals(user_id text,source_id uuid,base_expires_on date,expires_on date,line_index int,checkout_id uuid,order_id uuid);
 create table shop_checkouts(id uuid,user_id text,mode text,input jsonb,state text,expires_at timestamptz,created_at timestamptz,order_id uuid);
 create table shop_lines(product_id text,checkout_id uuid,snapshot jsonb,reservation_id uuid);
 create table public.payment_reservations(id uuid,status text,expires_at timestamptz);
 create table public.payment_audit_log(actor_type text,actor_ref text,action text,entity_type text,entity_id uuid,metadata jsonb,
  created_at timestamptz default now());
 `);
 await pool.query("insert into team_accounts values($1,'seller',false,1,'seller-fixture'),($2,'seller',false,1,'other-fixture'),($3,'staff',false,1,'staff-fixture')",[seller,other,staff]);
 await pool.query("insert into team_product_access values($1,'capcut'),($2,'capcut')",[seller,other]);
 await pool.query('insert into ready_stock_batches values($1,$2),($3,$4)',[batch,'team-seller:'+seller,foreignBatch,'team-seller:'+other]);
 await pool.query('insert into seller_balance_ledger values($1,-300)',[seller]);
 async function seedStock(deliveryId,emailAddress,batchId=batch){
  const id=randomUUID(),account={email:emailAddress,password,...(deliveryId?{endsOn:'2099-01-01'}:{})};
  await pool.query("insert into ready_stock_units(id,product_id,plan_key,plan_signature,message_cipher,delivery_id,batch_id) values($1,'capcut','0','fixture',$2,$3,$4)",
   [id,encode({id,scope:['capcut','0','fixture'],account}),deliveryId,batchId]);return id;
 }
 for(let i=0;i<6;i++){
  const id=randomUUID(),deliveryId=randomUUID(),userId='buyer-'+i,mail=mailbox(i);
  await pool.query('insert into "user" values($1,$2,$3,true)',[userId,'Sample '+i,mail]);
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,checkout_snapshot,amount,currency,quantity,
    service_expires_on,duration_months,completed_at,status,payment_source,payment_confirmed)
    values($1,$2,'capcut','CapCut Pro','1 Ay (endirim)',$3,5.49,'AZN',1,current_date+20,1,now(),'completed','wallet',true)`,[id,String(100+i),{durationMonths:1}]);
  await pool.query('insert into community_order_owners values($1,$2)',[id,userId]);
  await pool.query("insert into customer_order_deliveries values($1,$2,0,1,now(),$3,'stock:auto')",
   [deliveryId,id,encode({id:deliveryId,order:id,line:0,email,password,message:'Nümunə təlimat'})]);
  const stockId=await seedStock(deliveryId,email);buyers.push({id,deliveryId,userId,mail,stockId});
 }
 const spare=await seedStock(null,email);
 const freeTarget=await seedStock(null,mailbox('stock'));
 const source={id:buyers[0].stockId,kind:'account',productId:'capcut'};
 await assert.rejects(run({role:'seller',id:other,version:1},{...source,action:'open'}),{status:403});
 await assert.rejects(run({role:'seller',id:other,version:1},{...source,action:'send',requestId:randomUUID(),rows:[{deliveryId:buyers[0].deliveryId,email:mailbox('other'),password}]}),{status:403});
 const listing=await run({role:'seller',id:seller,version:1},{...source,action:'open'});
 assert.equal(listing.rows.length,6);assert(listing.rows.every(row=>row.customer===null));
 assert.equal((await run(staffActor,{...source,action:'open'})).rows.length,6);
 await assert.rejects(run({...staffActor,version:0},{...source,action:'open'}),{status:403});
 console.log('T7 PostgreSQL PASS');
 const stock=await run(owner,{...source,action:'stock',rows:[{deliveryId:buyers[0].deliveryId}]});
 assert.equal(stock.rows[0]?.id,freeTarget);
 const rows=buyers.map((buyer,i)=>({deliveryId:buyer.deliveryId,email:i===0?undefined:mailbox('new'+i),password:password+'@@',
  ...(i===0?{targetId:freeTarget}:{})}));
 const command={...source,action:'send',requestId:randomUUID(),rows};
 const before=(await pool.query('select id,service_expires_on from public.payment_orders order by id')).rows;
 const results=await Promise.all([run(staffActor,command),run(staffActor,command)]);
 assert.equal(results.filter(result=>result.replayed===true).length,1);
 assert.equal((await pool.query('select count(*)::int n from problem_stock_deliveries')).rows[0].n,6);
 assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries')).rows[0].n,6);
 assert.equal((await pool.query('select count(*)::int n from seller_balance_ledger')).rows[0].n,1);
 assert.deepEqual((await pool.query('select id,service_expires_on from public.payment_orders order by id')).rows,before);
 const free=await freeManagementClause(pool);
 assert.equal((await pool.query('select 1 from ready_stock_units u where u.id=$1 and u.delivery_id is null'+free,[spare])).rowCount,0);
 assert.equal((await pool.query('select count(*)::int n from ready_stock_management where deleted_at is not null')).rows[0].n,6);
 const audit=(await pool.query('select cipher from problem_stock_deliveries where delivery_id=$1',[buyers[1].deliveryId])).rows[0].cipher;
 assert(!audit.includes(password)&&decode(audit).credentialAudit.fields.password.previous===password);
 console.log('T5 PostgreSQL PASS');

 const account=createAccountOrders({security,resolve:async req=>({userId:req.user,deliveryDatabase:pool,codes:id=>ownerCodes(pool,req.user,id)})});
 for(const [i,buyer] of buyers.entries()){
  const target=i===0?mailbox('stock'):rows[i].email;
  const latest=await latestProblemDelivery(pool,security,buyer.deliveryId,buyer.id,buyer.userId);
  assert(latest.credentials.email===target,'Replacement email matches only the selected row');
  assert.equal(await latestProblemDelivery(pool,security,buyer.deliveryId,buyer.id,buyers[(i+1)%6].userId),null);
  await assert.rejects(account.codes({user:buyers[(i+1)%6].userId},buyer.deliveryId),{status:404});
  const visible=await account.codes({user:buyer.userId},buyer.deliveryId);
  assert(visible.email===target&&visible.replacement.oldEmail===email&&!JSON.stringify(visible).includes('credentialAudit'));
  assert.equal((await problemStockChatCards(pool,buyer.userId)).length,1);
 }
 await mailer.wake();await mailer.wake();await mailer.wake();
 assert.equal(sent.length,6);
 for(const [i,buyer] of buyers.entries()){
  const mail=sent.find(payload=>payload.to[0]===buyer.mail);
  assert(mail&&mail.from.includes('support@mirpanel.com')&&mail.text.includes(i===0?mailbox('stock'):rows[i].email));
  for(const [j,row] of rows.entries())if(j!==i&&row.email)assert(!mail.text.includes(row.email),'Other recipient credentials leaked');
 }
 assert((await deliveryRecords(pool,buyers.map(buyer=>buyer.id))).every(row=>row.replaced_at));
 console.log('T6 PostgreSQL PASS');
 const saved=await replacementSummary(pool,[buyers[0].stockId,freeTarget]);
 assert.equal(saved.get(freeTarget).orders,6);assert.equal(saved.get(buyers[0].stockId).orders,6);
 const nextSource={...source,id:freeTarget};
 assert.equal((await run(owner,{...nextSource,action:'open'})).repeatRequired,true);
 const repeat={...nextSource,action:'send',requestId:randomUUID(),rows:[{deliveryId:buyers[0].deliveryId,email:mailbox('repeat'),password}]};
 await assert.rejects(run(owner,repeat),{status:409});
 assert.equal((await run(owner,{...repeat,confirmRepeat:true})).sent,1);
 assert.equal((await replacementSummary(pool,[freeTarget])).get(freeTarget).orders,1);
 console.log('PASS persisted replacement metadata and explicit repeat confirmation');
 const historical=await soldStockHistory(pool,security,{productId:'capcut',search:fields=>fields.includes(email)});
 const detached=historical.find(row=>row.id===buyers[0].stockId);
 assert(detached?.replacement);
 const chainSearch=(await searchReadyStock(pool,security,{productId:'capcut',sold:true,q:email})).sold;
 const chainSale=chainSearch.results
  .find(row=>row.id===detached.id&&row.chain?.after);
 assert.equal(chainSale.chain.flow.length,2);
 assert.equal(chainSale.chain.flow[0].from,email);
 assert.equal(chainSale.chain.flow[1].to,mailbox('repeat'));
 const finalSale=(await searchReadyStock(pool,security,{productId:'capcut',sold:true,q:mailbox('repeat')})).sold.results[0];
 assert.equal(finalSale.chain.before.from,chainSale.chain.flow[0].to);
 assert.equal(finalSale.chain.after,null);
 assert(!JSON.stringify(finalSale).includes(password));
 const relatedChain=chainSearch.relatedResults.filter(row=>row.saleKey===chainSale.saleKey);
 assert.equal(relatedChain.length,2);
 assert.equal(relatedChain.find(row=>!row.chain?.after)?.email,finalSale.email);
 assert(!JSON.stringify(relatedChain).includes(password));
 const manualSource={...nextSource,eventId:finalSale.replacementEventId};
 assert.equal((await run(owner,{...manualSource,action:'open'})).rows.length,1);
 const thirdTarget=await seedStock(null,mailbox('third-level'));
 assert.equal((await run(owner,{...manualSource,action:'send',confirmRepeat:true,requestId:randomUUID(),rows:[{deliveryId:buyers[0].deliveryId,targetId:thirdTarget}]})).sent,1);
 const thirdReplacement=await latestProblemDelivery(pool,security,buyers[0].deliveryId,buyers[0].id,buyers[0].userId);
 assert.equal(thirdReplacement.history.length,3);
 assert.equal(thirdReplacement.credentials.email,mailbox('third-level'));
 await assert.rejects(run(owner,{...manualSource,action:'open'}),{status:409});
 const visibleThird=await account.codes({user:buyers[0].userId},buyers[0].deliveryId);
 assert.equal(visibleThird.email,mailbox('third-level'));
 assert.equal(visibleThird.replacement.history.length,3);
 const archiveFree=await freeManagementClause(pool,'u');
 assert.equal((await pool.query(`select u.id from ready_stock_units u where u.id=$1 and u.delivery_id is null${archiveFree}`,[detached.id])).rowCount,0);
 const {rows:[seed]}=await pool.query('select * from problem_stock_deliveries where old_unit_id=$1 limit 1',[detached.id]);
 for(const buyer of buyers.slice(1,4)){
  const id=randomUUID(),payload=decode(seed.cipher);
  await pool.query(`insert into problem_stock_deliveries select (jsonb_populate_record(null::problem_stock_deliveries,$1)).*
   on conflict do nothing`,[{...seed,id,request_id:randomUUID(),old_unit_id:detached.id,order_id:buyer.id,delivery_id:buyer.deliveryId,user_id:buyer.userId,
    cipher:encode({...payload,id,orderId:buyer.id,deliveryId:buyer.deliveryId})}]);
 }
 const all=await soldStockHistory(pool,security);
 assert.deepEqual(all.filter(row=>row.id===detached.id).map(row=>row.orderCode).sort(),['100','101','102','103']);
 const emailMatches=await searchReadyStock(pool,security,{productId:'capcut',q:email},{historyOnly:true});
 assert.equal(emailMatches.matches.filter(row=>row.id===detached.id).length,4);
 const orderMatches=await searchReadyStock(pool,security,{productId:'capcut',q:'#103'},{historyOnly:true});
 assert(orderMatches.matches.some(row=>row.id===detached.id&&row.saleKey===buyers[3].deliveryId));
 const room=randomUUID(),group=randomUUID();
 await pool.query('insert into netflix_room_groups values($1,$2)',[group,encode({id:group,email,password})]);
 await pool.query("insert into netflix_room_units values($1,$2,'Otaq 3',$3,'review',null)",[room,group,encode({id:room,pin:'0012'})]);
 await pool.query('insert into netflix_room_assignment_history(id,room_id,delivery_id) values($1,$2,$3)',[randomUUID(),room,buyers[0].deliveryId]);
 const eventId=randomUUID(),payload=decode(seed.cipher);
 await pool.query(`insert into problem_stock_deliveries select (jsonb_populate_record(null::problem_stock_deliveries,$1)).*`,
  [{...seed,id:eventId,request_id:randomUUID(),old_unit_id:room,
    cipher:encode({...payload,id:eventId,oldEmail:email,credentialAudit:{fields:{roomCode:{previous:'0012'}}}})}]);
 const [archivedRoom]=await soldStockHistory(pool,security,{productId:'netflix',search:fields=>fields.includes('0012')});
 assert.equal(archivedRoom?.id,room);
 assert.equal(archivedRoom.orderCode,'100');assert(archivedRoom.replacement);
 assert.equal((await pool.query('select availability from netflix_room_units where id=$1',[room])).rows[0].availability,'review');
 const scoped=filterStock({soldHistory:all},['capcut']).soldHistory;
 assert(scoped.length&&scoped.every(row=>!('customer' in row)&&row.email!==email&&(!row.destination||row.destination==='•••')));
 assert.equal(filterStock({soldHistory:all},['prime']).soldHistory.length,0);
 console.log('PASS sold history: four orders, search, Netflix review and seller redaction');
 const shared=mailbox('shared'),groupBuyers=[];
 for(let i=0;i<4;i++){
  const sample=buyers[i],id=randomUUID(),deliveryId=randomUUID(),code=String(200+i);
  await pool.query(`insert into public.payment_orders select (jsonb_populate_record(null::public.payment_orders,to_jsonb(o)||$2::jsonb)).*
   from public.payment_orders o where o.id=$1`,[sample.id,{id,order_code:code}]);
  await pool.query('insert into community_order_owners values($1,$2)',[id,sample.userId]);
  await pool.query("insert into customer_order_deliveries values($1,$2,0,1,now(),$3,'stock:auto')",
   [deliveryId,id,encode({id:deliveryId,order:id,line:0,email:shared,password})]);
  await pool.query('insert into community_member_numbers values($1,$2)',[sample.userId,300+i]);
  groupBuyers.push({id,deliveryId,userId:sample.userId,stockId:await seedStock(deliveryId,shared)});
 }
 const expiredId=randomUUID(),expiredDelivery=randomUUID();
 await pool.query(`insert into public.payment_orders select (jsonb_populate_record(null::public.payment_orders,to_jsonb(o)||$2::jsonb)).*
 from public.payment_orders o where o.id=$1`,[buyers[0].id,{id:expiredId,order_code:'299',service_expires_on:'2000-01-01',completed_at:'1999-12-01T00:00:00Z'}]);
 await pool.query('insert into community_order_owners values($1,$2)',[expiredId,buyers[0].userId]);
 await pool.query("insert into customer_order_deliveries values($1,$2,0,1,'1999-12-01T00:00:00Z',$3,'stock:auto')",[expiredDelivery,expiredId,encode({id:expiredDelivery,order:expiredId,line:0,email:shared,password})]);
 const expiredStock=await seedStock(expiredDelivery,shared);
 const unsoldCopy=await seedStock(null,shared);
 assert.equal((await run(owner,{...source,id:groupBuyers[0].stockId,action:'open'})).rows.length,4);
 const firstTarget=await seedStock(null,mailbox('first-target'));
 const [first,second]=groupBuyers;
 const sendOne=(buyer,targetId,confirmRepeat=false,actor=owner)=>run(actor,{...source,id:buyer.stockId,action:'send',
  requestId:randomUUID(),confirmRepeat,rows:[{deliveryId:buyer.deliveryId,targetId}]});
 assert.equal((await sendOne(first,firstTarget)).sent,1);
 assert.equal((await pool.query('select review_reason from ready_stock_units where id=$1',[unsoldCopy])).rows[0].review_reason,'Problemli hesab');
 assert.equal((await pool.query('select 1 from ready_stock_management where unit_id=$1',[expiredStock])).rowCount,0);
 const checkGroup=async count=>{
  const matches=await searchReadyStock(pool,security,{productId:'capcut',q:shared});
  assert.equal(matches.matches.filter(row=>groupBuyers.some(b=>b.stockId===row.id)).length,4);
  const list=await soldStockHistory(pool,security,{productId:'capcut',search:fields=>fields.includes(shared)});
  assert.deepEqual(list.map(row=>row.orderCode).sort(),['200','201','202','203']);
  assert.equal(list.filter(row=>row.replacement).length,count);
  assert.equal(list.filter(row=>row.problemPending).length,4-count);
  assert.equal((await pool.query(`select 1 from ready_stock_units u where u.id=any($1::uuid[]) and u.delivery_id is null${archiveFree}`,
   [groupBuyers.map(buyer=>buyer.stockId)])).rowCount,0);
  assert(!matches.matches.some(row=>Object.hasOwn(row,'email')));
  const baseAccounts=await readyAccountList(pool,security,{products:[]});
  assert(baseAccounts.every(row=>!groupBuyers.some(buyer=>buyer.stockId===row.id)));
  const sellerRows=filterStock({soldHistory:[archivedRoom,...list]},['capcut']).soldHistory;
  assert.equal(sellerRows.length,4);
  assert(sellerRows.every(row=>row.productId==='capcut'&&!('customer' in row)&&!('memberNumber' in row)&&!('pendingDeliveryId' in row)&&row.email!==shared));
  return list;
 };
 const firstState=await checkGroup(1);
 const secondRow=firstState.find(row=>row.orderCode==='201');
 assert.equal(secondRow.pendingDeliveryId,second.deliveryId);
 const request={...source,id:secondRow.id,action:'stock',confirmRepeat:true,rows:[{deliveryId:secondRow.pendingDeliveryId}]};
 assert.deepEqual((await run(staffActor,request)).rows,[]);
 // The same replacement login can be reserved for three customers using three different units.
 const commonTarget=mailbox('second-target');
 const [secondTarget,...extraTargets]=await Promise.all(Array.from({length:3},()=>seedStock(null,commonTarget)));
 const three={...request,action:'reserve',draftId:randomUUID(),rows:groupBuyers.slice(1).map(b=>({deliveryId:b.deliveryId}))};
 const held=(await run(owner,three)).rows;
 assert.equal(held.length,3);
 assert.deepEqual(new Set(held.map(row=>row.id)),new Set([secondTarget,...extraTargets]));
 assert(held.every(row=>row.email===commonTarget));
 await run(owner,{...three,action:'release',rows:[]});
 await pool.query("insert into ready_stock_management(unit_id,deleted_at) select unnest($1::uuid[]),now()",[extraTargets]);
 assert.equal((await run(staffActor,request)).rows[0]?.id,secondTarget);
 assert.equal((await sendOne(second,secondTarget,true,staffActor)).sent,1);
 await checkGroup(2);
 for(const [i,buyer] of groupBuyers.slice(1).entries()){
  const roomId=randomUUID();
  await pool.query("insert into netflix_room_units values($1,$2,$3,$4,'review',$5)",
   [roomId,group,'Nümunə otaq '+i,encode({id:roomId,pin:'002'+i}),buyer.deliveryId]);
 }
 const netflixHistory=await soldStockHistory(pool,security,{productId:'netflix',search:fields=>fields.includes(email)});
 assert.equal(netflixHistory.filter(row=>row.problemPending).length,3);
 assert(netflixHistory.some(row=>row.id===room&&row.replacement));
 const sessionProfile={id:seller,role:'seller',login:'synthetic-seller',version:1,products:['capcut']};
 const response=()=>({headers:{},setHeader(key,value){this.headers[key]=value;},write(){},writeHead(status){this.status=status;},
  end(data){this.data=JSON.parse(data);}});
 const team=createTeamHttp({secret:'synthetic-local-session-secret',store:{authenticate:async()=>sessionProfile,resolve:async()=>sessionProfile},
  readRawBody:async()=>Buffer.from('{}'),sameOrigin:()=>true,json:(res,status,data,headers)=>{res.status=status;res.data=data;Object.assign(res.headers,headers);}});
 const login=response(),loginPath='/api/team/login';
 await team.handle({method:'POST',url:loginPath,headers:{}},login,loginPath);
 assert.equal(login.status,200);
 const path='/api/admin/payment-ready-stock',res=response(),cookie=login.headers['Set-Cookie'].split(';')[0];
 const gated=await team.gate({method:'GET',url:path,headers:{cookie}},res,path);
 assert.deepEqual(gated.session.team.products,['capcut']);
 res.writeHead(200);res.end(JSON.stringify({soldHistory:[...(await checkGroup(2)),...netflixHistory]}));
 assert.equal(res.status,200);assert.equal(res.data.soldHistory.length,4);
 assert(res.data.soldHistory.every(row=>row.productId==='capcut'&&!('memberNumber' in row)&&!('customer' in row)&&!('pendingDeliveryId' in row)));
 for(const buyer of buyers)assert(!JSON.stringify(res.data).includes(buyer.mail));
 console.log('PASS quarantine sells: search 1 replaced + 3 pending, existing staff flow 2 + 2, Netflix group, allocation guard and seller scope');

 const [third,fourth]=groupBuyers.slice(2);
 const commandFor=(buyer,action,extra={})=>({...source,id:buyer.stockId,action,confirmRepeat:true,rows:[{deliveryId:buyer.deliveryId}],...extra});
 const countFor=async buyer=>(await run(owner,commandFor(buyer,'count'))).rows[0].count;
 assert.equal(await countFor(third),0);
 await assert.rejects(run(owner,commandFor(third,'send',{requestId:randomUUID(),
  rows:[{deliveryId:third.deliveryId,targetId:detached.id}]})),{status:409});
 const sharedTarget=mailbox('shared-target'),a=await seedStock(null,sharedTarget),b=await seedStock(null,mailbox('reserve-two'));
 const staleCheckout=randomUUID(),reservation=randomUUID();
 await pool.query("insert into shop_checkouts(id,state,order_id) values($1,'submitted',$2)",[staleCheckout,third.id]);
 await pool.query("insert into public.payment_reservations values($1,'reviewing',now()-interval '1 day')",[reservation]);
 await pool.query("insert into shop_lines values('capcut',$1,$2,$3)",[staleCheckout,{sourcePlanKey:'0',signature:'fixture'},reservation]);
 assert.equal(await countFor(third),2,'Expired reviewing reservations do not hold the discounted SKU');
 await pool.query("update public.payment_reservations set status='reserved',expires_at=now()+interval '5 minutes' where id=$1",[reservation]);
 assert.equal(await countFor(third),1,'One live checkout protects one unit, not both ready accounts');
 const singleDraft=randomUUID();
 const single=await run(owner,commandFor(third,'reserve',{draftId:singleDraft}));
 assert.equal(single.rows.length,1);
 assert.equal(await countFor(fourth),0,'The last unit stays available to the live checkout');
 await run(owner,commandFor(third,'release',{draftId:singleDraft,rows:[]}));
 const extra=await seedStock(null,mailbox('surplus'));
 const bulkDraft=randomUUID();
 const bulk=await run(owner,commandFor(third,'reserve',{draftId:bulkDraft,rows:[{deliveryId:third.deliveryId},{deliveryId:fourth.deliveryId}]}));
 assert.equal(bulk.rows.length,2,'Two surplus units must fill two selected orders');
 assert.equal(new Set(bulk.rows.map(row=>row.id)).size,2);
 assert.equal(await countFor(third),0,'The live checkout retains its own unit');
 await run(owner,commandFor(third,'release',{draftId:bulkDraft,rows:[]}));
 await pool.query('delete from ready_stock_units where id=$1',[extra]);
 await pool.query("update public.payment_reservations set status='reviewing' where id=$1",[reservation]);
 assert.equal(await countFor(third),1,'A live reviewing reservation protects one unit too');
 await pool.query("update public.payment_reservations set expires_at=now()-interval '1 second' where id=$1",[reservation]);
 assert.equal(await countFor(third),2);
 const draftA=randomUUID(),draftB=randomUUID();
 const [resA,resB]=await Promise.all([
  run(owner,commandFor(third,'reserve',{draftId:draftA})),
  run(staffActor,commandFor(fourth,'reserve',{draftId:draftB}))
 ]);
 assert.deepEqual(new Set([resA.rows[0].id,resB.rows[0].id]),new Set([a,b]));
 assert.equal(await countFor(third),0);
 const afterHoldFree=await freeManagementClause(pool,'u');
 assert.equal((await pool.query(`select u.id from ready_stock_units u where u.id=any($1::uuid[])${afterHoldFree}`,[[a,b]])).rowCount,0);
 await run(owner,commandFor(third,'release',{draftId:draftA,rows:[]}));
 assert.equal(await countFor(third),1);
 const heldB=resB.rows[0].id;
 await pool.query("update ready_stock_units set replacement_hold=replacement_hold||'{\"expiresAt\":\"2000-01-01T00:00:00Z\"}'::jsonb where id=$1",[heldB]);
 assert.equal(await countFor(third),2);
 await assert.rejects(run(staffActor,commandFor(fourth,'send',{draftId:draftB,requestId:randomUUID(),
  rows:[{deliveryId:fourth.deliveryId,targetId:heldB}]})),{status:409});
 const fresh=await run(owner,commandFor(third,'reserve',{draftId:draftA}));
 const target=fresh.rows[0].id,targetEmail=fresh.rows[0].email;
 const sendStock=commandFor(third,'send',{draftId:draftA,requestId:randomUUID(),rows:[{deliveryId:third.deliveryId,targetId:target}]});
 await assert.rejects(run(staffActor,sendStock),{status:409});
 const delivered=await Promise.all([run(owner,sendStock),run(owner,sendStock)]);
 assert.equal(delivered.filter(x=>x.replayed).length,1);
 assert.equal(await countFor(fourth),1);
 assert.equal((await pool.query('select delivery_id from ready_stock_units where id=$1',[target])).rows[0].delivery_id,third.deliveryId);
 assert.equal((await account.codes({user:buyers[2].userId},third.deliveryId)).email,targetEmail);
 assert.equal((await pool.query('select count(*)::int n from problem_stock_deliveries where request_id=$1 and new_unit_id=$2',[sendStock.requestId,target])).rows[0].n,1);
 assert.equal((await pool.query("select count(*)::int n from public.payment_audit_log where action='order.stock_replacement' and entity_id=$1 and metadata->>'stockUnitId'=$2",[third.id,target])).rows[0].n,1);
 await run(staffActor,commandFor(fourth,'send',{requestId:randomUUID(),rows:[{deliveryId:fourth.deliveryId,email:targetEmail,password}]}));
 const initial={...buyers[4],id:randomUUID(),deliveryId:randomUUID()};
 await pool.query(`insert into public.payment_orders select (jsonb_populate_record(null::public.payment_orders,to_jsonb(o)||$2::jsonb)).*
 from public.payment_orders o where o.id=$1`,[buyers[4].id,{id:initial.id,order_code:'301'}]);
 await pool.query('insert into community_order_owners values($1,$2)',[initial.id,initial.userId]);
 await pool.query("insert into customer_order_deliveries values($1,$2,0,1,now(),$3,'stock:auto')",[initial.deliveryId,initial.id,encode({id:initial.deliveryId,order:initial.id,line:0,email:targetEmail,password})]);
 const initialUnit=await seedStock(initial.deliveryId,targetEmail);
 const records=await searchReadyStock(pool,security,{productId:'capcut',sold:true,q:targetEmail});
 assert.equal(records.sold.customerCount,1);
 assert.equal(records.sold.results.filter(x=>x.type==='replacement').length,2);
 assert.equal(records.sold.results.filter(x=>x.type==='sale').length,1);
 assert(!JSON.stringify(records.sold).includes(password));
 const groupSource={...source,id:initialUnit};
 const affected=await run(owner,{...groupSource,action:'open'});
 assert.deepEqual(new Set(affected.rows.map(row=>row.deliveryId)),new Set([initial.deliveryId,third.deliveryId,fourth.deliveryId]));
 assert.equal((await run(owner,{...groupSource,action:'mark'})).marked,3);
 const marked=(await searchReadyStock(pool,security,{productId:'capcut',sold:true,q:targetEmail})).sold;
 assert.equal(marked.accountSummary[0].problem,3);
 assert.equal(marked.results.filter(row=>row.problemPending).length,3);
 const threeTargets=await Promise.all(['propagation-1','propagation-2','propagation-3'].map(tag=>seedStock(null,mailbox(tag))));
 const selectedReplacement=[{deliveryId:affected.rows[0].deliveryId}];
 const heldBefore=(await pool.query('select count(*)::int n from ready_stock_units where delivery_id=any($1)',[affected.rows.map(row=>row.deliveryId)])).rows[0].n;
 const unsafeCopy=await seedStock(null,targetEmail);
 const firstBulk={...groupSource,action:'send',bulk:true,requestId:randomUUID(),rows:selectedReplacement};
 assert.equal((await run(owner,firstBulk)).sent,1);
 assert.equal((await run(owner,firstBulk)).replayed,true);
 assert.equal((await pool.query('select count(*)::int n from ready_stock_units where delivery_id=any($1)',[affected.rows.map(row=>row.deliveryId)])).rows[0].n,heldBefore);
 assert.equal((await pool.query('select review_reason from ready_stock_units where id=$1',[unsafeCopy])).rows[0].review_reason,'Problemli hesab · əvəzlənib');
 assert.equal((await pool.query('select count(*)::int n from ready_stock_units u where id=$1 '+await freeManagementClause(pool),[unsafeCopy])).rows[0].n,0);
 const propagated=(await searchReadyStock(pool,security,{productId:'capcut',sold:true,q:targetEmail})).sold;
 assert.equal(propagated.accountSummary[0].problem,3);
 assert.equal(propagated.results.filter(row=>row.problemPending).length,2);
 const bulkSource={...source};
 const remaining=[initial,third,fourth].filter(row=>row.deliveryId!==selectedReplacement[0].deliveryId);
 bulkSource.id=(await pool.query('select id from ready_stock_units where delivery_id=$1',[remaining[0].deliveryId])).rows[0].id;
 const preview=await run(owner,{...bulkSource,action:'bulk'});
 assert.equal(preview.rows.filter(row=>row.replacement).length,1);
 assert.equal(preview.rows.filter(row=>!row.replacement).length,2);
 const sharedTargets=await Promise.all([seedStock(null,mailbox('bulk-shared')),seedStock(null,mailbox('bulk-shared'))]);
 const bulkCommand={...bulkSource,action:'send',bulk:true,requestId:randomUUID(),rows:remaining.map(row=>({deliveryId:row.deliveryId}))};
 assert.equal((await run(staffActor,bulkCommand)).sent,2);
 assert.equal((await run(staffActor,bulkCommand)).replayed,true);
 assert.equal((await pool.query('select count(*)::int n from ready_stock_units where id=any($1) and delivery_id is not null',[sharedTargets])).rows[0].n,2);
 await assert.rejects(run(staffActor,{...bulkCommand,requestId:randomUUID()}),{status:409});
 assert((await run({role:'seller',id:seller,version:1},{...bulkSource,action:'bulk'})).rows.every(row=>!row.customer));
 for(const buyer of remaining){
  const cards=await problemStockChatCards(pool,buyer.userId);
  assert(cards.some(card=>card.orderId===buyer.id));
  assert(!cards.some(card=>remaining.some(other=>other.userId!==buyer.userId&&other.id===card.orderId)));
 }
 console.log('PASS bulk replacement: remaining buyers, shared login, once only, isolated customer cards');
 const oldResults=(await searchReadyStock(pool,security,{productId:'capcut',sold:true,q:shared})).sold.results;
 assert(oldResults.some(x=>x.orderCode==='202'&&x.type==='replaced'));
 console.log('PASS replacement stock: count, two independent reservations, cancel/expiry, once-only delivery, customer view; searchable sale plus replacements, one original buyer, old account and no secrets');
 const xrOrder=randomUUID(),xrDelivery=randomUUID(),oldUnit=randomUUID(),xrEvent=randomUUID(),goodUnit=randomUUID(),badUnit=randomUUID();
 const plan={id:'3',label:'6 ay Tam şəxsi hesab',months:6},newSignature=signature(plan);
 const catalog={products:[{id:'prime',plans:[plan]}]};
 const anchored={anchor:{orderId:xrOrder,deliveryId:xrDelivery},kind:'account',productId:'prime'};
 const xr=(input,actor=owner)=>problemStock(pool,security,actor,{...anchored,...input},catalog);
 await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_confirmed,service_expires_on,duration_months,checkout_snapshot)
  values($1,'90001','__cart__','Prime','1 məhsul',1,10,'AZN','reviewing',true,current_date+120,6,$2)`,
  [xrOrder,{cartVersion:2,items:[{productId:'prime',title:'Prime',planName:plan.label,quantity:1,sourcePlanKey:'3',durationMonths:6}]}]);
 await pool.query("insert into community_order_owners values($1,'buyer-0')",[xrOrder]);
 await pool.query("insert into customer_order_deliveries values($1,$2,0,1,now(),$3,'stock:auto')",
  [xrDelivery,xrOrder,encode({id:xrDelivery,order:xrOrder,line:0,email:mailbox('initial'),password})]);
 for(const [id, sig, bound, address] of [[oldUnit,'historical',xrDelivery,mailbox('initial')],[badUnit,newSignature,null,'invalid'],[goodUnit,newSignature,null,mailbox('selected')]]){
  await pool.query("insert into ready_stock_units(id,product_id,plan_key,plan_signature,message_cipher,delivery_id,batch_id) values($1,'prime','3',$2,$3,$4,$5)",
   [id,sig,encode({id,scope:['prime','3',sig],account:{email:address,password}}),bound,batch]);
 }
 await pool.query(`insert into problem_stock_deliveries(id,request_id,order_id,delivery_id,user_id,old_unit_id,actor,fingerprint,cipher)
  values($1,$1,$2,$3,'buyer-0',$4,'owner:fixture','synthetic',$5)`,[xrEvent,xrOrder,xrDelivery,oldUnit,encode({
  id:xrEvent,orderId:xrOrder,deliveryId:xrDelivery,userId:'buyer-0',oldEmail:mailbox('initial'),credentials:{email:mailbox('manual'),password}})]);
 assert.equal((await run(owner,{id:oldUnit,kind:'account',productId:'prime',action:'open'})).rows.length,0);
 await assert.rejects(xr({action:'context'},staffActor),{status:403});
 const context=await xr({action:'context'});
 assert.equal(context.revision,xrEvent);assert.equal(context.anchor.deliveryId,xrDelivery);
 const offered=(await xr({action:'bulk'})).rows.find(row=>row.deliveryId===xrDelivery);
 assert.equal(offered.nextUnitId,goodUnit);assert.equal(offered.nextEmail,mailbox('selected'));
 assert(!Object.hasOwn(offered,'password'));
 const exact={action:'send',revision:context.revision,bulk:true,requestId:randomUUID(),rows:[{deliveryId:xrDelivery,targetId:goodUnit}]};
 await assert.rejects(xr({...exact,rows:[{deliveryId:xrDelivery,targetId:randomUUID()}]}),{status:409});
 const race=await Promise.allSettled([xr(exact),xr({...exact,requestId:randomUUID()})]);
 assert.equal(race.filter(result=>result.status==='fulfilled').length,1);
 assert.equal(race.find(result=>result.status==='rejected').reason.status,409);
 const succeeded=race[0].status==='fulfilled';
 if(succeeded)assert.equal((await xr(exact)).replayed,true);
 assert.equal((await pool.query('select delivery_id from ready_stock_units where id=$1',[goodUnit])).rows[0].delivery_id,xrDelivery);
 assert.equal((await pool.query('select delivery_id from ready_stock_units where id=$1',[oldUnit])).rows[0].delivery_id,null);
 assert.equal((await pool.query('select count(*)::int n from ready_stock_management where unit_id=$1 and deleted_at is not null',[oldUnit])).rows[0].n,1);
 const manualUnit=randomUUID();
 await pool.query("insert into ready_stock_units(id,product_id,plan_key,plan_signature,message_cipher,batch_id) values($1,'prime','3',$2,$3,$4)",
  [manualUnit,newSignature,encode({id:manualUnit,scope:['prime','3',newSignature],account:{email:mailbox('manual-stock'),password}}),batch]);
 const nextContext=await xr({action:'context'});
 assert.equal((await xr({action:'send',revision:nextContext.revision,confirmRepeat:true,requestId:randomUUID(),rows:[{deliveryId:xrDelivery,email:mailbox('manual-stock'),password}]})).sent,1);
 assert.equal((await pool.query('select delivery_id from ready_stock_units where id=$1',[manualUnit])).rows[0].delivery_id,xrDelivery);
 await assert.rejects(xr({action:'context',anchor:{orderId:xrOrder}}),{status:409,message:'Hələ təhvil verilməyib.'});
 await pool.query("update public.payment_orders set status='cancelled' where id=$1",[xrOrder]);
 await assert.rejects(xr({action:'context'}),{status:409,message:'Sifariş ləğv edilib.'});
 console.log('PASS XR-1: stale source, corrected SKU, invalid row, exact selected unit, owner permission and concurrent send');
}finally{await mailer.stop();await pool.end();}
