import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {checkoutConsentVersion} from './community/public/checkout-consent.js';
import {currentDocumentPolicy} from './order-document.mjs';

const endpoint='/api/community/storefront-view';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hex=/^[a-f0-9]{64}$/;
const digest=value=>createHash('sha256').update(value).digest('hex');
const failure=(status,message,code)=>Object.assign(Error(message),{status,code});
const expired=()=>failure(403,'Müştəri sessiyası bitib. Admin panelindən yenidən açın.','CUSTOMER_VIEW_EXPIRED');
const allowedFinancial=new Set(['/api/payments/shop/checkout','/api/payments/shop/epoint']);
const quoteMetadata=()=>({checkoutConsentVersion,documentPolicyVersion:currentDocumentPolicy().version});

export function createStorefrontView({store,authorize,read,manage,readBody,json,now=Date.now}){
 const trusted=new WeakMap();
 const previews=new Map();

 function draftStore(id,expires){
  let drafts=previews.get(id);
  if(!drafts){
   if(previews.size>=500)throw failure(429,'Bir qədər sonra yenidən cəhd edin.');
   drafts=new Map();
   previews.set(id,drafts);
   setTimeout(()=>previews.delete(id),Math.max(0,expires-now())).unref?.();
  }
  return drafts;
 }

 async function preview(id,g,url,data){
  const target=g.userId,p=url.pathname,path=p+url.search;
  if(p==='/api/community/state'&&data===undefined){
   const view=await read(target,path);
   return {...view,readOnly:false,delegation:true};
  }
  if(p==='/api/payments/shop/draft'||p==='/api/payments/shop/drafts'||p==='/api/payments/shop/draft/remove'){
   const drafts=draftStore(id,g.expires);
   if(p.endsWith('/drafts')&&data===undefined)return {items:[...drafts.values()].map(({values,...line})=>line)};
   if(p.endsWith('/remove')&&Array.isArray(data?.ids)){for(const id of data.ids.slice(0,40))drafts.delete(id);return {removed:true};}
   if(p.endsWith('/draft')){
    if(data===undefined){const line=drafts.get(url.searchParams.get('id'));if(!line)throw failure(404,'Sınaq məlumatını yenidən daxil edin.');return line;}
    if(!uuid.test(data.id||'')||drafts.size>=80&&!drafts.has(data.id))throw failure(400,'Sınaq səbəti düzgün deyil.');
    const saved=await read(target,p,data);
    const {id,productId,planIndex,termsVersion,values,renewalId,renewalExpiresOn}=data;
    const renewalSource=drafts.get(id)?.renewalSource||[...drafts.values()].find(d=>d.renewalSourceId===renewalId)?.renewalSource;
    const line={...saved,draftId:id,lineId:id,productId,planIndex,quantity:1,termsVersion,values,
     ...(renewalId?{renewalSource,renewalSourceId:renewalId,renewalExpiresOn}:{})};
    drafts.set(id,line);return line;
   }
  }
  if(p==='/api/payments/shop/renewal'&&data?.action==='cart-select'){
   const q=await read(target,p,data);
   const drafts=draftStore(id,g.expires);
   const existing=[...drafts.values()].find(d=>d.renewalSourceId===q.renewalSourceId);
   if(existing?.planIndex===q.planIndex)return existing;
   if(!existing&&drafts.size>=80)throw failure(429,'Sınaq səbətinin limiti dolub.');
   const draftId=existing?.draftId||randomUUID();
   const line={draftId,lineId:draftId,productId:q.productId,planIndex:q.planIndex,quantity:1,
    renewalSource:q.source,renewalSourceId:q.renewalSourceId,renewalExpiresOn:q.renewalExpiresOn,values:q.values,termsVersion:q.termsVersion};
   drafts.set(draftId,line);
   return line;
  }
  const expand=items=>Array.isArray(items)?items.map(x=>{
   const draft=x.draftId&&draftStore(id,g.expires).get(x.draftId);
   const sourceId=x.renewalSourceId;
   const match=draft&&draft.productId===x.productId&&draft.planIndex===x.planIndex&&(draft.renewalSourceId||null)===(sourceId||null);
   return {...x,sourceId,expiresOn:x.renewalExpiresOn,values:match?draft.values:{},termsVersion:match?draft.termsVersion:x.termsVersion};
  }):items;
  if(allowedFinancial.has(p)&&data!==undefined){
   if(data.documentPolicyVersion!==quoteMetadata().documentPolicyVersion)throw failure(409,'Şərtləri yenidən təsdiqləyin.');
   return read(target,'/api/preview/confirm',{...data,method:p.endsWith('/epoint')?data.epointMethod:'wallet',items:expand(data.items)});
  }
  if(p==='/api/payments/shop/quote'&&data!==undefined){
   const items=expand(data.items),result=await read(target,p,{...data,items});
   const wallet=await read(target,'/api/payments/shop/wallet?summary=1');
   return {...result,...quoteMetadata(),balanceCents:wallet.cents,items:result.items.map((q,i)=>({...q,termsMissing:!items[i].termsVersion,detailsMissing:!!q.fields?.length&&!Object.keys(items[i].values).length}))};
  }
  if(data!==undefined&&p!=='/api/payments/shop/renewal')throw failure(403,'Bu əməliyyat sınaq rejimində bağlıdır.');
  return read(target,path,data);
 }

 const handler=async(req,res,pathname)=>{
  if(pathname!==endpoint)return false;
  try{
   if(req.method!=='POST'||req.headers.origin!=='https://mirpanel.com'||!/^application\/json\b/i.test(req.headers['content-type']||''))throw failure(403,'Sorğunun mənbəyi uyğun deyil.');
   const body=await readBody(req,48000);
   if(!uuid.test(body?.id||'')||!hex.test(body?.key||''))throw expired();
   const g=await store('load',body.id);
   if(!g||g.identity.surface!=='storefront'||g.expires<=now()||!await authorize(g))throw expired();
   if(body.action==='exchange'){
    if(g.identity.handoffHash!==digest(body.key)||g.identity.handoffExpires<=now())throw expired();
    const key=randomBytes(32).toString('hex');
    if(!await store('exchange',body.id,{codeHash:digest(body.key),tabHash:digest(key)}))throw expired();
    json(res,200,{key,mode:g.identity.mode,expiresAt:g.expires});return true;
   }
   if(g.identity.tabHash!==digest(body.key))throw expired();
   if(body.action==='end'){await store('remove',body.id,{reason:'closed'});previews.delete(body.id);json(res,200,{ok:true});return true;}
   if(typeof body.path!=='string'||!/^\/api\/(community|payments|manage)\//.test(body.path))throw failure(403,'Bu keçid bağlıdır.');
   const url=new URL(body.path,'https://mirpanel.com');
   if(url.origin!=='https://mirpanel.com'||url.hash||!/^\/api\/(community|payments|manage)\//.test(url.pathname))throw failure(403,'Bu keçid bağlıdır.');
   const data=body.data;
   if(data!==undefined&&(!data||typeof data!=='object'||Array.isArray(data)))throw failure(400,'Sorğu düzgün deyil.');
   if(g.identity.mode==='manage')trusted.set(req,g);
   const result=g.identity.mode==='manage'?await manage(req,g,body.id,url.pathname+url.search,data):await preview(body.id,g,url,data);
   if(result?.media){res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'});res.end(result.media);}
   else json(res,200,url.pathname==='/api/payments/shop/quote'?{...result,...quoteMetadata()}:result,{'Cache-Control':'private,no-store'});
  }catch(e){
   json(res,e.status||503,{error:e.status?e.message:'Müştəri görünüşü müvəqqəti açıla bilmədi.',...(e.code?{code:e.code}:{})},{'Cache-Control':'private,no-store'});
  }finally{trusted.delete(req);}
  return true;
 };
 handler.authorized=(req,g)=>trusted.get(req)===g&&authorize(g);
 return handler;
}
