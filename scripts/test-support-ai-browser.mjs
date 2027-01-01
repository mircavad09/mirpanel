import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {SUPPORT_AI_OPERATOR_PROMPT} from '../mirpanel-admin/community/support-ai-reply.mjs';
const pw=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');

const id='00000000-0000-4000-8000-000000000001';
const thread={id,status:'new',mode:'bot',staffReadSeq:'0',customerReadSeq:'0'};
let typingUntil, staffTypingUntil, typingOperator, lastStaffMessage, lastCustomerAt;
const welcome='Salam, xoş gəlmisiniz! Sualınızı yazın, operator cavab verəcək.';
const messages=['system','bot'].map((sender,i)=>({id:String(i),seq:String(i+1),sender,
 body:i?welcome:'Sınaq: gizli sistem sətri',created_at:'2026-12-17T12:00:00Z'}));
let settings={enabled:true,entries:[]};
const faq={start:'10:00',end:'00:00',categories:[{name:'Sınaq FAQ',questions:[{question:'Saxlanmış sual',answer:'Saxlanmış cavab'}]}]};

const server=http.createServer(async(req,res)=>{
 const path=new URL(req.url,'http://local').pathname,action=path.split('/').at(-1);
 const respond=(type,data)=>{res.setHeader('Content-Type',type);res.end(data);};
 const html=body=>respond('text/html; charset=utf-8','<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'+body);
 const json=value=>respond('application/json',JSON.stringify(value));
 try{
  if(path==='/customer')return html('<link rel="stylesheet" href="/support-widget.css"><main id="supportWidget" data-support-open="true"><button id="aiSupportToggle" aria-expanded="true"></button><section id="aiSupportPanel" class="support-panel is-open"><header><div class="support-heading"><div><strong id="aiSupportTitle"></strong><small id="supportLiveState"></small></div></div></header><div class="support-messages"></div></section></main><script>window.mirpanelAccountProfile={id:"a"}</script><script type="module">import {mountPrivateSupport} from "/community-assets/private-support-customer.js";mountPrivateSupport(document.querySelector("main"));</script>');
  if(path==='/admin')return html('<link rel="stylesheet" href="/community-assets/private-support.css"><main></main><script type="module">import {mountSupportDesk} from "/community-assets/private-support-staff.js";const api=async(a,b)=>(await fetch("/fixture/"+a,b?{method:"POST",body:JSON.stringify(b)}:{})).json(); mountSupportDesk(document.querySelector("main"),{admin:true,api});</script><section id="ai-settings"></section><script type="module">import {mountSupportAI} from "/community-assets/support-ai-admin.js"; mountSupportAI(document.querySelector("#ai-settings"),async(a,b)=>(await fetch("/fixture/"+a,b?{method:"POST",body:JSON.stringify(b)}:{})).json());</script>');
  if(path.startsWith('/fixture/')){
   if(action==='list')return json({owner:true,actor:'owner',counts:{},threads:[{id,status:'new',mode:'bot',customer:'Nümunə müştəri'}]});
   if(action==='thread')return json({thread,messages,customerName:'Nümunə müştəri',typingUntil:staffTypingUntil});
   if(action==='faq')return json(faq);
   if(action==='ai-knowledge'){
    if(req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;const input=JSON.parse(raw);settings={...settings,...input,enabled:input.customerEnabled??settings.enabled};}
    return json(settings);
   }
   return json({});
  }
  if(path==='/assets/logo.png')return respond('image/png',await fs.readFile('assets/logo.png'));
  if(path==='/api/team/avatar/owner')return respond('image/webp',await fs.readFile('mirpanel-admin/community/public/avatar-pisik.webp'));
  if(path.startsWith('/api/')){
   if(['session','thread','start'].includes(action))return json({authenticated:true,accountId:'a',config:{aiEnabled:settings.enabled},thread:{...thread,typingOperator,lastStaffMessage,lastCustomerAt},messages,typingUntil,typingIsAI:!typingOperator});
   if(action==='order-chat'&&lastStaffMessage)return json({accountId:'a',items:[{id:'synthetic-order',kind:'completed',at:lastStaffMessage.createdAt,orderCode:'10000',lines:[{title:'Nümunə məhsul',plan:'1 ay'}],amount:499,currency:'AZN'}]});
   if(action==='faq')return json({...faq,categories:Array.from({length:5},(_,i)=>({id:'category-'+i,name:'Sınaq',questions:[]}))});
   if(action==='send'){
    let raw='';for await(const part of req)raw+=part;const input=JSON.parse(raw);
    const body=input.handoff?'Operatorla danışmaq istəyirəm.':input.body;
    const append=(sender,text,client_id)=>{
     const seq=String(messages.length+1);messages.push({id:seq,seq,sender,body:text,client_id,supportIntake:text===SUPPORT_AI_OPERATOR_PROMPT,created_at:new Date().toISOString()});
    };
    append('customer',body,input.clientId);
    if(body==='Spotify şifrəm işləmir'){
     thread.mode=thread.status='waiting';
     append('bot','Aydındır: Spotify · hesaba giriş problemi. Operatora ötürdüm, görən kimi cavab verəcək.');
    }else{
     const answer=body.includes('CapCut')?'CapCut Pro · 4,99 ₼.\nhttps://mirpanel.com/mehsul/capcut':body.includes('Operator')?SUPPORT_AI_OPERATOR_PROMPT:'Hansı məhsulun qiymətini və paketlərini öyrənmək istəyirsiniz?';
     await new Promise(resolve=>setTimeout(resolve,300));
     append('bot',answer);
    }
    return json({thread,messages,acceptedClientId:input.clientId});
   }
   return json({});
  }
  if(!/^\/(?:community-assets\/[a-z.-]+|support-widget\.css|checkout-sounds\.js|notification-sounds\.js)$/.test(path)){res.statusCode=404;return res.end();}
  const file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+action:action;
  return respond(file.endsWith('.svg')?'image/svg+xml':file.endsWith('.css')?'text/css':'text/javascript',await fs.readFile(file));
 }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const output=process.env.MIRPANEL_AI_SHOTS||'outputs/support-ai';
 await fs.mkdir(output,{recursive:true});
 for(const width of [390,1280]){
  typingUntil=new Date(Date.now()+6000).toISOString();
  const page=await browser.newPage({viewport:{width,height:850}}),errors=[];
  page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/customer');
  await page.getByText(welcome,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Sifarişim haqqında',exact:true}).waitFor();
  assert.equal(await page.getByText(/xoş gəlmisiniz/).count(),1);
  assert.equal(await page.locator('.support-faq button').count(),4);
  await page.reload();
  await page.getByText(welcome,{exact:true}).waitFor();
  assert.equal(await page.getByText(/xoş gəlmisiniz/).count(),1);
  await page.screenshot({path:output+'/support-welcome-'+width+'.png'});
  await page.getByRole('status',{name:'MirPanel AI yazır'}).waitFor();
  await page.screenshot({path:output+'/support-typing-'+width+'.png'});
  typingUntil=null;
  await page.getByRole('status',{name:'MirPanel AI yazır'}).waitFor({state:'hidden',timeout:8000});
  assert.equal(await page.getByText(messages[0].body,{exact:true}).count(),0);
  await page.waitForFunction(()=>[...document.images].some(img=>img.src.endsWith('mirpanel-ai-logo.svg')&&img.complete&&img.naturalWidth===256));
  const input=page.getByRole('textbox',{name:'Dəstək mesajınız'});
  await input.fill('CapCut neçəyədir');await page.getByRole('button',{name:'Mesajı göndər'}).click();
  const original=await page.locator('.support-typing-bubble').elementHandle();
  await page.getByText(/4,99 ₼/).last().waitFor();
  assert.match(await original.textContent(),/4,99 ₼/);
  assert.equal(await page.getByText('Göndərilir…',{exact:true}).count(),0);
  await page.getByRole('link',{name:'https://mirpanel.com/mehsul/capcut'}).last().waitFor();
  await page.getByLabel('Yardım və ayarlar').click();
  await page.getByRole('button',{name:'Qiymətlər',exact:true}).waitFor();
  await page.screenshot({path:output+'/support-questions-'+width+'.png'});
  await page.getByRole('button',{name:'Qiymətlər',exact:true}).click();
  await page.getByText('Hansı məhsulun qiymətini və paketlərini öyrənmək istəyirsiniz?',{exact:true}).last().waitFor();
  await page.getByRole('button',{name:'Operatorla danış',exact:true}).click();
  await page.getByText(SUPPORT_AI_OPERATOR_PROMPT,{exact:true}).last().waitFor();
  assert.equal(await page.locator('#aiSupportTitle').textContent(),'MirPanel AI');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:output+'/support-intake-'+width+'.png'});
  await input.fill('Spotify şifrəm işləmir');await page.getByRole('button',{name:'Mesajı göndər'}).click();
  await page.getByText('Operator gözlənilir',{exact:true}).waitFor();
  const waiting=page.locator('.support-waiting');
  assert((await waiting.boundingBox()).height<=36);
  assert.equal(await waiting.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.locator('.support-private-topics').waitFor({state:'hidden'});
  assert.equal(await page.getByText('Mesajınız qəbul edildi, əməkdaş cavab verəcək.',{exact:true}).count(),0);
  await page.screenshot({path:output+'/support-waiting-'+width+'.png'});
  thread.mode='bot';thread.status='new';
  staffTypingUntil=new Date(Date.now()+6000).toISOString();
  await page.goto(base+'/admin');
  await page.locator('.ps-thread').first().click();
  await page.getByRole('status',{name:'Nümunə müştəri yazır'}).waitFor();
  const staffBubble=page.locator('.support-typing-bubble');
  assert.equal((await staffBubble.locator('p').textContent()).trim(),'','staff see only the moving dots');
  assert.equal(await staffBubble.locator('.support-typing-dots i').count(),3);
  assert((await staffBubble.locator('.sc-bubble').boundingBox()).height<=40);
  staffTypingUntil=null;
  await page.getByRole('status',{name:'Nümunə müştəri yazır'}).waitFor({state:'hidden',timeout:7000});
  assert.equal(await page.locator('main').getByText('AI bilik bazası',{exact:true}).count(),0);
  await page.evaluate(()=>document.querySelector('main').style.setProperty('display','none','important'));
  assert.equal(await page.locator('#ai-settings nav button').count(),5);
  await page.getByText('Sual əlavə et',{exact:true}).click();
  await page.getByLabel('Sual',{exact:true}).last().fill('Sınaq sualı '+width);
  await page.getByLabel('Cavab',{exact:true}).last().fill('Sınaq cavabı');
  await page.getByRole('button',{name:'Saxla',exact:true}).click();
  await page.getByText('Saxlanıldı.',{exact:true}).waitFor();
  assert.equal(settings.entries.at(-1).question,'Sınaq sualı '+width);
  await page.getByRole('button',{name:'Çat FAQ',exact:true}).click();
  assert.equal(await page.getByLabel('Sual',{exact:true}).inputValue(),'Saxlanmış sual');
  assert.equal(await page.getByLabel('Cavab',{exact:true}).inputValue(),'Saxlanmış cavab');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  await page.screenshot({path:output+'/support-admin-'+width+'.png'});
  const mode=page.getByRole('switch',{name:'Müştəri AI-si'});
  await mode.click();
  await page.getByRole('switch',{name:'Müştəri AI-si',checked:false}).waitFor();
  await page.screenshot({path:output+'/support-ai-off-toggle-'+width+'.png'});
  typingOperator={name:'Nümunə operator'};typingUntil=new Date(Date.now()+9000).toISOString();
  await page.goto(base+'/customer');
  await page.locator('#aiSupportTitle').filter({hasText:'MirPanel dəstək'}).waitFor();
  const operatorBubble=page.getByRole('status',{name:'Nümunə operator yazır'});
  await operatorBubble.waitFor();
  assert.equal((await operatorBubble.locator('p').textContent()).trim(),'yazır');
  const dots=operatorBubble.locator('.support-typing-dots i');
  assert.equal(await dots.count(),3);
  assert.equal(await dots.first().evaluate(el=>getComputedStyle(el).width),'6px');
  assert.equal(await dots.nth(1).evaluate(el=>getComputedStyle(el).animationDelay),'0.15s');
  assert((await operatorBubble.locator('.sc-bubble').boundingBox()).height<=40);
  assert.equal(await page.getByText(/AI-dan soruş|AI köməkçi|Operator gözlənilir/).filter({visible:true}).count(),0);
  assert.equal(await page.getByText(SUPPORT_AI_OPERATOR_PROMPT,{exact:true}).count(),0);
  await page.screenshot({path:output+'/support-operator-typing-'+width+'.png'});
  const now=new Date('2026-12-20T12:00:00Z');
  await page.clock.install({time:now});
  typingOperator={name:'Mircavad Cavadzadə'};typingUntil=null;
  lastCustomerAt=now.toISOString();
  messages.splice(2,Infinity,{id:'customer-fixture',seq:'99',sender:'customer',body:'Sifarişimlə bağlı sualım var.',created_at:lastCustomerAt});
  await page.evaluate(()=>sessionStorage.removeItem('mirpanel.support.view.v1'));
  await page.reload();
  const status=page.locator('#supportLiveState'),title=page.locator('#aiSupportTitle');
  await status.filter({hasText:'Onlayn'}).waitFor();
  assert.equal(await title.textContent(),'MirPanel dəstək');
  await page.waitForFunction(()=>{const img=document.querySelector('.support-heading .support-bot-logo');return img?.getAttribute('src')==='/assets/logo.png'&&img.naturalWidth>0;});
  await page.screenshot({path:output+'/support-header-waiting-'+width+'.png'});
  lastStaffMessage={name:'Səmayə',avatarUrl:'/api/team/avatar/owner?v=1',createdAt:now.toISOString()};
  messages.push({id:'staff-fixture',seq:'100',sender:'staff',name:'Səmayə',body:'Salam, sizə necə kömək edə bilərəm?',created_at:now.toISOString()});
  await page.reload();
  // The header is the same for everyone; the operator's name and picture stand in the conversation.
  await page.locator('.support-private-message.is-staff .sc-author').filter({hasText:'Səmayə'}).last().waitFor();
  assert.equal(await title.textContent(),'MirPanel dəstək');assert.equal(await page.locator('.support-operator-photo').count(),0);
  assert.equal(await status.textContent(),'Onlayn');
  await page.locator('.mp-chat-order-message .sc-menu-trigger').waitFor({state:'attached'});
  assert.equal(await page.locator('.sc-reply:visible,.mp-chat-order-reply:visible').count(),0);
  for(const selector of ['.support-private-message .sc-menu-trigger','.mp-chat-order-message .sc-menu-trigger']){
   const button=page.locator(selector).first();
   const style=await button.evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderTopWidth,s.boxShadow,el.offsetWidth,el.offsetHeight];});
   assert.deepEqual(style.slice(0,3),['rgba(0, 0, 0, 0)','0px','none']);
   assert(style[3]>=28&&style[4]>=28);
  }
  await page.screenshot({path:output+'/support-header-online-'+width+'.png'});
  await page.clock.fastForward(300001);
  await status.filter({hasText:'Onlayn'}).waitFor();
  assert.equal(await title.textContent(),'MirPanel dəstək');
  await page.screenshot({path:output+'/support-header-idle-'+width+'.png'});
  lastCustomerAt=new Date(+now+300002).toISOString();
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await status.filter({hasText:'Onlayn'}).waitFor();
  lastStaffMessage={name:'Rizvan',createdAt:lastCustomerAt};
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await status.filter({hasText:'Onlayn'}).waitFor();
  lastStaffMessage=lastCustomerAt=null;
  settings.enabled=true;typingOperator=null;typingUntil=null;
  await page.close();
  messages.splice(2);
  console.log('PASS '+width+'px: hidden system rows, AI logo, knowledge editor and no page errors');
 }
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
