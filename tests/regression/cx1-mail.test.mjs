// CX-1 (AGENTS 178): "E-poçtla xəbər ver" in the operator's chat. The real server on a throwaway database;
// the mail provider is a local stand-in, so no letter ever leaves this computer. Synthetic names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openProfile,addCustomer,CUSTOMER} from './pf1-site.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';

const S='mirpanel_community.',SUBJECT='Operator sizə cavab verdi',ANSWER='Gizli cavab 4411, PIN 9070',shots=process.env.MIRPANEL_CX1_SHOTS,old=process.env.MIRPANEL_CX1_OLD==='1';
const people={p2:{id:'p2',email:'ikinci@example.com',password:'Test-Pass-123',name:'Leyla Nümunə'}};
const q=(pool,sql,args)=>pool.query(sql,args).then(r=>r.rows);

test('CX-1: one letter for one answer, only when the button is pressed',{timeout:120000},async t=>{
 // The provider: remembers every chat letter and answers as told.
 const letters=[];let answer=()=>[200,{id:randomUUID()}],slow=0;
 const provider=createServer(async(req,res)=>{let raw='';for await(const c of req)raw+=c;const mail=JSON.parse(raw);
  if(mail.subject!==SUBJECT){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({id:randomUUID()}));}
  const [status,body]=answer();letters.push({...mail,key:req.headers['idempotency-key'],status,id:body?.id});if(slow)await new Promise(r=>setTimeout(r,slow));
  if(!status)return req.socket.destroy();res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));});
 await new Promise(r=>provider.listen(0,'127.0.0.1',r));
 const dir=await mkdtemp(join(tmpdir(),'cx1-')),hook=join(dir,'provider.mjs'),secret='whsec_'+randomBytes(24).toString('base64');
 // The test server closes every outside address itself; only the provider's one is led to the stand-in.
 await writeFile(hook,`const real=globalThis.fetch;let inner=real;const fetch=(u,o)=>String(u).startsWith('https://api.resend.com/')?real('http://127.0.0.1:${provider.address().port}/emails',{...o,redirect:'follow'}):inner(u,o);Object.defineProperty(globalThis,'fetch',{configurable:true,get:()=>inner===real?real:fetch,set:f=>{inner=f;}});`);
 const env={NODE_OPTIONS:'--import '+pathToFileURL(hook).href,ORDER_MAIL_PROVIDER:'resend',ORDER_MAIL_FROM:'orders@mirpanel.com',ORDER_MAIL_RESEND_API_KEY:'synthetic',ORDER_MAIL_RESEND_WEBHOOK_SECRET:secret},before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);let site;
 try{site=await openProfile();}finally{for(const [k,v] of Object.entries(before))if(v===undefined)delete process.env[k];else process.env[k]=v;}
 const {h,pool,front,browser}=site;if(shots)await mkdir(shots,{recursive:true});
 try{
  await addCustomer(pool,people.p2);
  const sign=async(login,data)=>{
   const r=await fetch(h.base+login,{method:'POST',headers:{origin:h.base,'content-type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,200,login);
   const cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),root=login==='/api/login'?'/api/':'/api/team/panel/',csrf=(await(await fetch(h.base+root+'session',{headers:{cookie}})).json()).csrfToken;
   return async(action,body,query='')=>{const a=await fetch(h.base+root+'admin/community/support/'+action+query,{method:body?'POST':'GET',headers:{cookie,origin:h.base,'x-csrf-token':csrf,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:a.status,data:await a.json().catch(()=>null)};};
  };
  const [owner,staff,seller]=await Promise.all([sign('/api/login',h.ownerLogin),sign('/api/team/login',{login:'qa.staff',password:'Synthetic-staff-1'}),sign('/api/team/login',{login:'qa.seller.a',password:'Synthetic-seller-1'})]);
  const ask=async(user,body='Ödəniş etsəm, hesab açılacaq?',threadId)=>{const d=await supportCustomer(pool,{userId:user},'start',{});const id=threadId||d.thread.id;await supportCustomer(pool,{userId:user},'send',{threadId:id,clientId:randomUUID(),body});return id;};
  const reply=async(id,body=ANSWER,who=owner)=>{const r=await who('send',{threadId:id,clientId:randomUUID(),body,claimOnSend:true});assert.equal(r.status,200,JSON.stringify(r.data));};
  const seen=(user,ago)=>pool.query(`insert into ${S}support_customer_presence(user_id,seen_at) values($1,clock_timestamp()-$2*interval '1 second') on conflict(user_id) do update set seen_at=excluded.seen_at`,[user,ago]);
  const state=async(id,who=owner)=>(await who('thread',null,'?id='+id)).data.replyMail,press=(id,who=owner)=>who('notify-email',{threadId:id});
  await supportCustomer(pool,{userId:CUSTOMER.id},'ping',{});await seen(CUSTOMER.id,3600);
  const thread=await ask(CUSTOMER.id);

  await t.test('the button is offered only for an unread answer to somebody who has left',async()=>{
   assert.equal(await state(thread),null,'the customer wrote last');{const r=await press(thread);assert.equal(r.status,409,JSON.stringify([r.data,await q(pool,`select assigned_to,status from ${S}support_threads where id=$1`,[thread])]));}
   await reply(thread);assert.deepEqual(await state(thread),{state:'ready'});
   await seen(CUSTOMER.id,0);assert.equal(await state(thread),null,'the customer is on the site');assert.equal((await press(thread)).status,409,'the server does not trust the page');
   await seen(CUSTOMER.id,3600);
   await pool.query(`update ${S}"user" set "emailVerified"=false where id=$1`,[CUSTOMER.id]);assert.equal(await state(thread),null,'address not confirmed');assert.equal((await press(thread)).status,409);
   await pool.query(`update ${S}"user" set "emailVerified"=true where id=$1`,[CUSTOMER.id]);
   await pool.query(`insert into ${S}community_profiles(user_id,display_name,blocked) values($1,'Aysel Nümunə',true) on conflict(user_id) do update set blocked=true,display_name='Aysel Nümunə'`,[CUSTOMER.id]);assert.equal(await state(thread),null,'blocked');assert.equal((await press(thread)).status,409);
   await pool.query(`update ${S}community_profiles set blocked=false where user_id=$1`,[CUSTOMER.id]);
   await pool.query(`update ${S}support_threads set status='closed' where id=$1`,[thread]);assert.equal(await state(thread),null,'closed');assert.equal((await press(thread)).status,409);
   await pool.query(`update ${S}support_threads set status='in_progress' where id=$1`,[thread]);
   const guest=randomUUID();await pool.query(`insert into ${S}support_threads(id,guest_hash,status,mode) values($1,$2,'in_progress','agent')`,[guest,'b'.repeat(64)]);
   await pool.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body) values($1,$2,$1,'staff','Salam')`,[randomUUID(),guest]);
   assert.equal(await state(guest)??null,null,'a guest');assert.equal((await press(guest)).status,409);
   // An automatic line after the answer is not a message of either side.
   await pool.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body) values($1,$2,$1,'system','Avtomatik yazı')`,[randomUUID(),thread]);assert.deepEqual(await state(thread),{state:'ready'});
   assert.equal(letters.length,0,'nothing goes by itself');
  });

  await t.test('a seller and an operator without permission are refused by the server',async()=>{
   assert.equal((await press(thread,seller)).status,403);
   await pool.query(`insert into ${S}customer_read_staff(user_id,active,support,updated_by) values('p2',true,false,'owner') on conflict(user_id) do update set active=true,support=false`);
   const {supportStaff}=await import('../../mirpanel-admin/community/private-support.mjs'),never={press:async open=>{const c=await pool.connect();try{await open(c);}finally{c.release();}throw Error('REACHED');}};
   await assert.rejects(supportStaff(pool,'p2','notify-email',{threadId:thread},{},{replyMail:never}),e=>e.status===403);
   await pool.query(`update ${S}customer_read_staff set support=true where user_id='p2'`);
   await assert.rejects(supportStaff(pool,'p2','notify-email',{threadId:thread},{},{replyMail:never}),e=>e.status===404,'a conversation of another operator');
   await pool.query(`update ${S}customer_read_staff set active=false where user_id='p2'`);
   assert.equal(letters.length,0);
  });

  await t.test('a sure failure may be pressed again; two operators and two presses send one letter',async()=>{
   answer=()=>[422,{name:'validation_error'}];assert.deepEqual((await press(thread)).data.replyMail,{state:'failed'});assert.deepEqual(await state(thread),{state:'failed'});
   answer=()=>[200,{id:randomUUID()}];slow=500;letters.length=0;
   const all=await Promise.all([press(thread),press(thread),press(thread,staff),press(thread,staff)]);slow=0;
   assert(all.every(r=>r.status===200),JSON.stringify(all));assert(all.some(r=>r.data.replyMail.state==='sent'));assert(all.every(r=>['sent','sending'].includes(r.data.replyMail.state)),JSON.stringify(all.map(r=>r.data)));assert.equal(letters.length,1);
   const [mail]=letters;assert.equal(mail.from,'MirPanel <support@mirpanel.com>');assert.deepEqual(mail.to,[CUSTOMER.email]);assert.match(mail.key,new RegExp('^support-reply:'+thread+':\\d+$'));
   for(const body of [mail.text,mail.html]){assert(body.includes('Salam, Aysel. Canlı dəstəkdə sualınıza cavab yazdıq. Zəhmət olmasa, mesajı cavablayın.'));assert(body.includes('/?support='+thread));assert(body.includes('Mesajı aç'));assert(!/4411|9070|PIN|synthetic-admin|qa\.staff|Ödəniş etsəm/.test(body),'nothing from the conversation');}
   assert(mail.html.includes('/assets/logo.png'));assert(!('reply_to' in mail));
   const again=await press(thread);assert.equal(again.data.replyMail.state,'sent');assert.equal(letters.length,1);assert(again.data.replyMail.at);
   assert.deepEqual(await state(thread),await state(thread,staff),'both operators see the same');
   assert(!JSON.stringify([all,again]).includes(CUSTOMER.email),'the address is not in an answer');
   const [row]=await q(pool,`select state,presses,finished_at from ${S}support_reply_mails where thread_id=$1`,[thread]);assert.equal(row.state,'accepted');assert.equal(row.presses.length,2,'who and when, also for the failed try');assert(row.presses.every(x=>x.actor&&x.at));
  });

  await t.test('a new answer brings the button back; an unknown result is never repeated',async()=>{
   await reply(thread,'İkinci cavab');assert.deepEqual(await state(thread),{state:'ready'});
   answer=()=>[0];letters.length=0;assert.deepEqual((await press(thread)).data.replyMail,{state:'uncertain'});assert.deepEqual(await state(thread),{state:'uncertain'});
   assert.deepEqual((await press(thread)).data.replyMail,{state:'uncertain'});assert.equal(letters.length,1);
   // The provider's own event settles it; a server that stopped half-way leaves the same unknown result.
   const event=async(type,id,to)=>{const raw=JSON.stringify({type,data:{email_id:id,subject:SUBJECT,to:[to]}}),at=String(Math.floor(Date.now()/1000)),sig='v1,'+createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update('msg_1.'+at+'.').update(raw).digest('base64');
    return (await fetch(h.base+'/api/community/order-mail-webhook',{method:'POST',headers:{'content-type':'application/json','svix-id':'msg_1','svix-timestamp':at,'svix-signature':sig},body:raw})).status;};
   assert.equal(await event('email.delivered',randomUUID(),CUSTOMER.email),200);assert.equal((await state(thread)).state,'sent');
   answer=()=>[200,{id:randomUUID()}];await reply(thread,'Üçüncü cavab');
   await pool.query(`insert into ${S}support_reply_mails(id,thread_id,staff_seq,user_id,recipient_hash,state,requested_at) select gen_random_uuid(),$1,max(seq),$2,'x','sending',clock_timestamp()-interval '2 minutes' from ${S}support_messages where thread_id=$1 and sender='staff'`,[thread,CUSTOMER.id]);
   letters.length=0;assert.deepEqual(await state(thread),{state:'uncertain'});assert.deepEqual((await press(thread)).data.replyMail,{state:'uncertain'});assert.equal(letters.length,0);
   // Returned and complained addresses get nothing more, and the reason is told.
   await reply(thread,'Dördüncü cavab');assert.equal((await press(thread)).data.replyMail.state,'sent');const id=letters.at(-1).id;
   assert.equal(await event('email.bounced',id,CUSTOMER.email),200);assert.deepEqual(await state(thread),{state:'blocked',reason:'returned'});
   await reply(thread,'Beşinci cavab');letters.length=0;assert.deepEqual((await press(thread)).data.replyMail,{state:'blocked',reason:'returned'});assert.equal(letters.length,0);
   await pool.query(`update ${S}support_reply_mails set provider_event=null`);assert.equal(await event('email.complained',id,CUSTOMER.email),200);
   assert.deepEqual(await state(thread),{state:'blocked',reason:'complained'});assert.deepEqual((await press(thread)).data.replyMail,{state:'blocked',reason:'complained'});assert.equal(letters.length,0);
   await pool.query(`delete from ${S}verification where id like 'support-mail-stop:%'`);await pool.query(`update ${S}support_reply_mails set provider_event=null`);
   assert(!h.logs.join('').includes(CUSTOMER.email),'the address is not in the log');
  });

  await t.test('the panel: place, words, phone and disappearing',async()=>{
   await reply(thread,'Bəli, ödənişdən sonra açılır.');letters.length=0;
   const panel=async(width,height=844)=>{const c=await browser.newContext({viewport:{width,height},locale:'az-AZ',timezoneId:'Asia/Baku',reducedMotion:'reduce',...(width<700?{isMobile:true,hasTouch:true}:{})}),p=await c.newPage();p.setDefaultTimeout(15000);
    assert.equal((await p.request.post(h.base+'/api/login',{headers:{origin:h.base},data:h.ownerLogin})).status(),200);await p.goto(h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});
    await p.locator('.ps-thread[data-thread-id="'+thread+'"]').click();await p.locator('.ps-chat-overview').waitFor();return p;};
   const tell=p=>p.getByRole('button',{name:'E-poçtla xəbər ver'}),shot=async(p,name)=>{if(shots)await p.screenshot({path:join(shots,name+'.png')});};
   const placed=p=>p.evaluate(()=>{const row=document.querySelector('.ps-chat-overview'),r=row.getBoundingClientRect(),kids=[...row.children].filter(n=>n.getClientRects().length).map(n=>n.getBoundingClientRect());
    return {right:Math.round(r.right-kids.at(-1).right),overflow:row.scrollWidth-row.clientWidth,page:document.documentElement.scrollWidth-innerWidth,overlap:kids.some((a,i)=>kids.slice(i+1).some(b=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)),aboveLog:r.bottom<=document.querySelector('.ps-log').getBoundingClientRect().top+1,inLog:!!document.querySelector('.ps-log .ps-mail'),emoji:/\p{Extended_Pictographic}/u.test(row.textContent)};});
   const wide=await panel(1280,900),phones=await Promise.all([390,360].map(w=>panel(w)));
   if(old){await shot(wide,'evvel-1280');await shot(phones[0],'evvel-390');}
   for(const p of [wide,...phones]){const b=tell(p);await b.waitFor();const m=await placed(p);assert(m.right<=17&&m.right>=0&&m.overflow<=0&&m.page<=0&&!m.overlap&&m.aboveLog&&!m.inLog&&!m.emoji,JSON.stringify(m));
    const box=await b.boundingBox();if(p===wide)assert.equal((await b.innerText()).trim(),'E-poçtla xəbər ver');else{assert.equal((await b.innerText()).trim(),'');assert(box.width>=40&&box.height>=36,JSON.stringify(box));}
    const y=box.y;await p.locator('.ps-log').evaluate(n=>{n.scrollTop=0;});assert.equal((await b.boundingBox()).y,y,'stays while the chat scrolls');}
   await shot(wide,'duyme-1280');await shot(phones[0],'duyme-390');await shot(phones[1],'duyme-360');
   // The customer comes back: the button goes away without a reload, and returns after they have left.
   await seen(CUSTOMER.id,-30);await Promise.all([wide,...phones].map(p=>tell(p).waitFor({state:'hidden',timeout:25000})));
   await seen(CUSTOMER.id,3600);await wide.evaluate(()=>window.dispatchEvent(new Event('focus')));await tell(wide).waitFor({timeout:25000});
   // A sure failure is said in words and the button is there again.
   answer=()=>[422,{}];slow=600;await tell(wide).click();await wide.getByRole('button',{name:'Göndərilir…'}).waitFor();assert.equal(await wide.locator('.ps-mail-tell').isDisabled(),true);
   await wide.getByText('Göndərilmədi, yenidən basın',{exact:true}).waitFor();await tell(wide).waitFor();await shot(wide,'alinmadi-1280');slow=0;
   await phones[1].evaluate(()=>window.dispatchEvent(new Event('focus')));await phones[1].getByText('Göndərilmədi, yenidən basın',{exact:true}).waitFor({timeout:25000});{const m=await placed(phones[1]);assert(m.overflow<=0&&m.page<=0&&!m.overlap,JSON.stringify(m));await shot(phones[1],'alinmadi-360');}
   answer=()=>[200,{id:randomUUID()}];letters.length=0;await tell(wide).evaluate(n=>{n.click();n.click();});
   const done=wide.getByRole('img',{name:/^E-poçt göndərildi · \d\d:\d\d$/});await done.waitFor();assert.equal(letters.length,1);
   const [{finished_at:at}]=await q(pool,`select finished_at from ${S}support_reply_mails where thread_id=$1 order by staff_seq desc limit 1`,[thread]);
   assert.equal((await done.innerText()).trim(),'E-poçt göndərildi · '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}).format(at));assert.equal(await tell(wide).count(),0);await shot(wide,'gonderildi-1280');
   await wide.reload({waitUntil:'domcontentloaded'});await wide.locator('.ps-thread[data-thread-id="'+thread+'"]').click();await done.waitFor();
   for(const p of phones){await p.reload({waitUntil:'domcontentloaded'});await p.locator('.ps-thread[data-thread-id="'+thread+'"]').click();const mark=p.getByRole('img',{name:/^E-poçt göndərildi · /});await mark.waitFor();assert.equal((await mark.innerText()).trim(),'','only the tick');const m=await placed(p);assert(m.overflow<=0&&m.page<=0&&!m.overlap,JSON.stringify(m));}
   await shot(phones[0],'gonderildi-390');
   if(shots)for(const width of [1280,390]){const c=await browser.newContext({viewport:{width,height:560}}),p=await c.newPage();await p.route('**/assets/logo.png',r=>r.fulfill({path:'assets/logo.png',contentType:'image/jpeg'}));await p.setContent(letters[0].html);await p.waitForTimeout(300);await shot(p,'mektub-'+width);await c.close();}
   // The customer answers: nothing is left in the row.
   await supportCustomer(pool,{userId:CUSTOMER.id},'send',{threadId:thread,clientId:randomUUID(),body:'Təşəkkür edirəm'});await done.waitFor({state:'detached',timeout:25000});assert.equal(await tell(wide).count(),0);
   await Promise.all([wide,...phones].map(p=>p.context().close()));
  });

  await t.test('"Mesajı aç" opens that conversation, also after signing in, and never somebody else’s',async()=>{
   const path=letters[0].html.match(/href="https?:\/\/[^"/]+(\/\?support=[a-f0-9-]{36})"/)[1];assert.equal(path,'/?support='+thread);
   const mine=await(await site.context()).newPage();await mine.goto(front.origin+path,{waitUntil:'domcontentloaded'});await mine.locator('#aiSupportPanel.is-open').getByText('Bəli, ödənişdən sonra açılır.').waitFor();
   const guest=await(await site.context({},null)).newPage();await guest.goto(front.origin+path,{waitUntil:'domcontentloaded'});
   await guest.locator('#aiSupportPanel.is-open .support-login-required a').click();await guest.waitForURL(/\/hesab\?/);assert.equal(new URL(guest.url()).searchParams.get('next'),path);
   await guest.locator('input[name=email]').fill(CUSTOMER.email);await guest.locator('input[name=password]').fill(CUSTOMER.password);await guest.locator('input[name=password]').press('Enter');
   await guest.waitForURL(u=>u.pathname+u.search===path);await guest.locator('#aiSupportPanel.is-open').getByText('Bəli, ödənişdən sonra açılır.').waitFor();
   const other=await(await site.context({},people.p2)).newPage(),asked=[];other.on('response',async r=>{if(r.url().includes('/api/community/support/'))asked.push(await r.text().catch(()=>''));});
   await other.goto(front.origin+path,{waitUntil:'domcontentloaded'});await other.locator('#aiSupportToggle').waitFor();await other.waitForTimeout(2500);
   assert(!(await other.content()).includes('ödənişdən sonra açılır'));assert(!asked.join('').includes('ödənişdən sonra açılır'),'the server gives nothing of it');
  });
 }finally{await site.close();provider.closeAllConnections();provider.close();await rm(dir,{recursive:true,force:true});}
});
