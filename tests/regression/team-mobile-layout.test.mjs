import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';

test('mobile team views, compact support strip and problem sheet preserve desktop layout',{timeout:110000},async()=>{
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const screen=process.env.MIRPANEL_MOBILE_E_SHOTS;
 if(screen)await mkdir(screen,{recursive:true});
 const fixture=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#121317;color:#e8e8ea;font-family:Segoe UI,Arial,sans-serif}#support:not(.private-support-desk){display:none}.mpMobileDialogClose{display:block}</style>
 <link rel="stylesheet" href="/admin-mobile-v2.css"><aside id="adminSidebar"><nav class="nav"></nav></aside><main id="support"></main><button id="sheet">Open fixture sheet</button>
 <script>
 const role=new URLSearchParams(location.search).get('role'),seller=role==='seller';
 if(role!=='owner')window.MirpanelTeam={role};
 const peer={id:'fixture-peer',name:'Alexandra Sample',role:seller?'staff':'seller',online:true,productLabels:['Prime Video','Netflix']};
 const msg={id:'one',author:peer.name,authorKey:peer.id,text:'Ready to check.',original:'Ready to check.',createdAt:'2026-12-20T09:08:00Z'};
 const card={id:'fixture',product:'Prime Video',code:'15459',customer:'Sample',expiresOn:'2027-01-19',status:'viewing',description:'Screen evidence',files:['sample'],replies:[]};
 window.fetch=async(resource)=>{const url=new URL(resource,location.href),room=url.searchParams.get('room');
  const payload=url.pathname.endsWith('/problem-account')?{email:'long-fixture-email-that-needs-ellipsis@example.com'}:url.pathname.endsWith('/chat')?{lang:seller?'en':'az',langChosen:true,peers:[peer],messages:[msg],problems:room==='problems'?[card]:[],canWrite:room!=='problems'}:{};
  return new Response(JSON.stringify(payload),{headers:{'Content-Type':'application/json'}});
 };
 </script><script src="/team-i18n.js"></script><script src="/team-chat.js"></script>
 <script type="module">
 import {mountSupportDesk} from '/community-assets/private-support-staff.js';
 import {openProblemStock} from '/problem-stock-admin.js';
 const threadId='00000000-0000-4000-8000-000000000001';
 const order={id:'fixture',order_code:'15459',created_at:'2026-12-19T20:33:00Z',status:'completed',amount:5.99,currency:'AZN',expiresOn:'2027-01-18',items:[{product:'Netflix Şəxsi',package:'1 aylıq',quantity:1,delivered:1,image:'/sample/problem-file'}]};
 window.openSupport=()=>mountSupportDesk(document.querySelector('#support'),{admin:role==='owner',api:async action=>action==='list'?{threads:[{id:threadId,customer:'Sample',last_message:'Question'}],owner:role==='owner'}:action==='thread'?{thread:{id:threadId,assigned:true,status:'in_progress',operatorName:'Alexandra Sample'},messages:[],customerId:'fixture-customer',customerName:'Sample',canReply:true,overview:{balanceCents:611,orderCount:2,registeredAt:'2026-11-20'}}:action==='orders'?{orders:[order,{...order,id:'fixture-2',order_code:'13090'}],counts:{all:2,active:0,cancelled:0},canViewDetails:role!=='seller'}:action==='order'?{...order,dates:{created:order.created_at,delivered:'2026-12-19T20:34:00Z'},payment:{confirmed:true},epointEvidence:{method:'apple-pay',rrn:'123456789012'},deliveries:[{fields:[{label:'E-poçt',value:'example@example.test'},{label:'Şifrə',sensitive:true,value:'fixture-only'},{label:'Otaq adı',value:'3'},{label:'Otaq kodu (PIN)',sensitive:true,value:'1234'}]}]}:{}});
 document.querySelector('#sheet').onclick=e=>void openProblemStock({button:e.currentTarget,translate:text=>text,productName:'Prime Video',report:{code:'15459',customer:'Sample',expiresOn:'2027-01-19',deliveryId:'fixture'},deliveryId:'fixture',readCurrent:async()=>({lines:[{title:'Prime Video',plan:'1 month',accounts:[{deliveryId:'fixture',fields:[{key:'email',value:'numune@example.com'},{key:'password',value:'Test-Pass-123'}]}]}]})});
 </script>`;
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  try{
   if(path==='/')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(fixture);
   if(path.endsWith('/problem-file'))return res.writeHead(200,{'Content-Type':'image/png'}).end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'));
   const name=path.split('/').pop();if(!/^[\w.-]+\.(js|css)$/.test(name))return res.writeHead(404).end();
   const root=process.env.MIRPANEL_MOBILE_E_SOURCE||'.';
   const dirs=path.startsWith('/community-assets/')?['mirpanel-admin/community/public']:['mirpanel-admin/public','.'];
   for(const dir of dirs)try{const bytes=await readFile(join(root,dir,name));return res.writeHead(200,{'Content-Type':name.endsWith('.css')?'text/css':'text/javascript'}).end(bytes);}catch{}
   res.writeHead(404).end();
  }catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
  const desktop=[[768,'owner'],[1280,'owner']];
  const cases=process.env.MIRPANEL_MOBILE_E_DESKTOP_ONLY?desktop:screen?
   [360,390,430].flatMap(width=>['owner','staff','seller'].map(role=>[width,role])).concat(desktop):
   [[360,'owner'],[390,'staff'],[430,'seller'],...desktop];
  for(const [width,role] of cases){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
   page.setDefaultTimeout(4000);
   await page.clock.setFixedTime(new Date('2026-12-20T09:12:00Z'));
   await page.goto('http://127.0.0.1:'+server.address().port+'/?role='+role);
   const shot=async name=>{if(screen)await page.screenshot({path:join(screen,width+'-'+role+'-'+name+'.png')});};
   await page.evaluate(()=>window.MirpanelTeamChat.open());
   const nav=page.locator('.teamChatChannelList'),chat=page.locator('.teamChatChannelMain');
   const peer=nav.getByText('Alexandra Sample',{exact:true});
   await peer.waitFor();
   assert.equal(await chat.isVisible(),width>=768);
   if(width<768){
    assert.equal(await nav.locator('.teamChatChannel').first().evaluate(n=>n.clientWidth),width);
    assert.equal(await page.locator('.teamChatPanel>header .teamChatClose:visible').count(),1);
    assert.equal(await page.locator('.teamChatMobileMenu:visible').count(),0);
    assert.equal(await page.locator('.teamChatPanel h2').textContent(),role==='seller'?'Team':'Komanda');
   }
   await shot('1-team-list');
   await peer.click();
   await chat.getByText('Alexandra Sample',{exact:true}).last().waitFor();
   assert.equal(await nav.isVisible(),width>=768);
   if(width<768){
    const tools=page.locator('.teamChatTools>button:visible');
    assert((await tools.count())>=2);
    for(const box of await Promise.all((await tools.all()).map(button=>button.boundingBox())))assert.deepEqual([box.width,box.height],[34,34]);
    assert((await page.locator('.teamChatMobileIdentity').textContent()).includes(role==='seller'?'Online':'Onlayn'));
   }
   await shot('2-team-chat');
   if(width<768)await page.locator('.teamChatMobileBack').click();
   await nav.getByRole('button',{name:/#(?:Problemlər|Problems)/}).click();
   await chat.getByText(/long-fixture-email/).waitFor();
   if(width<768){
    const size=await chat.locator('.teamChatProblemShot').boundingBox();
    assert.deepEqual([size.width,size.height],[72,46]);
    const field=chat.getByText(/long-fixture-email/);
    assert.equal(await field.evaluate(n=>getComputedStyle(n).textOverflow),'ellipsis');
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text;}}}));
    await chat.getByRole('button',{name:role==='seller'?'Copy email':'E-poçtu kopyala'}).click();
    await page.waitForFunction(()=>window.copied==='long-fixture-email-that-needs-ellipsis@example.com');
   }
   await shot('3-problem-card');
   await page.evaluate(()=>{window.MirpanelTeamChat.close();window.openSupport();});
   await page.locator('.ps-thread').click();
   const strip=page.locator('.ps-chat-overview');
   await strip.waitFor();
   assert.equal(await strip.locator(':scope > *').count(),3);
   assert.equal(await strip.locator('svg').count(),3);
   assert.equal(await strip.getByRole('button',{name:'2 sifariş'}).count(),1);
   if(width<768){
    assert.equal(await strip.evaluate(n=>getComputedStyle(n).flexWrap),'nowrap');
    assert.equal(await strip.locator('.ps-overview-label').first().isVisible(),false);
   }
   await shot('4-support-strip');
   await strip.getByRole('button',{name:'2 sifariş'}).click();
   const orders=page.locator('.ps-staff-orders');
   await orders.getByRole('button',{name:'Hamısı 2'}).waitFor();
   assert.equal(await orders.getByRole('button',{name:'Aktiv 0'}).count(),1);
   assert.equal(await orders.getByRole('button',{name:'Ləğv 0'}).count(),1);
   if(width<768){const box=await orders.boundingBox();assert(Math.abs(box.y+box.height-844)<=1&&box.y>0);}
   await shot('6-orders');
   if(role==='seller')assert.equal(await orders.locator('.ps-order-card').first().isDisabled(),true);
   else{
    await orders.locator('.ps-order-card').first().click();
    await orders.locator('.ps-sheet-dates').getByText('20 dekabr 00:33',{exact:false}).waitFor();
    assert.equal(await orders.locator('input').filter({visible:true}).count(),4);
    assert.equal(await orders.locator('input[type=password]').count(),0);
    assert.equal(await orders.locator('input').nth(1).inputValue(),'fixture-only');
    assert.equal(await orders.getByRole('button',{name:'RRN kopyala'}).count(),1);
    await shot('7-order-detail');
    if(width<768){
     assert.equal(await orders.getByRole('button',{name:'← Sifarişlər'}).count(),0);
     assert.equal(await orders.locator('.ps-order-card').nth(1).isVisible(),true);
     await orders.locator('.ps-order-card').first().click();await orders.getByRole('button',{name:'Hamısı 2'}).waitFor();
    }
   }
   await orders.getByRole('button',{name:'Bağla',exact:true}).click();
   await page.locator('#sheet').evaluate(b=>b.click());
   const modal=page.locator('.problemStockDialog');
   await modal.getByText('numune@example.com',{exact:true}).waitFor();
   // The modal loads its own stylesheet after opening. Check the close
   // controls only after that stylesheet has actually been applied.
   await page.waitForFunction(()=>!!document.querySelector('link[data-problem-stock-modal]')?.sheet);
   await modal.evaluate(n=>{const extra=document.createElement('button');extra.className='mpMobileDialogClose';extra.textContent='×';n.prepend(extra);});
   if(width<768){
    assert.equal(await modal.getByRole('button',{name:/^[✕×]$|^Bağla$/}).count(),1);
    const box=await modal.boundingBox();
    assert(box.height<=844*.7+1&&Math.abs(box.y+box.height-844)<=1);
   }else await modal.locator('.mpMobileDialogClose').evaluate(n=>n.remove());
   await shot('5-problem-sheet');
   if(width<768){await page.mouse.click(10,10);await modal.waitFor({state:'detached'});}
   await page.close();
  }
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
