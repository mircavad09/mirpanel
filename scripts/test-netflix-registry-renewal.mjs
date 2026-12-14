import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {netflixRegistry,registryTable,renewRegistryManually,registryStockHistoryPreview,applyRegistryStockHistory,registryDecemberFix,applyRegistryDecemberFix} from '../mirpanel-admin/community/netflix-registry.mjs';
import {saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {createSellerFinance} from '../mirpanel-admin/team/seller-finance.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {netflixAccountRestock} from '../mirpanel-admin/community/netflix-account-restock.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const fixture=await shopFixture({paymentConfig:config});
try{
 const {pool,db,id,catalog,shop}=fixture,security=createPaymentSecurity(config),secret=config.tokenSecret;
 for(const name of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','netflix-room-sheets','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])
  await db.exec(db.read('mirpanel-admin/community/'+name+'.sql'));
 const netflix={id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,plans:[{label:'1 ay',months:1,price:8}]};catalog.products.push(netflix);
 const today=bakuDate(),end=shiftCalendarDays(today,30),past=shiftCalendarDays(today,-4),owner={role:'owner',login:'owner'};
 const store=createTeamStore(async()=>pool);
 const accounts={};
 for(const [role,products,login] of [['staff',[],'test-staff'],['seller',['netflix'],'test-supplier'],['seller',['ordinary'],'test-no-netflix']]){
  accounts[login]=await store.create(owner,{login,password:'Test-Pass-123',role,products});
 }
 const seller={role:'seller',id:accounts['test-supplier'].id};
 const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security,secret});
 const format=d=>d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4);
 const card=(email,name='1')=>({requestId:id(),email,password:'Test-Pass-123',name,pin:'0001'});
 const ownerStock=(...cards)=>saveReadyStock(pool,security,secret,catalog,'owner',{netflixRoomCards:cards});
 const sellerStock=(...cards)=>finance.stock(seller,{productId:'netflix',index:0,planSignature:signature(netflix.plans[0]),netflixRoomCards:cards});
 const get=async(email)=>{const a=(await registryTable(pool,security)).accounts.filter(a=>a.email.toLowerCase()===email);assert.equal(a.length,1);return a[0];};
 const count=group=>pool.query('select count(*)::int n from netflix_account_renewals where account_key=(select account_key from netflix_room_groups where id=$1)',[group]).then(r=>r.rows[0].n);
 const email='renewed@example.com';
 await netflixRegistry(pool,security,secret,'owner',{action:'save',email,password:'Test-Pass-123',endsOn:format(past)});
 const original=(await get(email)).id;
 const first=card(email);
 await ownerStock(first,card(email,'2'));await ownerStock(first,card(email,'2'));
 let account=await get(email);
 assert.equal(account.id,original);assert.equal(account.endsOn,end);assert.equal(await count(original),1);
 assert.equal((await pool.query('select count(*)::int n from netflix_room_groups')).rows[0].n,1);
 assert.equal(account.roomList.filter(r=>r.sellable).length,2);
 console.log('T1 PASS owner stock refresh and replay');
 const buyer={user:'a'},basket='a'.repeat(64),item={productId:'ordinary',planIndex:0,quantity:1};
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 const quote=await shop.quote(buyer,[item],basket);
 const {orderId}=await shop.checkout(buyer,basket,{requestId:id(),mode:'wallet',items:[{...item,termsVersion:quote.items[0].termsVersion}],consentAccepted:true});
 const bound=account.roomList[0].id,delivery=id(),customerEnd=shiftCalendarDays(today,15);
 await pool.query("update public.payment_orders set service_expires_on=$2,product_id='netflix' where id=$1",[orderId,customerEnd]);
 await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,$3,'test')",[delivery,orderId,security.encryptSecret('{}')]);
 await pool.query('update netflix_room_units set delivery_id=$2 where id=$1',[bound,delivery]);
 const baseline=(await pool.query('select service_expires_on::text d from public.payment_orders where id=$1',[orderId])).rows[0].d;
 await pool.query('update netflix_room_groups set starts_on=$2::date-30,ends_on=$2 where id=$1',[original,past]);
 await pool.query('update netflix_room_units set stock_ends_on=$2 where group_id=$1',[original,past]);
 await sellerStock(card('   RENEWED@EXAMPLE.COM  ','2'));account=await get(email);
 assert.equal(account.id,original);assert.equal(account.endsOn,end);assert.equal(await count(original),2);
 assert.deepEqual(account.lastRenewal,{renewedOn:today,actorLabel:'test-supplier',actorRole:'seller'});
 assert.equal(account.roomList.find(r=>r.id===bound).sellable,false);
 assert.equal(account.roomList.filter(r=>r.sellable).length,1);
 console.log('T2/T4 PASS seller renewal and normalized Gmail');
 assert.equal((await pool.query('select service_expires_on::text d from public.payment_orders where id=$1',[orderId])).rows[0].d,baseline);
 console.log('T5 PASS customer expiry unchanged');
 const fresh=card('fresh@example.com');await ownerStock(fresh);
 const other=await get(fresh.email);assert.equal(other.endsOn,end);assert.notEqual(other.id,original);assert.equal(await count(other.id),1);
 console.log('T3 PASS new Gmail');
 const restockEmail='restock@example.com',sheetEnd=shiftCalendarDays(today,41);
 const sheet=[1,2,3,4,5].map(i=>['',i+' 0001',restockEmail,'Test-Pass-123',format(sheetEnd),'']);
 const restock=input=>netflixAccountRestock(pool,security,secret,'owner',{email:restockEmail,...input},async()=>sheet);
 const preview=await restock({action:'preview'});
 assert.ok(preview.found&&preview.completeNumbers);
 const payload={accountId:preview.accountId,revision:preview.revision,password:'Test-Pass-123',passwordVerified:true,stockEndsOn:preview.stockEndsOn};
 const proof=await restock({action:'verifyPassword',...payload});
 const confirm={action:'confirm',...payload,requestId:id(),passwordProof:proof.passwordProof};
 await restock(confirm);assert.equal((await restock(confirm)).replayed,true);
 const restocked=await get(restockEmail);assert.equal(restocked.endsOn,end);assert.equal(await count(restocked.id),1);
 console.log('T1 PASS owner account-restock confirmation');

 const reply=()=>({status:0,headers:{},value:null,setHeader(key,value){this.headers[key]=value;},writeHead(status,headers){this.status=status;Object.assign(this.headers,headers);},end(value){this.value=value;}});
 const json=(res,status,value,headers)=>{res.status=status;res.value=value;Object.assign(res.headers,headers);};
 const batchOptions={targets:Array.from({length:5},(_,i)=>[' NUMUNE+'+i+' ',i<2?'2026-12-10':'2026-12-13'])};
 const http=createTeamHttp({store,registry:()=>registryTable(pool,security),registryRenew:input=>renewRegistryManually(pool,input),registryHistory:input=>input?applyRegistryStockHistory(pool,security,input):registryStockHistoryPreview(pool,security),
  registryDecember:input=>input?applyRegistryDecemberFix(pool,security,input,batchOptions):registryDecemberFix(pool,security,batchOptions),secret:'synthetic-local-session-secret',json,sameOrigin:()=>true,isOwnerSession:req=>req.owner===true,
  ownerMutation:(req,res)=>{if(req.headers['x-csrf-token']==='fixture')return true;json(res,403,{});return false;},readRawBody:async req=>Buffer.from(JSON.stringify(req.payload??{}))});
 const url='/api/team/netflix-registry',open=async(headers,owner=false,method='GET')=>{const res=reply(),route=owner?'/api/admin/team/netflix-registry':url;assert.ok(await http.handle({method,url:route,headers,owner},res,route));return res;};
 assert.equal((await open({},true)).status,200);assert.equal((await open({})).status,403);
 for(const [login,allowed] of [['test-staff',true],['test-supplier',true],['test-no-netflix',false]]){
  const res=reply();await http.handle({method:'POST',url:'/api/team/login',headers:{},payload:{login,password:'Test-Pass-123'}},res,'/api/team/login');
  assert.equal(res.status,200);const headers={cookie:res.headers['Set-Cookie'].split(';')[0]};
  const read=await open(headers);assert.equal(read.status,allowed?200:403);
  if(allowed){assert.equal(read.headers['Cache-Control'],'private, no-store');assert.equal(read.value.accounts.find(a=>a.id===original).password,'Test-Pass-123');}
  assert.equal((await open(headers,false,'POST')).status,403);
  const denied=reply(),ownerUrl='/api/admin/team/netflix-registry';
  await http.handle({method:'POST',url:ownerUrl,headers},denied,ownerUrl);assert.equal(denied.status,403);
  for(const method of ['GET','POST'])for(const path of [url,ownerUrl])for(const action of ['stockHistory','decemberFix']){
   const route=path+'?'+action+'=1',result=reply();
   await http.handle({method,url:route,headers},result,path);assert.equal(result.status,403);
  }
  const shell=reply();await http.handle({method:'GET',headers},shell,'/api/team/shell.js');
  assert.equal(shell.value.includes('["netflixAccounts","Netflix hesabları"]'),allowed);
 }
 console.log('T6 PASS authorized GET and scoped menu; mutations denied');
 await pool.query('update netflix_room_groups set starts_on=$2::date-30,ends_on=$2 where id=$1',[original,past]);
 const before=await registryTable(pool,security),expired=d=>d.accounts.filter(a=>a.endsOn<=today).length;
 assert.equal(before.accounts.find(a=>a.id===original).status,'expired');
 const renewedOn=shiftCalendarDays(today,-1),newEnd=shiftCalendarDays(renewedOn,30);
 const payloadManual={id:original,renewedOn,expectedEndsOn:past},ownerUrl='/api/admin/team/netflix-registry';
 const post=async csrf=>{const res=reply();await http.handle({method:'POST',url:ownerUrl,owner:true,headers:csrf?{'x-csrf-token':'fixture'}:{},payload:payloadManual},res,ownerUrl);return res;};
 assert.equal((await post(false)).status,403);
 const saved=await post(true);assert.equal(saved.status,200);assert.equal(saved.value.endsOn,newEnd);
 assert.equal((await post(true)).value.replayed,true);
 const after=await registryTable(pool,security),manual=after.accounts.find(a=>a.id===original);
 assert.equal(manual.status,'active');assert.equal(manual.endsOn,newEnd);assert.equal(manual.lastRenewal.source,'owner_manual_backfill');
 assert.equal(expired(after),expired(before)-1);
 assert.equal(await count(original),3);
 assert.equal((await pool.query('select service_expires_on::text d from public.payment_orders where id=$1',[orderId])).rows[0].d,baseline);
 assert.equal((await pool.query("select count(*)::int n from team_audit_log where action='netflix.registry_manual_renewal' and target=$1 and detail->>'source'='owner_manual_backfill'",[original])).rows[0].n,1);
 console.log('Manual renewal PASS: owner+CSRF, +30 days, one audit and renewal, expired counter reduced, customer expiry unchanged');
 const stockOn=shiftCalendarDays(today,-1),oldEnds=shiftCalendarDays(today,-4),oldInsert=shiftCalendarDays(today,-40);
 const make=async email=>{
  await netflixRegistry(pool,security,secret,'owner',{action:'save',email,password:'Test-Pass-123',endsOn:format(oldEnds)});
  const {id:group}=await get(email),room=id();
  await pool.query("update netflix_room_groups set created_at=($2::date::timestamp at time zone 'Asia/Baku') where id=$1",[group,oldInsert]);
  await pool.query(`insert into netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher,availability,stock_ends_on)
   select $1,id,account_key,'1','1',$2,'available',ends_on from netflix_room_groups where id=$3`,[room,security.encryptSecret(JSON.stringify({id:room,pin:'0001'})),group]);
  return {group,room};
 };
 const inserted=await make('numune@example.com'),older=await make('fixture-older@example.com');
 await pool.query('update netflix_room_units set delivery_id=null where id=$1',[bound]);
 await pool.query('update netflix_room_units set delivery_id=$2 where id=$1',[inserted.room,delivery]);
 const stockEvent=async(group,added,day)=>{
  await pool.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata,created_at)
   values('admin','fixture','netflix.direct_stock_saved','netflix_stock_request',$1,$2,($3::date::timestamp at time zone 'Asia/Baku'))`,[id(),{result:{groupIds:[group],added}},day]);
 };
 await stockEvent(inserted.group,1,oldInsert);
 await stockEvent(older.group,1,shiftCalendarDays(oldEnds,-1));
 await stockEvent(older.group,0,stockOn); // A no-op is not a stock addition.
 await stockEvent(inserted.group,1,stockOn);
 // 20:30 UTC on the prior day belongs to stockOn in Baku.
 await pool.query(`update public.payment_audit_log set created_at=created_at+interval '30 minutes'
  where action='netflix.direct_stock_saved' and metadata#>'{result,groupIds}' ? $1
  and (created_at at time zone 'Asia/Baku')::date=$2`,[inserted.group,stockOn]);
 const history=async(payload,csrf=true)=>{
  const res=reply();
  await http.handle({method:payload?'POST':'GET',url:ownerUrl+'?stockHistory=1',owner:true,headers:csrf?{'x-csrf-token':'fixture'}:{},payload},res,ownerUrl);
  return res;
 };
 assert.equal(await count(inserted.group),0);
 const stockPreview=await history();assert.equal(stockPreview.status,200);
 const proposed=stockPreview.value.proposals.find(p=>p.id===inserted.group);
 assert.deepEqual(proposed,{id:inserted.group,localPart:'numune',endsOn:oldEnds,stockOn,newEndsOn:shiftCalendarDays(stockOn,30),rooms:1});
 if(today==='2026-12-14')assert.equal(proposed.newEndsOn,'2027-01-12');
 assert(!stockPreview.value.proposals.some(p=>p.id===older.group));
 assert.equal(await count(inserted.group),0);
 const selection={selected:[{id:proposed.id,stockOn:proposed.stockOn,endsOn:proposed.endsOn}]};
 assert.equal((await history(selection,false)).status,403);
 assert.equal((await history({...selection,selected:[{...selection.selected[0],stockOn:oldEnds}]})).status,409);
 assert.deepEqual((await history(selection)).value,{applied:1,skipped:0});
 assert.deepEqual((await history(selection)).value,{applied:0,skipped:1});
 assert.equal(await count(inserted.group),1);
 const fixed=await get('numune@example.com');assert.equal(fixed.status,'active');assert.equal(fixed.endsOn,proposed.newEndsOn);
 assert.equal(fixed.lastRenewal.source,'stock_history_backfill');
 assert.equal((await pool.query('select service_expires_on::text d from public.payment_orders where id=$1',[orderId])).rows[0].d,baseline);
 assert.equal((await pool.query("select count(*)::int n from team_audit_log where target=$1 and detail->>'source'='stock_history_backfill'",[inserted.group])).rows[0].n,1);
 console.log('Stock history PASS: latest Baku date, preview never writes, stale confirmation rejected, single renewal + audit, older history skipped and customer dates unchanged');
 const emails=Array.from({length:5},(_,i)=>'numune+'+i+'@example.com');
 const batch=async(method,payload,csrf=true)=>{
  const res=reply();await http.handle({method,url:ownerUrl+'?decemberFix=1',owner:true,headers:csrf?{'x-csrf-token':'fixture'}:{},payload},res,ownerUrl);return res;
 };
 assert.equal((await batch('GET')).value.proposals.filter(p=>p.status==='missing').length,5);
 const testGroups=[];
 for(const email of emails)testGroups.push(await make(email));
 const list=(await batch('GET')).value.proposals;
 assert.equal(list.filter(p=>p.status==='ready').length,5);
 assert.deepEqual(list.map(p=>p.endsOn),['2027-01-09','2027-01-09','2027-01-12','2027-01-12','2027-01-12']);
 assert.equal(await count(testGroups[0].group),0);
 assert.equal((await batch('POST',{confirm:true},false)).status,403);
 assert.equal((await batch('POST',{})).status,400);
 assert.equal((await batch('POST',{confirm:true,reviewed:[]})).status,409);
 const confirmBatch={confirm:true,reviewed:list.map(({id,currentEndsOn})=>({id,currentEndsOn}))};
 assert.deepEqual((await batch('POST',confirmBatch)).value,{applied:5,already:0,missing:0,skipped:0});
 assert.deepEqual((await batch('POST',confirmBatch)).value,{applied:0,already:5,missing:0,skipped:0});
 for(let i=0;i<5;i++){assert.equal(await count(testGroups[i].group),1);assert.equal((await get(emails[i])).endsOn,list[i].endsOn);}
 assert.equal((await pool.query('select service_expires_on::text d from public.payment_orders where id=$1',[orderId])).rows[0].d,baseline);
 console.log('T4/T5 PASS: five normalized synthetic accounts, matching dates, one renewal per account, unchanged subscription, staff/seller denied');
}finally{await fixture.close();}
