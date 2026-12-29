// SV-1 guards: the catalog source is not run again for every request, repeated load does not grow the heap,
// closed live streams leave no timer, and the minute lines contain no personal data.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createServer} from 'node:net';
import {readFileSync} from 'node:fs';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {extractAdminState} from '../../mirpanel-admin/core.mjs';

const freePort=async()=>{const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const {port}=s.address();await new Promise(r=>s.close(r));return port;};

test('one catalog source is evaluated once; every reader gets a separate copy',()=>{
 const source=readFileSync(new URL('../../app.js',import.meta.url),'utf8'),real=vm.runInNewContext;let runs=0;
 vm.runInNewContext=(...a)=>{runs++;return real(...a);};
 try{
  const first=extractAdminState(source),once=runs;assert.ok(once>0);
  const title=first.products[0].title;first.products[0].title='changed';first.products.length=1;
  for(let i=0;i<30;i++){const next=extractAdminState(source);assert.equal(next.products[0].title,title);assert.ok(next.products.length>1);}
  assert.equal(runs,once,'evaluated again');
  const changed=source.replace(JSON.stringify(title).slice(1,-1),'Yeni ad');assert.notEqual(changed,source);
  extractAdminState(changed);assert.ok(runs>once,'a new source is read');
 }finally{vm.runInNewContext=real;}
});

test('repeated panel, support, shop and stream load leaves no growing heap, stream or timer',{skip:process.env.MIRPANEL_SHOP_TEST_PORT?false:'MIRPANEL_SHOP_TEST_PORT not set'},async()=>{
 const inspect=await freePort(),port=await freePort(),old=process.env.NODE_OPTIONS;process.env.MIRPANEL_RUNTIME_ROLE='web';
 // The minute lines are written every 2 seconds here.
 process.env.NODE_OPTIONS='--inspect=127.0.0.1:'+inspect+' --import data:text/javascript,'+encodeURIComponent('const i=globalThis.setInterval;globalThis.setInterval=(f,ms,...a)=>i(f,ms===60000?2000:ms,...a);');
 let h;try{h=await startTeamShell({port,liveCatalog:true});}finally{if(old===undefined)delete process.env.NODE_OPTIONS;else process.env.NODE_OPTIONS=old;}
 let ws;
 try{
  const [target]=await (await fetch('http://127.0.0.1:'+inspect+'/json/list')).json();
  ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no;});
  let n=0;const wait=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){wait.get(m.id)(m.result);wait.delete(m.id);}};
  const cdp=(method,params={})=>new Promise(r=>{const id=++n;wait.set(id,r);ws.send(JSON.stringify({id,method,params}));});
  const value=async expression=>(await cdp('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  await cdp('HeapProfiler.enable');
  const heap=async()=>{await cdp('HeapProfiler.collectGarbage');await cdp('HeapProfiler.collectGarbage');return value('process.memoryUsage().heapUsed/1048576');};
  const timers=async()=>{
   const proto=(await cdp('Runtime.evaluate',{expression:'(()=>{const t=setTimeout(()=>{},1);clearTimeout(t);return Object.getPrototypeOf(t);})()'})).result.objectId;
   const {objects}=await cdp('Runtime.queryObjects',{prototypeObjectId:proto});
   return (await cdp('Runtime.callFunctionOn',{objectId:objects.objectId,functionDeclaration:'function(){return this.filter(t=>!t._destroyed&&t._repeat).length;}',returnByValue:true})).result.value;
  };
  const login=await fetch(h.base+'/api/login',{method:'POST',headers:{origin:h.base,'content-type':'application/json'},body:JSON.stringify(h.ownerLogin)});
  assert.equal(login.status,200);
  const cookie=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),status={};
  const get=async(path,signed=true)=>{const r=await fetch(h.base+path,{headers:signed?{cookie}:{}});await r.arrayBuffer();(status[path.split('?')[0]]??=new Set()).add(r.status);};
  const stream=async path=>{const c=new AbortController(),r=await fetch(h.base+path,{headers:{cookie},signal:c.signal});assert.equal(r.status,200);const reader=r.body.getReader();await reader.read();c.abort();await reader.closed.catch(()=>{});};
  const pages=['/api/payments/storefront','/api/payments/inventory','/api/payments/shop/prices','/'],panel=['/api/session','/api/admin/community/support/summary?after=0','/api/admin/community/support/list?filter=all&page=1','/api/admin/payment-inventory','/api/admin/payment-costs','/admin.js','/api/admin/users/numune-gizli-ad@example.com?q=gizli-soz'];
  const cycle=async times=>{for(let i=0;i<times;i++)await Promise.all([...pages.map(p=>get(p,false)),...panel.map(p=>get(p)),stream('/api/admin/community/support/events'),stream('/api/admin/community/events')]);};
  await cycle(6);await new Promise(r=>setTimeout(r,1500));
  const start=await heap(),timersBefore=await timers(),sizes=[start];
  for(let i=0;i<4;i++){await cycle(8);sizes.push(await heap());}
  await new Promise(r=>setTimeout(r,2500));
  assert.ok(sizes.at(-1)-start<5,'heap after collection, MB: '+sizes.map(x=>x.toFixed(1)).join(' → '));
  assert.ok(await timers()<=timersBefore,'a closed stream left a timer');
  // A line names only the busiest addresses and equal counts are decided by who finished first: ask for this one alone in a quiet window.
  for(let i=0;i<3;i++)await get(panel.at(-1));
  await new Promise(r=>setTimeout(r,2500));
  for(const p of ['/api/payments/storefront','/api/admin/community/support/list','/api/admin/payment-costs'])assert.deepEqual([...status[p]],[200],p);
  const out=h.logs.join('').split('\n'),memory=out.filter(x=>x.startsWith('SERVER_MEMORY ')).map(x=>JSON.parse(x.slice(14))),routes=out.filter(x=>x.startsWith('DATABASE_ROUTES '));
  assert.ok(memory.length>0&&routes.length>0,'minute lines are written');
  assert.deepEqual(Object.keys(memory[0]).filter(k=>['rss','heapUsed','heapTotal','external','arrayBuffers','streams','children'].includes(k)).length,7);
  assert.equal(memory.every(x=>Object.values(x).every(v=>typeof v==='number')),true,'numbers only');
  assert.equal(memory.at(-1).streams,0);
  assert.match(routes.join('\n'),/\/api\/admin\/users\/:x/);
  assert.doesNotMatch(routes.join('\n'),/gizli|@|\?|select |[0-9a-f]{8}-/i);
 }finally{ws?.close();await h.close();}
});

