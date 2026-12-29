// DS-1 (4): "yazır" on the real panel: list, header and dots; ten open panels read nothing for it.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {data} from './ds1-data.mjs';
import {openPanel} from './hm1-panel.mjs';

const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
test('typing on screen: three places, returns by itself, ten open panels read nothing',{timeout:110000},async()=>{
 const p=await openPanel(),{pool}=p.h;
 try{
  const d=data(pool,p.h.security),t={};for(const user of ['farid','aysel']){await d.person(user,user==='farid'?'Fərid':'Aysel','Sınaq');t[user]=await d.say(user,'Salam');}
  const say=(user,active=true)=>supportCustomer(pool,{userId:user},'typing',{threadId:t[user],active});
  // A browser keeps six connections to one address: ten panels are five people with two tabs.
  const people=await Promise.all(Array.from({length:5},async()=>{const c=await p.context({reducedMotion:'no-preference'});await p.login(c);return c;})),calls=[],pages=[];
  for(let i=0;i<10;i++){
   const c=people[i%5],page=await c.newPage();page.on('request',r=>{const u=new URL(r.url());if(/\/support\/(list|thread|summary)$/.test(u.pathname))calls.push(u.pathname);});pages.push(page);
  }
  // Two at a time: opening ten full panels at once measures the computer, not the panel.
  for(let i=0;i<10;i+=2)await Promise.all(pages.slice(i,i+2).map(async page=>{await page.goto(p.h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});await page.locator(`.ps-thread[data-thread-id="${t.farid}"]`).waitFor({state:'attached'});await page.waitForFunction(()=>window.mirpanelSupportStreamReady);}));
  const [page]=pages,row=user=>page.locator(`.ps-thread[data-thread-id="${t[user]}"]`);
  await row('farid').evaluate(x=>x.click());await page.locator('.ps-detail .ps-log').getByText('Salam',{exact:true}).waitFor();await wait(2500);
  const height=(await row('farid').boundingBox()).height,order=()=>page.locator('.ps-thread').evaluateAll(x=>x.map(n=>n.dataset.threadId)),was=await order(),unread=await row('aysel').locator('.ps-unread-count').textContent(),time=await row('aysel').locator('.ps-thread-time').textContent();
  calls.length=0;await Promise.all([say('farid'),say('aysel')]);
  await Promise.all(pages.map(x=>x.locator('.ps-thread-typing').nth(1).waitFor({state:'attached'})));
  assert.equal(await row('farid').locator('.ps-thread-typing').textContent(),'yazır');assert.equal(await row('farid').locator('.ps-thread-preview').isVisible(),false);
  assert.equal((await row('farid').boundingBox()).height,height);
  const header=page.locator('.ps-detail .ps-presence'),dots=page.locator('.ps-log .support-typing-bubble');
  assert.equal(await header.textContent(),'yazır');await dots.waitFor();assert.equal((await dots.locator('.sc-bubble').innerText()).trim(),'');assert.equal(await dots.locator('.support-typing-dots i').count(),3);
  assert.notEqual(await dots.locator('i').first().evaluate(x=>getComputedStyle(x).animationName),'none');
  await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await dots.locator('i').first().evaluate(x=>getComputedStyle(x).animationName),'none');
  assert.deepEqual([await order(),await row('aysel').locator('.ps-unread-count').textContent(),await row('aysel').locator('.ps-thread-time').textContent()],[was,unread,time]);
  await wait(1500);assert.deepEqual(calls.filter(x=>!x.endsWith('summary')),[],'typing reads no list in ten open panels');
  if(process.env.MIRPANEL_DS1_SHOTS)await page.screenshot({path:process.env.MIRPANEL_DS1_SHOTS+'/yazir-1280.png'});
  // Stopped: at once when told, by itself when the page was closed.
  await say('farid',false);await row('farid').locator('.ps-thread-typing').waitFor({state:'detached'});assert.notEqual(await header.textContent(),'yazır');await dots.waitFor({state:'detached',timeout:4000});
  await say('farid');await dots.waitFor();
  await supportCustomer(pool,{userId:'farid'},'send',{threadId:t.farid,clientId:randomUUID(),body:'Göndərdim'});
  await page.locator('.ps-log').getByText('Göndərdim',{exact:true}).waitFor();assert.equal(await row('farid').locator('.ps-thread-typing').count(),0);assert.equal(await page.locator('.ps-log .support-typing-bubble').count(),0);
  await row('aysel').locator('.ps-thread-typing').waitFor({state:'detached',timeout:16000});
  assert.deepEqual(p.errors,[]);
 }finally{await p.close();}
});
