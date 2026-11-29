// Durable diagnostics, not a queue: never stores a recipient, OTP or message.
export async function authMailAttempt(pool,id,userId,state,{reason=null,providerId=null,providerStatus=null}={}){
 try{
  if(!(await pool.query("select to_regclass('mirpanel_community.auth_mail_attempts') present")).rows[0].present)return;
  await pool.query(`insert into mirpanel_community.auth_mail_attempts(id,user_id,state,reason,provider_id,provider_status,finished_at)
   values($1,$2,$3,$4,$5,$6,case when $3='sending' then null else now() end)
   on conflict(id) do update set state=excluded.state,reason=excluded.reason,provider_id=excluded.provider_id,
   provider_status=excluded.provider_status,finished_at=excluded.finished_at`,[id,userId,state,reason,providerId,providerStatus]);
 }catch{console.warn('AUTH_MAIL_TELEMETRY_UNAVAILABLE');}
}
