export const supportPages=[
 ['orders','Sifarişlərim','/profil?tab=sifarislerim'],
 ['subscriptions','Abunəliklərim','/profil?tab=abuneliklerim'],
 ['payments','Ödənişlərim','/profil?tab=odenislerim'],
 ['balance','Balansı artır','/balans'],
 ['codes','Kodlarım','/profil?tab=kodlarim'],
 ['profile','Profilim','/profil']
].map(([id,title,href])=>({type:'page',id,title,href}));
export function supportLinkCatalog(catalog){
 return (catalog?.products||[]).filter(p=>p.active!==false).map(p=>{
  const prices=(p.plans||[]).filter(plan=>plan.active!==false&&Number(plan.price)>0).map(plan=>Number(plan.price));
  const slug=String(p.seoSlug||p.id).replace(/-almaq$/,'').replace(/(^|-)hesab0(?=-|$)/g,'$1hesab').replace(/^\/+|\/+$/g,'');
  return {type:'product',id:p.id,title:p.title,image:p.image||null,price:prices.length?Math.min(...prices):null,href:'/mehsul/'+encodeURIComponent(slug)};
 });
}
const invalidLink=()=>{throw Object.assign(Error('Məhsul və ya səhifə linki düzgün deyil.'),{status:400});};
export function normalizeSupportLinkRefs(input){
 if(input===undefined)return [];
 if(!Array.isArray(input)||input.length>3)invalidLink();
 const seen=new Set();
 return input.map(ref=>{
  if(!ref||Object.keys(ref).some(k=>!['type','id'].includes(k))||!['product','page'].includes(ref.type)||typeof ref.id!=='string'||!ref.id||ref.id.length>200)invalidLink();
  const key=ref.type+':'+ref.id;if(seen.has(key))invalidLink();seen.add(key);
  return {type:ref.type,id:ref.id};
 });
}
export function validateSupportLinks(input,catalog){
 const links=normalizeSupportLinkRefs(input),allowed=[...supportLinkCatalog(catalog),...supportPages];
 for(const ref of links)if(!allowed.some(x=>x.type===ref.type&&x.id===ref.id))invalidLink();
 return links;
}
