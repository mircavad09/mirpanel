// team-shell brand label vs avatar, chat bubble wrapping, panel width. Synthetic data only.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;console.log('ok -',m);};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../mirpanel-admin/public');
const css=fs.readFileSync(path.join(root,'team-chat.css'),'utf8');
ok(css.includes('.teamChatMsg{align-self:stretch;width:100%;max-width:100%;box-sizing:border-box}')&&css.includes('.teamChatBubble{width:max-content;max-width:100%;min-width:84px;box-sizing:border-box}')&&css.includes('.teamChatCol{flex:0 1 auto;max-width:78%;min-width:0}'),'2 CSS source rules present');
const send=(res,code,body,type='application/json')=>{res.writeHead(code,{'Content-Type':type});res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body));};
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');
 if(u.pathname==='/shell.html')return send(res,200,`<!doctype html><html><body><aside id="adminSidebar"><div class="sidebarBrand"><span class="brandAvatarWrap" data-brand-wrap><span class="brandAvatar"><img src="/x.png" alt=""></span><span class="brandOnline"></span></span><div><strong>Mirpanel</strong><span class="brandUser">QA</span></div></div><nav class="nav"></nav></aside><script>window.MirpanelTeam={login:'qa.staff',role:'staff',routes:[],views:[]};</script><script src="/team-shell.js"></script></body></html>`,'text/html; charset=utf-8');
 if(u.pathname==='/chat.html')return send(res,200,`<!doctype html><html><body><script src="/team-chat.js"></script></body></html>`,'text/html; charset=utf-8');
 if(u.pathname==='/api/team/chat'&&req.method==='GET')return send(res,200,{lang:'az',langChosen:true,messages:['salam','Əleykümsalam'].map((t,i)=>({id:String(i),authorKey:i?'me':'x',author:'QA',own:!!i,avatar:null,createdAt:new Date().toISOString(),lang:'az',text:t})),langs:['az']});
 if(u.pathname.startsWith('/api/'))return send(res,200,{unread:0,csrfToken:'t'});
 const file=path.join(root,u.pathname);if(file.startsWith(root)&&fs.existsSync(file)&&fs.statSync(file).isFile())return send(res,200,fs.readFileSync(file),u.pathname.endsWith('.js')?'text/javascript':'text/css');
 send(res,404,'');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 let page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto(base+'/shell.html');await page.waitForFunction(()=>document.title.includes('·'));
 const b=await page.evaluate(()=>({img:!!document.querySelector('.brandAvatarWrap .brandAvatar img'),wrap:document.querySelector('.brandAvatarWrap').textContent,label:document.querySelector('.brandUser').textContent}));
 ok(b.img&&b.wrap===''&&/·/.test(b.label)&&b.label!=='QA','1 decorate(): photo stays, label span gets "Komanda paneli · …" '+JSON.stringify(b));
 await page.close();
 for(const [stored,expect] of [[null,560],['400',560],['700',700]]){
  page=await browser.newPage({viewport:{width:1440,height:900}});await page.goto(base+'/chat.html');
  if(stored)await page.evaluate(v=>localStorage.setItem('mirpanel.teamChat.width',v),stored);
  await page.evaluate(()=>window.MirpanelTeamChat.open());await page.waitForSelector('.teamChatBubble');
  const r=await page.evaluate(()=>{const p=document.querySelector('.teamChatPanel').getBoundingClientRect();return {w:p.width,right:innerWidth-p.right};});
  ok(r.w===expect&&r.right===12,'3 panel width '+expect+' (stored '+stored+'), 12px from the right '+JSON.stringify(r));
  if(!stored){
   const gb=await page.locator('.teamChatResize').boundingBox();await page.mouse.move(gb.x+3,gb.y+100);await page.mouse.down();await page.mouse.move(10,gb.y+100);await page.mouse.up();
   const mx=await page.evaluate(()=>document.querySelector('.teamChatPanel').getBoundingClientRect().width);ok(mx===760,'3 max 760 '+mx);
   await page.evaluate(()=>document.querySelector('.teamChatPanel').style.setProperty('--team-chat-w','460px'));
   const h=await page.$$eval('.teamChatBubble',bs=>bs.map(x=>[x.textContent,x.getBoundingClientRect().height]));
   ok(h.length===2&&h.every(([,v])=>v<=40),'2 at 460px panel "salam" and "Əleykümsalam" bubbles one line (≤40px) '+JSON.stringify(h));
  }
  await page.close();
 }
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser.close();server.close();}
