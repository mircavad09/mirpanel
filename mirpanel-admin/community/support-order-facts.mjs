import {completedByName} from '../team/seller-orders.mjs';
import {liveDeliverySQL} from './delivery-credentials.mjs';
import {subscriptionExpired} from './subscription-expiry.mjs';
import {supportSubscriptionTerms,subscriptionPeriod} from './subscriptions.mjs';
import {bakuDate,safeCalendarDate} from '../payment-order-lifecycle.mjs';

export function supportOrderExpiries(orderId, terms) {
 const byLine=[];
 for(const term of terms)if(term.orderId===orderId&&(term.expiresOn||term.expiresAt)){
  const i=term.sourceLine-1;
  const value=term.expiresOn||bakuDate(term.expiresAt);
  const old=byLine[i];
  if(!old||value>old)byLine[i]=value;
 }
 return byLine;
}

export function supportExpiryDetails(order,terms) {
 const expiry=supportOrderExpiries(order.id,terms);
 const snap=order.checkout_snapshot||{};
 return (snap.cartVersion===2&&Array.isArray(snap.items)?snap.items:[snap]).map((line,i)=>{
  const exact=order.service_expires_at||line.serviceExpiresAt;
  const date=expiry[i]||(!i&&(!snap.items||snap.items.length===1)?
   safeCalendarDate(order.service_expires_on)||(Number.isFinite(Date.parse(exact))?bakuDate(exact):null):null);
  const period=subscriptionPeriod({...line,label:line.planName??order.plan_name,durationMonths:line.durationMonths??order.duration_months});
  return date||period?(date||null):undefined;
 });
}

export async function supportCurrentTerms(db,user) {
 const terms=await supportSubscriptionTerms(db,user);
 const activeIds=[...new Set(terms.filter(x=>x.orderId&&(x.expiresOn||x.expiresAt)&&!(x.expired??subscriptionExpired({expiresAt:x.netflixDueAt||x.expiresAt,expiresOn:x.expiresOn}))).map(x=>x.orderId))];
 return {terms,activeIds};
}

export async function supportCompletionNames(db,ids) {
 if(!ids.length)return new Map();
 const {rows:[schema]}=await db.query(`select to_regclass('mirpanel_community.customer_order_deliveries') is not null deliveries,
  to_regclass('mirpanel_community.team_profiles') is not null profiles,
  to_regclass('mirpanel_community.team_accounts') is not null accounts,
  to_regclass('mirpanel_community.team_audit_log') is not null audit`);
 if(!schema.deliveries)return new Map();
 const {rows}=await db.query(`select d.order_id,d.actor,
  coalesce(nullif(to_jsonb(d)->>'actor_name',''),${schema.profiles&&schema.accounts?"nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),":''}
   ${schema.accounts?'a.login,':''}null) name,
  ${schema.audit?'audit.actor_login':'null'} audit_name,${schema.audit?'audit.actor_role':'null'} audit_role
  from mirpanel_community.customer_order_deliveries d
  ${schema.accounts?"left join mirpanel_community.team_accounts a on a.id::text=substring(d.actor from '^(?:team-staff|team-seller|seller):([a-f0-9-]{36})$')":''}
  ${schema.profiles&&schema.accounts?'left join mirpanel_community.team_profiles p on p.account_id=a.id':''}
  ${schema.audit?`left join lateral (
   select l.actor_login,l.actor_role from mirpanel_community.team_audit_log l
   where l.action='order.delivery' and l.target=d.order_id::text and l.created_at between d.delivered_at and d.delivered_at+interval '5 seconds'
    and (d.actor is null or d.actor='admin' or l.actor_id::text=split_part(d.actor,':',2))
   order by l.created_at limit 1
  ) audit on true`:''}
  where d.order_id=any($1::uuid[]) and ${liveDeliverySQL('d')} order by d.delivered_at,d.id`,[ids]);
 const names=new Map();
 for(const row of rows){
  const entry=['staff','seller'].includes(row.audit_role)&&row.actor==='admin'?{...row,actor:null}:row;
  const name=completedByName(entry,row.audit_role==='owner'?'Admin':row.audit_name,{strict:true});
  if(name){if(!names.has(row.order_id))names.set(row.order_id,new Set());names.get(row.order_id).add(name);}
 }
 return names;
}
