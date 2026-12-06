// Owner-authorized classification only. No provider calls or money operations.
import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {linkOwnerConfirmedRenewal} from '../mirpanel-admin/community/renewal-recovery.mjs';
import {subscriptionReminderEntries} from '../mirpanel-admin/community/subscriptions.mjs';
const apply=process.argv.includes('--apply-owner-link'),out='../../outputs/renewal-exact-20261207';fs.mkdirSync(out,{recursive:true});
const key=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)[1].trim().replace(/^['"]|['"]$/g,''),r=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+key}});if(!r.ok)throw Error('Config '+r.status);
const env=Object.fromEntries((await r.json()).map(x=>[x.envVar.key,x.envVar.value])),pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},max:2,options:'-c search_path=mirpanel_community,public -c statement_timeout=20000 -c lock_timeout=5000'+(apply?'':' -c default_transaction_read_only=on')});
try{
 const fingerprint=async()=>{
  const orders=(await pool.query(`select id,order_code,status,amount,currency,payment_confirmed,payment_source,service_expires_on,duration_months,completed_at,cost_price_snapshot,profit_snapshot,profit_margin_snapshot,cost_source,cost_lines_snapshot,fulfillment_cancellation from public.payment_orders where order_code in('14247','12764') order by id`)).rows;
  const user=(await pool.query("select user_id from community_order_owners where order_id=(select id from public.payment_orders where order_code='14247')")).rows[0].user_id;
  const wallet=(await pool.query('select cents from wallet_accounts where user_id=$1',[user])).rows;
  const deliveries=(await pool.query("select id,order_id,line_index,quantity,delivered_at from customer_order_deliveries where order_id=any($1::uuid[]) order by id",[orders.map(o=>o.id)])).rows;
  return {sha256:crypto.createHash('sha256').update(JSON.stringify({orders,wallet,deliveries})).digest('hex'),orders:orders.map(o=>({orderCode:o.order_code,status:o.status,paid:o.payment_confirmed})),deliveries:deliveries.length};
 };
 const before=await fingerprint();let result=null;
 const user=(await pool.query("select u.user_id from community_order_owners u join public.payment_orders o on o.id=u.order_id where o.order_code='14247'")).rows[0].user_id;
 const sources=await subscriptionReminderEntries(pool,[user],null,undefined,true),source=sources.find(s=>s.orderCode==='12764');assert(source);
 const links=(await pool.query(`select o.order_code,r.source_id,r.base_expires_on::text,r.expires_on::text from subscription_renewals r join public.payment_orders o on o.id=r.order_id order by o.order_code`)).rows;
 const legacyScheduled=(await pool.query("select state,method,count(*)::int n from scheduled_renewals group by state,method")).rows;
 const timingSummary={linked:links.length,exact:0,unknown:0};
 const users=(await pool.query('select distinct user_id from subscription_renewals')).rows.map(r=>r.user_id);const all=[];for(let i=0;i<users.length;i+=50)all.push(...await subscriptionReminderEntries(pool,users.slice(i,i+50),null,undefined,true));
 for(const l of links){const s=all.find(s=>s.id===l.source_id);if(s?.expiresAt)timingSummary.exact++;else timingSummary.unknown++;}
 if(apply){const args={orderCode:'14247',sourceOrderCode:'12764',memberNumber:1317,actor:'owner-authorized-codex',evidence:'Owner confirmation in this chat, 2026-12-07 Asia/Baku: order 14247 renews existing Spotify subscription from order 12764 for member 1317; not a new-account purchase. Classification/link repair only.'};result=await linkOwnerConfirmedRenewal(pool,args);const repeat=await linkOwnerConfirmedRenewal(pool,args);assert.equal(repeat.changed,false);}
 const after=await fingerprint();assert.equal(after.sha256,before.sha256,'Money, status, historical duration and delivery must be unchanged');
 const proof={applied:apply,result,before,after,source:{orderCode:source.orderCode,expiresOn:source.expiresOn,expiresAt:source.expiresAt,timeSource:source.expiryTimeSource},timingSummary,legacyScheduled};fs.writeFileSync(out+'/'+(apply?'owner-link-result':'link-readonly-report')+'.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof));
}finally{await pool.end();}
