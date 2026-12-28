// SX-1 helpers: every window with an optional reason, opened in a real browser. A small synthetic server answers.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {sellerPage} from '../../mirpanel-admin/community/seller-page.mjs';

const id='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',group='00000000-0000-4000-8000-000000000003',at='2026-12-20T12:00:00Z';
const head=css=>'<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+css.map(x=>'<link rel="stylesheet" href="'+x+'">').join('');
const refund=`import * as r from '/completed-order-refund.js?v=test';window.writes=[];
 const base={orderCode:'10021',canEditAmount:true,paidCents:599,previousRefundCents:0,lines:[{index:0,title:'Netflix Şəxsi',plan:'1 ay',quantity:1,remainingQuantity:1,paidCents:599,refundedCents:0,remainingCents:599}],units:[{index:0,ordinal:0,room:'3',deliveryId:'two',cancelled:false}],selected:[{index:0,quantity:1,ordinals:[0]}],fullCents:599,refundCents:599,term:{remainingDays:18,totalDays:30,cents:359},previewToken:'t1'};
 const api=async(url,options)=>{const b=options?.body?JSON.parse(options.body):null;if(b&&!b.quote){window.writes.push(b);return {ok:true};}
  return url.includes('cancel-fulfillment')?{orderCode:'10022',lines:[{title:'Netflix Şəxsi',plan:'1 ay',quantity:1}],refundCents:599,paidCents:599,method:'MirPanel balansı',refundStatus:'wallet_refunded',previewToken:'p'}:base;};
 document.querySelector('#start').onclick=()=>r[location.pathname==='/w/pending'?'openPendingCancellation':'openCompletedRefund']('order',{api,updated(){},returnFocus:document.querySelector('#start')});`;
