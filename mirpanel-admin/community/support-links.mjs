import {readFileSync} from 'node:fs';
import {catalogCategoryLinks} from '../product-pages.mjs';
export const supportPages=[
 ['orders','Sifarişlərim','/profil?tab=sifarislerim'],
 ['subscriptions','Abunəliklərim','/profil?tab=abuneliklerim'],
 ['payments','Ödənişlərim','/profil?tab=odenislerim'],
 ['balance','Balansı artır','/balans'],
 ['codes','Kodlarım','/profil?tab=kodlarim'],
 ['profile','Profilim','/profil']
].map(([id,title,href])=>({type:'page',id,title,href}));
export function supportLinkCatalog(catalog){
 return (catalog?.products||[]).filter(p=>p.active!==false&&p.hidden!==true).map(p=>{
  const prices=(p.plans||[]).filter(plan=>plan.active!==false&&Number(plan.price)>0).map(plan=>Number(plan.price));
  const slug=String(p.seoSlug||p.id).replace(/-almaq$/,'').replace(/(^|-)hesab0(?=-|$)/g,'$1hesab').replace(/^\/+|\/+$/g,'');
  return {type:'product',id:p.id,title:p.title,image:p.image||null,price:prices.length?Math.min(...prices):null,href:'/mehsul/'+encodeURIComponent(slug)};
 });
}
// The storefront menu owns these shortcuts. Apps shares the menu footer's
// directory destination because the header control opens a panel.
const menuSource=readFileSync(new URL('../../desktop-category-menu.js',import.meta.url),'utf8');
const shortcutsDeclaration=menuSource.match(/for\(const \[label,href,kind\] of (\[\[.*?\]\])\)/)?.[1]||'';
export const categoryMenuShortcuts=[...shortcutsDeclaration.matchAll(/\['([^']+)','(\/[^']+)','([a-z]+)'\]/g)].map(([,name,href,icon])=>({key:'shortcut:'+icon,name,href,icon}));
const appsName=menuSource.match(/apps=button\('([^']+)'/)?.[1];
const directoryPath=menuSource.match(/const categoryPage='(\/[a-z]+)'/)?.[1];
if(appsName&&directoryPath)categoryMenuShortcuts.push({key:'shortcut:apps',name:appsName,href:directoryPath,icon:'grid'});

export function supportLinkDirectory(catalog){
 const products=supportLinkCatalog(catalog);
 const categories=catalog
  ? [...categoryMenuShortcuts,...catalogCategoryLinks(catalog.products,catalog.categories)]
     .map(({key,name,href,icon})=>({type:'category',id:key,title:name,href,icon}))
  : [];
 return {products,pages:supportPages,categories};
}
const invalidLink=()=>{throw Object.assign(Error('Məhsul və ya səhifə linki düzgün deyil.'),{status:400});};
export function normalizeSupportLinkRefs(input){
 if(input===undefined)return [];
 if(!Array.isArray(input)||input.length>3)invalidLink();
 const seen=new Set();
 return input.map(ref=>{
  if(!ref||Object.keys(ref).some(k=>!['type','id'].includes(k))||!['product','page','category'].includes(ref.type)||typeof ref.id!=='string'||!ref.id||ref.id.length>200)invalidLink();
  const key=ref.type+':'+ref.id;if(seen.has(key))invalidLink();seen.add(key);
  return {type:ref.type,id:ref.id};
 });
}
export function validateSupportLinks(input,catalog){
 const links=normalizeSupportLinkRefs(input),{products,pages,categories}=supportLinkDirectory(catalog);
 const allowed=[...products,...pages,...categories];
 for(const ref of links)if(!allowed.some(x=>x.type===ref.type&&x.id===ref.id))invalidLink();
 return links;
}

export {SUPPORT_CHAT_VERSION} from './public/support-chat-version.js';

// The event stream tells clients to fetch thread changes. Project all message
// batches at the HTTP boundary so history and those changes use the same format.
export async function legacySupportTranscript(response,loadCatalog){
 const fields=['messages','changes'].filter(key=>Array.isArray(response?.[key]));
 if(!fields.some(key=>response[key].some(row=>!row.deleted_at&&row.orderReply?.links?.length)))return response;
 let catalog;
 try{catalog=await loadCatalog?.();}catch{}
 const directory=supportLinkDirectory(catalog);
 const targets=[...directory.products,...directory.pages,...directory.categories];
 return {...response,...Object.fromEntries(fields.map(key=>[key,response[key].map(row=>{
  if(row.deleted_at||!row.orderReply?.links?.length)return row;
  const {links,...quote}=row.orderReply;
  const lines=links.map(ref=>{
   const item=targets.find(item=>item.type===ref.type&&item.id===ref.id);
   return item?item.title+': '+new URL(item.href,'https://mirpanel.com').href:
    catalog?(ref.type==='category'?'Bu kateqoriya hazırda aktiv deyil.':'Bu məhsul hazırda satışda deyil.'):'Link məlumatı alınmadı. Yenidən yoxlayın.';
  });
  return {...row,body:[row.body,...lines].filter(Boolean).join('\n'),orderReply:quote.body?quote:null};
 })]))};
}
