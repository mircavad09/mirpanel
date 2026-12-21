import test from 'node:test';
import assert from 'node:assert/strict';
import {createTeamNotifyWorker} from '../../mirpanel-admin/team/team-notify-worker.mjs';

test('30 low products produce one digest per recipient',async()=>{
 const calls=[],member={id:'synthetic-staff',role:'staff',notify_stock:true,stock_threshold:3};
 const settings={pool:async()=>({query:async sql=>({rows:sql.includes('team_product_access')?[]:[member]})}),notify:async()=>{throw Error('unexpected direct email')}};
 const worker=createTeamNotifyWorker({settings,queueStockDigest:async(...args)=>calls.push(args),readStock:async()=>({products:Array.from({length:30},(_,i)=>({id:'product-'+i,title:'Test '+i,readyTotal:1,plans:[{index:0,title:'1 ay',ready:1,readyManaged:true}]}))}),now:()=>new Date('2026-12-22T00:00:00+04:00')});
 await worker.wake();
 assert.equal(calls.length,1);
 assert.equal(calls[0][1].length,30);
});
import {createSellerNotifications} from '../../mirpanel-admin/team/seller-notifications.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamSettings} from '../../mirpanel-admin/team/team-settings.mjs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {stockDigestMail} from '../../mirpanel-admin/team/seller-notice-email.mjs';

test('persistent stock digest: recipient scope, restart, concurrent scan, recovery and transport failure',async()=>{
 const {pool,close}=await shopFixture();
 try{
  const store=createTeamStore(async()=>pool),actor={role:'owner',login:'synthetic-owner'};
  const staff=await store.create(actor,{login:'synthetic-staff',role:'staff',password:'Test-Pass-123',products:[]});
  const seller=await store.create(actor,{login:'synthetic-seller',role:'seller',password:'Test-Pass-123',products:['product-0','product-1']});
  const settings=createTeamSettings({getPool:async()=>pool,send:async()=>{throw Error('unexpected email')},origin:'https://example.test'});
  await settings.pool();
  await pool.query('insert into team_notify_settings(account_id,email,email_verified_at,notify_stock) values($1,$2,now(),true),($3,$4,now(),true)',[staff.id,'staff@example.test',seller.id,'seller@example.test']);
  const items=Array.from({length:30},(_,index)=>({productId:'product-'+index,product:'Test '+index,plan:'Monthly',count:1}));
  let messages=[],fails=false,at=Date.now();
  const make=()=>createSellerNotifications({pool,now:()=>new Date(at),log:()=>{},readStock:async()=>({items,observedAt:new Date(at).toISOString()}),send:async(_kind,message)=>{if(fails)throw Error('synthetic failure');messages.push(message);return {id:'synthetic'};}});
  const one=make(),two=make();
  await one.initialize();await two.initialize();
  await Promise.all([one.queueStockDigest(staff.id,items),two.queueStockDigest(staff.id,items)]);
  await one.dispatch();await two.dispatch();
  assert.equal(messages.length,1);assert.match(messages[0].subject,/30/);
  assert.match(messages[0].textBody,/Test 29/);
  await Promise.all([one.observe(),two.observe()]);await one.dispatch();await two.dispatch();
  assert.equal(messages.length,2);assert.match(messages[1].subject,/2 products/);assert.doesNotMatch(messages[1].textBody,/Test 29/);
  const restarted=make();await restarted.initialize();
  await restarted.queueStockDigest(staff.id,items);await restarted.observe();await restarted.dispatch();
  assert.equal(messages.length,2);
  at+=1000;items[0].count=5;await restarted.queueStockDigest(staff.id,items);
  at+=1000;items[0].count=1;await restarted.queueStockDigest(staff.id,items);await restarted.dispatch();
  assert.equal(messages.length,3);assert.match(messages[2].subject,/\(1 /);
  at+=86400001;await restarted.queueStockDigest(staff.id,items);await restarted.dispatch();
  assert.equal(messages.length,4);assert.match(messages[3].subject,/30/);
  at+=86400001;fails=true;await restarted.queueStockDigest(staff.id,items);await restarted.dispatch();
  const failed=(await pool.query("select count(*)::int n from seller_notifications where kind='stock' and status='failed' and sent_at is null")).rows[0].n;
  assert.equal(failed,1);assert.equal(messages.length,4);
 }finally{await close();}
});

test('digest template counts products, includes variants and escapes synthetic labels',()=>{
 const result=stockDigestMail([{productId:'p',product:'Test <script>',plan:'Monthly',count:1},{productId:'p',product:'Test <script>',plan:'Annual',count:0}],{role:'seller',gmail:'numune@example.com'});
 assert.match(result.subject,/1 products/);assert.match(result.htmlBody,/&lt;script&gt;/);assert.match(result.textBody,/Annual/);
});
