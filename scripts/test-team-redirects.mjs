// mirpanel.com/team and /team/login go to the admin host, the same way /admin/* does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {onRequest} from '../functions/team/[[path]].js';
import {generateRedirects} from '../mirpanel-admin/product-pages.mjs';

const admin='https://mirpanel-frankfurt.onrender.com';
for(const [path,target] of [['/team','/team'],['/team/','/team'],['/team/login','/team/login'],['/team/login/','/team/login']]){
 const r=onRequest({request:new Request('https://mirpanel.com'+path)});
 assert.equal(r.status,302,path);assert.equal(r.headers.get('Location'),admin+target,path);
}
assert.equal(onRequest({request:new Request('https://mirpanel.com/team/other')}).status,404);
assert.equal(onRequest({request:new Request('https://mirpanel.com/team/login',{method:'POST'})}).status,405);

// _redirects: the generator used on publish and the committed file both carry the lines, before /admin/*.
const lines=['/team '+admin+'/team 302','/team/ '+admin+'/team 302','/team/login '+admin+'/team/login 302'];
for(const text of [generateRedirects([],{}),fs.readFileSync(new URL('../_redirects',import.meta.url),'utf8')]){
 const rows=text.split(/\r?\n/);for(const line of lines)assert.ok(rows.includes(line),line);
 assert.ok(rows.indexOf(lines[2])<rows.indexOf('/admin/* '+admin+'/:splat 302'));
}
console.log('PASS: team redirects');
