// Every short customer URL either is a served page or 301s to a real one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {accountSlugs} from '../mirpanel-admin/community/public/profile-shell.js';
const rules=new Map(fs.readFileSync('_redirects','utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map(l=>l.trim().split(/\s+/)).map(([from,to,code])=>[from,{to,code:Number(code)}]));
const src=fs.readFileSync('functions/_owner-community.js','utf8');
const proxied=JSON.parse(src.match(/const pagePaths=(\[[^\]]*\])/)[1].replace(/'/g,'"'));
const served=path=>proxied.includes(path)||fs.existsSync('.'+path+'.html')||fs.existsSync('functions'+path+'.js');
const tabs=new Set(Object.values(accountSlugs));
const result={};
for(const path of ['/odenislerim','/odenis','/sifarislerim','/abuneliklerim','/kodlarim','/balans','/profil','/xerclerim','/tokenlerim','/giris','/qeydiyyat','/sebet']){
 const rule=rules.get(path);
 if(rule){
  assert.equal(rule.code,301,path);
  const target=new URL(rule.to,'https://mirpanel.com');
  assert.ok(served(target.pathname),path+' → served page');
  if(target.pathname==='/profil')assert.ok(tabs.has(target.searchParams.get('tab')),path+' → real tab');
  if(target.pathname==='/hesab')assert.ok(['login','signup'].includes(target.searchParams.get('mode')));
  assert.equal(rules.get(path+'/')?.to,rule.to,path+'/ also redirects');
  result[path]='301 '+rule.to;
 }else{assert.ok(served(path),path+' served directly');result[path]='200';}
}
console.log(JSON.stringify(result));
console.log('PASS: all 12 short URLs resolve (200 or 301 to an existing page / real profile tab)');
// Admin publish regenerates _redirects: the generator must keep the same rules.
const {generateRedirects}=await import('../mirpanel-admin/product-pages.mjs');
const generated=generateRedirects([],{},{});
for(const [from,{to}] of rules)if(/^\/(?:odenislerim|abuneliklerim|kodlarim|xerclerim|tokenlerim|profilim|giris|qeydiyyat)\/?$/.test(from))assert.ok(generated.includes(`${from} ${to} 301`),'generator keeps '+from);
console.log('PASS: admin publish keeps short URL redirects');
