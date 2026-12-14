import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const root='mirpanel-admin/community/public/';
const html=`<!doctype html><html lang="az"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;background:#101214;color:#eee}#liveSupportView{margin:8px}</style><main id="liveSupportView"></main><script type="module" src="/fixture.js"></script></html>`;
const harness=`
import '/team-i18n.js';
import {mountSupportDesk} from '/community-assets/private-support-staff.js';
let state='waiting',assigned=false,serial=203;
const customerName='Sınaq Müştərisi Uzun Soyad';
const threads=Array.from({length:42},(_,i)=>({id:'sample-'+i,customer:i===6?customerName:'Sınaq yazışması '+(i+1),last_message:'Məxfi məlumat yoxdur',updated_at:'2026-12-09T08:30:00Z',unread:0}));
const messages=Array.from({length:30},(_,i)=>({id:'m-'+i,seq:String(i+1),sender:i%2?'staff':'customer',name:i%2?'Sınaq operatoru':'Sınaq müştərisi',body:'Bu yazışma ekran sınağı üçündür. Nümunə mesaj '+(i+1),created_at:'2026-12-09T08:00:00Z'}));
window.actions=[];
const api=async(action,body,query='')=>{
 if(body&&action!=='read')actions.push({action,body});
 if(action==='list')return {threads,counts:{all:42,buyers:42,unanswered:42},agents:[{id:'agent-2',name:'Sınaq Əməkdaşı Uzun Ad və Soyad'},{id:'agent-3',name:'İkinci sınaq əməkdaşı'}]};
 if(action==='thread'){
  const after=Number(new URLSearchParams(query).get('after')||0);
  return {thread:{status:state,assigned,staffReadSeq:0,customerReadSeq:0},needsClaim:!assigned,canReply:state!=='closed',customerId:'demo',customerName,messages:messages.filter(m=>Number(m.seq)>after)};
 }
 if(action==='claim'){assigned=true;return {ok:true};}
 if(action==='close'){state='closed';return {ok:true};}
 if(action==='transfer')return {ok:true};
 if(action==='orders')return {orders:[],page:1,pages:1};
 if(action==='send'){const m={id:'sent-'+serial,seq:String(serial++),sender:'staff',name:'Sınaq operatoru',body:body.body,created_at:'2026-12-09T09:00:00Z',client_id:body.clientId};messages.push(m);return {acceptedClientId:body.clientId,messages:[m]};}
 return {};
};
mountSupportDesk(document.querySelector('#liveSupportView'),{api,admin:true});
`;
const server=http.createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);}
 if(path==='/fixture.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');return res.end(harness);}
 const asset=path.startsWith('/community-assets/')?root+path.slice(18):path==='/team-i18n.js'?'mirpanel-admin/public/team-i18n.js':path.slice(1);
 if(!asset||!fs.existsSync(asset)||!fs.statSync(asset).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',asset.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');
 res.end(fs.readFileSync(asset));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try {
   for(const width of [320,390,1440]){
    const page=await browser.newPage({viewport:{width,height:850}});
    await page.addInitScript(()=>{
     const viewport=new EventTarget();viewport.height=850;viewport.offsetTop=0;
     Object.defineProperty(window,'visualViewport',{value:viewport});
     window.keyboardPreview=height=>{viewport.height=height;viewport.dispatchEvent(new Event('resize'));};
    });
    await page.goto('http://127.0.0.1:'+server.address().port);
    const list=page.locator('.ps-queue'),entry=page.locator('[data-thread-id=sample-6]');
    const title=page.getByRole('heading',{name:'Sınaq Müştərisi Uzun Soyad'});
    const composer=page.getByRole('textbox',{name:'Əməkdaş cavabı'});
    const back=page.getByRole('button',{name:'Söhbət siyahısına qayıt'});
    const menu=page.locator('.ps-more summary');
    const action=async label=>{await menu.click();await page.getByRole('button',{name:new RegExp(label)}).click();};
    await page.getByRole('button',{name:/Sifariş edənlər/}).click();
    await entry.waitFor();
    await list.evaluate(n=>n.scrollTop=190);
    await entry.click();await title.waitFor();
    assert.equal(await page.getByText('Gözləyir',{exact:true}).count(),1);
    if(width<720){
     assert.equal(await list.isVisible(),false);
     assert.equal(await page.getByRole('button',{name:'Siyahını yenilə'}).isVisible(),false);
    }else{
     assert((await list.boundingBox()).x<(await page.locator('.ps-detail').boundingBox()).x);
    }
    await composer.fill('Göndərilməmiş sınaq cavabı');
    if(width<720){
     await page.evaluate(()=>keyboardPreview(420));
     const send=await page.getByRole('button',{name:'Cavabı göndər'}).boundingBox();
     assert(send.y+send.height<=420);
     const slots=await page.locator('.ps-chat-title').evaluate(n=>[...n.children].map(x=>x.getBoundingClientRect().right));
     assert(slots.every(right=>right<=width));
     await page.locator('.ps-log').evaluate(n=>n.scrollTop=31);
     await back.click();
     assert.equal(await page.getByRole('button',{name:/Sifariş edənlər/}).getAttribute('aria-pressed'),'true');
     assert((await list.evaluate(n=>n.scrollTop))>=180);
     await entry.click();await title.waitFor();
     assert.equal(await composer.inputValue(),'Göndərilməmiş sınaq cavabı');
     assert.equal(await page.locator('.ps-log').evaluate(n=>n.scrollTop),31);
    }
    await page.evaluate(()=>keyboardPreview(850));
    if(process.env.MIRPANEL_SUPPORT_SCREENSHOTS&&engine===chromium&&[390,1440].includes(width))await page.locator('.ps-layout').screenshot({path:process.env.MIRPANEL_SUPPORT_SCREENSHOTS+'/admin-support-'+width+'.png'});
    await page.getByRole('button',{name:'Cavabı göndər'}).click();
    await page.waitForFunction(()=>actions.some(x=>x.action==='send'));
    await action('Söhbəti bitir');
    let dialog=page.getByRole('dialog');
    await dialog.getByRole('button',{name:'Ləğv et'}).click();
    assert.equal(await page.evaluate(()=>actions.filter(x=>x.action==='close').length),0);
    await action('Başqa əməkdaşa ver');
    await dialog.getByRole('button',{name:'Sınaq Əməkdaşı Uzun Ad və Soyad',exact:true}).click();
    await page.waitForFunction(()=>actions.some(x=>x.action==='transfer'&&x.body.targetId==='agent-2'));
    await entry.click();await title.waitFor();
    await action('Söhbəti bitir');
    await dialog.getByRole('button',{name:'Söhbəti bitir',exact:true}).click();
    await title.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>actions.filter(x=>x.action==='close').length),1);
    console.log('PASS',engine.name(),width,'list, scroll/draft, visual viewport, send, cancel/confirm, full agent name and transfer');
    await page.close();
   }
  } finally {await browser.close();}
 }
} finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
