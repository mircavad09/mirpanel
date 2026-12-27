import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';

const fixture=await shopFixture();
const {pool}=fixture;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const owner={id:null,login:'owner',role:'owner'};
let now=Date.now()-3000;
const store=createTeamStore(async()=>pool,{now:()=>now});
const v2=createTeamV2(async()=>pool);
let failLoginStats=false;
const json=(response,status,value,headers={})=>{response.writeHead(status,{'content-type':'application/json',...headers});response.end(JSON.stringify(value));};
const serve=(response,file)=>{
 if(!/^[a-z0-9._-]+$/i.test(file)||!fs.existsSync('mirpanel-admin/public/'+file)){response.writeHead(404);response.end();return;}
 response.writeHead(200,{'content-type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'text/javascript'});
 response.end(fs.readFileSync('mirpanel-admin/public/'+file));
};
const ownerSession=request=>request.headers.cookie?.split(/;\s*/).includes('syntheticOwner=1')===true;
const routes=createTeamHttp({serve,v2,store:{...store,recordLogin:async id=>{if(failLoginStats)throw Error('relation does not exist');return store.recordLogin(id);}},
 secret:'synthetic-owner-team-test-secret',json,readRawBody:async req=>{const parts=[];for await(const part of req)parts.push(part);return Buffer.concat(parts);},
 sameOrigin:req=>req.headers.origin===base,safeEqual:(a,b)=>a===b,isOwnerSession:ownerSession,
 ownerMutation:(req,res)=>{if(ownerSession(req)&&req.headers['x-csrf-token']==='synthetic-token')return true;json(res,403,{});return false;},now:()=>now,log:()=>{}});
const server=http.createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,base).pathname;
  if(path==='/api/team/chat/unread')return json(res,200,{unread:0});
  if(path==='/synthetic-team-heartbeat'){
   res.writeHead(200,{'content-type':'text/html'});
   return res.end('<script>window.MirpanelTeam={role:"staff",csrfToken:"test"};</script><script src="/team-v2.js"></script>');
  }
  if(await routes.handle(req,res,path))return;
  if(path==='/api/admin/state')return json(res,200,{sha:'synthetic',loadedAt:new Date().toISOString(),csrfToken:'synthetic-token',data:{products:fixture.catalog.products}});
  if(path.startsWith('/api/'))return json(res,200,{csrfToken:'synthetic-token'});
  return serve(res,path==='/'||path==='/admin'?'admin.html':path.slice(1));
 }catch(e){if(!res.headersSent)json(res,500,{error:e.message});else res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const staff=await store.create(owner,{login:'numune.staff',gmail:'numune@example.com',password:'Synthetic-test-1',role:'staff'});
const seller=await store.create(owner,{login:'numune.seller',gmail:'numune@example.com',password:'Synthetic-test-2',role:'seller',products:['ordinary']});
await v2.saveProfile({id:seller.id,login:'numune.seller'},{firstName:'Nümunə',lastName:'Satıcı'});
await pool.query('update mirpanel_community.team_profiles set avatar=$2,avatar_version=1 where account_id=$1',[seller.id,Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')]);
const cookie=async(login,password)=>{
 const r=await fetch(base+'/api/team/login',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({login,password})});
 assert.equal(r.status,200);
 return r.headers.get('set-cookie').split(';')[0];
};
const context=await browser.newContext({viewport:{width:1440,height:1000}});
await context.addCookies([{name:'syntheticOwner',value:'1',url:base}]);
await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
const page=await context.newPage();
page.setDefaultTimeout(4500);
const team=page.locator('#ownerTeamView');
const visible=page.locator('#ownerTeamView .ownerTeamCard');
const dir='outputs/owner-team-dashboard';
fs.mkdirSync(dir,{recursive:true});
try{
 const before=(await store.activity()).members[staff.id].loginCount;
 const staffCookie=await cookie('numune.staff','Synthetic-test-1');
 const sellerCookie=await cookie('numune.seller','Synthetic-test-2');
 assert.equal((await store.activity()).members[staff.id].loginCount,before+1);
 failLoginStats=true;
 await cookie('numune.staff','Synthetic-test-1');
 failLoginStats=false;
 assert.equal((await store.activity()).members[staff.id].loginCount,before+1);
 console.log('T5 login +1 and login survives unavailable statistics');
 for(const value of [staffCookie,sellerCookie])assert.equal((await fetch(base+'/api/team/activity',{headers:{cookie:value}})).status,403);
 console.log('T7 both scoped roles 403');
 const me=await (await fetch(base+'/api/team/me',{headers:{cookie:staffCookie}})).json();
 const heartbeat=body=>fetch(base+'/api/team/activity/heartbeat',{method:'POST',headers:{cookie:staffCookie,origin:base,'content-type':'application/json','x-csrf-token':me.csrfToken},body:JSON.stringify(body)});
 assert.equal((await heartbeat({accountId:seller.id,visibleSeconds:60})).status,403);
 for(const seconds of [0,60,60]){assert.equal(await store.heartbeat(seller.id,seconds),true);now+=60000;}
 assert.equal((await store.activity()).members[seller.id].activeSeconds,120);
 now+=600000;
 assert.equal(await store.heartbeat(seller.id,60),true);
 assert.equal((await store.activity()).members[seller.id].activeSeconds,120);
 assert.equal(await store.heartbeat(seller.id,1),false);
 const hiddenTest=await context.newPage();
 let clientPings=0;
 await hiddenTest.clock.install();
 await hiddenTest.addInitScript(()=>{
  window.syntheticVisibility='visible';
  Object.defineProperty(document,'visibilityState',{get:()=>window.syntheticVisibility});
 });
 await hiddenTest.route('**/api/team/activity/heartbeat',route=>{clientPings++;assert.deepEqual(route.request().postDataJSON().spans,[]);return route.fulfill({json:{ok:true,serverTime:Date.now()}});});
 await hiddenTest.goto(base+'/synthetic-team-heartbeat');
 for(let i=0;i<50&&!clientPings;i++)await new Promise(r=>setTimeout(r,50));
 assert.equal(clientPings,1);
 await hiddenTest.evaluate(()=>{window.syntheticVisibility='hidden';document.dispatchEvent(new Event('visibilitychange'));});
 // A hidden open tab still says that the panel is open, but without an action it reports no time (OV-1).
 await hiddenTest.clock.runFor(120000);
 assert(clientPings<=3);
 await hiddenTest.close();
 console.log('T4 heartbeat spacing, gap, rate limit, account scope and hidden tab');
 await page.goto(base+'/admin');
 await page.locator('.nav [data-view=ownerTeam]').waitFor();
 const nav=page.locator('#adminSidebar .nav');
 const expected=['Məhsullar','Canlı dəstək','Komanda çatı','Komanda','İstifadəçilər','Sifarişlər','Hazır hesab stoku','Netflix hesabları','Balans müraciətləri','Tənzimləmələr','Maya və qazanc','Məlumat və təlimat'];
 await nav.locator('.teamChatNav').waitFor();
 assert.deepEqual(await nav.locator('[data-primary-navigation] .navBtn').evaluateAll(items=>items.map(n=>(n.querySelector('.adminMenuLabel')||n).textContent.trim())),expected);
 assert.equal((await nav.locator('.navBtn').last().textContent()).trim(),'Qrup söhbəti');
 const counts=new Map();
 page.on('request',r=>{const p=new URL(r.url()).pathname;if(p.startsWith('/api/team/')&&r.method()==='GET')counts.set(p,(counts.get(p)||0)+1);});
 const ms=[];
 for(let i=0;i<3;i++){
  const start=performance.now();
  if(i===0)await nav.locator('[data-view=ownerTeam]').click();else await page.reload({waitUntil:'domcontentloaded'});
  await visible.first().waitFor();
  ms.push(Math.round(performance.now()-start));
  assert.equal(new URL(page.url()).hash,'#komanda');
  assert.equal(await nav.locator('[aria-current=page]').count(),1);
  assert.equal(await nav.locator('[aria-current=page]').getAttribute('data-view'),'ownerTeam');
 }
 for(const p of ['/api/team/accounts','/api/team/activity','/api/team/accounts/chat-langs'])assert.equal(counts.get(p),3,p);
 const average=ms.reduce((a,b)=>a+b)/3;
 console.log('T2 timings',ms,'average',Math.round(average));
 assert(average<=1500,'Team timing exceeds 1.5 s');
 await nav.locator('[data-view=products]').click();
 await page.goBack();
 await visible.first().waitFor();
 await page.goForward();
 await nav.locator('[data-view=products][aria-current=page]').waitFor();
 const old=await context.request.get(base+'/admin/komanda',{maxRedirects:0});
 assert.equal(old.headers().location,'/admin.html#komanda');
 await page.goto(base+'/admin/komanda');
 await visible.first().waitFor();
 console.log('T1 desktop route, order, legacy, reload and browser history');
 assert.equal(await team.locator('input[type=checkbox]').count(),0);
 await team.getByRole('searchbox').fill('numune@example.com');
 assert.equal(await visible.count(),2);
 const row=visible.filter({hasText:'numune.seller'});
 for(const text of ['Satıcı','numune@example.com','Bu gün aktiv','Bu gün giriş','Son aktivlik','İlk giriş'])assert((await row.textContent()).includes(text));
 assert.equal(await row.locator('.ownerTeamAvatar').count(),1);
 assert.equal(await row.locator('.ownerTeamAvatar img').count(),1);
 assert((await row.textContent()).includes('Nümunə Satıcı'));
 console.log('T3 card data, search and modal-only checkboxes');
 await page.locator('#ownerTeamView h1').click();
 await page.screenshot({path:dir+'/desktop.png'});
 await page.setViewportSize({width:390,height:844});
 await page.locator('.mobileMenuToggle').click();
 const mobileNav=nav.locator('.mobileMenuLinks');
 assert.deepEqual(await mobileNav.locator(':scope > .navBtn,:scope > [data-team-chat-slot] > .navBtn').evaluateAll(items=>items.slice(0,12).map(n=>(n.querySelector('.adminMenuLabel')||n).textContent.trim())),expected);
 assert.equal((await mobileNav.locator('.navBtn').last().textContent()).trim(),'Qrup söhbəti');
 await page.locator('.mobileMenuClose').click();
 await page.screenshot({path:dir+'/mobile-390.png',fullPage:true});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 await page.setViewportSize({width:1440,height:1000});
 await row.getByRole('button',{name:/Məhsullar/}).click();
 await team.getByRole('dialog').getByRole('checkbox',{name:/Unlimit/i}).check();
 await team.getByRole('button',{name:'Yadda saxla'}).click();
 await team.getByRole('dialog').waitFor({state:'detached'});
 assert((await store.list()).find(a=>a.id===seller.id).products.includes('unlimited'));
 const fresh=await cookie('numune.seller','Synthetic-test-2');
 assert((await (await fetch(base+'/api/team/me',{headers:{cookie:fresh}})).json()).products.includes('unlimited'));
 await row.getByRole('button',{name:/Şifrə/}).click();
 await team.getByLabel('Yeni şifrə (min 8)').fill('Synthetic-test-3');
 await team.getByRole('button',{name:'Yadda saxla'}).click();
 await team.getByRole('dialog').waitFor({state:'detached'});
 await cookie('numune.seller','Synthetic-test-3');
 await row.getByRole('button',{name:/Blokla/}).click();
 await row.getByRole('button',{name:/Aktivləşdir/}).waitFor();
 await row.getByRole('button',{name:/Aktivləşdir/}).click();
 await row.getByRole('button',{name:/Blokla/}).waitFor();
 await row.getByRole('button',{name:/Sil/}).click();
 await team.getByRole('dialog').getByRole('button',{name:'Sil'}).click();
 await row.waitFor({state:'detached'});
 await team.getByRole('button',{name:/Yeni işçi/}).click();
 const form=team.getByRole('dialog');
 await form.getByLabel('Ad (login)').fill('numune.new');
 await form.getByLabel('Şifrə (min 8)').fill('Synthetic-test-4');
 await form.getByLabel('Gmail').fill('numune@example.com');
 await form.getByRole('button',{name:'Yarat'}).click();
 await visible.filter({hasText:'numune.new'}).waitFor();
 console.log('T6 seller assignment, password, block, delete and new account');
 console.log('390px menu order and no horizontal overflow');
}finally{
 await browser.close();
 server.close();
 await fixture.close();
}
