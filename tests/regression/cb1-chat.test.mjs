// CB-1 (AGENTS 172) in the browser: the card falls into the customer's chat by itself, is answered there, and the
// chat, Sifarişlərim and the operator's panel show the same state. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {openProfile,addOrder,CUSTOMER} from './pf1-site.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../../mirpanel-admin/team/team-v2.mjs';

const S='mirpanel_community.',SECRET='Test-Pass-777',staff={role:'staff',id:null,login:'qa.staff'},shots=process.env.MIRPANEL_CB1_SHOTS;
const image='/uploads/products/spotify-1796818597320-8b3d8e90.png';
async function run(name,check){
 const site=await openProfile(),{pool,fixture,front,h}=site;if(shots)await mkdir(shots,{recursive:true});
 const v2=createTeamV2(async()=>pool,{security:fixture.security});await createTeamStore(async()=>pool).list();await v2.questions();
 const order=(title='Spotify Premium',extra={})=>addOrder(fixture,CUSTOMER.id,{delivered:false,at:new Date(Date.now()-7200000),items:[{productId:'spotify',title,planName:'1 ay',unitCents:549,image}],...extra});
 const row=async id=>(await pool.query('select * from public.payment_orders where id=$1',[id])).rows[0];
 const report=async(made,input)=>v2.report(staff,await row(made.id),{requestId:randomUUID(),...input});
 const open=async(size,path='/',mode)=>{
  const c=await site.context({viewport:size});await c.unroute('**/api/community/order-chat*');
  // The chat opens itself for a fresh payment; here only the request card may bring the customer in.
  await c.route('**/api/community/order-chat/shown',r=>r.fulfill({json:{event:null}}));
  if(mode)await c.addInitScript(name=>{window[name]={};},mode);
  const page=await c.newPage();await page.goto(front.origin+path,{waitUntil:'domcontentloaded'});return page;
 };
 const toggle=page=>page.locator('#aiSupportToggle'),openChat=async page=>{await toggle(page).waitFor({state:'attached'});await page.waitForFunction(()=>document.querySelector('#supportWidget')?.dataset.privateSupport);if(await toggle(page).getAttribute('aria-expanded')!=='true')await page.evaluate(()=>document.querySelector('#aiSupportToggle').click());await page.locator('#aiSupportPanel.is-open').waitFor();},card=(page,id)=>page.locator('#aiSupportPanel [data-order-chat="'+id+':info"]');
 const shot=async(page,name)=>{if(shots)await page.screenshot({path:shots+'/'+name+'.png'});};
 const fits=async(page,id)=>{
  // Asked by name at the moment of measuring: a chat that is being redrawn swaps its nodes.
  const size=await page.evaluate(id=>{const n=document.querySelector('#aiSupportPanel [data-order-chat="'+id+'"]'),box=n.querySelector('.mp-info-card'),area=n.closest('.support-messages'),r=box.getBoundingClientRect();
   return {over:Math.max(...[box,...box.querySelectorAll('*')].map(e=>e.getBoundingClientRect().right-r.right)),scroll:area.scrollWidth-area.clientWidth,page:document.documentElement.scrollWidth-innerWidth,left:r.left,right:innerWidth-r.right,font:[...box.querySelectorAll('input')].map(i=>parseFloat(getComputedStyle(i).fontSize)),emoji:/\p{Extended_Pictographic}/u.test(box.textContent)};},id+':info');
  assert(size.over<=1&&size.scroll<=1&&size.page<=1&&size.left>=0&&size.right>=0,JSON.stringify(size));assert(size.font.every(n=>n>=16));assert.equal(size.emoji,false);
 };
 const threadId=async()=>(await pool.query(`select id from ${S}support_threads where user_id=$1`,[CUSTOMER.id])).rows[0]?.id;
 const write=async body=>{const thread=await threadId();await pool.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body) values($1,$2,$1,'staff',$3)`,[randomUUID(),thread,body]);await pool.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread})]);};
 try{
  await check({site,pool,front,h,v2,order,report,open,openChat,toggle,card,shot,fits,write,threadId});
  assert.deepEqual(site.errors.filter(e=>!/503.*\/info-request$/.test(e)),[]);assert(!h.logs.join('').includes(SECRET),'nothing private in the log');
 }catch(error){if(shots)for(const [i,p] of site.browser.contexts().flatMap(c=>c.pages()).entries())await p.screenshot({path:shots+'/xeta-'+name+'-'+i+'.png'}).catch(()=>{});throw error;}
 finally{await site.close();}
}
test('request card: arrives by itself, keeps typed text, takes one answer',{timeout:120000},()=>run('gelis',async({site,pool,front,h,v2,order,report,open,openChat,toggle,card,shot,fits,write,threadId})=>{
  const spotify=await order(),page=await open({width:1280,height:900});
  await toggle(page).waitFor();await page.waitForResponse(r=>r.url().includes('/api/community/support/session')&&r.ok());
  assert.equal((await pool.query(`select 1 from ${S}support_threads where user_id=$1`,[CUSTOMER.id])).rowCount,0,'no conversation yet');
  // 1. The chat is closed and nothing was ever written: the number on the button rises by itself.
  const first=await report(spotify,{reason:'password',note:'Sınaq qeydi · https://example.com/yol'});
  await page.locator('.support-private-unread:not([hidden])').waitFor({timeout:25000});assert.equal(await page.locator('.support-private-unread').innerText(),'1');
  await openChat(page);const node=card(page,first.id);await node.waitFor();
  assert.equal(await node.locator('.mp-info-head strong').innerText(),'Şifrəniz səhvdir');
  await node.getByText('Göndərdiyiniz şifrə ilə hesaba daxil ola bilmədik. Zəhmət olmasa, şifrənizi sıfırlayın və yenisini bura yazın.',{exact:true}).waitFor();
  assert.equal(await node.locator('.mp-info-product').innerText().then(t=>t.replace(/\s+/g,' ')),'Spotify Premium · 1 ay Sifariş № '+spotify.code);
  assert.equal(await node.locator('.mp-info-product img').evaluate(n=>n.decode().then(()=>n.naturalWidth>0)),true);
  const reset=node.getByRole('link',{name:'Şifrəni sıfırla'});assert.equal(await reset.getAttribute('target'),'_blank');assert.match(await reset.getAttribute('href'),/^https:\/\//);
  assert.equal(await node.getByRole('link',{name:'https://example.com/yol'}).getAttribute('rel'),'noopener noreferrer');
  await node.getByText('Yeni şifrə gələnə qədər sifarişiniz gözləyir.',{exact:true}).waitFor();
  // The greeting of a first conversation stands under the card; seen as well, the number is gone.
  await page.locator('#aiSupportPanel .support-messages').evaluate(n=>{n.scrollTop=n.scrollHeight;});
  await page.waitForFunction(()=>document.querySelector('.support-private-unread').hidden,null,{timeout:12000}).catch(async e=>{throw Error(JSON.stringify([await page.locator('.support-private-unread').innerText(),(await pool.query(`select * from ${S}support_chat_notice_reads`)).rows,site.front.seen.slice(-12)]),{cause:e});});
  assert(!/problem/i.test(await node.innerText()));assert(!(await page.content()).includes('qa.staff'));await fits(page,first.id);await node.evaluate(n=>n.scrollIntoView({block:'center'}));await shot(page,'musteri-1280');
  // 2. A half-written password survives a new message, focus included; the eye shows and hides it.
  const input=node.locator('input[name=password]');assert.equal(await input.getAttribute('type'),'password');await input.fill('Test-Pass');
  await node.getByRole('button',{name:'Şifrəni göstər'}).click();assert.equal(await input.getAttribute('type'),'text');await node.getByRole('button',{name:'Şifrəni gizlət'}).click();
  await input.focus();  await write('Sınaq mesajı bir');await page.locator('#aiSupportPanel').getByText('Sınaq mesajı bir',{exact:true}).waitFor();
  assert.equal(await input.inputValue(),'Test-Pass');assert.equal(await input.evaluate(n=>document.activeElement===n),true);
  // 3. A failure keeps the text and speaks above the button; then one answer, whatever is pressed.
  await input.fill(SECRET);let posts=0;page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/info-request'))posts++;});
  await page.route('**/info-request',r=>r.fulfill({status:503,json:{error:'Məlumat hazırda qəbul edilmir.'}}),{times:1});
  await node.getByRole('button',{name:'Göndər',exact:true}).click();const error=node.getByRole('alert');await error.getByText('Məlumat hazırda qəbul edilmir.').waitFor();
  assert.equal(await input.inputValue(),SECRET);assert(await node.evaluate(n=>n.querySelector('.mp-info-error').getBoundingClientRect().bottom<=n.querySelector('.mp-info-send').getBoundingClientRect().top));
  await node.locator('form').evaluate(f=>{f.requestSubmit();f.requestSubmit();});
  await node.getByText('Yeni şifrə göndərildi',{exact:true}).waitFor();await node.getByText('Yoxlayırıq. Sifarişiniz hazır olanda burada yazacağıq.',{exact:true}).waitFor();
  assert.equal(posts,2,'the refused try and one answer');assert.equal(await node.locator('form').count(),0);assert.equal(await card(page,first.id).count(),1,'the same card');
  assert.equal((await v2.states([spotify.id],{reveal:true}))[spotify.id].values.password,SECRET);await fits(page,first.id);await shot(page,'musteri-gonderdi-1280');
  await page.reload({waitUntil:'domcontentloaded'});await openChat(page);await node.getByText('Yeni şifrə göndərildi',{exact:true}).waitFor();
  assert(!(await page.evaluate(()=>JSON.stringify([{...sessionStorage},{...localStorage},document.documentElement.innerHTML]))).includes(SECRET),'the password is nowhere on the page');
}));
test('request card: Sifarişlərim, the chat and the operator show one state',{timeout:120000},()=>run('sinxron',async({site,pool,front,h,v2,order,report,open,openChat,toggle,card,shot,fits,write,threadId})=>{
  const page=await open({width:1280,height:900});await openChat(page);await page.waitForFunction(()=>!document.querySelector('#aiSupportPanel').classList.contains('is-loading'));for(let i=0;i<60&&!await threadId();i++)await page.waitForTimeout(100);
  // 4. Sifarişlərim and the chat of the same page: answered there, green here, without a reload.
  const second=await order(),asked=await report(second,{reason:'password',note:'Sınaq qeydi iki'}),mine=await open({width:1280,height:900},'/profil?tab=sifarislerim&order='+second.code);
  const box=mine.locator('[data-order-id="'+second.id+'"]');await box.getByText('Şifrəni yenilə',{exact:true}).click();
  await box.locator('input[name=password]').fill(SECRET);await box.getByRole('button',{name:'Göndər',exact:true}).click();await box.getByText('Şifrəniz göndərildi, əməkdaşlarımız yoxlayır.').waitFor();
  await card(page,asked.id).getByText('Yeni şifrə göndərildi',{exact:true}).waitFor({timeout:20000});
  const third=await order('Spotify Premium üçüncü'),other=await report(third,{reason:'password',note:'Sınaq qeydi üç'});
  await mine.goto(front.origin+'/profil?tab=sifarislerim&order='+third.code,{waitUntil:'domcontentloaded'});await mine.locator('[data-order-id="'+third.id+'"]').getByText('Şifrəni yenilə',{exact:true}).waitFor();
  await openChat(mine);await card(mine,other.id).locator('input[name=password]').fill(SECRET);await card(mine,other.id).getByRole('button',{name:'Göndər',exact:true}).click();
  await mine.locator('[data-order-id="'+third.id+'"]').getByText('Şifrəniz göndərildi, əməkdaşlarımız yoxlayır.').waitFor({state:'attached',timeout:20000});await mine.close();
  await supportCustomer(pool,{userId:CUSTOMER.id},'send',{threadId:await threadId(),clientId:randomUUID(),body:'Salam, sifarişim nə vaxt hazır olacaq?'});
  // 5. The operator's side: who asked, both ticks, and the state changes in place.
  const panel=await(await site.browser.newContext({viewport:{width:1280,height:900}})).newPage();panel.setDefaultTimeout(15000);
  assert.equal((await panel.request.post(h.base+'/api/login',{headers:{origin:h.base},data:h.ownerLogin})).status(),200);
  await panel.goto(h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});await panel.locator('.ps-thread[data-thread-id="'+await threadId()+'"]').click();
  const fourth=await order('Netflix hesabı'),code=await report(fourth,{reason:'code',note:'Hesabınıza giriş üçün kod lazımdır.'});
  const seen=panel.locator('.ps-log [data-order-chat="'+code.id+':info"]');await seen.waitFor({timeout:20000});
  assert.equal(await seen.locator('.mp-info-head strong').innerText(),'Müştəriyə göndərildi: Təsdiq kodu lazımdır');
  assert.equal(await seen.locator('.mp-info-product-line').innerText(),'Netflix hesabı · 1 ay · № '+fourth.code);
  await seen.getByText('Müştəridən məlumat gözlənilir',{exact:true}).waitFor();await seen.getByText('Bildirdi: qa.staff',{exact:true}).waitFor();assert.equal(await seen.locator('form,input').count(),0);
  await panel.waitForFunction(id=>{const n=document.querySelector('.ps-log [data-order-chat="'+id+'"]');if(!n)return false;const log=n.closest('.ps-log').getBoundingClientRect(),r=n.querySelector('.mp-info-card').getBoundingClientRect();return r.width>0&&log.right-r.right<r.left-log.left;},code.id+':info');await shot(panel,'admin-gozleyir-1280');
  const reply=card(page,code.id);await reply.waitFor({timeout:20000});await reply.evaluate(n=>n.scrollIntoView({block:'center'}));await seen.locator('.mp-chat-order-receipt.is-read').waitFor({timeout:20000});await shot(page,'musteri-basqa-sebeb-1280');
  await reply.locator('input[name=code]').fill('482913');await reply.getByRole('button',{name:'Göndər',exact:true}).click();await reply.getByText('Məlumat göndərildi',{exact:true}).waitFor();
  await seen.getByText('Müştəri məlumat göndərdi',{exact:true}).waitFor({timeout:20000});await seen.getByText('Sifariş yenidən təhvilə qayıtdı',{exact:true}).waitFor();assert.equal(await seen.count(),1);
  assert(!(await panel.locator('.ps-log').innerText()).includes('482913'));await shot(panel,'admin-gonderdi-1280');await panel.context().close();
}));
test('request card: an older day and a phone keyboard',{timeout:120000},()=>run('telefon',async({site,pool,front,h,v2,order,report,open,openChat,toggle,card,shot,fits,write,threadId})=>{
  const page=await open({width:1280,height:900});await openChat(page);await page.waitForFunction(()=>!document.querySelector('#aiSupportPanel').classList.contains('is-loading'));for(let i=0;i<60&&!await threadId();i++)await page.waitForTimeout(100);
  // 6. A phone: an older request stands under its own day and is shown first; the keyboard never hides the button.
  const old=await order('Spotify Premium köhnə'),past=await report(old,{reason:'password',note:'Sınaq qeydi dörd'}),when=new Date(Date.now()-3*86400000);
  await pool.query(`update ${S}order_info_requests set created_at=$2 where id=$1`,[past.id,when]);await pool.query(`update ${S}order_info_chat_start set at=$1`,[new Date(when.getTime()-1000)]);
  for(let i=0;i<14;i++)await write('Sınaq mesajı uzun söhbət üçün '+i);
  for(const width of [390,320,900]){
   const phone=await open({width,height:844},width===390?'/?chatCard='+past.id:'/');if(width!==390){await openChat(phone);await card(phone,past.id).evaluate(n=>n.scrollIntoView({block:'center'}));}
   const mark=card(phone,past.id);await mark.waitFor();await phone.waitForTimeout(700);
   if(width===390)assert(await mark.evaluate(n=>{const r=n.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0;}),'the notice opens the chat at its card');
   const day=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Baku',day:'numeric'}).format(when);
   assert.match(await mark.evaluate(n=>n.previousElementSibling.textContent),new RegExp('^'+day+' [a-z]+$'));
   assert.equal(await mark.locator('.mp-info-time').innerText(),new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}).format(when));
   await fits(phone,past.id);await shot(phone,'musteri-'+width);
   if(width!==900){
    await mark.locator('input').focus();await phone.setViewportSize({width,height:430});await phone.waitForTimeout(500);
    assert(await mark.locator('.mp-info-send').evaluate(n=>{const r=n.getBoundingClientRect(),top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.bottom<=innerHeight&&r.top>=0&&n.contains(top);}),'the button stays above the keyboard');
    if(width===390){await phone.setViewportSize({width,height:844});await mark.locator('input').fill(SECRET);await mark.locator('.mp-info-send').click();await mark.getByText('Yeni şifrə göndərildi',{exact:true}).waitFor();await phone.waitForTimeout(400);
     assert(await mark.locator('.mp-info-head').evaluate(n=>{const r=n.getBoundingClientRect(),root=n.closest('.support-messages').getBoundingClientRect();return r.top>=root.top&&r.bottom<=root.bottom;}),'the green title is in sight');await shot(phone,'musteri-gonderdi-390');
     await pool.query(`update ${S}order_info_requests set status='waiting_customer',update_cipher=null,customer_responded_at=null where id=$1`,[past.id]);}
   }
   await phone.context().close();
  }
  // 7. "As the customer" views load no order cards at all; where a card is seen, nothing can be sent from it.
  for(const mode of ['MirpanelPreview','MirpanelManagement','MirpanelStorefrontView']){
   const view=await open({width:1280,height:900},'/',mode),seen=card(view,past.id);let posts=0;view.on('request',r=>{if(r.url().endsWith('/info-request'))posts++;});
   await openChat(view);
   if(mode!=='MirpanelStorefrontView'){await view.locator('#aiSupportPanel').getByText('Sınaq mesajı uzun söhbət üçün 13',{exact:true}).waitFor();await view.waitForTimeout(800);assert.equal(await seen.count(),0);await view.context().close();continue;}
   await seen.locator('form').waitFor();assert.equal(await seen.locator('.mp-info-send').isDisabled(),true);
   await seen.locator('input').evaluate((n,value)=>{n.value=value;n.form.requestSubmit();},SECRET);await view.waitForTimeout(400);
   assert.equal(posts,0);assert.equal((await pool.query(`select status from ${S}order_info_requests where id=$1`,[past.id])).rows[0].status,'waiting_customer');await view.context().close();
  }
}));
