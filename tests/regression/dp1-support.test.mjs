import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {SUPPORT_CHAT_VERSION} from '../../mirpanel-admin/community/support-links.mjs';
import {SUPPORT_CHAT_VERSION as browserVersion} from '../../mirpanel-admin/community/public/support-chat-version.js';
import {queueAdminSupportPush,prepareAdminSupportPush,prepareInstantSupportPush} from '../../mirpanel-admin/admin-support-push.mjs';

test('customer and staff compare the current release and polling has no composer outbox',()=>{
 const ui=readFileSync('mirpanel-admin/community/public/support-chat-ui.js','utf8');
 assert.equal(SUPPORT_CHAT_VERSION,browserVersion);
 assert.match(ui,/version===SUPPORT_CHAT_VERSION/);
 assert.doesNotMatch(readFileSync('mirpanel-admin/community/public/private-support-staff.js','utf8').split('export function supportSummaryPolling').at(-1),/outbox/);
 const settings=readFileSync('mirpanel-admin/public/admin-topup-notification.js','utf8');
 assert.match(settings,/!device.active&&restore&&!stopped&&authorized\)await subscribe\(config.publicKey,\{restoring:true\}\)/);
 assert.match(settings,/Bildirişlər sönülüdür · Yandır/);
 assert.match(settings,/if\(s&&explicit\)await s\.unsubscribe\(\)/);
});
test('redirect survives closure and newer conversations; retry after resolution reopens once',async()=>{
 const f=await supportAdminFixture(),{pool,ids}=f;
 const req={threadId:ids.a,requestId:randomUUID()};
 const pushes=[];
 const run=(action,data=req)=>supportStaff(pool,'owner',action,data,{},{onPanelPush:id=>pushes.push(id)});
 const problems=async()=> (await supportStaff(pool,'owner','list',{},{filter:'problems'})).threads.some(t=>t.id===ids.a&&t.redirected);
 try{
  await pool.query(readFileSync('supabase/migrations/202611100003_admin_topup_push.sql','utf8'));
  await createTeamStore(async()=>pool).ready();await prepareAdminSupportPush(pool);await prepareInstantSupportPush(pool);
  await pool.query("update mirpanel_community.runtime_schema_versions set applied_at=now()-interval '30 minutes' where name='admin-support-push-bd2'");
  const receipt=await run('redirect-owner');assert.equal(receipt.redirected,true);await run('redirect-owner');
  await pool.query("update mirpanel_community.support_threads set status='closed',mode='closed',assigned_to=null where id=$1",[ids.a]);
  await pool.query("insert into mirpanel_community.support_threads(id,user_id,status,mode) values($1,'a','waiting','waiting')",[randomUUID()]);
  assert.equal(await problems(),true);
  assert.equal((await supportStaff(pool,'owner','list',{},{filter:'problems',status:'waiting'})).threads.some(t=>t.id===ids.a&&t.redirected),true);
  await run('send',{threadId:ids.a,problemAction:'resolve'});
  assert.equal(await problems(),false);
  await pool.query("update mirpanel_community.support_threads set status='waiting' where id=$1",[ids.a]);
  await assert.rejects(run('redirect-owner'),{status:409});
  req.requestId=randomUUID();await run('redirect-owner');await run('redirect-owner');
  assert.equal(await problems(),true);
  assert.equal((await pool.query("select count(1)::int n from mirpanel_community.support_messages where thread_id=$1 and sender='system' and body like '%yönləndirildi%' ",[ids.a])).rows[0].n,2);
  await new Promise(r=>setImmediate(r));assert.equal(new Set(pushes).size,2);assert.equal(pushes.length,2);
  const binding='1'.repeat(64);
  await pool.query("insert into mirpanel_community.admin_push_devices(endpoint_hash,subscription_cipher,owner_id,session_hash,auth_binding,created_at,support_enabled) values($1,'fixture','owner',$2,$3,now()-interval '30 minutes',true)",['2'.repeat(64),'3'.repeat(64),binding]);
  await queueAdminSupportPush(pool,binding);await queueAdminSupportPush(pool,binding);
  assert.equal((await pool.query("select count(1)::int n from mirpanel_community.admin_support_push_jobs where message_id=$1",[pushes.at(-1)])).rows[0].n,1);
 }finally{await f.close();}
});
