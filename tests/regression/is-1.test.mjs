import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {CLIENT_ROUTES,teamRule} from '../../mirpanel-admin/team/team-access.mjs';
import {spotifyOwnOrder} from '../../mirpanel-admin/team/spotify-two-sellers.mjs';

test('support detail and redirect are staff-only team routes',()=>{
 const prefix='/api/admin/community/support/';
 for(const [method,path] of [['GET','order'],['POST','redirect-owner'],['POST','config'],['POST','return-ai']]){
  for(const role of ['staff','seller']){
   const expected=role==='staff'&&['order','redirect-owner'].includes(path);
   assert.equal(teamRule(role,method,prefix+path,{}).allow,expected,role+' '+path);
   assert.equal(CLIENT_ROUTES[role].some(([verb,rule])=>verb===method&&new RegExp(rule).test(prefix+path)),expected);
  }
 }
 assert.equal(teamRule('staff','POST',prefix+'redirect-owner',{}).audit,'support.redirect-owner');
});

test('Spotify own-account claims cover more than one purchased unit',()=>{
 const order={product_id:'spotify',product_title:'Spotify Öz hesabınız',plan_name:'1 ay',quantity:2,payment_confirmed:true,status:'approved'};
 assert.equal(spotifyOwnOrder(order),true);
});

test('Netflix expiry badge distinguishes today from yesterday',()=>{
 const source=readFileSync('mirpanel-admin/public/netflix-registry-admin.js','utf8');
 assert.doesNotMatch(source,/a\.days<=0/);
 assert.match(source,/Bu gün bitir/);
});

test('staff order details fail closed on rejected audit or blocked access',{timeout:60000},async()=>{
 const [{supportAdminFixture},{supportOrderDetail,supportStaff,supportCustomer},{createTeamStore}]=await Promise.all([
  import('../../scripts/support-admin-fixture.mjs'),
  import('../../mirpanel-admin/community/private-support.mjs'),
  import('../../mirpanel-admin/team/team-store.mjs')
 ]);
 const f=await supportAdminFixture(),{pool,security,ids,orders,id}=f;
 const store=createTeamStore(async()=>pool);
 try{
  const staff=await store.create({role:'owner',login:'fixture'},{login:'fixture.staff',role:'staff',password:'Test-Pass-123'});
  const team={id:staff.id,role:'staff',version:1};
  const view=(thread=ids.a,order=orders.a,member=team)=>supportOrderDetail(pool,'owner',thread,order,security,{team:member});
  const detail=await view();
  assert(detail.deliveries.some(delivery=>delivery.fields.some(field=>field.value==='FAKE-DELIVERY-SECRET')));
  assert.equal((await pool.query("select count(*)::int n from mirpanel_community.team_audit_log where actor_id=$1 and action='support.order-view' and target=$2",[team.id,orders.a])).rows[0].n,1);
  await assert.rejects(view(ids.a,orders.d),{status:404});
  await assert.rejects(view(ids.a,orders.a,{...team,role:'seller'}),{status:403});
  await pool.query(`create function reject_fixture_view() returns trigger language plpgsql as $$begin
     if new.action='support.order-view' then raise exception 'fixture audit failure'; end if;
     return new;
   end;$$;
   create trigger reject_fixture_view before insert on mirpanel_community.team_audit_log for each row execute function reject_fixture_view()`);
  await assert.rejects(view(),/fixture audit failure/);
  await store.update({role:'owner',login:'fixture'},team.id,{blocked:true});
  await assert.rejects(view(),{status:403});
  const redirect={threadId:ids.a,requestId:id()};
  await supportStaff(pool,'owner','redirect-owner',redirect);
  await supportStaff(pool,'owner','redirect-owner',redirect);
  const current=await supportCustomer(pool,f.identities.a,'thread',{}, {id:ids.a});
  assert.equal(current.thread.operatorName,'MirPanel');
  assert.equal(current.messages.filter(m=>m.body==='Mesajınız adminə yönləndirildi. Sizə cavab verəcək.').length,1);
 }finally{await f.close();}
});

