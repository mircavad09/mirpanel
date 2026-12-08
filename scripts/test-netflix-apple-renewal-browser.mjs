import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';
import {webkit,chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {netflixAppleRenewal as state} from '../mirpanel-admin/community/netflix-apple-renewal.mjs';
const ref='e7c05990-bf26-4ca7-ba23-10f0bbd91ade',source='982641d9-eccd-45d0-b682-1ddade843866';
const row={id:source,title:'Netflix Şəxsi',productId:'netflix',plan:'1 aylıq',days:1,progress:8,expiresOn:'2026-12-09',renewalCents:599,renewUrl:'/mehsul/netflix',options:[{canRenew:true}]};
const bank={state:'submitted',status:'reviewing',purchase_id:ref,method:'apple-pay',bank_request_id:ref,bank_state:'ready',bank_result:'new',order_code:'SYN-102'};
for(const [result,expected] of [[{},'pending'],[{bank_result:'server_error'},'pending'],[{bank_result:'failed'},'retry'],[{bank_result:'error'},'retry'],[{bank_request_id:null},'retry'],[{bank_request_id:null,purchase_id:null},'pending'],[{bank_state:'declined',bank_transaction:'unknown'},'pending'],[{payment_confirmed:true},'paid'],[{bank_result:'failed',bank_paid_at:new Date()},'pending'],[{method:'card'},null]])assert.equal(state('netflix',{...bank,...result}),expected);
assert.equal(state('spotify',bank),null);
let event,syncFailure=false,checks=0,mutations=0;
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://fixture'),url=u.pathname;
 const send=(x,code=200)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(x));};
 if(req.method!=='GET'){mutations++;return send({},405);}
 if(url==='/api/payments/shop/subscriptions'){
  const s=state('netflix',event);return send({subscriptions:[{...row,renewalStatus:s==='paid'?'renewal_waiting':s==='retry'?'failed':'pending',appleRenewalPayment:{id:ref,state:s},...(s==='paid'?{openRenewal:{paid:true,id:ref,orderCode:'SYN-102'}}:{})}]});
 }
 if(url==='/api/payments/epoint/checkout'){assert.equal(u.searchParams.get('ref'),ref);checks++;return send(syncFailure?{verificationUnavailable:true}:{status:state('netflix',event)});}
 if(url.startsWith('/community-assets/')){const f='mirpanel-admin/community/public/'+url.slice(18);if(!f.includes('..')&&fs.existsSync(f)){res.setHeader('Content-Type',f.endsWith('.css')?'text/css':'text/javascript');return res.end(fs.readFileSync(f));}}
 if(url==='/odenis'||u.searchParams.has('order')){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<h1>Təcrid edilmiş davam ekranı</h1>');}
 res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="az"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:14px;background:#101113;color:white;font-family:system-ui"><main id="root"></main><script type="module">
 import {mountSubscriptions} from '/community-assets/account-subscriptions.js';
 const el=(t,a={},...c)=>{const n=document.createElement(t);for(const[k,v]of Object.entries(a))if(v!=null)n.setAttribute(k,v);n.append(...c.filter(x=>x!=null));return n;};
 const button=(s,f)=>{const n=el('button',{type:'button'},s);n.onclick=f;return n;};
 mountSubscriptions({content:document.getElementById('root'),el,button,link:(s,u)=>el('a',{href:u},s),api:u=>fetch(u).then(r=>r.json()),validate:()=>{}});
 </script></html>`);
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port,out=process.argv[2]||'outputs/netflix-applepay';fs.mkdirSync(out,{recursive:true});
try{for(const engine of [webkit,chromium]){
 const isWebKit=engine===webkit,b=await engine.launch(isWebKit?{}:{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await b.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(10000);
  event={...bank};await page.goto(url);let card=page.locator('.subs-card');
  const check=card.getByRole('button',{name:'Vəziyyəti yoxla'});await check.waitFor();assert.equal(await card.getByRole('button',{name:'Yenidən ödə'}).count(),0);
  assert.match(await card.innerText(),/Ödənişin nəticəsi bankdan gözlənilir/);
  await card.screenshot({path:out+'/'+engine.name()+'-bank-gozleyir.png'});
  syncFailure=true;await check.click();await page.getByText('Bank nəticəsini yoxlamaq mümkün olmadı.',{exact:false}).waitFor();assert(await check.isEnabled());
  syncFailure=false;await page.reload();await check.waitFor();
  event={...bank,bank_result:'error'};await check.click();
  const retry=card.getByRole('button',{name:'Yenidən ödə'});await retry.waitFor();await card.screenshot({path:out+'/'+engine.name()+'-yeniden-ode.png'});await retry.click();await page.waitForURL('**/odenis?paymentReturn='+ref);
  event={...bank,bank_request_id:null};await page.goto(url);await retry.waitFor();
  event={...bank,bank_result:'failed'};await page.reload();await retry.waitFor();
  event={...bank};await page.reload();await check.waitFor();
  event={...bank,payment_confirmed:true};const view=card.getByRole('button',{name:'Müraciətə bax'});await view.waitFor();
  assert.match(await card.innerText(),/09.12.2026 · Yenilənəcək/);
  await card.screenshot({path:out+'/'+engine.name()+'-yenilenecek.png'});
  await view.click();await page.waitForURL('**/profil?tab=sifarislerim&order=SYN-102');
  console.log(engine.name()+': provider pending, connection error, reload, cancellation, failure, no request, delayed success, existing renewal link');
 }finally{await b.close();}
}assert.equal(mutations,0);assert(checks>=4);}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
