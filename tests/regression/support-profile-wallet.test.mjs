import assert from 'node:assert/strict';
import test from 'node:test';
import {teamRule} from '../../mirpanel-admin/team/team-access.mjs';

test('support balance reads are available to staff, wallet writes are owner-only',()=>{
 const prefix='/api/admin/community/';
 for(const role of ['staff','seller']){
  for(const operation of ['credit','debit'])assert.equal(teamRule(role,'POST',prefix+'wallet/'+operation,{},[]).allow,false);
 }
 for(const action of ['profile','balance','payments'])assert.equal(teamRule('staff','GET',prefix+'support/'+action,{},[]).allow,true);
 for(const action of ['profile','balance','payments'])assert.equal(teamRule('seller','GET',prefix+'support/'+action,{},[]).allow,false);
});
import {readFile} from 'node:fs/promises';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {creditWallet,debitWallet} from '../../mirpanel-admin/community/wallet.mjs';

test('wallet +5 and -5 are idempotent, owner-only and recorded with the reasons',{timeout:60000},async()=>{
 const f=await supportAdminFixture(),{pool,ids}=f;
 try{
  await f.db.exec(f.db.read('supabase/migrations/202611090905_admin_wallet_debit.sql'));
  const owner={id:'owner'},staff={id:'staff'},common={userId:'a',amount:'5.00',confirmed:true};
  const add={...common,reason:'Sınaq əlavəsi',requestId:f.id()};
  const subtract={...common,reason:'Sınaq çıxarışı',requestId:f.id(),expectedCents:500};
  await assert.rejects(creditWallet(pool,staff,add),{status:403});
  assert.equal(Number((await creditWallet(pool,owner,add)).after_cents),500);
  assert.equal((await creditWallet(pool,owner,add)).idempotent,true);
  await assert.rejects(debitWallet(pool,staff,subtract),{status:403});
  await assert.rejects(debitWallet(pool,owner,{...subtract,amount:'5.01'}),{status:409});
  assert.equal(Number((await debitWallet(pool,owner,subtract)).after_cents),0);
  assert.equal((await debitWallet(pool,owner,subtract)).idempotent,true);
  const balance=await supportStaff(pool,'staff','balance',{}, {id:ids.a});
  assert.equal(balance.cents,'0');
  assert.deepEqual(balance.items.map(({kind,cents,reason,actor_name})=>[kind,cents,reason,actor_name]),[
   ['admin_debit','-500',subtract.reason,'Owner'],['admin_credit','500',add.reason,'Owner']
  ]);
  await assert.rejects(supportStaff(pool,'b','balance',{}, {id:ids.a}),{status:403});
  await pool.query("update support_threads set assigned_to='owner' where id=$1",[ids.a]);
  await assert.rejects(supportStaff(pool,'staff','balance',{}, {id:ids.a}),{status:404});
 }finally{await f.close();}
});

