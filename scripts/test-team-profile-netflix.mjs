// Team header avatar, owner profile upload, team chat avatars, Netflix Şəxsi table (synthetic data only).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';
import {createTeamChat} from '../mirpanel-admin/team/team-chat.mjs';
import {teamRule,filterStaffStock,CLIENT_ROUTES} from '../mirpanel-admin/team/team-access.mjs';
import {saveNetflixRooms,netflixTableSecrets,netflixExtendMonth,netflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';
const {chromium}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../mirpanel-admin/public');
const day=n=>{const d=new Date(Date.now()+4*3600e3);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const f=await supportAdminFixture(),pool=f.pool;let browser,server;
try{
 // ---- server: access rules
 ok(teamRule('seller','POST','/api/admin/payment-ready-stock/netflix-extend',{}).allow===false,'seller +1 ay denied (403)');
 const sr=teamRule('staff','POST','/api/admin/payment-ready-stock/netflix-extend',{});ok(sr.allow&&sr.audit==='stock.netflix-extend','staff +1 ay allowed and audited');
 ok(teamRule('staff','GET','/api/admin/payment-ready-stock/netflix-table',{}).allow===false&&teamRule('seller','GET','/api/admin/payment-ready-stock/netflix-table',{}).allow===false,'PIN/password table owner only');
 ok(CLIENT_ROUTES.staff.some(([m,r])=>m==='POST'&&new RegExp(r).test('/api/admin/payment-ready-stock/netflix-extend'))&&!CLIENT_ROUTES.seller.some(([,r])=>new RegExp(r).test('/api/admin/payment-ready-stock/netflix-extend')),'client routes: staff only');
 const fs1=filterStaffStock({products:[{id:'netflix',costCents:500,plans:[{index:0,profitCents:9,title:'x'}]}],netflixRooms:[{id:'r',name:'1',costCents:5,purchasePrice:3,customer:{name:'Q'}}]});
 ok(!/cost|profit|purchase|maya|qazanc/i.test(JSON.stringify(fs1))&&fs1.netflixRooms[0].customer.name==='Q','team stock answer has no cost / profit');
 // ---- server: secrets + extend on a throwaway DB
 const m=f.db.read('mirpanel-admin/community/netflix-room-stock.sql');await f.db.exec(m);
 const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')}),secret=crypto.randomBytes(32);
 const save=(email,endsOn,rooms)=>saveNetflixRooms(pool,security,secret,'owner',{requestId:crypto.randomUUID(),email,password:'Synthetic-'+email.slice(0,3),endsOn,rooms});
 await save('qa.alpha@example.test',day(2),[{name:'1',pin:'0154'},{name:'2',pin:'0222'}]);
 await save('qa.beta@example.test',day(6),[{name:'1',pin:'1111'}]);
 await save('qa.gamma@example.test',day(40),[{name:'1',pin:'3333'}]);
 const sec=await netflixTableSecrets(pool,security);ok(Object.values(sec.pins).includes('0154')&&Object.values(sec.passwords).includes('Synthetic-qa.'),'owner secrets: PIN and password');
 const mails=Object.fromEntries((await pool.query('select id,account_cipher from mirpanel_community.netflix_room_groups')).rows.map(g=>[g.id,JSON.parse(security.decryptSecret(g.account_cipher)).email]));const rooms=(await netflixRooms(pool,security)).rooms.map(r=>({...r,accountEmail:r.accountEmail||mails[r.groupId]}));const alpha=rooms.find(r=>r.accountEmail==='qa.alpha@example.test');
 const store=createTeamStore(async()=>pool),owner={id:null,login:'owner',role:'owner'};await store.create(owner,{login:'qa.np.staff',password:'Synthetic-staff-8',role:'staff'});
 const ext=await netflixExtendMonth(pool,alpha.groupId,{login:'owner',role:'owner'});
 const want=new Date(day(2)+'T00:00:00Z');want.setUTCMonth(want.getUTCMonth()+1);ok(ext.endsOn===want.toISOString().slice(0,10),'+1 ay moves the date '+ext.endsOn);
 ok((await pool.query("select count(*)::int n from mirpanel_community.team_audit_log where action='stock.netflix-extend' and target=$1",[alpha.groupId])).rows[0].n===1,'+1 ay written to team_audit_log');
 await netflixExtendMonth(pool,'00000000-0000-4000-8000-000000000000',null).then(()=>assert.fail('x'),e=>ok(e.status===404,'unknown account 404'));
 await pool.query("update mirpanel_community.netflix_room_groups set ends_on=$2 where id=$1",[alpha.groupId,day(2)]);
 // ---- server: team chat carries avatar URLs (owner and member)
 const staffAcc=(await pool.query("select id from mirpanel_community.team_accounts where login='qa.np.staff'")).rows[0];const staff={id:staffAcc.id,login:'qa.np.staff',role:'staff'};
 const chat=createTeamChat(async()=>pool,{translate:async t=>t});const v2=createTeamV2(async()=>pool,{security:f.security,chat});await v2.profile(staff);await v2.ownerProfile();
 await pool.query("insert into mirpanel_community.team_profiles(account_id,first_name,last_name,avatar,avatar_version) values($1,'Aysel','Test','\\x89504e47',3) on conflict(account_id) do update set first_name='Aysel',last_name='Test',avatar='\\x89504e47',avatar_version=3",[staff.id]);
 await pool.query("update mirpanel_community.owner_support_profile set first_name='Mir',last_name='Sahib',avatar='\\x89504e47',avatar_version=5 where id");
 if(!(await pool.query('select 1 from mirpanel_community.owner_support_profile where id')).rowCount)await pool.query("insert into mirpanel_community.owner_support_profile(id,first_name,last_name,avatar,avatar_version) values(true,'Mir','Sahib','\\x89504e47',5)");
 await chat.send(staff,{text:'Salam'});await chat.send(staff,{text:'İkinci'});await chat.send({id:'owner',login:'owner',role:'owner'},{text:'Oldu'});
 const list=(await chat.messages({id:'owner',login:'owner',role:'owner'})).messages;
 ok(list[0].avatar==='/api/team/avatar/'+staff.id+'?v=3'&&list.at(-1).avatar==='/api/team/avatar/owner?v=5'&&list[0].author==='Aysel Test','chat messages carry avatar + name');
 // ---- browser: one page for the header, owner profile, team chat and the table
 const uploads=[];let role='owner';
 const roomsPayload={products:[{id:'netflix',title:'Netflix',readyTotal:4,plans:[{index:0,title:'1 ay',signature:'s'}]}],accounts:[],netflixRooms:rooms.map(r=>r.accountEmail==='qa.alpha@example.test'&&r.name==='1'?{...r,endsOn:day(2),deliveryId:crypto.randomUUID(),paidUntil:'2026-12-31',customer:{id:'u1',name:'QA Müştəri',memberNumber:4521}}:r.accountEmail==='qa.alpha@example.test'?{...r,endsOn:day(2)}:r),netflixSheetManual:[],netflixSheetQueue:[]};
 const send=(res,code,body,type='application/json')=>{res.writeHead(code,{'Content-Type':type});res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body));};
 server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://x');const chunks=[];for await(const c of req)chunks.push(c);const raw=Buffer.concat(chunks);
  if(u.pathname==='/page.html'){const team=role==='owner'?'null':JSON.stringify({id:staff.id,login:'qa.np.'+role,role,lang:'az',profile:null,csrfToken:'t',routes:[],views:[]});
   return send(res,200,`<!doctype html><html><head><meta charset="utf-8"></head><body><aside id="adminSidebar"><div class="sidebarBrand"><div class="brandMark small">M</div><div><strong>Mirpanel</strong><span>İdarə paneli</span></div></div><nav class="nav"><button class="navBtn" data-view="communityShop">Balans</button></nav></aside><div id="stock"></div><script>window.MirpanelTeam=${team};</script><script src="/team-i18n.js"></script><script src="/team-v2.js"></script><script src="/team-chat.js"></script><script type="module">import {mountReadyStock} from '/ready-stock-admin.js';const api=async(p,o={})=>{const r=await fetch(p,{method:o.method||'GET',body:o.body,headers:{'Content-Type':'application/json'}});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'x'),{status:r.status});return d;};mountReadyStock(document.getElementById('stock'),api);</script></body></html>`,'text/html; charset=utf-8');}
  if(u.pathname==='/api/team/profile')return send(res,200,role==='owner'?{firstName:'Mir',lastName:'Sahib',displayName:'Mir Sahib',initials:'MS',hasAvatar:uploads.length>0,avatarVersion:uploads.length,email:'owner@example.test'}:{firstName:'Aysel',lastName:'Test',displayName:'Aysel Test',initials:'AT',hasAvatar:false,avatarVersion:0});
  if(u.pathname==='/api/team/avatar'&&req.method==='POST'){uploads.push(raw);return send(res,200,{firstName:'Mir',lastName:'Sahib',displayName:'Mir Sahib',initials:'MS',hasAvatar:true,avatarVersion:uploads.length});}
  if(u.pathname.startsWith('/api/team/avatar/'))return send(res,200,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'),'image/png');
  if(u.pathname==='/api/team/chat'&&req.method==='GET')return send(res,200,{lang:'az',messages:list,unread:0});
  if(u.pathname.startsWith('/api/team/chat'))return send(res,200,{unread:0});
  if(u.pathname==='/api/session'||u.pathname==='/api/team/me')return send(res,200,{csrfToken:'t',role:'admin'});
  if(u.pathname==='/api/admin/payment-ready-stock/netflix-table')return role==='owner'?send(res,200,sec):send(res,403,{error:'no'});
  if(u.pathname==='/api/admin/payment-ready-stock/netflix-extend'){if(role==='seller')return send(res,403,{error:'no'});uploads.extend=(uploads.extend||0)+1;return send(res,200,{ok:true});}
  if(u.pathname==='/api/admin/payment-ready-stock')return send(res,200,roomsPayload);
  if(u.pathname.startsWith('/api/'))return send(res,200,{});
  const file=path.join(root,u.pathname);if(file.startsWith(root)&&fs.existsSync(file)&&fs.statSync(file).isFile())return send(res,200,fs.readFileSync(file),u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'application/octet-stream');
  send(res,404,{error:'nf'});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const [r,w,h] of [['owner',1440,900],['staff',1440,900],['seller',375,812]]){
  role=r;const page=await browser.newPage({viewport:{width:w,height:h}});page.on('dialog',d=>d.accept());
  await page.goto(base+'/page.html');await page.waitForSelector('[data-brand-avatar]',{timeout:8000});
  const sub=await page.locator('.sidebarBrand strong + span').textContent();
  ok(sub===(r==='owner'?'Mir Sahib · Admin':r==='staff'?'Aysel Test · İşçi':'Aysel Test · Satıcı'),r+' header: '+sub);
  ok((await page.locator('.sidebarBrand .brandMark').count())===0&&(await page.locator('[data-brand-avatar]').textContent()).length<=2,r+' header avatar instead of M (initials)');
  if(r==='owner'){
   await page.locator('.teamSettingsNav').click();await page.waitForSelector('.teamSettingsForm');
   const em=page.locator('.teamSettingsForm input[name=email]');ok(await em.inputValue()==='owner@example.test'&&await em.evaluate(e=>e.readOnly),'owner e-mail shown read only');
   const png=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=900;c.height=600;c.getContext('2d').fillRect(0,0,900,600);return c.toDataURL('image/png').split(',')[1];});
   await page.locator('.teamSettingsForm input[type=file]').setInputFiles({name:'a.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.waitForFunction(()=>document.querySelector('[data-brand-avatar] img'),null,{timeout:8000});
   const up=uploads[0];ok(up&&up.subarray(1,4).toString()==='PNG'&&up.readUInt32BE(16)===256&&up.readUInt32BE(20)<=256,'owner photo resized to 256 px before upload');
   ok(await page.locator('[data-brand-avatar] img').count()===1,'header shows the new photo');
   await page.keyboard.press('Escape');
  }
  // team chat avatars
  await page.evaluate(()=>document.querySelector('.teamChatNav,[data-team-chat-open],.teamChatButton')?.click());
  const opened=await page.waitForSelector('.teamChatMsg',{timeout:6000}).then(()=>true,()=>false);
  if(opened){const av=await page.$$eval('.teamChatMsg',ns=>ns.map(n=>({cont:n.classList.contains('is-cont'),img:!!n.querySelector('.teamChatAvatar img'),has:!!n.querySelector('.teamChatAvatar'),w:n.querySelector('.teamChatAvatar')?.getBoundingClientRect().width})));
   ok(av.length===3&&!av[0].cont&&av[1].cont&&!av[2].cont&&av[0].img&&!av[2].has&&Math.round(av[0].w)===32,r+' chat: 32px avatar once per author '+JSON.stringify(av));await page.keyboard.press('Escape');}
  else ok(false,r+' chat panel did not open');
  // Netflix table
  await page.waitForSelector('[data-nf-table] tbody tr',{timeout:8000});
  const heads=await page.$$eval('[data-nf-table] thead th',t=>t.map(x=>x.textContent));
  ok(JSON.stringify(heads)===JSON.stringify(r==='owner'?['Müştəri ID','Otaq və PIN','Gmail','Şifrə','Bitmə tarixi','Status','Müştəri adı']:['Müştəri ID','Otaq və PIN','Gmail','Bitmə tarixi','Status','Müştəri adı']),r+' columns '+heads);
  const first=await page.$$eval('[data-nf-table] tr[data-nf-room]',rs=>rs.map(x=>[...x.cells].map(c=>c.textContent)));
  const sold=first.find(c=>c[0]==='#4521');ok(sold,r+' sold row with customer id');
  if(r==='owner')ok(sold[1]==='1 · 0154'&&sold[3].startsWith('Synthetic-')&&/Kopyala/.test(sold[3]),'owner: room · PIN and visible password + copy');
  else ok(!JSON.stringify(first).includes('0154')&&!JSON.stringify(first).includes('Synthetic-'),r+': no PIN / password');
  const endCell=sold[r==='owner'?4:3],statusCell=sold[r==='owner'?5:4];
  ok(/^\d{1,2} [a-zə]+$/.test(endCell)&&!/\d{4}/.test(endCell),r+' yearless date '+endCell);
  ok(statusCell==='✓ SatılıbÖdənilmiş müddətin sonu: 31 dekabr'&&first.some(c=>c.includes('Boş')),r+' status cells '+statusCell);
  ok(first[0][2]==='qa.alpha@example.test'&&(await page.locator('[data-nf-table] tr.nfGap').count())===2,r+' grouped by Gmail, nearest first, gap rows');
  const soon=await page.$$eval('[data-nf-soon] span',s=>s.map(x=>[x.dataset.nfLevel,x.textContent]));
  ok(soon.length===2&&soon[0][0]==='red'&&soon[0][1].startsWith('qa.alpha')&&soon[1][0]==='yellow'&&soon[1][1].startsWith('qa.beta'),r+' red / yellow block '+JSON.stringify(soon));
  await page.fill('[data-nf-search]','4521');await page.waitForFunction(()=>document.querySelectorAll('[data-nf-table] tr.nfHead').length===1);ok(true,r+' search by customer id');
  await page.fill('[data-nf-search]','');await page.waitForFunction(()=>document.querySelectorAll('[data-nf-table] tr.nfHead').length===3);
  const ext=await page.locator('[data-nf-table] .nfExtend').count();ok(r==='seller'?ext===0:ext===3,r+' +1 ay buttons '+ext);
  if(r==='staff'){const before=uploads.extend||0;await page.locator('[data-nf-table] .nfExtend').first().click();await page.waitForFunction(()=>true);await new Promise(x=>setTimeout(x,400));ok((uploads.extend||0)===before+1,'staff +1 ay sends after confirm');}
  ok(await page.locator('details[data-nf-edit] > summary').textContent()==='Redaktə','old forms kept under Redaktə');
  await page.close();
 }
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser?.close().catch(()=>{});server?.close();await f.close();}
