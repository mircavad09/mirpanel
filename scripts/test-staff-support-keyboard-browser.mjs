import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import {webkit,devices} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {supportCustomer,supportStaff} from '../mirpanel-admin/community/private-support.mjs';
import {teamRule,teamViewsFor} from '../mirpanel-admin/team/team-access.mjs';

const baseline=process.env.MIRPANEL_SUPPORT_BASE||'bf629965';
const previous=file=>execFileSync('git',['show',baseline+':'+file]);
for(const file of ['mirpanel-admin/community/private-support.mjs','mirpanel-admin/community/service.mjs','mirpanel-admin/team/team-access.mjs','mirpanel-admin/team/team-http.mjs','support-widget.js','support-widget.css']){
 const now=await fs.readFile(file);assert.equal(now.toString().replaceAll('\r\n','\n'),previous(file).toString().replaceAll('\r\n','\n'),file);
}
const f=await shopFixture(),identity={userId:'a',guestHash:null},start=await supportCustomer(f.pool,identity,'start');
const id=start.thread.id,at='2026-12-14T10:00:00.000Z';
const owner='owner',staff='11111111-1111-4111-8111-111111111111',seller='22222222-2222-4222-8222-222222222222';
await supportStaff(f.pool,owner,'claim',{threadId:id,requestId:f.id()});
await supportStaff(f.pool,owner,'send',{threadId:id,clientId:f.id(),body:'Synthetic operator reply'});
const jsonBefore=JSON.parse(JSON.stringify(await supportCustomer(f.pool,identity,'thread',{}, {id})));
const avatar=key=>'/api/team/avatar/'+key+'?v=1';
const replies=[
 {id:'msg-a',sender:'staff',name:'Synthetic Alpha',authorKey:staff,avatarUrl:avatar(staff),body:'First synthetic reply',reply:{id:'message-22',body:'Example quote',sender:'customer'}},
 {id:'msg-b',sender:'staff',name:'Synthetic Alpha',authorKey:staff,avatarUrl:avatar(staff),body:'Second synthetic reply',read:true},
 {id:'msg-c',sender:'staff',name:'Synthetic Beta',authorKey:seller,avatarUrl:avatar(seller),body:'Last synthetic reply',read:false}
];
const messages=[...Array.from({length:23},(_,i)=>({id:'message-'+i,sender:i===0?'system':'customer',name:'Synthetic Customer',body:'Synthetic message '+i})),...replies].map((m,i)=>({...m,seq:String(i+1),created_at:at}));
const thread={id,status:'in_progress',assigned:true,customerReadSeq:'25'};
const list={actor:'fixture',counts:{all:1},threads:[{id,customer:'Synthetic Customer',assigned_to:'fixture',assignee:'Synthetic Alpha',status:'in_progress'}]};
const adminBody={thread,customerId:'fixture-customer',customerName:'Synthetic Customer',customerPresence:{online:true},messages,canReply:true,canViewOrders:true};
const priorAssets=new Map(['support-chat-ui.js','private-support.css'].map(n=>[n,previous('mirpanel-admin/community/public/'+n)]));
const sent=[],listReads=new Set();
let count=0;
function emit(res,data){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(data));}
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://fixture'),path=url.pathname;
  if(path==='/'||path==='/customer'){
   if(path==='/customer'){
    res.setHeader('Set-Cookie','fixtureBaseline='+(url.searchParams.get('mode')==='before'?1:0)+'; Path=/');
    res.setHeader('Content-Type','text/html');return res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body><script src="/support-widget.js"></script>');
   }
   const role=url.searchParams.get('role'),lang=role==='seller'?'en':'az';
   res.setHeader('Set-Cookie','fixtureRole='+role+'; Path=/');
   res.setHeader('Content-Type','text/html');
   return res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,interactive-widget=resizes-content"><link rel="stylesheet" href="/admin-mobile-v2.css"><style>body{margin:0;background:#16181c;color:white;font:14px system-ui}button{background:#282b33;color:white;border:1px solid #363b44}</style><div class="topbar"></div><main id="liveSupportView"></main>
    <script>if(${JSON.stringify(role)}!=='owner')window.MirpanelTeam={role:${JSON.stringify(role)},lang:${JSON.stringify(lang)},csrfToken:'fixture'};localStorage.setItem('mirpanel.team.lang',${JSON.stringify(lang)});</script>
    <script src="/team-i18n.js"></script><script src="/team-v2.js" defer></script><script type="module" src="/admin-private-support.js"></script>`);
  }
  if(path.startsWith('/api/team/avatar/')){
   const color=path.endsWith(staff)?'#117755':'#7133aa';
   res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><rect width="30" height="30" fill="'+color+'"/></svg>');
  }
  if(path.endsWith('/events')){res.setHeader('Content-Type','text/event-stream');return res.end();}
  if(path.startsWith('/api/admin/community/support/')){
   const action=path.split('/').at(-1);
   if(action==='send')sent.push(action);
   return emit(res,action==='list'?list:action==='thread'?adminBody:{unread:0,events:[]});
  }
  if(path==='/api/team/personal-replies'){
   listReads.add(req.headers.cookie?.match(/fixtureRole=(owner|staff|seller)/)?.[1]);
   if(req.method==='POST'){
    const parts=[];for await(const x of req)parts.push(x);
    const data=JSON.parse(Buffer.concat(parts).toString());count++;return emit(res,{id:'new-synthetic',text:data.text});
   }
   return emit(res,{editable:true,replies:[{id:'fixture',text:'Synthetic saved reply'}]});
  }
  if(path.startsWith('/api/community/support/')){
   if(path.endsWith('/availability'))return emit(res,{online:true});
   if(path.endsWith('/thread'))return emit(res,await supportCustomer(f.pool,identity,'thread',{}, {id}));
   const session=await supportCustomer(f.pool,identity,'session');return emit(res,session);
  }
  if(path.startsWith('/api/'))return emit(res,{csrfToken:'fixture'});
  if(!/^\/[a-zA-Z0-9_/-]+\.(?:js|css)$/.test(path)){res.statusCode=404;return res.end();}
  const asset=path.slice(18),file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+asset:
   /^\/(?:team-[\w-]+|admin-private-support|admin-mobile-v2)\.(?:js|css)$/.test(path)?'mirpanel-admin/public'+path:path.slice(1);
  res.setHeader('Content-Type',path.endsWith('.css')?'text/css':'text/javascript');
  if(req.headers.cookie?.includes('fixtureBaseline=1')&&priorAssets.has(asset))return res.end(priorAssets.get(asset));
  res.end(await fs.readFile(file));
 }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,shots='docs/staff-support-keyboard-checks';
await fs.mkdir(shots,{recursive:true});
let browser;
try{
 browser=await webkit.launch({headless:true});
 for(const role of ['owner','staff','seller']){
  const page=await browser.newPage({...devices['iPhone 13'],viewport:{width:390,height:844}});page.setDefaultTimeout(4200);
  await page.addInitScript(()=>{
   const viewport=new EventTarget();Object.assign(viewport,{height:844,offsetTop:0,scale:1});Object.defineProperty(window,'visualViewport',{configurable:true,value:viewport});
   window.fixtureKeyboard=(height,offsetTop=0)=>{Object.assign(viewport,{height,offsetTop});document.documentElement.style.setProperty('--mv2-kb',Math.max(0,844-height-offsetTop)+'px');viewport.dispatchEvent(new Event('resize'));viewport.dispatchEvent(new Event('scroll'));};
  });
  await page.goto(origin+'/?role='+role+'#canli-destek');
  await page.locator('[data-thread-id="'+id+'"]').click();
  const head=page.locator('.ps-staff-heading'),tools=page.locator('.ps-title-strip'),field=page.locator('.ps-compose .sc-bar textarea'),last=page.locator('[data-message-id=msg-c]');
  await head.waitFor();await tools.waitFor();
  assert.equal(await page.locator('meta[name=viewport]').getAttribute('content').then(s=>s.includes('interactive-widget=resizes-content')),true);
  const first=page.locator('[data-message-id=msg-a]'),second=page.locator('[data-message-id=msg-b]');
  assert.equal(await first.locator('.ps-operator-name').textContent(),'Synthetic Alpha');
  assert.equal(await first.locator('.ps-operator-avatar').count(),0);
  assert.equal(await second.locator('.ps-operator-name').count(),0);
  assert.equal(await second.locator('img').getAttribute('src'),avatar(staff));
  assert.equal(await last.locator('.ps-operator-name').textContent(),'Synthetic Beta');
  assert.equal(await last.locator('img').getAttribute('src'),avatar(seller));
  for(const row of [second,last]){
   assert.equal(await row.locator('.sc-bubble').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(217, 253, 211)');
   const bubble=await row.locator('.sc-bubble').boundingBox(),photo=await row.locator('.ps-operator-avatar').boundingBox();
   assert.ok(photo.x>=bubble.x+bubble.width);assert.equal(photo.width,30);
  }
  const nameBox=await first.locator('.ps-operator-name').boundingBox(),bubbleBox=await first.locator('.sc-bubble').boundingBox();
  assert.ok(nameBox.y+nameBox.height<=bubbleBox.y);
  assert.equal(await first.locator('.sc-message-quote').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(200, 239, 192)');
  assert.equal(await second.locator('.sc-receipt').evaluate(n=>getComputedStyle(n).color),'rgb(83, 189, 235)');
  await page.screenshot({path:shots+'/'+role+'-authors.png'});
  await field.focus();
  const geometry=async(offset)=>{await page.evaluate(y=>fixtureKeyboard(500,y),offset);
   await page.waitForFunction(y=>{
    const header=document.querySelector('.ps-staff-heading').getBoundingClientRect(),form=document.querySelector('.ps-compose').getBoundingClientRect(),log=document.querySelector('.ps-log').getBoundingClientRect(),last=document.querySelector('[data-message-id=msg-c]').getBoundingClientRect();
    return header.top>=y-1&&Math.abs(form.bottom-(y+500))<=2&&form.top>=header.bottom&&last.top>=log.top-1&&last.bottom<=log.bottom+1;
   },offset);};
  await geometry(0);await geometry(42);
  assert.equal(await tools.isVisible(),false);
  assert.equal(await field.evaluate(n=>getComputedStyle(n).fontSize),'16px');
  const strip=page.locator('.sc-quick-strip');await strip.getByRole('button',{name:'Synthetic saved reply'}).click();
  assert.equal(await field.inputValue(),'Synthetic saved reply');assert.equal(await field.evaluate(n=>n===document.activeElement),true);
  assert.deepEqual(sent,[]);
  await geometry(0);await page.screenshot({path:shots+'/'+role+'-keyboard.png'});
  await field.blur();await page.evaluate(()=>fixtureKeyboard(844));await tools.waitFor();assert.equal(await strip.isVisible(),false);
  if(role==='owner'){
   await field.focus();await strip.locator('.sc-quick-add').click();await page.locator('.sc-template-editor textarea').fill('Synthetic new reply');
   await page.locator('.sc-template-editor [type=submit]').click();await page.waitForFunction(()=>!document.querySelector('.sc-template-editor'));
   assert.equal(count,1);assert.deepEqual(sent,[]);
   await page.locator('.sc-template-search').press('Escape');
   await field.fill('/Synthetic');await page.locator('.sc-template-list').getByText('Synthetic saved reply',{exact:true}).waitFor();
  }
  console.log(role+' PASS: viewport, quick replies and operator messages');await page.close();
 }
 assert.deepEqual([...listReads].sort(),['owner','seller','staff']);
 const snapshots=[];
 for(const mode of ['before','after']){
  const page=await browser.newPage({...devices['iPhone 13'],viewport:{width:390,height:844}});page.setDefaultTimeout(4200);
  await page.goto(origin+'/customer?mode='+mode);
  const reply=await page.evaluate(async id=>(await fetch('/api/community/support/thread?id='+id)).json(),id);
  assert.deepEqual(reply,jsonBefore);
  await page.locator('#aiSupportToggle').click();
  await page.locator('.support-private-message.is-staff').waitFor();
  snapshots.push(await page.locator('.support-private-message.is-staff').evaluate(n=>({dom:n.outerHTML,background:getComputedStyle(n.querySelector('.sc-bubble')).backgroundColor})));
  await page.close();
 }
 assert.deepEqual(snapshots[0],snapshots[1]);
 console.log('T1–T4 PASS; customer transcript JSON and widget DOM/style match baseline');
 const sellerRole={role:'seller',products:['netflix']};
 assert.equal(teamViewsFor(sellerRole).some(([key])=>key==='liveSupport'),false);
 assert.equal(teamRule('seller','GET','/api/admin/community/support/thread',{},sellerRole.products).status,403);
 assert.equal(teamRule('staff','GET','/api/admin/community/support/thread',{},[]).allow,true);
 console.log('T5 BLOCKED: seller UI fixture passes but the existing seller Live Support route returns 403');
 process.exitCode=1;
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
