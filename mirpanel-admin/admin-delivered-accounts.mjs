import {inheritedRenewalInputs,ownAccountLine} from './customer-order-inputs.mjs';
import {deliveryLines,deliveryRecords,customerStatus} from './community/order-delivery.mjs';
import {liveDeliverySQL} from './community/delivery-credentials.mjs';
import {deliveryContent} from './community/voucher-content.mjs';
import {latestProblemDelivery} from './community/problem-stock.mjs';
import {projectRoomCredentials,roomCredentialData} from './community/netflix-room-password.mjs';
import {sellerAccountFields,sellerAssignedElsewhere,updatedSellerAccount} from './team/seller-order-account.mjs';
import {spotifyOwnOrder,spotifyPair,spotifyClaimRows,spotifyVisibility} from './team/spotify-two-sellers.mjs';

const S='mirpanel_community.';
const deny=()=>Object.assign(Error('Bu sifariş sizə aid deyil.'),{status:403});
const terminal=new Set(['cancelled','canceled','refunded','returned','rejected','expired','failed']);
const labels={email:'E-poçt',password:'Şifrə',roomName:'Otaq adı',roomCode:'Otaq kodu (PIN)',profile:'Profil',pin:'PIN'};
const text=value=>typeof value==='string'&&value.trim()?value:null;
const ownAccount=(line,snap)=>ownAccountLine(snap)||/öz hesab|oz hesab|own account|your account|hesabınıza/iu.test([line.title,line.planName].join(' '))||snap.deliveryType==='customer_account';
const fields=value=>Object.entries(labels).flatMap(([key,label])=>text(value[key])?[{key,label,value:value[key]}]:[]);
const legacyLabels=[
 ['email',/^(?:e[- ]?poçt|e[- ]?mail|gmail|mail)\s*[:：]\s*(\S+@\S+)\s*$/iu],
 ['password',/^(?:şifrə|password|parol|sifre)\s*[:：]\s*(.+)$/iu],
 ['roomName',/^(?:otaq adı|profil adı|profile name)\s*[:：]\s*(.+)$/iu],
 ['roomCode',/^(?:otaq kodu(?:\s*\(pin\))?|profil kodu|pin)\s*[:：]\s*(.+)$/iu]
];
// Legacy manual deliveries sometimes contain an explicitly labelled account
// in the saved message. Accept a unique label, and never replace a saved field.
function accountFromMessage(value){
 if(typeof value.message!=='string'||(text(value.email)&&text(value.password)))return value;
 const lines=value.message.split(/\r?\n/),found={},consumed=new Set();
 for(const [key,pattern] of legacyLabels){
  if(text(value[key]))continue;
  const matches=lines.flatMap((line,index)=>{const match=pattern.exec(line.trim());return match?[{index,value:match[1].trim()}]:[];});
  if(matches.length===1){found[key]=matches[0].value;consumed.add(matches[0].index);}
 }
 if(!text(value.email)&&!found.email)return value;
 return {...value,...found,message:lines.filter((_,index)=>!consumed.has(index)).join('\n')};
}
const rowSnapshot=(order,i)=>order.checkout_snapshot?.cartVersion===2?order.checkout_snapshot.items[i]:order.checkout_snapshot||{};

function correctionHistory(value,at){
 const changes=[];
 let current={...value};
 for(let audit=value.credentialAudit;audit;audit=audit.prior){
  for(const [key,change] of Object.entries(audit.fields||{}))if(Object.hasOwn(labels,key)&&typeof change.previous==='string')current[key]=change.previous;
  if(text(current.email))changes.push({email:current.email,at:audit.prior?audit.prior.at||null:at});
 }
 return changes;
}

