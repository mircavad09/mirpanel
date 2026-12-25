import {markCustomerConfirmed} from './epoint-late-payment.mjs';
import {widgetIssue} from './community/public/epoint-widget-issue.js';
export async function recordWidgetIssue(pool,user,body){
 if(typeof body?.ref!=='string'||!/^[a-f0-9-]{36}$/.test(body.ref))throw Object.assign(Error('Ödəniş istinadı düzgün deyil.'),{status:400});
 const q=(await pool.query('select id,method from mirpanel_community.epoint_checkout_requests where id=$1 and user_id=$2',[body.ref,user])).rows[0];
 if(!q)throw Object.assign(Error('Ödəniş tapılmadı.'),{status:404});
 // The payment window reported an approval; only the bank's result is missing.
 if(body.code==='confirmed')return markCustomerConfirmed(pool,user,q.id);
 if(q.method!=='google-pay')return {ok:true};
 const issue=widgetIssue({error:{code:body.code,message:body.code}});
 await pool.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
 select 'system','epoint-widget','payment.widget_issue','payment',$1,$2 where not exists(select 1 from public.payment_audit_log where action='payment.widget_issue' and entity_id=$1 and created_at>now()-interval '1 minute')`,[q.id,issue]);
 return {ok:true};
}
