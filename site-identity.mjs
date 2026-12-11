// Public business identity only. No physical-address or partnership claim.
export const siteIdentity = Object.freeze({
 name:'MirPanel',url:'https://mirpanel.com/',phone:'+994515243545',
 displayPhone:'+994 51 524 35 45',whatsapp:'https://wa.me/994515243545',
 market:'Azərbaycan',hours:'Hər gün 11:00–01:00 · Bakı vaxtı'
});
export const contactPageMetadata=Object.freeze({
 title:'Əlaqə | '+siteIdentity.name,h1:'Əlaqə',
 description:'MirPanel sifarişləri və rəqəmsal məhsullar üzrə dəstək: '+siteIdentity.displayPhone+'. '+siteIdentity.hours+'. Sifariş nömrənizi bildirin; şifrə və təsdiq kodunu açıq paylaşmayın.'
});
export function organizationSchema(){
 return {'@type':'Organization','@id':siteIdentity.url+'#organization',name:siteIdentity.name,
  url:siteIdentity.url,logo:siteIdentity.url+'assets/logo.png?v=full-original-20261129',
  areaServed:{'@type':'Country',name:siteIdentity.market},
  contactPoint:{'@type':'ContactPoint',contactType:'customer support',telephone:siteIdentity.phone,
   url:siteIdentity.url+'elaqe',availableLanguage:'az'}};
}
export function withSiteIdentity(html){
 if(!/<\/html>/i.test(html))return html;
 const contact=/rel=["']canonical["'][^>]*href=["']https:\/\/mirpanel\.com\/elaqe["']/i.test(html);
 if(contact){
  // Upgrade only the old generated defaults; preserve the owner's custom copy.
  html=html.replace(/(<title>|content=["'])Əlaqə \| Mirpanel(?=<\/title>|["'])/g,'$1Əlaqə | MirPanel')
   .replace(/Mirpanel ilə WhatsApp üzərindən əlaqə saxlayın\./g,contactPageMetadata.description);
 }
 html=html.replace(/<meta\b[^>]*property=["']og:site_name["'][^>]*>/gi,'').replace(/<\/head>/i,'<meta property="og:site_name" content="MirPanel"></head>');
 html=html.replace(/(src=["'])\/?customer-footer\.js(?:\?[^"']*)?(["'])/g,'$1/customer-footer.js?v=geo-identity-1$2');
 let found=false,contactFound=false;
 let next=html.replace(/<script\b([^>]*type=["']application\/ld\+json["'][^>]*)>([\s\S]*?)<\/script>/gi,(tag,attrs,text)=>{
  try{
   const data=JSON.parse(text);
   const visit=node=>{
    if(!node||typeof node!=='object')return;
    if(node['@type']==='WebSite'&&node['@id']===siteIdentity.url+'#website')Object.assign(node,{name:siteIdentity.name,alternateName:'Mirpanel',url:siteIdentity.url});
    if(node['@type']==='ContactPage')contactFound=true;
    if(node['@type']==='Organization'&&node['@id']===siteIdentity.url+'#organization'){
     Object.assign(node,organizationSchema());found=true;
    }
    Object.values(node).forEach(v=>Array.isArray(v)?v.forEach(visit):visit(v));
   };visit(data);
   return `<script${attrs}>${JSON.stringify(data).replaceAll('<','\\u003c')}</script>`;
  }catch{return tag;}
 });
 if(!found)next=next.replace(/<\/head>/i,`<script type="application/ld+json" data-site-identity>${JSON.stringify({'@context':'https://schema.org',...organizationSchema()})}</script></head>`);
 if(contact&&!contactFound)next=next.replace(/<\/head>/i,`<script type="application/ld+json" data-contact-page>${JSON.stringify({'@context':'https://schema.org','@type':'ContactPage','@id':siteIdentity.url+'elaqe#webpage',url:siteIdentity.url+'elaqe',name:'Əlaqə | '+siteIdentity.name,inLanguage:'az',mainEntity:{'@id':siteIdentity.url+'#organization'}})}</script></head>`);
 return next;
}

// SEO/GEO enrichment applied at the edge to every HTML page. Only facts that are already on
// the page (title, prices, FAQ text, public contact) are used: no ratings, reviews or partner claims.
const stripTags=s=>s.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
const escAttr=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const ld=data=>`<script type="application/ld+json" data-seo-enrichment>${JSON.stringify({'@context':'https://schema.org',...data}).replaceAll('<','\\u003c')}</script>`;
export function pageFaq(html){
 const section=html.match(/<section\b[^>]*class=["'][^"']*product-page-faq[^"']*["'][^>]*>([\s\S]*?)<\/section>/i);if(!section)return [];
 return [...section[1].matchAll(/<details\b[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi)]
  .map(([,q,a])=>({q:stripTags(q),a:stripTags(a)})).filter(x=>x.q&&x.a);
}
function minOfferPrice(html){
 let min=null;for(const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
  try{const visit=n=>{if(!n||typeof n!=='object')return;if(n['@type']==='Offer'&&n.priceCurrency==='AZN'){const p=Number(n.price);if(p>0&&(min===null||p<min))min=p;}Object.values(n).forEach(v=>Array.isArray(v)?v.forEach(visit):visit(v));};visit(JSON.parse(m[1]));}catch{}
 }return min;
}
export function withSeoEnrichment(html){
 if(!/<\/head>/i.test(html))return html;
 const canonical=html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1];
 let head='';
 if(canonical&&/^https:\/\/mirpanel\.com\//.test(canonical)&&!/hreflang=/i.test(html))
  head+=`<link rel="alternate" hreflang="az" href="${escAttr(canonical)}"><link rel="alternate" hreflang="x-default" href="${escAttr(canonical)}">`;
 if(/class=["'][^"']*product-page-document/.test(html)){
  // Default generator titles ("X | Mirpanel") become a descriptive one; owner-written titles are kept.
  const price=minOfferPrice(html);
  html=html.replace(/<title>([^<|]+?) \| Mirpanel<\/title>/,(t,name)=>price?`<title>${name.trim()} almaq Azərbaycanda — qiymət ${price.toFixed(2).replace('.',',')} ₼-dan | MirPanel</title>`:t);
  const faq=pageFaq(html);
  if(faq.length&&!/"FAQPage"/.test(html))head+=ld({'@type':'FAQPage','@id':(canonical||'')+'#faq',mainEntity:faq.map(({q,a})=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))});
 }
 if(canonical===siteIdentity.url){
  if(!/"SearchAction"/.test(html))head+=ld({'@type':'WebSite','@id':siteIdentity.url+'#website-search',name:siteIdentity.name,url:siteIdentity.url,inLanguage:'az',
   potentialAction:{'@type':'SearchAction',target:{'@type':'EntryPoint',urlTemplate:siteIdentity.url+'mehsul?search={search_term_string}'},'query-input':'required name=search_term_string'}});
  if(!/"LocalBusiness"|"OnlineStore"/.test(html))head+=ld({'@type':'LocalBusiness','@id':siteIdentity.url+'#business',name:siteIdentity.name,url:siteIdentity.url,
   image:siteIdentity.url+'assets/logo.png',telephone:siteIdentity.phone,priceRange:'₼',currenciesAccepted:'AZN',
   address:{'@type':'PostalAddress',addressLocality:'Bakı',addressCountry:'AZ'},areaServed:{'@type':'Country',name:siteIdentity.market},
   contactPoint:{'@type':'ContactPoint',contactType:'customer support',telephone:siteIdentity.phone,url:siteIdentity.whatsapp,availableLanguage:'az'},
   openingHoursSpecification:{'@type':'OpeningHoursSpecification',dayOfWeek:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],opens:'11:00',closes:'01:00'},
   parentOrganization:{'@id':siteIdentity.url+'#organization'}});
 }
 return head?html.replace(/<\/head>/i,head+'</head>'):html;
}
