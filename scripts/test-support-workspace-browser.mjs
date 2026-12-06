import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {hashPassword} from '../mirpanel-admin/node_modules/better-auth/dist/crypto/password.mjs';
import {makePublicAuth} from '../mirpanel-admin/community/public-auth.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {setStaffRole} from '../mirpanel-admin/community/staff-readonly.mjs';
import {workspaceAccess,workspaceRead} from '../mirpanel-admin/community/support-workspace.mjs';
import {supportStaff,supportCustomer} from '../mirpanel-admin/community/private-support.mjs';
import {createCustomerView} from '../mirpanel-admin/customer-view.mjs';
import {readCustomerView} from '../mirpanel-admin/community/customer-view-data.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture(),{pool}=f;
let auth,browser,server;
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
const body=async req=>{const parts=[];for await(const b of req)parts.push(b);return JSON.parse(Buffer.concat(parts).toString()||'{}');};
const actor=async req=>(await auth.api.getSession({headers:new Headers(req.headers)}))?.user?.id;
const preview=createCustomerView({staff:true,authorize:async req=>{const id=await actor(req);return (await workspaceAccess(pool,id)).preview?id:null;},
 mutation:()=>true,sessionBinding:req=>req.headers.cookie,open:async()=>({name:'Reader B'}),
 read:(id,path)=>readCustomerView(pool,id,path,{staff:true,catalog:async()=>f.catalog,store:f.store}),json});
try{
 await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
 await setStaffRole(pool,'owner',{userId:'a',enabled:true,workspace:{users:true,orders:true,support:true,preview:true}});
 await pool.query(`insert into account(id,"accountId","providerId","userId",password,"createdAt","updatedAt") values('staff-credential','a','credential','a',$1,now(),now())`,[await hashPassword('Synthetic-Staff-729!')]);
 await pool.query("insert into wallet_accounts(user_id,cents) values('b',2000)");
 const item={productId:'ordinary',planIndex:0,quantity:1},hash='b'.repeat(64);
 const quote=await f.shop.quote({user:'b'},[item],hash);
 const purchase=await f.shop.checkout({user:'b'},hash,{items:[{...item,termsVersion:quote.items[0].termsVersion}],mode:'wallet',requestId:randomUUID(),consentAccepted:true});
 const customer={userId:'b',guestHash:null},threadId=(await supportCustomer(pool,customer,'start')).thread.id;
 await supportCustomer(pool,customer,'send',{threadId,clientId:randomUUID(),body:'Synthetic browser message'});

 server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1:55464'),path=u.pathname;
  try{
   if(path==='/api/auth/sign-in/email'){
    const response=await auth.api.signInEmail({body:await body(req),headers:new Headers(req.headers),asResponse:true});
    res.writeHead(response.status,Object.fromEntries(response.headers));return res.end(await response.text());
   }
   if(await preview(req,res))return;
   if(path.startsWith('/api/community/support-workspace/'))return json(res,200,await workspaceRead(pool,await actor(req),path.slice('/api/community/support-workspace'.length),u.searchParams));
   if(path.startsWith('/api/community/support/staff/'))return json(res,200,await supportStaff(pool,await actor(req),path.split('/').at(-1),req.method==='POST'?await body(req):{},Object.fromEntries(u.searchParams)));
   if(path==='/hesab'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<form><input required type=email aria-label="E-poçt"><input required type=password aria-label="Şifrə"><button>Daxil ol</button></form><script>document.querySelector("form").onsubmit=async e=>{e.preventDefault();const [email,password]=e.target.querySelectorAll("input");const r=await fetch("/api/auth/sign-in/email",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:email.value,password:password.value})});if(r.ok)location.assign("/destek-isci");};</script>');}
   const file=path==='/destek-isci'?'mirpanel-admin/community/support-workspace.html':
    /^\/community-assets\/[a-z0-9.-]+\.(js|css)$/.test(path)?'mirpanel-admin/community/public/'+path.split('/').at(-1):
    /^\/[a-z0-9.-]+\.(m?js|css)$/.test(path)?path.slice(1):null;
   if(!file)return json(res,404,{});
   const data=await fs.readFile(file);
   res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'application/javascript'});res.end(data);
  }catch(e){json(res,e.status||503,{error:e.message});}
 });
 await new Promise(resolve=>server.listen(55464,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:55464';
 auth=makePublicAuth(pool,{origin,secret:randomBytes(48).toString('base64url'),clientId:'synthetic',clientSecret:'synthetic'},async()=>{}, {enqueue:async()=>{}});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT||'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:950}});
  await page.goto(origin+'/destek-isci');
  await page.getByRole('link',{name:'Hesabıma daxil ol'}).click();
  page.setDefaultTimeout(9000);
  await page.getByLabel('E-poçt',{exact:true}).fill('a@example.test');
  await page.getByLabel('Şifrə',{exact:true}).fill('Synthetic-Staff-729!');
  await page.getByRole('button',{name:'Daxil ol',exact:true}).click();
  await page.getByRole('textbox',{name:'Ad, e-poçt və ya nömrə'}).fill('b@example.test');
  await page.getByRole('button',{name:'Axtar'}).click();
  await page.getByText('b@example.test',{exact:false}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Balans müraciətləri'}).count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:'Sifarişlərə bax'}).click();
  await page.getByText('№ '+purchase.orderCode+' · Reader B',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Yazışmaya keç'}).click();
  await page.getByText('Synthetic browser message',{exact:true}).last().waitFor();
  if(width===390)await page.getByRole('button',{name:'Söhbəti götür'}).click();
  const reply='Synthetic operator '+width;
  await page.getByRole('textbox',{name:'Əməkdaş cavabı'}).fill(reply);
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/staff/send')&&r.ok()),page.getByRole('button',{name:'Cavabı göndər'}).click()]);
  await page.getByRole('button',{name:'Müştərinin sifarişlərinə bax'}).click();
  await page.getByText('№ '+purchase.orderCode+' · Reader B',{exact:true}).waitFor();
  await page.getByRole('button',{name:'İstifadəçilər',exact:true}).click();
  await page.getByRole('article').filter({hasText:'b@example.test'}).getByRole('button',{name:'İstifadəçinin gözündən bax'}).click();
  await page.waitForURL('**/isci-baxis/*');await page.getByText('Dəstək önbaxışı',{exact:false}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Önbaxış səbəti'}).count(),0);
  const response=await page.request.get(origin+new URL(page.url()).pathname.replace('/isci-baxis/','/api/community/support-view/')+'?path=/api/payments/my-orders/00000000-0000-0000-0000-000000000000/receipt');
  assert.equal(response.status(),403);
  await page.close();
 }
 console.log('PASS real local worker authentication, search, order/chat links, claim, reply, restricted preview, mobile and desktop');
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await f.close();}