test('the start command leaves room for helper processes',()=>{
 const {scripts}=JSON.parse(readFileSync(new URL('../../mirpanel-admin/package.json',import.meta.url),'utf8'));
 const limit=Number(/--max-old-space-size=(\d+)/.exec(scripts.start)?.[1]);assert.ok(limit>=160&&limit<=256,'heap limit '+limit);
});

test('address templates keep only the server\'s own words',async()=>{
 const {routeTemplate,countRoute,countWait,countFailure,routeSummary}=await import('../../mirpanel-admin/route-stats.mjs');
 for(const [path,expected] of [
  ['/api/payments/my-orders/0b1c2d3e-1111-4222-8333-444455556666/codes?key=gizli','/api/payments/my-orders/:x/codes'],
  ['/api/team/orders/MP-123ABC/numune@example.com','/api/team/orders/:x/:x'],
  ['/api/admin/users/leyla-gizli','/api/admin/users/:x'],['/hesab/leyla','(page)']])assert.equal(routeTemplate(path),expected);
 routeSummary();
 countWait('/slow',900);for(let i=0;i<500;i++)countRoute('/r'+i);countWait('/slow',5000,true);countWait('/fast',3);
 const s=routeSummary();
 assert.ok(s.most.length<=12&&JSON.stringify(s).length<2000);
 assert.deepEqual(s.waited,[['/slow',5900,5000,1]]);
 assert.deepEqual(routeSummary(),{most:[],waited:[]});
 countFailure('/api/payments/my-orders/0b1c2d3e-1111-4222-8333-444455556666?key=gizli',503);countFailure('/api/payments/my-orders/numune@example.com',503);countFailure('/api/stories',500);
 assert.deepEqual(routeSummary().failed,[['/api/payments/my-orders/:x 503',2],['/api/stories 500',1]]);
 assert.deepEqual(routeSummary(),{most:[],waited:[]});
});
