import fs from 'node:fs';import assert from 'node:assert/strict';import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {renewalRecoveryReport,applyRenewalRecovery,publicRecoveryReport} from '../mirpanel-admin/community/renewal-recovery.mjs';
const key=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g,'');
const e=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(30000)});assert(e.ok);const env=Object.fromEntries((await e.json()).map(x=>[x.envVar.key,x.envVar.value]));
const host='https://mirpanel-frankfurt.onrender.com',login=await fetch(host+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:env.ADMIN_USERNAME,password:env.ADMIN_PASSWORD}),signal:AbortSignal.timeout(30000)});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
const pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},max:1,connectionTimeoutMillis:20000}),out='../../outputs/renewal-classification-20261206';fs.mkdirSync(out,{recursive:true});
try{const state=await fetch(host+'/api/admin/state',{headers:{Cookie:cookie},signal:AbortSignal.timeout(60000)});assert.equal(state.status,200);const catalog=(await state.json()).data;assert(catalog?.products?.length);
 const c=await pool.connect();let report;try{await c.query('begin read only');report=await renewalRecoveryReport(c,catalog);await c.query('rollback');}finally{c.release();}
 const publicReport=publicRecoveryReport(report),expectedOrders=report.rows.filter(r=>r.decision==='confirmed').map(r=>r.order_code);console.log(JSON.stringify({readOnly:true,expectedOrders,...publicReport},null,2));
 if(!process.argv.includes('--apply'))fs.writeFileSync(out+'/classification-plan.json',JSON.stringify({expectedOrders,...publicReport},null,2));
 else{
  const plan=JSON.parse(fs.readFileSync(out+'/classification-plan.json'));assert.deepEqual(expectedOrders.sort(),plan.expectedOrders.sort());
  const codes=[...new Set([...plan.expectedOrders,...report.rows.filter(r=>r.decision==='confirmed').map(r=>String(r.source.orderCode))])];
  const fingerprint=async()=> (await pool.query(`select md5(jsonb_agg(jsonb_build_object('order',to_jsonb(o)-'checkout_snapshot'-'updated_at','items',o.checkout_snapshot->'items','deliveries',(select jsonb_agg(to_jsonb(d) order by d.id) from mirpanel_community.customer_order_deliveries d where d.order_id=o.id),'refunds',(select jsonb_agg(to_jsonb(w) order by w.id) from mirpanel_community.wallet_ledger w where w.request_id=o.id)) order by o.id)::text) hash from public.payment_orders o where o.order_code=any($1::text[])`,[codes])).rows[0].hash;
  const before=await fingerprint(),actor=(await pool.query('select user_id from mirpanel_community.owner_identity where id=true')).rows[0]?.user_id;assert(actor);
  const result=await applyRenewalRecovery(pool,catalog,actor,{expectedOrders:plan.expectedOrders});const repeat=await applyRenewalRecovery(pool,catalog,actor,{expectedOrders:plan.expectedOrders});assert.equal(repeat.changed.length,0,'Idempotent classification repair');
  const after=await fingerprint();assert.equal(after,before,'Historical items, payment, costs, status, deliveries, expiry and wallet records must not change for the delivered historical link');
  fs.writeFileSync(out+'/applied.json',JSON.stringify({at:new Date().toISOString(),...result,repeatChanged:repeat.changed.length,historicalFingerprintUnchanged:true},null,2));console.log(JSON.stringify({changed:result.changed,repeatChanged:repeat.changed.length,historicalFingerprintUnchanged:true,financialOperations:0,deliveries:0,extensions:0}));
 }
}finally{await pool.end();await fetch(host+'/api/logout',{method:'POST',headers:{Cookie:cookie}}).catch(()=>{});}
