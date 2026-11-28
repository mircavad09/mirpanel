import {epinbyProduct} from '../epinby-product.mjs';
export const playstationRegions=[
 {id:'playstation_tl',currency:'TL',country:'Türkiyə',categoryId:30,supplierCategory:'PlayStation Turkey (API)',slug:'playstation-kod-tl',image:'uploads/products/playstation-tl.png'},
 {id:'playstation_usd',currency:'USD',country:'ABŞ',categoryId:38,supplierCategory:'PlayStation United States (API)',slug:'playstation-kod-usd',image:'uploads/products/playstation-usd.png'},
 {id:'playstation_gbp',currency:'GBP',country:'Britaniya',categoryId:120,supplierCategory:'PlayStation United Kingdom (API)',slug:'playstation-kod-gbp',image:'uploads/products/playstation-gbp.png'}
];
export function playstationDrafts(existing,manifest){
 if(manifest.complete!==true)throw Error('Complete supplier catalog required');
 const products=structuredClone(existing),report=[];
 for(const def of playstationRegions){
  const candidates=manifest.packages.filter(x=>x.categoryId===def.categoryId);
  if(!candidates.length)throw Error('Missing region '+def.currency);
  const already=products.filter(p=>p.id===def.id||p.seoSlug===def.slug||p.plans?.some(plan=>candidates.some(c=>Number(plan.supplier?.productId)===c.id))||new RegExp('playstation.*'+def.currency,'i').test(p.title||''));
  if(already.length>1)throw Error('Ambiguous existing region '+def.currency);
  if(already.length){report.push({id:def.id,existingId:already[0].id,added:false});continue;}
  const title='PlayStation Kod '+def.currency+' — '+def.country;
  const rules=`Bu, PlayStation Store balans kodudur. Yalnız ${def.country} regionlu PlayStation hesabında istifadə üçündür; hesabınızın ölkəsini alışdan əvvəl yoxlayın. Nominal ${def.currency} ilə göstərilir, satış qiyməti AZN ilə müəyyən edilir. Hesab satışı və PS Plus abunəliyi deyil. Hesab şifrəsi tələb olunmur.`;
  const pending='Qaralama: AZN satış qiyməti təyin edilməyib. Məhsul və bütün nominallar satışa bağlıdır. Avtomatik təhvil üzrə real alış sınağı aparılmayıb; “Anında” vədi verilmir.';
  const plans=candidates.map(c=>{
   if(c.gameId!==8||c.category!==def.supplierCategory||c.type!=='VOUCHER'||c.fields.length)throw Error('Supplier region/type mismatch '+c.id);
   if(!Number.isFinite(c.nominal)||c.nominal<=0||c.nominalCurrency!==def.currency)throw Error('Unproven nominal '+c.id);
   const supplier=epinbyProduct({provider:'epinby',productId:c.id,gameId:8,categoryId:c.categoryId,type:c.type,fields:c.fields},'epinby_'+c.id);
   if(!supplier)throw Error('Unsupported mapping '+c.id);
   return {id:'epinby_'+c.id,pricingId:'playstation-'+c.id,label:c.nominal+' '+def.currency,price:'',active:false,months:1,image:def.image,supplier,formFields:[],orderGuide:{information:rules,tracks:{}}};
  });
  products.push({id:def.id,_stableId:def.id,title,category:'games',order:Math.max(0,...products.map(p=>Number(p.order)||0))+1,active:false,epinbyGroup:true,bestSeller:false,soldOut:false,stock:null,stockEnabled:false,currency:'₼',image:def.image,imageAlt:title+' — PlayStation Store balans kodu',banner:{enabled:false,desktopImage:def.image,mobileImage:def.image,alt:title},desc:`${def.country} regionlu PlayStation hesabı üçün ${def.currency} nominalında PlayStation Store balans kodu. Hesab və PS Plus abunəliyi satılmır.`,longDescription:rules,usageRules:rules,note:pending,deliveryText:'',availabilityText:'',orderFlow:'confirm_then_whatsapp',formFields:[],confirmationModal:{enabled:true,title:'Region və nominalı yoxlayın',description:rules,confirmText:'Oxudum və təsdiqləyirəm',cancelText:'Geri',footerText:'',helpLink:{enabled:true,label:'PlayStation kodunun istifadəsi',url:'https://www.playstation.com/en-gb/support/store/redeem-ps-store-voucher-code/'}},orderGuide:{information:rules,tracks:{}},seoSlug:def.slug,seoTitle:title+' | MirPanel',seoH1:title,seoDescription:rules.slice(0,300),seoIndex:false,includeInSitemap:false,plans});
  report.push({id:def.id,added:true,plans:plans.length,active:false});
 }
 return {products,report};
}
