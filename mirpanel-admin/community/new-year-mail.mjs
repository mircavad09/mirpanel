import fs from 'node:fs';import crypto from 'node:crypto';
import {readMarketing,writeMarketing,recipientHash} from './marketing-mail.mjs';
import {marketingEligibility} from './marketing-preferences.mjs';
import {scheduleResendMail} from './resend-mail-scheduler.mjs';

// One New Year letter to customers who asked for e-mail updates. Nothing here
// starts by itself: a run needs a fresh one-use command row, written by hand,
// and that row is deleted when it is taken, so a restart finds nothing to do.
export const letterId='newyear-2027',commandId='marketing-command:'+letterId,summaryId='marketing-campaign:'+letterId;
export const letterSubject='Yeni iliniz mübarək!';
const template=fs.readFileSync(new URL('./new-year-letter.html',import.meta.url),'utf8').trim();
const S='mirpanel_community.',V=S+'verification';
const bounced=['RESEND_BOUNCED','RESEND_SUPPRESSED'];
export const lastMoment=Date.parse('2027-01-02T22:00:00+04:00');
export const inHours=ms=>{const hour=new Date(ms+4*3600000).getUTCHours();return ms<lastMoment&&hour>=9&&hour<23;};
const rowId=(hash,test)=>`marketing-recipient:${letterId}${test?'-test':''}:${hash}`;

