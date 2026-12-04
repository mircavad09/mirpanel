import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const live=process.env.MIRPANEL_LIVE_ASSETS==='1';
const out='../../outputs/checkout-bank-first-20261204'+(live?'/live-assets':'');fs.mkdirSync(out,{recursive:true});
if(live)for(const file of ['shop-ui.js','product-payment.js','payment-tile-icon.js','wallet-topup.js']){const r=await fetch('https://mirpanel.com/community-assets/'+file+'?v=bank-first-20261204',{cache:'no-store'});assert(r.ok);assert.equal((await r.text()).replaceAll('\r\n','\n'),fs.readFileSync('mirpanel-admin/community/public/'+file,'utf8').replaceAll('\r\n','\n'),'exact deployed '+file);}
let balance=0,card=true,delay=0,writes=0;
const rows=[{productId:'capcut',planIndex:0,title:'CapCut Pro',planName:'1 ay',quantity:1,unitCents:499,image:'/assets/capcut.png',available:9,warrantyMode:'none',termsVersion:'test'}];
const server=http.createServer(async(req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 const json=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x));};
 if(p==='/api/payments/shop/quote')return json({items:rows,totalCents:499,balanceCents:balance});
 if(!['GET','HEAD','OPTIONS'].includes(req.method)){writes++;res.statusCode=405;return json({});}
 if(p==='/api/community/state')return json({profile:{id:'synthetic',user_id:'synthetic',emailVerified:true}});
 if(p==='/api/payments/epoint/status'){await new Promise(r=>setTimeout(r,delay));return json({purchaseMethods:{card,birbank:true,m10:false,'apple-pay':false,'google-pay':false}});}
 if(p.startsWith('/api/'))return json({});
 if(p==='/odenis'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(`<style>*{box-sizing:border-box}body{margin:0}</style><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/community-assets/shop.css"><main class="shop-page" id="shopApp"></main><script>window.MirpanelCart={apiVersion:7,set(){},clear(){},commitDraft(){},open(){},checkout:()=>${JSON.stringify(rows)},read:()=>${JSON.stringify(rows)},previewRows:()=>${JSON.stringify(rows)}};</script><script type="module" src="/community-assets/shop-ui.js"></script>`);}
 if(live){try{const r=await fetch('https://mirpanel.com'+req.url);res.statusCode=r.status;res.setHeader('Content-Type',r.headers.get('content-type')||'text/plain');return res.end(Buffer.from(await r.arrayBuffer()));}catch{res.statusCode=502;return res.end();}}
 const f=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
 if(f.includes('..')||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',/\.m?js$/.test(f)?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'image/png');res.end(fs.readFileSync(f));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port,results=[];
try{for(const [name,engine]of (live?[['Chrome',chromium]]:[['Chrome',chromium],['Firefox',firefox],['WebKit',webkit]])){
 const b=await engine.launch({headless:true,...(name==='Chrome'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try{for(const width of (live?[390,1440]:[320,390,430,1440])){
  const p=await b.newPage({viewport:{width,height:1000}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  balance=0;card=true;delay=0;await p.goto(base+'/odenis');
  const radio=m=>p.locator('input[name=paymentMode][value="'+m+'"]');
  await radio('card').waitFor({state:'attached',timeout:10000}).catch(async e=>{console.log({errors,body:await p.locator('body').innerText()});throw e;});await p.waitForFunction(()=>document.querySelector('input[value=card]').checked);
  assert.deepEqual(await p.locator('.checkout-primary-methods input').evaluateAll(ns=>ns.map(n=>n.value)),['card','birbank','wallet']);
  assert.equal(await radio('card').evaluate(n=>n.closest('label').querySelector('strong').textContent),'Bank kartı');
  assert.equal(await radio('wallet').evaluate(n=>n.closest('label').querySelector('small').textContent),'0,00 ₼');
  assert.equal(await radio('card').evaluate(n=>n.closest('label').querySelectorAll('svg rect').length),2);
  for(const m of ['birbank','wallet','card']){await radio(m).check();assert(await radio(m).isChecked());}
  await p.waitForTimeout(150);assert(await radio('card').isChecked());
  await p.locator('.checkout-other-toggle').click();for(const m of ['m10','transfer','bank-account'])assert(await radio(m).isDisabled());
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.screenshot({path:out+'/'+name+'-'+width+'.png',fullPage:true});
  // A deliberate customer choice made before the status response wins over the default.
  balance=12345;delay=700;await p.reload();await radio('wallet').check();await radio('card').waitFor({state:'attached'});assert(await radio('wallet').isChecked());
  assert.equal(await radio('wallet').evaluate(n=>n.closest('label').querySelector('small').textContent),'123,45 ₼');
  card=false;delay=0;await p.reload();await radio('card').waitFor({state:'attached'});assert(await radio('card').isDisabled());assert.equal(await p.locator('input[name=paymentMode]:checked').count(),0);
  assert.deepEqual(errors,[]);results.push({browser:name,width,order:true,cardDefault:true,customerChoicePreserved:true,actualBalances:true,disabledPreserved:true,noOverflow:true});await p.close();
 }}finally{await b.close();}
}
assert.equal(writes,0);const topup=fs.readFileSync('mirpanel-admin/community/public/wallet-topup.js','utf8');assert(topup.includes("topupReviewTime='15–20 dəqiqə'"));assert(topup.includes("Təsdiq təxminən '+topupReviewTime+' çəkə bilər"));fs.writeFileSync(out+'/tests.json',JSON.stringify({results,writes},null,2));console.log(JSON.stringify({passed:results.length,writes,results}));
}finally{await new Promise(r=>server.close(r));}
