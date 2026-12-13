// Netflix "Hesab reyestri" table, team chat (4 languages, locked language, WhatsApp-style rows), sidebar icons/avatar.
// Synthetic data only.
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
import {teamRule} from '../mirpanel-admin/team/team-access.mjs';
import {saveNetflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {registryTable,ensureNetflixRegistry} from '../mirpanel-admin/community/netflix-registry.mjs';
const {chromium}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
process.env.MIRPANEL_CART_V2_TEST='1';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../mirpanel-admin/public');
const day=n=>{const d=new Date(Date.now()+4*3600e3);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const f=await shopFixture(),pool=f.pool;let browser,server;
try{
 // ---- 1) registry table (server)
 for(const x of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql'])await pool.query(f.db.read('mirpanel-admin/community/'+x));await pool.query(f.db.read('supabase/migrations/202611090904_topup_emails.sql'));await pool.query(f.db.read('mirpanel-admin/community/netflix-room-renewal.sql'));for(const x of ['netflix-room-legacy.sql','netflix-room-sale.sql','netflix-room-form.sql'])await pool.query(f.db.read('mirpanel-admin/community/'+x));await ensureNetflixRegistry(pool);
 const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')}),secret=crypto.randomBytes(32);
 await saveNetflixRooms(pool,security,secret,'owner',{requestId:crypto.randomUUID(),email:'qa.reg1@example.test',password:'Synthetic-pw-1',endsOn:day(1),rooms:[{name:'2',pin:'2222'},{name:'1',pin:'4321'}]});
 const reg=await registryTable(pool,security);const acc=reg.accounts.find(a=>a.email==='qa.reg1@example.test');
 ok(acc&&acc.password==='Synthetic-pw-1'&&acc.roomList.map(r=>r.name+' · '+r.pin).join('|')==='1 · 4321|2 · 2222'&&acc.roomList.every(r=>r.customerName===null),'registry table: rooms with PIN, password, empty rooms');
 ok(teamRule('staff','GET','/api/admin/payment-ready-stock/netflix-table',{}).allow===false&&teamRule('seller','GET','/api/admin/payment-ready-stock/netflix-table',{}).allow===false,'team session: registry table API 403');
 // ---- 2) chat languages (server)
 ok(JSON.stringify(Object.keys(CHAT_LANGS))==='["az","en","hi","ur"]','chat: only az, en, hi, ur');
 const store=createTeamStore(async()=>pool),owner={id:null,login:'owner',role:'owner'};
 const a1=await store.create(owner,{login:'qa.rc.staff',password:'Synthetic-staff-9',role:'staff'}),a2=await store.create(owner,{login:'qa.rc.old',password:'Synthetic-staff-9',role:'staff'});
 const m1={id:a1.id,login:'qa.rc.staff',role:'staff'},m2={id:a2.id,login:'qa.rc.old',role:'staff'};
 const chat=createTeamChat(async()=>pool,{translate:async x=>x});
 ok((await chat.messages(m1)).langChosen===false,'new member: language not chosen');
 await chat.setLang(m1,'hi');ok((await chat.messages(m1)).langChosen===true,'member chose once');
 await chat.setLang(m1,'en').then(()=>assert.fail('x'),e=>ok(e.status===403,'member changing language: 403'));
 await chat.setLang(m1,'tr').then(()=>assert.fail('x'),e=>ok(e.status===400,'tr rejected'));
 await pool.query("insert into mirpanel_community.team_chat_prefs(account_id,lang) values($1,'ru')",[a2.id]);
 ok((await chat.messages(m2)).langChosen===false,'old ru choice counts as not chosen');await chat.setLang(m2,'ur');ok(true,'old ru member can choose again');
 await chat.setMemberLang(a1.id,'en');ok((await chat.messages(m1)).lang==='en','owner changes member language');
 await chat.setLang({id:'owner',login:'owner',role:'owner'},'az');await chat.setLang({id:'owner',login:'owner',role:'owner'},'en');ok(true,'owner changes own language');
 // ---- browser
 const now=Date.now(),msgs=[
  {id:'1',authorKey:a1.id,author:'Aysel Test',authorRole:'staff',own:false,avatar:null,createdAt:new Date(now-864e5*2).toISOString(),lang:'az',original:'Salam',text:'Salam'},
  {id:'2',authorKey:a1.id,author:'Aysel Test',authorRole:'staff',own:false,avatar:null,createdAt:new Date(now-864e5*2+60e3).toISOString(),lang:'az',original:'İkinci',text:'İkinci',translated:true},
  {id:'3',authorKey:'owner',author:'Mir Sahib',authorRole:'owner',own:true,avatar:null,createdAt:new Date(now).toISOString(),lang:'az',original:'Oldu',text:'Oldu'}];
 let role='owner',chosen=false;const langPosts=[];
 const registry={today:day(0),endingToday:0,endingTomorrow:1,accounts:[{id:acc.id,email:acc.email,endsOn:'2027-01-09',rooms:2,sold:1,status:'active',password:'Synthetic-pw-1',roomList:[{id:'r1',name:'1',pin:'4321',customerId:'2273',customerName:'QA Müştəri'},{id:'r2',name:'2',pin:'2222',customerId:null,customerName:null}]},{id:crypto.randomUUID(),email:'qa.reg2@example.test',endsOn:'2027-01-01',rooms:1,sold:0,status:'active',password:'Synthetic-pw-2',roomList:[{id:'r3',name:'1',pin:'1111',customerId:null,customerName:null}]}]};
 const send=(res,code,body,type='application/json')=>{res.writeHead(code,{'Content-Type':type});res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body));};
 server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://x');const chunks=[];for await(const c of req)chunks.push(c);const raw=Buffer.concat(chunks).toString();
  if(u.pathname==='/page.html'){const team=role==='owner'?'null':JSON.stringify({id:a1.id,login:'qa.rc.staff',role:'staff',lang:'az',profile:null,csrfToken:'t',routes:[],views:[]});
   return send(res,200,`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/team-v2.css"></head><body><aside id="adminSidebar" style="width:260px"><div class="sidebarBrand"><div class="brandMark small">M</div><div><strong>Mirpanel</strong><span>İdarə paneli</span></div></div><nav class="nav"><button class="navBtn" data-view="liveSupport">Canlı dəstək</button><button class="navBtn" data-view="communityShop">Balans</button></nav></aside><div id="reg"></div><script>window.MirpanelTeam=${team};</script><script src="/team-i18n.js"></script><script src="/team-v2.js"></script><script src="/team-chat.js"></script>${role==='owner'?`<script type="module">import {mountNetflixRegistry} from '/netflix-registry-admin.js';const api=async(p,o={})=>{const r=await fetch(p,{method:o.method||'GET',body:o.body,headers:{'Content-Type':'application/json'}});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'x'),{status:r.status});return d;};mountNetflixRegistry(document.getElementById('reg'),api);</script>`:''}</body></html>`,'text/html; charset=utf-8');}
  if(u.pathname==='/api/team/profile')return send(res,200,{firstName:'Səmayə',lastName:'Cəfərzadə-Uzunsoyadlı-Test',displayName:'Səmayə Cəfərzadə-Uzunsoyadlı-Test',initials:'SC',hasAvatar:true,avatarVersion:1});
  if(u.pathname.startsWith('/api/team/avatar/'))return send(res,404,{error:'no'});
  if(u.pathname==='/api/team/chat'&&req.method==='GET')return send(res,200,{lang:'az',langChosen:role==='owner'||chosen,messages:role==='owner'?msgs:msgs.map(m=>({...m,own:m.authorKey===a1.id})),langs:Object.keys(CHAT_LANGS)});
  if(u.pathname==='/api/team/chat/lang'){langPosts.push(JSON.parse(raw));if(role!=='owner'&&chosen)return send(res,403,{error:'locked'});chosen=true;return send(res,200,{ok:true});}
  if(u.pathname.startsWith('/api/team/chat'))return send(res,200,{unread:0});
  if(u.pathname==='/api/session'||u.pathname==='/api/team/me')return send(res,200,{csrfToken:'t'});
  if(u.pathname==='/api/admin/payment-ready-stock/netflix-table')return role==='owner'?send(res,200,{pins:{},passwords:{},registry}):send(res,403,{error:'no'});
  if(u.pathname.startsWith('/api/'))return send(res,200,{});
  const file=path.join(root,u.pathname);if(file.startsWith(root)&&fs.existsSync(file)&&fs.statSync(file).isFile())return send(res,200,fs.readFileSync(file),u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'application/octet-stream');
  send(res,404,{error:'nf'});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const r of ['owner','staff']){
  role=r;const page=await browser.newPage({viewport:{width:1440,height:900}});page.on('dialog',d=>d.accept());
  await page.goto(base+'/page.html');await page.waitForSelector('[data-brand-avatar]');await page.waitForSelector('.teamChatNav');
  if(r==='owner'){
   await page.waitForSelector('.netflix-registry-table tr[data-room]');
   const heads=await page.$$eval('.netflix-registry-table thead th',t=>t.map(x=>x.textContent));ok(heads.join(', ')==='Müştəri ID, Otaq və PIN, Gmail, Şifrə, Bitmə tarixi, Müştəri adı','registry headers exact: '+heads);
   const txt=await page.locator('.netflix-registry-table').textContent();ok(!txt.includes('•')&&!/göstər/.test(txt)&&!/5\/5|Status/.test(txt),'no ••• / göstər / status');
   const rows=await page.$$eval('.netflix-registry-table tr[data-room]',rs=>rs.map(x=>[...x.cells].map(c=>c.textContent)));
   ok(rows[0][2]==='qa.reg2@example.test'&&rows[0][4]==='1 yanvar','sorted by end date, yearless "1 yanvar"');
   const bound=rows.find(c=>c[0]==='2273');ok(bound&&bound[1]==='1 · 4321'&&bound[3].startsWith('Synthetic-pw-1')&&bound[4]==='9 yanvar'&&bound[5]==='QA Müştəri','bound room row: '+bound);
   ok(!rows.some(c=>/\d{4}$/.test(c[4])),'no year in dates');
   ok(rows.filter(c=>c[5]==='Boş').length===2&&rows.find(c=>c[5]==='Boş')[0]==='—','empty rooms: "—" and green "Boş"');
   ok(await page.locator('.netflix-registry-table tr.nrGap').count()===1&&await page.locator('.netflix-registry-table tr.nrHead button',{hasText:'Sıfırla və satışa çıxar'}).count()===2,'gap row between Gmails, reset button in the group header');
   ok(await page.locator('.netflix-registry-table .nrCopy').count()===3,'copy icon next to each password');
   await page.fill('input[type=search]','2273');await page.waitForFunction(()=>document.querySelectorAll('.netflix-registry-table tr.nrHead').length===1);ok(true,'search by customer id');
   await page.fill('input[type=search]','QA Müştəri');await page.waitForFunction(()=>document.querySelectorAll('.netflix-registry-table tr.nrHead').length===1);ok(true,'search by customer name');
   ok(await page.getByText('Toplu əlavə').count()===1&&await page.getByText('Bu gün bitənlər (0)').count()===1,'bulk add and today/tomorrow blocks kept');
  }
  // 3) menu
  const menu=await page.evaluate(()=>{const a=document.querySelector('[data-brand-avatar]'),cs=getComputedStyle(a),u=document.querySelector('.brandUser'),us=getComputedStyle(u);return {chat:!!document.querySelector('.teamChatNav svg'),set:!!document.querySelector('.teamSettingsNav svg'),w:a.getBoundingClientRect().width,h:a.getBoundingClientRect().height,of:cs.overflow,br:cs.borderRadius,dot:!!document.querySelector('.brandOnline'),dotW:document.querySelector('.brandOnline').getBoundingClientRect().width,fs:us.fontSize,fw:us.fontWeight,ws:us.whiteSpace,to:us.textOverflow,initials:a.textContent};});
  ok(menu.chat&&menu.set,r+' menu: svg icons on Komanda çatı and Tənzimləmələr');
  ok(menu.w===40&&menu.h===40&&menu.of==='hidden'&&menu.br==='50%'&&menu.dot&&menu.dotW===10,r+' avatar 40x40 round, overflow hidden, online dot '+JSON.stringify(menu));
  ok(menu.initials==='SC','image failed -> initials');
  ok(menu.fs==='14px'&&Number(menu.fw)>=700&&menu.ws==='nowrap'&&menu.to==='ellipsis',r+' name line 14px bold one line ellipsis');
  // 2) chat UI
  await page.locator('.teamChatNav').click();
  if(r==='staff'){await page.waitForSelector('.teamChatPick');const btns=await page.$$eval('.teamChatPick button',b=>b.map(x=>x.dataset.lang));ok(btns.join()==='az,en,hi,ur','first visit picker: 4 languages');
   ok(await page.locator('.teamChatPanel select').count()===0,'member: no "Mənim dilim" select');await page.locator('.teamChatPick button[data-lang=hi]').click();await page.waitForFunction(()=>!document.querySelector('.teamChatPick'));ok(langPosts.at(-1).lang==='hi','language saved once');}
  else{const opts=await page.$$eval('.teamChatPanel select option',o=>o.map(x=>x.value));ok(opts.join()==='az,en,hi,ur','owner select: 4 languages');}
  await page.waitForSelector('.teamChatMsg');
  const html=await page.locator('.teamChatPanel').innerHTML();ok(!/Orijinalı göstər|Show original|Tərcüməni göstər/.test(html),r+' no "Orijinalı göstər" in DOM');
  const g=await page.evaluate(()=>{const ms=[...document.querySelectorAll('.teamChatMsg')];const first=ms.find(m=>!m.classList.contains('is-own'));const n=first.querySelector('.teamChatName'),b=first.querySelector('.teamChatBubble');
   return {nameAbove:n&&n.getBoundingClientRect().bottom<=b.getBoundingClientRect().top+1&&!b.contains(n),bubbles:[...document.querySelectorAll('.teamChatBubble')].map(x=>x.textContent),times:[...document.querySelectorAll('.teamChatTime')].map(x=>x.textContent),days:[...document.querySelectorAll('.teamChatDay')].map(x=>x.textContent),
    own:ms.filter(m=>m.classList.contains('is-own')).map(m=>({av:!!m.querySelector('.teamChatAvatar'),name:!!m.querySelector('.teamChatName'),right:m.querySelector('.teamChatBubble').getBoundingClientRect().right>innerWidth-80})),cont:ms.map(m=>[m.classList.contains('is-cont'),!!m.querySelector('.teamChatName'),!!m.querySelector('.teamChatAvatar img,.teamChatAvatar')&&m.querySelector('.teamChatAvatar')?.textContent])};});
  ok(g.nameAbove,r+' name above the bubble, outside it');
  ok(g.times.every(x=>/^\d{2}:\d{2}$/.test(x))&&!g.bubbles.some(x=>/\d{2}-\d{2}|\d{2}\.\d{2}\./.test(x.replace(/\d{2}:\d{2}$/,''))),r+' bubble time HH:MM only '+g.times);
  ok(g.days.length===2&&g.days[1]==='Bu gün'&&/^\d{1,2} [a-zə]+$/.test(g.days[0]),r+' day separators '+g.days);
  ok(g.own.length>=1&&g.own.every(o=>!o.av&&!o.name&&o.right),r+' own messages right, no avatar / name');
  if(r==='owner')ok(g.cont[1][0]===true&&g.cont[1][1]===false&&g.cont[1][2]==='','same author: avatar and name only on the first');
  await page.close();
 }
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser?.close().catch(()=>{});server?.close();await f.close();}
