// Production repeatable-read diagnostic. Never returns/decrypts account passwords or room PINs.
import fs from 'node:fs';import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
const key=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)[1].trim().replace(/^['"]|['"]$/g,'');const r=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Authorized config '+r.status);const env=Object.fromEntries((await r.json()).map(x=>[x.envVar.key,x.envVar.value]));
const security=createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},max:1,options:'-c search_path=mirpanel_community,public -c default_transaction_read_only=on -c statement_timeout=12000'}),c=await pool.connect(),out={at:new Date().toISOString(),writes:0};
try{await c.query('begin isolation level repeatable read read only');
 const groups=(await c.query('select id,account_cipher,created_at,starts_on::text,ends_on::text from netflix_room_groups order by created_at desc limit 40')).rows;const targets=[];
 for(const g of groups){const account=JSON.parse(security.decryptSecret(g.account_cipher));if(['mirpanel379@gmail.com','mirpanel284@gmail.com'].includes(account.email?.trim().toLowerCase()))targets.push({id:g.id,label:account.email.toLowerCase().includes('379')?'new-five':'previous-group',createdAt:g.created_at,starts:g.starts_on,ends:g.ends_on});}
 out.groups=targets;
 out.rooms=(await c.query(`select r.id,r.group_id,r.room_name,r.availability,to_jsonb(r)->>'deleted_at' deleted_at,r.delivery_id,r.sale_reservation_id,r.stock_ends_on::text,r.legacy_assignment_id,
 s.synthetic,s.unexpired,s.held,s.assigned,(v.id is not null) sellable,p.status reservation_status,p.expires_at reservation_expires_at,
 coalesce(o.order_code::text,held_order.order_code::text) order_code,o.status order_status,o.payment_confirmed,d.delivered_at,
 held_order.status held_order_status,held_order.payment_confirmed held_order_paid,
 sy.failures sheet_failures,sy.sent->>'error' sheet_error,sy.sent->>'warning' sheet_warning,sy.sent->'state' sheet_last_state,sy.retry_at sheet_retry_at,
 q.state delivery_sheet_state,q.reason delivery_sheet_reason,q.attempts delivery_sheet_attempts,q.next_at delivery_sheet_next_at
 from netflix_room_units r left join netflix_room_sale_state s on s.id=r.id left join netflix_room_sellable v on v.id=r.id
 left join public.payment_reservations p on p.id=r.sale_reservation_id left join shop_lines l on l.reservation_id=p.id left join public.payment_orders held_order on held_order.id=l.order_id
 left join customer_order_deliveries d on d.id=r.delivery_id left join public.payment_orders o on o.id=d.order_id
 left join netflix_room_sheet_sync sy on sy.room_id=r.id left join netflix_sheet_customer_ids q on q.delivery_id=r.delivery_id
 where r.group_id=any($1::uuid[]) order by r.group_id,r.room_name,r.id`,[targets.map(g=>g.id)])).rows;
 out.total=(await c.query(`select availability,synthetic,unexpired,held,assigned,(v.id is not null) sellable,count(*)::int n from netflix_room_sale_state s left join netflix_room_sellable v using(id,group_id,room_key) group by 1,2,3,4,5,6`)).rows;
 out.inventory=(await c.query("select public.inventory_snapshot() snapshot")).rows[0].snapshot.filter(x=>x.productId==='netflix');
 out.queueReasons=(await c.query('select state,reason,count(*)::int n from netflix_sheet_customer_ids group by state,reason order by state,reason')).rows;
 out.syncReasons=(await c.query("select failures>0 failing,sent->>'error' error,sent->>'warning' warning,count(*)::int n from netflix_room_sheet_sync group by 1,2,3")).rows;
 out.order=(await c.query("select id,order_code,status,payment_confirmed,product_id,plan_name,quantity,created_at,completed_at from public.payment_orders where order_code='13638'")).rows[0];
 if(out.order){out.orderDeliveries=(await c.query('select id,line_index,quantity,delivered_at from customer_order_deliveries where order_id=$1',[out.order.id])).rows;out.orderQueue=(await c.query('select q.delivery_id,q.room_id,q.state,q.reason,q.attempts,q.next_at from netflix_sheet_customer_ids q join customer_order_deliveries d on d.id=q.delivery_id where d.order_id=$1',[out.order.id])).rows;}
 out.recentRoomAudit=(await c.query("select action,entity_id,created_at,metadata->'roomIds' room_ids,metadata->>'added' added,metadata->>'groupId' group_id from public.payment_audit_log where action like 'netflix.%' order by created_at desc limit 20")).rows;
 await c.query('commit');fs.mkdirSync('outputs/netflix-13638',{recursive:true});fs.writeFileSync('outputs/netflix-13638/db-proof.json',JSON.stringify(out,null,2));console.log(JSON.stringify(out));
}finally{await c.query('rollback').catch(()=>{});c.release();await pool.end();}
