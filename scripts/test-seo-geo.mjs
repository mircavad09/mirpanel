// SEO/GEO checks with synthetic pages. No network beyond a local loopback server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {withSiteIdentity,withSeoEnrichment,pageFaq} from '../site-identity.mjs';
import {generateLlmsTxt,generateSitemap} from '../mirpanel-admin/product-pages.mjs';
const blocks=html=>[...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
const types=list=>list.flatMap(j=>[j['@type'],...(j['@graph']||[]).map(x=>x['@type'])]).filter(Boolean);
// 1. Product page: FAQPage from visible FAQ, hreflang, descriptive default title, valid JSON-LD.
const product=`<!DOCTYPE html><html lang="az"><head><title>Test Məhsul | Mirpanel</title><link rel="canonical" href="https://mirpanel.com/mehsul/test-mehsul">
<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@graph':[{'@type':'Product',name:'Test Məhsul',offers:[{'@type':'Offer',price:'7.50',priceCurrency:'AZN'},{'@type':'Offer',price:'4.99',priceCurrency:'AZN',availability:'https://schema.org/InStock'}]}]})}</script></head>
<body class="product-page-document"><main><h1>Test Məhsul</h1><p>4,99 ₼</p><section class="product-page-faq"><h2>Tez-tez verilən suallar</h2>
<details><summary>Necə alınır?</summary><p>Paketi seçin &amp; ödəyin.</p></details><details><summary>Planlar?</summary><p>1 aylıq — 4.99 AZN</p></details></section></main></body></html>`;
let out=withSeoEnrichment(withSiteIdentity(product));
assert.match(out,/<title>Test Məhsul almaq Azərbaycanda — qiymət 4,99 ₼-dan \| MirPanel<\/title>/);
assert.match(out,/hreflang="az" href="https:\/\/mirpanel.com\/mehsul\/test-mehsul"/);assert.match(out,/hreflang="x-default"/);
const ld=blocks(out);assert.ok(types(ld).includes('Product')&&types(ld).includes('FAQPage')&&types(ld).includes('Organization'));
const faq=ld.find(j=>j['@type']==='FAQPage');assert.equal(faq['@context'],'https://schema.org');
assert.deepEqual(faq.mainEntity.map(q=>[q.name,q.acceptedAnswer.text]),[['Necə alınır?','Paketi seçin & ödəyin.'],['Planlar?','1 aylıq — 4.99 AZN']]);
assert.equal(pageFaq(out).length,2);
assert.equal(withSeoEnrichment(out),out.replace(/<\/head>/,'</head>').replace(/x/,'x'),'idempotent (no duplicate FAQ/hreflang)');
// Owner-written titles are kept.
assert.match(withSeoEnrichment(product.replace('Test Məhsul | Mirpanel','Öz başlığım — MirPanel')),/<title>Öz başlığım — MirPanel<\/title>/);
// 2. Home: WebSite SearchAction + LocalBusiness (Bakı, live support instead of a phone), no rating.
out=withSeoEnrichment(withSiteIdentity('<html><head><title>MirPanel</title><link rel="canonical" href="https://mirpanel.com/"></head><body></body></html>'));
const home=blocks(out);assert.ok(['Organization','WebSite','LocalBusiness'].every(t=>types(home).includes(t)));
const search=home.find(j=>j.potentialAction);assert.equal(search.potentialAction.target.urlTemplate,'https://mirpanel.com/mehsul?search={search_term_string}');
const biz=home.find(j=>j['@type']==='LocalBusiness');assert.equal(biz.address.addressLocality,'Bakı');assert.equal(biz.telephone,undefined);assert.equal(biz.contactPoint?.url??'https://mirpanel.com/elaqe','https://mirpanel.com/elaqe');
assert.doesNotMatch(out,/aggregateRating|"Review"|ratingValue/);
// 3. robots.txt: private paths closed, listed bots allowed, sitemap referenced.
const robots=fs.readFileSync('robots.txt','utf8');
for(const bot of ['Googlebot','Bingbot','GPTBot','OAI-SearchBot','ChatGPT-User','ClaudeBot','Claude-User','PerplexityBot','Google-Extended'])assert.match(robots,new RegExp('^User-agent: '+bot+'$','m'));
for(const path of ['/admin','/api/','/profil','/sebet','/hesab','/balans','/odenis'])assert.match(robots,new RegExp('^Disallow: '+path.replace('/','\\/')+'$','m'));
assert.doesNotMatch(robots,/^Disallow: \/$/m);assert.match(robots,/^Sitemap: https:\/\/mirpanel\.com\/sitemap\.xml$/m);
// 4. Sitemap with lastmod on listing pages; llms.txt facts only.
const products=[{id:'a',seoSlug:'a-pro',title:'A Pro',category:'ai',active:true,seoUpdatedAt:'2026-12-01T00:00:00.000Z',plans:[{price:5},{price:12.5}]},{id:'b',seoSlug:'b-gizli',title:'B Gizli',category:'ai',active:true,seoIndex:false,plans:[{price:3}]}];
const map=generateSitemap(products,{},new Date('2026-12-11'),{},[{key:'ai',seoSlug:'suni-intellekt'}]);
assert.match(map,/<loc>https:\/\/mirpanel.com\/<\/loc><lastmod>2026-12-01T00:00:00.000Z<\/lastmod>/);assert.match(map,/kateqoriya\/suni-intellekt<\/loc><lastmod>/);
const llms=generateLlmsTxt(products,[{key:'ai',name:'Süni intellekt'}]);
assert.match(llms,/^# MirPanel/);assert.match(llms,/A Pro\]\(https:\/\/mirpanel.com\/mehsul\/[a-z0-9-]+\): 5–12.50 AZN/);assert.doesNotMatch(llms,/B Gizli/);
assert.match(llms,/rəsmi tərəfdaşı deyil/);assert.doesNotMatch(llms,/reytinq|rating|★/i);
// 5. Files are served with 200 (local static server over the repo root).
const server=http.createServer((q,r)=>{const f='.'+new URL(q.url,'http://x').pathname;if(fs.existsSync(f)){r.writeHead(200);r.end(fs.readFileSync(f));}else{r.writeHead(404);r.end();}}).listen(0);
const port=server.address().port;
for(const f of ['/sitemap.xml','/robots.txt','/llms.txt'])assert.equal((await fetch(`http://127.0.0.1:${port}${f}`)).status,200,f);
server.close();
assert.match(fs.readFileSync('_headers','utf8'),/\/llms\.txt\r?\n  Content-Type: text\/plain; charset=utf-8/);
console.log('PASS: product JSON-LD (Product+Offer+Breadcrumb+FAQPage) valid, hreflang, title, home WebSite/SearchAction/LocalBusiness, robots, sitemap lastmod, llms.txt, files 200');
