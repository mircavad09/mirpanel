import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const fixture=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
 <link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css"><link rel="stylesheet" href="/admin-mobile-v2.css"><button id="open">Open</button>
 <script src="/team-i18n.js"></script>
 <script type="module">
 import {openProblemStock} from '/problem-stock-admin.js';
 window.calls=[];window.done=false;
 const customers=[{deliveryId:'a',code:'100',customer:'Test One',reported:true,nextEmail:'new…@example.com'},
  {deliveryId:'b',code:'101',customer:'Test Two',reported:false,nextEmail:'new…@example.com'}];
 if(location.search==='?seven')for(let i=2;i<7;i++)customers.push({deliveryId:String(i),code:String(100+i),
  customer:'Test Customer With a Long Name '+i,reported:i===3,nextEmail:'next…@example.com'});
 const seller=location.search==='?seller';if(seller){window.MirpanelTeam={role:'seller'};window.MirpanelTeamI18n.lang=()=> 'en';}
 document.querySelector('#open').onclick=event=>openProblemStock({
  api:async(_path,{body})=>{
   const cmd=JSON.parse(body);calls.push(cmd);
   const rows=customers.map(row=>({...row,customer:seller?null:row.customer,plan:'1 month',expiresOn:'2030-01-01'}));
   if(cmd.action==='open')return {rows:done?rows.slice(1):rows};
   if(cmd.action==='bulk')return {rows:done?[rows[1],{...rows[0],replacement:{actor:'Fixture operator',at:'2026-12-20T15:15:00Z'}}]:rows,
    email:'numune@example.com',maskedEmail:'numu…@example.com',brokenAt:done?'2026-12-20T15:15:00Z':null};
   if(cmd.action==='send'){window.done=true;return {sent:cmd.rows.length};}
   throw Error('Unexpected action');
  },endpoint:'/fixture',source:{kind:'account'},button:event.currentTarget,productName:'Fixture product',
  deliveryId:done?'b':'a',translate:text=>seller?window.MirpanelTeamI18n.stockCompact(text,'en'):text,
  readCurrent:async()=>({lines:[{title:'Fixture product',plan:'1 month',image:'/fixture-product.svg',accounts:[
   {deliveryId:done?'b':'a',at:'2026-12-16',fields:[{key:'email',value:'numune@example.com'},{key:'password',value:null}]}]}]})
 });
 if(location.search==='?auto'){
  const host=document.createElement('main');document.body.append(host);window.autoReads=0;
  const {mountSupportDesk}=await import('/community-assets/private-support-staff.js');
  const threadId='00000000-0000-4000-8000-000000000001';
  const stamp='2026-12-20T15:00:00Z';
  const incoming={id:'fixture-report',thread_id:threadId};
  const messages=[{id:incoming.id,seq:'1',sender:'customer',created_at:stamp,body:'Test problem',problemPayload:{
   kind:'report',title:'Fixture product',orderId:'fixture-order',orderCode:'100',deliveryId:'a',files:[],replacementSource:{kind:'account',id:'fixture'}
  }}];
  window.desk=mountSupportDesk(host,{admin:true,api:async(action,_body,query)=>{
   if(action==='list')return {threads:[{id:threadId,customer:'Test One',last_message:'Test problem',last_message_at:stamp}],owner:true};
   if(action==='thread'){
    if(!query.includes('&overview'))window.autoReads++;
    return {thread:{id:threadId,status:'in_progress',assigned:true},canReply:true,canViewOrderDetails:true,
     customerName:'Test One',messages,orderEvents:[]};
   }
   return {};
  }});
  window.openIncoming=()=>window.desk.openNewReport(incoming);
  const actualFetch=fetch;
  window.fetch=async(path,options)=>{
   if(path==='/api/session')return Response.json({csrfToken:'synthetic'});
   if(path==='/api/admin/payment-ready-stock/problem')return Response.json({rows:customers});
   return actualFetch(path,options);
  };
 }
 </script>`;

test('bulk replacement shows selected and locked rows and sends only the selected deliveries at 390 and 1280 px',{timeout:60000},async()=>{
 const module=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(module?pathToFileURL(module).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(fixture);
  if(path==='/fixture-product.svg')return res.writeHead(200,{'Content-Type':'image/svg+xml'}).end('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="8" fill="#0f2a4a"/><text x="20" y="24" text-anchor="middle" font-size="11" fill="#82c8ff">TEST</text></svg>');
  const staffAsset=path.startsWith('/community-assets/')&&/^\/community-assets\/[a-z-]+\.(js|css)$/.test(path);
  if(!staffAsset&&!['/checkout-sounds.js','/notification-sounds.js','/admin.css','/ready-stock-admin.css','/admin-mobile-v2.css','/team-i18n.js','/problem-stock-admin.js','/problem-stock-modal.css'].includes(path))return res.writeHead(404).end();
  const modalAsset=/^\/community-assets\/(problem-stock-admin\.js|problem-stock-modal\.css)$/.exec(path);
  const file=modalAsset?'mirpanel-admin/public/'+modalAsset[1]:['/checkout-sounds.js','/notification-sounds.js'].includes(path)?path.slice(1):staffAsset?'mirpanel-admin/community/public/'+path.split('/').at(-1):'mirpanel-admin/public'+path;
  try{
   const contents=await readFile(file);
   res.writeHead(200,{'Content-Type':path.endsWith('.css')?'text/css':'text/javascript'});return res.end(contents);
  }catch{return res.writeHead(404).end();}

 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const output=process.env.MIRPANEL_BULK_SHOTS;
 if(output)await mkdir(output,{recursive:true});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:812}});page.setDefaultTimeout(4500);
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto('http://127.0.0.1:'+server.address().port);
   const dialog=page.getByRole('dialog'),open=page.getByRole('button',{name:'Open'}),send=dialog.getByRole('button',{name:/Əvəzləməni göndər/});
   await open.click();
   await dialog.getByRole('button',{name:'✗ Hesab həqiqətən xarabdır'}).click();
   assert.equal(await dialog.locator('input:checked').count(),2);
   await dialog.getByRole('checkbox',{name:'Sifarişi seç 101'}).uncheck();
   await dialog.getByRole('button',{name:/📦 Stok/}).click();
   await send.waitFor();
   const bounds=await send.boundingBox();
   assert(bounds.x>=0&&bounds.x+bounds.width<=width&&bounds.y+bounds.height<=812);
   assert.equal(await dialog.getByRole('button',{name:'Bağla'}).count(),1);
   if(output)await dialog.screenshot({path:output+'/first-'+width+'.png'});
   await send.click();
   assert.deepEqual(await page.evaluate(()=>calls.filter(cmd=>cmd.action==='send').map(cmd=>cmd.rows)),[[{deliveryId:'a'}]]);
   await dialog.getByRole('button',{name:'Bağla'}).click();
   await open.click();
   await dialog.getByRole('button',{name:'✗ Hesab həqiqətən xarabdır'}).click();
   assert.equal(await dialog.locator('input:checked').count(),1);
   assert.equal(await dialog.getByText('✓ Əvəzləmə göndərilib',{exact:true}).count(),1);
   assert.equal(await dialog.getByRole('checkbox',{name:'Sifarişi seç 100'}).count(),0);
   if(output)await dialog.screenshot({path:output+'/second-'+width+'.png'});
   await page.goto('http://127.0.0.1:'+server.address().port+'/?seller');
   await open.click();
   await dialog.getByRole('button',{name:/Account is faulty|really faulty|actually faulty/i}).click();
   await dialog.getByRole('button',{name:/📦 (From stock|Stock)/}).click();
   await dialog.getByRole('button',{name:/Send replacement · 2/i}).waitFor();
   assert(!/[əşığöüç]/i.test(await dialog.innerText()));
   assert(!/Test One|Test Two/.test(await dialog.innerText()));
   await page.goto('http://127.0.0.1:'+server.address().port+'/?seven');
   await open.click();
   await dialog.locator('.problemStockLogo').evaluate(img=>img.decode());
   assert.equal(await dialog.locator('.problemStockLogo').evaluate(img=>img.naturalWidth),40);
   await dialog.getByRole('button',{name:'✗ Hesab həqiqətən xarabdır'}).click();
   const list=dialog.locator('.problemStockBuyerList'),rows=list.locator('.problemStockCustomerLine');
   await rows.last().waitFor();
   assert.equal(await rows.count(),7);
   assert.deepEqual(await list.evaluate(el=>[el.clientHeight,el.scrollHeight]),[40*(width===390?3:5),40*7]);
   assert(await rows.evaluateAll(nodes=>nodes.every(row=>{
    const box=row.getBoundingClientRect(),children=[...row.children].filter(child=>getComputedStyle(child).display!=='none').map(child=>child.getBoundingClientRect());
    return row.offsetHeight===40&&getComputedStyle(row).display==='flex'&&row.scrollWidth<=row.clientWidth&&
     children.every((child,i)=>child.top>=box.top&&child.bottom<=box.bottom&&(!i||child.left>=children[i-1].right));
   })));
   const all=dialog.getByRole('button',{name:/Hamısı/});
   await all.click();
   assert.equal(await dialog.locator('input:checked').count(),0);
   await all.click();
   assert.equal(await dialog.locator('input:checked').count(),7);
   await dialog.getByRole('button',{name:/📦 Stok/}).click();
   await dialog.getByRole('button',{name:/📦 Stok.*✓/}).waitFor();
   const pinned=await send.boundingBox();
   assert(pinned.y+pinned.height<=812);
   if(output)await dialog.screenshot({path:output+'/seven-'+width+'.png'});
   await list.evaluate(el=>el.scrollTop=el.scrollHeight);
   assert(await list.evaluate(el=>el.scrollTop>0));
   await dialog.getByLabel('Yeni e-poçt').fill('manual@example.invalid');
   await dialog.getByLabel('Yeni şifrə').fill('Test-Pass-123');
   await dialog.getByLabel('Səbəb (istəyə görə)').fill('Sınaq');
   await dialog.getByRole('button',{name:/Əvəzləməni göndər · 1/}).click();
   const last=await page.evaluate(()=>calls.find(cmd=>cmd.action==='send'));
   assert.equal(last.bulk,undefined);
   assert.equal(last.reason,'Sınaq');
   assert.deepEqual(last.rows.map(row=>row.deliveryId),['a']);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  const idlePage=await browser.newPage({viewport:{width:390,height:812}});
  idlePage.setDefaultTimeout(4500);
  await idlePage.goto('http://127.0.0.1:'+server.address().port+'/?auto');
  await idlePage.locator('.ps-thread').first().click();
  const draft=idlePage.locator('.ps-compose textarea');
  await draft.fill('Synthetic draft');
  await idlePage.evaluate(()=>openIncoming());
  assert.equal(await idlePage.getByRole('dialog').count(),0);
  assert.equal(await idlePage.evaluate(()=>autoReads),0);
  assert.equal(await draft.inputValue(),'Synthetic draft');
  await draft.fill('');
  const modalAssets=Promise.all(['problem-stock-admin.js','problem-stock-modal.css'].map(name=>
   idlePage.waitForResponse(r=>new URL(r.url()).pathname==='/community-assets/'+name&&r.ok())));
  await idlePage.evaluate(()=>openIncoming());
  await idlePage.getByRole('dialog',{name:'⚠ Problemli hesab'}).waitFor();
  await modalAssets;
  assert.equal(await idlePage.evaluate(()=>autoReads),1);
  await idlePage.close();

 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
