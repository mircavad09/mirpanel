// 390px touch (synthetic): owner, staff and seller desks. Earlier T7 (synthetic): owner admin desk and staff (team) desk — "/" opens the list, a new reply shows at once and after reload.
import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {supportAdminFixture} from './support-admin-fixture.mjs';import {supportCustomer,supportStaff} from '../mirpanel-admin/community/private-support.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
const f=await supportAdminFixture(),S='mirpanel_community.';let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};

await f.pool.query(`insert into "user"(id,name,email,"emailVerified") values('cq','Sintetik Müştəri','cq@example.test',true)`);
const id=(await supportCustomer(f.pool,{userId:'cq',guestHash:null},'start')).thread.id;await supportCustomer(f.pool,{userId:'cq',guestHash:null},'send',{threadId:id,clientId:randomUUID(),topic:'payment'});
const store=createTeamStore(async()=>f.pool);await store.ready();const v2=createTeamV2(async()=>f.pool);await v2.templates();
const created=await store.create({id:null,login:'owner',role:'owner'},{login:'qa.t7.staff',password:'Synthetic-t7-1',role:'staff'});const staffId=created.id||created.account?.id;const sellerMade=await store.create({id:null,login:'owner',role:'owner'},{login:'qa.t7.seller',password:'Synthetic-t7-2',role:'seller',products:['ordinary']});const sellerId=sellerMade.id||sellerMade.account?.id;
const reply=(res,d,s=200)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(d));};
const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://l'),p=u.pathname,q=Object.fromEntries(u.searchParams),who=(/who=(staff|seller)/.exec(req.headers.cookie||'')||[])[1]||'owner';
 let body={};if(req.method!=='GET'){let raw='';for await(const x of req)raw+=x;body=JSON.parse(raw||'{}');}
 const actor=who==='staff'?{id:staffId,login:'qa.t7.staff',role:'staff'}:who==='seller'?{id:sellerId,login:'qa.t7.seller',role:'seller'}:{id:null,login:'owner',role:'owner'};
 // The real rule: the staff address knows staff and sellers only, the owner has a separate one.
 const owned=p.startsWith('/api/admin/team/'),route=owned?'/api/team/'+p.slice(16):p;
 if(route.startsWith('/api/team/')&&owned!==(who==='owner'))return reply(res,{error:'Sessiya bitib. Yenidən daxil ol.',code:'TEAM_SESSION_REQUIRED'},owned?403:401);
 if(p==='/api/session'||p==='/api/team/me')return reply(res,{csrfToken:'tok-'+who});
 const pr=route.match(/^\/api\/team\/personal-replies(?:\/([0-9a-f-]{36}))?$/);
 if(pr){if(req.method!=='GET'&&req.headers['x-csrf-token']!=='tok-'+who)return reply(res,{error:'csrf'},403);
  try{if(req.method==='GET')return reply(res,{replies:await v2.personalReplies(actor),editable:true});if(req.method==='POST')return reply(res,await v2.savePersonalReply(actor,null,body),201);if(req.method==='PATCH')return reply(res,await v2.savePersonalReply(actor,pr[1],body));if(req.method==='DELETE')return reply(res,await v2.removePersonalReply(actor,pr[1]));}catch(e){return reply(res,{error:e.message},e.status||500);}}
 if(p.startsWith('/api/admin/community/support/'))return reply(res,await supportStaff(f.pool,'owner',p.split('/').pop(),body,q,{adminTimeline:false}));
 if(p==='/admin.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#0b0d0f;color:#eee;font:15px system-ui}</style><section id="liveSupportView"></section>'+(who==='owner'?'':'<script>window.MirpanelTeam='+JSON.stringify({id:(who==='staff'?staffId:sellerId),role:who,csrfToken:'tok-'+who})+'</script>')+'<script src="/team-v2.js"></script><script type="module" src="/admin-private-support.js"></script>');}
 if(p.startsWith('/api/'))return reply(res,{});
 const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):fs.existsSync('mirpanel-admin/public'+p)?'mirpanel-admin/public'+p:'.'+p;
 if(file.includes('..')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':(file.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8'});res.end(fs.readFileSync(file));
}catch(e){reply(res,{error:e.message},e.status||500);}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{for(const who of ['owner','staff','seller']){const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});await ctx.addCookies([{name:'who',value:who,url:origin}]);
  const page=await ctx.newPage();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const open=async()=>{await page.goto(origin+'/admin.html#canli-destek');await page.locator('.ps-thread').first().waitFor({state:'attached'});await page.waitForTimeout(800);if(!(await page.locator('.ps-detail textarea').first().isVisible().catch(()=>false)))await page.locator('.ps-thread').first().tap();await page.locator('.ps-detail textarea').first().waitFor();};
  const row=t=>page.locator('.sc-template-row',{has:page.locator('.sc-template',{hasText:t})});
  await open();const box=page.locator('.ps-detail textarea').first();await box.fill('');await box.type('/');
  await page.locator('.sc-template-sheet:not([hidden]) .sc-template').first().waitFor();ok((await page.locator('.sc-template-row .sc-template').count())===4,who+' slash list');
  // tap an item right after the list's own refresh: text goes into the input
  await page.waitForTimeout(400);await page.locator('.sc-template-row .sc-template').nth(2).tap();ok((await box.inputValue())===(await v2.personalReplies(who==='owner'?{id:null,role:'owner'}:{id:who==='staff'?staffId:sellerId,role:who}))[2].text,who+' tap fills input');
  // ⚡ button, + Yeni (tap), save
  await page.locator('.sc-templates-button').tap();await page.locator('.sc-template-add').tap();await page.locator('.sc-template-editor textarea').fill('Sintetik mobil '+who);await page.locator('.sc-template-save').tap();
  await row('Sintetik mobil '+who).waitFor();ok(true,who+' + Yeni works');
  // ✏️ edit (tap)
  await row('Sintetik mobil '+who).locator('.sc-template-tool').first().tap();await page.locator('.sc-template-editor textarea').fill('Dəyişdi mobil '+who);await page.locator('.sc-template-save').tap();
  await row('Dəyişdi mobil '+who).waitFor();ok(!(await row('Sintetik mobil '+who).count()),who+' ✏️ works');
  await page.screenshot({path:'payment-test-artifacts/support-375/quick-replies-390-'+who+'.png'});
  // 🗑 delete (tap)
  await row('Dəyişdi mobil '+who).locator('.sc-template-tool').nth(1).tap();await row('Dəyişdi mobil '+who).waitFor({state:'detached'});ok(true,who+' 🗑 works');
  ok(!(await v2.personalReplies(who==='owner'?{id:null,role:'owner'}:{id:who==='staff'?staffId:sellerId,role:who})).some(x=>/mobil/.test(x.text)),who+' server state matches');
  ok(errors.length===0,errors.join('|'));await ctx.close();console.log('PASS 390 '+who);}
}finally{await browser.close();server.close();await f.close();}
console.log('test-quick-replies-mobile PASS',checks);
