import crypto from 'node:crypto';
import {adminDelivery} from './order-delivery.mjs';
import {roomSalesInstalled} from './netflix-room-sale.mjs';
import {roomStates} from './netflix-room-state.mjs';
import {queueNetflixPasswordNotices} from './netflix-room-password.mjs';
import {historicalRestock,historicalRoomId,restockSheetRows,sheetRooms} from './netflix-restock-history.mjs';
import {hasOpenRoomPayment} from './netflix-room-sheet-sync.mjs';
import {roomIdentityMatches} from './netflix-room-sheet-client.mjs';
import {bakuDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';
import {renewRegistryFromStock} from './netflix-registry.mjs';

const S='mirpanel_community.';
const fail=(status,message)=>Object.assign(Error(message),{status});
const uuid=x=>typeof x==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x);
const emailKey=x=>typeof x==='string'?x.trim().toLowerCase():'';
const hmac=(secret,value)=>crypto.createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
const action='netflix.account_restock_confirmed';
const normalizedName=name=>name.trim().normalize('NFC').toLowerCase();
const roomNumber=name=>Number(/^(?:(?:otaq|profil)\s+)?([1-5])$/iu.exec(name.trim())?.[1])||null;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const sourceFor=r=>r.legacy_assignment_id||r.historical_source_id||r.delivery_id||r.source_order_id;
const validPassword=p=>typeof p==='string'&&!!p.trim()&&p.length<=512&&!/[\r\n\0]/.test(p);
const verification=(secret,actor,email,input,expires)=>hmac(secret,['netflix-password-verification',actor,email,input.accountId,input.revision,input.password,expires]);
function verified(secret,actor,email,input){
 const match=typeof input.passwordProof==='string'&&/^(\d{13})\.([\da-f]{64})$/.exec(input.passwordProof);
 if(!match||Number(match[1])<=Date.now())return false;
 return crypto.timingSafeEqual(Buffer.from(match[2],'hex'),Buffer.from(verification(secret,actor,email,input,Number(match[1])),'hex'));
}

