import crypto from 'node:crypto';
import {adminDelivery} from './order-delivery.mjs';
import {roomSalesInstalled} from './netflix-room-sale.mjs';
import {roomStates} from './netflix-room-state.mjs';
import {renewalPresentations} from './renewal-contract.mjs';

const S='mirpanel_community.';
const fail=(status,message)=>Object.assign(Error(message),{status});
const uuid=x=>typeof x==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x);
const emailKey=x=>typeof x==='string'?x.trim().toLowerCase():'';
const hmac=(secret,value)=>crypto.createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
const action='netflix.account_restock_confirmed';
const roomNumber=name=>Number(/^(?:(?:otaq|profil)\s+)?([1-5])$/iu.exec(name.trim())?.[1])||null;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;

async function plan(c,security,secret,email,input){
 const key=hmac(secret,['netflix-room-account',email]);
 const groups=(await c.query(`select id,account_cipher,created_by from ${S}netflix_room_groups where account_key=$1 order by created_at,id for update`,[key])).rows;
 if(!groups.length)return {found:false};
 const accounts=groups.map(g=>JSON.parse(security.decryptSecret(g.account_cipher)));
 if(accounts.some((v,i)=>v.id!==groups[i].id||emailKey(v.email)!==email||typeof v.password!=='string')||new Set(accounts.map(v=>v.password)).size!==1||groups.some(x=>x.created_by.startsWith('synthetic:')))
  throw fail(409,'Eyni e-poçt üzrə hesab qeydləri ziddiyyətlidir. Heç bir otaq dəyişdirilmədi.');
 const accountId=groups[0].id;
 const states=[];
 for(const g of groups)states.push(...await roomStates(c,{groupId:g.id,lock:true}));
 if(states.some(r=>r.account_key!==key))throw fail(409,'Otağın hesab əlaqəsi düzgün deyil.');
 const previous=(await c.query(`select metadata->'numbers' as numbers from public.payment_audit_log where action=$1 and entity_id=$2 order by id desc limit 1`,[action,accountId])).rows[0]?.numbers||{};
 const ids=states.map(r=>r.id),sources=states.map(r=>r.legacy_assignment_id||r.delivery_id).filter(Boolean);
 const overrides=input.numbers??{};
 if(!overrides||typeof overrides!=='object'||Array.isArray(overrides)||Object.entries(overrides).some(([id,n])=>!ids.includes(id)||!Number.isInteger(n)||n<1||n>5))
  throw fail(400,'Yalnız bu hesaba aid otaqlara 1–5 nömrəsi verin.');
 // Search saved identifiers, not email, display names or the current catalog.
 const attempts=(await c.query(`select o.id,o.status,o.payment_confirmed,o.checkout_snapshot,
  to_jsonb(o)->'fulfillment_cancellation' cancellation,ow.user_id,part.item,part.pos::int-1 line,
  r.source_id,r.user_id renewal_user,r.expires_on::text,exists(select 1 from ${S}customer_order_deliveries d
    where d.order_id=o.id and d.line_index=part.pos-1) delivered
  from public.payment_orders o cross join lateral jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
    then o.checkout_snapshot->'items' else jsonb_build_array(coalesce(o.checkout_snapshot,'{}'::jsonb)) end) with ordinality part(item,pos)
  left join ${S}community_order_owners ow on ow.order_id=o.id
  left join ${S}subscription_renewals r on r.order_id=o.id and r.line_index=part.pos-1
  where (part.item->>'renewalRoomId'=any($1::text[]) or part.item->>'renewalSourceId'=any($2::text[])
    or part.item->>'previousSubscriptionId'=any($2::text[]) or o.checkout_snapshot->'recoveredRenewal'->>'sourceId'=any($2::text[]) or r.source_id::text=any($2::text[]))
   and o.status not in ('cancelled','canceled','rejected','expired','refunded','returned','failed')
   and not coalesce((to_jsonb(o)->'fulfillment_cancellation'->>'full')::boolean,false)
  order by o.id,part.pos for update of o`,[ids,sources])).rows;
 const scheduled=(await c.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0].present
  ?(await c.query(`select source_id,user_id,state from ${S}scheduled_renewals where source_id=any($1::uuid[]) and state not in ('cancelled','delivered') order by id`,[sources])).rows:[];
 const checkoutHolds=(await c.query(`select l.snapshot->'renewal'->>'id' source_id,l.snapshot->'renewal'->>'roomId' room_id
  from ${S}shop_lines l join ${S}shop_checkouts g on g.id=l.checkout_id join public.payment_reservations p on p.id=l.reservation_id
  where g.state='reserved' and (p.status='reviewing' or p.status='reserved' and p.expires_at>clock_timestamp())
   and (l.snapshot->'renewal'->>'id'=any($1::text[]) or l.snapshot->'renewal'->>'roomId'=any($2::text[]))`,[sources,ids])).rows;
 if(input.stockEndsOn!=null&&(!date(input.stockEndsOn)||input.stockEndsOn<=states[0]?.today))throw fail(400,'Hesabın gələcək stok tarixini seçin.');
 const numbers=Object.fromEntries(states.map(r=>[r.id,overrides[r.id]??previous[r.id]??roomNumber(r.room_name)]));
 const completeNumbers=states.length===5&&Object.values(numbers).every(n=>Number.isInteger(n)&&n>=1&&n<=5)&&new Set(Object.values(numbers)).size===5;
 const rows=states.map(r=>{
  const pin=JSON.parse(security.decryptSecret(r.pin_cipher));
  if(pin.id!==r.id||!/^\d{4}$/.test(pin.pin))throw fail(409,'Otaq PIN qeydi təsdiqlənmədi.');
  const source=r.legacy_assignment_id||r.delivery_id;
  const open=attempts.filter(a=>[a.item.renewalRoomId===r.id,source&&[a.source_id,a.item.renewalSourceId,a.item.previousSubscriptionId,a.checkout_snapshot?.recoveredRenewal?.sourceId].includes(source)].some(Boolean))
   .filter(a=>!(a.expires_on&&a.delivered)&&!a.cancellation?.lines?.some(x=>x.index===a.line&&x.quantity>=1));
  const future=(input.stockEndsOn||r.stock_end||r.group_end)>r.today;
  const info={id:r.id,groupId:r.group_id,number:numbers[r.id],name:r.room_name,pin:pin.pin,paidUntil:r.period?.expiresOn??null,orderCode:r.order_code||null};
  const result=(state,reason,renewal=null)=>({...info,state,reason,renewal});
  if(r.held)return result('blocked','Aktiv stok rezervi var.');
  if(checkoutHolds.some(a=>a.room_id===r.id||source&&a.source_id===source))return result('blocked','Bu otaq üzrə açıq ödəniş rezervi var.');
  if(scheduled.some(a=>a.source_id===source))return result('blocked','Açıq planlaşdırılmış yeniləmə ayrıca yoxlanmalıdır.');
  if(open.length){
   const a=open[0],payment=a.checkout_snapshot?.epointPayment||{},timing=renewalPresentations(a.checkout_snapshot).find(x=>x.line===a.line);
   if(open.length!==1||!source||!r.user_id||a.source_id!==source||a.user_id!==r.user_id||a.renewal_user!==r.user_id||a.item.renewalRoomId!==r.id||a.item.renewalSourceId!==source||a.item.productId!=='netflix'||a.item.renewalKind!=='existing'||a.delivered||a.expires_on)
    return result('blocked','Yeniləmə, müştəri və otaq əlaqəsi dəqiq təsdiqlənmədi.');
   if(!a.payment_confirmed)return result('blocked','Bankın yekun təsdiqi gözlənilir.');
   if(a.cancellation||payment.fulfillmentHold||payment.excessPayment||payment.providerStatus==='returned')
    return result('blocked','Ödəniş və ya ləğv qeydi yoxlanmalıdır.');
   return result(timing?.due?'renew':'reserved',timing?.due?'Yeniləmə üçün ayrılıb — eyni otaqda təhvil veriləcək.':timing?.needsReview?'Yeniləmə üçün ayrılıb — bitmə saatı dəqiqləşdirilməlidir.':'Yeniləmə üçün ayrılıb — icra vaxtı hələ çatmayıb.',{orderId:a.id,line:a.line});
  }
  if(r.active)return result('blocked','Müştərinin ödənilmiş müddəti davam edir.');
  if(!source&&r.sale_reservation_id)return result('blocked','Əvvəlki stok rezervinin sifariş əlaqəsi yoxlanmalıdır.');
  if(source&&(!r.user_id||!r.period||!date(r.period.expiresOn)))return result('blocked','Əvvəlki sifariş və ödənilmiş müddət dəqiq tapılmadı.');
  if(!future)return result('blocked','Netflix hesabının stok müddəti bitib.');
  return result(r.sellable?'ready':'release',r.sellable?'Artıq satışa hazırdır.':'Netflix-də boş və təhlükəsiz olduğu təsdiqlənərsə, satışa hazır.');
 });
 const revision=hmac(secret,[groups,states.map(r=>[r.id,r.group_id,r.pin_cipher,r.room_name,r.availability,r.delivery_id,r.legacy_assignment_id,r.sale_reservation_id,r.stock_end,r.group_end,r.held,r.user_id,r.period?.expiresOn]),rows.map(r=>[r.id,r.number,r.state,r.renewal]),attempts.map(a=>[a.id,a.line,a.status,a.payment_confirmed]),input.stockEndsOn??null]);
 return {found:true,accountId,groups,accounts,states,rows,numbers,completeNumbers,revision};
}

