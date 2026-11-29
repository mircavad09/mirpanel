const fail=(status,message)=>Object.assign(Error(message),{status});
const retryReasons=['HISTORICAL_REVIEW_REQUIRED','TOKEN_TEMPORARY','TOKEN_REJECTED','AUTH_CONFIGURATION','SEND_RATE_LIMITED','SEND_DAILY_QUOTA','SEND_MONTHLY_QUOTA','TOPUP_PREVIEW_UNAVAILABLE'];
export function mailDisplayState(row){
 if(row.reason==='RESEND_DELIVERED')return 'delivered';
 if(['RESEND_BOUNCED','RESEND_FAILED','RESEND_SUPPRESSED'].includes(row.reason)||row.state==='failed'||row.state==='cancelled')return 'failed';
 if(row.state==='accepted')return 'accepted';
 if(row.state==='uncertain'||row.state==='sending')return 'uncertain';
 return 'queued';
}
export function retryAllowed(row){return row.source==='customer'&&row.state==='failed'&&!row.provider_id&&retryReasons.includes(row.reason);}
// Owner-only caller; no recipients or message content are returned.
export async function mailMonitor(pool,query={}){
 const sources=`select 'customer' source,event_key id,split_part(event_key,':',1) kind,state,reason,provider_id,attempts,created_at,accepted_at,next_at,updated_at,order_id::text from mirpanel_community.customer_order_mail
 union all select 'seller',event_key,case when invitation_id is null then 'seller-task' else 'seller-invite' end,state,reason,provider_id,attempts,created_at,accepted_at,next_at,updated_at,null from mirpanel_community.seller_mail
 union all select 'auth',id::text,'confirmation-code',state,reason,provider_id,1,requested_at,case when state='accepted' then finished_at end,null,coalesce(finished_at,requested_at),null from mirpanel_community.auth_mail_attempts
 union all select 'welcome',id,'welcome',split_part(identifier,'/',2),value::jsonb->>'reason',value::jsonb->>'providerId',coalesce((value::jsonb->>'attempt')::int,0),"createdAt",null,null,"updatedAt",null from mirpanel_community.verification where identifier like 'mirpanel-welcome/%'`;
 const rows=(await pool.query(`with mail as(${sources}) select * from mail order by coalesce(created_at,updated_at) desc,id limit 200`)).rows;
 const counts=(await pool.query(`with mail as(${sources}) select state,reason,count(*)::int n from mail group by state,reason`)).rows;
 const totals={queued:0,accepted:0,delivered:0,failed:0,uncertain:0};for(const r of counts)totals[mailDisplayState(r)]+=r.n;
 const gate=(await pool.query("select value from mirpanel_community.verification where id='mirpanel-resend-sending-gate'")).rows[0];
 let pause=null;try{const g=JSON.parse(gate?.value||'{}');if(g.nextAt>Date.now())pause={reason:g.reason,until:new Date(g.nextAt).toISOString()};}catch{}
 const items=rows.map(r=>({...r,status:mailDisplayState(r),retryAllowed:retryAllowed(r)}));
 return {totals,pause,items:items.filter(r=>(!query.status||r.status===query.status)&&(!query.source||r.source===query.source)),limit:200,
  notice:'Son 200 qeyd göstərilir; sayğaclar bütün qeydlərdəndir. Çatdırılıb — alıcının poçt serverinə çatma hadisəsidir, Gələnlər qovluğuna zəmanət deyil.'};
}
export async function retryMail(pool,actor,input){
 if(input?.source!=='customer'||typeof input.id!=='string'||input.id.length>256||input.confirm!==true)throw fail(400,'Bir məktubu seçib təkrar göndərişi təsdiqləyin.');
 const c=await pool.connect();try{
  await c.query('begin');
  const row=(await c.query('select *,\'customer\' source from mirpanel_community.customer_order_mail where event_key=$1 for update',[input.id])).rows[0];
  if(!row||!retryAllowed(row))throw fail(409,'Bu məktub təhlükəsiz avtomatik təkrar üçün uyğun deyil. Qəbul edilmiş, bloklanmış və qeyri-müəyyən göndəriş təkrarlanmır.');
  await c.query("update mirpanel_community.customer_order_mail set state='queued',reason='ADMIN_REVIEWED_RETRY',reviewed_at=now(),next_at=now(),updated_at=now() where event_key=$1",[input.id]);
  await c.query("insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details) values($1,'mail.retry',$2,'Bir məktub üçün sahibin təsdiqlədiyi təkrar yoxlama',$3)",[actor,input.id,JSON.stringify({source:'customer',previousReason:row.reason})]);
  await c.query('commit');return {queued:true,message:'Məktub yenidən yoxlama növbəsinə alındı. Bu, göndərilmə və ya çatdırılma təsdiqi deyil.'};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
