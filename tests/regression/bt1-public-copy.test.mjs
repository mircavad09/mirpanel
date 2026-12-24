import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {productCustomerContent} from '../../product-seo-content.mjs';

const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
const products={youtube:'youtube-premium',chatgpt:'chatgpt-plus',surfshark:'surfshark-vpn',free_fire:'free-fire',telegram_premium:'telegram-premium'};
const price=/<strong>[^<]+<\/strong>\s*—\s*[\d,.]+\s*₼/;
test('BT-1: supported hours on contact, terms, about and machine-readable pages',()=>{
 for(const file of ['elaqe','haqqimizda','sertler','llms.txt']){
  assert.doesNotMatch(read(file),/11:00\s*(?:[–—-]|&ndash;)\s*(?:00:00|01:00)/,file);
  assert.match(read(file),/10:00–00:00/,file);
 }
});
test('BT-1: package descriptions never repeat stale prices in the page, fallback or regenerated content',()=>{
 const app=read('app.js');
 for(const [id,slug] of Object.entries(products)){
  const page=read('mehsul/'+slug+'.page');
  const panels=[...page.matchAll(/<article id="product-panel-(?:about|rules)"[\s\S]*?<\/article>/g)];
  assert.equal(panels.length,2,slug);
  const fallback=app.match(new RegExp('^  "'+id+'": \\{\\r?\\n(.*)\\r?\\n(.*)','m'));
  assert.ok(fallback,id);
  const generated=productCustomerContent({id,name:slug,plans:[{name:'1 ay',price:1.23}]});
  for(const text of [...panels.map(p=>p[0]),...fallback.slice(1),generated.aboutHtml,generated.rulesHtml]){
   assert.match(text,/<strong>[^<]+<\/strong>/,id);
   assert.ok(!price.test(text),id+' repeats a price');
  }
  assert.match(page,/class="pp-new-price">[\d,.]+\s*₼/);
 }
});
