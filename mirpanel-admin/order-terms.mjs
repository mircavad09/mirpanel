import {termsInfo} from './cart-drafts.mjs';
import {planKey} from './payment-profit.mjs';
import {epinbyPlan} from '../epinby-product.mjs';
import {TOKEN_PRODUCT} from './community/tokens.mjs';
import {TOKEN_NOTICE,TOKEN_TERMS_VERSION} from './community/public/token-terms.js';

// Public, non-personal form metadata only. Never serves price, availability,
// account permissions or checkout approval. Draft/checkout revalidate the version.
export function createOrderTermsReader({catalog,now=Date.now,ttl=5000,timeout=4000}){
 let cached,inflight;
 async function readCatalog(fresh){
  if(!fresh&&cached&&now()<cached.until)return cached.data;
  if(inflight)return inflight;
  let timer;
  const work=Promise.race([Promise.resolve().then(catalog),new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Object.assign(Error('Şərtlər hazırda yüklənmədi.'),{status:503,code:'ORDER_TERMS_TIMEOUT'})),timeout);
  })]).then(data=>{if(!Array.isArray(data?.products))throw Error('Invalid catalog');cached={data,until:now()+ttl};return data;});
  inflight=work;
  try{return await work;}finally{clearTimeout(timer);if(inflight===work)inflight=null;}
 }
 return async function read(productId,planIndex,{fresh=false}={}){
  if(typeof productId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(productId)||!Number.isSafeInteger(planIndex)||planIndex<0||planIndex>10000)
   throw Object.assign(Error('Məhsul və ya paket düzgün deyil.'),{status:400,code:'ORDER_TERMS_SELECTION_INVALID'});
  const data=await readCatalog(fresh),p=data.products.find(p=>p.id===productId&&p.active!==false),plan=p?.plans?.[planIndex];
  if(!plan)throw Object.assign(Error('Məhsul və ya paket artıq aktiv deyil.'),{status:409,code:'ORDER_TERMS_SELECTION_CHANGED'});
  const {terms,note,termsVersion,fields,confirmationEnabled,gameTerms}=termsInfo(p,plan,planIndex);
  if(confirmationEnabled&&!terms.trim()&&!gameTerms&&p.id!==TOKEN_PRODUCT)throw Object.assign(Error('Şərt mətni hazır deyil.'),{status:503,code:'ORDER_TERMS_CONTENT_MISSING'});
  return {items:[{productId,planIndex,terms:p.id===TOKEN_PRODUCT?TOKEN_NOTICE:terms,termsVersion:p.id===TOKEN_PRODUCT?TOKEN_TERMS_VERSION:termsVersion,note,fields,confirmationEnabled,...(gameTerms?{gameTerms}:{}),accountCheck:!!epinbyPlan(p,plan)?.fields.length,title:p.title,planName:plan.label||plan.name||(plan.months?plan.months+' aylıq':'Plan'),sourcePlanKey:planKey(plan,planIndex)}]};
 };
}

// Public read limiter must not need the database it is insulating this read from.
export function createOrderTermsRate({now=Date.now}={}){
 const hits=new Map();
 return key=>{
  const at=now();let value=hits.get(key);
  if(!value||at>=value.until){value={count:0,until:at+60000};hits.delete(key);hits.set(key,value);}
  if(++value.count>100)throw Object.assign(Error('Çox sayda sorğu göndərilib. Bir qədər sonra cəhd edin.'),{status:429,code:'ORDER_TERMS_RATE_LIMIT'});
  if(hits.size>5000){for(const [k,v]of hits)if(v.until<=at)hits.delete(k);if(hits.size>5000)hits.delete(hits.keys().next().value);}
 };
}
