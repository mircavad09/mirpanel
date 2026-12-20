import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('fixed team chat language and no flashing nav',()=>{
 const ui=readFileSync('mirpanel-admin/public/team-chat.js','utf8');
 const css=readFileSync('mirpanel-admin/public/team-chat.css','utf8');
 assert(!ui.includes('🌐 Original'));
 assert(!css.includes('animation:teamChatGlow'));
 assert.match(ui,/teamChatNewMessages/);
});

import {safeTeamTranslation} from '../../mirpanel-admin/team/team-chat.mjs';
test('credentials and customer contact information are excluded from translation',()=>{
 assert.equal(safeTeamTranslation('Password: Test-Pass-123'),null);
 assert.equal(safeTeamTranslation('numune@example.com'),null);
 assert.equal(safeTeamTranslation('PIN: 0012'),null);
 assert.equal(safeTeamTranslation('Salam, necəsiniz?'),'Salam, necəsiniz?');
});
test('both staff and customer update system read receipts from the existing cursor',()=>{
 const customer=readFileSync('mirpanel-admin/community/public/private-support-customer.js','utf8');
 const staff=readFileSync('mirpanel-admin/community/public/private-support-staff.js','utf8');
 const ui=readFileSync('mirpanel-admin/community/public/support-chat-ui.js','utf8');
 assert.match(customer,/supportProblemConfirmation/);
 assert.match(staff,/'staff','system','bot'/);
 assert.match(ui,/sc-problem-confirmation-meta/);
 assert.match(readFileSync('mirpanel-admin/community/private-support.sql','utf8'),/add column if not exists customer_read_at/);
});

import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
test('customer confirmation and team notification styles at 390 and 1280px',{timeout:80000},async()=>{
 const playwright=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(playwright?pathToFileURL(playwright).href:'playwright');
 const server=createServer(async(req,res)=>{
  const name=new URL(req.url,'http://local').pathname;
  if(name==='/'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><style>body{background:#121317;color:#eee;font:14px system-ui}</style>
    <aside id="adminSidebar"><nav class="nav"></nav></aside><main id="customer"></main>
    <script>
     const seller=new URL(location.href).searchParams.get('role')==='seller';
     window.MirpanelTeam={role:seller?'seller':'staff',id:'synthetic'};
     window.sounds=0;window.Audio=class{play(){sounds++;return Promise.resolve()}};
     window.reads=[];
     let counts={problems:{count:1,latest:'2026-12-20T10:20:00Z',author:'Fixture product'},'dm:peer':{count:2,latest:'2026-12-20T10:21:00Z',author:'Fixture operator',preview:'Hello'}};
     const peers=[{id:'peer',name:'Fixture operator',role:'owner',online:true}];
     window.fetch=async(url,options={})=>{
      const u=new URL(url,location.origin);
      if(u.pathname.endsWith('/unread'))return Response.json({actor:seller?'test-seller':'test-staff',unread:Object.values(counts).reduce((n,c)=>n+c.count,0),channels:counts});
      if(u.pathname.endsWith('/read')){const {room}=JSON.parse(options.body);reads.push(room);delete counts[room];return Response.json({ok:true});}
      if(u.pathname.endsWith('/me'))return Response.json({csrfToken:'fixture'});
      if(u.pathname==='/api/team/chat')return Response.json({peers,lang:seller?'en':'az',messages:u.searchParams.get('room')==='dm:peer'?[{id:'synthetic-message',author:'Fixture operator',authorKey:'peer',text:seller?'Hello':'Salam',createdAt:'2026-12-20T10:21:00Z'}]:[],problems:[]});
      return Response.json({});
     };
    </script><script src="/team-chat.js"></script>
    <script type="module">import {supportMessage} from '/community-assets/support-chat-ui.js';
    window.confirmation=read=>{const n=supportMessage({id:'sample',sender:'system',body:'✅ Təşəkkürlər, məlumatlar operatora çatdı. Gün ərzində həll ediləcək.',created_at:'2026-12-20T10:21:00Z',read},{});document.querySelector('#customer').replaceChildren(n)};confirmation(false);</script>`);
  }
  const file=name.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+name.slice('/community-assets/'.length):'mirpanel-admin/public'+name;
  if(!/\.(js|css)$/.test(name)){res.writeHead(404);return res.end();}
  try{const data=await readFile(file);res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript');res.end(data);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const output=process.env.MIRPANEL_CHAT_G_SHOTS;
 try{
  if(output)await mkdir(output,{recursive:true});
  for(const [width,role] of [[390,'seller'],[1280,'staff']]){
   const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(5000);
   await page.goto('http://127.0.0.1:'+server.address().port+'/?role='+role);
   const card=page.locator('.sc-support-problem-thanks');
   await card.getByText('Problem qəbul edildi',{exact:true}).waitFor();
   const ticks=card.locator('.sc-receipt');
   assert.equal(await ticks.evaluate(n=>getComputedStyle(n).color),'rgb(138, 143, 152)');
   if(output)await card.screenshot({path:output+'/customer-gray-'+width+'.png',style:'.teamChatIncomingToast{visibility:hidden}'});
   await page.evaluate(()=>confirmation(true));
   assert.equal(await ticks.evaluate(n=>getComputedStyle(n).color),'rgb(59, 158, 255)');
   if(output)await card.screenshot({path:output+'/customer-blue-'+width+'.png',style:'.teamChatIncomingToast{visibility:hidden}'});
   await page.locator('.teamChatBadge').getByText('3',{exact:true}).waitFor();
   assert.equal(await page.locator('.teamChatNav').evaluate(n=>getComputedStyle(n).animationName),'none');
   await page.locator('.teamChatIncomingToast').waitFor();
   assert.equal(await page.evaluate(()=>sounds),1);
   await page.locator('.teamChatNav').click();
   await page.locator('.teamChatChannel.is-problems.is-unread').waitFor();
   assert.equal(await page.locator('.teamChatLang').textContent(),role==='seller'?'🌐 EN':'🌐 AZ');
   await page.getByText('Fixture operator',{exact:true}).first().click();
   await page.locator('.teamChatNewMessages').waitFor();
   assert.equal(await page.locator('.teamChatOriginal').count(),0);
   if(output)await page.screenshot({path:output+'/team-'+width+'.png'});
   await page.reload();
   await page.locator('.teamChatBadge').waitFor();
   assert.equal(await page.evaluate(()=>sounds),0);
   await page.close();
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
