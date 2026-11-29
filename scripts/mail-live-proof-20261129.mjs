import fs from 'node:fs';import assert from 'node:assert/strict';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {existingAdminCredentials} from './support-authorized-access.mjs';
const host='https://mirpanel-frankfurt.onrender.com',out='../../outputs/mail-audit-20261129';fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),c=await browser.newContext({viewport:{width:1440,height:1000}}),proof={at:new Date().toISOString(),realFinancialWrites:0,realMailRetries:0,checks:[]};
try{
 assert((await c.request.post(host+'/api/login',{data:await existingAdminCredentials()})).ok());
 const api=async()=>{const r=await c.request.get(host+'/api/admin/community/mail-monitor');if(!r.ok())throw Error('MAIL_MONITOR_HTTP_'+r.status());return r.json();};
 let d;for(let i=0;i<10;i++){try{d=await api();break;}catch(e){if(i===9)throw e;console.log('Waiting for bounded community startup');await new Promise(r=>setTimeout(r,10000));}}
 proof.initial={totals:d.totals,pause:d.pause,worker:d.worker};assert(d.worker.started);proof.checks.push('owner monitor and worker active');
 await new Promise(r=>setTimeout(r,11000));const second=await api();proof.secondWorker=second.worker;assert(second.worker.lastSuccessAt&&(!d.worker.lastSuccessAt||Date.parse(second.worker.lastSuccessAt)>Date.parse(d.worker.lastSuccessAt)));proof.checks.push('worker completed another polling cycle');
 for(const file of ['admin-shop.js','mail-monitor-admin.js']){const r=await c.request.get(host+'/'+file);assert(r.ok());assert.equal((await r.text()).replaceAll('\r',''),fs.readFileSync('mirpanel-admin/public/'+file,'utf8').replaceAll('\r',''));}proof.checks.push('live admin files match');
 const anon=await browser.newContext();proof.anonymousStatus=(await anon.request.get(host+'/api/admin/community/mail-monitor')).status();assert([401,403].includes(proof.anonymousStatus));await anon.close();proof.checks.push('anonymous monitor access rejected');
 const p=await c.newPage();await p.route('**/api/**',r=>r.request().method()==='POST'?r.abort():r.continue());await p.goto(host+'/admin.html#communityShop',{waitUntil:'domcontentloaded'});await p.locator('.mailMonitor summary').click({timeout:30000});await p.locator('.mailMonitor').getByText(/Növbədə:/).waitFor();proof.checks.push('actual authenticated admin monitor visible');
 await p.locator('.mailMonitor').screenshot({path:out+'/live-monitor-desktop.png'});proof.screenshot='live-monitor-desktop.png';
 const health=await c.request.get(host+'/__deployment/health');proof.liveCommit=(await health.json()).commit;proof.completed=true;
}catch(e){proof.completed=false;proof.error=e.message.split('\n')[0];process.exitCode=1;}finally{await c.request.post(host+'/api/logout',{data:{}}).catch(()=>{});fs.writeFileSync(out+'/live-proof.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof,null,2));await browser.close();}
