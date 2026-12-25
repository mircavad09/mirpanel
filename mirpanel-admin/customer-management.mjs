import crypto from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parseTopupCents} from './community/public/topup-amount.js';
import {ensureSchema} from './community/schema-setup.mjs';
import {requireAllowed} from './community/group-control.mjs';
import {Repository} from './community/repository.mjs';
import {saveProfile,profileDetails} from './community/profile-details.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status}),uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/i.test(x);
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
export async function ensureCustomerManagement(pool){await ensureSchema(pool,'customer-management',await readFile(new URL('./community/customer-management.sql',import.meta.url),'utf8'));}
// This dispatcher receives a trusted scoped request from the already authenticated
// admin gateway. Neither customer headers nor body fields can establish identity.
export function createCustomerManagement({pool: getPool,shop,withCustomer,read,secret,epoint,authorize,now=Date.now}){
 let activeMutations=0;const financial=new Set(['/api/payments/shop/checkout','/api/payments/shop/epoint','/api/payments/epoint/start']);
 const hmac=value=>crypto.createHmac('sha256',secret).update(canonical(value)).digest('hex');
 return async function manage(original,g,grantId,target,input){
  const pool=await getPool();if(authorize&&!await authorize(original,g))throw fail(403,'Admin səlahiyyəti bitib.');if(!(await pool.query('select 1 from mirpanel_community."user" where id=$1',[g.userId])).rowCount)throw fail(404,'Müştəri tapılmadı.');await requireAllowed(pool,g.owner);await requireAllowed(pool,g.userId);
  if(target==='/api/manage/session')return {mode:'manage',userId:g.userId};
  const u=new URL(target,'http://managed.invalid'),path=u.pathname,post=input!==undefined;
  if(!target.startsWith('/api/')||u.origin!=='http://managed.invalid'||u.hash)throw fail(403,'Bu əməliyyata icazə verilmir.');
  const owner=hmac(['customer-management-owner',grantId,g.owner,g.userId]);
  return withCustomer(g.userId,async req=>{
   const action=async(p,b)=>{
    const url=new URL(p,'http://managed.invalid'),n=url.pathname,q=url.searchParams;
    if(n==='/api/payments/shop/quote')return shop.quote(req,b.items,owner);
    if(n==='/api/payments/shop/renewal'){
     if(!['options','existing-quote','cart-select'].includes(b.action))throw fail(403,'Bu yeniləmə əməliyyatına icazə verilmir.');return shop.renewal(req,b,owner);
    }
    if(n==='/api/payments/shop/draft')return b?shop.saveDraft(req,owner,b):shop.getDraft(req,owner,q.get('id'));
    if(n==='/api/payments/shop/drafts'&&!b)return shop.listDrafts(req,owner);
    if(n==='/api/payments/shop/draft/remove')return shop.removeDrafts(req,owner,b.ids);
    if(n==='/api/payments/shop/checkout')return b?shop.checkout(req,owner,b):shop.get(req,owner,q.get('id'));
    if(n==='/api/payments/shop/epoint')return shop.startProductPayment(req,owner,b);
    if(n==='/api/payments/shop/payment-selection'&&!b)return shop.paymentSelection(req,owner,q.get('id'),{force:q.get('check')==='1',automatic:q.get('check')==='auto',observe:q.get('check')==='observe'});
    if(n==='/api/payments/shop/payment-abandon'&&b)return shop.abandonPayment(req,owner,b.id);
    if(n==='/api/payments/shop/wallet'&&!b)return shop.wallet(req,Object.fromEntries(q));
    if(n==='/api/payments/shop/prices'&&!b)return shop.prices(req);
    if(n==='/api/payments/shop/subscriptions'&&!b)return shop.subscriptions(req);
    if(n==='/api/payments/shop/player-name'&&b)return shop.playerName(req,b);
    if(n==='/api/payments/shop/epinby-account'&&b)return shop.checkEpinbyAccount(req,b);
    if(['/api/payments/epoint/start','/api/payments/epoint/checkout','/api/payments/epoint/status','/api/payments/epoint/leave'].includes(n))return epoint(pool,g.userId,n,b,q);
    if(n==='/api/community/profile'&&b){
     const c=await pool.connect();try{await c.query('begin');profileDetails(b);const user=(await c.query('select * from mirpanel_community."user" where id=$1',[g.userId])).rows[0];await new Repository(c).ensure(user);await c.query('select 1 from mirpanel_community.community_profiles where user_id=$1 for update',[g.userId]);const before=(await c.query('select display_name,first_name,last_name,phone,whatsapp,social_links,avatar from mirpanel_community.community_profiles where user_id=$1',[g.userId])).rows[0];if(!before)throw fail(404,'Profil tapılmadı.');profileDetails(b);await saveProfile(c,{id:g.userId},b);const after=(await c.query('select display_name,first_name,last_name,phone,whatsapp,social_links,avatar from mirpanel_community.community_profiles where user_id=$1',[g.userId])).rows[0];await c.query('insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[g.owner,'customer-management-profile',g.userId,'Admin nümayəndəliyi',{grantId,before,after}]);await c.query('commit');return {ok:true};}catch(e){await c.query('rollback');throw e;}finally{c.release();}
    }
    if(!b){const d=await read(g.userId,p);return n==='/api/community/state'?{...d,readOnly:false,delegation:true}:d;}
    throw fail(403,'Bu əməliyyata nümayəndəlik rejimində icazə verilmir.');
   };
   const summary=async(p,b)=>{
    if(p==='/api/payments/epoint/start'){
     if(!['card','birbank','apple-pay','google-pay','m10'].includes(b.method))throw fail(400,'Ödəniş üsulunu seçin.');const cents=parseTopupCents(b.amount);return {customer:g.identity.name,userId:g.userId,cents,kind:'topup',method:b.method,items:[]};
    }
    if(p==='/api/payments/shop/checkout'&&b.mode!=='wallet'||p==='/api/payments/shop/epoint'&&(b.mode!=='epoint'||!['card','birbank','apple-pay','google-pay','m10'].includes(b.epointMethod)))throw fail(400,'Ödəniş üsulu düzgün deyil.');const q=await shop.quote(req,b.items,owner);if(q.items.some(x=>x.detailsMissing||x.termsMissing))throw fail(409,'Məhsul və yeniləmə məlumatlarını tamamlayın.');return {customer:g.identity.name,userId:g.userId,cents:q.totalCents,kind:'purchase',method:b.epointMethod||b.mode,items:q.items.map(x=>({productId:x.productId,title:x.title,plan:x.planName,quantity:x.quantity,unitCents:x.unitCents,renewal:x.renewalKind==='existing',sourceId:x.renewalSourceId||null})),documentPolicyVersion:q.documentPolicyVersion,checkoutConsentVersion:q.checkoutConsentVersion};
   };
   if(path==='/api/manage/prepare'){
    if(!post||!financial.has(input.path)||!uuid(input.data?.requestId))throw fail(400,'Son təsdiq əməliyyatı düzgün deyil.');await ensureCustomerManagement(pool);
    const hash=hmac([input.path,input.data]),prior=(await pool.query('select * from mirpanel_community.customer_management_ops where grant_id=$1 and action=$2 and request_hash=$3',[grantId,input.path,hash])).rows[0];if(prior&&prior.status!=='prepared')return {confirmationId:prior.id,...prior.summary};
    const kind=input.path==='/api/payments/epoint/start'?'topup':'purchase',previous=(await pool.query("select action,status,result,summary from mirpanel_community.customer_management_ops where grant_id=$1 and action in ('/api/payments/shop/epoint','/api/payments/epoint/start') and status<>'prepared' and summary->>'kind'=$2 order by created_at desc limit 1",[grantId,kind])).rows[0];
    if(previous){if(!previous.result?.id)throw fail(409,'Əvvəlki ödəniş başlatma nəticəsi qeyri-müəyyəndir. Yeni ödəniş yaratmadan əvvəlki sorğunu yoxlayın.');let state;try{state=await epoint(pool,g.userId,'/api/payments/epoint/checkout',undefined,new URLSearchParams({ref:previous.result.id}));}catch{throw fail(409,'Əvvəlki ödənişin nəticəsi yoxlanılmalıdır. Yeni əməliyyat yaradılmadı.');}if(state.status==='pending'&&state.confirming)throw fail(409,'Əvvəlki ödənişin nəticəsi gözlənilir. Mövcud bank əməliyyatını yoxlayın.');}
    const view=await summary(input.path,input.data),id=crypto.randomUUID();
    const saved=(await pool.query(`insert into mirpanel_community.customer_management_ops(id,grant_id,actor_id,user_id,action,request_hash,summary,expires_at) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(grant_id,action,request_hash) do update set summary=excluded.summary,expires_at=case when customer_management_ops.status='prepared' then excluded.expires_at else customer_management_ops.expires_at end returning id`,[id,grantId,g.owner,g.userId,input.path,hash,view,new Date(Math.min(g.expires,now()+300000))])).rows[0];return {confirmationId:saved.id,...view};
   }
   const readPost=path==='/api/payments/shop/quote'||path==='/api/payments/shop/renewal'&&['options','existing-quote'].includes(input?.action)||['/api/payments/shop/player-name','/api/payments/shop/epinby-account'].includes(path);
   if(!post||readPost)return action(target,input);
   // Persist an audit intent BEFORE any mutating customer service is called.
   await ensureCustomerManagement(pool);const payload={...input};delete payload.managementConfirmation;
   const hash=hmac([target,payload]),isFinancial=financial.has(path);
   let operation;
   if(isFinancial){operation=(await pool.query('select * from mirpanel_community.customer_management_ops where id=$1 and grant_id=$2 and actor_id=$3 and user_id=$4',[uuid(input.managementConfirmation)?input.managementConfirmation:null,grantId,g.owner,g.userId])).rows[0];if(!operation||operation.request_hash!==hash||operation.action!==path)throw fail(403,'Müştəri, məhsul və məbləğ üzrə son təsdiq tələb olunur.');if(operation.status==='prepared'&&new Date(operation.expires_at).getTime()<=now())throw fail(409,'Son təsdiqin vaxtı bitib. Məbləği yenidən yoxlayın.');}
   else{
    // Only the explicitly allowed non-financial form/profile writes reach action().
    if(!['/api/payments/shop/draft','/api/payments/shop/draft/remove','/api/payments/shop/renewal','/api/community/profile','/api/payments/shop/payment-abandon','/api/payments/epoint/leave'].includes(path))throw fail(403,'Bu əməliyyata icazə verilmir.');
    operation=(await pool.query(`insert into mirpanel_community.customer_management_ops(id,grant_id,actor_id,user_id,action,request_hash,summary,expires_at) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(grant_id,action,request_hash) do update set request_hash=excluded.request_hash returning *`,[crypto.randomUUID(),grantId,g.owner,g.userId,target,hash,{kind:'customer-update',productId:payload.productId||null,sourceId:uuid(payload.sourceId)?payload.sourceId:null,draftId:uuid(payload.id)?payload.id:null,fields:path==='/api/community/profile'?Object.keys(payload):undefined},new Date(g.expires)])).rows[0];
   }
   if(activeMutations>=2)throw fail(429,'Başqa nümayəndəlik əməliyyatı işləyir. Eyni sorğunu bir qədər sonra yenidən sınayın.');activeMutations++;let lock;try{lock=await pool.connect();if(!(await lock.query('select pg_try_advisory_lock(hashtextextended($1,914127)) as locked',[operation.id])).rows[0].locked)throw fail(409,'Bu əməliyyat artıq işləyir. Eyni əməliyyatın nəticəsini yenidən yoxlayın.');operation=(await lock.query('select * from mirpanel_community.customer_management_ops where id=$1',[operation.id])).rows[0];
    // Do not cache returned credentials. Financial service replays use their own
    // durable idempotency keys and authoritative state, including delayed success.
    const currentGrant=(await lock.query('select ended_at,expires_at from mirpanel_community.customer_view_grants where id=$1 and owner_id=$2 and user_id=$3',[grantId,g.owner,g.userId])).rows[0];if(!currentGrant||currentGrant.ended_at||Date.parse(currentGrant.expires_at)<=now()||authorize&&!await authorize(original,g))throw fail(403,'Nümayəndəlik sessiyası bitib.');await requireAllowed(pool,g.userId);
    if(isFinancial&&operation.status==='prepared'){const current=await summary(path,payload);if(current.cents!==operation.summary.cents||canonical(current.items)!==canonical(operation.summary.items))throw fail(409,'Məhsul və məbləğ dəyişib. Yenidən təsdiqləyin.');}
    if(path==='/api/community/profile'&&operation.status==='done')return {ok:true};
    const started=await lock.query("update mirpanel_community.customer_management_ops set status='executing' where id=$1 and status='prepared' returning id",[operation.id]);if(started.rowCount)await lock.query('insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[g.owner,'customer-management-intent',g.userId,'Admin adından real əməliyyat',{operationId:operation.id,grantId,action:path,...operation.summary}]);
    const balanceBefore=isFinancial?(await lock.query('select cents::text from mirpanel_community.wallet_accounts where user_id=$1',[g.userId])).rows[0]?.cents:null;const result=await action(target,payload),links={};if(isFinancial){links.balanceBeforeCents=balanceBefore??null;links.balanceAfterCents=(await lock.query('select cents::text from mirpanel_community.wallet_accounts where user_id=$1',[g.userId])).rows[0]?.cents??null;}for(const k of ['id','orderId','orderCode','paymentId','status','state','cents','totalCents'])if(['string','number','boolean'].includes(typeof result?.[k]))links[k]=result[k];
    const completed=await lock.query("update mirpanel_community.customer_management_ops set status='done',result=$2,finished_at=clock_timestamp() where id=$1 and status<>'done' returning id",[operation.id,links]);if(completed.rowCount)await lock.query('insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[g.owner,'customer-management-result',g.userId,'Admin nümayəndəlik nəticəsi',{operationId:operation.id,grantId,action:path,...links}]);return result;
   }catch(e){if(lock)await lock.query('insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[g.owner,'customer-management-error',g.userId,'Nəticə yenidən yoxlanmalıdır',{operationId:operation.id,grantId,action:path,status:Number(e.status)||503}]);throw e;}finally{if(lock){try{await lock.query('select pg_advisory_unlock(hashtextextended($1,914127))',[operation.id]);}finally{lock.release();}}activeMutations--;}
  },{actorId:g.owner,grantId});
 };
}
