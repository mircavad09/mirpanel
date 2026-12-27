import {epinbyPlan,epinbyProduct} from '../epinby-product.mjs';

export const pubgUcId='pubg_mobile_uc_topup';
const title='PUBG Mobile UC (ID ilə yükləmə)';
const description='UC birbaşa yazdığınız oyunçu ID-sinə yüklənir. Kod daxil etmək və hesab şifrəsi lazım deyil.';
const amounts=[10,30,60,120,180,325,385,660,720,985,1320,1800,1920,2460,3850,5650,8100];
const fixed=[45,109,177,349,519,852,1019,1681,1849];
const voucherAmounts=new Set([1800,3850,8100]);
const ucFrom=value=>Number(/^\s*(\d+)\s+UC\s*$/i.exec(value||'')?.[1]);
const cents=value=>Math.round(Number(value)*100);
const problem=message=>Object.assign(Error(message),{status:409});
const image='/assets/pubg-mobile-uc-id.webp';
const comparison=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export async function readPubgCatalog(catalog,categoryId){
 const found=new Map();
 let total,last;
 for(let page=1;;page++){
  const data=await catalog({gameId:4,categoryId,page});
  if(data.error||data.connection?.lastStatus!=='confirmed'||!data.meta||data.meta.page!==page||
   !Number.isInteger(data.meta.lastPage)||data.meta.lastPage<1||data.meta.lastPage>10||
   !Number.isInteger(data.meta.total)||page>1&&(data.meta.total!==total||data.meta.lastPage!==last))throw problem('Epinby kataloqu tam təsdiqlənmədi.');
  ({total,lastPage:last}=data.meta);
  for(const row of data.products){
   if(row.gameId!==4||row.categoryId!==categoryId||found.has(row.id))throw problem('Epinby kataloqunun kateqoriyası və ya SKU-su uyğun deyil.');
   found.set(row.id,row);
  }
  if(page===last)break;
 }
 if(found.size!==total)throw problem('Epinby kataloqu tam yüklənmədi.');
 return found;
}

const supplierFor=row=>epinbyProduct({provider:'epinby',productId:row.id,type:row.type,gameId:row.gameId,categoryId:row.categoryId,fields:row.fields});
const available=row=>['FINITE','INFINITE','UNLIMITED'].includes(row?.stockStatus)&&(row.stockStatus!=='FINITE'||row.stockCount>0);
export function auditPubgPrime(products,live){
 const prime=products.find(p=>p.id==='pubg_mobile_prime');
 return (prime?.plans||[]).filter(plan=>plan.active!==false).map(plan=>{
  const contract=epinbyPlan(prime,plan),row=live.get(contract?.productId);
  return {sku:contract?.productId??null,eligible:!!row&&row.active!==false&&available(row)&&comparison(contract,supplierFor(row))};
 });
}

export function buildPubgUc(products,live){
 const voucher=products.find(p=>p.id==='pubg_mobile'&&p.active!==false);
 if(!voucher||products.some(p=>p.id===pubgUcId))throw problem('Voucher və ya yeni məhsulun kataloq vəziyyəti dəyişib.');
 const existing=new Set(products.flatMap(p=>(p.plans||[]).map(plan=>plan.id).concat(p.id)));
 const voucherPrices=new Map();
 for(const plan of voucher.plans||[]){
  const n=Number(/(?:^|\s)(1800|3850|8100)\s+UC\b/i.exec(plan.label||'')?.[1]);
  if(voucherAmounts.has(n)&&plan.active!==false&&plan.supplier?.type==='VOUCHER'&&cents(plan.price)>0)voucherPrices.set(n,cents(plan.price));
 }
 const cheapest=new Array(8101).fill(Infinity);
 cheapest[0]=0;
 const summary=[],plans=[];
 for(const [index,uc] of amounts.entries()){
  const sku=8065+index,row=live.get(sku),id='epinby_'+sku;
  const supplier=row&&supplierFor(row);
  if(existing.has(id)||!supplier||supplier.gameId!==4||supplier.categoryId!==401||supplier.type!=='TOPUP'||
    supplier.fields.length!==1||supplier.fields[0].key!=='player_id'||ucFrom(row.name)!==uc||row.active===false||
    row.currency!=='USD'||!(Number(row.price)>0)||!Number.isFinite(Number(row.price)))throw problem('PUBG UC paketi təsdiqlənmədi: SKU '+sku);
  if(!available(row)&&row.stockStatus!=='OUT_OF_STOCK'&&!(row.stockStatus==='FINITE'&&row.stockCount===0))
   throw problem('PUBG UC paketinin stoku təsdiqlənmədi: SKU '+sku);
  const usd=Number(row.price);
  const minimum=Math.ceil(usd*170*1.06-1e-8);
  const formula=Math.ceil((usd*170*1.10-9-1e-8)/10)*10+9;
  const voucherPrice=voucherPrices.get(uc);
  const base=fixed[index]??(voucherPrice>=minimum?voucherPrice:formula);
  const price=index>=fixed.length&&base>cheapest[uc]?cheapest[uc]-1:base;
  const allowed=price>=minimum&&price<=cheapest[uc];
  const reason=allowed?null:base<minimum?'6% qiymət şərti ödənilmədi.':'Kiçik paketlərin cəmi ilə 6% şərti eyni anda ödənilmir.';
  if(allowed)for(let n=uc;n<cheapest.length;n++)cheapest[n]=Math.min(cheapest[n],cheapest[n-uc]+price);
  const region=String(row.region||'').trim();
  const validity=String(row.description||'').match(/\b(?:valid for|expires in)\s+\d+\s+(?:days?|months?)\b/i)?.[0];
  plans.push({id,label:'PUBG Mobile '+uc+' UC',price:allowed?price/100:'',active:allowed,
   ...(region||validity?{note:[region,validity].filter(Boolean).join(' · ')}:{}),
   packageKind:'topup',supplier});
  summary.push({uc,sku,price:allowed?price/100:null,stock:row.stockStatus,stockCount:row.stockCount,
   supportsPlayerValidation:row.supportsPlayerValidation??null,reason});
 }
 return {product:{id:pubgUcId,title,category:voucher.category,order:voucher.order,currency:'₼',image,
  imageAlt:title+' — oyunçu ID-sinə birbaşa yükləmə',desc:description,seoSlug:'pubg-mobile-uc-id',
  seoTitle:title+' | MirPanel',seoDescription:description,seoH1:title,active:true,seoIndex:true,includeInSitemap:true,
  epinbyGroup:true,formTitle:'Oyunçu ID',plans},summary};
}

export function assertPubgUcPrice(product,accountCurrency,saleCents){
 const cost=Number(product.price);
 if((product.currency||accountCurrency)!=='USD'||!Number.isFinite(cost)||cost<=0||
  !Number.isSafeInteger(saleCents)||saleCents<Math.ceil(cost*170*1.06-1e-8))
  throw Object.assign(problem('PUBG UC qiyməti yenidən yoxlanmalıdır.'),{code:'EPINBY_QUOTE_UNAVAILABLE'});
}