const consensus=values=>{const distinct=new Set(values.filter(Boolean));return distinct.size===1?[...distinct][0]:null;};
async function plan(c,security,secret,email,input,sheet,lock){
 const key=hmac(secret,['netflix-room-account',email]);
 const groups=(await c.query(`select id,account_cipher,created_by from ${S}netflix_room_groups where account_key=$1 order by created_at,id ${lock?'for update':''}`,[key])).rows;
 const historical=groups.length?null:await historicalRestock(c,security,secret,email,key,sheet,{lock});
 if(!groups.length&&!historical)return {found:false,stockEndsOn:shiftCalendarDays(bakuDate(),30),stockDateSource:'suggested'};
 const accounts=groups.map(g=>JSON.parse(security.decryptSecret(g.account_cipher)));
 if(groups.length&&(accounts.some((v,i)=>v.id!==groups[i].id||emailKey(v.email)!==email||typeof v.password!=='string')||new Set(accounts.map(v=>v.password)).size!==1||groups.some(x=>x.created_by.startsWith('synthetic:'))))
  throw fail(409,'Eyni e-poçt üzrə hesab qeydləri ziddiyyətlidir. Heç bir otaq dəyişdirilmədi.');
 const accountId=groups[0]?.id??historical.accountId;
 const states=historical?.states??[];
 for(const g of groups)states.push(...await roomStates(c,{groupId:g.id,lock}));
 if(states.some(r=>r.account_key!==key))throw fail(409,'Otağın hesab əlaqəsi düzgün deyil.');
 const previous=(await c.query(`select metadata from public.payment_audit_log where action=$1 and entity_id=$2 order by id desc limit 1`,[action,accountId])).rows[0]?.metadata||{};
 for(const r of states)if(!sourceFor(r)&&!r.sale_reservation_id&&r.availability==='review'&&previous.emptyRoomIds?.includes(r.id))r.sheetBlank=true;
 let sheetSlots=[];
 if(groups.length&&sheet.length){
  sheetSlots=sheetRooms(sheet,email);
 }
 const missing=groups.length&&states.length<5&&sheetSlots.length&&Object.keys(previous.heldHistory||{}).length
  ?await historicalRestock(c,security,secret,email,key,sheet,{lock}):null;
 for(const slot of missing?.states??[]){
  if(!previous.heldHistory?.[slot.id]||states.some(r=>r.id===slot.id))continue;
  states.push({...slot,group_id:accountId,restockMissing:true});
 }
 for(const slot of sheetSlots){
  const id=historicalRoomId(secret,email,slot.name),reason=previous.heldHistory?.[id];
  if(!reason||states.some(r=>r.id===id))continue;
  states.push({id,group_id:accountId,account_key:key,room_name:slot.name,sheetPin:slot.pin,sheetNumber:slot.number,
   member_number:slot.memberNumber,blockedHistory:reason,today:states[0]?.today});
 }
 const ids=states.map(r=>r.id),sources=states.map(sourceFor).filter(Boolean);
 const overrides=input.numbers??{};
 if(!overrides||typeof overrides!=='object'||Array.isArray(overrides)||Object.entries(overrides).some(([id,n])=>!ids.includes(id)||!Number.isInteger(n)||n<1||n>5))
  throw fail(400,'Yalnız bu hesaba aid otaqlara 1–5 nömrəsi verin.');
 // Search saved identifiers, not email, display names or the current catalog.
 const attempts=states.some(r=>!r.sheetBlank||sourceFor(r))?(await c.query(`select o.id,o.order_code::text,o.status,o.payment_confirmed,o.checkout_snapshot,
  to_jsonb(o)->'fulfillment_cancellation' cancellation,ow.user_id,part.item,part.pos::int-1 line,
  r.source_id,r.user_id renewal_user,r.expires_on::text,n.member_number::text renewal_member,exists(select 1 from ${S}customer_order_deliveries d
    where d.order_id=o.id and d.line_index=part.pos-1) delivered
  from public.payment_orders o cross join lateral jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
    then o.checkout_snapshot->'items' else jsonb_build_array(coalesce(o.checkout_snapshot,'{}'::jsonb)) end) with ordinality part(item,pos)
  left join ${S}community_order_owners ow on ow.order_id=o.id
  left join ${S}community_member_numbers n on n.user_id=ow.user_id
  left join ${S}subscription_renewals r on r.order_id=o.id and r.line_index=part.pos-1
  where (part.item->>'renewalRoomId'=any($1::text[]) or part.item->>'renewalSourceId'=any($2::text[])
    or part.item->>'previousSubscriptionId'=any($2::text[]) or o.checkout_snapshot->'recoveredRenewal'->>'sourceId'=any($2::text[]) or r.source_id::text=any($2::text[]))
   and o.status not in ('cancelled','canceled','rejected','expired','refunded','returned','failed')
   and not coalesce((to_jsonb(o)->'fulfillment_cancellation'->>'full')::boolean,false)
  order by o.id,part.pos ${lock?'for update of o':''}`,[ids,sources])).rows:[];
 const hasScheduled=(await c.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0].present;
 const scheduled=hasScheduled
  ?(await c.query(`select source_id,user_id,state from ${S}scheduled_renewals where source_id=any($1::uuid[]) and state not in ('cancelled','delivered') order by id`,[sources])).rows:[];
 const checkoutHolds=(await c.query(`select l.snapshot->'renewal'->>'id' source_id,l.snapshot->'renewal'->>'roomId' room_id
  from ${S}shop_lines l join ${S}shop_checkouts g on g.id=l.checkout_id join public.payment_reservations p on p.id=l.reservation_id
  where g.state='reserved' and (p.status='reviewing' or p.status='reserved' and p.expires_at>clock_timestamp())
   and (l.snapshot->'renewal'->>'id'=any($1::text[]) or l.snapshot->'renewal'->>'roomId'=any($2::text[]))`,[sources,ids])).rows;
 const today=states[0]?.today??bakuDate();
 if(input.stockEndsOn!=null&&(!date(input.stockEndsOn)||input.stockEndsOn<=today))throw fail(400,'Hesabın gələcək stok tarixini seçin.');
 const accountSheet=historical?.sheet??sheetSlots;
 const sheetDates=accountSheet.filter(r=>String(r.stockDateCell).trim()!=='');
 const sheetKey=hmac(secret,sheetDates.map(r=>String(r.stockDateCell).trim()).sort());
 const conflicting=new Set(sheetDates.map(r=>r.stockEnd)).size>1;
 const invalid=sheetDates.some(r=>!r.stockEnd);
 const sheetEnd=conflicting||invalid?null:consensus(sheetDates.map(r=>r.stockEnd));
 const storedDates=states.map(r=>[r.stock_end,r.group_end].find(date)).filter(Boolean);
 const storedEnd=historical?null:consensus(storedDates);
 const retained=!historical&&previous.stockDateChoice?.sheetKey===sheetKey&&previous.stockDateChoice?.endsOn===storedEnd?storedEnd:null;
 const savedWithoutSheet=!accountSheet.length&&storedEnd>today?storedEnd:null;
 const suggested=!invalid&&!conflicting&&!savedWithoutSheet&&!(sheetEnd>today)?shiftCalendarDays(today,30):null;
 // A confirmed manual choice stays linked to the unchanged source. Never
 // rewrite an expired Sheet value: this is the next stock date to propose.
 const defaultEnd=retained>today?retained:sheetEnd>today?sheetEnd:savedWithoutSheet??suggested;
 const stockEndsOn=input.stockEndsOn??defaultEnd;
 const stockDateSource=(input.stockEndsOn&&input.stockEndsOn!==defaultEnd)||retained>today?'manual':sheetEnd>today?'sheet':savedWithoutSheet?'stored':suggested?'suggested':null;
 const stockDateIssue=input.stockEndsOn||retained>today?null:conflicting?'Sheets-də hesab üzrə fərqli bitmə tarixləri var. Bir tarix seçin.':
  invalid?'Sheets-də hesabın bitmə tarixi oxunmadı. Bir tarix seçin.':null;
 const sheetNumber=r=>{
  if(!sheetSlots.length||!r.member_number)return null;
  const pin=JSON.parse(security.decryptSecret(r.pin_cipher));
  if(pin.id!==r.id)return null;
  const slots=sheetSlots.filter(s=>s.memberNumber===r.member_number&&roomIdentityMatches(s.row,{email,roomName:r.room_name,roomCode:pin.pin}));
  return slots.length===1?slots[0].number:null;
 };
 const numbers=Object.fromEntries(states.map(r=>[r.id,overrides[r.id]??previous.numbers?.[r.id]??r.sheetNumber??roomNumber(r.room_name)??sheetNumber(r)]));
 const completeNumbers=states.length===5&&Object.values(numbers).every(n=>Number.isInteger(n)&&n>=1&&n<=5)&&new Set(Object.values(numbers)).size===5;
 const replacements={},prepared={};
 if(!historical&&sheetSlots.length){
  for(const r of states){
   if(r.held||r.synthetic||r.blockedHistory||r.restockMissing)continue;
   const slots=sheetSlots.filter(s=>s.blank&&!s.issue&&(!s.groupId||s.groupId===r.group_id)&&
    (s.roomId?s.roomId===r.id:s.explicitNumber===numbers[r.id]&&s.explicitNumber!=null));
   if(slots.length!==1||!completeNumbers)continue;
   const slot=slots[0],previousPin=JSON.parse(security.decryptSecret(r.pin_cipher));
   if(previousPin.id!==r.id)continue;
   if(sourceFor(r)){
    if(!slot.cleared||previousPin.pin===slot.pin)continue;
    // The sheet marks intent. Ownership and expiry still come from this room's exact order.
    if(lock)for(const source of new Set([sourceFor(r),r.delivery_id].filter(Boolean)))
     await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['renew-existing:'+r.user_id+':'+source]);
    const paymentOpen=await hasOpenRoomPayment(c,r,hasScheduled);
    prepared[r.id]={slot,paymentOpen};
   }else if(!r.assigned&&!r.sale_reservation_id&&(r.room_name!==slot.name||previousPin.pin!==slot.pin)){
    replacements[r.id]={name:slot.name,pin:slot.pin};
    if(slot.cleared)prepared[r.id]={slot,paymentOpen:false};
   }
  }
 }
 const rows=states.map(r=>{
  const pin=r.sheetPin!=null?{id:r.id,pin:r.sheetPin}:JSON.parse(security.decryptSecret(r.pin_cipher));
  const pinValid=pin.id===r.id&&/^\d{4}$/.test(pin.pin);
  const source=sourceFor(r),reset=prepared[r.id];
  const related=attempts.filter(a=>[a.item.renewalRoomId===r.id,source&&[a.source_id,a.item.renewalSourceId,a.item.previousSubscriptionId,a.checkout_snapshot?.recoveredRenewal?.sourceId].includes(source)].some(Boolean))
   .filter(a=>!a.cancellation?.lines?.some(x=>x.index===a.line&&x.quantity>=1));
  const open=related.filter(a=>!(a.expires_on&&a.delivered));
  const roomEnd=stockEndsOn??(!stockDateIssue?r.stock_end||r.group_end:null);
  const future=roomEnd>r.today;
  const info={id:r.id,groupId:r.group_id,number:numbers[r.id],name:r.room_name,pin:pinValid?pin.pin:'',roomIssue:r.roomIssue||(!pinValid?'PIN qeydi təsdiqlənmədi.':null),stockEndsOn:date(roomEnd)?roomEnd:null,paidUntil:r.period?.expiresOn??null,paidUntilAt:r.paidUntilAt??null,orderCode:open.length===1?open[0].order_code:r.renewal_code||null,
   customer:r.member_number?{number:r.member_number,name:r.customer_name??null}:null};
  const validRenewal=a=>!!source&&!!r.user_id&&(!r.source_order_id||a.id===r.renewal_id)&&a.source_id===source&&a.user_id===r.user_id&&a.renewal_user===r.user_id&&
   (a.item.renewalRoomId===r.id||(!a.item.renewalRoomId&&String(a.item.renewalOrderCode)===r.order_code))&&
   a.item.renewalSourceId===source&&a.item.productId==='netflix'&&a.item.renewalKind==='existing';
  const completed=related.some(a=>validRenewal(a)&&a.payment_confirmed&&a.delivered&&a.expires_on&&!a.cancellation);
  const result=(state,reason,renewal=null,displayState=state)=>({...info,state,displayState,reason,renewal});
  if(!pinValid)return result('blocked',info.roomIssue);
  if(r.blockedHistory||(!source&&previous.heldHistory?.[r.id]))return result('blocked',r.blockedHistory||previous.heldHistory[r.id]);
  if(r.held)return result('blocked','Aktiv stok rezervi var.');
  if(checkoutHolds.some(a=>a.room_id===r.id||source&&a.source_id===source))return result('blocked','Bu otaq üzrə açıq ödəniş rezervi var.');
  if(scheduled.some(a=>a.source_id===source))return result('blocked','Açıq planlaşdırılmış yeniləmə ayrıca yoxlanmalıdır.');
  if(open.length){
   const a=open[0],payment=a.checkout_snapshot?.epointPayment||{};
   if(open.some(x=>!x.payment_confirmed))return result('blocked','Bankın yekun təsdiqi gözlənilir.',null,'pending');
   if(open.length!==1||!validRenewal(a)||a.delivered||a.expires_on)
    return result('blocked','Yeniləmə, müştəri və otaq əlaqəsi dəqiq təsdiqlənmədi.');
   if(a.cancellation||payment.fulfillmentHold||payment.excessPayment||payment.providerStatus==='returned')
    return result('blocked','Ödəniş və ya ləğv qeydi yoxlanmalıdır.');
   let supplied;
   try{if(a.item.detailsCipher)supplied=JSON.parse(security.decryptSecret(a.item.detailsCipher));}catch{return result('blocked','Yeniləmənin otaq məlumatları oxunmadı.');}
   const name=supplied?.roomName??'',code=supplied?.roomCode??'';
   if(typeof name!=='string'||typeof code!=='string'||name.length>50||/[\x00-\x1f\x7f]/.test(name)||code&&!/^\d{4}$/.test(code))
    return result('blocked','Yeniləmədə otaq adı və ya PIN etibarlı deyil.');
   const {name:oldName,pin:oldPin}=info;
   return {...result('renew','Ödəniş və otaq əlaqəsi təsdiqlənib.',{orderId:a.id,orderCode:a.order_code,line:a.line,bindRoom:!a.item.renewalRoomId,adopt:!!r.source_order_id}),
    name:name.trim()||oldName,pin:code||oldPin,customer:a.renewal_member?{number:a.renewal_member,name:r.customer_name||null}:info.customer};
  }
  if(r.active)return result('blocked',reset&&r.period.expiresOn===today&&!r.paidUntilAt
   ?'Bu gün bitir · Bakı vaxtı ilə dəqiq bitmə saatı təsdiqlənməyib.'
   :'Müştərinin ödənilmiş müddəti davam edir.',null,completed?'renewed':'sold');
  if(!source&&r.sale_reservation_id)return result('blocked','Əvvəlki stok rezervinin sifariş əlaqəsi yoxlanmalıdır.');
  if(source&&(!r.user_id||!r.period||!date(r.period.expiresOn)))return result('blocked','Əvvəlki sifariş və ödənilmiş müddət dəqiq tapılmadı.');
  if(reset?.paymentOpen)return result('blocked','Bu otağa bağlı ödəniş və ya yeniləmə açıqdır.');
  if(reset){
   const slot=reset.slot,manual=stockDateSource==='manual';
   const blockedDate=!manual&&!(slot.stockEnd>today);
   const sheetDate=slot.stockEnd||null;
   const roomIssue=blockedDate?('Otaq '+numbers[r.id]+' · '+(sheetDate?'Sheets-də oxunan stok tarixi keçib: '+sheetDate.split('-').reverse().join('.'):'Sheets-də stok tarixi oxunmadı.')):null;
   return {...result(!blockedDate&&future?'ready':'stockDateRequired',roomIssue||'Boş otaq — satışdan əvvəl stok tarixini təsdiqləyin.',null,'empty'),
    name:slot.name,pin:slot.pin,customer:null,orderCode:null,paidUntil:null,paidUntilAt:null,empty:true,roomIssue,
    stockEndsOn:blockedDate?sheetDate:info.stockEndsOn,prepared:true};
  }
  if(r.sheetBlank||replacements[r.id])return {...(future?result('ready','Boş otaq — satışa hazır.'):result('stockDateRequired','Otaq saxlanıla bilər; satışa açmaq üçün hesabın bitmə tarixini seçin.')),empty:true,...replacements[r.id]};
  if(!future)return historical?result('stockDateRequired','Satış namizədi — gələcək stok tarixini seçin.'):result('blocked','Netflix hesabının stok müddəti bitib.');
  const ready=r.sellable||!source&&!r.assigned&&r.availability==='available';
  return result(ready?'ready':'release',ready?'Artıq satışa hazırdır.':'Netflix-də boş və təhlükəsiz olduğu təsdiqlənərsə, satışa hazır.',null,ready?'ready':completed?'renewed':source?'sold':'release');
 });
 const passwords=(historical?.sheet??sheetSlots).map(r=>r.sheetPassword).filter(Boolean);
 if(new Set(passwords).size>1)throw fail(409,'Sheets-də bu hesab üçün fərqli şifrələr saxlanıb. Hesab sətirlərini yoxlayın.');
 const sheetPassword=consensus(passwords);
 const sheetPasswordRevision=sheetPassword?hmac(secret,['netflix-sheet-password',sheetPassword]):null;
 const revision=hmac(secret,[groups,states.map(r=>[r.id,r.group_id,r.pin_cipher,r.sheetPin,r.room_name,r.availability,r.delivery_id,r.legacy_assignment_id,r.sale_reservation_id,r.stock_end,r.group_end,r.held,r.user_id,r.period?.expiresOn,r.paidUntilAt,r.blockedHistory,sourceFor(r)]),rows.map(r=>[r.id,r.number,r.name,r.pin,r.state,r.renewal,r.prepared,r.roomIssue]),attempts.map(a=>[a.id,a.line,a.status,a.payment_confirmed]),stockEndsOn,sheetKey,sheetPassword]);
 return {found:true,accountId,groups,accounts,states,rows,numbers,completeNumbers,revision,historical,previous,replacements,
  stockEndsOn,stockDateSource,stockDateIssue,sheetKey,sheetPasswordRevision,
  sheetPassword:sheetPasswordRevision===previous.sheetPasswordRevision?null:sheetPassword};
}

