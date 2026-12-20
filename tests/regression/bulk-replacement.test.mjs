import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const fixture=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
 <link rel="stylesheet" href="/admin.css"><button id="open">Open</button>
 <script src="/team-i18n.js"></script>
 <script type="module">
 import {openProblemStock} from '/problem-stock-admin.js';
 window.calls=[];window.done=false;
 const customers=[{deliveryId:'a',code:'100',customer:'Test One',reported:true,nextEmail:'new…@example.com'},
  {deliveryId:'b',code:'101',customer:'Test Two',reported:false,nextEmail:'new…@example.com'}];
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
  deliveryId:done?'b':'a',translate:text=>seller?window.MirpanelTeamI18n.stockCompact(text,'en'):text
 });
 </script>`;

test('bulk replacement shows selected and locked rows and sends only the selected deliveries at 390 and 1280 px',{timeout:60000},async()=>{
 const module=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(module?pathToFileURL(module).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(fixture);
  if(!['/admin.css','/team-i18n.js','/problem-stock-admin.js','/problem-stock-modal.css'].includes(path))return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':path.endsWith('.css')?'text/css':'text/javascript'});
  return res.end(await readFile('mirpanel-admin/public'+path));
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
   await dialog.getByRole('button',{name:/Send replacement · 2/i}).waitFor();
   assert(!/[əşığöüç]/i.test(await dialog.innerText()));
   assert(!/Test One|Test Two/.test(await dialog.innerText()));
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
