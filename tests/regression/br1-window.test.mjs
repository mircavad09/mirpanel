// BR-1 (A) on screen: every problem opens the same replacement window. An account the admin bound is replaced by hand
// or from the stock; staff read it but do not change it. Real server, synthetic people and accounts only.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {supportCustomer,supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {data,day} from './ds1-data.mjs';
import {openPanel,STAFF,SELLER} from './hm1-panel.mjs';

const image='/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB/8AACwgAAQABAQERAP/EABQAAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AFT/2Q==';
const S='mirpanel_community.',shots=process.env.MIRPANEL_BR1_SHOTS;
const problems=page=>page.locator('dialog.problemStockDialog');
async function setup(){
 const p=await openPanel(),{pool}=p.h,d=data(pool,p.h.security),user='leyla';
 await d.person(user,'Leyla','Sınaq');const thread=await d.say(user,'Hesab açılmır');
 await pool.query(`update ${S}support_threads set assigned_to='owner',status='in_progress',mode='agent' where id=$1`,[thread]);
 // The customer reports one of the own subscriptions; the form is the real one.
 async function report(id){
  await supportStaff(pool,'owner','send',{threadId:thread,clientId:randomUUID(),problemAction:'prompt',body:'Problem olan məhsulu seçin.'});
  const promptId=(await pool.query(`select id from ${S}support_messages where thread_id=$1 and problem_payload->>'kind'='prompt' order by seq desc limit 1`,[thread])).rows[0].id;
  const file=(await supportCustomer(pool,{userId:user},'upload',{threadId:thread,clientId:randomUUID(),name:'ekran.jpg',mime:'image/jpeg',base64:image})).id;
  await supportCustomer(pool,{userId:user},'send',{threadId:thread,clientId:randomUUID(),problemReport:true,promptId,subscriptionId:id,description:'Şifrə yanlışdır',files:[file]});
 }
 // Open the reported problem from the conversation (or take the window that opened by itself).
 async function open(page,path='/admin.html'){
  await page.goto('about:blank');await page.goto(p.h.base+path+'#canli-destek',{waitUntil:'domcontentloaded'});
  const row=page.locator(`.ps-thread[data-thread-id="${thread}"]`),card=page.locator('.ps-log .mp-problem-report').last();
  await row.waitFor({state:'attached'});await row.evaluate(x=>x.click());await card.waitFor();await page.waitForTimeout(700);
  if(!await page.locator('dialog[open]').count())await card.getByRole('button',{name:/Sifarişi aç|Hesabı aç/}).click();
  const dialog=problems(page);await dialog.locator('.problemStockCurrent').waitFor();return dialog;
 }
 return {...p,p,pool,d,user,thread,report,open};
}
const broken=dialog=>dialog.getByRole('button',{name:/Hesab həqiqətən xarabdır/}),works=dialog=>dialog.getByRole('button',{name:/Hesab işləyir/});
const send=dialog=>dialog.getByRole('button',{name:/^Əvəzləməni göndər/}),stock=dialog=>dialog.getByRole('button',{name:/^Stok(dan)?( ✓)?$/});
const sent=async(page,dialog)=>{await dialog.getByText('1 sifarişə əvəzləmə göndərildi.').waitFor();await dialog.getByRole('button',{name:'Bağla'}).click();await dialog.waitFor({state:'detached'});};
async function fits(page,dialog){
 const box=await dialog.boundingBox(),view=page.viewportSize();
 assert.ok(box.x>=0&&box.x+box.width<=view.width+1&&await dialog.evaluate(x=>x.scrollWidth<=x.clientWidth+1),'nothing leaves the screen');
}