export async function netflixAccountRestock(pool,security,secret,actor,input,readSheet=restockSheetRows){
 const email=emailKey(input?.email);
 if(!secret||!['preview','verifyPassword','confirm'].includes(input?.action)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Etibarlı Netflix hesab e-poçtu yazın.');
 const committing=input.action==='confirm',verifying=input.action==='verifyPassword';
 if((committing||verifying)&&(!uuid(input.accountId)||!validPassword(input.password)||input.passwordVerified!==true||committing&&!uuid(input.requestId)))
  throw fail(400,'Yeni şifrənin Netflix-də işlədiyini təsdiqləyin.');
 const edits=input.rooms??{};
 if(!edits||typeof edits!=='object'||Array.isArray(edits)||Object.entries(edits).some(([id,r])=>!uuid(id)||typeof r?.name!=='string'||!r.name.trim()||r.name.trim().length>50||/[\x00-\x1f\x7f]/.test(r.name)||typeof r.pin!=='string'||!/^\d{4}$/.test(r.pin)))
  throw fail(400,'Otaq adı və dörd rəqəmli PIN yazın.');
 const requestFingerprint=committing?hmac(secret,[email,input.accountId,input.revision,input.password,input.releaseEmpty===true,input.renewalsApplied===true,
  ...(Object.keys(edits).length?[Object.entries(edits).sort(([a],[b])=>a.localeCompare(b))]:[])]):null;
 const key=hmac(secret,['netflix-room-account',email]);
 // Keep external I/O outside the checkout lock. Confirmation still rechecks
 // room and order identity under that lock.
 const sheet=await readSheet({fresh:true});
 const c=await pool.connect();
 try{
  await c.query(committing?'begin':'begin isolation level repeatable read read only');
  await c.query("set local lock_timeout='5s'");
  if(committing)await c.query('select pg_advisory_xact_lock(714025001)');
  else await c.query("set local statement_timeout='6s'");
  if(!await roomSalesInstalled(c))throw fail(503,'Netflix otaq stoku aktiv deyil.');
  if(committing){
   const old=(await c.query(`select metadata from public.payment_audit_log where action=$1 and entity_id=$2 and metadata->>'requestId'=$3 limit 1`,[action,input.accountId,input.requestId])).rows[0]?.metadata;
   if(old){
    if(old.fingerprint!==requestFingerprint)throw fail(409,'Bu təsdiq sorğusu fərqli məlumatla artıq istifadə olunub.');
    await c.query('commit');return {...old.result,replayed:true};
   }
  }
  const p=await plan(c,security,secret,email,input,sheet,committing);
  if(!committing&&!verifying){await c.query('commit');return p.found?{found:true,accountId:p.accountId,rooms:p.rows,revision:p.revision,completeNumbers:p.completeNumbers,historical:!!p.historical,accountEndsOn:p.stockEndsOn,stockEndsOn:p.stockEndsOn> (p.states[0]?.today??bakuDate())?p.stockEndsOn:null,stockDateSource:p.stockDateSource,stockDateIssue:p.stockDateIssue,password:p.sheetPassword??p.accounts[0]?.password??
    (()=>{const values=new Set(p.states.filter(r=>!r.blockedHistory).map(r=>r.saved?.password).filter(v=>typeof v==='string'&&v));return values.size===1?[...values][0]:null;})()}:p;}
  if(!p.found||p.accountId!==input.accountId||p.revision!==input.revision)throw fail(409,'Otaqların vəziyyəti dəyişib. Təsdiqdən əvvəl yenidən yoxlayın.');
  if(verifying){
   const expires=Date.now()+10*60_000;
   await c.query('commit');return {verified:true,passwordProof:expires+'.'+verification(secret,actor,email,input,expires)};
  }
  if(!verified(secret,actor,email,input))throw fail(400,'Cari şifrə üçün “Təsdiq et” düyməsinə yenidən basın.');
  if(p.stockDateIssue)throw fail(400,p.stockDateIssue);
  if(!p.completeNumbers)throw fail(409,'Beş otağın 1–5 nömrəsini dəqiq təsdiqləyin.');
  if(p.rows.some(r=>r.state==='renew')&&input.renewalsApplied!==true)throw fail(400,'Yeniləmələrin Netflix-də faktiki icra olunduğunu təsdiqləyin.');
  if(p.rows.some(r=>r.state==='release')&&input.releaseEmpty===true&&(p.accounts[0]?.password===input.password||p.states.some(r=>!r.blockedHistory&&r.saved?.password===input.password)))throw fail(409,'Əvvəl istifadə edilmiş otaqları satışa açmaq üçün giriş təhlükəsizliyini yeniləyin.');
  if(Object.keys(edits).some(id=>!p.rows.some(r=>r.id===id&&(r.state==='ready'||r.empty||r.state==='release'&&input.releaseEmpty===true))))
   throw fail(409,'Yalnız satışa hazır və ya boşluğu təsdiqlənmiş otaqları redaktə edin.');
  const keyFor=r=>normalizedName(edits[r.id]?.name??r.name);
  if(p.rows.some(r=>p.replacements[r.id]&&r.empty)&&new Set(p.rows.map(keyFor)).size!==p.rows.length)
   throw fail(409,'Sheets-dəki yeni otaq adı başqa otağa aiddir.');
  if(new Set(p.rows.filter(r=>r.name).map(keyFor)).size!==p.rows.filter(r=>r.name).length&&Object.keys(edits).length)throw fail(409,'Bu hesabda eyni adlı otaq artıq mövcuddur.');
  if(p.rows.some(r=>keyFor(r)!==normalizedName(r.name)&&p.rows.some(other=>other.id!==r.id&&normalizedName(other.name)===keyFor(r))))
   throw fail(409,'Mövcud otağın adını başqa otağa verməyin.');
  const heldHistory={...p.previous?.heldHistory},sheetPrevious={};
  if(p.historical){
   if(p.states.every(r=>r.blockedHistory))throw fail(409,'Heç bir otağın məlumatı təhlükəsiz saxlanmağa uyğun deyil. Otaqların yanındakı səbəblərə baxın.');
   await c.query(`insert into ${S}netflix_room_groups(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by)
    values($1,$2,$3,$4,public.payment_baku_date(),coalesce($5::date,(public.payment_baku_date()+interval '1 month')::date),$6)`,[p.accountId,p.revision,key,
    security.encryptSecret(JSON.stringify({id:p.accountId,email,password:input.password})),p.stockEndsOn??null,actor]);
  }
  for(const r of p.rows){
    const old=p.states.find(x=>x.id===r.id);
    if(!p.historical&&!old.restockMissing)continue;
    if(old.blockedHistory||old.source_order_id&&r.state!=='renew'){heldHistory[r.id]=r.reason;continue;}
    await c.query(`insert into ${S}netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher,delivery_id,availability,stock_ends_on)
     values($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9::date,(select g.ends_on from ${S}netflix_room_groups g where g.id=$2 and g.ends_on<>'infinity'),public.payment_baku_date()))`,[r.id,p.accountId,key,old.room_name,normalizedName(old.room_name),
      security.encryptSecret(JSON.stringify({id:r.id,pin:old.sheetPin??r.pin})),old.delivery_id??null,
      'review',p.stockEndsOn??old.stock_end??null]);
    delete heldHistory[r.id];
  }
  for(const [i,group] of p.groups.entries()){
   await c.query(`update ${S}netflix_room_groups set account_cipher=$2,ends_on=coalesce($3::date,ends_on) where id=$1`,[group.id,security.encryptSecret(JSON.stringify({...p.accounts[i],password:input.password})),p.stockEndsOn]);
   if(p.stockEndsOn)await c.query(`update ${S}netflix_room_units r set stock_ends_on=$2 where group_id=$1 and to_jsonb(r)->>'deleted_at' is null and not (r.id=any($3::uuid[]))`,
    [group.id,p.stockEndsOn,p.rows.filter(r=>r.prepared&&r.state==='stockDateRequired').map(r=>r.id)]);
  }
  const renewedOwners=new Set(p.rows.filter(r=>r.state==='renew').map(r=>p.states.find(x=>x.id===r.id).user_id));
  const activeRooms=p.states.filter(r=>r.active&&!r.blockedHistory&&!p.previous?.heldHistory?.[r.id]);
  const oldPassword=p.accounts[0]?.password;
  if(oldPassword!==input.password)await queueNetflixPasswordNotices(c,security,input.requestId,activeRooms,oldPassword,renewedOwners);
  const results=[];
  for(const r of p.rows.filter(r=>r.state==='renew')){
    await c.query('savepoint netflix_restock_room');
    try{
     const a=r.renewal,deliveryId=crypto.randomUUID(),source=p.states.find(x=>x.id===r.id);
     if(p.rows.some(other=>other.id!==r.id&&(normalizedName(p.states.find(x=>x.id===other.id).room_name)===normalizedName(r.name)||keyFor(other)===normalizedName(r.name))))
      throw fail(409,'Yeniləmədəki otaq adı başqa otağa aiddir.');
     const previousPin=source.sheetPin??JSON.parse(security.decryptSecret(source.pin_cipher)).pin;
     const previousRoom=security.encryptSecret(JSON.stringify({roomName:source.room_name,roomCode:previousPin}));
     await c.query(`update ${S}netflix_room_units set room_name=$2,room_key=$3,pin_cipher=$4 where id=$1`,
      [r.id,r.name,normalizedName(r.name),security.encryptSecret(JSON.stringify({id:r.id,pin:r.pin}))]);
     await c.query(`update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,$2,
       (checkout_snapshot#>$2)||$3::jsonb) where id=$1`,[a.orderId,['items',String(a.line)],
       {renewalRoomId:r.id,restockPreviousRoomCipher:previousRoom,...(a.adopt?{restockHistoricalSourceId:source.source_order_id}:{})}]);
     await adminDelivery(pool,security,actor,a.orderId,{requestId:deliveryId,line:a.line,completeRenewal:true,renewalApplied:true},{transaction:c,confirmedNetflixRestock:true,adoptNetflixRoom:a.adopt?r.id:null});
     await c.query('release savepoint netflix_restock_room');
     results.push({id:r.id,number:r.number,state:'renewed',orderCode:a.orderCode});continue;
    }catch(error){
     if(![400,404,409].includes(error.status))throw error;
     await c.query('rollback to savepoint netflix_restock_room');await c.query('release savepoint netflix_restock_room');
     const held=p.states.find(x=>x.id===r.id);
     if(held.source_order_id){await c.query(`delete from ${S}netflix_room_units where id=$1 and delivery_id is null`,[r.id]);heldHistory[r.id]=error.message;}
     else await c.query(`update ${S}netflix_room_units set availability='review' where id=$1`,[r.id]);
     results.push({id:r.id,number:r.number,state:'blocked',orderCode:r.renewal.orderCode,reason:error.message});continue;
    }
  }
  // Process all linked renewals before promoting any independent empty room.
  for(const r of p.rows.filter(r=>r.state!=='renew')){
   if(r.state==='blocked'&&r.orderCode)await c.query(
    `update ${S}netflix_room_units set availability='review' where id=$1 and delivery_id is null and legacy_assignment_id is null`,[r.id]);
   const old=p.states.find(x=>x.id===r.id);
   if(r.prepared&&r.state==='stockDateRequired'){
    await c.query(`update ${S}netflix_room_units set availability='review' where id=$1`,[r.id]);
    results.push({id:r.id,number:r.number,state:r.state,displayState:r.displayState,reason:r.reason});continue;
   }
   if(r.prepared&&sourceFor(old)){
    await c.query(`insert into ${S}netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,
     [crypto.randomUUID(),r.id,old.delivery_id,actor,old.period.expiresOn]);
    await c.query(`update ${S}netflix_room_units set delivery_id=null,legacy_assignment_id=null,sale_reservation_id=null,availability='review' where id=$1`,[r.id]);
   }
   const roomEdit=edits[r.id]??(r.prepared?{name:r.name,pin:r.pin}:null)??(r.empty&&r.state==='ready'?p.replacements[r.id]:null);
   if(roomEdit){
    const {name,pin}=roomEdit;
    const previousPin=old.sheetPin??JSON.parse(security.decryptSecret(old.pin_cipher)).pin;
    sheetPrevious[r.id]=security.encryptSecret(JSON.stringify({roomName:old.room_name,roomCode:previousPin,memberNumber:r.prepared?'':old.member_number||''}));
    await c.query(`update ${S}netflix_room_units set room_name=$2,room_key=$3,pin_cipher=$4 where id=$1`,
     [r.id,name.trim().normalize('NFC'),keyFor(r),security.encryptSecret(JSON.stringify({id:r.id,pin}))]);
   }
   if(r.empty&&r.state==='ready'&&p.stockEndsOn)await c.query(
    `update ${S}netflix_room_units set stock_ends_on=$2,availability='available' where id=$1 and delivery_id is null and legacy_assignment_id is null and sale_reservation_id is null`,[r.id,p.stockEndsOn]);
   if(r.state==='release'&&input.releaseEmpty===true){
    const old=p.states.find(x=>x.id===r.id);
    await c.query(`insert into ${S}netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,[crypto.randomUUID(),r.id,old.delivery_id,actor,r.paidUntil]);
    await c.query(`update ${S}netflix_room_units set delivery_id=null,legacy_assignment_id=null,sale_reservation_id=null,availability='available',stock_ends_on=coalesce($2::date,stock_ends_on) where id=$1`,[r.id,p.stockEndsOn??null]);
    results.push({id:r.id,number:r.number,state:'ready',previousLegacyId:old.legacy_assignment_id||null});continue;
   }
   results.push({id:r.id,number:r.number,state:r.state==='release'?'blocked':r.state,displayState:r.displayState,orderCode:r.orderCode,reason:r.state==='release'?'Otağın boş olduğu təsdiqlənməyib.':r.reason});
  }
  const result={rooms:results.sort((a,b)=>a.number-b.number),renewed:new Set(results.filter(r=>r.state==='renewed').map(r=>r.orderCode)).size,sellable:results.filter(r=>r.state==='ready').length};
  await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,$2,'netflix_account',$3,$4)`,[actor,action,p.accountId,{requestId:input.requestId,fingerprint:requestFingerprint,numbers:p.numbers,heldHistory,sheetPrevious,sheetPasswordRevision:p.sheetPasswordRevision,stockDateChoice:p.stockDateSource==='manual'?{sheetKey:p.sheetKey,endsOn:p.stockEndsOn}:null,emptyRoomIds:p.rows.filter(r=>r.empty&&(r.prepared||!sourceFor(p.states.find(x=>x.id===r.id)))).map(r=>r.id),result}]);
  await renewRegistryFromStock(c,key,actor,input.requestId);
  await c.query('commit');return result;
 }catch(error){await c.query('rollback');throw error;}finally{c.release();}
}
