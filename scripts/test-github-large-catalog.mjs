import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {decodeGithubFile} from '../mirpanel-admin/github-file.mjs';
import {gitBlob,createRuntimeCatalog} from '../mirpanel-admin/runtime-catalog.mjs';
import {extractAdminState,patchAppSource} from '../mirpanel-admin/core.mjs';
let checks=0;const digest=a=>createHash('sha256').update(JSON.stringify(a)).digest('hex');const eq=(a,b)=>{assert.equal(digest(a),digest(b));checks++;};
const source=fs.readFileSync('app.js','utf8');assert(Buffer.byteLength(source)>1048576);
const data=extractAdminState(source),file={type:'file',sha:gitBlob(source),size:Buffer.byteLength(source),encoding:'base64',content:Buffer.from(source).toString('base64')};
const omitted={...file,encoding:'none',content:''};let calls=0;
const read=async path=>{calls++;eq(path,'/repos/owner/repo/git/blobs/'+file.sha);return file;};
const decoded=await decodeGithubFile(omitted,{github:read,repo:'owner/repo'});eq(decoded.source,source);eq(calls,1);eq(extractAdminState(decoded.source),data);
eq((await decodeGithubFile(file)).source,source);
for(const invalid of [null,{}, {...file,type:'dir'}, {...file,size:0}, {...file,size:13e6}, {...file,encoding:'none',content:'<html>failure</html>'}, {...file,encoding:'utf8'}, {...file,content:''}, {...file,content:'!!!!'}, {...file,size:file.size+1}, {...file,sha:'0'.repeat(40)}]){await assert.rejects(decodeGithubFile(invalid,{github:read,repo:'owner/repo'}),e=>e.status===502&&e.code==='GITHUB_FILE_INVALID');checks++;}
await assert.rejects(decodeGithubFile(omitted,{github:async()=>({...file,sha:'0'.repeat(40)}),repo:'owner/repo'}));checks++;
await assert.rejects(decodeGithubFile(omitted,{github:async()=>{throw Object.assign(Error('timeout'),{name:'TimeoutError'});},repo:'owner/repo'}));checks++;
// The exact existing editor writer must preserve every product/plan/price/cost/flag.
const patched=patchAppSource(decoded.source,data);eq(extractAdminState(patched),data);
let persisted={source,sha:file.sha},broken=true;const runtime=createRuntimeCatalog({bootstrap:persisted,extract:extractAdminState,persistence:{load:async()=>persisted,save:async x=>persisted=x},fetchCurrent:async()=>decodeGithubFile(broken?{...file,content:''}:omitted,{github:read,repo:'owner/repo'}),now:()=>100000});
await assert.rejects(runtime.read({fresh:true}));eq((await runtime.read()).sha,file.sha);eq(persisted.source,source);eq(runtime.status().checkoutReady,false);runtime.stop();
console.log(JSON.stringify({checks,products:data.products.length,plans:data.products.reduce((n,p)=>n+p.plans.length,0),roundtripAllFieldsEqual:true,invalidResponsesRejected:true,lastGoodPreserved:true,productionWrites:0}));