test('an account and a room bound by the admin open the one replacement window; typed and stock replacements',{timeout:110000},async()=>{
 const f=await setup(),{pool,d}=f;
 try{
  const room=await d.room({user:f.user,name:'Otaq 1'}),account=await d.account({user:f.user}),spare=await d.account();
  const login=async()=>(await pool.query(`select u.message_cipher c from ${S}ready_stock_management m join ${S}ready_stock_units u on u.id=m.unit_id where m.assignment_id=$1`,[account.id])).rows.map(x=>JSON.parse(f.h.security.decryptSecret(x.c)).account)[0];
  const c=await f.context();await f.login(c);const page=await c.newPage();
  const commands=[];page.on('request',r=>{if(r.method()==='POST'&&/payment-ready-stock$/.test(r.url()))commands.push(JSON.parse(r.postData()).assignedStock);});

  await f.report(room.id);
  for(const width of [390,1280]){
   await page.setViewportSize({width,height:844});const dialog=await f.open(page),current=dialog.locator('.problemStockCurrent');
   for(const value of [room.email,'Test-Pass-123','Otaq 1','1234'])await current.getByText(value,{exact:true}).waitFor();
   const text=await dialog.innerText();
   assert.match(text,/bitir/);assert.doesNotMatch(text,/LEG|RGA|qaytar|📦|🔁|Satıcıya/i);
   assert.equal(await works(dialog).isEnabled(),true);assert.equal(await send(dialog).isEnabled(),false);
   await fits(page,dialog);if(shots)await dialog.screenshot({path:`${shots}/netflix-${width}.png`});
   if(width===1280){
    // One message above the send button; what was typed stays.
    await broken(dialog).click();await dialog.getByLabel('Yeni e-poçt').fill(room.email);await dialog.getByLabel('Yeni şifrə').fill('Test-Pass-123');
    await dialog.getByLabel('Yeni otaq adı').fill('Otaq 1');await dialog.getByLabel('Yeni PIN').fill('1234');await send(dialog).click();
    const error=dialog.getByText('Yeni məlumat köhnə ilə eynidir. Şifrəni və ya otağı dəyişin.');await error.waitFor();
    const [message,button]=[await error.boundingBox(),await send(dialog).boundingBox()];
    assert.ok(message.y+message.height<=button.y+1&&button.y-message.y<90,'the message is right above the button');
    assert.equal(await dialog.getByLabel('Yeni şifrə').inputValue(),'Test-Pass-123');
    if(shots)await dialog.screenshot({path:`${shots}/xeta-${width}.png`});
    await dialog.getByLabel('Yeni şifrə').fill('Yeni-Pass-1');await send(dialog).dblclick();await sent(page,dialog);
   }else await page.keyboard.press('Escape');
  }
  assert.equal((await pool.query(`select 1 from ${S}assigned_stock_events where assignment_id=$1`,[room.id])).rowCount,1);
  assert.equal((await pool.query(`select 1 from ${S}support_chat_notices where user_id=$1`,[f.user])).rowCount,1);
  assert.equal((await pool.query(`select 1 from ${S}support_problem_reports where thread_id=$1 and resolved_at is null`,[f.thread])).rowCount,0);

  // From the stock: the window offers the account by itself.
  await f.report(account.id);await page.setViewportSize({width:390,height:844});
  const dialog=await f.open(page);await dialog.getByText(account.email,{exact:true}).waitFor();assert.equal(await dialog.getByLabel('Yeni PIN').isVisible(),false);
  await broken(dialog).click();await stock(dialog).click();await dialog.getByRole('button',{name:/^Stok(dan)? ✓$/}).waitFor();
  assert.match(await dialog.innerText(),new RegExp(spare.email.slice(0,4)));await fits(page,dialog);
  if(shots)await dialog.screenshot({path:`${shots}/stokdan-390.png`});
  await send(dialog).dblclick();await sent(page,dialog);assert.equal((await login()).email,spare.email);
  const swap=commands.findLast(x=>x.action==='swap');assert.equal(swap.disposition,'review');assert.equal(swap.targetId,spare.unit);

  // Nothing left in the stock: a short message, and typing by hand stays open.
  await f.report(account.id);const last=await f.open(page);await broken(last).click();await stock(last).click();
  await last.getByText('Stokda uyğun hesab yoxdur.').waitFor();assert.equal(await last.getByLabel('Yeni e-poçt').isEnabled(),true);
  await last.getByLabel('Yeni e-poçt').fill(spare.email);await last.getByLabel('Yeni şifrə').fill('Yeni-Pass-2');
  // The answer is lost on the way: the second press sends the same request and nothing is replaced twice.
  let lost=0;await page.route('**/api/admin/payment-ready-stock',async route=>{if(!lost&&/"replace"/.test(route.request().postData()||'')){lost++;await route.fetch();return route.abort();}return route.fallback();});
  await send(last).click();await page.waitForFunction(()=>[...document.querySelectorAll('dialog button')].some(x=>/^Əvəzləməni göndər/.test(x.textContent)&&!x.disabled));
  assert.equal(await last.getByLabel('Yeni şifrə').inputValue(),'Yeni-Pass-2');await send(last).click();await sent(page,last);
  assert.deepEqual(await login(),{email:spare.email,password:'Yeni-Pass-2',endsOn:day(77)});
  assert.equal((await pool.query(`select 1 from ${S}assigned_stock_events where assignment_id=$1`,[account.id])).rowCount,2);
  assert.deepEqual(f.errors,[]);
 }finally{await f.close();}
});

