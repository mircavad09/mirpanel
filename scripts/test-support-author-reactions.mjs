import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {randomUUID} from 'node:crypto';

if(process.argv[2]==='server'){
 const {shopFixture}=await import('./shop-test-fixture.mjs');
 const {supportCustomer,supportStaff}=await import('../mirpanel-admin/community/private-support.mjs');
 const f=await shopFixture();
 try{
  const staff=randomUUID(),identity={userId:'b',guestHash:null},opts={teamId:staff};
  await f.pool.query(`create table if not exists mirpanel_community.team_profiles(account_id uuid primary key,first_name text,last_name text,avatar bytea,avatar_version int);
   create table if not exists mirpanel_community.team_support_authors(message_id text primary key,account_id uuid);
   create table if not exists mirpanel_community.customer_read_staff(user_id text primary key,active boolean,support boolean);
   create table if not exists mirpanel_community.owner_support_profile(id boolean primary key,first_name text,last_name text,avatar bytea,avatar_version int);
   insert into mirpanel_community.owner_support_profile values(true,'Synthetic','Owner',decode('aa','hex'),1);`);
  await f.pool.query("insert into mirpanel_community.team_profiles values($1,'Synthetic','Staff',decode('bb','hex'),1)",[staff]);
  const id=(await supportCustomer(f.pool,identity,'start')).thread.id;
  await supportStaff(f.pool,'owner','claim',{threadId:id,requestId:randomUUID()});
  const send=body=>({threadId:id,body,clientId:randomUUID()});
  const office=await supportStaff(f.pool,'owner','send',send('Synthetic owner message'));
  const message=send('Synthetic staff message');
  const sent=await supportStaff(f.pool,'owner','send',message,{},opts);
  const expected={team_author_id:staff,authorName:'Synthetic Staff',authorAvatar:'/api/team/avatar/'+staff+'?v=1'};
  assert.deepEqual(sent.me,expected);
  assert.equal(office.me.authorName,'Synthetic Owner');
  const check=data=>{const rows=data.messages.filter(m=>m.client_id===message.clientId);assert.equal(rows.length,1);for(const [k,v] of Object.entries(expected))assert.equal(rows[0][k],v);return rows[0];};
  const row=check(sent);
  check(await supportStaff(f.pool,'owner','send',message,{},opts));
  check(await supportStaff(f.pool,'owner','thread',{}, {id}));
  const react={threadId:id,messageId:row.id,messageAction:'react',emoji:'👍'};
  await supportStaff(f.pool,'owner','send',react);
  await supportStaff(f.pool,'owner','send',react,{},opts);
  const publicRow=async()=> (await supportCustomer(f.pool,identity,'thread',{}, {id})).messages.find(m=>m.id===row.id);
  let visible=await publicRow();
  assert.deepEqual(visible.reactions,['👍','👍']);
  assert.deepEqual(visible.reactionPeople,[{emoji:'👍',name:'Synthetic Owner'},{emoji:'👍',name:'Synthetic Staff'}]);
  for(const key of ['actor_id','team_author_id','authorName','actor_key','me'])assert(!(key in visible),key);
  await supportStaff(f.pool,'owner','send',react,{},opts);
  visible=await publicRow();assert.deepEqual(visible.reactions,['👍']);
  console.log('Server: initial identity, read-back, idempotency, privacy and two-actor reaction toggle passed');
  await supportStaff(f.pool,'owner','close',{threadId:id,requestId:randomUUID()});
  if(process.env.MIRPANEL_PLAYWRIGHT_MODULE)await liveAuthorBrowser(f,identity,opts);
 }finally{await f.close();}
}else{
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch(process.env.MIRPANEL_TEST_CHROME?{executablePath:process.env.MIRPANEL_TEST_CHROME}:{});
 const assets='mirpanel-admin/community/public/';
 const sample=`<meta name="viewport" content="width=device-width"><style>body{background:#141619;color:white}.sc-bubble{background:#2a3942;padding:12px;border-radius:12px}.sc-own .sc-bubble{background:#d9fdd3;color:#111b21}article{width:240px;padding:12px}</style>
 <script type="module">
 import {supportMessage} from '/community-assets/support-chat-ui.js';
 const row=(id,className,age,own)=>supportMessage({id,own,sender:'staff',body:'Synthetic chat message',created_at:new Date(Date.now()-age).toISOString(),reactions:['👍','👍','💛'],reactionPeople:[{emoji:'👍',name:'Test Staff'},{emoji:'👍',name:'Test Owner'}]},{className,own,reply(){},jump(){},menu:{staff:className==='ps-message',allow:true,edit(){},error(){},async mutate(){}}});
 document.body.append(row('worker','ps-message',1,true),row('expired','ps-message',650000,true),row('customer','support-private-message',1,false));
 </script>`;
 const server=http.createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,'http://fixture').pathname;
   if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(sample);}
   if(path==='/checkout-sounds.js'){res.setHeader('Content-Type','text/javascript');return res.end(await fs.readFile('checkout-sounds.js'));}
   if(!/^\/community-assets\/[a-z0-9.-]+$/.test(path)){res.statusCode=404;return res.end();}
   res.setHeader('Content-Type',path.endsWith('.css')?'text/css':'text/javascript');res.end(await fs.readFile(assets+path.split('/').at(-1)));
  }catch{res.statusCode=404;res.end();}
 });
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const out=process.env.MIRPANEL_SUPPORT_SCREENSHOTS;
  if(out)await fs.mkdir(out,{recursive:true});
  for(const width of [390,1440]){
   const p=await browser.newPage({viewport:{width,height:844}});p.setDefaultTimeout(5000);
   await p.goto('http://127.0.0.1:'+server.address().port+'/');
   const row=p.locator('[data-message-id="worker"]');await row.locator('.sc-bubble').click({button:'right'});
   const menu=row.locator('.sc-message-menu');await menu.waitFor();
   assert(Math.abs((await menu.boundingBox()).width-178)<=4);
   assert.equal(await menu.locator('.sc-menu-items button svg').count(),4);
   assert.equal(await menu.locator('.sc-menu-delete').evaluate(e=>getComputedStyle(e).color),'rgb(255, 107, 107)');
   if(out)await p.screenshot({path:out+'/support-reactions-'+width+'.png'});
   await p.keyboard.press('Escape');
   await p.locator('[data-message-id="expired"] .sc-bubble').click({button:'right'});
   assert.equal(await p.locator('[data-message-id="expired"] .sc-menu-edit').isVisible(),false);
   await p.keyboard.press('Escape');
   for(const id of ['worker','customer']){
    const message=p.locator('[data-message-id="'+id+'"]'),bubble=message.locator('.sc-bubble'),badge=message.locator('.sc-reactions');
    assert.match(await badge.innerText(),/👍 2/);
    assert.equal(await bubble.locator('.sc-reactions').count(),0);
    const b=await bubble.boundingBox(),r=await badge.boundingBox();assert(r.y>b.y+b.height-16);
    await badge.click();assert.match(await message.locator('.sc-reaction-people').innerText(),/Test Owner/);
    await p.keyboard.press('Escape');
   }
   await p.close();console.log(width+'px: action menu, SVGs, expiry, reaction count/position, and names passed');
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}

