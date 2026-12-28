// PF-1 helpers: the published site (edge middleware, static files) in front of the real server.mjs on a
// throwaway database, with one synthetic customer. No request leaves this computer.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {hashPassword} from '../../mirpanel-admin/node_modules/better-auth/dist/crypto/index.mjs';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {onRequest} from '../../functions/_middleware.js';

export const CUSTOMER={id:'p1',email:'numune@example.com',password:'Test-Pass-123'};
const root=new URL('../../',import.meta.url),site='https://mirpanel.com',serverOrigin='http://127.0.0.1:55464';
const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const backend=/^\/(?:api\/|community-assets\/|(?:profil|hesab|balans|sebet|odenis|qrup)$|odenis\/)/;
export const day=n=>new Date(Date.now()+n*86400000);
export const bakuDay=n=>new Date(Date.now()+n*86400000+14400000).toISOString().slice(0,10);
export async function freePort(){
 const probe=createServer();await new Promise((ok,no)=>probe.once('error',no).listen(0,'127.0.0.1',ok));
 const {port}=probe.address();await new Promise(ok=>probe.close(ok));return port;
}
async function file(path){
 let name=decodeURIComponent(path).replace(/^\/+/,'')||'index.html';
 if(name==='mehsul')name='mehsul.page';if(name==='sifarislerim')name='sifarislerim.html';
 if(/^(?:mehsul|kateqoriya)\/[a-z0-9-]+$/.test(name))name+='.page';
 if(name.includes('..'))return new Response('',{status:404});
 try{return new Response(await readFile(new URL(name,root)),{headers:{'Content-Type':types[extname(name)]||'text/html; charset=utf-8'}});}
 catch{return new Response('Not found',{status:404,headers:{'Content-Type':'text/plain'}});}
}
export async function startFront(base){
 const seen=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,site),chunks=[];for await(const c of req)chunks.push(c);
   const forward=async target=>{
    const headers={};for(const [k,v] of Object.entries(req.headers))if(!['host','connection','content-length','accept-encoding'].includes(k))headers[k]=v;
    if(headers.origin)headers.origin=target.pathname.startsWith('/api/payments/')?site:serverOrigin;
    return fetch(base+target.pathname+target.search,{method:req.method,headers,redirect:'manual',...(chunks.length?{body:Buffer.concat(chunks)}:{})});
   };
   let out;
   if(url.pathname.startsWith('/api/')){seen.push(req.method+' '+url.pathname+url.search);out=await forward(url);}
   else if(backend.test(url.pathname)&&url.pathname.startsWith('/community-assets/'))out=await forward(url);
   else out=await onRequest({request:new Request(site+req.url,{method:req.method,headers:req.headers}),env:{ASSETS:{fetch:x=>file(new URL(x.url||x).pathname)}},
    next:async input=>{const target=input?new URL(input.url||input,url):url;return backend.test(target.pathname)?forward(target):file(target.pathname);}});
   const head={};for(const [k,v] of out.headers)if(!['content-security-policy','content-encoding','transfer-encoding','content-length','set-cookie','connection','keep-alive'].includes(k))head[k]=k==='location'?v.replace(serverOrigin,'').replace(site,'')||'/':v;
   const cookies=out.headers.getSetCookie?.()||[];if(cookies.length)head['set-cookie']=cookies;
   if(!out.headers.get('content-type')?.includes('event-stream')){res.writeHead(out.status,head);res.end(Buffer.from(await out.arrayBuffer()));return;}
   res.writeHead(out.status,head);const reader=out.body.getReader();res.on('close',()=>reader.cancel().catch(()=>{}));
   for(;;){const {done,value}=await reader.read();if(done)break;res.write(value);}res.end();
  }catch(error){if(!res.headersSent)res.writeHead(502);res.end('synthetic front: '+error?.message);}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {origin:'http://127.0.0.1:'+server.address().port,seen,close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
}
export async function addCustomer(pool,{id,email,password,name='Nümunə Müştəri',verified=true,google=false}){
 await pool.query('insert into mirpanel_community."user"(id,name,email,"emailVerified") values($1,$2,$3,$4)',[id,name,email,verified]);
 if(password)await pool.query('insert into mirpanel_community.account(id,"accountId","providerId","userId",password,"updatedAt") values($1,$2,\'credential\',$2,$3,clock_timestamp())',['credential-'+id,id,await hashPassword(password)]);
 if(google)await pool.query('insert into mirpanel_community.account(id,"accountId","providerId","userId","updatedAt") values($1,$1,\'google\',$2,clock_timestamp())',['google-'+id,id]);
}
let code=15000;
// One stored order. `items`: productId, planIndex, title, planName, quantity, unitCents, oldUnitCents, months, delivery:{email,password,message}|null
async function writeOrder({pool,security,method},user,{items,at=new Date(),status='approved',paid=true,source='wallet',cancellation=null,delivered=true,expiresOn=null,refund=0,orderCode}={}){
 const id=randomUUID(),number=orderCode||String(++code),total=items.reduce((n,x)=>n+(x.unitCents??500)*(x.quantity||1),0);
 const lines=items.map((x,i)=>({lineId:'line-'+i,quantity:1,planIndex:0,...x,delivery:undefined,durationMonths:x.months??1,image:x.image||'/assets/logo.png'}));
 const snapshot={cartVersion:2,items:lines,orderConsent:{format:1,acceptedAt:at.toISOString(),policy:{sections:[{title:'Şərtlər',paragraphs:['Sintetik şərt']}]},items:lines.map(x=>({productId:x.productId,warranty:'1 aylıq zəmanət'}))}};
 const first=lines[0],reservation=randomUUID();
 await pool.query(`insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at) values($1,$2,$3,'0',$4,$5,clock_timestamp()+interval '10 minutes')`,[reservation,method,first.productId,total/100,randomUUID()]);
 await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,reservation_id,method_id,plan_id,consent_accepted,created_at,approved_at,service_expires_on)
  values($1,$2,$3,$4,$5,$6,$7,'AZN',$8,$9,$10,$11,'synthetic',$12,'image/png',3,$13,$14,$15,'0',true,$16,$16,$17)`,
  [id,number,lines.length>1?'__cart__':first.productId,lines.length>1?lines.length+' məhsul':first.title,first.planName,first.quantity,total/100,status,source,paid,snapshot,id+'.png','a'.repeat(64),reservation,method,at,expiresOn]);
 if(cancellation)await pool.query('update public.payment_orders set fulfillment_cancellation=$2 where id=$1',[id,cancellation]);
 await pool.query('insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,$2)',[id,user]);
 const deliveries=[];
 if(delivered)for(const [line,x] of items.entries())for(const [n,value] of [].concat(x.delivery||{email:'hesab'+number+'@example.com',password:'Numune-Sifre-1',message:'1. Tətbiqi açın\n2. E-poçt və şifrəni yazın\n3. Hesabın şifrəsini dəyişməyin'}).entries()){
  const delivery=randomUUID();deliveries.push(delivery);
  await pool.query("insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) values($1,$2,$3,$4,$5,'synthetic',$6)",
   [delivery,id,line,value.quantity||1,security.encryptSecret(JSON.stringify({id:delivery,order:id,line,...value})),new Date(at.getTime()+60000+n*1000)]);
 }
 if(refund)await pool.query(`insert into mirpanel_community.wallet_ledger(actor_id,user_id,request_id,cents,before_cents,after_cents,reason,kind) values('owner',$1,$2,$3::bigint,0,$3::bigint,'Sifariş ləğv edildi','purchase_refund')`,[user,id,refund]);
 return {id,code:number,deliveries};
}
// History as it is stored, without the stock and checkout triggers of a live purchase.
export async function addOrder(f,user,order){
 const c=await f.pool.connect();
 try{await c.query('begin');await c.query('set local session_replication_role=replica');const made=await writeOrder({...f,pool:c},user,order);await c.query('commit');return made;}
 catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
// A card transfer to the balance, decided by the operator.
export async function addTopup({pool,method},user,{cents,status='approved',at=new Date(),id=randomUUID(),receipt=null}){
 const c=await pool.connect();
 try{await c.query('begin');await c.query('set local session_replication_role=replica');
  await c.query(`insert into mirpanel_community.wallet_topups(id,user_id,request_id,requested_cents,method_id,receipt,status,approved_cents,created_at,submitted_at,decided_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10)`,
   [id,user,randomUUID(),cents,method,receipt,status,status==='approved'?cents:null,at,status==='reviewing'?null:at]);
  await c.query('commit');return id;}
 catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
// The bank attempt behind a stored order.
export async function addPurchasePayment({pool,method},user,order,{cents,paid=true,via='card',at=new Date()}){
 const id=randomUUID(),c=await pool.connect();
 try{await c.query('begin');await c.query('set local session_replication_role=replica');
  await c.query(`insert into mirpanel_community.shop_checkouts(id,owner_hash,user_id,request_id,mode,method_id,input,total_cents,state,created_at,expires_at) values($1,$2,$3,$4,'card',$5,'{}',$6,'submitted',$7,$7)`,[id,'a'.repeat(64),user,randomUUID(),method,cents,at]);
  await c.query(`insert into mirpanel_community.epoint_purchases(id,order_id,user_id,method,cents,paid_at,state,fee_basis_points,fee_cents,fee_source,created_at) values($1,$2,$3,$4,$5,$6,$7,0,$8,'synthetic',$9)`,[id,order,user,via,cents,paid?at:null,paid?'ready':'awaiting_payment',paid?0:null,at]);
  await c.query('commit');return id;}
 catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
export const browserEngine=async()=>import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT.replace(/^file:\/\/\//,'')).href:'playwright');
// The page an administrator (or, with `staff`, a support worker) opens to look at a customer's
// profile: the real handler and reader, with files and ordinary admin calls from the real server.
export async function startView(site,{staff=false,user=CUSTOMER.id,catalog=async()=>({products:[],categories:[]})}={}){
 const {createCustomerView}=await import('../../mirpanel-admin/customer-view.mjs'),{readCustomerView}=await import('../../mirpanel-admin/community/customer-view-data.mjs');
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));},calls=[];
 const view=createCustomerView({staff,authorize:async()=>'owner',mutation:()=>true,sessionBinding:()=>'synthetic-session',open:async(_,id)=>({name:'Nümunə Müştəri',memberNumber:1035,id}),
  read:(id,path,input)=>readCustomerView(site.pool,id,path,{catalog,security:site.fixture.security,store:{inventorySnapshot:async()=>[]},input,staff}),json});
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://view.invalid');if(url.pathname.includes('customer-view/')||url.pathname.includes('support-view/'))calls.push(req.method+' '+(url.searchParams.get('path')||url.pathname));
   if(await view(req,res))return;
   if(url.pathname==='/api/session')return json(res,200,{csrfToken:'synthetic'});
   const r=await fetch(site.h.base+req.url),body=Buffer.from(await r.arrayBuffer());res.writeHead(r.status,{'Content-Type':r.headers.get('content-type')||'text/plain'});res.end(body);
  }catch(error){json(res,500,{error:error.message});}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const started=await(await fetch(origin+(staff?'/api/community/support-view/start':'/api/admin/community/customer-view'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user})})).json();
 if(!started.url)throw Error('VIEW '+JSON.stringify(started));
 return {origin,url:origin+started.url,calls,api:(path,data)=>fetch(origin+started.url.replace('/isci-baxis/','/api/community/support-view/').replace('/admin/','/api/admin/')+'?'+new URLSearchParams({path}),data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),
  close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
}
export async function openProfile({seed,launch=true}={}){
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const h=await startTeamShell({port:await freePort(),liveCatalog:true,prepare:pool=>addCustomer(pool,CUSTOMER)});
 let front,browser;
 try{
  front=await startFront(h.base);
  const fixture={pool:h.pool,security:h.security,method:h.f.method},data=seed?await seed(fixture,h):{};
  if(launch)browser=await(await browserEngine()).chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
  const errors=[],sessions={};
  const site={h,front,browser,errors,data,fixture,pool:h.pool,
   async context(options={},who=CUSTOMER){
    const c=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce',locale:'az-AZ',timezoneId:'Asia/Baku',...options});
    // The newsletter question appears over any page after a while; it is not part of these checks.
    await c.addInitScript(id=>{try{sessionStorage.setItem('mirpanel.marketing.dismissed:'+id,'1');}catch{}},who?.id||CUSTOMER.id);
    await c.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===front.origin||!u.protocol.startsWith('http')?route.continue():route.abort();});
    // The chat opens itself for a fresh order (its own guards cover that); keep it out of the profile checks.
    await c.route('**/api/community/order-chat*',route=>route.fulfill({json:{accountId:who?.id||CUSTOMER.id,items:[],pending:[],nextPage:null}}));
    c.on('page',page=>{page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/ERR_FAILED/.test(m.text()))errors.push(m.text()+' '+(m.location()?.url||''));});});
    // One sign-in per customer: windows opened together would otherwise meet the real sign-in limit.
    if(who)await c.addCookies(await(sessions[who.id]??=(async()=>{const r=await c.request.post(front.origin+'/api/auth/sign-in/email',{headers:{origin:front.origin},data:{email:who.email,password:who.password}});if(r.status()!==200)throw Error('LOGIN '+r.status()+' '+await r.text());return c.cookies();})()));
    return c;
   },
   async close(){await browser?.close();await front?.close();await h.close();}};
  return site;
 }catch(error){await browser?.close();await front?.close();await h.close();throw error;}
}
// The same requests a browser sends, without a browser.
export async function signedIn(site,who=CUSTOMER){
 const origin=site.front.origin,send=(path,data,cookie='')=>fetch(origin+path,{method:data===undefined?'GET':'POST',headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const r=await send('/api/auth/sign-in/email',{email:who.email,password:who.password});if(r.status!==200)throw Error('LOGIN '+r.status+' '+await r.text());
 const cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
 return async(path,data)=>{const a=await send(path,data,cookie);const text=await a.text();let value=null;try{value=JSON.parse(text);}catch{}return {status:a.status,data:value,text};};
}
