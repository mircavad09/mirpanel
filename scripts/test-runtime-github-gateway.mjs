import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const source=fs.readFileSync('mirpanel-admin/server.mjs','utf8'),start=source.indexOf('let githubRetryAt'),end=source.indexOf('async function getRepoFile',start);let calls=0,status=401,clock=100000,headers;
const context=vm.createContext({Date:{now:()=>clock},config:{token:'synthetic-only'},AbortSignal,fetch:async(_url,options)=>{calls++;headers=options.headers;return status===304?new Response(null,{status:304}):Response.json(status===200?{sha:'test'}:{message:'Bad credentials'},{status,headers:{etag:'"synthetic-etag"'}});}});
vm.runInContext(source.slice(start,end)+';globalThis.call=github;',context);
await assert.rejects(context.call('/test'),e=>e.status===502&&e.code==='GITHUB_ACCESS_FAILED');assert.equal(calls,1);
for(let i=0;i<20;i++)await assert.rejects(context.call('/test'),e=>e.status===502);assert.equal(calls,1);
clock+=300001;status=200;const r=await context.call('/test',{catalogRead:true,headers:{'If-None-Match':'"previous"'}});assert.equal(r.payload.sha,'test');assert.equal(r.etag,'"synthetic-etag"');assert.equal(headers.Authorization,'Bearer synthetic-only');assert.equal(headers['If-None-Match'],'"previous"');
status=304;assert.equal((await context.call('/test',{catalogRead:true})).notModified,true);
assert.equal(source.includes('catalog:loadCatalog,checkoutCatalog,'),false); // Gateway code stays server-local, not credential output.
console.log(JSON.stringify({checks:28,actualServerGateway:true,github401DoesNotBecomeSession401:true,circuitLimitsCalls:true,etag304:true,secretsPrinted:false}));
