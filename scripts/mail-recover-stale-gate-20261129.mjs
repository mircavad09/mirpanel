// Narrow operational recovery after an independently accepted controlled send.
// Hold every pre-existing queued mail for review, never bulk-resend it.
import fs from 'node:fs';import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
const proof=JSON.parse(fs.readFileSync('../../outputs/mail-audit-20261129/controlled-resend.json','utf8'));
if(proof.state!=='accepted'||!proof.providerId||Date.now()-Date.parse(proof.at)>3600000)throw Error('CURRENT_PROVIDER_ACCEPTANCE_REQUIRED');
const key=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)[1].trim().replace(/^['"]|['"]$/g,'');
const r=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+key}});if(!r.ok)throw Error('Config '+r.status);const env=Object.fromEntries((await r.json()).map(x=>[x.envVar.key,x.envVar.value]));
const pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},max:1,options:'-c search_path=mirpanel_community,public -c statement_timeout=10000 -c lock_timeout=2000'});
const c=await pool.connect();try{
 await c.query('begin');await c.query('select pg_advisory_xact_lock(715321,202611)');
 const gate=(await c.query("select value from verification where id='mirpanel-resend-sending-gate' for update")).rows[0];
 const previous=JSON.parse(gate?.value||'{}');if(previous.reason!=='SEND_MONTHLY_QUOTA')throw Error('EXPECTED_STALE_MONTHLY_GATE_REQUIRED');
 const held=(await c.query("update customer_order_mail set state='failed',reason='HISTORICAL_REVIEW_REQUIRED',updated_at=now() where state='queued' and provider_id is null returning split_part(event_key,':',1) kind")).rows;
 await c.query("update verification set value=$1,\"updatedAt\"=now() where id='mirpanel-resend-sending-gate'",[JSON.stringify({nextAt:0,reason:'PROVIDER_RECOVERED_VERIFIED',verifiedAt:proof.at,providerId:proof.providerId})]);
 const owner=(await c.query('select user_id from owner_identity where id=true')).rows[0].user_id;
 await c.query("insert into community_audit(actor_id,action,target_id,reason,details) values($1,'mail.provider-recovered','resend','Cari Pro paneli və icazəli nəzarət məktubunun provayder qəbulu ilə köhnə kvota fasiləsi aradan qaldırıldı',$2)",[owner,JSON.stringify({previous,controlledProviderId:proof.providerId,held:held.length,bulkResend:false})]);
 await c.query('commit');const result={at:new Date().toISOString(),held:held.reduce((a,r)=>(a[r.kind]=(a[r.kind]||0)+1,a),{}),gateCleared:true,bulkResend:false,financialWrites:0};fs.writeFileSync('../../outputs/mail-audit-20261129/gate-recovery.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}catch(e){await c.query('rollback');throw e;}finally{c.release();await pool.end();}
