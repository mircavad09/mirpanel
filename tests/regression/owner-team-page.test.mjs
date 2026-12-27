import test from 'node:test';
import assert from 'node:assert/strict';
import {groupOwnerEvents} from '../../mirpanel-admin/public/owner-team-journal.js';
import {createServer} from 'node:net';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {ensureSchema} from '../../mirpanel-admin/community/schema-setup.mjs';

test('sections that prepare their tables at the same moment wait for each other instead of refusing requests for 30 seconds',{timeout:60000},async()=>{
 const f=await shopFixture();
 try{
  const results=await Promise.allSettled(Array.from({length:8},(_,i)=>ensureSchema(f.pool,'fixture-section-'+i,`select pg_sleep(0.25); create table mirpanel_community.fixture_section_${i}(id int);`)));
  assert.deepEqual(results.map(result=>result.reason?.code??'ready'),Array(8).fill('ready'));
  // One failing section must not stop the next one.
  const [broken,next]=await Promise.allSettled([ensureSchema(f.pool,'fixture-broken','select 1/0'),ensureSchema(f.pool,'fixture-after','create table mirpanel_community.fixture_after(id int)')]);
  assert.equal(broken.reason.code,'22012');assert.equal(next.status,'fulfilled');
 }finally{await f.close();}
});

test('groups only consecutive replies by the same person and thread within a Baku day',()=>{
 const make=(id,thread,at,action='support.send')=>({id,thread,created_at:at,action,actor_login:'test'});
 const a=make(5,'a','2026-12-21T00:05:00+04:00');
 const rows=[a,make(4,'a','2026-12-21T00:03:00+04:00'),make(3,'a','2026-12-20T23:59:00+04:00'),make(2,'b','2026-12-20T23:58:00+04:00'),make(1,'a','2026-12-20T23:57:00+04:00')];
 assert.deepEqual(groupOwnerEvents(rows).map(x=>x.count),[2,1,1,1]);
});

