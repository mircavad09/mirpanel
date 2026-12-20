import test from 'node:test';
import assert from 'node:assert/strict';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff,supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';

test('staff-only unread cutoff preserves receipts and new customer messages',{timeout:60000},async()=>{
 const f=await supportAdminFixture(),{pool,ids,identities}=f;
 try{
  const staff=(actor,action,body={},query={})=>supportStaff(pool,actor,action,body,query);
  const thread=()=>supportCustomer(pool,identities.a,'thread',{}, {id:ids.a});
  const previous=await thread();
  const old=previous.messages.find(m=>m.sender==='customer');
  assert.equal(old.read,false);
  assert(Number((await staff('owner','summary')).unread)>0);
  const {rows:[cutoff]}=await pool.query("select clock_timestamp()::text at");
  await pool.query(`insert into mirpanel_community.support_staff_reads(thread_id,actor_id,unread_after)
   select t.id,'owner',$1::timestamptz from mirpanel_community.support_threads t`,[cutoff.at]);
  assert.equal(Number((await staff('owner','summary')).unread),0);
  assert(Number((await staff('staff','summary')).unread)>0,'marker is per staff account');
  assert.equal((await staff('owner','list',{}, {filter:'unread'})).counts.unread,0);
  assert.equal((await thread()).messages.find(m=>m.id===old.id).read,false);
  assert.equal((await thread()).thread.staffReadSeq,previous.thread.staffReadSeq);
  const next=await supportCustomer(pool,identities.a,'send',{threadId:ids.a,clientId:f.id(),body:'Synthetic new message'});
  assert.equal(Number((await staff('owner','summary')).unread),1);
  const list=await staff('owner','list',{}, {filter:'unread'});
  assert.equal(list.counts.unread,1);
  assert.equal(list.threads[0].unread,1);
  const newest=next.messages.filter(m=>m.sender==='customer').at(-1);
  await staff('owner','read',{threadId:ids.a,seq:newest.seq});
  assert.equal(Number((await staff('owner','summary')).unread),0);
  assert.equal((await thread()).messages.find(m=>m.id===newest.id).read,true);
 }finally{await f.close();}
});