const pages={
 completed:()=>head(['/admin.css'])+'<body style="background:#111"><button id=start>Aç</button><script type=module>'+refund+'</script>',
 pending:()=>pages.completed(),
 wallet:()=>head(['/admin.css','/admin-community-panel.css','/admin-mobile-v2.css'])+`<style>body{background:#0c0f14;color:#f0f2f5}button{color:inherit;background:none;cursor:pointer}</style><main></main><script type=module>
  import {mountUsers} from '/admin-wallet-users.js';window.writes=[];
  const user={id:'abc',name:'Sintetik Müştəri',memberNumber:1234,balanceCents:3235,spentCents:775,orderCount:2,email:'numune@example.com',createdAt:'2026-12-21T00:00:00Z'};
  const items=[{id:'1',title:'Balans düzəlişi',cents:500,kind:'admin_credit',actor_name:'Sınaq admini',reason:'Admin tərəfindən balans əlavə edildi',created_at:'${at}'}];
  mountUsers({root:document.querySelector('main'),alive:()=>true,call:async(path,data)=>{
   if(data){window.writes.push({path,...data});return {id:'1'};}
   if(path.startsWith('/users?'))return {users:[user],total:1};
   if(path.startsWith('/users/'))return {user,totalCents:775,orders:[],profile:{},loginMethod:'google',tabCounts:{orders:2,replacements:0}};
   if(path.startsWith('/wallet?'))return {cents:3235,items,total:1,historyTotal:1,debitAvailable:true};
   if(path.startsWith('/user-controls'))return {plans:[],identity:{id:'abc',email:user.email,password_login:true,emailVerified:true}};
   return {items:[],total:0};}});</script>`,
 chatwallet:()=>head(['/community-assets/private-support.css'])+`<body style="background:#12151c;color:#e8e8ea"><main></main><script type=module>
  import {mountSupportDesk} from '/community-assets/private-support-staff.js';window.writes=[];
  const id='${id}',cents=3235,rows=[{kind:'admin_credit',title:'Əl ilə əlavə',cents:500,actor_name:'Sınaq admini',reason:'Admin tərəfindən balans əlavə edildi',at:'${at}'}];
  mountSupportDesk(document.querySelector('main'),{admin:true,api:async action=>action==='list'?{owner:true,threads:[{id,customer:'Sınaq Müştəri',last_message:'Sınaq mesajı'}]}:
   action==='thread'?{thread:{id,status:'new'},customerId:'fixture',customerName:'Sınaq Müştəri',canReply:true,customerPresence:{online:true},overview:{balanceCents:cents,orderCount:0},messages:[]}:
   action==='profile'?{name:'Sınaq Müştəri',email:'numune@example.com',memberNumber:'1000',balanceCents:cents,spentCents:0,orderCount:0,registeredAt:'${at}',specialPrices:[],orders:[]}:
   action==='balance'?{id:'fixture',name:'Sınaq Müştəri',cents,items:rows,more:false}:{},mutateWallet:async(kind,b)=>{window.writes.push({kind,...b});}});</script>`,
 chatcard:()=>head(['/community-assets/order-chat-cards.css','/community-assets/private-support.css'])+`<style>body{background:#151619;color:white;font:14px system-ui;margin:0}main{display:flex;flex-direction:column;gap:8px;width:min(100% - 24px,390px);margin:auto;padding:12px 0}</style><main></main><script type=module>
  import {orderChatCard} from '/community-assets/order-chat-cards.js';window.writes=[];
  const main=document.querySelector('main');let card={id:'topup:test',topupId:'test',kind:'topup',status:'reviewing',amount:500,at:'${at}',changedAt:'${at}',receiptAvailable:true,receiptMime:'image/png',currentBalance:0,canDecide:true};
  const draw=()=>main.replaceChildren(orderChatCard(card,{admin:true,customerName:'Sınaq Müştəri',onDecision:draw,topupAction:async b=>{window.writes.push(b);card={...card,status:'rejected',reason:b.reason||'',actor:'Sınaq admini'};}}),orderChatCard({...card,canDecide:false},{admin:false}));draw();</script>`,
 topups:()=>head(['/admin.css','/admin-topup-finance.css','/admin-mobile-v2.css'])+`<body style="background:#0c0f14;color:#f0f2f5"><main id="communityShopView"></main><script type=module>
  import {mountShop} from '/admin-shop.js';window.writes=[];
  const row={id:'${id}',source:'card-to-card',purpose:'topup',status:'reviewing',method:'manual',requested_cents:500,display_number:7,history_number:7,user_name:'Sınaq Müştəri',user_id:'a',created_at:'${at}',submitted_at:'${at}',card_bank:'ABB',card_last4:'1234'};
  mountShop({root:document.querySelector('main'),alive:()=>true,call:async(path,b)=>{if(b?.action==='reject'){window.writes.push(b);Object.assign(row,{status:'rejected',rejection_reason:b.reason||'',decided_by_name:'Sınaq admini'});return {ok:true};}return path.includes('topups')?{topups:[{...row}],total:1}:{drafts:[],items:[]};}});</script>`,
 staff:()=>head(['/community-assets/staff-reader.css'])+`<body><main></main><p id="staffError"></p><script type=module>
  import {supportView} from '/community-assets/staff-support.js';window.writes=[];
  const card=document.createElement('article');document.querySelector('main').append(card);const button=(t,fn)=>{const b=document.createElement('button');b.textContent=t;b.onclick=fn;return b;};
  supportView(document.querySelector('main'),{user:{id:'b',name:'Sınaq Müştəri',memberNumber:1001},permissions:{},topups:[],ledger:[],notes:[],history:[{order_code:'77',state:'completed',completed_at:'${at}',actor:'Sınaq işçisi',reason:''}],
   details:[{number:'78',method:'Balans',units:[{product:'Sınaq məhsulu',package:'1 ay',deliveredAt:'${at}',quantity:1,unitId:'${id}',deliveryId:'${id}',serviceUntil:'2027-01-20',warranty:'Zəmanət 30 gün',warrantyUntil:'2027-01-20',canReplace:true}]}]},{button,cards:new Map([['78',card]]),reload:async()=>{},call:async(path,b)=>{window.writes.push(b);return {state:'completed'};}});</script>`,
 stock:()=>head(['/admin.css','/ready-stock-admin.css'])+`<main style="padding:12px"><div id="stock"></div></main><script type=module>
  import {mountReadyStock} from '/ready-stock-admin.js';window.writes=[];
  const data={products:[{id:'netflix',title:'Netflix Şəxsi',message:'',readyTotal:1,plans:[{index:0,title:'1 ay',signature:'fixture',sales:5,ready:1}]}],accounts:[],netflixRooms:[{id:'${id}',groupId:'${group}',accountEmail:'numune@example.com',name:'1',planName:'1 ay',endsOn:'2027-03-01',deliveryId:'${other}',status:'paid',active:true,paidUntil:'2027-01-01',customer:{name:'Sınaq Müştəri',id:'fixture',memberNumber:'TEST'}}]};
  mountReadyStock(document.querySelector('#stock'),async(url,options)=>{const x=options?.body?JSON.parse(options.body).assignedStock:null;if(!x)return data;
   if(x.action==='open')return {revision:'r',email:'numune@example.com',password:'Test-Pass-123',name:'1',pin:'0000',paidUntil:'2027-01-01'};
   if(x.action==='targets')return {paidUntil:'2027-01-01',targets:[{id:'${other}',email:'numune2@example.com',name:'5',available:true,compatible:true,endsOn:'2027-03-01'}]};window.writes.push(x);return {saved:true};});</script>`,
 seller:()=>sellerPage(),
 orders:()=>head(['/account-design.css','/browser-orders.css'])+`<body style="margin:0;background:#080b0d;color:white;font:14px system-ui"><main class="account-panel" style="max-width:920px;margin:20px auto;padding:10px"><h1>Sifarişlərim</h1><section id="browserOrders"></section><p id="browserOrdersError" hidden></p><button id="browserOrdersMore" hidden>More</button><dialog id="browserReceipt"><button id="browserReceiptClose">Close</button><div id="browserReceiptContent"></div></dialog></main><script>window.mirpanelAccountMounting=true;</script><script src="/browser-orders.js"></script>`
};
const roots=['mirpanel-admin/public','mirpanel-admin/community/public','.'];
export async function openWindows(root='.'){
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://local').pathname,send=(type,body)=>{res.setHeader('Content-Type',type+'; charset=utf-8');res.end(body);};
  if(path.startsWith('/w/'))return send('text/html',pages[path.slice(3)]());
  if(path.startsWith('/api/community/seller/')){
   let raw='';for await(const b of req)raw+=b;const order={id,code:'10021',title:'Synthetic product',plan:'1 month',line:0,quantity:1,remaining:1,status:'pending',createdAt:at,permissions:{cancellation:true,delivery:true}};
   if(path.endsWith('/order-cancel')){const b=JSON.parse(raw);if(!b.preview)server.writes.push(b);return send('application/json',JSON.stringify({ok:true}));}
   return send('application/json',JSON.stringify(path.endsWith('/products')?{items:[]}:{seller:{name:'Synthetic seller'},items:[order]}));
  }
  const name=path.split('/').pop();
  if(/^[a-z0-9-]+\.(js|mjs|css)$/.test(name))for(const dir of roots)try{return send(name.endsWith('.css')?'text/css':'text/javascript',await readFile(join(root,dir,name)));}catch{}
  res.writeHead(404);res.end();
 });
 server.writes=[];await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const pw=process.env.MIRPANEL_PLAYWRIGHT,{chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 return {server,browser,base:'http://127.0.0.1:'+server.address().port,async close(){await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
// label: what the owner, staff member or seller reads; customer: the customer will see the reason; fill: the other required fields.
const button=(root,name)=>root.getByRole('button',{name,exact:true});
export const windows=[
 {name:'completed',open:p=>p.locator('#start').click(),box:'.refundDialog',confirm:/Ləğv et və 5,99/,customer:true,max:1000},
 {name:'pending',open:p=>p.locator('#start').click(),box:'.refundDialog',confirm:/Ləğv et və 5,99/,customer:true,max:1000},
 ...['Əlavə et','Çıx'].map((action,i)=>({name:'wallet',shot:'wallet-'+(i?'debit':'credit'),box:'dialog[open]',confirm:'Davam et',then:i?'Balansdan çıx':'Təsdiqlə və əlavə et',max:300,
  open:async p=>{await p.getByRole('button',{name:/Sintetik Müştəri/}).first().click();await button(p,action).click();},fill:p=>p.getByRole('textbox',{name:'AZN məbləği'}).fill('5')})),
 ...['＋ Əlavə et','− Çıx'].map((action,i)=>({name:'chatwallet',shot:'chatwallet-'+(i?'debit':'credit'),box:'[role=dialog][aria-label="Balans"],dialog[aria-label="Balans"]',confirm:/yeni balans/,max:300,
  open:async p=>{await p.locator('.ps-thread').first().click();await p.locator('.ps-profile-trigger').click();await p.getByRole('dialog',{name:'Müştəri profili'}).getByRole('button',{name:/^Balans/}).click();await button(p.getByRole('dialog',{name:'Balans',exact:true}),action).click();},
  fill:p=>p.getByRole('dialog',{name:'Balans',exact:true}).getByRole('textbox',{name:'Məbləğ'}).fill('5,00')})),
 {name:'chatcard',open:p=>button(p.locator('main'),'Ləğv et').first().click(),box:'.mp-topup-inline',confirm:'Ləğv et',customer:true,max:1000},
 {name:'topups',open:p=>button(p,'Rədd et').click(),box:'dialog[open]',confirm:'Rəddi təsdiqlə',customer:true,max:1000},
 {name:'staff',open:p=>button(p,'Əvəzlə').click(),box:'dialog[open]',confirm:'Əvəzləməni təsdiqlə',max:500},
 {name:'stock',shot:'stock-save',box:'.readyAssignedDialog[open]',confirm:'Dəyişiklikləri saxla',max:500,open:p=>openStock(p,'Məlumatları düzəlt')},
 {name:'stock',shot:'stock-swap',box:'.readyAssignedDialog[open]',confirm:'Dəyişməni təsdiqlə',max:500,open:p=>openStock(p,'Otağı / hesabı dəyiş'),
  fill:async p=>{await p.locator('[name=targetId]').selectOption(other);await p.locator('[name=disposition]').selectOption('review');}},
 {name:'seller',box:'#sellerDialog',confirm:'Ləğvi təsdiqlə',english:true,customer:true,max:1000,open:async p=>{await button(p,'Ləğv et').click();await p.locator('#sellerDialog textarea').waitFor();}}
];
async function openStock(p,action){await button(p,'Hesablara bax').click();await p.getByRole('button',{name:/^Satılıb/}).click();await p.locator('#stock button[title="İdarə et"],#stock button[aria-label="İdarə et"]').first().click();await button(p,action).first().click();await p.locator('.readyAssignedDialog [name=reason]').waitFor();}
// The customer's own order list. Texts come from account-orders.mjs, checked in sx1-reason-money.
export const customerOrders=page=>page.evaluate(()=>{
 const make=(n,extra)=>({id:'12345678-1234-4234-8234-'+String(n).padStart(12,'0'),orderCode:String(9000+n),product:'Sınaq məhsulu',amount:5.49,status:'cancelled',paymentConfirmed:true,createdAt:'2026-12-20T09:00:00Z',items:[{title:'Sınaq məhsulu',quantity:n===2?2:1,planName:'1 ay',unitCents:549}],...extra});
 const money={state:'wallet_refunded',destination:'mirpanel',cents:549,message:'Məbləğ MirPanel balansınıza qaytarılıb'},card={state:'card_pending',message:'Kart üzrə geri ödəniş gözlənilir'};
 const silent=(full,refund,text)=>({refund,cancellation:{full,lines:[{index:0,quantity:1}],refundCents:549,refundStatus:refund.state,reason:null,reasonOmitted:true},cancellationInfo:{code:'fulfillment_cancelled',source:'admin',reason:text,reasonOmitted:true,at:'2026-12-20T10:00:00Z'}});
 const orders=[make(1,silent(true,money,'Sifarişiniz ləğv edildi. 5,49 ₼ balansınıza qaytarıldı.')),make(2,{status:'completed',...silent(false,money,'Sifarişinizin bir hissəsi ləğv edildi. 5,49 ₼ balansınıza qaytarıldı.')}),make(3,silent(true,card,'Sifarişiniz ləğv edildi.')),
  make(4,{refund:money,cancellation:{full:true,lines:[{index:0,quantity:1}],refundCents:549,refundStatus:'wallet_refunded',reason:'Sınaq səbəbi'},cancellationInfo:{code:'fulfillment_cancelled',source:'admin',reason:'Sınaq səbəbi',at:'2026-12-20T10:00:00Z'}}),
  make(5,{refund:money,cancellation:{full:true,lines:[{index:0,quantity:1}],refundCents:549,refundStatus:'wallet_refunded',reason:''},cancellationInfo:{code:'reason_not_recorded',reason:'Ləğv səbəbi qeydə alınmayıb. Dəstəyə müraciət edin',at:'2026-12-20T10:00:00Z'}})];
 window.mountBrowserOrders({profile:true,api:async path=>{if(/^my-orders(\?|$)/.test(path))return {accountId:'owner',orders,nextCursor:null};if(path.endsWith('/inputs'))return {accountId:'owner',orderId:path.split('/')[1],lines:[]};throw Error(path);}});
});
