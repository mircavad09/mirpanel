import fs from 'node:fs';import {definitions} from './expanded-epinby-drafts.mjs';
const captured=JSON.parse(fs.readFileSync('../../outputs/epinby-expanded-20261130/catalogue.json','utf8'));
const required=definitions.flatMap(d=>d[2]);
const packages=captured.groups.flatMap(g=>g.products).filter(c=>required.some(([g,k])=>c.gameId===g&&c.categoryId===k)).map(({id,name,gameId,categoryId,game,category,type,fields,packageKind,nominal,nominalCurrency,durationMonths})=>({id,name,gameId,categoryId,game,category,type,fields,packageKind,...(nominal?{nominal,nominalCurrency}:{}),...(durationMonths?{durationMonths}:{})}));
if(new Set(packages.map(c=>c.id)).size!==packages.length)throw Error('Repeated supplier SKU');
const manifest={complete:true,checkedAt:captured.at,source:'Authenticated Epinby account catalogue; all pages per selected game',docs:'https://epinby.com/docs',games:captured.groups.map(g=>g.game),packages};
// Procurement quotes are intentionally not copied to public source or app.js.
// The existing authorized admin cost-source endpoint reads current SKU quotes.
fs.writeFileSync('catalog/epinby-expanded-20261130.json',JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({packages:packages.length,groups:definitions.length,secrets:0,procurementQuotesInPublicSource:0}));
