// PF-1: one switch for both subscription reminder mails. Synthetic mail sender, no real address.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openProfile,addCustomer,addOrder,signedIn,bakuDay,day} from './pf1-site.mjs';
import {createCustomerOrderMailer} from '../../mirpanel-admin/community/order-delivery.mjs';
import {queueSubscriptionReminders,resolveSubscriptionReminder} from '../../mirpanel-admin/community/subscription-reminders.mjs';
import {sendNetflixReminders,ensureNetflixRegistry} from '../../mirpanel-admin/community/netflix-registry.mjs';

test('reminders are on by default and one switch stops both mails, also the waiting one',{timeout:110000},async()=>{
 const site=await openProfile({launch:false}),{pool,fixture}=site,mail=[],netflix=[],T="event_key like 'subscription-reminder:%'";
 try{
  await addCustomer(pool,{id:'p2',email:'basqa@example.com',password:'Test-Pass-123',name:'Başqa Müştəri'});
  await ensureNetflixRegistry(pool);await pool.query(await readFile(new URL('../../supabase/migrations/202611090904_topup_emails.sql',import.meta.url),'utf8'));
  const line=(productId='ordinary')=>({at:day(-20),expiresOn:bakuDay(5),items:[{productId,title:'Sınaq',planName:'1 ay'}]});
  const orders={};for(const user of ['p1','p2'])orders[user]=[await addOrder(fixture,user,line()),await addOrder(fixture,user,line('netflix'))];
  const a=await signedIn(site),turn=async enabled=>{const r=await a('/api/community/subscription-reminders',{enabled});assert.equal(r.status,200,r.text);assert.equal(r.data.enabled,enabled);};
  const queued=async()=>(await pool.query(`select m.*,l.user_id from mirpanel_community.customer_order_mail m join mirpanel_community.community_order_owners l on l.order_id=m.order_id where ${T} order by l.user_id`)).rows;
  assert.equal((await a('/api/community/account-overview')).data.settings.subscriptionReminders,true);
  assert.equal((await pool.query('select 1 from mirpanel_community.customer_profile_settings')).rowCount,0,'nothing is stored before the customer changes it');

  await turn(false);await queueSubscriptionReminders(pool);
  assert.deepEqual((await queued()).map(x=>x.user_id),['p2'],'only the other customer is queued');
  const today=bakuDay(0),room=async when=>(await sendNetflixReminders(pool,async(_,m)=>{netflix.push(m);return {id:'x'};},when)).sent;
  assert.equal(await room(today),1);assert.match(JSON.stringify(netflix[0]),/basqa@example\.com/);assert(!JSON.stringify(netflix).includes('numune@'));

  // Switched on again: today's mail is due once, earlier days do not come back.
  await turn(true);await queueSubscriptionReminders(pool,bakuDay(1));assert.deepEqual((await queued()).map(x=>x.user_id),['p2'],'four days left is not a reminder day');
  assert.equal(await room(bakuDay(1)),0);assert.equal(await room(bakuDay(2)),2);
  await queueSubscriptionReminders(pool);await queueSubscriptionReminders(pool);
  let mine=(await queued()).filter(x=>x.user_id==='p1');assert.equal(mine.length,1);assert.equal((await resolveSubscriptionReminder(pool,mine[0])).account.id,'p1');

  // Queued already, then switched off: the worker checks again and sends nothing.
  await turn(false);assert.equal(await resolveSubscriptionReminder(pool,mine[0]),null);
  await pool.query(`update mirpanel_community.customer_order_mail set next_at=now()+interval '1 year' where not (${T})`);
  const worker=createCustomerOrderMailer(pool,async(_,m)=>{mail.push(m);return {id:'synthetic-'+mail.length};},'https://mirpanel.com',{subscriptionReminders:true});
  await worker.wake();await worker.wake();
  assert.equal(mail.length,1,JSON.stringify((await queued()).map(({user_id,state,reason})=>({user_id,state,reason}))));assert(JSON.stringify(mail[0]).includes('basqa@example.com'));
  mine=(await queued()).filter(x=>x.user_id==='p1');assert.notEqual(mine[0].state,'sent');
  // The other order mails keep their way.
  await pool.query(`insert into mirpanel_community.customer_profile_settings(user_id,subscription_reminders) values('p2',false) on conflict(user_id) do update set subscription_reminders=false`);
  const before=(await pool.query(`select count(*)::int n from mirpanel_community.customer_order_mail where not (${T})`)).rows[0].n;
  await turn(true);await turn(false);
  assert.equal((await pool.query(`select count(*)::int n from mirpanel_community.customer_order_mail where not (${T})`)).rows[0].n,before);
 }finally{await site.close();}
});