test('Netflix counts and rows agree at Baku midnight on desktop and mobile',{timeout:45000},async()=>{
 const {chromium}=await import('playwright');
 const {mkdir}=await import('node:fs/promises');
 const out=process.env.MIRPANEL_IS1_SHOTS;
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  if(out)await mkdir(out,{recursive:true});
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:850}});
   await page.route('**/*',async route=>{
    const pathname=new URL(route.request().url()).pathname;
    if(pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><main></main><script type=module>
    import {mountNetflixRegistry} from '/netflix-registry-admin.js';
    const dates=['2026-12-24','2026-12-25','2026-12-26','2026-12-28','2026-12-29'];
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    mountNetflixRegistry(document.querySelector('main'),async()=>({today,accounts:dates.map((endsOn,i)=>({id:String(i),endsOn,email:'test'+i+'@example.test',roomList:[]}))}));
    </script>`});
    if(!/^\/[a-z.-]+\.(js|css)$/.test(pathname))return route.fulfill({status:404});
    try{return route.fulfill({contentType:pathname.endsWith('.js')?'text/javascript':'text/css',body:readFileSync('mirpanel-admin/public'+pathname)});}
    catch{return route.fulfill({status:404});}
   });
   await page.clock.setFixedTime(new Date('2026-12-25T00:00:00+04:00'));
   await page.goto('http://is.fixture/');
   await page.locator('.nrAccount').last().waitFor();
   assert.equal(await page.locator('.nrStat[data-state=expired] strong').textContent(),'1');
   assert.equal(await page.locator('.nrStat[data-state=soon] strong').textContent(),'3');
   assert.equal(await page.locator('.nrBadge').nth(1).textContent(),'Bu gün bitir');
   if(out)await page.screenshot({path:out+'/netflix-'+width+'.png'});
   await page.clock.setFixedTime(new Date('2026-12-24T23:59:00+04:00'));
   await page.reload();await page.locator('.nrAccount').last().waitFor();
   assert.equal(await page.locator('.nrStat[data-state=expired] strong').textContent(),'0');
   assert.equal(await page.locator('.nrBadge').first().textContent(),'Bu gün bitir');
   await page.close();
  }
 }finally{await browser.close();}
});


test('signed team HTTP sessions scope staff details and redirect without duplicate messages',{timeout:60000},async()=>{
 const [{createServer},{createHmac},{supportAdminFixture},{createTeamStore},{createTeamHttp},{supportOrderDetail,supportStaff}]=await Promise.all([
  import('node:http'),import('node:crypto'),import('../../scripts/support-admin-fixture.mjs'),
  import('../../mirpanel-admin/team/team-store.mjs'),import('../../mirpanel-admin/team/team-http.mjs'),
  import('../../mirpanel-admin/community/private-support.mjs')
 ]);
 const f=await supportAdminFixture(),{pool,security,ids,orders,id}=f;
 const store=createTeamStore(async()=>pool), secret='synthetic IS-1 fixture key';
 const json=(res,status,payload,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(payload));};
 const gate=createTeamHttp({store,secret,secure:false,json,sameOrigin:()=>true,safeEqual:(a,b)=>!!a&&a===b,
  readRawBody:async req=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);return Buffer.concat(chunks);}});
 const prefix='/api/admin/community/support/';
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://fixture.test');
  try{
   const result=await gate.gate(req,res,url.pathname);
   if(result?.handled)return;
   if(!result?.session)return json(res,401,{});
   const action=url.pathname.slice(prefix.length),team=result.session.team;
   if(action==='order')return json(res,200,await supportOrderDetail(pool,'owner',url.searchParams.get('id'),url.searchParams.get('order'),security,{team}));
   const input=action==='redirect-owner'?{threadId:ids.a,requestId:url.searchParams.get('requestId')}:{};
   return json(res,200,await supportStaff(pool,'owner',action,input,{}, {teamId:team.id}));
  }catch(error){return json(res,error.status||503,{});}
 });
 try{
  const owner={role:'owner',login:'fixture'};
  const staff=await store.create(owner,{login:'support.is1',role:'staff',password:'Test-Pass-123'});
  const seller=await store.create(owner,{login:'seller.is1',role:'seller',password:'Test-Pass-123',products:['spotify']});
  const sign=value=>createHmac('sha256',secret).update(value);
  const headersFor=(id,role,seconds=3600)=>{
   const payload=Buffer.from(JSON.stringify({id,r:role,v:1,exp:Math.floor(Date.now()/1000)+seconds})).toString('base64url');
   const cookie=payload+'.'+sign('team-session:'+payload).digest('base64url');
   return {cookie:'mirpanel_team='+cookie,'x-csrf-token':sign('team-csrf:'+cookie).digest('hex'),'content-type':'application/json'};
  };
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const call=(path,headers={},method='GET')=>fetch('http://127.0.0.1:'+server.address().port+prefix+path,{headers,method,...(method==='POST'?{body:JSON.stringify({threadId:ids.a,requestId:path.split('=')[1]})}:{})});
  const staffHeaders=headersFor(staff.id,'staff'),sellerHeaders=headersFor(seller.id,'seller');
  assert.equal((await call('order?id='+ids.a+'&order='+orders.a,staffHeaders)).status,200);
  assert.equal((await call('order?id='+ids.a+'&order='+orders.d,staffHeaders)).status,404);
  assert.equal((await call('order?id='+ids.a+'&order='+orders.a,sellerHeaders)).status,403);
  assert.equal((await call('order?id='+ids.a+'&order='+orders.a)).status,401);
  assert.equal((await call('order?id='+ids.a+'&order='+orders.a,headersFor(staff.id,'staff',-1))).status,401);
  const redirect='redirect-owner?requestId='+id();
  for(let attempt=0;attempt<2;attempt++)assert.equal((await call(redirect,staffHeaders,'POST')).status,200);
  const staffList=await (await call('list',staffHeaders)).json();
  assert(staffList.threads.some(t=>t.id===ids.a&&t.redirected));
  assert.equal((await pool.query("select count(*)::int n from support_messages where thread_id=$1 and body='Mesajınız adminə yönləndirildi. Sizə cavab verəcək.'",[ids.a])).rows[0].n,1);
 }finally{server.closeAllConnections();if(server.listening)await new Promise(resolve=>server.close(resolve));await f.close();}
});

test('repeated problem reporting keeps the original unanswered timestamp',{timeout:60000},async()=>{
 const [{supportAdminFixture},{createTeamV2},{orderResponseTimes}]=await Promise.all([
  import('../../scripts/support-admin-fixture.mjs'),import('../../mirpanel-admin/team/team-v2.mjs'),import('../../mirpanel-admin/team/order-info-state.mjs')
 ]);
 const f=await supportAdminFixture(),{pool,security,id}=f;
 try{
  const orderId=await f.order('a'),v2=createTeamV2(async()=>pool,{security});
  const {createTeamStore}=await import('../../mirpanel-admin/team/team-store.mjs');
  await createTeamStore(async()=>pool).ready();
  await v2.ready();
  const {rows:[order]}=await pool.query(`select id,order_code,status,completed_at,payment_confirmed,product_id,product_title,plan_name,quantity,checkout_snapshot
    from public.payment_orders where id=$1`,[orderId]);
  const owner={role:'owner',login:'fixture'};
  const report=()=>v2.report(owner,order,{requestId:id(),reason:'password',note:'Sintetik problem'});
  await report();
  const first=(await orderResponseTimes(pool,[orderId])).get(orderId).waiting_since;
  assert(first instanceof Date);
  const {adminPendingDeliveries}=await import('../../mirpanel-admin/community/order-delivery.mjs');
  const waiting=(await adminPendingDeliveries(pool,[orderId],{progress:true}))[0];
  assert.equal(+waiting.waitingSince,+first);
  await report();
  assert.equal(+(await orderResponseTimes(pool,[orderId])).get(orderId).waiting_since,+first);
  await v2.customerUpdate('a',orderId,{password:'Test-Pass-123'});
  const responded=(await orderResponseTimes(pool,[orderId])).get(orderId);
  assert.equal(responded.waiting_since,null);
  assert(responded.responded_at>=first);
  assert.equal((await adminPendingDeliveries(pool,[orderId],{progress:true}))[0]?.waitingSince,undefined);
 }finally{await f.close();}
});

test('mixed seller cards put the pending line first without delivered credentials',{timeout:45000},async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:850}});
   await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href="/admin.css"><main></main><script type=module>
    import {mountSellerOrderTabs} from '/team-seller-finance.js';
    window.MirpanelTeam={role:'seller',locale:'en'};
    const money={USD:[2,1,1],INR:[],PKR:[]};
    mountSellerOrderTabs(document.querySelector('main'),async path=>{
     if(path.endsWith('/delivered-accounts'))return {lines:[{index:1,submitted:{email:'numune@example.com',password:'Test-Pass-123'}}]};
     return {items:[{id:'mixed',code:'90001',state:'pending',createdAt:'2026-12-25T00:00:00Z',day:'2026-12-25',canDeliver:true,passwordUpdatedAt:'2026-12-25T04:00:00Z',lines:[
      {id:'prime',title:'Prime Video',plan:'1 Month',quantity:1,remaining:0,money},
      {id:'spotify',title:'Spotify',plan:'1 Month',quantity:1,remaining:1,money,delivery:{mode:'credentials'}}
     ]}],counts:{pending:1,today:0,all:0,cancelled:0},options:{products:[]},today:'2026-12-25',summary:{count:1,...money}};
    });</script>`});
    if(!/^\/[a-z.-]+\.(js|css)$/.test(path))return route.fulfill({status:404});
    try{return route.fulfill({contentType:path.endsWith('.js')?'text/javascript':'text/css',body:readFileSync('mirpanel-admin/public'+path)});}
    catch{return route.fulfill({status:404});}
   });
   await page.goto('http://is.fixture/');
   const card=page.locator('.sellerOrderCard');
   await card.waitFor({timeout:8000});
   assert.match(await card.locator('.sellerOrderProductText').textContent(),/^Spotify/);
   // SK-1: the buttons stand in one column; only the waiting product has a login and a Deliver button.
   const pending=card.locator('.sellerOrderLine');assert.equal(await pending.count(),1);
   assert.match(await pending.textContent(),/Spotify/);
   assert.equal(await card.locator('[data-seller-deliver]').count(),1);assert.equal(await card.locator('[data-team-problem]').count(),1);
   await card.getByText(/^Prime Video · (Delivered|Təhvil verildi)$/).waitFor({timeout:8000});
   assert.equal(await card.locator('.sellerCredentialHost').filter({hasText:'Prime Video'}).count(),0);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.close();
  }
 }finally{await browser.close();}
});
