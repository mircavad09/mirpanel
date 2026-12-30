// DS-1 (2.3, 2.4) on screen: the customer reports a bound account, the owner replaces it on the real server.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {supportCustomer,supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {data} from './ds1-data.mjs';
import {openPanel} from './hm1-panel.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const shots=process.env.MIRPANEL_DS1_SHOTS;
test('bound account: the form, the problem tab, the swap window and the new account',{timeout:110000},async()=>{
 const p=await openPanel(),{pool}=p.h,user='farid',S='mirpanel_community.';
 try{
  const d=data(pool,p.h.security);await d.person(user,'Fərid','Sınaq');
  const thread=await d.say(user,'Hesab açılmır'),account=await d.account({user}),room=await d.room({user}),fresh=await d.account();
  await pool.query(`update ${S}support_threads set assigned_to='owner',status='in_progress',mode='agent' where id=$1`,[thread]);
  await supportStaff(pool,'owner','send',{threadId:thread,clientId:randomUUID(),problemAction:'prompt',body:'Problem olan məhsulu seçin.'});
  const promptId=(await pool.query(`select id from ${S}support_messages where thread_id=$1 and problem_payload->>'kind'='prompt'`,[thread])).rows[0].id;

  for(const width of [1280,390]){
   const c=await p.context({viewport:{width,height:844}});
   await c.route('**/api/community/support/*',async route=>{
    const r=route.request(),u=new URL(r.url());
    try{return route.fulfill({contentType:'application/json',body:JSON.stringify(await supportCustomer(pool,{userId:user},u.pathname.split('/').at(-1),r.method()==='POST'?JSON.parse(r.postData()):{},Object.fromEntries(u.searchParams)))});}
    catch(e){return route.fulfill({status:e.status||500,contentType:'application/json',body:JSON.stringify({error:e.message})});}
   });
   await c.route('**/ds1-form',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/community-assets/support-chat-next.css"><body style="background:#0b0b0d;color:#eee"><script type="module">import {openProblemForm} from "/community-assets/support-problem-ui.js";const api=async(a,b,q="")=>{const r=await fetch("/api/community/support/"+a+q,b?{method:"POST",body:JSON.stringify(b)}:{}),d=await r.json();if(!r.ok)throw Error(d.error);return d;};openProblemForm({api,threadId:"'+thread+'",promptId:"'+promptId+'",valid:()=>true,complete:()=>{window.sent=true;}});</script>'}));
   const page=await c.newPage();await page.goto(p.h.base+'/ds1-form');
   const form=page.locator('.mp-problem-dialog');await form.getByText('Aktiv · 2').waitFor();
   const text=await form.innerText();assert.match(text,/Spotify Premium/);assert.match(text,/Netflix/);assert.doesNotMatch(text,/RGA|LEG|Admin bağlayıb/);
   assert.ok(await form.evaluate(x=>x.scrollWidth<=x.clientWidth+1));
   if(shots)await page.screenshot({path:`${shots}/problem-formu-${width}.png`});
   if(width===390){
    await form.locator('.mp-problem-choice',{hasText:'Spotify'}).click();await form.locator('textarea').fill('Şifrə yanlışdır');
    await form.locator('input[type=file]').setInputFiles({name:'ekran.png',mimeType:'image/png',buffer:png});await form.locator('.mp-problem-thumb').waitFor();
    if(shots)await page.screenshot({path:`${shots}/problem-yazi-${width}.png`});
    await form.getByRole('button',{name:'Göndər',exact:true}).click();await page.waitForFunction(()=>window.sent);
   }
   await c.close();
  }

  const s=await p.context();await p.login(s);const panel=await s.newPage();await panel.goto(p.h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});
  await panel.getByRole('button',{name:/Problemli/}).first().click();
  const row=panel.locator(`.ps-thread[data-thread-id="${thread}"]`);await row.waitFor();assert.match(await row.textContent(),/Spotify Premium/);assert.doesNotMatch(await panel.locator('body').innerText(),/RGA|LEG[0-9A-F]/);
  await row.click();const dialog=panel.locator('.problemStockDialog');
  await panel.locator('.ps-log .mp-problem-report').waitFor();await panel.waitForTimeout(800);
  if(!await dialog.count())await panel.locator('.ps-log .mp-problem-report').getByRole('button',{name:/Sifarişi aç|Hesabı aç/}).click();
  // BR-1: the same window as for a paid order; an account the admin bound has no payment to refund.
  await dialog.getByText(account.email,{exact:true}).waitFor();assert.doesNotMatch(await dialog.innerText(),/Geri ödəniş|qaytar/i);
  await dialog.getByRole('button',{name:/Hesab həqiqətən xarabdır/}).click();await dialog.getByRole('button',{name:'Stokdan',exact:true}).click();
  await dialog.getByRole('button',{name:/^Stokdan ✓$/}).waitFor();
  if(shots)await panel.screenshot({path:shots+'/problem-evezleme-1280.png'});
  await dialog.getByRole('button',{name:/^Əvəzləməni göndər/}).dblclick();await dialog.getByText('1 sifarişə əvəzləmə göndərildi.').waitFor();
  await dialog.getByRole('button',{name:'Bağla'}).click();await dialog.waitFor({state:'detached'});
  const now=(await pool.query(`select unit_id from ${S}ready_stock_management where user_id=$1 and unit_id=$2`,[user,fresh.unit])).rowCount;assert.equal(now,1,'the customer has the new account');
  assert.equal((await pool.query(`select 1 from ${S}support_problem_reports where thread_id=$1 and resolved_at is null`,[thread])).rowCount,0);
  await panel.locator('.ps-thread-preview',{hasText:'Hesabınız dəyişdirildi · Spotify Premium'}).waitFor({state:'attached'}).catch(async()=>{
   await panel.getByRole('button',{name:/Hamısı/}).first().click();await panel.locator('.ps-thread-preview',{hasText:'Hesabınız dəyişdirildi · Spotify Premium'}).waitFor({state:'attached'});});
  assert.ok(room.id);assert.deepEqual(p.errors,[]);
 }finally{await p.close();}
});
