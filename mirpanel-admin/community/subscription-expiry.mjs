import {bakuDate,safeCalendarDate} from '../payment-order-lifecycle.mjs';

// Date-only entitlements are valid through their last Baku calendar day.
// A verified exact expiration takes priority; it is not a payment status.
export function subscriptionExpired({expiresAt,expiresOn},now=Date.now()){
 const exact=expiresAt?Date.parse(expiresAt):NaN;
 if(Number.isFinite(exact))return exact<=now;
 return !!safeCalendarDate(expiresOn)&&expiresOn<bakuDate(new Date(now));
}

export function orderSubscriptionExpired(order,delivered,now,scheduledExpiry){
 if(!order||!delivered||order.fulfillment_cancellation||!order.payment_confirmed||
    ['rejected','cancelled','expired'].includes(order.status))return false;
 if(order.plan_stop_snapshot?.cutoffAt&&order.plan_stop_snapshot.kind!=='netflix_monthly_conversion')return subscriptionExpired({expiresAt:order.plan_stop_snapshot.cutoffAt},now);
 const items=order.checkout_snapshot?.items;
 if(items?.length>1||Number(order.quantity||1)!==1)return false;
 if(order.plan_stop_snapshot?.kind==='netflix_monthly_conversion')return subscriptionExpired({expiresAt:order.plan_stop_snapshot.cutoffAt},now);
 return subscriptionExpired({expiresAt:scheduledExpiry||order.service_expires_at||items?.[0]?.serviceExpiresAt,
  expiresOn:order.service_expires_on},now);
}

export async function scheduledOrderExpiries(db,ids){
 if(!db||!ids.length||!(await db.query("select to_regclass('mirpanel_community.scheduled_renewals') as present")).rows[0]?.present)return new Map();
 const {rows}=await db.query(`select new_order_id id,expires_at from mirpanel_community.scheduled_renewals
  where new_order_id=any($1::uuid[]) and state='delivered' and expires_at is not null`,[ids]);
 return new Map(rows.map(row=>[row.id,row.expires_at]));
}
