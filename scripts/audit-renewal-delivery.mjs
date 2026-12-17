import fs from 'node:fs';
import path from 'node:path';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {renewalRepairReport} from '../mirpanel-admin/community/scheduled-renewals.mjs';

// Read-only production diagnostic. Only codes and fulfillment metadata leave the database.
let pool,c,stage='Render CLI configuration';
try{
 const key=fs.readFileSync(path.join(process.env.USERPROFILE,'.render/cli.yaml'),'utf8')
  .match(/^\s*key:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g,'');
 if(!key)throw Error('NO_RENDER_TOKEN');
 stage='Render configuration API';
 const response=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',
  {headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('HTTP '+response.status);
 const env=new Map((await response.json()).map(x=>[x.envVar.key,x.envVar.value]));
 const connectionString=env.get('COMMUNITY_DATABASE_URL');
 if(!connectionString)throw Error('MISSING_DB_CONFIGURATION');
 stage='PostgreSQL read-only connection';
 pool=new pg.Pool({connectionString,ssl:{rejectUnauthorized:true,ca:env.get('COMMUNITY_DATABASE_CA')},max:1,connectionTimeoutMillis:8000,statement_timeout:8000});
 c=await pool.connect();await c.query('begin read only');
 stage='read-only order inspection';
 const sql=`select o.order_code::text code,o.product_title product,o.plan_name plan,o.status,
  o.payment_confirmed,o.service_expires_on::text expires_on,o.checkout_snapshot->'items'->0->>'renewalKind' kind,
  o.checkout_snapshot->'items'->0->>'renewalDueAt' saved_due,o.checkout_snapshot->>'previousOrderCode' previous_order,
  o.checkout_snapshot->'items'->0->>'previousOrderCode' previous_item_order,
  t.state timing_state,t.expires_at timing_expiry,r.state scheduled_state,r.due_at,r.expires_at,
  linked.order_code::text linked_order,
  (select count(*)::int from mirpanel_community.customer_order_deliveries d where d.order_id=o.id) deliveries,
  (select coalesce(jsonb_agg(e.event order by e.created_at),'[]') from mirpanel_community.renewal_events e where e.renewal_id=r.id) events
  from public.payment_orders o
  left join mirpanel_community.renewal_execution_timing t on t.order_id=o.id and t.line_index=0
  left join mirpanel_community.scheduled_renewals r on r.new_order_id=o.id or r.source_order_id=o.id
  left join public.payment_orders linked on linked.id=r.new_order_id
  where o.order_code::text=any($1) order by o.order_code`;
 console.log(JSON.stringify((await c.query(sql,[['14646','12800']])).rows));
 console.log(JSON.stringify((await renewalRepairReport(c)).map(({code,product,plan,date,issue})=>({code,product,plan,date,issue}))));
}catch(error){
 // Never print driver error details, connection strings or Render configuration.
 console.error(stage+': '+(/^HTTP \d{3}$/.test(error.message)?error.message:error.code||error.name));
 process.exitCode=1;
}finally{if(c){await c.query('rollback').catch(()=>{});c.release();}await pool?.end();}
