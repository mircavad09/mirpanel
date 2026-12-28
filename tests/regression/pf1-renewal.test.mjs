// PF-1: the balance card (enough, short, unknown price) and "Yenilə" → package → terms → one cart line, no money taken.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile,addOrder,signedIn,bakuDay,day} from './pf1-site.mjs';

const item=(productId,title)=>({productId,title,planName:'1 ay',sourcePlanKey:'0',unitCents:349});
test('renewal fills the cart once and never takes the balance',{timeout:100000},async()=>{
 const site=await openProfile({seed:async f=>({prime:await addOrder(f,'p1',{at:day(-25),expiresOn:bakuDay(5),items:[item('prime','Sınaq abunəsi')]})})}),O=site.front.origin,{pool,data:o}=site;
 const wallet=cents=>pool.query("insert into mirpanel_community.wallet_accounts(user_id,cents) values('p1',$1) on conflict(user_id) do update set cents=excluded.cents",[cents]);
 const state=async()=>(await pool.query("select (select cents from mirpanel_community.wallet_accounts where user_id='p1') cents,(select count(*)::int from mirpanel_community.wallet_ledger where user_id='p1') moves,(select count(*)::int from public.payment_orders) orders,(select count(*)::int from mirpanel_community.shop_checkouts) checkouts")).rows[0];
 const drafts=async()=>(await pool.query("select plan_index,renewal->>'id' id from mirpanel_community.shop_drafts where user_id='p1' and removed_at is null")).rows;
 try{
  await wallet(1250);
  const c=await site.context(),page=await c.newPage(),summary=page.locator('.subs-summary'),open=async()=>{await page.goto(O+'/profil?tab=abuneliklerim');await page.locator('.subs-card').first().waitFor();return (await summary.innerText()).replace(/\s+/g,' ');};
  let text=await open();assert(text.includes('Balansınız çatır')&&text.includes('3,49 ₼'),text);
  await wallet(100);text=await open();assert(text.includes('2,49 ₼ çatmır')&&!text.includes('çatır'),text);
  const before=await state(),row=(await (await signedIn(site))('/api/payments/shop/subscriptions')).data.subscriptions.find(r=>r.orderCode===o.prime.code);
  for(let turn=1;turn<=2;turn++){
   await open();await page.locator('.subs-card[data-subscription-id="'+row.id+'"] .subs-renew').click();const box=page.locator('dialog.subs-package-picker[open]');
   await box.locator('[data-plan-index="0"]').waitFor();const seen=await box.innerText();assert(seen.includes('Balansınız')&&seen.includes('1,00 ₼')&&seen.includes('2,49 ₼ çatmır'),seen);
   await box.locator('[data-plan-index="0"]').click();const agree=box.locator('input[type=checkbox]'),add=box.getByRole('button',{name:'Səbətə əlavə et'});
   if(await agree.count()){assert.equal(await add.isDisabled(),true,'the terms come first');await box.locator('.mpa-agree').click();await add.click();}
   await box.waitFor({state:'detached'}).catch(async e=>{throw Error(await box.innerText()+' '+e.message);});
   assert.deepEqual(await drafts(),[{plan_index:0,id:row.id}],'one cart line after '+turn);assert.deepEqual(await state(),before,'no money, no order');
  }
  await addOrder(site.fixture,'p1',{at:day(-24),expiresOn:bakuDay(6),items:[item('canva','Qiymətsiz abunə')]});await wallet(900000);
  text=await open();assert(!text.includes('çatır'),'an unknown price never promises enough: '+text);assert(text.includes('qiyməti məlum deyil'),text);
  assert.deepEqual(site.errors,[]);
 }finally{await site.close();}
});
