import {customerOrderConfirmedSql} from '../customer-order-eligibility.mjs';

// Shared by the owner directory and support profile; never used to post money.
const counted=`${customerOrderConfirmedSql('o')}
 and o.status not in ('cancelled','canceled','rejected','expired','failed','refunded','returned')
 and coalesce(to_jsonb(o)#>>'{fulfillment_cancellation,full}','false')<>'true'
 and coalesce(to_jsonb(o)#>>'{checkout_snapshot,epointPayment,providerStatus}','')<>'returned'
 and (coalesce(f.cents,0)=0 or coalesce(f.cents,0)<round(o.amount*100))`;
// A cancelled order that kept part of its payment counts as money, not as a purchase.
export const adminPurchaseEligible=`((${counted}) or coalesce((to_jsonb(o)#>>'{fulfillment_cancellation,retainedCents}')::bigint,0)>0)`;
export const adminPurchaseTotals=`count(*) filter(where ${counted})::int as orders,
 coalesce(sum(greatest(0,round(o.amount*100)::bigint-coalesce(f.cents,0)))
 filter(where o.currency='AZN'),0)::text as spent`;
