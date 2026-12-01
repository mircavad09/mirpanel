// Explicit catalog identities. Never infer a platform from a product title.
export const gtaPlatforms=Object.freeze([
 {id:'gta6_ps5',label:'PS5',icon:'ps5',related:['playstation_tl','playstation_usd','playstation_gbp']},
 {id:'gta6_xbox',label:'Xbox',icon:'xbox',related:['xbox_turkey','xbox_us']}
]);
export function gtaPlatform(id){return gtaPlatforms.find(p=>p.id===id);}
export function gtaRelated(product,entries){
 const platform=gtaPlatform(product.id);if(!platform)return null;
 return entries.filter(({product:p})=>platform.related.includes(p.id)&&p.active!==false&&p.plans?.some(plan=>plan.active!==false&&Number(plan.price)>0));
}
