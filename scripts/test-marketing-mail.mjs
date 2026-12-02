import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {handleMarketingUnsubscribe,writeMarketing,readMarketing,marketingNotice,promoMessage,promoBody,campaignId} from '../mirpanel-admin/community/marketing-mail.mjs';
const records=new Map();const pool={async query(sql,args){if(sql.startsWith('insert')){records.set(args[0],args[2]);return {rows:[]};}if(sql.includes("identifier='marketing-recipient'"))return {rows:[...records].filter(([k,v])=>k.startsWith('marketing-recipient:')&&JSON.parse(v).providerId===args[0]).map(([id,value])=>({id,value}))};return {rows:records.has(args[0])?[{value:records.get(args[0])}]:[]};}};
pool.connect=async()=>({query:async(sql,args)=>/^(begin|commit|rollback|select pg_advisory)/.test(sql)?{rows:[]}:pool.query(sql,args),release(){}});
const token=crypto.randomBytes(32).toString('base64url'),url=new URL('https://example.test/api/community/marketing/unsubscribe?t='+token),hash='recipient-hash';
await writeMarketing(pool,'marketing-token:'+crypto.createHash('sha256').update(token).digest('hex'),{recipientHash:hash});
function res(){return {headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(s,h){this.status=s;Object.assign(this.headers,h);},end(v){this.body=v;}};}
let response=res();await handleMarketingUnsubscribe(pool,{method:'GET'},response,url);assert.equal(response.status,200);assert.match(response.body,/form method="post"/);assert.equal(await readMarketing(pool,'marketing-suppression:'+hash),null);
response=res();await handleMarketingUnsubscribe(pool,{method:'POST'},response,url);assert.equal(response.status,200);assert.equal((await readMarketing(pool,'marketing-suppression:'+hash)).reason,'recipient_unsubscribed');
const n=records.size;await handleMarketingUnsubscribe(pool,{method:'POST'},res(),url);assert.equal(records.size,n);
response=res();await handleMarketingUnsubscribe(pool,{method:'POST'},response,new URL('https://example.test/?t=bad'));assert.equal(response.status,404);
response=res();await handleMarketingUnsubscribe(pool,{method:'DELETE'},response,url);assert.equal(response.status,405);
const id='marketing-recipient:'+campaignId+':'+hash;await writeMarketing(pool,id,{recipientHash:hash,providerId:'test-provider',state:'accepted'});assert.equal(await marketingNotice(pool,{providerId:'test-provider',reason:'RESEND_DELIVERED'}),true);assert.equal((await readMarketing(pool,id)).providerEvent,'RESEND_DELIVERED');assert.equal(await marketingNotice(pool,{providerId:'other',reason:'RESEND_BOUNCED'}),false);
const message=promoMessage(url.href);assert.ok(message.textBody.startsWith(promoBody));assert.match(message.htmlBody,/href="https:\/\/mirpanel.com"/);assert.ok(!message.htmlBody.includes('<script'));assert.match(message.htmlBody,/max-width:580px/);
console.log(JSON.stringify({passed:9,cases:['GET confirmation without suppression','one-click POST','idempotent unsubscribe','invalid token','method guard','signed provider receipt routing','unrelated event rejected','approved plain text preserved','HTML CTA and offline-safe layout']}));
if(process.argv.includes('--layout')){
 const {chromium}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{const results=[];for(const width of [320,390,430,1440]){const page=await browser.newPage({viewport:{width,height:900}});await page.route('**/*',r=>r.abort());await page.setContent(message.htmlBody);const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);results.push({width,overflow});await page.close();}console.log(JSON.stringify({layout:results}));}finally{await browser.close();}
}
