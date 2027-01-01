import crypto from 'node:crypto';
import webpush from 'web-push';
import {randomUUID} from 'node:crypto';
import {prepareAdminSupportPush,prepareInstantSupportPush,deviceExpiry,drainAdminSupportPush,supportPushContent} from './admin-support-push.mjs';

const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const denied=message=>Object.assign(Error(message),{status:400});
const base64=/^[A-Za-z0-9_-]+$/;
export const pushErrorCode=error=>{
 const status=error?.statusCode;
 if(Number.isInteger(status)&&status>=400&&status<=599)return 'HTTP_'+status;
 const code=error?.code;
 return typeof code==='string'&&/^(?:(?:[0-9]{2}|P0|XX)[0-9A-Z]{3}|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ABORT_ERR)$/.test(code)?code:'PUSH_FAILED';
};
export function validatePushSubscription(value){
 if(!value||typeof value.endpoint!=='string'||value.endpoint.length>2048)throw denied('Bildiriş abunəliyi düzgün deyil.');
 let url;
 try{url=new URL(value.endpoint);}catch{throw denied('Bildiriş ünvanı düzgün deyil.');}
 // Only browser vendors' push gateways can be contacted, never arbitrary URLs.
 const allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','updates-autopush.stage.mozaws.net','web.push.apple.com'];
 if(url.protocol!=='https:'||url.port||url.username||url.password||
  !allowed.includes(url.hostname)&&!url.hostname.endsWith('.notify.windows.com')&&!url.hostname.endsWith('.push.apple.com'))throw denied('Bildiriş xidməti dəstəklənmir.');
 const {p256dh,auth}=value.keys||{};
 if(typeof p256dh!=='string'||typeof auth!=='string'||!base64.test(p256dh)||!base64.test(auth)||
  Buffer.from(p256dh,'base64url').length!==65||Buffer.from(auth,'base64url').length!==16)throw denied('Bildiriş açarları düzgün deyil.');
 try{crypto.ECDH.convertKey(Buffer.from(p256dh,'base64url'),'prime256v1');}
 catch{throw denied('Bildiriş açarı düzgün deyil.');}
 return {endpoint:url.href,keys:{p256dh,auth}};
}
export function createAdminPush({pool:loadPool,workerPool=loadPool,security,binding,send=webpush.sendNotification}){
 let keysPromise,running,timer,supportRun,again=false,signalSupport;
 const commitTimes=new Map();
 async function prepare(pool){await prepareAdminSupportPush(pool);await prepareInstantSupportPush(pool);}
 async function prepareIfInstalled(pool){
  if(!(await pool.query("select to_regclass('mirpanel_community.admin_push_devices') is not null ready")).rows[0].ready)return false;
  await prepare(pool);return true;
 }
 async function keys(pool){
  if(keysPromise)return keysPromise;
  keysPromise=(async()=>{
   const read=()=>pool.query('select public_key,private_cipher from mirpanel_community.admin_push_keys where id');
   let {rows:[row]}=await read();
   if(!row){
    const fresh=webpush.generateVAPIDKeys();
    await pool.query('insert into mirpanel_community.admin_push_keys(id,public_key,private_cipher) values(true,$1,$2) on conflict do nothing',
     [fresh.publicKey,security.encryptSecret(fresh.privateKey)]);
    ({rows:[row]}=await read());
   }
   return {publicKey:row.public_key,privateKey:security.decryptSecret(row.private_cipher)};
  })();
  try{return await keysPromise;}catch(e){keysPromise=null;throw e;}
 }
 async function removeSession(id){
  if(!id)return;
  const pool=await loadPool();
  const {rows:[row]}=await pool.query("select to_regclass('mirpanel_community.admin_push_devices') as available");
  if(row.available)await pool.query('delete from mirpanel_community.admin_push_devices where session_hash=$1',[hash(id)]);
 }
 async function deliver(pool,cipher,data,TTL,content){
  const pair=await keys(pool),subscription=validatePushSubscription(JSON.parse(security.decryptSecret(cipher)));
  const host=new URL(subscription.endpoint).hostname;
  if(content)data={...data,...supportPushContent(content,host)};
  const options={TTL,urgency:'high',timeout:10000,vapidDetails:{subject:'https://mirpanel.com/elaqe',...pair}};
  if(data.kind!=='support')return send(subscription,JSON.stringify(data),options);
  const provider=host.endsWith('.push.apple.com')?'apple':host==='fcm.googleapis.com'?'google':'other';
  const waitMs=Math.max(0,Date.now()-(commitTimes.get(data.id)??new Date(content.created_at).getTime()));
  const log=status=>console.info('ADMIN_SUPPORT_PUSH_SENT',{waitMs,provider,status});
  try{const result=await send(subscription,JSON.stringify(data),options);log('sent');return result;}
  catch(error){log(pushErrorCode(error));throw error;}
 }
 async function handle({request,response,scope,owner,team=null,json,body}){
  const pool=await loadPool();
  if(team&&team.role&&team.role!=='staff')return json(response,403,{error:'Canlı dəstək icazəsi tələb olunur.'});
  await prepare(pool);
  response.setHeader?.('Cache-Control','private, no-store');
  if(request.method==='GET'){
   const pair=await keys(pool);
   return json(response,200,{publicKey:pair.publicKey,sessionRequired:true,preferenceKey:crypto.createHash('sha256').update(JSON.stringify([owner,team?.id??null])).digest('hex').slice(0,24)});
  }
  const input=await body(request,5000);
  const account=[owner,team?.id??null,team?.version??null,scope.binding];
  const own='owner_id=$2 and team_id is not distinct from $3::uuid and team_version is not distinct from $4::int and auth_binding=$5';
  const table='mirpanel_community.admin_push_devices';
  if(['refresh','settings','disable','test','status'].includes(input.action)){
   if(typeof input.endpoint!=='string'||input.endpoint.length>2048)throw denied('Abunəlik tapılmadı.');
   const params=[hash(input.endpoint),...account];
   if(input.action==='status'){
    const {rows:[row]}=await pool.query(`select coalesce(expires_at,created_at+interval '90 days') "expiresAt" from ${table} d
     where endpoint_hash=$1 and ${own} and ${deviceExpiry('d')}`,params);
    return json(response,200,{active:!!row,expiresAt:row?.expiresAt??null});
   }
   if(input.action==='disable'){
    await pool.query(`delete from ${table} where endpoint_hash=$1 and ${own}`,params);
    return json(response,200,{ok:true});
   }
   if(input.action==='test'){
    const {rows:[row]}=await pool.query(`update ${table} d set test_times=array(
      select t from unnest(d.test_times) t where t>now()-interval '1 minute')||now()
     where endpoint_hash=$1 and ${own} and ${deviceExpiry('d')}
      and (select count(*) from unnest(d.test_times) t where t>now()-interval '1 minute')<3
     returning subscription_cipher`,params);
    if(!row)return json(response,429,{error:'Cihaz aktiv deyil və ya dəqiqəlik sınaq limiti dolub.'});
    try{await deliver(pool,row.subscription_cipher,{kind:'test',id:randomUUID()},60,{name:'Emin Ibrahimli',body:'Bu sınaq mesajıdır'});}
    catch(error){
     if([404,410].includes(error.statusCode))await pool.query(`delete from ${table} where endpoint_hash=$1 and ${own} and subscription_cipher=$6`,[...params,row.subscription_cipher]);
     return json(response,502,{error:'Sınaq bildirişi çatmadı: '+pushErrorCode(error)});
    }
    return json(response,200,{ok:true});
   }
   const changes=input.action==='settings';
   const {rows:[row]}=await pool.query(`update ${table} d set expires_at=now()+interval '90 days',session_hash=$6,
     support_since=case when $7::boolean is true and not support_enabled then now() else support_since end,
     support_enabled=coalesce($7,support_enabled),topup_enabled=coalesce($8,topup_enabled),quiet=coalesce($9,quiet)
    where endpoint_hash=$1 and ${own} and ${deviceExpiry('d')}
    returning support_enabled,topup_enabled,quiet`,[...params,scope.hash,
     changes&&typeof input.support==='boolean'?input.support:null,
     team?false:changes&&typeof input.topup==='boolean'?input.topup:null,
     changes&&typeof input.quiet==='boolean'?input.quiet:null]);
   return json(response,200,{active:!!row,support:row?.support_enabled??false,topup:!team&&!!row?.topup_enabled,quiet:!!row?.quiet});
  }
  if(input.action&&input.action!=='register')throw denied('Əməliyyat dəstəklənmir.');
  const subscription=validatePushSubscription(input.subscription);
  await keys(pool);
  const {rows:[row]}=await pool.query(`insert into ${table} as d(endpoint_hash,subscription_cipher,owner_id,
   team_id,team_version,auth_binding,session_hash,expires_at,support_enabled,topup_enabled,support_since)
   values($1,$2,$3,$4,$5,$6,$7,now()+interval '90 days',$8,$9,case when $8 then now() end)
   on conflict(endpoint_hash) do update set subscription_cipher=excluded.subscription_cipher,
   expires_at=excluded.expires_at,session_hash=excluded.session_hash,
   support_enabled=case when $8 then true else d.support_enabled end,
   support_since=case when $8 and not d.support_enabled then now() else d.support_since end,
   team_version=excluded.team_version,auth_binding=excluded.auth_binding
   where d.owner_id=excluded.owner_id and d.team_id is not distinct from excluded.team_id
   returning support_enabled,topup_enabled,quiet`,
   [hash(subscription.endpoint),security.encryptSecret(JSON.stringify(subscription)),...account,scope.hash,
    input.action==='register',!team]);
  if(!row)return json(response,409,{error:'Bu brauzerin abunəliyi başqa panel hesabına bağlıdır.'});
  return json(response,200,{ok:true,active:true,support:row.support_enabled,topup:!team&&row.topup_enabled,quiet:row.quiet});
 }
 async function drain(){
  const pool=await workerPool();
  const exists=(await pool.query("select to_regclass('mirpanel_community.admin_topup_push') as available")).rows[0]?.available;
  if(!exists)return;
  await prepare(await loadPool());
  await pool.query(`insert into mirpanel_community.admin_topup_push(topup_id,endpoint_hash)
   select t.id,d.endpoint_hash from mirpanel_community.wallet_topups t
   cross join mirpanel_community.admin_push_devices d
   where t.status='reviewing' and t.receipt is not null and t.submitted_at>now()-interval '5 minutes'
   and t.submitted_at>=d.created_at and d.auth_binding=$1 and d.team_id is null and d.topup_enabled
   and ${deviceExpiry('d')} and not(d.quiet and (t.submitted_at at time zone 'Asia/Baku')::time<time '10:00')
   on conflict do nothing`,[binding]);
  await pool.query("update mirpanel_community.admin_topup_push set state='uncertain',updated_at=now() where state='sending' and updated_at<now()-interval '2 minutes'");
  for(let i=0;i<20;i++){
   const {rows:[job]}=await pool.query(`with next as(
    select topup_id,endpoint_hash from mirpanel_community.admin_topup_push where state='queued' and next_at<=now()
    order by next_at for update skip locked limit 1)
    update mirpanel_community.admin_topup_push q set state='sending',attempts=attempts+1,updated_at=now()
    from next where q.topup_id=next.topup_id and q.endpoint_hash=next.endpoint_hash returning q.topup_id,q.endpoint_hash,q.attempts`);
   if(!job)return;
   const {rows:[data]}=await pool.query(`select d.subscription_cipher,t.requested_cents::text,t.submitted_at,u.name,n.member_number::text
    from mirpanel_community.admin_push_devices d
    join mirpanel_community.owner_identity o on o.id=true and o.user_id=d.owner_id
    join mirpanel_community."user" owner on owner.id=o.user_id and owner."emailVerified"=true
    join mirpanel_community.wallet_topups t on t.id=$2
    join mirpanel_community."user" u on u.id=t.user_id
    left join mirpanel_community.community_member_numbers n on n.user_id=t.user_id
    where d.endpoint_hash=$1 and d.auth_binding=$3 and d.team_id is null and d.topup_enabled and ${deviceExpiry('d')}
    and not(d.quiet and ((now() at time zone 'Asia/Baku')::time<time '10:00' or (t.submitted_at at time zone 'Asia/Baku')::time<time '10:00'))
    and t.status='reviewing' and t.submitted_at>=d.created_at and t.submitted_at>now()-interval '5 minutes'`,[job.endpoint_hash,job.topup_id,binding]);
   let state='failed';
   if(data){
    try{
     const amount=(Number(data.requested_cents)/100).toFixed(2).replace('.',',');
     await deliver(pool,data.subscription_cipher,{id:job.topup_id,title:'Yeni balans müraciəti · '+amount+' ₼',
      body:data.name+' · #'+(data.member_number||'—'),createdAt:new Date(data.submitted_at).getTime()},120);
     state='sent';
    }catch(e){
     if([404,410].includes(e.statusCode))await pool.query('delete from mirpanel_community.admin_push_devices where endpoint_hash=$1 and subscription_cipher=$2',[job.endpoint_hash,data.subscription_cipher]);
     // A completed 429 response is safe to retry. Unknown acceptance is retained.
     state=(e.statusCode===429||e.statusCode>=500&&e.statusCode<=599)&&job.attempts<3?'queued':e.statusCode?'failed':'uncertain';
     console.warn('ADMIN_TOPUP_PUSH_RETRY',pushErrorCode(e));
    }
   }
   await pool.query(`update mirpanel_community.admin_topup_push set state=$3,next_at=now()+interval '30 seconds',updated_at=now()
    where topup_id=$1 and endpoint_hash=$2`,[job.topup_id,job.endpoint_hash,state]);
  }
 }
 // A notice about the site itself goes to the owner's own devices, never to a team member's (XO-1).
 async function ownerDevices(){
  const pool=await workerPool();
  if(!await prepareIfInstalled(await loadPool()))return [];
  return (await pool.query(`select d.endpoint_hash,d.subscription_cipher from mirpanel_community.admin_push_devices d
   join mirpanel_community.owner_identity o on o.id=true and o.user_id=d.owner_id
   join mirpanel_community."user" owner on owner.id=o.user_id and owner."emailVerified"=true
   where d.team_id is null and d.auth_binding=$1 and ${deviceExpiry('d')}`,[binding])).rows;
 }
 // 'retry' only when every device gave a sure temporary refusal; an unknown result is never repeated.
 async function sendOwner(devices,data){
  const pool=await workerPool(),pushing=await Promise.allSettled(devices.map(d=>deliver(pool,d.subscription_cipher,data,43200)));
  let sent=false,retry=true;
  for(const [i,result] of pushing.entries()){
   if(result.status==='fulfilled'){sent=true;continue;}
   const status=result.reason?.statusCode;
   if([404,410].includes(status))await pool.query('delete from mirpanel_community.admin_push_devices where endpoint_hash=$1 and subscription_cipher=$2',[devices[i].endpoint_hash,devices[i].subscription_cipher]);
   if(!(status===429||status>=500&&status<=599))retry=false;
   console.warn('ADMIN_SERVICE_PUSH_FAILED',pushErrorCode(result.reason));
  }
  return sent?'sent':retry?'retry':'failed';
 }
 const wakeTopup=()=>running??=(drain().catch(error=>console.warn('ADMIN_PUSH_WORKER_FAILED',pushErrorCode(error))).finally(()=>{running=null;}));
 function wakeSupport(id,committedAt){
  if(id){commitTimes.set(id,committedAt);if(commitTimes.size>1000)commitTimes.delete(commitTimes.keys().next().value);}
  again=true;signalSupport?.('wake');
  if(supportRun)return supportRun;
  supportRun=(async()=>{
   const pool=await loadPool();
   if(!await prepareIfInstalled(pool))return;
   do{
    again=false;
    const more=await drainAdminSupportPush(pool,binding,deliver,error=>console.warn('ADMIN_SUPPORT_PUSH_RETRY',pushErrorCode(error)),{
     interrupt(){let resolve;const promise=new Promise(r=>{resolve=r;signalSupport=r;});if(again){again=false;resolve('wake');}
      return {promise,cancel(){if(signalSupport===resolve)signalSupport=null;}};}
    });
    if(more)again=true;
   }while(again);
  })().catch(error=>console.warn('ADMIN_SUPPORT_PUSH_WORKER_FAILED',pushErrorCode(error))).finally(()=>{supportRun=null;signalSupport=null;});
  return supportRun;
 }
 const wake=()=>Promise.all([wakeSupport(),wakeTopup()]);
 return {handle,removeSession,ownerDevices,sendOwner,wake,wakeSupport,prepare:prepareIfInstalled,start(){timer??=setInterval(wake,5000);timer.unref?.();void wake();},stop(){clearInterval(timer);return Promise.allSettled([running,supportRun]);}};
}
