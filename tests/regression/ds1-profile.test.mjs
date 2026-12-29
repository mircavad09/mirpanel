// DS-1 (3, 5): the four parts of the customer profile and the shared balance part.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {customerPaymentHistory} from '../../mirpanel-admin/customer-payment-history.mjs';
import {data,day} from './ds1-data.mjs';
import {openPanel,STAFF,SELLER} from './hm1-panel.mjs';

test('profile: server numbers, payments, permissions, fast switching, balance work at 1280 and 390',{timeout:115000},async()=>{
 const p=await openPanel(),{pool}=p.h;
 try{
  await pool.query(await readFile('supabase/migrations/202611090905_admin_wallet_debit.sql','utf8'));
  const d=data(pool,p.h.security),t={};
  await d.person('farid','Fərid','Məmmədov',{phone:'+994500000002'});await d.person('aysel','Aysel','Quliyeva');
  t.farid=await d.say('farid','Salam');t.aysel=await d.say('aysel','Salam');
  await d.ledger('farid',2000,'admin_credit','Admin tərəfindən balans əlavə edildi',{ago:9000});
  await d.ledger('farid',-100,'admin_debit','Səbəb: ok',{ago:8000});
  const bought=await d.order('farid',{ago:600,expires:day(24)});await d.ledger('farid',-499,'purchase_debit','Sifariş',{ago:600,requestId:bought.id,actor:'farid'});
  await d.room({user:'farid'});const over=await d.account({user:'farid',title:'Canva Pro',until:day(-3)});
  const lost=await d.order('farid',{title:'Spotify Premium',cents:220,deliver:false,ago:50});await d.cancel(lost.id,'farid',{cents:220,ago:3});
  const paid=await d.attempt('farid',{paid:true,ago:9500}),bank='Kartda kifayət qədər vəsait yoxdur';
  const failed=await d.attempt('farid',{result:'failed',code:'116',message:bank,ago:9600}),checking=await d.attempt('farid',{ago:15,transaction:'te-sinaq-2'});
  for(const ago of [200,300])await d.attempt('farid',{left:true,ago});await d.attempt('farid',{ago:400});

  // Data: the same rows as the customer's own payments.
  const read=(action,q={})=>supportStaff(pool,'owner',action,{},{id:t.farid,...q});
  const pay=await read('payments'),own=await customerPaymentHistory(pool,'farid',new URLSearchParams(),{finalOnly:true});
  assert.deepEqual(pay.counts,{all:3,success:1,failed:1,left:3});
  assert.equal(pay.counts.success,own.items.filter(x=>x.status==='success').length);
  assert.deepEqual(pay.items.map(x=>[x.id,x.status,x.reason]),[[checking,'pending',null],[paid,'success',null],[failed,'failed',bank]]);
  assert.equal(pay.left.length,3);assert.deepEqual((await read('payments',{status:'failed'})).items.map(x=>x.id),[failed]);
  await assert.rejects(read('payments',{status:'x'}),{status:400});
  assert.doesNotMatch(JSON.stringify(pay),/receipt|card_mask|redirect|example\.com/);
  const profile=await read('profile'),orders=await read('orders'),balance=await read('balance');
  assert.deepEqual([profile.orderCount,profile.activeCount,profile.canPreview,profile.phone],[orders.counts.all,orders.counts.active,true,'+994500000002']);
  assert.deepEqual(balance.items.map(x=>[x.title,x.reason]),[['Geri ödəniş',null],['Sifariş № '+bought.code,null],['Balansdan çıxıldı','ok'],['Balansa əlavə edildi',null],['Balans artırıldı',null]]);
  assert.deepEqual([balance.items[4].rrn,balance.items[4].transaction],['123456789012','te-sinaq-1']);
  assert.equal((await pool.query("select reason from mirpanel_community.wallet_ledger where user_id='farid' and kind='admin_credit'")).rows[0].reason,'Admin tərəfindən balans əlavə edildi','the ledger keeps its words');

  // Permissions on the real server.
  const ask=async who=>{
   const c=await p.context();await p.login(c,who);const page=await c.newPage();await page.goto(p.h.base+'/team',{waitUntil:'domcontentloaded'});
   const result=await page.evaluate(async id=>Object.fromEntries(await Promise.all(['profile','balance','payments'].map(async a=>{const r=await fetch('/api/admin/community/support/'+a+'?id='+id);return [a,{status:r.status,data:await r.json()}];}))),t.farid);
   await c.close();return result;
  };
  const [staff,seller]=await Promise.all([ask(STAFF),ask(SELLER)]);
  for(const action of ['profile','balance','payments']){
   assert.equal(seller[action].status,403,action);assert.equal(staff[action].status,200,action);
  }
  assert.equal(staff.profile.data.canPreview,false);

  for(const width of [1280,390]){
   const c=await p.context({viewport:{width,height:850},...(width<500?{isMobile:true,hasTouch:true}:{})});await p.login(c);const page=await c.newPage();
   const calls=[];let slow=null,broken='';
   await page.route('**/api/admin/community/support/**',async route=>{
    const url=new URL(route.request().url()),action=url.pathname.split('/').at(-1);calls.push(action);
    if(broken===action)return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Sınaq xətası"}'});
    if(slow?.action===action&&url.searchParams.get('id')===slow.id)await slow.wait;
    return route.continue().catch(()=>{});
   });
   await page.goto(p.h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});
   const names={farid:'Fərid Məmmədov',aysel:'Aysel Quliyeva'},chat=async who=>{const row=page.locator(`.ps-thread[data-thread-id="${t[who]}"]`);await row.waitFor({state:'attached'});const loaded=page.waitForResponse(r=>r.url().includes('/support/thread?')&&r.url().includes(t[who]));await row.evaluate(x=>x.click());await(await loaded).finished();await page.waitForTimeout(250);await page.locator('.ps-chat-header,.ps-detail header').getByText(names[who]).first().waitFor();await page.locator('.ps-detail .ps-chat-overview').getByRole('button',{name:'Balans',exact:true}).waitFor();};
   const open=async()=>{if(width>500)await page.locator('.ps-profile-trigger').first().click();else{await page.locator('.ps-more summary').first().click();await page.getByRole('button',{name:/Müştəri profili/}).first().click();}};
   const view=page.getByRole('dialog',{name:'Müştəri profili'}),tab=name=>view.getByRole('tab',{name,exact:true}).click();
   const fits=async node=>assert.equal(await node.evaluate(n=>[n,...n.querySelectorAll('*')].filter(x=>x.scrollWidth>x.clientWidth+1&&x.clientWidth>0&&getComputedStyle(x).display!=='inline'&&!x.closest('svg')).length),0,'nothing overflows');
   await chat('farid');calls.length=0;await open();
   await view.getByText('+994500000002').waitFor();
   const box=await view.boundingBox();assert.deepEqual([box.width,box.height],[width>500?400:390,850]);
   assert.deepEqual(await view.locator('.ps-profile-stats b').allTextContents(),['36,21 ₼',(Number(profile.spentCents)/100).toFixed(2).replace('.',',')+' ₼',String(orders.counts.all),String(orders.counts.active)]);
   assert.equal(calls.includes('payments')||calls.includes('balance'),false,'a part loads only when it is opened');
   assert.equal(await view.getByText('Admin bağlayıb').count(),1);assert.equal(await view.getByText('29 gün').count(),1);await fits(view);
   assert.equal(await view.getByRole('button',{name:'Müştərinin gözündən bax'}).count(),1);
   assert.doesNotMatch(await view.textContent(),/\p{Extended_Pictographic}/u);
   await tab('Sifarişlər');await view.getByText('Digər sifarişlər').waitFor();await view.getByText('Ləğv edilib').waitFor();await view.getByText('Bitib').waitFor();await fits(view);
   broken='payments';await tab('Ödənişlər');await view.getByText('Sınaq xətası').waitFor();broken='';
   await view.getByRole('button',{name:'Yenidən cəhd et'}).click();await view.getByText('Səbəb: '+bank).waitFor();
   assert.equal(await view.getByText('Yoxlanılır').count(),1);assert.equal(await view.locator('details').evaluate(x=>x.open),false);
   assert.equal(await view.locator('summary').textContent(),'Ödəmədən çıxıb · 3 cəhd');await fits(view);
   await view.getByRole('button',{name:'Uğurlu 1'}).click();await view.getByText('Səbəb: '+bank).waitFor({state:'detached'});
   await tab('Balans');await view.getByText('Balans artırıldı').waitFor();await fits(view);
   assert.equal(await view.getByText('Admin tərəfindən balans').count(),0);
   const topup=view.locator('.ps-balance-entry',{hasText:'Balans artırıldı'});assert.equal(await view.getByText('123456789012').count(),0);
   await topup.click();await view.getByText('123456789012').waitFor();
   const copy=view.getByRole('button',{name:'RRN kopyala'});await copy.click();await view.locator('.ps-copy[data-copied]').waitFor();
   await page.waitForFunction(()=>!document.querySelector('.ps-copy[data-copied]'),null,{timeout:2500});
   await tab('Sifarişlər');await view.locator('.ps-profile-row',{hasText:'Canva Pro'}).click();
   const list=page.locator('.ps-orders-dialog');await list.waitFor();await list.getByText('Canva Pro').first().waitFor();assert.ok(over.id);
   await page.keyboard.press('Escape');await list.waitFor({state:'detached'});

   // Another conversation opened while the first profile is still loading.
   let release;slow={action:'profile',id:t.farid,wait:new Promise(ok=>{release=ok;})};
   await open();await view.getByText('Yüklənir…').waitFor();await page.keyboard.press('Escape');await view.waitFor({state:'detached'});
   if(width<500)await page.locator('.ps-back').first().click().catch(()=>{});
   await chat('aysel');await open();release();slow=null;
   await view.getByText('Aysel Quliyeva').first().waitFor();await page.waitForTimeout(300);
   assert.doesNotMatch(await view.textContent(),/Fərid|994500000002|CapCut/);await page.keyboard.press('Escape');
   if(width<500)await page.locator('.ps-back').first().click().catch(()=>{});

   // The window from the chat: add, a lost answer, the same request again, one entry.
   await chat('farid');await page.locator('.ps-chat-overview').getByRole('button',{name:'Balans',exact:true}).click();
   const win=page.getByRole('dialog',{name:'Balans',exact:true});await win.locator('.ps-balance-value').getByText('₼').waitFor();await fits(win);
   if(width>500)assert.equal((await win.boundingBox()).width,390);else{const b=await win.boundingBox();assert.deepEqual([b.x,Math.round(b.y+b.height)],[0,850]);}
   let lostOnce=true;
   await page.route('**/api/admin/community/wallet/*',async route=>{if(lostOnce){lostOnce=false;await route.fetch();return route.abort();}return route.continue();});
   const amount=async()=>Number((await pool.query("select cents from mirpanel_community.wallet_accounts where user_id='farid'")).rows[0].cents),was=await amount();
   await win.getByRole('button',{name:'Əlavə et',exact:true}).click();await win.getByRole('textbox',{name:'Məbləğ'}).fill('0');assert.equal(await win.locator('.ps-confirm').isDisabled(),true);
   await win.getByRole('textbox',{name:'Məbləğ'}).fill('5');await fits(win);await win.locator('.ps-confirm').dblclick();
   await win.getByRole('button',{name:'Yenidən yoxla'}).click();await win.locator('.ps-balance-actions').waitFor();
   assert.equal(await amount(),was+500,'one entry after a repeat');
   await win.getByRole('button',{name:'Çıx',exact:true}).click();await win.getByRole('textbox',{name:'Məbləğ'}).fill('9999');
   assert.equal(await win.locator('.ps-confirm').isDisabled(),true);assert.equal(await win.getByText('Balans kifayət etmir').count(),1);
   await win.getByRole('textbox',{name:'Məbləğ'}).fill('5');await win.locator('.ps-confirm').click();await win.locator('.ps-balance-actions').waitFor();
   assert.equal(await amount(),was);
   await c.close();
  }
  assert.deepEqual(p.errors,[]);
 }finally{await p.close();}
});
