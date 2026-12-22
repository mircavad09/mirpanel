import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

test('customer after-hours notice fills the chat without inheriting the message grid',{timeout:60000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const shots=process.env.MIRPANEL_URGENT_U_SHOTS;
 try{
  if(shots)await mkdir(shots,{recursive:true});
  for(const width of [320,390,1280])for(const reverse of [false,true]){
   const page=await browser.newPage({viewport:{width,height:844}});
   await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">${(reverse?['support-chat-next.css','customer-chat.css']:['customer-chat.css','support-chat-next.css']).map(css=>`<link rel=stylesheet href="/community-assets/${css}"${css==='support-chat-next.css'?' data-support-chat-v3':''}>`).join('')}
     <style>body{background:#0b0d12}.support-messages{display:flex;flex-direction:column;width:min(350px,90vw);background:#171a21}</style>
     <main id=supportWidget><section id=aiSupportPanel><div class=support-messages></div></section></main>
     <script type=module>import {supportMessage} from '/community-assets/support-chat-ui.js';
     document.querySelector('.support-messages').append(supportMessage({id:'away',sender:'bot',supportNotice:true},{className:'support-private-message is-bot'}));</script>`});
    if(!/^\/community-assets\/[a-z-]+\.(js|css)$/.test(path))return route.fulfill({status:404});
    try{return route.fulfill({body:await readFile('mirpanel-admin/community/public/'+path.split('/').at(-1)),contentType:path.endsWith('.css')?'text/css':'text/javascript'});}
    catch{return route.fulfill({status:404});}
   });
   await page.goto('http://127.0.0.1:48404');
   const notice=page.locator('.sc-support-away');
   await notice.getByText('Operatorlar 10:00-da qayıdır').waitFor({timeout:5000});
   const layout=await notice.evaluate(node=>{
    const style=getComputedStyle(node),copy=node.querySelector('strong').parentElement;
    const rect=node.getBoundingClientRect(),parent=node.parentElement.getBoundingClientRect();
    return {display:style.display,width:node.offsetWidth,center:Math.abs(rect.left+rect.width/2-parent.left-parent.width/2),copy:copy.clientWidth,
     background:style.backgroundColor,icon:node.querySelector('svg')?.getBoundingClientRect().width,iconColor:node.querySelector('svg')&&getComputedStyle(node.querySelector('svg')).color};
   });
   assert.equal(layout.display,'flex');
   assert(layout.width<=290);
   assert(layout.center<2);
   assert(layout.copy>layout.width*.7);
   assert.equal(layout.background,'rgba(0, 0, 0, 0)');
   assert.equal(layout.icon,20);
   assert.equal(layout.iconColor,'rgb(255, 216, 77)');
   if(shots)await notice.screenshot({path:shots+'/notice-'+width+'-'+reverse+'.png'});
   await page.close();
  }
 }finally{await browser.close();}
});