export function newYearLetter(url){
 return {subject:letterSubject,htmlBody:template.replace('{{UNSUBSCRIBE_URL}}',url),
  textBody:`Yeni iliniz mübarək!

Hörmətli müştərimiz, bu il bizimlə olduğunuz və bizə güvəndiyiniz üçün təşəkkür edirik.

Yeni il evinizə sevinc, ailənizə cansağlığı, işlərinizə uğur gətirsin.

Hörmətlə, MirPanel komandası

Bu məktubu MirPanel yeniliklərinə razılıq verdiyiniz üçün alırsınız.
Bu məktublardan çıx: ${url}`,
  headers:{'List-Unsubscribe':`<${url}>`,'List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}};
}
// Everyone who ever answered the consent question, with the one reason that leaves them out (null = gets the letter).
const peopleQuery=`select u.id,u.email,u."emailVerified" verified,coalesce(p.blocked,false) blocked,v.value consent,
  exists(select 1 from ${S}team_accounts t where lower(trim(t.gmail))=lower(trim(u.email)))
   or exists(select 1 from ${S}team_notify_settings t where lower(trim(t.email))=lower(trim(u.email)))
   or exists(select 1 from ${S}owner_identity t where t.user_id=u.id or lower(trim(t.verified_email))=lower(trim(u.email))) staff,
  exists(select 1 from ${S}routing_sellers t where t.user_id=u.id or lower(trim(t.email))=lower(trim(u.email)))
   or exists(select 1 from ${S}user_seller_settings t where t.user_id=u.id and t.enabled) seller,
  exists(select 1 from ${S}community_order_owners o join ${S}customer_order_mail m on m.order_id=o.order_id where o.user_id=u.id and m.reason=any($1)) returned
 from ${V} v join ${S}"user" u on v.id='marketing-consent:'||u.id left join ${S}community_profiles p on p.user_id=u.id
 where v.identifier='marketing-consent' and ($2::text is null or u.id=$2) order by u.id`;
const testAddress=/^(?:test|sinaq|fixture|numune|demo)[^@]*@|@(?:[^@]*\.)?(?:example\.\w+|mirpanel\.com|[^@]*\.(?:test|invalid|example|localhost))$/i;
export async function people(db,security,userId=null){
 const {rows}=await db.query(peopleQuery,[bounced,userId]);
 const suppressed=new Map((await db.query(`select substr(id,length('marketing-suppression:')+1) hash,value from ${V} where identifier='marketing-suppression'`)).rows.map(r=>[r.hash,JSON.parse(r.value).reason]));
 return rows.map(row=>{
  const hash=recipientHash(security,row.email||''),consent=JSON.parse(row.consent||'null'),stop=suppressed.get(hash);
  const reason=stop==='recipient_unsubscribed'||!stop&&!consent?.enabled?'unsubscribed':stop||row.returned?'returned_before':!row.verified?'not_verified':row.blocked?'blocked':
   consent.recipientHash!==hash?'address_changed':row.staff?'staff':row.seller?'seller':testAddress.test(row.email)?'test':null;
  return {id:row.id,email:row.email,hash,reason};
 });
}
export async function letterCounts(db){
 const {rows}=await db.query(`select value from ${V} where identifier='marketing-recipient' and id like $1`,[`marketing-recipient:${letterId}:%`]);
 const out={claimed:0,accepted:0,delivered:0,returned:0,complained:0,uncertain:0,failed:0,waiting:0};
 for(const row of rows){const r=JSON.parse(row.value);
  if(r.state!=='queued')out.claimed++;
  if(r.state==='queued')out.waiting++;else if(r.state==='accepted')out.accepted++;else if(r.state==='failed')out.failed++;else out.uncertain++;
  if(r.providerEvent==='RESEND_DELIVERED')out.delivered++;
  if([...bounced,'RESEND_FAILED'].includes(r.providerEvent))out.returned++;
  if(r.providerEvent==='RESEND_COMPLAINED')out.complained++;
 }
 return out;
}
const tooManyReturned=c=>c.complained>0||c.returned>Math.max(c.accepted,1)*.03;

export function createNewYearMail({pool,security,transport,origin,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),log=line=>console.info('NEW_YEAR_MAIL',line),pollMs=30000,spacingMs=1050,firstBatch=50,checkMs=5*60000}){
 let timer,running,stopped=false;
 const gated=scheduleResendMail(pool,transport);
 const hold=reason=>Object.assign(Error(reason),{hold:reason});
 // Order letters, sign-in codes and seller notices always go first.
 const urgent=async c=>(await c.query(`select exists(select 1 from ${S}customer_order_mail where state='sending' or state='queued' and next_at<=now()+interval '2 seconds' and created_at>now()-interval '3 minutes')
   or exists(select 1 from ${S}seller_mail where state='sending' or state='queued' and next_at<=now()+interval '2 seconds' and created_at>now()-interval '3 minutes')
   or exists(select 1 from ${V} where identifier in('mirpanel-code/queued','mirpanel-code/retry','mirpanel-code/sending')) busy`)).rows[0].busy;
 async function deliver(person,test){
  const id=rowId(person.hash,test),key=`${letterId}${test?'-test':''}:${person.hash}`;
  // Same person, same address in the letter: a repeated request is the same request for the provider.
  const token=Buffer.from(security.hashToken('unsubscribe:'+key),'hex').toString('base64url');
  const base={campaignId:letterId,recipientHash:person.hash,userId:person.id};
  const finish=(state,extra)=>pool.query(`update ${V} set value=(value::jsonb||$2::jsonb)::text,"updatedAt"=now() where id=$1 and value::jsonb->>'state'='sending'`,[id,JSON.stringify({state,...extra})]);
  const claim=async c=>{
   if(!inHours(now()))throw hold('OUT_OF_HOURS');
   if(await urgent(c))throw hold('ORDER_MAIL_FIRST');
   const summary=await readMarketing(c,summaryId)||{};
   if(summary.lastAt>now()-1000)throw hold('ONE_PER_SECOND');
   // The answer given a moment ago counts, not the one from when the list was read.
   if(!test){
    await c.query('select pg_advisory_xact_lock(hashtext($1))',['marketing:'+person.hash]);
    const [fresh]=await people(c,security,person.id);
    if(!fresh||fresh.reason||fresh.hash!==person.hash||!(await marketingEligibility(c,security,person.id)).subscribed)throw hold('NO_LONGER_ELIGIBLE');
   }
   const taken=await c.query(`insert into ${V}(id,identifier,value,"expiresAt") values($1,'marketing-recipient',$2,'9999-12-31')
     on conflict(id) do update set value=excluded.value,"updatedAt"=now() where ${V.split('.')[1]}.value::jsonb->>'state'='queued' returning id`,
    [id,JSON.stringify({...base,state:'sending',startedAt:new Date(now()).toISOString()})]);
   if(!taken.rowCount)throw hold('ALREADY_SENT');
   await writeMarketing(c,'marketing-token:'+crypto.createHash('sha256').update(token).digest('hex'),{recipientHash:person.hash,campaignId:letterId});
   await writeMarketing(c,summaryId,{...summary,lastAt:now()});
  };
  const message={...newYearLetter(`${origin}/api/community/marketing/unsubscribe?t=${token}`),user:{email:person.email},idempotencyKey:key};
  for(;;){
   if(stopped)return 'stopped';
   try{const receipt=await gated('order',message,{releaseBeforeSend:true,beforeSend:claim});await finish('accepted',{providerId:receipt.id});return 'accepted';}
   catch(e){
    if(e.hold==='ALREADY_SENT'||e.hold==='NO_LONGER_ELIGIBLE')return 'skipped';
    if(e.hold==='OUT_OF_HOURS')return 'out_of_hours';
    if(e.hold||e.providerNotCalled){await sleep(e.hold==='ORDER_MAIL_FIRST'?2000:Math.min(e.retryAfterMs||300,60000));continue;}
    // The provider said it did not take the letter: only then may the same one go again, by a later command.
    if(e.deliveryDisposition==='retry'){await finish('queued',{reason:e.deliveryCode});return 'refused';}
    if(e.deliveryDisposition==='failed'){await finish('failed',{reason:e.deliveryCode});return 'failed';}
    await finish('uncertain',{reason:e.deliveryCode||'SEND_RESULT_UNKNOWN'});return 'uncertain';
   }
  }
 }
 const take=async()=>{const row=(await pool.query(`delete from ${V} where id=$1 returning value`,[commandId])).rows[0];return row&&JSON.parse(row.value);};
 async function note(action,result,extra={}){
  const counts=await letterCounts(pool),summary=await readMarketing(pool,summaryId)||{};
  await writeMarketing(pool,summaryId,{...summary,...extra.save,result,action,at:new Date(now()).toISOString(),counts,...(extra.list?{list:extra.list}:{})});
  log(JSON.stringify({action,result,...counts,...(extra.list||{})}));return result;
 }
 async function run(command){
  const {action}=command,age=now()-Date.parse(command.at);
  if(!(age>=-60000&&age<5*60000))return note(action,'COMMAND_TOO_OLD');
  const all=await people(pool,security),list={recipients:all.filter(x=>!x.reason).length,out:{}};
  for(const x of all)if(x.reason)list.out[x.reason]=(list.out[x.reason]||0)+1;
  if(action==='count')return note(action,'COUNTED',{list});
  if(action==='test'){
   const owner=(await pool.query(`select user_id id,verified_email email from ${S}owner_identity limit 1`)).rows[0];
   if(!owner?.email)return note(action,'NO_OWNER_ADDRESS',{list});
   return note(action,'TEST_'+(await deliver({...owner,hash:recipientHash(security,owner.email)},true)).toUpperCase(),{list});
  }
  if(action!=='send'&&action!=='continue')return note(action,'UNKNOWN_COMMAND');
  if(command.ownerSaid!=='göndər')return note(action,'OWNER_WORD_MISSING');
  const test=(await pool.query(`select value from ${V} where identifier='marketing-recipient' and id like $1`,[`marketing-recipient:${letterId}-test:%`])).rows[0];
  if(!test||JSON.parse(test.value).providerEvent!=='RESEND_DELIVERED')return note(action,'TEST_LETTER_NOT_DELIVERED');
  let counts=await letterCounts(pool),summary=await readMarketing(pool,summaryId)||{};
  if(counts.claimed>=firstBatch){
   // After the first letters somebody looks at the provider's own numbers and says so.
   if(action!=='continue'||command.complaints!==0)return note(action,'CHECK_FIRST_LETTERS');
   if(!(now()-summary.lastAt>=checkMs)&&!summary.checked)return note(action,'WAIT_FIVE_MINUTES');
   if(tooManyReturned(counts))return note(action,'STOPPED_RETURNED');
   await writeMarketing(pool,summaryId,{...summary,checked:true});
  }
  const room=counts.claimed<firstBatch?firstBatch-counts.claimed:Infinity;let done=0,bad=0;
  for(const person of all){
   if(person.reason)continue;
   if(done>=room)return note(action,'FIRST_LETTERS_SENT');
   if(stopped)return note(action,'SERVER_STOPPING');
   if(await readMarketing(pool,rowId(person.hash)).then(r=>r&&r.state!=='queued'))continue;
   const next=await readMarketing(pool,commandId);if(next){await take();if(next.action==='stop')return note(action,'STOPPED_BY_HAND');}
   const result=await deliver(person,false);
   if(result==='out_of_hours')return note(action,'OUT_OF_HOURS');
   if(result==='stopped')return note(action,'SERVER_STOPPING');
   if(result==='refused')return note(action,'PROVIDER_LIMIT');
   if(result!=='skipped')done++;
   bad=result==='accepted'||result==='skipped'?0:bad+1;
   if(bad>=3)return note(action,'STOPPED_ERRORS');
   if(room===Infinity&&done%20===0&&tooManyReturned(await letterCounts(pool)))return note(action,'STOPPED_RETURNED');
   await sleep(spacingMs);
  }
  return note(action,'ALL_SENT');
 }
 function wake(){
  if(!running)running=(async()=>{const command=await take();if(command)return run(command);})()
   .catch(()=>{console.warn('NEW_YEAR_MAIL_ERROR');}).finally(()=>{running=null;if(now()>lastMoment)clearInterval(timer);});
  return running;
 }
 return {wake,start(){if(!timer&&now()<lastMoment){timer=setInterval(wake,pollMs);timer.unref?.();}},stop(){stopped=true;clearInterval(timer);timer=null;return running;}};
}