test('a staff member sees the same window but cannot give a new account; "works" still answers the customer',{timeout:110000},async()=>{
 const f=await setup(),{pool,d}=f;
 try{
  const room=await d.room({user:f.user,name:'Otaq 1'});await f.report(room.id);
  const staff=await f.id('qa.staff');await pool.query(`update ${S}support_threads set assigned_to='owner' where id=$1`,[f.thread]);
  const c=await f.context();await f.login(c,STAFF);const page=await c.newPage();
  for(const width of [1280,390]){
   await page.setViewportSize({width,height:844});const dialog=await f.open(page,'/team');
   await dialog.getByText('Hesabı yalnız admin əvəzləyə bilər.').waitFor();
   assert.equal(await broken(dialog).isEnabled(),false);assert.equal(await send(dialog).isEnabled(),false);assert.equal(await stock(dialog).isEnabled(),false);
   for(const name of ['Yeni e-poçt','Yeni şifrə'])assert.equal(await dialog.getByLabel(name).isEnabled(),false);
   assert.doesNotMatch(await dialog.innerText(),/LEG|qaytar/i);await fits(page,dialog);
   if(shots)await dialog.screenshot({path:`${shots}/isci-${width}.png`});
   if(width===390)await works(dialog).click();else await page.keyboard.press('Escape');
  }
  await page.waitForFunction(()=>!document.querySelector('dialog.problemStockDialog[open]'));
  // The server refuses the same requests from staff and from a seller, whatever the page shows.
  const shop=await f.context();await f.login(shop,SELLER);const seller=await shop.newPage();await seller.goto(f.h.base+'/team',{waitUntil:'domcontentloaded'});
  const post=(from,path,body)=>from.evaluate(async([path,body])=>{
   const {csrfToken}=await (await fetch('/api/session',{credentials:'same-origin'})).json();
   return (await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(body)})).status;
  },[path,body]);
  const stockPath='/api/admin/payment-ready-stock',form={requestId:randomUUID(),revision:'x',email:'a@example.com',password:'x',name:'1',pin:'1111'};
  for(const who of [page,seller])for(const action of ['open','replace','swap','targets'])
   assert.equal(await post(who,stockPath,{assignedStock:{kind:'room',assignmentId:room.id,action,...form}}),403,action);
  assert.equal((await pool.query(`select 1 from ${S}assigned_stock_events`).catch(()=>({rowCount:0}))).rowCount,0);assert.ok(staff);assert.deepEqual(f.errors,[]);
 }finally{await f.close();}
});

test('the stock page: a bound room and a bound account found by e-mail open the same window',{timeout:110000},async()=>{
 const p=await openPanel({liveCatalog:true}),{pool}=p.h,d=data(pool,p.h.security);
 try{
  await d.person('leyla','Leyla','Sınaq');const thread=await d.say('leyla','Salam');
  const room=await d.room({user:'leyla',name:'Otaq 1'}),account=await d.account({user:'leyla'});
  await pool.query(`update ${S}support_threads set assigned_to='owner',status='in_progress',mode='agent' where id=$1`,[thread]);
  const c=await p.context();await p.login(c);const page=await c.newPage();
  await page.goto(p.h.base+'/admin.html#hazir-hesab-stoku',{waitUntil:'load'});
  const host=page.locator('#readyStockHost'),dialog=problems(page),search=host.locator('.readyStockSearch input');
  await search.waitFor({state:'attached'});
  for(const [product,x,shown] of [['netflix',room,'Otaq 1'],['spotify',account,'Test-Pass-123']]){
   await host.locator('select').first().selectOption(product);await host.getByRole('button',{name:'Hesablara bax'}).click();
   await host.getByRole('button',{name:/^Satılıb/}).click();await search.fill(x.email);
   await host.locator('.readyStockProblem').first().click();
   await dialog.locator('.problemStockCurrent').getByText(shown,{exact:true}).waitFor();await dialog.locator('.problemStockCurrent').getByText(x.email,{exact:true}).waitFor();
   assert.doesNotMatch(await dialog.innerText(),/LEG|RGA|qaytar|tapılmadı/i);assert.equal(await works(dialog).isEnabled(),true);
   await broken(dialog).click();await dialog.getByLabel('Yeni e-poçt').fill(x.email);await dialog.getByLabel('Yeni şifrə').fill('Yeni-Pass-1');
   if(product==='netflix'){await dialog.getByLabel('Yeni otaq adı').fill('Otaq 1');await dialog.getByLabel('Yeni PIN').fill('1234');}
   await send(dialog).click();await sent(page,dialog);
   assert.equal((await pool.query(`select 1 from ${S}assigned_stock_events where assignment_id=$1`,[x.id])).rowCount,1,product);
  }
  assert.deepEqual(p.errors,[]);
 }finally{await p.close();}
});
