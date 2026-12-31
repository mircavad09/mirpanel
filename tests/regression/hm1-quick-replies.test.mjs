// HM-1: a quick reply is saved for the account whose panel is open. Real server, real panel, synthetic accounts.
import assert from 'node:assert/strict';
import test from 'node:test';
import {openPanel,ONCE,STAFF,SELLER} from './hm1-panel.mjs';

let p;
test.before(async()=>{p=await openPanel();},{timeout:60000});
test.after(async()=>{await p?.close();},{timeout:20000});
test.afterEach(()=>{assert.deepEqual(p.errors.splice(0),[]);});

// Add, edit, delete in the window itself; every result is checked again after a reload.
async function useWindow(page,name,reopen){
 const first='Sınaq cavabı '+name+'\nikinci sətir',second='Dəyişdi '+name;
 await page.locator('.sc-template-add').click();
 await page.locator('.sc-template-editor textarea').fill(first);await page.locator('.sc-template-save').click();
 await p.row(page,'Sınaq cavabı '+name).waitFor();
 await reopen();const added=p.row(page,'Sınaq cavabı '+name);await added.waitFor();
 assert.equal(await added.locator('.sc-template').textContent(),first,name+' keeps the lines');
 await added.locator('.sc-template-tool').first().click();
 await page.locator('.sc-template-editor textarea').fill(second);await page.locator('.sc-template-save').click();
 await p.row(page,second).waitFor();
 await reopen();const edited=p.row(page,second);await edited.waitFor();assert.equal(await added.count(),0);
 await edited.locator('.sc-template-tool').nth(1).click();await edited.waitFor({state:'detached'});
 await reopen();assert.equal(await edited.count(),0,name+' stays deleted');
}

test('owner, staff and a newly created account add, edit and delete',{timeout:100000},async()=>{
 const owner=await p.context();await p.login(owner);
 const session=await (await owner.request.get(p.h.base+'/api/session',{headers:ONCE})).json();
 const made=await owner.request.post(p.h.base+'/api/admin/team/accounts',{headers:{origin:p.h.base,'x-csrf-token':session.csrfToken,...ONCE},data:{login:'qa.fresh',password:'Synthetic-fresh-1',role:'staff'}});
 assert.equal(made.status(),201);
 for(const [context,path,name,who] of [[owner,'/admin.html','sahib'],[null,'/team','isci',STAFF],[null,'/team','yeni',{username:'qa.fresh',password:'Synthetic-fresh-1'}]]){
  const c=context||await p.context();if(who)await p.login(c,who);
  const page=await c.newPage(),open=async()=>{await p.chat(page,path);await p.list(page);};
  await open();await useWindow(page,name,open);await c.close();
 }
});

test('a seller adds, edits and deletes in the same window, in English',{timeout:60000},async()=>{
 const c=await p.context();await p.login(c,SELLER);const page=await c.newPage();
 const open=async()=>{
  await page.goto(p.h.base+'/team',{waitUntil:'load'});await page.waitForFunction(()=>window.MirpanelPersonalReplies);
  // Sellers have no customer chat: the shared composer is placed on their own panel.
  await page.evaluate(async()=>{
   const {supportComposer}=await import('/community-assets/support-chat-ui.js');
   const form=document.createElement('form'),text=document.createElement('textarea'),send=document.createElement('button');
   form.id='hm1';form.style.cssText='position:fixed;left:20px;right:20px;bottom:20px;z-index:9999;background:#111';send.type='submit';form.append(text,send);form.onsubmit=e=>e.preventDefault();document.body.append(form);
   supportComposer(form,text,{state:{},error(){},templates:o=>window.MirpanelSupportTemplates(o)});
  });
  await page.locator('#hm1 .sc-templates-button').click();await page.locator('.sc-template-add').waitFor();
 };
 await open();await useWindow(page,'satici',open);
 const id=await p.id('qa.seller.a');
 await p.h.pool.query("insert into mirpanel_community.account_quick_replies(id,account_key,text) select gen_random_uuid(),$1,'Dolu '||n from generate_series(1,50-(select count(*)::int from mirpanel_community.account_quick_replies where account_key=$1)) n",['team:'+id]);
 await open();await page.locator('.sc-template-add').click();await page.locator('.sc-template-editor textarea').fill('One too many');await page.locator('.sc-template-save').click();
 assert.equal(await until(page),'You can keep up to 50 quick replies. Delete one first.');
 await c.close();
});
async function until(page){const e=page.locator('.sc-template-error:not([hidden])');await e.waitFor();return e.textContent();}

