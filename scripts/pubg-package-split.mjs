import assert from 'node:assert/strict';
import {epinbyProduct} from '../epinby-product.mjs';

// Verified against the authenticated Epinby catalogue on 2026-12-02.
// These are identities, not name/substring matches. Missing offers are not substituted.
export const pubgGroups = [
 {id:'pubg_mobile_prime',title:'PUBG Mobile Prime',skus:[8052,888,890,891,889,892,894,895,893]},
 {id:'pubg_mobile_elite_pass',title:'PUBG Mobile Elite Pass',skus:[884,883,885,899,897,898]}
];
export function splitPubgPackages(existing,providerProducts){
 const products=structuredClone(existing),uc=products.find(p=>p.id==='pubg_mobile');
 if(!uc)throw Error('Mövcud PUBG UC məhsulu tapılmadı.');
 const report=[];
 for(const group of pubgGroups){
  let target=products.find(p=>p.id===group.id);
  if(!target){
   const rules='Seçilən paketin adı və oyun hesabınızın User ID məlumatını yoxlayın. Yalnız tələb olunan player_id göndərilir; e-poçt və şifrə tələb olunmur. Təchizatçı regionu ayrıca bildirmədiyi üçün region uyğunluğunu satışdan əvvəl dəqiqləşdirin. Ödəniş serverdə təsdiqləndikdən sonra Epinby nəticəsi yoxlanılır. Sorğunun qəbulu tamamlanmış təhvil sayılmır. Təhvil müddətinə dair təsdiqlənməmiş vəd verilmir.';
   const desc=group.id==='pubg_mobile_prime'?'PUBG Mobile hesabına Prime və Prime Plus paketlərinin ID ilə təqdim edilməsi. Müddət seçilmiş paketin faktiki adında göstərilir.':'PUBG Mobile Elite Pass və ayrıca həftəlik təkliflər. Level aralığı və təklifin adı seçilmiş paketdə göstərilir; həftəlik təkliflər aylıq abunəlik deyil.';
   target={id:group.id,_stableId:group.id,title:group.title,category:uc.category,active:true,order:Math.max(0,...products.map(p=>Number(p.order)||0))+1,epinbyGroup:true,currency:uc.currency,image:uc.image,imageAlt:group.title,banner:{enabled:false,desktopImage:uc.image,mobileImage:uc.image,alt:group.title},bestSeller:false,soldOut:false,stock:null,stockEnabled:false,flow:'whatsapp',orderFlow:'form_confirm_whatsapp',formFields:[],desc,longDescription:desc,usageRules:rules,deliveryText:'',availabilityText:'',orderGuide:{information:rules,tracks:{}},confirmationModal:{enabled:true,title:'Paket və User ID-ni yoxlayın',description:rules,confirmText:'Oxudum və təsdiqləyirəm',cancelText:'Geri',footerText:'',helpLink:{enabled:false,label:'',url:''}},seoSlug:group.id.replaceAll('_','-'),seoTitle:group.title+' paketləri | MirPanel',seoDescription:desc,seoIndex:true,includeInSitemap:true,seoUpdatedAt:'2026-12-02T00:00:00.000Z',plans:[]};
   products.push(target);
  }
  for(const sku of group.skus){
   const live=providerProducts.filter(p=>Number(p.id)===sku);
   if(live.length!==1)throw Error('Epinby SKU təsdiqlənmədi: '+sku);
   const c=live[0],supplier=epinbyProduct({provider:'epinby',productId:sku,gameId:c.gameId??c.game_id,categoryId:c.categoryId??c.category_id,type:c.type,fields:c.fields},'epinby_'+sku);
   if(!supplier||supplier.gameId!==4||supplier.categoryId!==32||supplier.type!=='TOPUP')throw Error('SKU müqaviləsi dəyişib: '+sku);
   const owners=products.flatMap(p=>(p.plans||[]).filter(plan=>Number(plan.supplier?.productId)===sku).map(plan=>({p,plan})));
   if(owners.length>1)throw Error('Təkrar SKU: '+sku);
   if(owners.length){
    const {p,plan}=owners[0];
    if(![uc.id,target.id].includes(p.id))throw Error('SKU başqa məhsula bağlıdır: '+sku);
    assert.deepEqual(epinbyProduct(plan.supplier,plan.id),supplier,'Saxlanmış SKU sahələri cari Epinby ilə uyğun deyil: '+sku);
    if(p.id===uc.id){uc.plans=uc.plans.filter(x=>x!==plan);target.plans.push(plan);}
   }else{
    target.plans.push({id:'epinby_'+sku,pricingId:'epinby-draft-'+sku,label:c.name+' · PUBG AUTO TOPUP · ID-yə yükləmə',price:'',active:false,packageKind:'topup',stockVisibility:'hide',supplier,formFields:supplier.fields,orderGuide:{information:target.usageRules,tracks:{}}});
   }
   report.push({productId:target.id,product:target.title,sku,name:c.name,region:c.region||null,gameId:4,categoryId:32,fields:supplier.fields});
  }
 }
 return {products,report};
}