async function liveAuthorBrowser(f,identity,opts){
 const {supportCustomer,supportStaff}=await import('../mirpanel-admin/community/private-support.mjs');
 const {SupportEvents}=await import('../mirpanel-admin/community/support-events.mjs');
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT_MODULE);
 const events=new SupportEvents(f.pool);
 const start=await supportCustomer(f.pool,identity,'start');
 const id=start.thread.id;
 await supportCustomer(f.pool,identity,'send',{threadId:id,clientId:randomUUID(),body:'Synthetic customer question'});
 await supportStaff(f.pool,'owner','claim',{threadId:id,requestId:randomUUID()});
 assert((await supportStaff(f.pool,'owner','list')).threads.some(t=>t.id===id),'synthetic thread is visible in the queue');
 let release;const hold=new Promise(resolve=>{release=resolve;});
 const sample=`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/community-assets/private-support.css">
 <main id="desk"></main><script type="module">
 import {mountSupportDesk} from '/community-assets/private-support-staff.js';
 import {supportLiveFeed} from '/community-assets/support-live-client.js';
 const role=new URL(location.href).searchParams.get('role');
 const api=async(action,body,query='')=>{const r=await fetch('/fixture/'+role+'/'+action+query,body?{method:'POST',body:JSON.stringify(body)}:{});const d=await r.json();if(!r.ok)throw Error(d.error);return d;};
 window.mirpanelSupportStreamReady=true;
 mountSupportDesk(document.querySelector('#desk'),{api,admin:true});
 supportLiveFeed('/fixture/'+role+'/events',()=>dispatchEvent(new Event('mirpanel:support-update')));
 </script>`;
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://fixture'),path=url.pathname;
   if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(sample);}
   if(/^\/community-assets\/[a-z0-9.-]+$/.test(path)){
    res.setHeader('Content-Type',path.endsWith('.css')?'text/css':'text/javascript');return res.end(await fs.readFile('mirpanel-admin/community/public/'+path.split('/').at(-1)));
   }
   if(path.startsWith('/api/team/avatar/')){res.setHeader('Content-Type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><circle cx="15" cy="15" r="15" fill="green"/></svg>');}
   const [,base,role,action]=path.split('/');
   if(base!=='fixture'){res.statusCode=404;return res.end();}
   if(action==='events')return events.open(req,res,async()=>null);
   let b={};if(req.method==='POST'){let s='';for await(const chunk of req)s+=chunk;b=JSON.parse(s);}
   if(role==='staff'&&action==='send'&&b.body==='Browser staff reply')await hold;
   const data=await supportStaff(f.pool,'owner',action,b,Object.fromEntries(url.searchParams),role==='staff'?opts:{});
   res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(data));
  }catch(e){res.statusCode=e.status||500;res.end(JSON.stringify({error:e.message}));}
 });
 let browser;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({executablePath:process.env.MIRPANEL_TEST_CHROME});
  const origin='http://127.0.0.1:'+server.address().port,pages={};
  for(const [role,width] of [['staff',390],['owner',1440]]){
   const p=pages[role]=await browser.newPage({viewport:{width,height:844}});p.setDefaultTimeout(5000);
   await p.goto(origin+'/?role='+role);
   await p.locator('[data-thread-id="'+id+'"]').click();
  }
  const staffPage=pages.staff,ownerPage=pages.owner;
  const send=async(p,text)=>{await p.locator('.ps-compose textarea').fill(text);await p.locator('.ps-compose button.ps-primary').click();};
  const row=(p,text)=>p.locator('.ps-message').filter({hasText:text});
  const check=async(p,text,name,avatar)=>{
   const r=row(p,text);await r.locator('.ps-operator-name').waitFor();
   assert.equal(await r.locator('.ps-operator-name').textContent(),name);
   assert.equal(await r.locator('.ps-operator-avatar img').getAttribute('src'),avatar);
   assert.equal(await r.count(),1);
  };
  await send(staffPage,'Browser staff reply');
  await check(staffPage,'Browser staff reply','Synthetic Staff','/api/team/avatar/'+opts.teamId+'?v=1');
  assert.equal(await row(staffPage,'Browser staff reply').locator('.sc-pending').count(),1);
  release();
  await check(ownerPage,'Browser staff reply','Synthetic Staff','/api/team/avatar/'+opts.teamId+'?v=1');
  await row(staffPage,'Browser staff reply').locator('.sc-pending').waitFor({state:'detached'});
  await send(ownerPage,'Browser owner reply');
  for(const p of [ownerPage,staffPage])await check(p,'Browser owner reply','Synthetic Owner','/api/team/avatar/owner?v=1');
  for(const p of [ownerPage,staffPage]){
   await p.reload();await p.locator('[data-thread-id="'+id+'"]').click();
   await check(p,'Browser staff reply','Synthetic Staff','/api/team/avatar/'+opts.teamId+'?v=1');
   await check(p,'Browser owner reply','Synthetic Owner','/api/team/avatar/owner?v=1');
  }
  console.log('Browser: pending session author, cross-window live updates and reload verified');
 }finally{release();await browser?.close();await events.close();await new Promise(resolve=>server.close(resolve));}
}