test('a saved reply shows at once even when the chat redraws meanwhile or an older list answers late',{timeout:60000},async()=>{
 const c=await p.context();await p.login(c,STAFF);const page=await c.newPage();
 await page.goto(p.h.base+'/team',{waitUntil:'load'});await page.waitForFunction(()=>window.MirpanelPersonalReplies);
 // The same chat state in a rebuilt composer: what the live chat does on read receipts and new messages.
 const mount=()=>page.evaluate(async()=>{
  const {supportComposer}=await import('/community-assets/support-chat-ui.js');window.__state??={};document.getElementById('hm1')?.remove();
  const form=document.createElement('form'),text=document.createElement('textarea'),send=document.createElement('button');
  form.id='hm1';form.style.cssText='position:fixed;left:20px;right:20px;bottom:20px;z-index:9999;background:#111';send.type='submit';form.append(text,send);form.onsubmit=e=>e.preventDefault();document.body.append(form);
  supportComposer(form,text,{state:window.__state,error(){},templates:o=>window.MirpanelSupportTemplates(o)});
 });
 const URL_='**/api/team/personal-replies*',gate=()=>{let open;const wait=new Promise(r=>open=r);return {wait,open};};
 const visible=text=>page.locator('#hm1 .sc-template-row',{hasText:text}).waitFor();
 // 1. The chat is rebuilt while the save is on its way; the save answers before the new window has its list.
 const post=gate(),list=gate(),asked=gate();let hold=false;
 const slow=async route=>{
  if(route.request().method()==='POST'){const r=await route.fetch();await post.wait;return route.fulfill({response:r});}
  if(!hold)return route.continue();
  hold=false;const r=await route.fetch();asked.open();await list.wait;return route.fulfill({response:r});
 };
 await mount();await page.locator('#hm1 .sc-templates-button').click();await page.locator('#hm1 .sc-template-add').waitFor();await page.waitForLoadState('networkidle').catch(()=>{});
 await page.route(URL_,slow);
 // A list request that started before the save answers after it.
 hold=true;await page.evaluate(()=>{void window.MirpanelSupportTemplates({fresh:true});});await asked.wait;
 await page.locator('#hm1 .sc-template-add').click();await page.locator('#hm1 .sc-template-editor textarea').fill('Yenidən çəkiləndə');
 const saved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('personal-replies'));
 await page.locator('#hm1 .sc-template-save').click();await mount();
 post.open();await saved;await page.waitForTimeout(300);list.open();
 await visible('Yenidən çəkiləndə');await page.waitForTimeout(500);await visible('Yenidən çəkiləndə');
 assert.equal(await page.locator('#hm1 .sc-template-row',{hasText:'Yenidən çəkiləndə'}).count(),1);
 await page.unroute(URL_,slow);await c.close();
});

test('two sign-ins in one browser: each panel writes to its own account only',{timeout:80000},async()=>{
 const c=await p.context();await p.login(c);await p.login(c,STAFF);
 const staffKey='team:'+await p.id('qa.staff'),pages={};
 for(const [name,path] of [['owner','/admin.html'],['staff','/team']]){pages[name]=await c.newPage();await p.chat(pages[name],path);await p.list(pages[name]);}
 for(const name of ['owner','staff']){
  const page=pages[name];await page.locator('.sc-template-add').click();
  await page.locator('.sc-template-editor textarea').fill('Yalnız '+name);await page.locator('.sc-template-save').click();await p.row(page,'Yalnız '+name).waitFor();
 }
 const owner=await p.rows('owner'),staff=await p.rows(staffKey);
 assert.ok(owner.includes('Yalnız owner')&&!owner.includes('Yalnız staff'));
 assert.ok(staff.includes('Yalnız staff')&&!staff.includes('Yalnız owner'));
 // Another account's reply can be neither changed nor deleted, from either side.
 const ids=Object.fromEntries((await p.h.pool.query("select account_key,id from mirpanel_community.account_quick_replies where text in ('Yalnız owner','Yalnız staff')")).rows.map(x=>[x.account_key,x.id]));
 for(const [page,foreign] of [[pages.owner,ids[staffKey]],[pages.staff,ids.owner]]){
  const kinds=await page.evaluate(async id=>[await window.MirpanelPersonalReplies.edit(id,'Yad').catch(e=>e.status),await window.MirpanelPersonalReplies.remove(id).catch(e=>e.status)],foreign);
  assert.deepEqual(kinds,[404,404]);
 }
 assert.deepEqual(await p.rows('owner'),owner);assert.deepEqual(await p.rows(staffKey),staff);
 // The staff address still refuses the owner's sign-in.
 const only=await p.context();await p.login(only);
 assert.equal((await only.request.get(p.h.base+'/api/team/personal-replies',{headers:ONCE})).status(),401);
 await only.close();await c.close();
});

test('the owner panel never asks the staff address',{timeout:90000},async()=>{
 const c=await p.context();await p.login(c);const page=await c.newPage(),wrong=[],refused=[];
 page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/team/')&&!u.pathname.startsWith('/api/team/avatar/'))wrong.push(r.method()+' '+u.pathname);});
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/admin/team/')&&[401,403].includes(r.status()))refused.push(u.pathname);});
 await p.chat(page,'/admin.html');await p.list(page);
 const views=await page.locator('.navBtn[data-view]').evaluateAll(list=>[...new Set(list.map(x=>x.dataset.view))]);
 assert.ok(views.length>8,'views: '+views);
 for(const view of views){await page.locator('.navBtn[data-view="'+view+'"]').first().evaluate(x=>x.click());await page.waitForTimeout(350);}
 // Komanda → a seller's prices, the team chat and the settings page.
 await page.goto(p.h.base+'/admin.html#komanda',{waitUntil:'domcontentloaded'});
 const prices=page.getByRole('button',{name:'Qiymətlər'}).first();await prices.waitFor({state:'attached'});
 const answer=page.waitForResponse(r=>r.url().includes('/seller-finance?'));
 await prices.evaluate(x=>x.click());assert.equal((await answer).status(),200,'seller prices open for the owner');
 await page.keyboard.press('Escape');
 await page.locator('.teamChatNav').first().evaluate(x=>x.click());await page.waitForTimeout(500);
 await page.evaluate(()=>window.MirpanelTeamV2.openSettings());await page.waitForTimeout(700);
 assert.deepEqual([...new Set(wrong)],[]);assert.deepEqual([...new Set(refused)],[]);
 await c.close();
});
