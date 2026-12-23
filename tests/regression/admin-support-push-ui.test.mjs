import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import crypto from 'node:crypto';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';

const assets=new URL('../../mirpanel-admin/public/',import.meta.url);
const local=process.platform==='win32';
for(const [name,type,options] of [['Chromium',chromium,local?{channel:'chrome'}:{}],['WebKit',webkit,{}]]){
 test(name+' phone push settings, responsive and device scoped',async()=>{
  const browser=await type.launch(options);
  try{
   const actions=[],errors=[];
   const preparePage=async()=>{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
    const sub={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic',toJSON(){return {endpoint:this.endpoint};}};
    Object.defineProperty(window,'PushManager',{value:function(){}});
    Object.defineProperty(window,'Notification',{value:{permission:'granted',requestPermission(){window.permissionCalls=(window.permissionCalls||0)+1;return Promise.resolve('granted');}}});
    Object.defineProperty(navigator,'serviceWorker',{value:{addEventListener(){},ready:Promise.resolve(),register:async()=>({pushManager:{getSubscription:async()=>sub}})}});
    });
    return page;
   };
   const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost'),path=url.pathname;
    const reply=(contentType,body,status=200)=>{res.writeHead(status,{'Content-Type':contentType});res.end(body);};
    const json=data=>reply('application/json',JSON.stringify(data));
    if(path==='/')return reply('text/html; charset=utf-8',`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><header class=topbar style="display:flex;justify-content:space-between"><h2>Canlı dəstək</h2></header><script>window.MirpanelTeam=${url.searchParams.has('staff')?'{role:"staff"}':'null'}</script><script src="/admin-topup-notification.js"></script>`);
    if(path==='/admin-topup-notification.js'||path==='/admin-phone-push.css')return reply(path.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8',await readFile(new URL(path.slice(1),assets)));
    if(path.endsWith('/push')||path.endsWith('/support-push')){
     let raw='';for await(const chunk of req)raw+=chunk;
     const data=raw?JSON.parse(raw):null;
     if(data)actions.push(data);
     return json({active:true,support:data?.support??true,topup:path.endsWith('/push'),quiet:false});
    }
    if(path.startsWith('/api/'))return json({pending:0,ids:[],csrfToken:'fixture'});
    return reply('text/plain','Not found',404);
   });
   await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
   try{
   for(const staff of [false,true]){
    const page=await preparePage();
    await page.goto('http://127.0.0.1:'+server.address().port+'/'+(staff?'?staff=1':''));
    await page.locator('.ps-push-settings summary[aria-label="Telefon bildirişləri"]').click();
    await page.getByText(/Bu (kompüterdə|telefonda) açıqdır/).waitFor();
    assert.equal(await page.getByRole('switch',{name:'Balans müraciətləri'}).count(),staff?0:1);
    for(const width of [320,390,1280]){
     await page.setViewportSize({width,height:844});
     const popover=page.locator('.ps-push-popover'),b=await popover.boundingBox();
     assert(b.x>=0&&b.x+b.width<=width+1);
     assert(await popover.evaluate(el=>el.scrollWidth<=el.clientWidth));
     if(!staff&&width!==320&&process.env.TB1_SCREEN_DIR)await page.screenshot({path:join(process.env.TB1_SCREEN_DIR,`sonra-${name}-${width}.png`)});
    }
    await page.getByRole('switch',{name:'Müştəri mesajları'}).click();
    await page.locator('[role=switch][aria-label="Müştəri mesajları"][aria-checked=false]').waitFor();
    await page.getByRole('button',{name:'Sınaq bildirişi göndər'}).click();
    await page.getByText('Sınaq bildirişi göndərildi.').waitFor();
    assert.equal(await page.evaluate(()=>window.permissionCalls||0),0);
    await page.evaluate(()=>window.refreshAdminTopups?.());
   }
   assert.equal(actions.filter(x=>x.action==='test').length,2);
   assert(actions.every(x=>x.endpoint==='https://fcm.googleapis.com/fcm/send/synthetic'));
   assert.deepEqual(errors,[]);
   }finally{server.closeAllConnections();server.close();}
  }finally{await browser.close();}
 });
}

test('real owner and staff panel settings; seller API is denied',{timeout:105000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const h=await startTeamShell({prepare:async pool=>{
  await pool.query('create table if not exists public.admin_sessions(token_hash text primary key,auth_binding text,expires_at timestamptz)');
  await pool.query(await readFile('supabase/migrations/202611100003_admin_topup_push.sql','utf8'));
 }});
 let browser;
 try{
  browser=await chromium.launch(local?{channel:'chrome'}:{});
  for(const role of ['owner','staff','seller']){
   const page=await browser.newPage({viewport:{width:390,height:844}});
   page.setDefaultTimeout(8500);
   const endpoint='https://fcm.googleapis.com/fcm/send/synthetic-'+role;
   const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();
   const subscription={endpoint,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}};
   const login=role==='owner'?h.ownerLogin:role==='staff'?{username:'qa.staff',password:'Synthetic-staff-1'}:{username:'qa.seller.a',password:'Synthetic-seller-1'};
   assert.equal((await page.request.post(h.base+'/api/login',{headers:{origin:h.base},data:login})).status(),200);
   const api=role==='owner'?'/api/admin/push':'/api/team/support-push';
   const config=await page.request.get(h.base+api);
   if(role==='seller'){assert.equal(config.status(),403);await page.close();continue;}
   assert.equal(config.status(),200);
   const session=await (await page.request.get(h.base+(role==='owner'?'/api/session':'/api/team/me'))).json();
   const headers={'x-csrf-token':session.csrfToken,origin:h.base};
   const registration=await page.request.post(h.base+api,{headers,data:{action:'register',subscription}});
   assert.equal(registration.status(),200);
   await page.addInitScript(value=>{
    Object.defineProperty(window,'PushManager',{value:function(){}});
    Object.defineProperty(window,'Notification',{value:{permission:'granted',requestPermission:async()=>{throw Error('Unexpected permission prompt');}}});
    Object.defineProperty(navigator,'serviceWorker',{value:{addEventListener(){},ready:Promise.resolve(),register:async()=>({pushManager:{getSubscription:async()=>({...value,toJSON:()=>value})}})}});
   },subscription);
   await page.goto(h.base+(role==='owner'?'/admin.html':'/team')+'#canli-destek');
   const bell=page.locator('#liveSupportView .ps-push-settings summary');
   await bell.click();
   await page.locator('.ps-push-status[data-active=true]').waitFor();
   assert.equal(await page.getByRole('switch',{name:'Balans müraciətləri'}).count(),role==='owner'?1:0);
   for(const width of [390,1280]){
    await page.setViewportSize({width,height:844});
    const box=await page.locator('.ps-push-popover').boundingBox();
    assert(box.x>=0&&box.x+box.width<=width+1);
    if(process.env.TB1_SCREEN_DIR)await page.screenshot({path:join(process.env.TB1_SCREEN_DIR,`panel-sonra-${role}-${width}.png`)});
   }
   const own=await page.request.post(h.base+api,{headers,data:{action:'disable',endpoint}});
   assert.equal(own.status(),200);
   await page.close();
  }
 }finally{await browser?.close();await h.close();}
});
