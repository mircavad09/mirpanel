// Authorized catalog reads only. No supplier order endpoint, wallet mutation or catalog publication.
import fs from 'node:fs';import assert from 'node:assert/strict';import {existingAdminCredentials} from './support-authorized-access.mjs';import {epinbyPlan} from '../epinby-product.mjs';
import {request} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const base='https://mirpanel-frankfurt.onrender.com',a=await request.newContext({baseURL:base}),out={groups:[],products:[],businessWrites:0};let session;
try{
 assert.equal((await a.post('/api/login',{data:await existingAdminCredentials()})).status(),200);session=await(await a.get('/api/session')).json();
 const r=await a.get('/api/admin/state');assert.equal(r.status(),200);const raw=await r.json(),data=raw.data||raw.state||raw;assert(Array.isArray(data.products));
 const bindings=data.products.flatMap(p=>p.plans.map(plan=>({product:p.id,plan:plan.id,s:epinbyPlan(p,plan)}))).filter(x=>x.s),groups=new Map();
 for(const b of bindings){if(b.s.type==='TELEGRAM_STARS')continue;const key=JSON.stringify([b.s.gameId,b.s.categoryId]);if(!groups.has(key))groups.set(key,b.s);}
 const found=new Map();for(const s of groups.values()){
  const products=[];let pages=1;for(let page=1;page<=pages;page++){const response=await a.get('/api/admin/api-integrations?view=epinby-catalog&gameId='+s.gameId+'&categoryId='+s.categoryId+'&page='+page,{timeout:60000});assert.equal(response.status(),200);const d=await response.json();assert(!d.error);pages=d.meta.lastPage||1;products.push(...d.products);await new Promise(r=>setTimeout(r,600));}
  out.groups.push({game:s.gameId,category:s.categoryId,products:products.length,pages});for(const p of products)found.set(p.id,p);
 }
 for(const p of data.products){const linked=p.plans.filter(plan=>epinbyPlan(p,plan));if(!linked.length)continue;out.products.push({product:p.id,plans:linked.map(plan=>{const s=epinbyPlan(p,plan),live=found.get(s.productId);return {plan:plan.id,sku:s.productId,type:s.type,game:s.gameId,category:s.categoryId,found:!!live,identityMatch:!!live&&live.type===s.type&&live.gameId===s.gameId&&live.categoryId===s.categoryId,catalogCurrency:live?.currency??null,pricePresent:live?.price!=null};})});}
 fs.mkdirSync('outputs/epinby-package',{recursive:true});fs.writeFileSync('outputs/epinby-package/live-mapping-audit.json',JSON.stringify(out,null,2));console.log(JSON.stringify(out));
}finally{if(session)await a.post('/api/logout',{headers:{Origin:base,'X-CSRF-Token':session.csrfToken},data:{}}).catch(()=>{});await a.dispose();}