// A separate, read-only, private order query. No service keys or contact/profile
// passwords are returned, and seller grants are checked before decryption.
export async function readDeliveredAccounts(c,security,id,{team=null,catalog={products:[]},problemAccount}={}){
 const order=(await c.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_id,o.plan_name,o.quantity,o.amount,o.status,
  o.payment_confirmed,o.completed_at,o.created_at,o.checkout_snapshot,o.fulfillment_cancellation,to_jsonb(o)->>'payment_source' payment_source,to_jsonb(o)->>'approved_at' approved_at,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold,l.user_id
  from public.payment_orders o left join ${S}community_order_owners l on l.order_id=o.id where o.id=$1${team?.role==='seller'?' for share of o':''}`,[id])).rows[0];
 if(!order)throw Object.assign(Error('Sifariş tapılmadı.'),{status:404});
 const lines=deliveryLines(order),seller=team?.role==='seller';
 const spotifySeller=seller&&team.products?.includes('spotify')&&spotifyOwnOrder(order);
 const pair=spotifySeller?await spotifyPair(c):[];
 const claimRows=spotifySeller?await spotifyClaimRows(c,[id]):new Map();
 const visibility=seller&&spotifyOwnOrder(order)?spotifyVisibility(order,claimRows.get(id),pair,team.id,Date.now()):null;
 if(team&&!['seller','staff'].includes(team.role))throw deny();
 const relations=(await c.query(`select to_regclass('${S}ready_stock_units') ready,to_regclass('${S}netflix_room_units') rooms,
  to_regclass('${S}problem_stock_deliveries') replacements,to_regclass('${S}seller_tasks') tasks,
  to_regclass('${S}order_info_requests') info,to_regclass('${S}scheduled_renewals') scheduled`)).rows[0];
 const indexes=[],allowedDeliveries=[];
 const actor='team-seller:'+team?.id,legacyActor='seller:'+team?.id;
 for(const [i,line] of lines.entries()){
  if(seller){
   if(!team.products?.includes(line.productId))continue;
   const sharedSpotify=!!visibility&&spotifyOwnOrder(order,i);
   if(sharedSpotify&&(!visibility.visible||visibility.state.takenBy!==team.id))continue;
   const rows=(await c.query(`select d.id,d.actor,
    ${relations.ready?`(select b.actor from ${S}ready_stock_units u join ${S}ready_stock_batches b on b.id=u.batch_id where u.delivery_id=d.id)`:'null'} stock_actor,
    ${relations.rooms?`(select g.created_by from ${S}netflix_room_units u join ${S}netflix_room_groups g on g.id=u.group_id where u.delivery_id=d.id)`:'null'} room_actor
    from ${S}customer_order_deliveries d where d.order_id=$1 and d.line_index=$2 and ${liveDeliverySQL('d')}`,[id,i])).rows;
   const own=rows.filter(r=>[r.actor,r.stock_actor,r.room_actor].some(value=>value===actor||value===legacyActor));
   if(rows.length&&!own.length||!rows.length&&await sellerAssignedElsewhere(c,id,team.id,i,{ignoreReporter:sharedSpotify||!!visibility,productId:visibility&&lines.length>1?line.productId:null}))continue;
   allowedDeliveries.push(...own.map(r=>r.id));
  }
  indexes.push(i);
 }
 if(seller&&!indexes.length)throw deny();
 const records=(await c.query(`select d.id,d.order_id,d.line_index,d.quantity,d.delivered_at,d.actor,d.message_cipher,
  to_jsonb(d)->>'replacement_at' replaced_at,
  (${relations.ready?'exists(select 1 from '+S+'ready_stock_units u where u.delivery_id=d.id)':'false'} or
   ${relations.rooms?'exists(select 1 from '+S+'netflix_room_units u where u.delivery_id=d.id)':'false'}) stock
  from ${S}customer_order_deliveries d where d.order_id=$1 and d.line_index=any($2::int[]) and ${liveDeliverySQL('d')}
  and ($3::uuid[] is null or d.id=any($3::uuid[])) order by d.delivered_at,d.id`,[id,indexes,seller?allowedDeliveries:null])).rows;
 const cancelled=terminal.has(order.status)||order.fulfillment_cancellation?.full===true;
 const updated=visibility&&lines.length>1?null:await updatedSellerAccount(c,id,security).catch(()=>null);
 // Reuse the customer's renewal-chain projection with the owner and line
 // scope fixed by the requested order. A pending renewal is not a new delivery.
 let inherited=new Map();
 if(order.user_id&&!cancelled&&indexes.some(i=>['existing','new-account'].includes(rowSnapshot(order,i).renewalKind))){
  const ownerId=order.user_id;
  const completed=async source=>({...source,status:source.status==='completed'||source.completed_at&&source.payment_confirmed?'completed':customerStatus(source,await deliveryRecords(c,[source.id]))});
  const byCode=async code=>{
   const source=(await c.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_id,o.plan_name,o.quantity,o.amount,o.status,
    o.payment_confirmed,o.completed_at,o.checkout_snapshot,o.fulfillment_cancellation,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold
    from public.payment_orders o join ${S}community_order_owners l on l.order_id=o.id where l.user_id=$1 and o.order_code::text=$2`,[ownerId,code])).rows[0];
   return source?completed(source):null;
  };
  const latestAccount=async sourceId=>relations.info?(await c.query(`select update_cipher from ${S}order_info_requests
   where order_id=$1 and user_id=$2 and reason='password' and update_cipher is not null
   and status in ('customer_updated','resolved') order by customer_responded_at desc nulls last,id desc limit 1`,[sourceId,ownerId])).rows[0]?.update_cipher:null;
  const completedRenewalSource=async sourceId=>relations.scheduled?(await c.query(`select source_order_code as "renewalOrderCode",source_line as "renewalSourceLine",source_unit as "renewalSourceUnit"
   from ${S}scheduled_renewals where new_order_id=$1 and user_id=$2 and state='delivered' and method='operator'`,[sourceId,ownerId])).rows[0]:null;
  const scope=await completed(order);
  if(seller&&scope.checkout_snapshot?.cartVersion===2)scope.checkout_snapshot={...scope.checkout_snapshot,items:scope.checkout_snapshot.items.map((item,i)=>indexes.includes(i)?item:{})};
  inherited=await inheritedRenewalInputs(scope,{byCode,latestAccount,completedRenewalSource},security);
 }
 const result=[];
 for(const i of indexes){
  const line=lines[i],snap=rowSnapshot(order,i),saved=records.filter(r=>r.line_index===i);
  const block={index:i,title:line.title,plan:line.planName,image:catalog.products?.find(p=>p.id===line.productId)?.image||null,accounts:[]};
  const prior=inherited.get(i),own=ownAccount(line,snap)||!!prior;
  // Seller pending customer inputs remain limited to the same exclusive product
  // or an explicitly assigned/previously delivered account.
  let canInput=!seller;
  if(seller&&!cancelled&&!saved.length){
   const evidence=(await c.query(`select
    (select count(*)=1 and bool_or(a.id=$2) from ${S}team_product_access p join ${S}team_accounts a on a.id=p.account_id
     where p.product_id=$3 and a.role='seller' and not a.blocked) exclusive,
    ${relations.tasks?`exists(select 1 from ${S}seller_tasks where order_id=$1 and line_index=$4 and seller_id=$2 and state in ('claimed','needs_review','completed'))`:'($1::uuid is null and $4::int is null)'} assigned`,[id,team.id,line.productId,i])).rows[0];
   canInput=!!(visibility&&spotifyOwnOrder(order,i)||evidence?.exclusive||evidence?.assigned||saved.length);
  }
  let submitted;
  const lineUpdate=visibility&&lines.length>1?await updatedSellerAccount(c,id,security,relations.info,id+':'+i+':%').catch(()=>null):updated;
  if(canInput&&(own||seller)&&(!cancelled||own&&saved.length)){
   try{submitted=sellerAccountFields(order,line,i,catalog,security,cancelled?null:lineUpdate);}catch{/* A corrupt checkout submission cannot hide a valid delivery. */}
  }
  if(prior&&(canInput||saved.length)&&(!seller||!await sellerAssignedElsewhere(c,prior.order.id,team.id,prior.index))){
   try{
    const previous=sellerAccountFields(prior.order,deliveryLines(prior.order)[prior.index],prior.index,catalog,security,prior.update);
    submitted={email:submitted?.email||previous.email,password:submitted?.password||previous.password};
   }catch{/* The delivery itself is still the primary record. */}
  }
  if(seller&&submitted)block.submitted=submitted;
  // A correction on an already delivered own account uses the latest scoped update.
  if(seller&&!cancelled&&saved.length){
   try{const latest=sellerAccountFields(order,line,i,catalog,security,lineUpdate);block.submitted={email:latest.email||submitted?.email,password:latest.password||submitted?.password};}catch{/* Keep the actual delivery available. */}
  }
  for(const row of saved){
   let value;
   try{
    value=JSON.parse(security.decryptSecret(row.message_cipher));
    if(value.id!==row.id||value.order!==id||value.line!==i)throw Error();
   }catch{block.accounts.push({at:row.delivered_at,unavailable:true});continue;}
   const replacement=order.user_id&&relations.replacements?await latestProblemDelivery(c,security,row.id,id,order.user_id):null;
   const history=replacement?.history?.map((h,index,all)=>({email:h.oldEmail,at:all[index+1]?.at||row.delivered_at}))||[];
   if(row.replaced_at&&!replacement)history.push(...correctionHistory(value,row.delivered_at));
   if(!cancelled&&line.productId==='netflix'&&order.user_id&&!replacement){
    const room=await roomCredentialData(c,row.id,order.user_id);
    if(!room.room_access_ended)value=projectRoomCredentials(security,room,value);
   }
   if(replacement)value={...value,...replacement.credentials,message:replacement.message??value.message};
   const passwordCleared=!replacement&&!text(value.password)&&Object.hasOwn(value.credentialAudit?.fields||{},'password');
   if(!replacement)value=accountFromMessage(value);
   const voucher=await deliveryContent(c,security,row,value);
   const fromStock=row.stock||row.actor==='stock:auto'||Boolean(replacement?.oldUnitId)||(['card:auto','wallet:auto'].includes(row.actor)&&(snap.readyStock||snap.roomStock));
   if(own&&!fromStock&&!voucher&&!replacement)for(const key of ['email','password'])if(!text(value[key])&&text(submitted?.[key]))value[key]=submitted[key];
   if(passwordCleared)delete value.password;
   const accountFields=voucher?.codes?.length?voucher.codes.map(code=>({key:'code',label:'Kod',value:code})):fields(value);
   block.accounts.push({deliveryId:row.id,at:replacement?.at||row.replaced_at||row.delivered_at,kind:voucher?'code':fromStock?'stock':own?'own':'manual',
    fields:accountFields,message:voucher?.codes?.length?voucher.instructions:text(value.message),
    history,replaced:!!(replacement||row.replaced_at)});
  }
  // Legacy completed activation recorded before the delivery table was used.
  if(!saved.length&&own&&['approved','completed'].includes(order.status)&&order.completed_at&&submitted&&fields(submitted).length)
   block.accounts.push({at:order.completed_at,kind:'own',fields:fields(submitted),history:[]});
  result.push(block);
 }
 if(problemAccount){
  return {cancelled,lines:result.flatMap(({index,title,plan,image,accounts})=>{
   const account=accounts.find(item=>item.deliveryId===problemAccount.id);
   if(!account)return [];
   const {deliveryId,at,fields:items,history}=account;
   const safeFields=items.filter(field=>problemAccount.reveal?['password','pin','roomCode'].includes(field.key):field.key!=='code');
   return [{index,title,plan,image,accounts:[{deliveryId,at,history,fields:safeFields.map(field=>!problemAccount.reveal&&['password','pin','roomCode'].includes(field.key)?{...field,value:null}:field)}]}];
  })};
 }
 return {cancelled,lines:result};
}
