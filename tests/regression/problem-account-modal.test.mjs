import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

test('current delivery is masked, replacement is gated and checking an account only opens a draft',{timeout:60000},async()=>{
 const playwright=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(playwright?pathToFileURL(playwright).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const server=createServer(async(request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname;
  if(path==='/'){
   response.setHeader('Content-Type','text/html; charset=utf-8');
   return response.end(`<!doctype html><meta name="viewport" content="width=device-width"><button id="open">Aç</button><textarea aria-label="Cavab"></textarea>
    <script type="module">
    import {openProblemStock} from '/problem-stock-admin.js';
    window.calls=[];window.secretReads=0;
    window.MirpanelTeamChat={shareProblem:async()=>{}};
    document.querySelector('#open').onclick=e=>openProblemStock({
     api:async(path,{body})=>{const {action}=JSON.parse(body);calls.push(action);
      if(action==='open')return {rows:[{orderId:'order',deliveryId:'correct',expiresOn:'2027-01-19',code:'15459',customer:'Sınaq'}]};
      if(action==='bulk')return {rows:[{deliveryId:'correct',code:'15459',customer:'Sınaq',reported:true,nextEmail:'new…@example.com'}]};
      throw Error('Gözlənilməz sorğu');
     },
     source:{kind:'account'},button:e.currentTarget,productName:'Amazon Prime Video',translate:x=>x,
     readCurrent:async(_row,secret)=>({lines:[{title:'Amazon Prime Video',plan:'1 ay',image:'/broken.png',accounts:[
      {deliveryId:'other',fields:[{key:'email',value:'other@example.invalid'}]},
      {deliveryId:'correct',at:'2026-12-20',fields:[{key:'email',value:'numune@example.com'},{key:'password',value:secret?(window.secretReads++,'Test-Pass-123'):null},{key:'profile',value:'Profil 3'},{key:'pin',value:null}]}
     ]}]}),
     resolveWorking:async(row)=>{calls.push('problem-account-works:'+row.deliveryId);return {threadId:'sample-thread'};},
     openDraft:(thread,text)=>{document.querySelector('textarea').value=text;window.openedThread=thread;}
    });
    </script>`);
  }
  if(!['/problem-stock-admin.js','/problem-stock-modal.css'].includes(path)){response.writeHead(404);return response.end();}
  response.setHeader('Content-Type',path.endsWith('.css')?'text/css':'text/javascript');
  response.end(await readFile('mirpanel-admin/public'+path));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const output=process.env.MIRPANEL_PROBLEM_ACCOUNT_SCREENSHOTS;
 if(output)await mkdir(output,{recursive:true});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(4500);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+server.address().port);
   const open=page.getByRole('button',{name:'Aç',exact:true}),dialog=page.getByRole('dialog');
   await open.click();
   await dialog.getByText('numune@example.com',{exact:true}).waitFor();
   assert.equal(await dialog.getByText('Test-Pass-123',{exact:true}).count(),0);
   assert.equal(await dialog.getByText('other@example.invalid',{exact:true}).count(),0);
   await dialog.getByText('AP',{exact:true}).waitFor();
   assert.equal(await dialog.getByRole('button',{name:/Satıcıya göndər/}).isVisible(),true);
   assert.equal(await dialog.getByLabel('Yeni e-poçt').isDisabled(),true);
   assert.equal(await dialog.getByLabel('Yeni şifrə').isDisabled(),true);
   assert.equal(await dialog.getByRole('button',{name:/Əvəzləməni göndər/}).isDisabled(),true);
   assert.equal(await page.evaluate(()=>secretReads),0);
   assert.deepEqual(await page.evaluate(()=>calls),['open']);
   if(output)await dialog.screenshot({path:output+'/modal-'+width+'.png'});
   await dialog.getByRole('button',{name:'Göstər / gizlət'}).first().click();
   await dialog.getByText('Test-Pass-123',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>secretReads),1);
   await dialog.getByRole('button',{name:/Hesab işləyir/}).click();
   assert.equal(await dialog.count(),0);
   assert.equal(await page.getByRole('textbox',{name:'Cavab'}).inputValue(),'Hesabı yoxladıq, hazırda işləyir ✅ Zəhmət olmasa hesabdan çıxıb e-poçt və şifrəni yenidən daxil edin. Problem davam edərsə, ekran şəkli göndərin.');
   assert.equal(await page.evaluate(()=>openedThread),'sample-thread');
   assert.deepEqual(await page.evaluate(()=>calls),['open','problem-account-works:correct']);
   await open.click();
   await dialog.getByRole('button',{name:/Hesab həqiqətən xarabdır/}).click();
   assert.equal(await dialog.getByLabel('Yeni e-poçt').isEnabled(),true);
   await dialog.getByRole('button',{name:/Stok/}).click();
   assert.equal(await dialog.getByRole('button',{name:/Əvəzləməni göndər · 1/}).isEnabled(),true);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{
  await browser.close();await new Promise(r=>server.close(r));
 }
});
