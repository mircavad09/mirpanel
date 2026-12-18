import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {epointPost} from './epoint-api.mjs';
import {normalizeEpointOutcome} from './epoint-result.mjs';
import {ensureEpointIdentifiers,recordEpointIdentifiers,sanitizeEpointEvidence} from './epoint-identifiers.mjs';

// Only read provider status. No settlement, refund, or balance calls.
const attempts=`select q.id,q.cents,q.candidate_transaction,q.result_status,q.result_code,p.transaction,p.order_id,q.created_at,to_jsonb(q)->>'provider_trace' provider_trace
 from mirpanel_community.epoint_checkout_requests q left join mirpanel_community.epoint_purchases p on p.id=q.id
 union all select p.id,p.cents,null,case when p.paid_at is not null then 'success' end,null,p.transaction,p.order_id,p.created_at,null
 from mirpanel_community.epoint_purchases p where not exists(select 1 from mirpanel_community.epoint_checkout_requests q where q.id=p.id)
 union all select w.id,w.cents,null,w.status,null,w.provider_transaction,null,w.created_at,null
 from mirpanel_community.epoint_wallet_intents w where not exists(select 1 from mirpanel_community.epoint_checkout_requests q where q.id=w.id)
 and not exists(select 1 from mirpanel_community.epoint_purchases p where p.id=w.id)`;
export async function backfillEpointIdentifiers(pool,{env=process.env,send=fetch,pause=delay,signal,retryMissing=false}={}){
 await ensureEpointIdentifiers(pool);
 if(!env.EPOINT_PRIVATE_KEY?.trim()||!env.EPOINT_PUBLIC_KEY?.trim())throw Error('EPOINT_BACKFILL_KEYS_MISSING');
 const owner=randomUUID();
 const claimed=await pool.query(`insert into mirpanel_community.epoint_identifier_backfill_lease(id,owner,expires_at) values(true,$1,now()+interval '2 minutes') on conflict(id) do update set owner=excluded.owner,expires_at=excluded.expires_at where epoint_identifier_backfill_lease.expires_at<now() returning id`,[owner]);
 if(!claimed.rowCount)return null;
 try{
  const {rows}=await pool.query(`select q.*,i.evidence from (${attempts}) q
   left join mirpanel_community.epoint_identifiers i on i.id=q.id
   where i.backfill_checked_at is null or ($1 and i.evidence->>'rrn' is null)
   order by q.created_at,q.id`,[retryMissing]);
  for(const row of rows){
   signal?.throwIfAborted();
   if(!(await pool.query("update mirpanel_community.epoint_identifier_backfill_lease set expires_at=now()+interval '2 minutes' where id=true and owner=$1 returning id",[owner])).rowCount)throw Error('EPOINT_BACKFILL_LEASE_LOST');
   const existing=sanitizeEpointEvidence({transaction:row.transaction||row.candidate_transaction,status:row.result_status,code:row.result_code,trace_id:row.provider_trace,...row.evidence});
   if(Object.keys(existing).length)await recordEpointIdentifiers(pool,row.id,existing,{backfill:true});
   if(!existing.rrn){
    let evidence;
    for(let attempt=0;attempt<3;attempt++){
     signal?.throwIfAborted();
     await pause(550,undefined,{signal});
     try{
      const raw=await epointPost('get-status',{order_id:'mp_ep_'+row.id},{env,send});
      if(raw.status==='server_error'||raw.order_id!=='mp_ep_'+row.id||!raw.transaction||
       (row.transaction||row.candidate_transaction)&&(row.transaction||row.candidate_transaction)!==raw.transaction||
       Math.round(Number(raw.amount)*100)!==Number(row.cents)||
       raw.currency!=null&&raw.currency!=='AZN'||raw.operation_code!=null&&String(raw.operation_code)!=='100')throw Error('EPOINT_BACKFILL_UNMATCHED');
      const response=normalizeEpointOutcome(raw);
      if(!['new','success','failed','error','returned'].includes(response.status))throw Error('EPOINT_BACKFILL_UNMATCHED');
      evidence=sanitizeEpointEvidence(raw);
      break;
     }catch{if(signal?.aborted)signal.throwIfAborted();}
    }
    if(evidence)await recordEpointIdentifiers(pool,row.id,evidence,{backfill:true});
   }
   await pool.query(`insert into mirpanel_community.epoint_identifiers(id,evidence,backfill_checked_at) values($1,'{}',now())
    on conflict(id) do update set backfill_checked_at=excluded.backfill_checked_at`,[row.id]);
  }
  const {rows:[summary]}=await pool.query(`select count(*)::int total,count(*) filter(where i.evidence->>'rrn' is not null)::int found,
   count(*) filter(where i.evidence->>'rrn' is null)::int missing,array_agg(q.id order by q.created_at) filter(where i.evidence->>'rrn' is null) missing_ids
   from (${attempts}) q left join mirpanel_community.epoint_identifiers i on i.id=q.id`);
  return summary;
 }finally{await pool.query("update mirpanel_community.epoint_identifier_backfill_lease set expires_at=now() where id=true and owner=$1",[owner]).catch(()=>{});}
}
