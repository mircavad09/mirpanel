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
 }finally{await f.close();}
}else if(process.argv[2]==='widget'){
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch(process.env.MIRPANEL_TEST_CHROME?{executablePath:process.env.MIRPANEL_TEST_CHROME}:{});
 const sample={authenticated:true,thread:{id:'fixture-thread',status:'in_progress',mode:'agent'},messages:[{
  id:'fixture-reaction',seq:'1',sender:'staff',body:'https://a.com www.a.com spotify.com/x. javascript:alert(1) <script> numune@example.com ftp://a.com',name:'Synthetic Staff',
  reply:{id:'fixture-prior',sender:'customer',body:'accounts.spotify.com/en/password-reset'},edited_at:new Date().toISOString(),created_at:new Date().toISOString(),
  reactions:['👍'],reactionPeople:[{name:'Synthetic Customer',emoji:'👍'}]
 }]};
 const server=http.createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,'http://fixture').pathname;
   if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta name="viewport" content="width=device-width"><body><script src="/support-widget.js"></script>');}
   if(path==='/desk'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><main id="desk"></main>
    <script type="module">import {mountSupportDesk} from '/community-assets/private-support-staff.js';
    const d=${JSON.stringify({...sample,canReply:true,customerName:'Synthetic',thread:{...sample.thread,assigned:true},messages:sample.messages.map(m=>({...m,authorName:'Synthetic Staff',team_author_id:'fixture'}))}).replaceAll('<','\\u003c')};
    const role=new URLSearchParams(location.search).get('role');
    if(role==='staff')window.MirpanelTeam={role};
    const api=async a=>a==='list'?{actor:'fixture',threads:[{id:d.thread.id,customer:'Synthetic',status:'in_progress',assigned_to:'fixture'}]}:a==='thread'?d:{ok:true};
    mountSupportDesk(document.querySelector('#desk'),{api,admin:true});</script>`);}
   if(path==='/api/community/support/events'){res.setHeader('Content-Type','text/event-stream');return res.end('event: ready\ndata: {}\n\n');}
   if(path.startsWith('/api/')){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(/\/(session|thread)$/.test(path)?sample:{ok:true}));}
   const file=path.startsWith('/community-assets/')&&/^\/community-assets\/[a-z0-9.-]+$/.test(path)?'mirpanel-admin/community/public/'+path.split('/').at(-1):
    ['/support-widget.js','/support-widget.css','/checkout-sounds.js','/support.webmanifest'].includes(path)?path.slice(1):null;
   if(!file){res.statusCode=404;return res.end();}
   res.setHeader('Content-Type',path.endsWith('.css')?'text/css':path.endsWith('.webmanifest')?'application/manifest+json':'text/javascript');return res.end(await fs.readFile(file));
  }catch{res.statusCode=404;res.end();}
 });
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(5000);
  page.on('pageerror',e=>console.error(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.locator('#aiSupportToggle').click();
  const row=page.locator('#aiSupportPanel [data-message-id="fixture-reaction"]'),badge=row.locator('.sc-reactions'),bubble=row.locator('.sc-bubble');
  await badge.waitFor();assert.equal(await badge.innerText(),'👍');assert.equal(await bubble.locator('.sc-reactions').count(),0);
  const b=await bubble.boundingBox(),r=await badge.boundingBox();assert(r.y>b.y+b.height-16);
  const verifyLinks=async (bubble,color)=>{
   const links=bubble.locator('p a.sc-safe-link');
   await links.first().waitFor();
   assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(a=>[a.textContent,a.getAttribute('href')])),[['https://a.com','https://a.com'],['www.a.com','https://www.a.com'],['spotify.com/x','https://spotify.com/x']]);
   assert.equal(await links.first().getAttribute('target'),'_blank');assert.equal(await links.first().getAttribute('rel'),'noopener noreferrer nofollow');
   assert.equal(await links.first().evaluate(a=>getComputedStyle(a).color),color);
   assert.equal(await bubble.locator('script').count(),0);assert.match(await bubble.innerText(),/javascript:alert\(1\) <script>/);
   assert.equal(await bubble.locator('.sc-message-quote a').getAttribute('href'),'https://accounts.spotify.com/en/password-reset');
  };
  await verifyLinks(bubble,'rgb(78, 161, 255)');
  for(const role of ['owner','staff']){
   await page.goto('http://127.0.0.1:'+server.address().port+'/desk?role='+role);
   await page.locator('.ps-thread[data-thread-id]').click();
   await verifyLinks(page.locator('[data-message-id="fixture-reaction"] .sc-bubble'),'rgb(11, 99, 197)');
  }
  if(process.env.MIRPANEL_SUPPORT_SCREENSHOTS)await page.screenshot({path:process.env.MIRPANEL_SUPPORT_SCREENSHOTS+'/support-widget-reaction-390.png'});
  console.log('T4 PASS: real customer widget, reaction badge outside the bubble');
  console.log('T1–T2 PASS: sanitized links, edited/reply content and link colors in customer widget and both operator roles');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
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
