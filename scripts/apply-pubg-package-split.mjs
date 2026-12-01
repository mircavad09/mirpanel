import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {extractAdminState} from '../mirpanel-admin/core.mjs';
import {splitPubgPackages} from './pubg-package-split.mjs';
import {generateProductPageFiles,generateProductListingPageFiles,generateSitemap,generateRedirects,patchHomeCatalog} from '../mirpanel-admin/product-pages.mjs';
const audit=JSON.parse(fs.readFileSync(process.argv[2]||'../../outputs/pubg-split-20261202/audit.json','utf8'));
const source=process.argv.includes('--baseline-head')?execFileSync('git',['show','HEAD:app.js'],{encoding:'utf8',maxBuffer:20e6}):fs.readFileSync('app.js','utf8'),before=extractAdminState(source);
// Mechanical local catalogue rewrite; parse and round-trip with the canonical reader.
// Only the DATA object changes, not runtime code or other admin content/drafts.
const match=/^const\s+DATA\s*=\s*/m.exec(source);if(!match)throw Error('Catalogue declaration missing');
const start=match.index+match[0].length;let depth=0,quoted=false,escaped=false,end=-1;
for(let i=start;i<source.length;i++){const c=source[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}else if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&!--depth){end=i+1;break;}}
if(end<0)throw Error('Invalid catalogue boundary');
const raw=JSON.parse(source.slice(start,end));
const result=splitPubgPackages(raw.products,audit.groups.flatMap(g=>g.products));raw.products=result.products;
const next=source.slice(0,start)+JSON.stringify(raw,null,2)+source.slice(end);
const after=extractAdminState(next);if(after.products.length!==before.products.length+2&&!before.products.some(p=>p.id==='pubg_mobile_prime'))throw Error('Unexpected product count');
fs.writeFileSync('app.js',next);
const ids=new Set(['pubg_mobile','pubg_mobile_prime','pubg_mobile_elite_pass']);
for(const [file,html]of generateProductPageFiles(after.products,after.siteSections,after.cms,after.content)){if([...ids].some(id=>file==='mehsul/'+after.products.find(p=>p.id===id).seoSlug+'.page'))fs.writeFileSync(file,html);}
for(const [file,html]of generateProductListingPageFiles(after.products,after.siteSections,after.cms,after.categories))fs.writeFileSync(file,html);
fs.writeFileSync('index.html',patchHomeCatalog(fs.readFileSync('index.html','utf8'),after.products,after.categories));
fs.writeFileSync('sitemap.xml',generateSitemap(after.products,after.siteSections,new Date(),after.cms));
fs.writeFileSync('_redirects',generateRedirects(after.products,after.siteSections));
console.log(JSON.stringify({products:after.products.length,plans:after.products.reduce((n,p)=>n+p.plans.length,0),moved:result.report.length,realBusinessWrites:0}));