test('authenticated browser: team cards, audited menu changes, large journal and non-destructive archive',{timeout:105000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const {port}=probe.address();await new Promise(r=>probe.close(r));
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const h=await startTeamShell({port});let browser;
 try{
  const {rows:[seller]}=await h.pool.query("select id from mirpanel_community.team_accounts where login='qa.seller.a'");
  const {rows:[staff]}=await h.pool.query("select id from mirpanel_community.team_accounts where login='qa.staff'");
  await h.pool.query("update mirpanel_community.team_accounts set blocked=true where login='qa.seller.b'");
  await h.pool.query(`create table if not exists mirpanel_community.team_profiles(account_id uuid primary key,first_name text,last_name text,avatar bytea,avatar_version bigint,lang text,updated_at timestamptz)`);
  await h.pool.query(`insert into mirpanel_community.team_profiles(account_id,first_name,last_name,lang) values($1,'Nümunə','Uzunsoyadlı Satıcı Sınaq Hesabı','en') on conflict(account_id) do nothing`,[seller.id]);
  const {rows:[thread]}=await h.pool.query(`insert into mirpanel_community.support_threads(id,user_id,status) values(gen_random_uuid(),'a','in_progress') returning id`);
  await h.pool.query(`insert into mirpanel_community.team_audit_log(actor_id,actor_login,actor_role,action,target,created_at)
   select $1,'qa.staff','staff',case when n<=2 then 'support.send' else 'support.claim' end,$2,
   (((clock_timestamp() at time zone 'Asia/Baku')::date-(case when n>70 then 1 else 0 end))+time '12:00') at time zone 'Asia/Baku'-n*interval '1 second'
   from generate_series(1,120)n`,[staff.id,thread.id]);
  const login=(who)=>fetch(h.base+'/api/login',{method:'POST',headers:{origin:h.base,'content-type':'application/json'},body:JSON.stringify(who)});
  const denied=await login({username:'qa.staff',password:'Synthetic-staff-1'});const cookie=denied.headers.get('set-cookie').split(';')[0];
  const deny=await fetch(h.base+'/api/admin/team/seller-balance/debit?sellerId='+seller.id,{method:'POST',headers:{cookie,origin:h.base,'content-type':'application/json'},body:'{}'});assert.equal(deny.status,403);
  browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
  const out=process.env.MIRPANEL_OWNER_TEAM_SHOTS;if(out)await mkdir(out,{recursive:true});
  for(const width of [1280,390]){
   const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(8000);
   await page.route('**/*',route=>new URL(route.request().url()).origin===h.base?route.continue():route.abort());
   await page.goto(h.base+'/login.html');await page.locator('#username').fill(h.ownerLogin.username);await page.locator('#password').fill(h.ownerLogin.password);await page.locator('#loginForm button[type=submit]').click();
   await page.waitForURL(/\/admin\.html/);await page.goto(h.base+'/admin.html#ownerTeam');
   const panel=page.locator('#ownerTeamView');await panel.locator('.ownerTeamCard').first().waitFor();
   if(width===1280){
    // The address changes while the panel is still starting: after its boot, before it opens the first view.
    const early=await browser.newPage({storageState:await page.context().storageState()});early.setDefaultTimeout(8000);
    await early.route('**/*',route=>new URL(route.request().url()).origin===h.base?route.continue():route.abort());
    await early.addInitScript(()=>window.addEventListener('DOMContentLoaded',()=>{location.hash='#ownerTeam';}));
    await early.goto(h.base+'/admin.html');await early.locator('#ownerTeamView .ownerTeamCard').first().waitFor();
    await early.close();
   }
   const card=panel.locator('.ownerTeamCard').filter({hasText:'Uzunsoyadlı'});await card.waitFor();
   assert.equal(await card.locator('.ownerTeamStats strong').count(),6);assert.equal(await card.locator('.ownerTeamWeekColumn').count(),7);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   if(out)await (width===390?card:panel).screenshot({path:out+'/team-'+width+'.png'});
   if(width===1280){
    const open=()=>card.getByLabel('Əməliyyatlar').click();await open();
    assert.equal(await card.locator('.ownerTeamMenu button:not(.danger) svg').count(),3);
    await card.getByRole('button',{name:'Şifrəni dəyiş',exact:true}).click();let d=page.getByRole('dialog');
    await d.locator('[name=password]').fill('Synthetic-new-pass-1');await d.locator('[name=repeat]').fill('Synthetic-new-pass-1');await d.getByRole('button',{name:'Yadda saxla'}).click();await d.waitFor({state:'hidden'});
    assert.equal((await login({username:'qa.seller.a',password:'Synthetic-new-pass-1'})).status,200);
    await open();await card.getByRole('button',{name:'Blokla',exact:true}).click();d=page.getByRole('dialog');await d.getByRole('button',{name:'Blokla',exact:true}).click();await card.getByText('Bloklanıb',{exact:true}).waitFor();
    await open();assert.equal(await card.getByRole('button',{name:'Blokla',exact:true}).count(),0);await card.getByRole('button',{name:'Bloku aç',exact:true}).click();d=page.getByRole('dialog');await d.getByRole('button',{name:'Bloku aç',exact:true}).click();await card.getByText('Bloklanıb',{exact:true}).waitFor({state:'hidden'});
   }
   await panel.locator('.ownerTeamHeader').getByRole('button',{name:'Fəaliyyət jurnalı'}).click();const journal=page.locator('.ownerJournalDialog');await journal.getByRole('button',{name:'Mesajlar'}).click();
   // Wait for the filtered request to replace the previous journal page.
   await page.waitForFunction(()=>document.querySelectorAll('.ownerJournalDialog .ownerJournalRow').length===2);
   assert.equal(await journal.locator('.ownerJournalRow').count(),2);
   await journal.getByText('2 cavab yazdı',{exact:true}).waitFor();
   assert.equal((await journal.locator('.ownerJournalRow').first().getByRole('link',{name:'Söhbəti aç →'}).getAttribute('href')).includes('supportThread='),true);
   assert.equal(await journal.innerText().then(s=>s.includes(thread.id)),false);
   await journal.getByRole('button',{name:'Daha köhnə ↓'}).click();await journal.locator('.ownerJournalRow').nth(2).waitFor();
   for(const title of await journal.locator('.ownerJournalEntries h3').allTextContents())assert.doesNotMatch(title,/\b20\d{2}\b/);
   await journal.locator('.ownerJournalEntries h3').filter({hasText:'Dünən'}).waitFor();
   if(out)await journal.screenshot({path:out+'/journal-'+width+'.png'});
   await page.keyboard.press('Escape');
   if(width===390){await card.getByLabel('Əməliyyatlar').click();await card.getByRole('button',{name:'Sil',exact:true}).click();const d=page.getByRole('dialog');await d.getByRole('button',{name:'Bəli, sil'}).click();await card.waitFor({state:'detached'});}
   await page.close();
  }
  const saved=(await h.pool.query('select blocked from mirpanel_community.team_accounts where id=$1',[seller.id])).rows[0];assert.equal(saved.blocked,true);
  const audits=(await h.pool.query("select action,detail from mirpanel_community.team_audit_log where target='qa.seller.a' and action in ('team.password','team.block','team.unblock','team.delete') order by id")).rows;
  assert.deepEqual(audits.map(x=>x.action),['team.password','team.block','team.unblock','team.delete']);assert.equal(JSON.stringify(audits).includes('Synthetic-new-pass-1'),false);
 }finally{await browser?.close();await h.close();}
});
