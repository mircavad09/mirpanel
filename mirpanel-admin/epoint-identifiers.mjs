import {readFile} from 'node:fs/promises';
import {ensureSchema} from './community/schema-setup.mjs';
const installed=new WeakMap();
export function ensureEpointIdentifiers(pool){
 if(!installed.has(pool)){
  const pending=readFile(new URL('./community/epoint-identifiers.sql',import.meta.url),'utf8').then(sql=>ensureSchema(pool,'epoint-identifiers-v1',sql));
  installed.set(pool,pending);pending.catch(()=>installed.delete(pool));
 }
 return installed.get(pool);
}
const secretValue=value=>[process.env.EPOINT_PUBLIC_KEY,process.env.EPOINT_PRIVATE_KEY].filter(Boolean).some(key=>String(value??'').includes(key));
const identifier=value=>{
 const text=String(value??'');
 return !secretValue(text)&&/^[A-Za-z0-9_-]{1,128}$/.test(text)&&!/^\d{13,19}$/.test(text)?text:null;
};
export function maskEpointCard(value){
 const text=String(value??'').replace(/[\s-]/g,'');
 if(!/^(?:\d{12,19}|\d{4,8}[*xX•]{2,15}\d{4})$/.test(text))return null;
 return text.slice(0,4)+'****'+text.slice(-4);
}
function safeMessage(value){
 if(typeof value!=='string'||secretValue(value))return null;
 // Free text can include confidential payment data; discard unsafe messages.
 if(/\b(?:cvv|cvc|token|secret|private.?key|public.?key|signature|password|authorization)\b/i.test(value))return null;
 return value.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/(?:\d[ -]?){13,19}/g,'[masked]').slice(0,300).trim()||null;
}
export function sanitizeEpointEvidence(value){
 // Explicit allowlist of documented provider fields. Unknown attributes may contain
 // cardholder information or secrets, so never preserve them in the raw evidence.
 const raw={};
 for(const key of ['order_id','transaction','bank_transaction','rrn','code','operation_code','trace_id','status']){
  const v=identifier(value?.[key]);if(v!=null)raw[key]=v;
 }
 for(const key of ['message','bank_response']){
  const v=safeMessage(value?.[key]);if(v!=null)raw[key]=v;
 }
 const mask=maskEpointCard(value?.card_mask??value?.card_number);
 if(mask)raw.card_mask=mask;
 if(/^\d{1,8}(?:\.\d{1,2})?$/.test(String(value?.amount??'')))raw.amount=String(value.amount);
 return raw;
}
export function epointDisplay(row){
 if(!row)return null;
 const result={rrn:row.epoint_rrn,transaction:row.epoint_transaction,bankTransaction:row.epoint_bank_transaction,cardMask:row.epoint_card_mask,method:row.epoint_payment_method,status:row.epoint_status,message:row.epoint_message,code:row.epoint_code,paidAt:row.epoint_paid_at};
 return Object.values(result).some(Boolean)?result:null;
}
export function stripEpointColumns(row){
 if(!row)return row;
 return Object.fromEntries(Object.entries(row).filter(([key])=>!key.startsWith('epoint_')));
}
// Called only after the existing signed callback or validated get-status path.
// Existing successful evidence takes precedence over late non-success results.
export async function recordEpointIdentifiers(pool,id,evidence,{backfill=false}={}){
 if(!evidence||!Object.keys(evidence).length)return;
 await ensureEpointIdentifiers(pool);
 const c=await pool.connect();
 try{
  await c.query('begin');
  let binding=(await c.query(`select q.method,q.cents,q.candidate_transaction,p.order_id,p.transaction,p.paid_at
   from mirpanel_community.epoint_checkout_requests q left join mirpanel_community.epoint_purchases p on p.id=q.id where q.id=$1 for update of q`,[id])).rows[0];
  if(!binding){
   binding=(await c.query(`select method,cents,order_id,transaction,paid_at from mirpanel_community.epoint_purchases where id=$1 for update`,[id])).rows[0];
   if(!binding)binding=(await c.query(`select cents,provider_transaction transaction,credited_at paid_at from mirpanel_community.epoint_wallet_intents where id=$1 for update`,[id])).rows[0];
  }
  if(!binding||evidence.amount!=null&&Math.round(Number(evidence.amount)*100)!==Number(binding.cents)||evidence.transaction&&(binding.transaction||binding.candidate_transaction)&&(binding.transaction||binding.candidate_transaction)!==evidence.transaction){await c.query('rollback');return;}
  const previous=(await c.query('select evidence from mirpanel_community.epoint_identifiers where id=$1 for update',[id])).rows[0]?.evidence||{};
  const preserve=backfill||String(previous.status).toLowerCase()==='success'&&String(evidence.status).toLowerCase()!=='success'||['failed','error','returned'].includes(previous.status)&&evidence.status==='new';
  const merged=preserve?{...evidence,...previous}:{...previous,...evidence};
  await c.query('insert into mirpanel_community.epoint_identifiers(id,evidence) values($1,$2) on conflict(id) do update set evidence=excluded.evidence',[id,merged]);
  if(binding.order_id)await c.query(`update public.payment_orders set
   epoint_rrn=coalesce(epoint_rrn,$2),epoint_transaction=coalesce(epoint_transaction,$3),epoint_bank_transaction=coalesce(epoint_bank_transaction,$4),
   epoint_card_mask=coalesce(epoint_card_mask,$5),epoint_card_last4=coalesce(epoint_card_last4,right($5::text,4)),epoint_payment_method=coalesce(epoint_payment_method,$6),
   epoint_status=case when $11 or epoint_status='success' then coalesce(epoint_status,$7) else coalesce($7,epoint_status) end,
   epoint_message=case when $11 then coalesce(epoint_message,$8) else coalesce($8,epoint_message) end,
   epoint_code=case when $11 then coalesce(epoint_code,$9) else coalesce($9,epoint_code) end,
   epoint_paid_at=coalesce(epoint_paid_at,$10),epoint_raw=case when $11 then coalesce($12,'{}'::jsonb)||coalesce(epoint_raw,'{}'::jsonb) else coalesce(epoint_raw,'{}'::jsonb)||$12 end
   where id=$1 and payment_source='epoint'`,[binding.order_id,merged.rrn??null,merged.transaction??binding.transaction??binding.candidate_transaction??null,merged.bank_transaction??null,merged.card_mask??null,binding.method,merged.status?.toLowerCase()??null,merged.message??null,merged.code??null,binding.paid_at,backfill,merged]);
  await c.query('commit');
 }catch(error){await c.query('rollback');throw error;}finally{c.release();}
}
export async function captureEpointIdentifiers(pool,id,evidence){
 try{await recordEpointIdentifiers(pool,id,evidence);}catch{console.warn('EPOINT_IDENTIFIERS_WRITE_FAILED');}
}
