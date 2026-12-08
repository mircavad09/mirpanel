import {createHash} from 'node:crypto';
import {productSeoSlug} from './product-pages.mjs';
const hash=value=>createHash('sha256').update(String(value)).digest('hex').slice(0,24);
const active=x=>x?.active!==false&&x?.published!==false&&x?.status!=='draft';
const text=value=>String(value??'').trim().slice(0,500);
function announcement(data){
 const home=data?.cms?.homepage,a=home?.announcement;
 return a?.enabled&&home?.sections?.announcement!==false?text(a.text):'';
}
export function publicationNews(previous,next,existing=[],at=new Date().toISOString()){
 const prior=new Set((previous.products||[]).filter(active).map(p=>p.id));
 const current=new Map((next.products||[]).filter(active).flatMap(p=>{
  const slug=productSeoSlug(p)||String(p.id||'');return /^[a-z0-9-]+$/.test(slug)&&text(p.title)?[[p.id,{title:text(p.title),href:'/mehsul/'+slug}]]:[];
 }));
 const banner=announcement(next);
 const list=(Array.isArray(existing)?existing:[]).flatMap(x=>{
  if(x.kind==='announcement')return banner&&x.detail===banner?[x]:[];
  const p=current.get(x.productId);return p?[{...x,href:p.href,text:'Yeni məhsul: '+p.title}]:[];
 });
 for(const [id,p] of current)if(!prior.has(id))list.unshift({id:hash('product:'+id+':'+at),kind:'product',productId:id,text:'Yeni məhsul: '+p.title,href:p.href,createdAt:at});
 if(banner&&banner!==announcement(previous))list.unshift({id:hash('announcement:'+banner+':'+at),kind:'announcement',text:'Yeni elan',detail:banner,href:'/#mirpanel-announcement',createdAt:at});
 return [...new Map(list.map(x=>[x.id,x])).values()].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,40);
}
