// DS-1 (7.2): every module the desk and the staff page import is really served; one missing file stops the whole page.
import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync} from 'node:fs';
import {proxyCommunity} from '../../functions/_owner-community.js';
import {openPanel} from './hm1-panel.mjs';

test('the staff page and the desk: every imported file answers 200 from the server and through the public site',{timeout:110000},async()=>{
 const p=await openPanel(),direct=globalThis.fetch,upstream='https://mirpanel-frankfurt.onrender.com';
 // The public site's own filter runs unchanged; only its upstream is this server.
 globalThis.fetch=(url,options)=>direct(String(url).replace(upstream,p.h.base),options);
 try{
  const seen=new Set(),walk=async path=>{
   if(seen.has(path))return;seen.add(path);
   const r=await direct(p.h.base+path);assert.equal(r.status,200,path);
   // Anything outside /community-assets/ is a plain file in the root of the public site.
   if(!path.startsWith('/community-assets/')){assert.ok(existsSync(new URL('../..'+path,import.meta.url)),'mirpanel.com'+path);return;}
   const site=await proxyCommunity({request:new Request('https://mirpanel.com'+path)});assert.equal(site.status,200,'mirpanel.com'+path);await site.body?.cancel();
   for(const [,x] of (await r.text()).matchAll(/(?:^|[;\s])import(?:[\s{][^'"();]*from)?\s*\(?['"]([^'"]+\.js[^'"]*)['"]/gm))await walk(new URL(x,p.h.base+path).pathname);
  };
  await walk('/community-assets/support-workspace.js');
  for(const name of ['team-i18n','private-support-staff','support-profile-panel','support-assigned-problem','order-notice-title'])assert.ok(seen.has('/community-assets/'+name+'.js'),name+' is checked');
 }finally{globalThis.fetch=direct;await p.close();}
});
