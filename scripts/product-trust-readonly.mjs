import fs from 'node:fs';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {completedOrderCount} from '../mirpanel-admin/community/completed-order-count.mjs';
const key=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g,'');
const r=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});
if(!r.ok)throw Error('Authorized configuration read HTTP '+r.status);
const env=Object.fromEntries((await r.json()).map(x=>[x.envVar.key,x.envVar.value]));
const pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},max:1,statement_timeout:10000,options:'-c default_transaction_read_only=on'});
try{
 const counts=(await pool.query("select status,count(*)::int orders from public.payment_orders group by status order by status")).rows;
 const baseline=(await pool.query('select historical_total,initialized_at,version from public.product_sales_settings where id=1')).rows;
 const audit=(await pool.query('select operation,changed_at,version,jsonb_array_length(after_values) as product_rows from public.product_sales_audit order by changed_at desc limit 5')).rows;
 const delivered=(await pool.query("select sum(quantity)::int units,count(distinct order_id)::int orders from public.product_sales_delivered_units where source='delivery_record'")).rows;
 const completedOrders=await completedOrderCount(pool);
 const proof={at:new Date().toISOString(),counts,baseline,audit,delivered,completedOrders,historicalCompletedOrderBaseline:'No order-level baseline; existing baseline is allocated product sales units, excluded from completed orders.'};
 fs.mkdirSync('../../outputs/product-white-trust',{recursive:true});fs.writeFileSync('../../outputs/product-white-trust/readonly-counts.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof,null,2));
}finally{await pool.end();}
