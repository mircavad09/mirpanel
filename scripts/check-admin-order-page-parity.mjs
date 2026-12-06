import fs from 'node:fs';import assert from 'node:assert/strict';import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {adminOrderPage} from '../mirpanel-admin/community/admin-order-page.mjs';
import {normalizeOrderListParams} from '../mirpanel-admin/payment-order-query.mjs';
import {existingAdminCredentials} from './support-authorized-access.mjs';
const host='https://mirpanel-frankfurt.onrender.com';
const key=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)[1].trim().replace(/^['"]|['"]$/g,''),r=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+key}});
if(!r.ok)throw Error('Config '+r.status);
const env=Object.fromEntries((await r.json()).map(x=>[x.envVar.key,x.envVar.value])),pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},options:'-c default_transaction_read_only=on -c statement_timeout=5000'});
const login=await fetch(host+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(await existingAdminCredentials())});assert.equal(login.status,200);
const cookie=login.headers.getSetCookie().map(s=>s.split(';')[0]).join('; '),headers={cookie};
try{
 for(const tab of ['renewals','all','today'])for(const page of [1,2]){
  const raw={tab,page,renewalStage:'all'},start=performance.now();const fast=await adminOrderPage(pool,normalizeOrderListParams(raw)),ms=performance.now()-start;
  const baseline=await fetch(host+'/api/admin/payment-orders?'+new URLSearchParams(raw),{headers});assert.equal(baseline.status,200);
  const data=await baseline.json(),expected=data.orders.map(o=>o.id);
  console.log(JSON.stringify({tab,page,dbMs:Math.round(ms),oldTotal:data.pagination.total,newTotal:fast.total,samePage:JSON.stringify(expected)===JSON.stringify(fast.ids)}));
  assert.equal(fast.total,data.pagination.total);if(page<=data.pagination.totalPages)assert.deepEqual(fast.ids,expected);
 }
}finally{const s=await (await fetch(host+'/api/session',{headers})).json();await fetch(host+'/api/logout',{method:'POST',headers:{...headers,'x-csrf-token':s.csrfToken||'','content-type':'application/json'},body:'{}'});await pool.end();}
