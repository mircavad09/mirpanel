const S='mirpanel_community.';
export const WAITING_CUSTOMER='Müştəridən geri dönüş gözlənilir';
export async function waitingCustomer(db,id){
 if(!(await db.query("select to_regclass('mirpanel_community.order_info_requests') present")).rows[0]?.present)return false;
 return (await db.query(`select 1 from ${S}order_info_requests where order_id=$1 and status='waiting_customer'`,[id])).rowCount>0;
}
export async function orderResponseTimes(db,ids){
 if(!ids.length)return new Map();
 const {rows:[tables]}=await db.query(`select to_regclass('${S}order_info_requests') info,to_regclass('${S}team_audit_log') audit`);
 const payment=(await db.query(`select id,checkout_snapshot#>>'{epointPayment,confirmedAt}' confirmed_at from public.payment_orders where id=any($1::uuid[])`,[ids])).rows;
 const map=new Map(payment.map(row=>[row.id,{confirmed_at:row.confirmed_at}]));
 if(!tables.info)return map;
 const {rows}=await db.query(`select r.order_id,
  max(coalesce((to_jsonb(r)->>'problem_requested_at')::timestamptz,r.created_at)) filter(where r.status='waiting_customer') requested_at,
  min(coalesce((to_jsonb(r)->>'problem_requested_at')::timestamptz,r.created_at)) filter(where r.status='waiting_customer') waiting_since,
  max(coalesce((to_jsonb(r)->>'customer_responded_at')::timestamptz,case when r.status='customer_updated' then r.updated_at end,
   ${tables.audit?`(select max(a.created_at) from ${S}team_audit_log a where a.target=r.order_id::text and a.action='order.customer-update' and a.created_at>=r.created_at and a.created_at<=r.updated_at)`:'null::timestamptz'})) responded_at
 from ${S}order_info_requests r where r.order_id=any($1::uuid[]) group by r.order_id`,[ids]);
 for(const row of rows)map.set(row.order_id,{...map.get(row.order_id),...row});
 return map;
}
const stamp=value=>Date.parse(value)||0;
export function compareResponseOrders(a,b,times,sort='newest'){
 const x=times.get(a.id)||{},y=times.get(b.id)||{},waitA=!!x.requested_at,waitB=!!y.requested_at;
 if(waitA!==waitB)return Number(waitA)-Number(waitB);
 if(waitA)return stamp(y.requested_at)-stamp(x.requested_at)||b.id.localeCompare(a.id);
 const direction=sort==='oldest'?1:-1;
 const time=(row,info)=>stamp(info.responded_at)||stamp(info.confirmed_at)||stamp(row.approved_at)||stamp(row.created_at);
 return direction*(time(a,x)-time(b,y)||a.id.localeCompare(b.id));
}