test('profile drawer and balance workflow at 1280, 1600, 820 and 390 px',{timeout:60000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const shots=process.env.MIRPANEL_PROFILE_N_SHOTS;
 if(shots)mkdirSync(shots,{recursive:true});
 const fixture=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <link rel="stylesheet" href="/community-assets/private-support.css">
 <body style="background:#12151c;color:#e8e8ea"><main></main>
 <script type="module">
 import {mountSupportDesk} from '/community-assets/private-support-staff.js';
 const id='00000000-0000-4000-8000-000000000001',staff=location.search==='?staff';
 if(staff)window.MirpanelTeam={role:'staff'};
 let cents=0;window.writes=[];
 const rows=[{id:'1',kind:'purchase_debit',title:'Sifariş № 100',at:'2026-12-18T13:00:00Z',orderCode:'100',product:'Sınaq məhsulu',cents:'-2500'},
  {id:'2',kind:'topup_credit',title:'Balans artırıldı',at:'2026-12-18T12:00:00Z',method:'Sınaq bankı',cents:'2500'}];
 mountSupportDesk(document.querySelector('main'),{admin:true,api:async(action,_body,query='')=>{
  if(action==='list')return {owner:!staff,threads:[{id,customer:'Sınaq Müştəri',last_message:'Sınaq mesajı'}]};
  if(action==='thread')return {thread:{id,status:'new'},customerId:'fixture',customerName:'Sınaq Müştəri',canReply:true,
   customerPresence:{online:true},overview:{balanceCents:cents,orderCount:0},messages:[]};
  if(action==='profile')return {name:'Sınaq Müştəri',email:'numune@example.com',memberNumber:'1000',balanceCents:cents,spentCents:0,orderCount:0,registeredAt:'2026-12-18T12:00:00Z',specialPrices:[],orders:[]};
  if(action==='orders')return {orders:[],counts:{all:0,active:0},more:false};
  if(action==='balance'){
   const page=Number(new URLSearchParams(query).get('page'));return {id:'fixture',name:'Sınaq Müştəri',cents,
    items:page===1?rows:[{kind:'topup_credit',title:'Əvvəlki əməliyyat',at:'2026-12-16T12:00:00Z',cents:'500'}],more:page===1};
  }
  return {};
 },mutateWallet:staff?undefined:async(kind,b)=>{
  writes.push({kind,requestId:b.requestId});const delta=Number(b.amount)*100*(kind==='credit'?1:-1);
  cents+=delta;rows.unshift({kind:'admin_'+kind,title:kind==='credit'?'Balansa əlavə edildi':'Balansdan çıxıldı',cents:delta,
   actor_name:'Sınaq admini',reason:b.reason,at:'2026-12-20T12:00:00Z'});
 }});
 </script>`;
 try{
  for(const width of [1280,1600,820,390]){
   const page=await browser.newPage({viewport:{width,height:850}});
   page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:fixture});
    if(!/^\/(community-assets\/)?[a-z0-9-]+\.(js|css)$/.test(path))return route.fulfill({status:404});
    const file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.split('/').pop():path.slice(1);
    try{return route.fulfill({body:await readFile(file),contentType:path.endsWith('.css')?'text/css':'text/javascript'});}
    catch{return route.fulfill({status:404});}
   });
   const staff=width===820;
   await page.goto('http://127.0.0.1:48397/'+(staff?'?staff':''));
   await page.locator('.ps-thread').first().click();
   if(staff){
    await page.locator('.ps-more summary').click();
    await page.getByRole('button',{name:/Müştəri profili/}).click();
   }else await page.locator('.ps-profile-trigger').click();
   const profile=page.getByRole('dialog',{name:'Müştəri profili'});
   await profile.getByText('numune@example.com').waitFor();
   const box=await profile.boundingBox();
   assert.equal(box.x,width===390?0:width-400);
   assert.equal(box.y,0);assert.equal(box.height,850);
   await profile.getByRole('tab',{name:'Sifarişlər',exact:true}).click();
   await profile.getByText('Hələ sifariş yoxdur',{exact:true}).waitFor();
   if(shots)await profile.screenshot({path:join(shots,'profile-'+width+'.png')});
   // Desktop checks the balance inside the profile, the phone and tablet the window opened from the chat: one shared part.
   const inside=width>=1280;let balance=profile;
   if(inside)await profile.getByRole('tab',{name:'Balans',exact:true}).click();
   else{
    await profile.getByRole('button',{name:'Müştəri profilini bağla'}).click();
    await page.locator('.ps-chat-overview').getByRole('button',{name:'Balans',exact:true}).click();
    balance=page.getByRole('dialog',{name:'Balans',exact:true});
   }
   await balance.getByText('Sifariş № 100').waitFor();
   if(width===390){const b=await balance.boundingBox();assert.equal(b.x,0);assert.equal(Math.round(b.y+b.height),850);}
   if(shots)await balance.screenshot({path:join(shots,'balance-'+width+'.png')});
   await balance.getByRole('button',{name:'Daha çox'}).click();
   await balance.getByText('Əvvəlki əməliyyat').waitFor();
   if(staff)assert.equal(await balance.getByRole('button',{name:'Əlavə et'}).count(),0);
   else{
    for(const [label,reason,next] of [['Əlavə et','Sınaq əlavəsi','5,00'],['Çıx','Sınaq çıxarışı','0,00']]){
     await balance.getByRole('button',{name:label,exact:true}).click();
     await balance.getByRole('textbox',{name:'Məbləğ'}).fill('5,00');
     await balance.getByRole('textbox',{name:'Səbəb'}).fill(reason);
     await balance.getByText(new RegExp('Yeni balans '+next)).waitFor();
     const submit=balance.locator('.ps-confirm');assert.equal(await submit.textContent(),label);
     if(shots&&label.includes('Əlavə'))await balance.screenshot({path:join(shots,'form-'+width+'.png')});
     await submit.click();
     const entry=balance.locator('.ps-balance-entry').first();await balance.locator('.ps-balance-actions').waitFor();
     // The reason is hidden until the row is opened.
     assert.equal(await balance.getByText(reason).count(),0);await entry.click();await balance.getByText(reason).waitFor();
    }
    assert.equal(await page.evaluate(()=>writes.length),2);
   }
   if(inside)await profile.getByRole('button',{name:'Müştəri profilini bağla'}).click();else{await balance.getByRole('button',{name:'Balansı bağla'}).click();assert.equal(await balance.count(),0);}
   assert.equal(await profile.count(),0);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
});
