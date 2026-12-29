// SV-1 guard: helper processes for receipts and pictures share one limit; a burst waits and everyone is answered.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createReceiptFileValidator} from '../../mirpanel-admin/receipt-file-safety.mjs';
import {normalizeBankBackground} from '../../mirpanel-admin/bank-backgrounds.mjs';

test('12 receipts and 6 pictures at once: never more processes than the limit, no request refused',async()=>{
 const sharp=createRequire(new URL('../../receipt-worker/package.json',import.meta.url))('sharp');
 const picture=await sharp({create:{width:600,height:350,channels:3,background:'#163352'}}).png().toBuffer();
 const dir=mkdtempSync(join(tmpdir(),'sv1-child-')),log=join(dir,'log').replaceAll('\\','/'),job=join(dir,'job.mjs');
 writeFileSync(log,'');
 // Answers like the real job after 120 ms and writes when it started and ended.
 writeFileSync(job,`import {appendFileSync} from 'node:fs';const at=Date.now();let s='';for await(const c of process.stdin)s+=c;const n=Buffer.from(JSON.parse(s).base64,'base64').length;await new Promise(r=>setTimeout(r,120));appendFileSync(${JSON.stringify(log)},at+' '+Date.now()+'\\n');process.stdout.write(JSON.stringify({ok:true,safetyVersion:2,canonicalSize:n}));`);
 const {childStats,CHILD_LIMIT}=await import('../../mirpanel-admin/child-queue.mjs').catch(()=>({childStats:()=>({alive:NaN}),CHILD_LIMIT:1}));
 let peak=0;const watch=setInterval(()=>{peak=Math.max(peak,childStats().alive);},5);
 try{
  const validate=createReceiptFileValidator({job}),order=[];
  const pictures=Array.from({length:6},()=>normalizeBankBackground(picture,'image/png').then(v=>{order.push('picture');return v;}));
  const receipts=Array.from({length:12},()=>validate({mimeType:'image/png',buffer:Buffer.alloc(400,1)}).then(v=>{order.push('receipt');return v;}));
  const results=await Promise.allSettled([...pictures,...receipts]);
  assert.deepEqual(results.filter(r=>r.status==='rejected').map(r=>r.reason.code||r.reason.message),[],'everyone is answered');
  assert.equal(results.slice(0,6).every(r=>r.value.length>50),true);
  assert.equal(results.slice(6).every(r=>r.value.safetyVersion===2),true);
  assert.ok(peak>=1&&peak<=CHILD_LIMIT,'peak '+peak);
  const runs=readFileSync(log,'utf8').trim().split('\n').map(x=>x.split(' ').map(Number)).sort((a,b)=>a[0]-b[0]);
  assert.equal(runs.length,12);
  for(let i=CHILD_LIMIT;i<runs.length;i++)assert.ok(runs[i][0]>=runs[i-CHILD_LIMIT][1]-5,'receipt processes overlapped');
  // Only the picture already being processed may finish before the receipts of a payment.
  assert.deepEqual(order.slice(CHILD_LIMIT,CHILD_LIMIT+12),Array(12).fill('receipt'));
  assert.deepEqual(childStats(),{running:0,waiting:0,alive:0});
 }finally{clearInterval(watch);rmSync(dir,{recursive:true,force:true});}
});

test('a stuck job gives its turn back and the queue continues',async()=>{
 const {withChildTurn,childStats}=await import('../../mirpanel-admin/child-queue.mjs');
 const dir=mkdtempSync(join(tmpdir(),'sv1-child-')),job=join(dir,'job.mjs');writeFileSync(job,'setInterval(()=>{},1000);');
 try{
  const stuck=createReceiptFileValidator({job,timeoutMs:300})({mimeType:'image/png',buffer:Buffer.alloc(400,1)});
  const next=withChildTurn(async()=>'ok');
  await assert.rejects(stuck,{code:'RECEIPT_SAFETY_TIMEOUT'});
  assert.equal(await next,'ok');
  const hold=withChildTurn(()=>new Promise(r=>setTimeout(r,200)));
  await assert.rejects(withChildTurn(async()=>'late',{waitMs:30}),{status:503});
  await hold;assert.equal(childStats().waiting,0);assert.equal(childStats().running,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
