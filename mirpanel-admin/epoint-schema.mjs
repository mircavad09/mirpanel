import {readFile} from 'node:fs/promises';
import {ensureSchema} from './community/schema-setup.mjs';

const enabledTrigger=(relation,name)=>`exists(select 1 from pg_trigger where tgrelid=to_regclass('${relation}') and tgname='${name}' and tgenabled in ('O','A'))`;
const validatedCheck=(relation,name)=>`exists(select 1 from pg_constraint where conrelid=to_regclass('${relation}') and conname='${name}' and contype='c' and convalidated and pg_get_constraintdef(oid) like '%birbank%')`;
const purchases='mirpanel_community.epoint_purchases';
const purchaseFee=validatedCheck(purchases,'epoint_purchase_fee_method');
export const checkoutGuard=validatedCheck('mirpanel_community.epoint_checkout_requests','epoint_checkout_requests_method_check')+
 " and exists(select 1 from pg_attribute where attrelid=to_regclass('mirpanel_community.epoint_checkout_requests') and attname='customer_confirmed_at' and not attisdropped)";
export const purchaseGuards=[
 enabledTrigger('public.payment_orders','guard_epoint_order'),
 enabledTrigger('mirpanel_community.customer_order_deliveries','guard_held_delivery'),
 purchaseFee
].join(' and ');
const feeGuards=[
 enabledTrigger('mirpanel_community.payment_fee_snapshots','payment_fee_immutable'),
 enabledTrigger('mirpanel_community.topup_fee_tariffs','topup_fee_tariffs_immutable'),
 enabledTrigger('mirpanel_community.topup_finance_facts','topup_finance_facts_immutable'),
 `(to_regclass('${purchases}') is null or ${purchaseFee})`
].join(' and ');
const feeSchema={adopt:`select ${feeGuards} as installed`,verify:`select ${feeGuards} as installed`};
const readSql=name=>readFile(new URL('./community/'+name+'.sql',import.meta.url),'utf8');

// Both the result and purchase paths own the same installed fee SQL version.
// A SQL source is injectable for isolated deployment tests, never through HTTP.
export async function ensureEpointFeeSchema(pool,load=readSql){
 const source=(await Promise.all(['topup-finance','payment-fees'].map(load))).join('\n');
 return ensureSchema(pool,'epoint-result-fees-v1',source,feeSchema);
}
