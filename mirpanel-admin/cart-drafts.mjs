import {renewalTerms} from './community/renewal-contract.mjs';
import {gameTopupTerms} from './game-topup-terms.mjs';
import {epinbyPlan} from '../epinby-product.mjs';
import crypto from 'node:crypto';
import {checkoutFields,validateDetails,maskedDetails} from './community/public/checkout-fields.js';
import {signature} from './employee-security.mjs';
const fail=(status,message,code)=>Object.assign(Error(message),{status,...(code?{code}:{})});
export const draftUuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function termsInfo(p,plan,index){
 const supplier=epinbyPlan(p,plan);
 const buyerFields=supplier?.fields.map(f=>({
  ...f,
  ...(f.key==='telegram_username'?{placeholder:'@istifadəçi_adı'}:{})
 }));
 const fields=checkoutFields(p,buyerFields?{...plan,formFields:buyerFields}:plan);
 const terms=String(plan.terms||(p.confirmationModal||p.orderConfirmation)?.description||'');
 const note=p.id==='netflix'?'Ödəniş təsdiqləndikdən sonra otaq və PIN Sifarişlərim bölməsində göstərilir.':String(p.note||'');
 const identity=[p.id,index,signature(plan)];
 if(supplier?.type==='TELEGRAM_STARS')identity.push(supplier.starsAmount);
 const gameTerms=supplier?.type==='TOPUP'?gameTopupTerms(p,fields):null;
 const content=[terms,note,fields,...(gameTerms?[gameTerms]:[])];
 return {fields,terms,note,confirmationEnabled:(p.confirmationModal||p.orderConfirmation||{}).enabled===true,...(gameTerms?{gameTerms}:{}),schemaHash:hash(fields),termsVersion:hash([...identity,...content]),legacyTermsVersion:hash([...identity,plan.price,...content])};
}
export const acceptsTerms=(terms,version)=>!!version&&(version===terms.termsVersion||version===terms.legacyTermsVersion);
export function createDrafts({catalog,security}){
 const mergeKey=d=>security.hashToken('cart-line:'+JSON.stringify([d.product_id,d.plan_index,d.terms_version,d.details_tag]));
 async function selection(productId,planIndex,renewal){const data=await catalog(),p=data.products.find(p=>p.id===productId&&p.active!==false),plan=p?.plans?.[planIndex];if(!p||!plan)throw fail(404,'Məhsul və ya paket tapılmadı.');const standard=termsInfo(p,plan,planIndex);return{p,plan,...(renewal?.kind==='existing'?renewalTerms(p,plan,standard):standard)};}
 async function owned(pool,user,owner,id){if(!draftUuid(id))throw fail(400,'Qaralama düzgün deyil.');const d=(await pool.query('update mirpanel_community.shop_drafts set user_id=coalesce(user_id,$3) where id=$1 and owner_hash=$2 and (user_id is null or user_id=$3) and removed_at is null and expires_at>clock_timestamp() returning *',[id,owner,user])).rows[0];if(!d)throw fail(404,'Sifariş qaralaması tapılmadı.');return d;}
 return{
  async save({pool,user},owner,b,renewal=null,{partial=false}={}){if(!owner||!b||!draftUuid(b.id)||!Number.isInteger(b.planIndex)||Object.keys(b).some(k=>!['id','productId','planIndex','values','termsVersion','renewalId','renewalExpiresOn','subscriptionSourceId','subscriptionExpiresOn','renewalKind'].includes(k)))throw fail(400,'Qaralama məlumatı düzgün deyil.');
   const previous=(await pool.query("select id,product_id,plan_index,terms_version,details_tag,to_jsonb(d)->'renewal' as renewal,removed_at is null and expires_at>clock_timestamp() as active from mirpanel_community.shop_drafts d where id=$1 and owner_hash=$2 and (user_id is null or user_id=$3)",[b.id,owner,user])).rows[0];
   const existing=previous?.renewal;
   // The same validated payload and opaque draft ID already committed. Avoid
   // reloading the catalog or rewriting the encrypted details on a lost reply.
   if(!renewal&&!existing&&previous?.active&&previous.product_id===b.productId&&previous.plan_index===b.planIndex&&previous.terms_version===b.termsVersion&&previous.details_tag===security.hashToken('draft:'+JSON.stringify(b.values))){
    return {mergeKey:mergeKey(previous),matchingDraftIds:[previous.id],draftId:previous.id,lineId:previous.id,termsVersion:previous.terms_version};
   }
   renewal??=existing||null;
   if(existing&&JSON.stringify([existing.id,existing.expiresOn])!==JSON.stringify([renewal.id,renewal.expiresOn]))throw fail(409,'Qaralama başqa abunəliyə aiddir.');
   const s=await selection(b.productId,b.planIndex,renewal);if(!acceptsTerms(s,b.termsVersion))throw fail(409,'Paketin şərtləri dəyişib. Yenidən təsdiqləyin.','CART_TERMS_CHANGED');let values;try{values=validateDetails(partial?s.fields.map(f=>({...f,required:false})):s.fields,b.productId==='netflix'&&!s.fields.length?{}:b.values);}catch(e){throw fail(400,e.message);}if(Buffer.byteLength(JSON.stringify(values))>3500)throw fail(400,'Sifariş məlumatı çox uzundur.');const cipher=security.encryptSecret(JSON.stringify(values)),tag=security.hashToken('draft:'+JSON.stringify(renewal?[renewal.id,renewal.expiresOn,values]:values));
   const d=(await pool.query("insert into mirpanel_community.shop_drafts(id,owner_hash,user_id,product_id,plan_index,details_cipher,details_tag,terms_version,schema_hash) values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(id) do update set user_id=coalesce(shop_drafts.user_id,excluded.user_id),product_id=excluded.product_id,plan_index=excluded.plan_index,details_cipher=excluded.details_cipher,details_tag=excluded.details_tag,terms_version=excluded.terms_version,schema_hash=excluded.schema_hash,updated_at=clock_timestamp(),expires_at=clock_timestamp()+interval '30 days' where shop_drafts.owner_hash=excluded.owner_hash and (shop_drafts.user_id is null or shop_drafts.user_id=excluded.user_id) returning id",[b.id,owner,user,b.productId,b.planIndex,cipher,tag,s.termsVersion,s.schemaHash])).rows[0];if(!d)throw fail(404,'Qaralama tapılmadı.');if(renewal)await pool.query('update mirpanel_community.shop_drafts set renewal=$2 where id=$1',[d.id,renewal]);const matches=(await pool.query('select id from mirpanel_community.shop_drafts where owner_hash=$1 and (user_id is null or user_id=$2) and product_id=$3 and plan_index=$4 and details_tag=$5 and terms_version=$6 and removed_at is null and expires_at>clock_timestamp()',[owner,user,b.productId,b.planIndex,tag,s.termsVersion])).rows;return{mergeKey:mergeKey({product_id:b.productId,plan_index:b.planIndex,terms_version:s.termsVersion,details_tag:tag}),matchingDraftIds:matches.map(x=>x.id),draftId:d.id,lineId:d.id,termsVersion:s.termsVersion,maskedDetails:maskedDetails(s.fields,values)};
  },
  async get({pool,user},owner,id){const d=await owned(pool,user,owner,id),s=await selection(d.product_id,d.plan_index,d.renewal);return{id:d.id,productId:d.product_id,planIndex:d.plan_index,termsVersion:acceptsTerms(s,d.terms_version)?s.termsVersion:d.terms_version,currentTermsVersion:s.termsVersion,...(d.renewal?.kind==='repurchase'?{subscriptionSource:d.renewal}:{}),...(d.renewal?.kind==='existing'?{renewalSource:d.renewal}:{}),fields:s.fields,values:d.product_id==='netflix'&&!s.fields.length?{}:JSON.parse(security.decryptSecret(d.details_cipher))};},
  async list({pool,user},owner){const ds=(await pool.query("select id,product_id,plan_index,terms_version,details_tag,to_jsonb(d)->'renewal' as renewal from mirpanel_community.shop_drafts d where owner_hash=$1 and (user_id is null or user_id=$2) and (coalesce(to_jsonb(d)->'renewal'->>'kind','')<>'existing' or to_jsonb(d)->'renewal'->>'flow'='cart') and removed_at is null and expires_at>clock_timestamp() order by created_at,id limit 40",[owner,user])).rows;return{items:ds.map(d=>({lineId:d.id,draftId:d.id,productId:d.product_id,planIndex:d.plan_index,quantity:1,...(d.renewal?.kind==='existing'?{renewalSourceId:d.renewal.id,renewalExpiresOn:d.renewal.expiresOn}:{}),termsVersion:d.terms_version,mergeKey:mergeKey(d)}))};},
  async remove({pool,user},owner,ids){if(!Array.isArray(ids)||ids.length>40||ids.some(id=>!draftUuid(id)))throw fail(400,'Qaralamalar düzgün deyil.');await pool.query('update mirpanel_community.shop_drafts set removed_at=coalesce(removed_at,clock_timestamp()) where id=any($1::uuid[]) and owner_hash=$2 and (user_id is null or user_id=$3)',[ids,owner,user]);return{removed:true};},
  async resolve(pool,user,owner,item,terms){if(!item.draftId)return {values:item.details||{},renewal:null};const d=await owned(pool,user,owner,item.draftId);if(d.product_id!==item.productId||d.plan_index!==item.planIndex)throw fail(409,'Qaralama bu məhsul/paketə aid deyil.');const termsVersion=acceptsTerms(terms,d.terms_version)?terms.termsVersion:d.terms_version;
   if(termsVersion!==d.terms_version)await pool.query('update mirpanel_community.shop_drafts set terms_version=$2 where id=$1 and terms_version=$3',[d.id,termsVersion,d.terms_version]);
   return {values:JSON.parse(security.decryptSecret(d.details_cipher)),renewal:d.renewal||null,termsVersion};}
 };
}
