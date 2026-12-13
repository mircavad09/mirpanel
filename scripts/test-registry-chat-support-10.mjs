// 10-item order: registry expiry backfill + header, team chat bubble/panel/language, sidebar, support header.
// Synthetic data only; Anthropic is never called (translate is a stub).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamChat,CHAT_LANGS} from '../mirpanel-admin/team/team-chat.mjs';
import {saveNetflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {ensureNetflixRegistry,backfillRegistryExpiry,saveRegistryAccounts,parseRegistryText,EXPIRY_BACKFILL,EXPIRY_BACKFILL_COUNT_SQL} from '../mirpanel-admin/community/netflix-registry.mjs';
const {chromium}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
process.env.MIRPANEL_CART_V2_TEST='1';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;console.log('ok -',m);};
const here=path.dirname(fileURLToPath(import.meta.url)),admin=path.resolve(here,'../mirpanel-admin'),root=path.join(admin,'public');
const src=p=>fs.readFileSync(path.join(admin,p),'utf8');
const f=await shopFixture(),pool=f.pool;let browser,server;
try{
 for(const x of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql'])await pool.query(f.db.read('mirpanel-admin/community/'+x));
 await pool.query(f.db.read('supabase/migrations/202611090904_topup_emails.sql'));await pool.query(f.db.read('mirpanel-admin/community/netflix-room-renewal.sql'));
 for(const x of ['netflix-room-legacy.sql','netflix-room-sale.sql','netflix-room-form.sql'])await pool.query(f.db.read('mirpanel-admin/community/'+x));
 await ensureNetflixRegistry(pool);await new Promise(r=>setTimeout(r,800));
 // ---- 1) expiry backfill: infinity -> Baku date of created_at + 1 month; second run changes nothing
 const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')}),secret=crypto.randomBytes(32);
 const saved=await saveNetflixRooms(pool,security,secret,'owner',{requestId:crypto.randomUUID(),email:'qa.inf10@example.test',password:'Synthetic-pw-10',endsOn:'2026-12-31',rooms:[{name:'1',pin:'1111'}]});
 const gid=(await pool.query(`select g.id from mirpanel_community.netflix_room_groups g order by g.created_at desc limit 1`)).rows[0].id;
 await pool.query(`update mirpanel_community.netflix_room_groups set ends_on='infinity',created_at='2026-01-30 22:30:00+00' where id=$1`,[gid]);// = 31 Jan in Baku
 await pool.query(`delete from mirpanel_community.runtime_schema_versions where name=$1`,[EXPIRY_BACKFILL]);// test DB only
 const before=(await pool.query(EXPIRY_BACKFILL_COUNT_SQL)).rows[0].groups;
 const n=await backfillRegistryExpiry(pool);
 const g=(await pool.query(`select ends_on::text e from mirpanel_community.netflix_room_groups where id=$1`,[gid])).rows[0].e;
 const u=(await pool.query(`select distinct stock_ends_on::text e from mirpanel_community.netflix_room_units where group_id=$1`,[gid])).rows.map(r=>r.e);
 const auditRow=(await pool.query(`select metadata from public.payment_audit_log where action='netflix.registry_expiry_backfill' order by id desc limit 1`)).rows[0];
 ok(before>=1&&n===before&&g==='2026-02-28'&&u.join()==='2026-02-28'&&auditRow?.metadata?.groups===n,'1 backfill: 31 Jan (Baku) + 1 month = 28 Feb on group and rooms, audit count '+JSON.stringify({before,n,g,u}));
 const again=await backfillRegistryExpiry(pool);const g2=(await pool.query(`select ends_on::text e from mirpanel_community.netflix_room_groups where id=$1`,[gid])).rows[0].e;
 ok(again===0&&g2===g&&(await pool.query(EXPIRY_BACKFILL_COUNT_SQL)).rows[0].groups===0,'1 second run changes nothing');
 const p=parseRegistryText('qa.nodate10@example.test, Synthetic, pw\nqa.date10@example.test, Synthetic-pw, 09.12.2026');
 ok(p.errors.length===0&&p.rows[0].endsOn===null&&p.rows[0].password==='Synthetic,pw'&&p.rows[1].endsOn==='2026-12-09','1 date optional in registry text');
 await saveRegistryAccounts(pool,security,secret,'owner',{text:'qa.nodate10@example.test, Synthetic-pw-11'});
 const exp=(await pool.query(`select (public.payment_baku_date()+interval '1 month')::date::text e`)).rows[0].e;
 const got=(await pool.query(`select ends_on::text e from mirpanel_community.netflix_room_groups where created_by='owner' order by created_at desc limit 1`)).rows[0].e;
 ok(got===exp&&!src('community/netflix-account-restock.mjs').includes("coalesce($5::date,'infinity')"),'1 new account without date: today + 1 month ('+got+'); restock insert no longer uses infinity');
 // ---- 5) language: old prefs no longer lock; member's 2nd POST -> 403
 const store=createTeamStore(async()=>pool),owner={id:null,login:'owner',role:'owner'};
 const a1=await store.create(owner,{login:'qa.t10.staff',password:'Synthetic-staff-10',role:'staff'});const m1={id:a1.id,login:'qa.t10.staff',role:'staff'};
 const chat=createTeamChat(async()=>pool,{translate:async x=>x});
 await chat.ready();await pool.query(`insert into mirpanel_community.team_chat_prefs(account_id,lang) values($1,'en')`,[a1.id]);
 ok((await chat.messages(m1)).langChosen===false,'5 old prefs row: langChosen=false (picker shows)');
 await chat.setLang(m1,'ur');const second=await chat.setLang(m1,'az').then(()=>0,e=>e.status);
 ok(second===403&&(await chat.messages(m1)).lang==='ur','5 member 2nd POST /api/team/chat/lang -> 403');
 await chat.setMemberLang(a1.id,'hi');ok((await chat.messages(m1)).lang==='hi','5 owner still changes it');
 // ---- browser checks (2, 3, 4, 5 UI, 6, 7)
 const registry={today:'2026-12-13',endingToday:0,endingTomorrow:0,accounts:['a','b'].map((k,i)=>({id:'00000000-0000-4000-8000-00000000000'+i,email:'qa.'+k+'10@example.test',endsOn:'2027-01-0'+(i+1),rooms:1,sold:0,status:'active',password:'Synthetic-'+k,roomList:[{id:'r'+i,name:'1',pin:'1234',customerId:null,customerName:null}]}))};
 let role='owner';const send=(res,code,body,type='application/json')=>{res.writeHead(code,{'Content-Type':type});res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body));};
 const avatarHits=[];
 server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://x');for await(const _ of req);
  if(url.pathname==='/page.html'){const team=role==='owner'?'null':JSON.stringify({login:'qa.t10.staff',role:'staff',lang:'az',profile:null,csrfToken:'t',routes:[],views:[]});// no id, like /api/team/me
   return send(res,200,`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/team-v2.css"></head><body><aside id="adminSidebar" style="width:260px"><div class="sidebarBrand"><div class="brandMark small">M</div><div><strong>Mirpanel</strong><span>İdarə paneli</span></div></div><nav class="nav"><button class="navBtn" data-view="liveSupport">Canlı dəstək</button></nav></aside><div id="reg"></div><script>window.MirpanelTeam=${team};</script><script src="/team-i18n.js"></script><script src="/team-v2.js"></script><script src="/team-chat.js"></script>${role==='owner'?`<script type="module">import {mountNetflixRegistry} from '/netflix-registry-admin.js';const api=async(p,o={})=>{const r=await fetch(p,{method:o.method||'GET',body:o.body});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'x'),{status:r.status});return d;};mountNetflixRegistry(document.getElementById('reg'),api);</script>`:''}</body></html>`,'text/html; charset=utf-8');}
  if(url.pathname==='/api/team/profile')return send(res,200,{displayName:'QA Staff',initials:'QS',hasAvatar:true,avatarVersion:3,key:role==='owner'?'owner':a1.id});
  if(url.pathname.startsWith('/api/team/avatar/')){avatarHits.push(url.pathname);return send(res,200,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'),'image/png');}
  if(url.pathname==='/api/team/chat'&&req.method==='GET')return send(res,200,{lang:'az',langChosen:role==='owner',messages:[{id:'1',authorKey:'x',author:'QA',own:false,avatar:null,createdAt:new Date().toISOString(),lang:'az',text:'salam'}],langs:Object.keys(CHAT_LANGS)});
  if(url.pathname.startsWith('/api/team/chat'))return send(res,200,{unread:0});
  if(url.pathname==='/api/session'||url.pathname==='/api/team/me')return send(res,200,{csrfToken:'t'});
  if(url.pathname==='/api/admin/payment-ready-stock/netflix-table')return send(res,200,{registry});
  if(url.pathname.startsWith('/api/'))return send(res,200,{});
  const file=path.join(root,url.pathname);if(file.startsWith(root)&&fs.existsSync(file)&&fs.statSync(file).isFile())return send(res,200,fs.readFileSync(file),url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'application/octet-stream');
  send(res,404,{error:'nf'});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 let page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto(base+'/page.html');await page.waitForSelector('.netflix-registry-table tr.nrHead');
 const head=await page.evaluate(()=>{const tr=document.querySelector('tr.nrHead'),td=tr.cells[0],s=getComputedStyle(td),b=tr.querySelector('button'),bs=getComputedStyle(b),st=getComputedStyle(tr.querySelector('strong'));
  return {gap:document.querySelectorAll('tr.nrGap').length,h:tr.getBoundingClientRect().height,bg:s.backgroundColor,color:st.color,fs:bs.fontSize,pad:bs.padding,right:td.getBoundingClientRect().right-b.getBoundingClientRect().right};});
 ok(head.gap===0&&head.h<=32&&head.bg==='rgb(27, 30, 33)'&&head.color==='rgb(232, 234, 237)'&&head.fs==='12px'&&head.pad==='2px 8px'&&head.right<20,'2 group header: no gap row, ≤32px, dark bg, light Gmail, small button on the right '+JSON.stringify(head));
 // 6/7 owner sidebar
 const side=await page.evaluate(()=>{const b=document.querySelector('.teamChatNav'),svg=b.querySelector('svg'),l=b.querySelector('.adminMenuLabel');return {gap:l.getBoundingClientRect().left-svg.getBoundingClientRect().right,left:svg.getBoundingClientRect().left-b.getBoundingClientRect().left};});
 ok(side.gap>=0&&side.gap<=14&&side.left<=24,'6 "Komanda çatı": icon + text aligned left '+JSON.stringify(side));
 // 3/4 chat
 await page.locator('.teamChatNav').click();await page.waitForSelector('.teamChatBubble');
 const bub=await page.evaluate(()=>{const p=document.querySelector('.teamChatText'),s=getComputedStyle(p),b=document.querySelector('.teamChatBubble'),bs=getComputedStyle(b);return {wrap:s.overflowWrap,lines:Math.round(p.getBoundingClientRect().height/parseFloat(s.lineHeight||'20')),h:p.getBoundingClientRect().height,lh:s.lineHeight,w:bs.width,bw:b.getBoundingClientRect().width,colMin:getComputedStyle(b.parentElement).minWidth,bubMin:bs.minWidth};});
 ok(bub.wrap==='break-word'&&bub.h<30&&bub.bw<200&&bub.colMin==='0px'&&bub.bubMin==='0px','3 "salam" on one line, break-word, fit-content '+JSON.stringify(bub));
 const pan=await page.evaluate(()=>{const p=document.querySelector('.teamChatPanel'),r=p.getBoundingClientRect();return {right:innerWidth-r.right,top:r.top,radius:getComputedStyle(p).borderTopLeftRadius,w:r.width,grip:!!p.querySelector('.teamChatResize')};});
 const gb=await page.locator('.teamChatResize').boundingBox();await page.mouse.move(gb.x+3,gb.y+200);await page.mouse.down();await page.mouse.move(gb.x-400,gb.y+200);await page.mouse.up();
 const w2=await page.evaluate(()=>[document.querySelector('.teamChatPanel').getBoundingClientRect().width,localStorage.getItem('mirpanel.teamChat.width')]);
 ok(pan.right===12&&pan.top===12&&pan.radius==='14px'&&pan.grip&&w2[0]===720&&w2[1]==='720','4 desktop panel 12px from the edge, rounded, drag clamps to 720 and saves '+JSON.stringify({pan,w2}));
 await page.close();page=await browser.newPage({viewport:{width:390,height:800}});await page.goto(base+'/page.html');await page.waitForSelector('.teamChatNav',{state:'attached'});
 await page.evaluate(()=>window.MirpanelTeamChat.open());await page.waitForSelector('.teamChatPanel');
 const mob=await page.evaluate(()=>{const r=document.querySelector('.teamChatPanel').getBoundingClientRect();return [r.width,r.top,getComputedStyle(document.querySelector('.teamChatResize')).display];});
 ok(mob[0]===390&&mob[1]===0&&mob[2]==='none','4 mobile: full screen, no drag handle '+mob);await page.close();
 // staff: picker + avatar
 role='staff';avatarHits.length=0;page=await browser.newPage({viewport:{width:1440,height:900}});await page.goto(base+'/page.html');
 await page.waitForSelector('[data-brand-avatar] img');
 const av=await page.evaluate(()=>{const u=getComputedStyle(document.querySelector('.brandUser'));return {src:document.querySelector('[data-brand-avatar] img').getAttribute('src'),color:u.color,fs:u.fontSize};});
 ok(av.src==='/api/team/avatar/'+a1.id+'?v=3'&&av.color==='rgb(34, 197, 94)'&&parseFloat(av.fs)>=16,'7 staff sees own photo (key from /api/team/profile), name green and large '+JSON.stringify(av));
 await page.locator('.teamChatNav').click();await page.waitForSelector('.teamChatPick');
 const pick=await page.evaluate(()=>{const b=document.querySelector('.teamChatPick'),r=b.getBoundingClientRect();return {full:r.width===innerWidth&&r.height===innerHeight,labels:[...b.querySelectorAll('button')].map(x=>x.textContent)};});
 ok(pick.full&&pick.labels.join('|')==='Azərbaycan|English|اردو (Urdu)|हिन्दी (Hindi)','5 picker full screen with 4 buttons '+pick.labels.join('|'));
 await page.close();
 // ---- 8, 9, 10: customer header / staff end button (source checks)
 const cust=src('community/public/private-support-customer.js'),staff=src('community/public/private-support-staff.js');
 ok(/filter\(m=>m\.sender==='staff'\)/.test(cust)&&/live30=lastStaffAt>0/.test(cust)&&!/const lastAt=/.test(cust),'8 operator only after a team message, last team message < 30 min');
 ok(/has-operator::before\{display:none/.test(cust)&&/classList\.toggle\('has-operator',!!op\)/.test(cust)&&/if\(op\)logo\?\.remove\(\)/.test(cust),'9 operator: logos hidden, photo instead; bot mode keeps the logo');
 ok(/btn\('Söhbəti bitir',\(\)=>closeThread\(id\)\)/.test(staff)&&/item\('Söhbəti bağla',\(\)=>closeThread\(threadId\)\)/.test(staff),'10 "Söhbəti bitir" uses the same close call as "Söhbəti bağla"');
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser?.close().catch(()=>{});server?.close();await f.close();}
