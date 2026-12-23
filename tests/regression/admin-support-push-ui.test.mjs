import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium,webkit} from 'playwright';

const assets=new URL('../../mirpanel-admin/public/',import.meta.url);
const local=process.platform==='win32';
for(const [name,type,options] of [['Chromium',chromium,local?{channel:'chrome'}:{}],['WebKit',webkit,{}]]){
 test(name+' phone push settings, responsive and device scoped',async()=>{
  const browser=await type.launch(options);
  try{
   const page=await browser.newPage({viewport:{width:390,height:844}}),actions=[],errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{
    const sub={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic',toJSON(){return {endpoint:this.endpoint};}};
    Object.defineProperty(window,'PushManager',{value:function(){}});
    Object.defineProperty(window,'Notification',{value:{permission:'granted',requestPermission(){window.permissionCalls=(window.permissionCalls||0)+1;return Promise.resolve('granted');}}});
    Object.defineProperty(navigator,'serviceWorker',{value:{addEventListener(){},ready:Promise.resolve(),register:async()=>({pushManager:{getSubscription:async()=>sub}})}});
   });
   await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta name=viewport content="width=device-width"><header class=topbar style="display:flex;justify-content:space-between"><h2>Canlı dəstək</h2></header><script>window.MirpanelTeam=${new URL(route.request().url()).searchParams.has('staff')?'{role:"staff"}':'null'}</script><script src="/admin-topup-notification.js"></script>`});
    if(path==='/admin-topup-notification.js'||path==='/admin-phone-push.css')return route.fulfill({body:await readFile(new URL(path.slice(1),assets)),contentType:path.endsWith('.css')?'text/css':'text/javascript'});
    if(path.endsWith('/push')||path.endsWith('/support-push')){
     const data=route.request().postDataJSON();
     if(data)actions.push(data);
     return route.fulfill({json:{active:true,support:data?.support??true,topup:path.endsWith('/push'),quiet:false}});
    }
    if(path.startsWith('/api/'))return route.fulfill({json:{pending:0,ids:[],csrfToken:'fixture'}});
    return route.fulfill({status:404});
   });
   for(const staff of [false,true]){
    await page.goto('http://localhost/'+(staff?'?staff=1':''));
    await page.getByLabel('Telefon bildirişləri',{exact:true}).click();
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
   }
   assert.equal(actions.filter(x=>x.action==='test').length,2);
   assert(actions.every(x=>x.endpoint==='https://fcm.googleapis.com/fcm/send/synthetic'));
   assert.deepEqual(errors,[]);
  }finally{await browser.close();}
 });
}
