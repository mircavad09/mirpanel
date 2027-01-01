import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

test('staff problem template is a draft until send, cancel or clearing removes its payload',{timeout:90000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const output=process.env.MIRPANEL_PROBLEM_SCREENSHOTS;
 if(output)await mkdir(output,{recursive:true});
 const id='00000000-0000-4000-8000-000000000001';
 const prompt='Salam, hansı məhsulla bağlı kömək edək?';
 const note='“Məhsulu seç” düyməsi əlavə olunacaq';
 const sends=[],messages=[];
 const thread={id,status:'in_progress',mode:'agent',assigned:true,staffReadSeq:'0',customerReadSeq:'0'};
 const snapshot=()=>({thread,messages,customerName:'Sınaq müştəri',canReply:true,canViewOrders:true,needsClaim:false,me:{team_author_id:'owner',name:'Sınaq admin'}});
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const respond=(type,value)=>{res.setHeader('Content-Type',type);res.end(value);};
  if(path==='/')return respond('text/html; charset=utf-8',`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><style>body{margin:0;background:#121212;color:#eee;font:14px system-ui}main{min-height:80vh}</style><link rel=stylesheet href="/community-assets/private-support.css"><main></main><script type=module>import {mountSupportDesk} from '/community-assets/private-support-staff.js';window.MirpanelSupportTemplates=async()=>[{id:'sample',text:'Sınaq hazır mesaj',personal:true}];mountSupportDesk(document.querySelector('main'),{admin:true,api:async(a,b,q='')=>(await fetch('/fixture/'+a+q,b?{method:'POST',body:JSON.stringify(b)}:{})).json()});</script>`);
  if(path.startsWith('/fixture/')){
   const action=path.split('/').at(-1);
   if(action==='list')return respond('application/json',JSON.stringify({owner:true,actor:'owner',counts:{problems:1},agents:[],threads:[{...thread,customer:'Sınaq müştəri',assigned_to:'owner'}]}));
   if(action==='thread')return respond('application/json',JSON.stringify(snapshot()));
   if(action==='send'){
    let raw='';for await(const chunk of req)raw+=chunk;const input=JSON.parse(raw);sends.push(input);
    messages.push({id:input.clientId,seq:String(messages.length+1),sender:'staff',body:input.body,client_id:input.clientId,created_at:new Date().toISOString(),...(input.problemAction==='prompt'?{problemPayload:{kind:'prompt'}}:{})});
    return respond('application/json',JSON.stringify({...snapshot(),acceptedClientId:input.clientId}));
   }
   return respond('application/json','{"ok":true}');
  }
  if(['/notification-sounds.js','/checkout-sounds.js'].includes(path))return respond('text/javascript',await readFile(path.slice(1)));
  if(/^\/community-assets\/[a-z.-]+$/.test(path)){
   const name=path.split('/').at(-1);
   try{return respond(name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':'text/javascript',await readFile('mirpanel-admin/community/public/'+name));}catch{}
  }
  res.statusCode=404;res.end();
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844}});
   page.on('pageerror',e=>console.error('fixture page error:',e.message));
   page.on('response',r=>{if(r.status()===404&&r.request().resourceType()==='script')console.error('fixture script missing:',new URL(r.url()).pathname);});
   const base=sends.length;
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.locator('[data-thread-id]').click();
   const text=page.locator('.ps-compose textarea');
   await text.waitFor();
   assert.equal(await page.locator('.ps-problem-chips').count(),0);
   assert.equal(await page.locator('[data-support-filter="problems"]').count(),1);
   const pick=async()=>{
    await page.locator('.sc-templates-button').click();
    const list=page.locator('.sc-template-list .sc-template');
    await list.first().waitFor();
    assert.equal(await list.first().innerText(),'Problem formu');
    await list.first().click();
    assert.equal(await text.inputValue(),prompt);
    await page.getByText(note,{exact:true}).waitFor({state:'visible'});
   };
   await pick();assert.equal(sends.length,base);
   await text.fill(prompt+' Sınaq.');assert.equal(sends.length,base);
   if(output)await page.screenshot({path:output+'/problem-compose-'+width+'.png'});
   await page.locator('.ps-compose button[type=submit]').click();
   await page.waitForFunction(()=>document.querySelector('.ps-log')?.textContent.includes('Sınaq.'));
   assert.equal(sends.length,base+1);assert.equal(sends.at(-1).body,prompt+' Sınaq.');
   assert.equal(sends.at(-1).problemAction,'prompt');assert(!('greetingId' in sends.at(-1)));
   await pick();await page.getByRole('button',{name:'Problem formunu ləğv et'}).click();
   await page.getByText(note,{exact:true}).waitFor({state:'hidden'});
   await text.fill('Adi sınaq');await page.locator('.ps-compose button[type=submit]').click();
   await page.waitForFunction(()=>document.querySelector('.ps-log')?.textContent.includes('Adi sınaq'));
   assert.equal(sends.length,base+2);assert(!('problemAction' in sends.at(-1)));
   await pick();await text.fill('');await page.getByText(note,{exact:true}).waitFor({state:'hidden'});
   await text.fill('Təmiz sınaq');await page.locator('.ps-compose button[type=submit]').click();
   await page.waitForFunction(()=>document.querySelector('.ps-log')?.textContent.includes('Təmiz sınaq'));
   assert.equal(sends.length,base+3);assert(!('problemAction' in sends.at(-1)));
   // SS-1: the notification invitation is such a draft too; it stands beside the problem form.
   const invite=async()=>{await page.locator('.sc-templates-button').click();const item=page.locator('.sc-template-list .sc-template').nth(1);assert.equal(await item.innerText(),'Bildiriş dəvəti');
    if(output)await page.screenshot({path:output+'/invite-list-'+width+'.png'});await item.click();assert.equal(await text.inputValue(),'Cavab yazanda xəbəriniz olsun deyə bildirişləri aktiv edin.');};
   await invite();assert.equal(sends.length,base+3);await page.getByRole('button',{name:'Bildiriş dəvətini ləğv et'}).click();await page.getByRole('button',{name:'Bildiriş dəvətini ləğv et'}).waitFor({state:'hidden'});
   await invite();if(output)await page.screenshot({path:output+'/invite-compose-'+width+'.png'});assert.equal(sends.length,base+3);await page.locator('.ps-compose button[type=submit]').click();
   await page.waitForFunction(()=>document.querySelector('.ps-log')?.textContent.includes('bildirişləri aktiv edin'));
   assert.equal(sends.length,base+4);assert.equal(sends.at(-1).problemAction,'notify');
   await page.close();messages.length=0;
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
