import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#16181c;color:white;font:14px system-ui}button{color:inherit;background:#282b33;border:1px solid #363b44;border-radius:7px}</style>
<main id="liveSupportView"></main><script type="module">
const params=new URLSearchParams(location.search),role=params.get('role'),lang=params.get('lang')||'az';
if(role!=='owner')window.MirpanelTeam={role,lang};
await import('/team-i18n.js');window.MirpanelTeamI18n.remember(lang);
const {mountSupportDesk}=await import('/community-assets/private-support-staff.js');
const assignment=[['mine','agent','Alex'],['other','second','Jordan'],['waiting',null,'—']];
const threads=assignment.map(([id,assigned_to,assignee])=>({id,assigned_to,assignee,status:'in_progress',customer:'Sample Customer',last_message:'Synthetic message',unread:0}));
const item={product:'Sample Video',package:'One month',quantity:1,image:'/sample.svg'};
const order={id:'sample-order',order_code:'1001',items:[item],created_at:'2026-12-13T15:39:00Z',status:'completed',amount:9,currency:'AZN',paymentConfirmed:true,paymentMethod:'Birbank'};
const cases=[order,{...order,id:'pending-order',order_code:'1002',status:'preparing',paymentMethod:'wallet'},{...order,id:'cancelled-order',order_code:'1003',status:'cancelled',paymentMethod:'card'}];
window.calls=[];window.digits='0000';
const api=async(action,body,query='')=>{
 const id=new URLSearchParams(query).get('id');
 if(action!=='read')calls.push({action,body,query});
 if(action==='list')return {actor:'agent',agents:[{id:'second',name:'Jordan'}],counts:{all:3},threads};
 if(action==='thread'){
  const thread=threads.find(x=>x.id===id);
  return {thread:{status:thread.status,assigned:!!thread.assigned_to,operatorName:thread.assignee},customerName:'Sample Customer',customerId:'customer-1',
   canReply:thread.assigned_to!=='second',customerPresence:{seenAt:order.created_at},canViewOrders:true,canViewOrderDetails:true,
   messages:[{id:'sample-message',seq:'1',sender:'customer',name:'Sample Customer',body:'Hello, I have a question.',created_at:order.created_at}]};
 }
 if(action==='orders')return {orders:cases,canViewDetails:true};
 if(action==='order')return {...order,customer:{name:'Sample Customer',memberNumber:1001},payment:{method:'Birbank',last4:window.digits,confirmed:true},
  dates:{created:order.created_at,delivered:order.created_at},deliveries:[{fields:[{label:'E-poçt',value:'sample@example.test'}, {label:'Şifrə',value:'synthetic-secret',sensitive:true}],message:'Synthetic instructions.'}]};
 if(action==='close')threads.find(x=>x.id===body.threadId).status='closed';
 if(action==='transfer')threads.find(x=>x.id===body.threadId).assigned_to=body.targetId;
 if(action==='assist')return {reply:'Synthetic suggestion'};
 return {};
};
mountSupportDesk(document.querySelector('#liveSupportView'),{api,admin:true});
</script>`;
const server=http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://local.test').pathname;
 if(pathname==='/'){res.setHeader('content-type','text/html; charset=utf-8');return res.end(html);}
 if(pathname==='/sample.svg'){res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="52" height="52"><rect width="52" height="52" fill="#504096"/><path d="m19 14 20 12-20 12z" fill="white"/></svg>');}
 if(!/^\/[a-zA-Z0-9_/-]+\.(?:js|css)$/.test(pathname)){res.statusCode=404;return res.end();}
 const file=pathname.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+pathname.slice(18):pathname==='/team-i18n.js'?'mirpanel-admin/public/team-i18n.js':pathname.slice(1);
 try{const bytes=await fs.readFile(file);res.setHeader('content-type',pathname.endsWith('.css')?'text/css':'text/javascript; charset=utf-8');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,shots='docs/staff-chat-design-checks';
await fs.mkdir(shots,{recursive:true});
let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:390,height:820}});page.setDefaultTimeout(3200);
 const menu=page.locator('.ps-more summary'),title=page.locator('.ps-chat-title'),sheet=page.locator('.ps-staff-orders');
 const open=async id=>{await page.locator('[data-thread-id="'+id+'"]').click();await title.waitFor();};
 const go=async(role,lang='az')=>{await page.goto(origin+'/?'+new URLSearchParams({role,lang}));await page.locator('[data-thread-id=mine]').waitFor();};
 for(const role of ['owner','staff','seller']){
  await go(role);
  for(const [id,label] of [['mine','● Sizdə'],['other','● Jordandə'],['waiting','Gözləyir']]){
   await open(id);
   assert.equal(await title.locator('.ps-chat-state').innerText(),label);assert.doesNotMatch(await title.innerText(),/İcrada/);
   const more=await menu.boundingBox(),row=await title.locator('.ps-staff-heading').boundingBox();
   assert.equal(more.width,28);assert.equal(more.height,28);assert.ok(more.y>=row.y&&more.y+more.height<=row.y+row.height);
   assert.ok(await title.locator('.ps-title-strip button').evaluateAll(bs=>bs.every(b=>b.getBoundingClientRect().height<=30)));
   if(role==='owner'&&id==='mine')await page.screenshot({path:shots+'/1-chat.png'});
   await title.locator('.ps-back').click();
  }
 }
 console.log('T1 PASS: 390px status and compact heading for all three roles');
 await go('owner');await open('mine');await menu.click();
 const menuText=await page.locator('.ps-menu-items').innerText();assert.doesNotMatch(menuText,/Üzərimə götür|Söhbəti bağla/);
 await page.screenshot({path:shots+'/2-menu.png'});
 await page.getByRole('button',{name:/Müştərinin sifarişləri/}).click();await sheet.getByText('Birbank',{exact:true}).waitFor();
 assert.ok(await page.evaluate(()=>calls.some(x=>x.action==='orders'&&x.query.includes('id=mine'))));
 await sheet.getByRole('button',{name:'Bağla',exact:true}).click();
 await menu.click();await page.getByRole('button',{name:/Müştəri profili/}).waitFor();
 await page.evaluate(()=>{window.open=url=>{window.profilePath=url;};});
 await page.getByRole('button',{name:/Müştəri profili/}).click();
 assert.match(await page.evaluate(()=>window.profilePath),/topupUser=customer-1/);
 await menu.click();await page.getByRole('button',{name:/Başqa əməkdaşa ver/}).click();
 await page.getByRole('button',{name:'Jordan',exact:true}).click();
 await page.waitForFunction(()=>calls.some(x=>x.action==='transfer'&&x.body.targetId==='second'));
 console.log('T2 PASS: restricted actions absent and existing menu flows called');
 await go('owner');await open('mine');
 const orders=async()=>{await title.getByRole('button',{name:'📦 Sifarişlər'}).click();await sheet.getByText('✓ Təhvil verildi',{exact:true}).waitFor();};
 const detail=async()=>{await sheet.locator('.ps-order-card').first().click();await sheet.getByText(/Müştəriyə verilən hesab/).waitFor();};
 await orders();assert.equal(await sheet.locator('.ps-sheet-art img').count(),3);await sheet.getByText('Balans',{exact:true}).waitFor();await sheet.getByText('Kart',{exact:true}).waitFor();
 assert.ok(await sheet.evaluate(n=>Math.abs(n.getBoundingClientRect().bottom-innerHeight)<1));
 assert.equal(await sheet.getByText('13 dekabr, 19:39',{exact:true}).count(),3);
 await page.screenshot({path:shots+'/3-orders.png'});await detail();
 assert.equal(await sheet.getByLabel('Şifrə',{exact:true}).getAttribute('type'),'password');
 await sheet.getByRole('button',{name:'Göstər · Şifrə'}).click();assert.equal(await sheet.getByLabel('Şifrə',{exact:true}).getAttribute('type'),'text');
 await sheet.getByRole('button',{name:'Gizlət · Şifrə'}).click();
 await page.screenshot({path:shots+'/4-detail.png'});
 const back=sheet.getByRole('button',{name:'← Sifarişlər'});
 await sheet.getByText('Birbank ilə ödənilib ✓',{exact:true}).waitFor();await back.click();
 await sheet.getByText('✓ Təhvil verildi',{exact:true}).waitFor();
 console.log('T3 PASS: images, chips, detail, masked credential and back');
 for(const [digits,expected] of [['','Birbank ilə ödənilib ✓'],['1234','Birbank · kart •••• 1234']]){
  await page.evaluate(v=>window.digits=v,digits);await detail();await sheet.getByText(expected,{exact:true}).waitFor();await back.click();
 }
 console.log('T4 PASS: empty, placeholder and genuine card suffix');
 await sheet.getByRole('button',{name:'Bağla',exact:true}).click();await title.getByRole('button',{name:'✓ Həll edildi'}).click();
 await page.getByRole('button',{name:'Söhbəti bitir',exact:true}).click();
 await page.waitForFunction(()=>calls.some(x=>x.action==='close'&&x.body.threadId==='mine'));
 await title.waitFor({state:'detached'});
 console.log('T5 PASS: existing close endpoint and return to queue');
 await go('owner','en');await open('mine');
 const english=async locator=>assert.doesNotMatch(await locator.innerText(),/[əöğüşçıİƏÖĞÜŞÇ]|sifariş|təhvil|müştəri|tarixi|ödənilib/i);
 await english(title);await menu.click();await english(page.locator('.ps-menu-items'));
 await page.getByRole('button',{name:/Customer orders/}).click();await sheet.getByText('✓ Delivered',{exact:true}).waitFor();await english(sheet);
 await sheet.locator('.ps-order-card').first().click();await sheet.getByText('Paid with Birbank ✓').waitFor();await english(sheet);
 for(const lang of ['az','en','ur','hi'])assert.ok(await page.evaluate(lang=>window.MirpanelTeamI18n.t('chat.resolve',lang)!=='chat.resolve',lang));
 console.log('T6 PASS: English heading, actions, orders and details; all four dictionaries');
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
