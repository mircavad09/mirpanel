import fs from 'node:fs';
import {epinbyPlan,epinbyProduct} from '../epinby-product.mjs';
import {supplierRequest} from './supplier-request.mjs';
import {supplierCost,saveCatalogCost,readCatalogCosts} from './epinby-finance.mjs';
import {runInBackground} from './database-pool.mjs';
import {epinbyStockState} from './epinby-stock.mjs';
const manifest=JSON.parse(fs.readFileSync(new URL('../catalog/playstation-20261129.json',import.meta.url)));
const vouchers=new Map(manifest.packages.map(p=>[p.id,p]));
const subscriptions=new Map(JSON.parse(fs.readFileSync(new URL('../catalog/epinby-subscriptions-20261129.json',import.meta.url))).packages.map(p=>[p.id,p]));
const expanded=new Map(JSON.parse(fs.readFileSync(new URL('../catalog/epinby-expanded-20261130.json',import.meta.url))).packages.map(p=>[p.id,p]));
const regions={30:{country:'Türkiyə',currency:'TL'},38:{country:'ABŞ',currency:'USD'},120:{country:'Britaniya',currency:'GBP'}};
const scope=s=>JSON.stringify([s.gameId||null,s.categoryId||null]);
const problem=message=>Object.assign(Error(message),{safeReason:message});
export function epinbyPackageMetadata(item){
 const known=subscriptions.get(Number(item.id));
 if(known&&item.name===known.name&&String(item.type).toUpperCase()===known.type&&Number(item.game_id)===known.gameId&&Number(item.category_id)===known.categoryId)return {packageKind:'subscription',durationMonths:known.durationMonths};
 return ['TOPUP','VOUCHER'].includes(String(item.type).toUpperCase())?{packageKind:String(item.type).toUpperCase()==='VOUCHER'?'voucher':'topup'}:{};
}
function descriptor(s,item){
 const known=vouchers.get(s.productId),region=regions[s.categoryId];
 const draft=expanded.get(s.productId),matched=draft&&draft.gameId===s.gameId&&draft.categoryId===s.categoryId&&draft.type===s.type&&draft.name===item?.name;
 // Face-value units come only from an explicit supplier title; procurement USD
 // is not the face-value currency of a code or an in-game currency package.
 const face=matched&&/(\d+(?:\.\d+)?)\s*(TRY|USD|INR|EUR|GBP|TL)\b/i.exec(draft.name);
 const usGift=matched&&s.gameId===9&&s.categoryId===14&&/^(\d+(?:\.\d+)?)\$ US GiftCard$/i.exec(draft.name);
 return {kind:subscriptions.has(s.productId)?'subscription':s.type==='VOUCHER'?'voucher':'topup',sku:s.productId,...(item?.name?{title:String(item.name).slice(0,240)}:{}),
  ...(matched?{country:draft.category,...(face?{nominal:Number(face[1]),nominalCurrency:face[2].toUpperCase()}:usGift?{nominal:Number(usGift[1]),nominalCurrency:'USD'}:{})}:{}),
  ...(known&&s.gameId===8&&known.categoryId===s.categoryId?{nominal:known.nominal,nominalCurrency:known.nominalCurrency,country:region.country}:item?.region_name||item?.region?{country:String(item.region_name||item.region).slice(0,100)}:{})};
}
export function packageEvidence(item,s,accountCurrency,checkedAt){
 if(!item||Number(item.id)!==s.productId)throw problem('SKU Epinby kataloqunda tapılmadı.');
 const live=epinbyProduct({provider:'epinby',productId:item.id,type:String(item.type).toUpperCase(),fields:item.fields||[]});
 if(!live||live.type!==s.type||JSON.stringify(live.fields)!==JSON.stringify(s.fields)||s.gameId&&Number(item.game_id)!==s.gameId||s.categoryId&&Number(item.category_id)!==s.categoryId)throw problem('Epinby SKU, region və ya paket sahələri uyğun gəlmir.');
 const known=vouchers.get(s.productId);
 if(known&&(s.type!=='VOUCHER'||s.gameId!==8||s.categoryId!==known.categoryId||item.name!==known.name))throw problem('PlayStation ölkə və nominal uyğunluğu təsdiqlənmədi.');
 const subscription=subscriptions.get(s.productId);if(subscription&&(s.type!==subscription.type||s.gameId!==subscription.gameId||s.categoryId!==subscription.categoryId||item.name!==subscription.name))throw problem('Abunəliyin təchizatçı müqaviləsi təsdiqlənmədi.');
 const currency=item.currency||accountCurrency;
 const cost=supplierCost({...item,currency},{source:'catalog',productId:s.productId,checkedAt});
 return {...cost,currencySource:item.currency?'product':'confirmed_account',rateSource:process.env.EPINBY_USD_AZN_RATE?'EPINBY_USD_AZN_RATE':'existing_default_1.70',rateCheckedAt:checkedAt,
  stock:{...epinbyStockState(item),checkedAt},descriptor:descriptor(s,item)};
}
// Admin-only current estimate. Reuses the existing cost table; historical charges are untouched.
export function createEpinbyPackageCosts({pool,security,transport=supplierRequest,now=Date.now,pause=ms=>new Promise(r=>setTimeout(r,ms))}){
 const groups=new Map(),answers=new Map();let flight,providerUntil=0,refreshing;
 async function read(catalog){
  if(flight){await flight;return read(catalog);}
  const selected=new Map(),conflicts=new Set();for(const p of catalog.products||[])for(const plan of p.plans||[]){const s=epinbyPlan(p,plan);if(s){if(selected.has(s.productId)&&JSON.stringify(selected.get(s.productId))!==JSON.stringify(s))conflicts.add(s.productId);selected.set(s.productId,s);}}
  const at=now(),result=new Map(),wanted=new Map();
  for(const s of selected.values()){
   if(conflicts.has(s.productId)){result.set(s.productId,{provider:'epinby',productId:s.productId,reason:'Eyni Epinby SKU fərqli region/sahə müqavilələri ilə bağlanıb; uyğunluq yoxlanmalıdır.',stock:{status:'unknown',count:null}});continue;}
   if(s.type==='TELEGRAM_STARS'){result.set(s.productId,{provider:'epinby',productId:s.productId,reason:'Stars ayrıca qiymət müqaviləsi tələb edir; kataloq qiyməti ilə əvəz edilmir.',stock:{status:'unknown',count:null}});continue;}
   if(!wanted.has(scope(s)))wanted.set(scope(s),[]);wanted.get(scope(s)).push(s);
  }
  const work=(async()=>{
   let db,row;try{db=await pool();row=(await db.query('select api_key_cipher,last_status,credential_version,currency from mirpanel_community.epinby_connection where id=true')).rows[0];}catch{}
   for(const [key,bindings]of wanted){
    let cached=groups.get(key);if(cached?.version!==row?.credential_version)cached=null;
    // A large catalogue spans multiple bounded reads. A group not queried due
    // to this request's budget is not a failed supplier query and must not be
    // put into failure backoff (which would starve later regions).
    if((!cached||at>=cached.nextAt)&&now()-at>12000){
     for(const s of bindings)result.set(s.productId,{provider:'epinby',productId:s.productId,amount:null,azn:null,reason:'Qiymət növbəti yoxlamada yenilənəcək.',checkedAt:null,stock:{status:'unknown',count:null},descriptor:descriptor(s)});
     continue;
    }
    if(!cached||at>=cached.nextAt){
     try{
      if(!db||row?.last_status!=='confirmed'||!row.api_key_cipher)throw problem('Epinby bağlantısı təsdiqlənməyib.');
      if(now()<providerUntil)throw problem('Epinby sorğu limiti; fasilədən sonra yenidən yoxlanacaq.');
      const s=bindings[0],products=new Map();let last,total;
      for(let page=1;;page++){
       if(now()-at>12000)throw problem('Qiymət yenilənməsinin vaxt həddi; növbəti yoxlamada davam ediləcək.');
       const r=await transport({base:'https://epinby.com',path:'/api/v1/products',key:security.decryptSecret(row.api_key_cipher),authHeader:'X-API-Key',allowlist:new Set(['https://epinby.com']),jsonResponse:true,includeErrorCode:true,maxResponseBytes:524288,
        query:{page,per_page:100,...(s.gameId?{game_id:s.gameId}:{}),...(s.categoryId?{category_id:s.categoryId}:{})}});
       const l=Number(r?.meta?.last_page),t=Number(r?.meta?.total);
       if(r?.success!==true||!Array.isArray(r.data)||Number(r.meta?.current_page)!==page||!Number.isSafeInteger(l)||l<0||l>10000||!Number.isSafeInteger(t)||t<0||page>1&&(last!==l||total!==t))throw problem('Epinby kataloq səhifələri tam təsdiqlənmədi.');
       last=l;total=t;for(const item of r.data){if(!Number.isSafeInteger(Number(item.id))||products.has(Number(item.id))||s.gameId&&Number(item.game_id)!==s.gameId||s.categoryId&&Number(item.category_id)!==s.categoryId)throw problem('Epinby kataloqunun SKU/region cavabı uyğun deyil.');products.set(Number(item.id),item);}
       if(page>=last)break;await pause(500);
      }
      if(products.size!==total)throw problem('Epinby kataloq siyahısı natamamdır.');
      if((await db.query('select credential_version from mirpanel_community.epinby_connection where id=true')).rows[0]?.credential_version!==row.credential_version)throw problem('Epinby bağlantısı yenilənib.');
      cached={products,version:row.credential_version,checkedAt:new Date(now()).toISOString(),nextAt:now()+120000,failures:0};
     }catch(e){if(e.supplierStatus===429)providerUntil=now()+Math.max(60000,Math.min(600000,e.retryAfterMs||0));const failures=(cached?.failures||0)+1;cached={version:row?.credential_version,nextAt:now()+Math.min(600000,60000*2**Math.min(failures-1,4)),failures,
       reason:e.safeReason||(e.supplierStatus===429?'Epinby sorğu limiti; fasilədən sonra yenidən yoxlanacaq.':'Epinby qiymət sorğusu alınmadı; sıfır maya qəbul edilmir.')};}
     groups.set(key,cached);await pause(500);
    }
    for(const s of bindings){
     let cost;try{if(cached.reason)throw problem(cached.reason);cost=packageEvidence(cached.products.get(s.productId),s,row.currency,cached.checkedAt);}catch(e){cost={provider:'epinby',productId:s.productId,amount:null,azn:null,reason:e.safeReason||'Epinby paketi yoxlanmadı.',checkedAt:null,stock:{status:'unknown',count:null},descriptor:descriptor(s)};}
     result.set(s.productId,cost);if(!cached.reason)answers.set(s.productId,cost);
     cached.saved??=new Set();if(db&&cost.checkedAt&&!cached.saved.has(s.productId))try{await saveCatalogCost(db,cost);cached.saved.add(s.productId);}catch{cost.persistenceReason='Cari qiymət oxundu; keş bazada saxlanmadı.';}
    }
   }
  })();flight=work;try{await work;}finally{if(flight===work)flight=null;}return result;
 }
 // BR-1 (C11): the prices already checked, without waiting for the supplier's site: fourteen groups took 11.5 of the
 // 16.5 seconds of a month's report. Prices older than two minutes are checked again behind the answer.
 async function known(catalog){
  const saved=await readCatalogCosts(await pool(),catalog),result=new Map();let old=false;
  for(const product of catalog?.products||[])for(const plan of product.plans||[]){
   const s=epinbyPlan(product,plan);if(!s||result.has(s.productId))continue;
   const cost=answers.get(s.productId)??saved.get(s.productId);
   if(cost)result.set(s.productId,cost);
   if(!(now()-Date.parse(cost?.checkedAt)<120000))old=true;
  }
  if(old&&!refreshing)refreshing=runInBackground(()=>read(catalog),'epinby-prices').catch(()=>{}).finally(()=>{refreshing=null;});
  return result;
 }
 return {read,known};
}
