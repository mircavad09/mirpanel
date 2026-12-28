import test from 'node:test';
import assert from 'node:assert/strict';
import {supportFile} from '../../mirpanel-admin/community/support-media.mjs';
test('private chat rejects documents at the upload boundary',()=>{
 const base64=Buffer.from('%PDF-1.4\n%%EOF').toString('base64');
 assert.throws(()=>supportFile({name:'example.pdf',mime:'application/pdf',base64}),/Yalnız şəkil göndərmək olar/);
});

import {mkdir,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {supportOutbox} from '../../mirpanel-admin/community/public/support-outbox.js';

test('images retry after 1, 3 and 7 seconds, retaining ids and releasing the next message',async()=>{
 const delays=[],attempts=[],accepted=[];
 const queue=supportOutbox({strictOrder:true,wait:async ms=>delays.push(ms),transmit:async item=>{
  attempts.push([item.id,item.draft?.uploadId]);
  if(item.id==='photo'&&attempts.filter(([id])=>id==='photo').length<=4)throw Object.assign(Error('offline'),{status:503});
  return {};
 },accepted:item=>accepted.push(item.id)});
 const item=queue.enqueue({id:'photo',draft:{file:{},uploadId:'same-file'},queueKey:'customer'});
 queue.enqueue({id:'text',queueKey:'customer'});
 await queue.idle();
 assert.equal(item.failed,true);
 assert.match(item.error,/İnternet zəifdir/);
 assert.deepEqual(delays,[1000,3000,7000]);
 assert.deepEqual(accepted,['text']);
 assert.deepEqual(attempts.slice(0,4),Array.from({length:4},()=>['photo','same-file']));
 queue.retry('photo');await queue.idle();
 assert.deepEqual(accepted,['text','photo']);
 assert.equal(queue.items.size,0);
});

const fixturePage=`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<link rel=stylesheet href="/community-assets/support-messenger.css"><style>
body{margin:0;background:#0f1116;color:#eee;font:15px system-ui}main{background:#1a1d24;margin:24px auto;width:min(calc(100% - 26px),440px);padding:12px;box-sizing:border-box}h1{font-size:16px}.sc-bubble{max-width:270px}button{cursor:pointer}textarea{color:#eee;background:#17181d}output{font-size:13px;color:#ff9c9c}
</style><main><h1>MirPanel · Şəkil sınağı</h1><section id=messages></section><output></output><form><textarea aria-label="Mesaj"></textarea><button type=submit aria-label=Göndər>Göndər</button></form></main>
<script type=module src="/fixture.js"></script>`;
const fixtureScript=`import {supportComposer,supportPendingMessage,supportMessage} from '/community-assets/support-chat-ui.js';
const form=document.querySelector('form'),text=form.querySelector('textarea'),messages=document.querySelector('#messages'),error=document.querySelector('output');
const composer=supportComposer(form,text,{error:m=>error.textContent=m});
form.onsubmit=async e=>{
 e.preventDefault();const draft={...composer.state,...composer.state.files?.[0]};if(!draft.file)return;
 const p={id:'test',draft,sending:true};composer.clear();
 messages.append(supportPendingMessage(p,'customer','support-private-message',()=>{}));
 const payload=await composer.payload(draft,async body=>{
  window.sent=body;await new Promise(resolve=>window.finish=resolve);return{id:'file'};
 });
 messages.replaceChildren(supportMessage({id:'sent',sender:'customer',body:'',attachment:{id:payload.attachmentId,mime:'image/jpeg',name:'Şəkil.jpg'}},
 {own:true,download:async()=>window.sent,className:'support-private-message'}));
};
window.ready=true;`;

test('real browser compresses mobile camera-sized images and shows preview through slow upload',{timeout:115000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium,webkit,devices}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const require=createRequire(new URL('../../mirpanel-admin/package.json',import.meta.url));
 const publicDir='mirpanel-admin/community/public/',decoder=require.resolve('libheif-js/libheif-wasm/libheif-bundle.mjs');
 const out=process.env.MIRPANEL_SUPPORT_IMAGE_SHOTS,source=process.env.MIRPANEL_SUPPORT_IMAGE_HEIC;
 const variants=[[chromium,devices['Pixel 7'],390],[webkit,devices['iPhone 13'],390],[chromium,{},1280]];
 if(out)await mkdir(out,{recursive:true});
 for(const [engine,device,width] of variants){
  const browser=await engine.launch(engine===chromium&&process.platform==='win32'?{channel:'chrome'}:{});
  try{
   const page=await browser.newPage({...device,viewport:{width,height:844}});
   page.setDefaultTimeout(12000);const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));page.on('console',m=>{if(/Worker error|unsafe-eval/.test(m.text()))pageErrors.push(m.text());});
   let baseline=false;
   // WebKit also offers blob: images to a catch-all route; answering those 404 can break the picture.
   await page.route(url=>url.protocol==='http:',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:fixturePage,headers:{'Content-Security-Policy':"default-src 'self'; worker-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'"}});
    if(path==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:fixtureScript});
    if(!/^\/community-assets\/[a-z-]+\.(js|css)$/.test(path))return route.fulfill({status:404});
    const filename=path.split('/').at(-1);
    const file=publicDir+filename;
    try{
     const body=filename==='support-heic-decoder.js'?await readFile(decoder):baseline&&['support-chat-ui.js','support-chat-next.css','support-problem-ui.js'].includes(filename)?execFileSync('git',['show','origin/main:'+file]):await readFile(file);
     return route.fulfill({body,headers:filename==='support-heic-worker.js'?{'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'"}:{},contentType:path.endsWith('.css')?'text/css':'text/javascript'});
    }catch{return route.fulfill({status:404});}
   });
   const address='http://localhost:48425/';
   await page.goto(address);await page.waitForFunction(()=>window.ready===true);
   assert.equal(await page.locator('input[type=file]').getAttribute('accept'),'image/*');
   const [largeJpeg,png,webp]=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');canvas.width=3400;canvas.height=2500;
    const image=ctx.createImageData(canvas.width,canvas.height);let seed=103;
    for(let i=0;i<image.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;image.data[i]=seed>>>24;image.data[i+1]=seed>>>16;image.data[i+2]=seed>>>8;image.data[i+3]=255;}
    ctx.putImageData(image,0,0);const large=canvas.toDataURL('image/jpeg',.94);
    canvas.width=800;canvas.height=600;ctx.fillStyle='#385e8a';ctx.fillRect(0,0,800,600);
    ctx.fillStyle='#f9d33c';ctx.font='64px sans-serif';ctx.fillText('Şəkil sınağı',190,315);
    return [large,canvas.toDataURL('image/png'),canvas.toDataURL('image/webp')];
   }).then(list=>list.map(data=>Buffer.from(data.split(',')[1],'base64')));
   assert(largeJpeg.length>=4*1024*1024&&largeJpeg.length<=12*1024*1024,largeJpeg.length);
   const input=page.locator('input[type=file]');
   if(out&&engine===chromium){
    baseline=true;await page.reload();await page.waitForFunction(()=>window.ready===true);
    await input.setInputFiles({name:'IMG_0001.jpg',mimeType:'image/jpeg',buffer:largeJpeg});
    await page.locator('output').getByText(/5 MB/).waitFor();
    await page.screenshot({path:out+'/before-'+width+'.png'});
    baseline=false;await page.reload();await page.waitForFunction(()=>window.ready===true);
   }
   const files=[{name:'IMG_0001.jpg',mimeType:'image/jpeg',buffer:largeJpeg},{name:'',mimeType:'',buffer:png}];
   if(webp.subarray(8,12).toString()==='WEBP')files.push({name:'webp',mimeType:'application/octet-stream',buffer:webp});
   // A generated 45x32 HEIC with no metadata or photographed content.
   files.push({name:'iphone.heic',mimeType:'image/heic',buffer:source?await readFile(source):Buffer.from('AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWljAAABfW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAImlsb2MAAAAAREAAAQABAAAAAAGdAAEAAAAAAAAAHgAAACNpaW5mAAAAAAABAAAAFWluZmUCAAAAAAEAAGh2YzEAAAAADnBpdG0AAAAAAAEAAAD9aXBycAAAAN1pcGNvAAAAdmh2Y0MBA3AAAACQAAAAAAAe8AD8/fj4AAAPA2AAAQAYQAEMAf//A3AAAAMAkAAAAwAAAwAeugJAYQABACpCAQEDcAAAAwCQAAADAAADAB6gIIEFlurkprm4CGgwIAAAAwMgAAADACFiAAEABkQBwXPAiQAAABNjb2xybmNseAABAA0ABoAAAAAUaXNwZQAAAAAAAABAAAAAQAAAAChjbGFwAAAALQAAAAEAAAAgAAAAAf///+0AAAAC////4AAAAAIAAAAQcGl4aQAAAAADCAgIAAAAGGlwbWEAAAAAAAAAAQABBYECAwWEAAAAJm1kYXQAAAAaKAGvCOC4cijP//bNnoPrRan/rrF7FaeXD8A=','base64')});
   for(const file of files){
    await input.setInputFiles(file);
    await page.locator('.sc-preview img').waitFor({timeout:12000}).catch(async e=>{throw Error(engine.name()+' '+file.name+': '+JSON.stringify({notice:await page.locator('output').textContent(),preview:await page.locator('.sc-preview').innerHTML(),pageErrors}),{cause:e});});
    await page.getByRole('button',{name:'Göndər',exact:true}).click();
    await page.locator('[data-pending] .sc-pending-image img').waitFor();
    assert.equal(await page.locator('[data-pending] progress').count(),1);
    assert.equal(await page.locator('[data-pending]').getByText('Fayl',{exact:true}).count(),0);
    await page.waitForFunction(()=>typeof window.finish==='function');
    const sent=await page.evaluate(async()=>{
     const body=window.sent,image=new Image();image.src='data:image/jpeg;base64,'+body.base64;
     await image.decode();
     return{...body,edge:Math.max(image.naturalWidth,image.naturalHeight)};
    });
    assert(sent.edge<=1600);
    assert(Buffer.from(sent.base64,'base64').length<1024*1024);
    assert.equal(supportFile(sent).mime,'image/jpeg');
    await page.evaluate(()=>{window.finish();window.finish=null;});
    await page.locator('.sc-receipt').waitFor();
    await page.locator('.sc-image').first().click();
    await page.locator('.sc-lightbox img').waitFor();
    await page.keyboard.press('Escape');
   }
   if(out&&engine===chromium)await page.screenshot({path:out+'/after-'+width+'.png'});
   await input.setInputFiles({name:'clip.mp4',mimeType:'video/mp4',buffer:Buffer.from('0000ftypmp42')});
   await page.locator('output').getByText('Yalnız şəkil göndərmək olar').waitFor();
  }finally{await browser.close();}
 }
});

