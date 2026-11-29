import {readFile} from 'node:fs/promises';
export const FEE_VERSION='owner-electronic-3pct-20261129-v1';
export const FEE_SOURCE='Sahibin 29.11.2026 təsdiqlədiyi 3% tarif; MirPanel xərci';
const methods=new Set(['card','apple-pay','google-pay','birbank']);
export function feeMethod(method,provider='epoint'){if(provider!=='epoint')return null;return ({epoint:'card','bank-card':'card',google_pay:'google-pay',apple_pay:'apple-pay',bir_bank:'birbank'}[method]||method);}
export function feeCents(cents,bps=300){if(!Number.isSafeInteger(Number(cents))||Number(cents)<0||!Number.isInteger(bps)||bps<0||bps>10000)throw Error('Invalid payment fee');return Number((BigInt(cents)*BigInt(bps)+5000n)/10000n);}
export const confirmedFeeMethod=m=>methods.has(feeMethod(m));
export async function installPaymentFees(c){await c.query(await readFile(new URL('./community/topup-finance.sql',import.meta.url),'utf8'));await c.query(await readFile(new URL('./community/payment-fees.sql',import.meta.url),'utf8'));}
const unknown=s=>/tarifi təsdiqlənməyib|tarif təsdiqlənməyib/i.test(s||'');
// Called under the existing settlement lock or the explicit maintenance lock.
// This journal is a business expense snapshot, never a wallet debit or provider fact.
export async function capturePaymentFee(c,id,{repair=false}={}){
 const old=(await c.query('select * from mirpanel_community.payment_fee_snapshots where operation_id=$1',[id])).rows[0];if(old)return {state:'existing',fee:Number(old.fee_cents)};
 const ready=(await c.query("select to_regclass('mirpanel_community.epoint_purchases') p,to_regclass('mirpanel_community.epoint_checkout_requests') q")).rows[0];if(!ready.p||!ready.q)return {state:'unsupported'};
 const q=(await c.query(`select q.id,q.method,q.purpose,q.cents,q.candidate_transaction,q.result_status,p.order_id,p.paid_at,p.fee_basis_points,p.fee_cents,p.fee_source,p.transaction,o.payment_confirmed,o.payment_source,o.currency,round(o.amount*100)::bigint order_cents,o.checkout_snapshot,i.credited_at,i.provider_transaction,
 (select sum(cents)::text from mirpanel_community.topup_finance_facts f where f.source='epoint' and f.operation_id=q.id and f.kind='fee') actual_fee
 from mirpanel_community.epoint_checkout_requests q left join mirpanel_community.epoint_purchases p on p.id=q.id left join public.payment_orders o on o.id=p.order_id left join mirpanel_community.epoint_wallet_intents i on i.id=q.id where q.id=$1 for update of q`,[id])).rows[0];
 if(!q||!confirmedFeeMethod(q.method))return {state:'unsupported'};
 const purchase=q.purpose==='purchase',paid=purchase?q.paid_at&&q.payment_confirmed&&q.payment_source==='epoint'&&q.currency==='AZN'&&Number(q.order_cents)===Number(q.cents)&&q.transaction:q.credited_at&&q.provider_transaction;
 if(!paid)return {state:'unpaid'};
 const transaction=purchase?q.transaction:q.provider_transaction;
 if(q.candidate_transaction&&q.candidate_transaction!==transaction)return {state:'exception',reason:'transaction_mismatch'};
 if((await c.query('select 1 from mirpanel_community.payment_fee_snapshots where provider_transaction=$1',[transaction])).rowCount)return {state:'exception',reason:'duplicate_transaction'};
 const saved=q.checkout_snapshot?.epointPayment,placeholder=purchase&&q.fee_basis_points===0&&Number(q.fee_cents)===0&&unknown(q.fee_source);
 if(purchase&&!placeholder&&q.fee_basis_points!=null&&q.fee_basis_points!==300)return {state:'exception',reason:'different_historical_rate'};
 if(saved?.feeVersion&&saved.feeVersion!==FEE_VERSION)return {state:'exception',reason:'different_snapshot_version'};
 if(placeholder&&saved?.feeCents!=null&&Number(saved.feeCents)!==0)return {state:'exception',reason:'saved_fee_conflict'};
 const tariff=(await c.query(`select id,basis_points from mirpanel_community.topup_fee_tariffs where method=$1 and effective_at<=coalesce($2::timestamptz,$3::timestamptz) order by effective_at desc limit 1`,[feeMethod(q.method),q.paid_at,q.credited_at])).rows[0];
 if(tariff&&tariff.basis_points!==300)return {state:'exception',reason:'different_historical_tariff'};
 const actual=q.actual_fee==null?null:Number(q.actual_fee),known=purchase&&!placeholder&&q.fee_cents!=null?Number(q.fee_cents):null;
 if(actual!=null&&known!=null&&known!==actual)return {state:'exception',reason:'actual_fee_conflict'};
 const fee=actual??known??feeCents(q.cents),basis=actual!=null?'actual':known!=null?'saved':'owner_tariff',bps=actual!=null?null:300;
 await c.query(`insert into mirpanel_community.payment_fee_snapshots(operation_id,provider_transaction,purpose,method,gross_cents,basis_points,fee_cents,version,basis,settled_at,evidence) values($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10::timestamptz,$11::timestamptz),$12)`,[id,transaction,q.purpose,feeMethod(q.method),q.cents,bps,fee,FEE_VERSION,basis,q.paid_at,q.credited_at,JSON.stringify({source:FEE_SOURCE,repair,previousBasisPoints:q.fee_basis_points,previousFeeCents:q.fee_cents,previousSource:q.fee_source,tariff:tariff?.id||null})]);
 if(purchase){
  if(placeholder)await c.query('update mirpanel_community.epoint_purchases set fee_basis_points=300,fee_cents=$2,fee_source=$3 where id=$1',[id,fee,FEE_SOURCE]);
  await c.query(`update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{epointPayment}',(checkout_snapshot->'epointPayment')||$2::jsonb) where id=$1`,[q.order_id,JSON.stringify({feeCents:fee,feeBasisPoints:bps,feeSource:actual!=null?'provider_confirmed':known!=null?q.fee_source:FEE_SOURCE,feeVersion:FEE_VERSION,feeBasis:basis,paid:true})]);
 }
 return {state:'inserted',repaired:placeholder||known==null,fee,method:feeMethod(q.method),purpose:q.purpose};
}
export async function repairPaymentFees(pool,{apply=false}={}){
 const c=await pool.connect();try{
 if(!apply){const rows=(await c.query(`select q.id,q.method,q.purpose,q.cents,p.fee_basis_points,p.fee_cents,p.fee_source from mirpanel_community.epoint_checkout_requests q left join mirpanel_community.epoint_purchases p on p.id=q.id left join public.payment_orders o on o.id=p.order_id left join mirpanel_community.epoint_wallet_intents i on i.id=q.id where q.method in ('card','apple-pay','google-pay','birbank') and (q.purpose='purchase' and p.paid_at is not null and o.payment_confirmed and round(o.amount*100)=q.cents or q.purpose='topup' and i.credited_at is not null)`)).rows;return {applied:false,confirmed:rows.length,missingPurchases:rows.filter(r=>r.purpose==='purchase'&&r.fee_basis_points===0&&Number(r.fee_cents)===0&&unknown(r.fee_source)).length,missingFeeCents:rows.filter(r=>r.purpose==='purchase'&&r.fee_basis_points===0&&Number(r.fee_cents)===0&&unknown(r.fee_source)).reduce((n,r)=>n+feeCents(r.cents),0)};}
 await c.query('begin');await c.query("set local lock_timeout='5s'");await installPaymentFees(c);await c.query('commit');
 const ids=(await c.query(`select q.id from mirpanel_community.epoint_checkout_requests q left join mirpanel_community.epoint_purchases p on p.id=q.id left join mirpanel_community.epoint_wallet_intents i on i.id=q.id where q.method in ('card','apple-pay','google-pay','birbank') and (p.paid_at is not null or i.credited_at is not null) order by q.created_at,q.id`)).rows;
 const result={inspected:ids.length,inserted:0,repaired:0,repairedPurchases:0,frozenTopups:0,preserved:0,feeCents:0,repairedFeeCents:0,unpaid:0,exceptions:[],methods:{}};
 for(const {id}of ids){await c.query('begin');await c.query("set local lock_timeout='5s'");await c.query('select pg_advisory_xact_lock(714025001)');const r=await capturePaymentFee(c,id,{repair:true});await c.query('commit');if(r.state==='inserted'){result.inserted++;result.feeCents+=r.fee;if(r.repaired){result.repaired++;if(r.purpose==='purchase'){result.repairedPurchases++;result.repairedFeeCents+=r.fee;}else result.frozenTopups++;}result.methods[r.method]??={count:0,feeCents:0};result.methods[r.method].count++;result.methods[r.method].feeCents+=r.fee;}else if(r.state==='exception')result.exceptions.push({id,reason:r.reason});else if(r.state==='unpaid')result.unpaid++;else result.preserved++;}
 return {...result,applied:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

export async function readOrderFeeFacts(pool,ids){
 const ready=(await pool.query("select to_regclass('mirpanel_community.topup_finance_facts') f,to_regclass('mirpanel_community.epoint_purchases') p")).rows[0];
 return (await pool.query(`select o.id order_id,coalesce(r.cents,0) cents,${ready.f&&ready.p?"(select sum(f.cents)::text from mirpanel_community.topup_finance_facts f join mirpanel_community.epoint_purchases p on p.id=f.operation_id where p.order_id=o.id and f.source='epoint' and f.kind='fee')":"null::text"} actual_fee_cents,${ready.f&&ready.p?"coalesce((select sum(f.cents) from mirpanel_community.topup_finance_facts f join mirpanel_community.epoint_purchases p on p.id=f.operation_id where p.order_id=o.id and f.source='epoint' and f.kind='fee_refund'),0)::text":"'0'::text"} fee_refund_cents from public.payment_orders o left join mirpanel_community.community_refunds r on r.order_id=o.id where o.id=any($1::uuid[])`,[ids])).rows;
}
