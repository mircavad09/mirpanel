import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shopFixture} from './shop-test-fixture.mjs';
import {adminWalletHistory} from '../mirpanel-admin/community/admin-wallet-history.mjs';
import {recordEpointIdentifiers} from '../mirpanel-admin/epoint-identifiers.mjs';
import {ensureEpointCheckout} from '../mirpanel-admin/epoint-checkout.mjs';
import {ensureEpointPurchases} from '../mirpanel-admin/epoint-purchase.mjs';

const {chromium,webkit}=await import(process.env.MIRPANEL_PLAYWRIGHT||'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture(),{pool,id}=f,out='outputs/admin-balance-history';
fs.mkdirSync(out,{recursive:true});
const history=(query='',user='a')=>adminWalletHistory(pool,user,new URLSearchParams(query));
const postLedger=(db,{actor,user,key,cents,kind,reason})=>db.query(`with updated as (
 insert into wallet_accounts(user_id,cents) values($1,$2) on conflict(user_id) do update set cents=wallet_accounts.cents+$2 returning cents
 ) insert into wallet_ledger(actor_id,user_id,request_id,cents,before_cents,after_cents,reason,kind)
 select $3,$1,$4,$2,updated.cents-$2,updated.cents,$5,$6 from updated`,[user,cents,actor,key,reason,kind]);
try{
 await ensureEpointCheckout(pool);await ensureEpointPurchases(pool);
 await pool.query('alter table wallet_topups add column if not exists card_bank text, add column if not exists history_number bigint');
 await f.db.exec(f.db.read('mirpanel-admin/community/topup-finance.sql'));
 async function topup(user){
  const key=id();await pool.query("insert into wallet_topups(id,user_id,request_id,requested_cents,method_id,status,approved_cents) values($1,$2,$3,1000,$4,'approved',1000)",[key,user,id(),f.method]);
  await postLedger(pool,{actor:'owner',user,key,cents:1000,kind:'topup_credit',reason:'Synthetic credit'});
  return key;
 }
 await topup('a');await topup('b');
 const owner='a'.repeat(64),req={user:'a'},items=[{productId:'ordinary',planIndex:0,quantity:1}];
 const q=await f.shop.quote(req,items,owner);items[0].termsVersion=q.items[0].termsVersion;
 const wallet=await f.shop.checkout(req,owner,{items,mode:'wallet',requestId:id(),consentAccepted:true,expectedTotalCents:500});
 await postLedger(pool,{actor:'owner',user:'a',key:wallet.orderId,cents:500,kind:'purchase_refund',reason:'Synthetic refund'});
 process.env.EPOINT_PRODUCT_PURCHASES_ENABLED='true';
 process.env.EPOINT_PRODUCT_CARD_ENABLED='true';
 process.env.EPOINT_CHECKOUT_ENABLED='true';
 process.env.EPOINT_PUBLIC_KEY='synthetic';
 process.env.EPOINT_PRIVATE_KEY='synthetic';
 process.env.EPOINT_TOKEN_WIDGET_ENABLED='true';
 process.env.EPOINT_APPLE_DOMAIN_VERIFIED='true';
 process.env.EPOINT_APPLE_PAY_ENABLED='true';
 const apple=await f.shop.checkout(req,owner,{items,mode:'epoint',epointMethod:'apple-pay',requestId:id(),consentAccepted:true,expectedTotalCents:500});
 await pool.query("update epoint_purchases set paid_at=now(),transaction='synthetic-apple',state='queued',fee_cents=15 where id=$1",[apple.id]);
 await pool.query("update public.payment_orders set payment_confirmed=true,product_title='Amazon Prime Video (sınaq)' where id=$1",[apple.orderId]);
 await recordEpointIdentifiers(pool,apple.id,{status:'success',transaction:'synthetic-apple',rrn:'123456789012'});
 const declined=id();await pool.query("insert into epoint_checkout_requests(id,user_id,cents,method,purpose,state,result_status,result_code) values($1,'a',549,'birbank','purchase','declined','failed','005')",[declined]);
 const settled=id();await pool.query("insert into epoint_checkout_requests(id,user_id,cents,method,purpose,state,result_status,result_code,abandoned_at) values($1,'a',549,'card','purchase','declined','error','180',now())",[settled]);
 await pool.query("insert into topup_finance_facts(source,operation_id,event_id,kind,cents,occurred_at,evidence) values('epoint',$1,'synthetic-refund','refund',100,now(),'test evidence')",[apple.id]);
 const first=await history();
 assert.equal(Number(first.cents),1000);assert.equal(first.total,7);
 assert.equal(first.items.filter(x=>x.kind==='topup_credit').length,1);
 assert.equal(first.items.find(x=>x.method==='Kartdan karta').after_cents,'1000');
 const direct=first.items.find(x=>x.method==='Epoint → Apple Pay'&&x.kind==='purchase_debit');
 assert.equal(direct.cents,-500);assert.equal(direct.after_cents,undefined);assert.equal(direct.orderCode,apple.orderCode);assert.equal(direct.epointEvidence.rrn,'123456789012');
 assert.equal(first.items.find(x=>x.id==='refund:synthetic-refund').epointEvidence.transaction,'synthetic-apple');
 assert.equal(first.items.find(x=>x.method==='MirPanel balansı').cents,'-500');
 assert.equal(first.items.filter(x=>x.kind==='purchase_refund').length,2);
 const failure=first.items.find(x=>x.id==='payment:'+declined);assert.equal(failure.status,'failed');assert.equal(failure.cents,null);
 assert.equal(first.items.find(x=>x.id==='payment:'+settled).status,'cancelled');
 assert.equal((await history('', 'b')).total,1);
 assert.equal((await history('q=Amazon&kind=purchase_debit')).total,1);
 assert.equal((await history('from=2000-01-01&to=2000-01-01')).total,0);
 const baku=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Baku'}).format(new Date());
 assert.equal((await history('from='+baku+'&to='+baku)).total,7);
 const masked={id:'a',name:'Müştəri ••••',memberNumber:'••••',orderCount:2,lastSeen:new Date().toISOString()};
 for(const [engine,width] of [[chromium,1440],[webkit,390]]){
  const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
  try{
   const page=await browser.newPage({viewport:{width,height:1000},isMobile:width===390});
   page.setDefaultTimeout(9000); page.on('pageerror',e=>console.error(e.message)); page.on('response',r=>{if(r.status()>=400)console.error(r.status(),r.url());});
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url()),p=url.pathname;if(url.origin!=='https://mirpanel.test')return route.abort();
    if(p==='/api')return route.fulfill({json:await history(url.searchParams.toString())});
    if(p==='/fixture')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/admin.css"><body style="margin:12px"><main id="communityUsersView"></main><script type="module">
      import {mountUsers} from '/admin-wallet-users.js';
      const user=${JSON.stringify(masked)};
      await mountUsers({root:document.querySelector('main'),alive:()=>true,call:async path=>{
       if(path.startsWith('/users?'))return {users:[user],total:1};
       if(path==='/users/a')return {user,orders:[],profile:{},totalCents:0};
       if(path.startsWith('/staff-role?'))return {enabled:false};
       if(path.startsWith('/wallet?'))return fetch('/api?'+path.split('?')[1]).then(r=>r.json());
       throw Error(path);
      }});</script>`});
    const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.split('/').at(-1):p.startsWith('/admin')?'mirpanel-admin/public'+p:p.slice(1);
    if(!/^\/(?:[a-z0-9.-]+|community-assets\/[a-z0-9.-]+)\.(?:m?js|css)$/.test(p)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
    return route.fulfill({contentType:p.endsWith('.css')?'text/css':'text/javascript; charset=utf-8',body:fs.readFileSync(file)});
   });
   await page.goto('https://mirpanel.test/fixture');await page.locator('.wu-identity').click();
   const cards=page.locator('.wu-ledger-card'),appleCard=cards.filter({hasText:'Amazon Prime Video (sınaq)'}).filter({hasText:'Məhsul alındı'});
   await appleCard.waitFor();assert.equal(await appleCard.locator('.wu-ledger-change').count(),0);
   assert.equal(await cards.filter({hasText:'Kartdan karta'}).locator('.wu-ledger-change').count(),1);
   assert.equal(await cards.filter({hasText:'Uğursuz'}).locator('[data-sign=negative]').count(),0);
   await page.locator('[data-user-tab-panel=balance]').screenshot({path:out+'/balance-'+width+'.png'});
   await page.getByLabel('Əməliyyat və ya səbəb axtar').fill('Amazon');await page.getByRole('button',{name:'Axtar',exact:true}).click();
   await page.waitForFunction(()=>document.querySelectorAll('.wu-ledger-card').length===2);
   await page.getByLabel('Əməliyyat və ya səbəb axtar').fill('');await page.getByRole('button',{name:'Axtar',exact:true}).click();
   await page.waitForFunction(()=>document.querySelectorAll('.wu-ledger-card').length>=7);
   await postLedger(pool,{actor:'owner',user:'a',key:id(),cents:1,kind:'admin_credit',reason:'Sinxron sınaq '+width});
   await page.evaluate(()=>window.dispatchEvent(new Event('admin-topup-poll')));
   await page.getByText('Sinxron sınaq '+width,{exact:true}).waitFor();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   console.log('PASS '+engine.name()+' '+width+': merged history, balance details, search and automatic refresh');
  }finally{await browser.close();}
 }
 for(let i=0;i<21;i++)await postLedger(pool,{actor:'owner',user:'a',key:id(),cents:1,kind:'admin_credit',reason:'Page '+i});
 const a=await history(),b=await history('page=2');
 assert.equal(a.items.length,20);assert.equal(b.items.length,10);assert.equal(a.more,true);
 assert.equal(new Set([...a.items,...b.items].map(x=>x.id)).size,30);
 console.log('PASS database: seven initial operations, source deduplication, account scope, Bakı date, pagination; no live transactions');
}finally{await f.close();}
