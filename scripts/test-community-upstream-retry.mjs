// Render cold start / deploy simulation for the Pages proxy. No network.
import assert from 'node:assert/strict';
import {proxyCommunity} from '../functions/_owner-community.js';
const original=fetch,logs=[],originalError=console.error;
console.error=(...a)=>logs.push(a);
const req=(path,accept)=>new Request('https://mirpanel.com'+path,{headers:accept?{Accept:accept}:{}});
const renderDown=()=>new Response('<html><body>Service Unavailable</body></html>',{status:503,headers:{'Content-Type':'text/html'}});
try{
 // 1. Two upstream failures, then the real page: retried, page served.
 let calls=0;globalThis.fetch=async()=>++calls<3?renderDown():new Response('<main id="shopApp"></main>',{headers:{'Content-Type':'text/html'}});
 let r=await proxyCommunity({request:req('/odenis','text/html,application/xhtml+xml')});
 assert.equal(r.status,200);assert.equal(calls,3);assert.match(await r.text(),/shopApp/);assert.equal(logs.length,0);
 // Network error once, then success.
 calls=0;globalThis.fetch=async()=>{if(++calls===1)throw new TypeError('fetch failed');return new Response('{"ok":true}',{headers:{'Content-Type':'application/json'}});};
 r=await proxyCommunity({request:req('/api/community/state')});assert.equal(r.status,200);assert.equal(calls,2);
 // 2. Persistent failure, browser navigation: HTML page with a retry button, never raw JSON; logged.
 calls=0;globalThis.fetch=async()=>{calls++;return renderDown();};
 r=await proxyCommunity({request:req('/odenis','text/html,application/xhtml+xml,*/*;q=0.8')});
 assert.equal(r.status,503);assert.match(r.headers.get('Content-Type'),/text\/html/);
 const html=await r.text();assert.match(html,/Yenidən cəhd et/);assert.doesNotMatch(html,/COMMUNITY_UPSTREAM_RESPONSE|"error"/);
 assert.equal(calls,3,'2 retries');
 assert.equal(logs.at(-1)[0],'COMMUNITY_UPSTREAM_RESPONSE');
 const entry=JSON.parse(logs.at(-1)[1]);
 assert.deepEqual([entry.upstream,entry.path,entry.status,entry.attempts],['render:mirpanel-frankfurt','/odenis',503,3]);assert.ok(entry.ms>=1000);
 // 3. API requests still get JSON.
 r=await proxyCommunity({request:req('/api/community/state','application/json')});
 assert.equal(r.status,503);assert.equal((await r.json()).code,'COMMUNITY_UPSTREAM_RESPONSE');
 // 4. POST is never retried (not idempotent).
 calls=0;r=await proxyCommunity({request:new Request('https://mirpanel.com/api/community/state',{method:'POST',body:'{}',headers:{'Content-Type':'application/json',Origin:'https://mirpanel.com'}})});
 assert.equal(calls,1);assert.equal(r.status,503);
 // 5. No query strings or cookies in logs.
 await proxyCommunity({request:new Request('https://mirpanel.com/odenis?token=secret',{headers:{Accept:'text/html',Cookie:'mirpanel_owner.session=secret'}})});
 assert.doesNotMatch(JSON.stringify(logs),/secret/);
 console.log('PASS: retry recovers cold start, HTML page (not JSON) for navigation, JSON for API, POST not retried, safe log');
}finally{globalThis.fetch=original;console.error=originalError;}