export async function netflixAccountRestock(pool,security,secret,actor,input){
 const email=emailKey(input?.email);
 if(!secret||!['preview','confirm'].includes(input?.action)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Etibarlı Netflix hesab e-poçtu yazın.');
 const committing=input.action==='confirm';
 if(committing&&(!uuid(input.requestId)||!uuid(input.accountId)||typeof input.password!=='string'||!input.password.trim()||input.password.length>512||/[\r\n\0]/.test(input.password)||input.passwordVerified!==true))
  throw fail(400,'Yeni şifrənin Netflix-də işlədiyini təsdiqləyin.');
 const requestFingerprint=committing?hmac(secret,[email,input.accountId,input.revision,input.password,input.releaseEmpty===true,input.renewalsApplied===true]):null;
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');
  if(!await roomSalesInstalled(c))throw fail(503,'Netflix otaq stoku aktiv deyil.');
  if(committing){
   const old=(await c.query(`select metadata from public.payment_audit_log where action=$1 and entity_id=$2 and metadata->>'requestId'=$3 limit 1`,[action,input.accountId,input.requestId])).rows[0]?.metadata;
   if(old){
    if(old.fingerprint!==requestFingerprint)throw fail(409,'Bu təsdiq sorğusu fərqli məlumatla artıq istifadə olunub.');
    await c.query('commit');return {...old.result,replayed:true};
   }
  }
  const p=await plan(c,security,secret,email,input);
  if(!committing){await c.query('commit');return p.found?{found:true,accountId:p.accountId,rooms:p.rows,revision:p.revision,completeNumbers:p.completeNumbers}:p;}
  if(!p.found||p.accountId!==input.accountId||p.revision!==input.revision)throw fail(409,'Otaqların vəziyyəti dəyişib. Təsdiqdən əvvəl yenidən yoxlayın.');
  if(!p.completeNumbers)throw fail(409,'Beş otağın 1–5 nömrəsini dəqiq təsdiqləyin.');
  if(p.rows.some(r=>r.state==='renew')&&input.renewalsApplied!==true)throw fail(400,'Yeniləmələrin Netflix-də faktiki icra olunduğunu təsdiqləyin.');
  if(p.accounts[0].password===input.password)throw fail(409,'Yeni şifrəni daxil edin. Mövcud şifrə ilə giriş təhlükəsizliyi yenilənmir.');
  for(const [i,group] of p.groups.entries()){
   await c.query(`update ${S}netflix_room_groups set account_cipher=$2 where id=$1`,[group.id,security.encryptSecret(JSON.stringify({...p.accounts[i],password:input.password}))]);
  }
  const results=[];
  for(const r of p.rows){
   if(r.state==='renew'){
    await adminDelivery(pool,security,actor,r.renewal.orderId,{requestId:crypto.randomUUID(),line:r.renewal.line,completeRenewal:true,renewalApplied:true},{transaction:c});
    results.push({id:r.id,number:r.number,state:'renewed'});continue;
   }
   if(r.state==='release'&&input.releaseEmpty===true){
    const old=p.states.find(x=>x.id===r.id);
    await c.query(`insert into ${S}netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,[crypto.randomUUID(),r.id,old.delivery_id,actor,r.paidUntil]);
    await c.query(`update ${S}netflix_room_units set delivery_id=null,legacy_assignment_id=null,sale_reservation_id=null,availability='available',stock_ends_on=coalesce($2::date,stock_ends_on) where id=$1`,[r.id,input.stockEndsOn??null]);
    results.push({id:r.id,number:r.number,state:'ready',previousLegacyId:old.legacy_assignment_id||null});continue;
   }
   results.push({id:r.id,number:r.number,state:r.state==='release'?'blocked':r.state,reason:r.state==='release'?'Otağın boş olduğu təsdiqlənməyib.':r.reason});
  }
  const result={rooms:results.sort((a,b)=>a.number-b.number),renewed:results.filter(r=>r.state==='renewed').length,sellable:results.filter(r=>r.state==='ready').length};
  await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,$2,'netflix_account',$3,$4)`,[actor,action,p.accountId,{requestId:input.requestId,fingerprint:requestFingerprint,numbers:p.numbers,result}]);
  await c.query('commit');return result;
 }catch(error){await c.query('rollback');throw error;}finally{c.release();}
}