test('private support stores each attachment and message once, and scopes reads to conversation participants',
 {timeout:60000,skip:!process.env.MIRPANEL_SHOP_TEST_PORT},async()=>{
 const {supportAdminFixture}=await import('../../scripts/support-admin-fixture.mjs');
 const {supportCustomer,supportStaff}=await import('../../mirpanel-admin/community/private-support.mjs');
 const fixture=await supportAdminFixture();
 const {pool,ids,identities,id}=fixture;
 const threadId=ids.a;
 const data={threadId,clientId:id(),name:'Şəkil.png',mime:'',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1kAAAAASUVORK5CYII='};
 try{
  const first=await supportCustomer(pool,identities.a,'upload',data);
  assert.deepEqual(await supportCustomer(pool,identities.a,'upload',data),first);
  const payload={threadId,clientId:id(),body:'',attachmentId:first.id};
  assert.equal((await supportCustomer(pool,identities.a,'send',payload)).acceptedClientId,payload.clientId);
  assert.equal((await supportCustomer(pool,identities.a,'send',payload)).replayed,true);
  const query={id:threadId,fileId:first.id,raw:'1'};
  await supportStaff(pool,'staff','claim',{threadId,requestId:id()});
  for(const actor of ['owner','staff'])assert.equal((await supportStaff(pool,actor,'file',{},query)).mime,'image/png');
  assert.equal((await supportCustomer(pool,identities.a,'file',{},query)).mime,'image/png');
  await assert.rejects(supportCustomer(pool,identities.b,'file',{},query),e=>[403,404].includes(e.status));
  assert.equal(Number((await pool.query('select count(*) from support_files where id=$1',[first.id])).rows[0].count),1);
  assert.equal(Number((await pool.query('select count(*) from support_messages where client_id=$1',[payload.clientId])).rows[0].count),1);
 }finally{await fixture.close();}
});
