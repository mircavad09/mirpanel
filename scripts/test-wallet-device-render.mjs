// T4: the product / cart payment picker rendered in Chrome for iPhone, iPad, Android and desktop.
// Static files only; /api/payments/epoint/status is answered locally (no Epoint, no real payment).
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const root=path.resolve('mirpanel-admin/community/public');
const page_html=`<!doctype html><meta charset="utf-8"><div id="host"><div class="checkout-primary-methods"><label><input type="radio" name="paymentMode" value="wallet"><strong>MirPanel balansı</strong></label></div></div>
<script type="module">import {productPaymentChoices} from '/product-payment.js';import {walletDeviceSupports} from '/wallet-device.js';
const el=(t,txt,c)=>{const n=document.createElement(t);if(txt)n.textContent=txt;if(c)n.className=c;return n;};
const ctl=new AbortController();await productPaymentChoices({host:document.getElementById('host'),el,select:()=>{},signal:ctl.signal,autoSelect:false});
await new Promise(r=>setTimeout(r,300));
const enabled=[...document.querySelectorAll('input[name=paymentMode]')].filter(i=>!i.disabled).map(i=>i.value);
const topup={};for(const m of ['apple-pay','google-pay','card','birbank'])topup[m]=await walletDeviceSupports(m);
window.result={enabled,topup,hasApplePaySession:'ApplePaySession' in window};</script>`;
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');
 if(u.pathname==='/')return res.writeHead(200,{'content-type':'text/html'}),res.end(page_html);
 if(u.pathname==='/api/payments/epoint/status')return res.writeHead(200,{'content-type':'application/json'}),res.end(JSON.stringify({methods:{},purchaseMethods:{card:true,'apple-pay':true,'google-pay':true,birbank:true,m10:true}}));
 const file=path.join(root,u.pathname);if(!file.startsWith(root)||!fs.existsSync(file))return res.writeHead(404),res.end();
 res.writeHead(200,{'content-type':file.endsWith('.js')?'text/javascript':'application/octet-stream'});fs.createReadStream(file).pipe(res);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const cases=[
 ['iPhone Safari','Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1','iPhone',5,'ios'],
 ['iPhone Chrome','Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1','iPhone',5,'ios'],
 ['iPad desktop mode','Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15','MacIntel',5,'ios'],
 ['Android Chrome','Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36','Linux armv81',5,'android'],
 ['Windows Chrome','Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36','Win32',0,'desktop'],
 ['Mac Safari','Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15','MacIntel',0,'desktop']
];
let checks=0;
try{for(const [name,userAgent,platform,touch,kind] of cases){
 const ctx=await browser.newContext({userAgent});await ctx.addInitScript(([p,t])=>{Object.defineProperty(navigator,'platform',{get:()=>p});Object.defineProperty(navigator,'maxTouchPoints',{get:()=>t});Object.defineProperty(navigator,'userAgentData',{get:()=>undefined});delete window.ApplePaySession;delete window.PaymentRequest;},[platform,touch]);
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/');await page.waitForFunction(()=>window.result,null,{timeout:10000});const r=await page.evaluate(()=>window.result);
 assert.equal(r.hasApplePaySession,false,'no ApplePaySession in the page');
 const has=m=>r.enabled.includes(m);
 assert.equal(has('apple-pay'),kind==='ios',name+' Apple Pay');assert.equal(has('google-pay'),kind==='android',name+' Google Pay');
 for(const m of ['card','birbank','wallet'])assert.ok(has(m),name+' keeps '+m);
 assert.deepEqual(r.topup,{'apple-pay':kind==='ios','google-pay':kind==='android',card:true,birbank:true},name+' top-up');
 assert.deepEqual(errors,[]);checks+=9;console.log('PASS T4 '+name+' → '+r.enabled.join(','));await ctx.close();
}}finally{await browser.close();server.close();}
console.log('test-wallet-device-render PASS',checks);
