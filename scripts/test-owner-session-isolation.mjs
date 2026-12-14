
import assert from 'node:assert/strict';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';

// Keep even the bound owner e-mail synthetic in the real-server fixture.
registerHooks({load(url,context,nextLoad){
 const entry=nextLoad(url,context);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")};
}});

if(process.argv[1]===fileURLToPath(import.meta.url))await run();

async function run(){
process.env.NODE_OPTIONS=(process.env.NODE_OPTIONS||'')+' --import='+import.meta.url;
const {startTeamShell}=await import('./team-shell-harness.mjs');
const {createTeamV2}=await import('../mirpanel-admin/team/team-v2.mjs');
const {supportCustomer}=await import('../mirpanel-admin/community/private-support.mjs');

const h=await startTeamShell(),{base,pool}=h;
const v2=createTeamV2(async()=>pool);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const ownerName='Sample Owner',sellerName='Sample Seller',staffName='Sample Staff';
const teamCreds={
 seller:{login:'qa.seller.a',password:'Synthetic-seller-1'},
 staff:{login:'qa.staff',password:'Synthetic-staff-1'}
};
const thread=(await supportCustomer(pool,{userId:'a'},'product-request',{
 clientId:crypto.randomUUID(),productName:'Synthetic product',note:'Synthetic support request'
})).thread.id;
await v2.saveOwnerProfile({firstName:'Sample',lastName:'Owner'});
const actors={};
for(const [role,name] of [['seller','Seller'],['staff','Staff']]){
 const row=(await pool.query('select id from mirpanel_community.team_accounts where login=$1',[teamCreds[role].login])).rows[0];
 actors[role]=row.id;
 await v2.saveProfile({id:row.id,role},{firstName:'Sample',lastName:name});
}
const ctx=await browser.newContext(), page=await ctx.newPage();
page.setDefaultTimeout(7500);
const teamLogin=async role=>{
 const r=await ctx.request.post(base+'/api/team/login',{headers:{Origin:base},data:teamCreds[role]});
 assert.equal(r.status(),200);
};
const denied=r=>assert.ok([401,403].includes(r.status()),'Expected denial, received '+r.status());
try {
 await teamLogin('seller');
 const sellerBeat=page.waitForResponse(r=>r.url().endsWith('/api/team/activity/heartbeat')&&r.ok());
 await page.goto(base+'/team');
 await page.locator('.desktopAdminName').filter({hasText:sellerName}).waitFor();
 for(const path of ['/api/session','/api/admin/state','/api/admin/team/profile','/api/admin/community/support/summary'])
  denied(await ctx.request.get(base+path));
 assert.equal((await ctx.request.get(base+'/api/team/panel/session')).status(),200);
 console.log('T3 PASS');
 const heartbeat=()=>pool.query('select account_id,last_seen_at from mirpanel_community.team_activity where last_seen_at is not null order by account_id');
 await sellerBeat;
 assert.equal((await heartbeat()).rows.length,1);
 const ownerLogin=await ctx.request.post(base+'/api/login',{headers:{Origin:base},data:h.ownerLogin});
 assert.equal(ownerLogin.status(),200);
 await page.goto(base+'/admin.html#canli-destek');
 await page.locator('.desktopAdminName').filter({hasText:ownerName}).waitFor();
 assert.equal(await page.getByText(sellerName,{exact:true}).count(),0);
 assert.equal((await ctx.request.get(base+'/api/admin/team/profile').then(r=>r.json())).key,'owner');
 assert.equal((await ctx.request.get(base+'/api/team/profile').then(r=>r.json())).key??actors.seller,actors.seller);
 console.log('T1 PASS');
 const token=await ctx.request.get(base+'/api/session').then(r=>r.json());
 const send=async(action,input)=>ctx.request.post(base+'/api/admin/community/support/'+action,{
  headers:{Origin:base,'X-CSRF-Token':token.csrfToken},data:{threadId:thread,...input}
 });
 assert.equal((await send('claim',{requestId:crypto.randomUUID()})).status(),200);
 const clientId=crypto.randomUUID();
 assert.equal((await send('send',{clientId,body:'Synthetic owner reply',teamId:actors.seller})).status(),200);
 const row=(await pool.query('select id,team_author_id from mirpanel_community.support_messages where client_id=$1',[clientId])).rows[0];
 assert.equal(row.team_author_id,'owner');
 const received=(await supportCustomer(pool,{userId:'a'},'thread',{}, {id:thread})).messages.find(m=>m.id===row.id);
 assert.equal(received.name,ownerName);
 assert.equal(received.authorKey,'owner');
 console.log('T2 PASS');
 const before=(await heartbeat()).rows;
 await page.reload();await page.locator('.desktopAdminName').filter({hasText:ownerName}).waitFor();
 assert.deepEqual((await heartbeat()).rows,before);
 await teamLogin('staff');
 const beat=page.waitForResponse(r=>r.url().endsWith('/api/team/activity/heartbeat')&&r.ok());
 await page.goto(base+'/team');
 await page.locator('.desktopAdminName').filter({hasText:staffName}).waitFor();
 await beat;
 assert.deepEqual(new Set((await heartbeat()).rows.map(r=>r.account_id)),new Set([actors.seller,actors.staff]));
 const staffSession=await ctx.request.get(base+'/api/team/me').then(r=>r.json());
 denied(await ctx.request.post(base+'/api/team/activity/heartbeat',{headers:{Origin:base,'X-CSRF-Token':staffSession.csrfToken},data:{accountId:actors.seller,visibleSeconds:1}}));
 const adminOnly=await browser.newContext();
 await adminOnly.request.post(base+'/api/login',{headers:{Origin:base},data:h.ownerLogin});
 denied(await adminOnly.request.get(base+'/api/team/profile'));
 denied(await adminOnly.request.get(base+'/api/team/panel/session'));
 await adminOnly.close();
 console.log('T4 PASS');
}finally{await browser.close();await h.close();}

}
