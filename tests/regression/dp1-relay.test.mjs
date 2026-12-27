import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import {createDeploymentRelay} from '../../mirpanel-admin/deployment-relay.mjs';

async function serve(server, run) {
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 try { return await run('http://127.0.0.1:' + server.address().port); }
 finally { await new Promise(resolve => server.close(resolve)); }
}

test('legacy relay sends panel navigation to Frankfurt and preserves signed write bytes', async () => {
 const writes = [];
 const upstream = http.createServer(async (req,res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  writes.push({method:req.method, url:req.url, body:Buffer.concat(chunks).toString(), signature:req.headers['x-signature']});
  res.writeHead(401).end('unauthorized');
 });
 await serve(upstream, target => serve(createDeploymentRelay({target}), async base => {
  for (const page of ['/admin.html?tab=support', '/login.html?next=%2Fteam', '/team?tab=chat']) {
   const reply = await fetch(base+page,{redirect:'manual'});
   assert.ok([302,307,308].includes(reply.status));
   assert.equal(reply.headers.get('location'),target+page);
  }
  const body = '{"text":"ə, ö, ş /\n ikinci sətir"}';
  for (const method of ['POST','PATCH','DELETE']) {
   const url = '/api/team/personal-replies?case=fixture';
   const payload = method==='DELETE'?undefined:body;
   const reply = await fetch(base+url,{method,body:payload});
   assert.equal(reply.status,401);
   assert.deepEqual(writes.at(-1),{method,url,body:payload||'',signature:undefined});
  }
  const callback = '/api/webhooks/epinby?synthetic=1';
  assert.equal((await fetch(base+callback,{method:'POST',body,headers:{'x-signature':'fixture'}})).status,401);
  assert.deepEqual(writes.at(-1),{method:'POST',url:callback,body,signature:'fixture'});
  assert.equal(writes.length,4);
  assert.equal((await (await fetch(base+'/__deployment/health')).json()).workers,false);
 }));
});
