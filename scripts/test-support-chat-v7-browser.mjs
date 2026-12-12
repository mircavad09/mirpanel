// Live support v7 in the browser (synthetic fixture; the AI route and team chat API are mocked):
// desktop composer always visible / page does not scroll / opens at the latest message, frameless image
// with the time on it, overlapping ✓✓, AI panel fills the composer but never sends, team chat translation UI.
import fs from 'node:fs';import http from 'node:http';import zlib from 'node:zlib';import assert from 'node:assert/strict';
import {supportAdminFixture} from './support-admin-fixture.mjs';import {supportStaff,supportCustomer} from '../mirpanel-admin/community/private-support.mjs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
process.env.ANTHROPIC_API_KEY='synthetic-browser-key';// only flips assistAvailable; the assist route below is mocked
const f=await supportAdminFixture();let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
// 240x160 synthetic PNG (solid colour), built here.
const PNG=(()=>{const w=240,h=160,raw=Buffer.alloc((w*3+1)*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set([40,120,200],y*(w*3+1)+1+x*3);const crc=b=>{let c,t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}c=0xffffffff;for(const x of b)c=t[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;};const chunk=(ty,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(ty),d]),c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64');})();
const who={userId:'a'},thread=f.ids.a;
for(let i=0;i<24;i++)await f.pool.query(`insert into mirpanel_community.support_messages(id,thread_id,client_id,sender,body) values($1,$2,$3,'customer',$4)`,[f.id(),thread,f.id(),'Uzun sınaq mesajı '+i]);
const up=await supportCustomer(f.pool,who,'upload',{threadId:thread,clientId:f.id(),mime:'image/png',name:'sinaq.png',base64:PNG});
await f.pool.query(`insert into mirpanel_community.support_messages(id,thread_id,client_id,sender,body,attachment_id) values($1,$2,$3,'customer','Fayl',$4)`,[f.id(),thread,f.id(),up.id]);
const sends=[],assists=[];
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://local'),p=u.pathname,json=(x,s=200)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x));};
 let body={};if(req.method==='POST'){let raw='';for await(const x of req)raw+=x;body=JSON.parse(raw||'{}');}
 if(p==='/api/session')return json({csrfToken:'fixture-only'});
 if(p==='/api/admin/community/support/assist'){assists.push(body);return json({ok:true,reason:'Müştəri şəkil göndərib.',reply:'Salam! Şəkli aldıq, yoxlayırıq.',sent:false});}
 if(p.startsWith('/api/admin/community/support/')){const a=p.split('/').pop();if(a==='send')sends.push(body);return json(await supportStaff(f.pool,'owner',a,body,Object.fromEntries(u.searchParams),{adminTimeline:true}));}
 if(p==='/api/team/chat/unread')return json({unread:2});
 if(p==='/api/team/chat/read'||p==='/api/team/chat/lang')return json({ok:true});
 if(p==='/api/team/chat')return json({lang:'en',langs:['az','en','ur','hi','tr','ru'],messages:[
  {id:'c1',author:'Səma',own:false,createdAt:new Date().toISOString(),lang:'az',original:'Salam komanda',text:'Hello team',translated:true,translationFailed:false},
  {id:'c2',author:'Ali',own:false,createdAt:new Date().toISOString(),lang:'ur',original:'سلام',text:'سلام',translated:false,translationFailed:true}]});
 if(p==='/admin.html'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:12px;background:#0b0d0f;color:#eee;font:15px system-ui}.hidden{display:none}</style><div id="adminSidebar"><nav class="nav"><button class="navBtn" data-view="liveSupport">Canlı dəstək</button></nav></div><h1 style="margin:0 0 8px">Admin</h1><section id="liveSupportView"></section><div style="height:700px">Başqa bölmə</div><script type="module" src="/admin-private-support.js"></script><script src="/team-chat.js" defer></script>');}
 const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):['/admin-private-support.js','/team-chat.js','/team-chat.css'].includes(p)?'mirpanel-admin/public'+p:p.slice(1);
 if(file.includes('..')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');res.end(fs.readFileSync(file));
}catch(e){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const [width,height] of [[1440,900],[1920,1080],[1800,1000],[375,812]]){
  const ctx=await browser.newContext({viewport:{width,height}});
  const page=await ctx.newPage();page.setDefaultTimeout(10000);const errs=[];page.on('pageerror',e=>errs.push(e.message));
  await page.goto(origin+'/admin.html#canli-destek');
  await page.locator('.ps-thread[data-thread-id="'+thread+'"]').click();
  await page.locator('.ps-log .sc-media .sc-image.is-ready').waitFor();await page.waitForTimeout(300);
  const g=await page.evaluate(()=>{const log=document.querySelector('.ps-log'),ta=document.querySelector('.ps-compose textarea').getBoundingClientRect(),se=document.scrollingElement;
   const bubble=document.querySelector('.sc-bubble.sc-has-image'),bs=getComputedStyle(bubble),img=bubble.querySelector('.sc-image'),is=getComputedStyle(img),meta=bubble.querySelector('.sc-media>.sc-meta'),ms=getComputedStyle(meta),mr=meta.getBoundingClientRect(),ir=img.getBoundingClientRect();
   return {taTop:ta.top,taBottom:ta.bottom,vh:innerHeight,docScroll:se.scrollHeight-se.clientHeight,locked:document.documentElement.classList.contains('ps-desk-lock'),overflow:getComputedStyle(document.documentElement).overflow,
    atBottom:log.scrollHeight-log.scrollTop-log.clientHeight<4,logScrolls:log.scrollHeight>log.clientHeight,
    pad:bs.paddingTop+bs.paddingLeft,border:bs.borderTopWidth,bg:bs.backgroundColor,radius:is.borderTopLeftRadius,imgBg:is.backgroundColor,metaPos:ms.position,metaBg:ms.backgroundColor,metaColor:ms.color,
    metaInside:mr.right<=ir.right+1&&mr.bottom<=ir.bottom+1&&mr.left>=ir.left&&mr.top>=ir.top,captionless:!bubble.querySelector('p.sc-caption')};});
  ok(g.taTop>=0&&g.taBottom<=g.vh+1,width+' composer visible '+JSON.stringify(g));
  if(width>375){const gap=await page.evaluate(()=>innerHeight-document.querySelector('#liveSupportView').getBoundingClientRect().bottom);ok(gap>=0&&gap<=24,width+'x'+height+' desk reaches the bottom, gap '+gap);}
  ok(g.atBottom&&g.logScrolls,width+' opened at the latest message');
  if(width>375)ok(g.locked&&g.overflow==='hidden'&&true,'desktop page does not scroll '+JSON.stringify(g));
  ok(g.pad==='0px0px'&&g.border==='0px'&&g.bg==='rgba(0, 0, 0, 0)'&&g.radius==='12px'&&g.imgBg==='rgba(0, 0, 0, 0)','image has no frame '+JSON.stringify(g));
  ok(g.metaPos==='absolute'&&g.metaInside&&g.metaColor==='rgb(255, 255, 255)'&&/rgba\(0, 0, 0, 0\.5/.test(g.metaBg),'time on the image '+JSON.stringify(g));
  ok(g.captionless,'no empty caption');
  // ✓✓ overlap in the chat receipt and the list.
  await supportStaff(f.pool,'owner','claim',{threadId:thread,requestId:f.id()}).catch(()=>{});
  // AI helper: panel, answer, "Cavaba qoy" fills the composer, nothing is sent.
  const sentBefore=sends.length;await page.locator('.ps-assist-open').click();await page.locator('.ps-assist textarea').fill('Nə cavab verim?');await page.locator('.ps-assist .ps-assist-form button[type=submit]').click();
  await page.locator('.ps-assist-reply p').waitFor();ok((await page.locator('.ps-assist-part h4').allTextContents()).join('|')==='Səbəb|Müştəriyə cavab','AI shows Səbəb + Müştəriyə cavab');
  await page.locator('.ps-assist-put').click();
  ok(await page.locator('.ps-compose textarea').inputValue()==='Salam! Şəkli aldıq, yoxlayırıq.','Cavaba qoy fills the composer');
  await page.waitForTimeout(400);ok(sends.length===sentBefore&&assists.at(-1).threadId===thread,'AI answer not sent automatically');
  const pr=await page.locator('.ps-assist').boundingBox();ok(width===375?pr.width>=370&&pr.height>=height-2:pr.width<=390,width+' AI panel size '+JSON.stringify(pr));
  ok(!assists.at(-1).chatImage&&!assists.at(-1).image,'chat images not sent by default');
  const box=page.locator('.ps-assist input[type=checkbox]');ok(!(await box.isChecked()),'checkbox off by default');await box.check();
  const n=assists.length;await page.locator('.ps-assist .ps-assist-form button[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('.ps-assist-form button[type=submit]').disabled);
  const ci=assists[n]?.chatImage;ok(ci&&ci.mime==='image/jpeg'&&ci.base64.length>100,'checkbox sends one resized chat image');
  await page.locator('.ps-assist-close').click();
  ok(!errs.length,'no page errors '+errs.join(';'));
  // Team chat: nav badge, translated text with "Orijinalı göstər", failed note.
  if(width===1440){
   await page.locator('.teamChatNav .teamChatBadge:not([hidden])').waitFor();ok((await page.locator('.teamChatBadge').textContent())==='2','team chat unread badge');
   await page.locator('.teamChatNav').click();await page.locator('.teamChatMsg').first().waitFor();
   ok((await page.locator('.teamChatMsg .teamChatText').first().textContent())==='Hello team','translated text shown');
   await page.locator('.teamChatToggle').click();ok((await page.locator('.teamChatMsg .teamChatText').first().textContent())==='Salam komanda','Orijinalı göstər');
   ok((await page.locator('.teamChatFailed').textContent())==='tərcümə alınmadı','tərcümə alınmadı note');
   ok((await page.locator('.teamChatLang select option').count())===6,'six chat languages');
  }
  await ctx.close();
 }
 // Receipt path: second tick starts inside the first (overlap, no gap).
 const d=fs.readFileSync('mirpanel-admin/community/public/support-chat-ui.js','utf8').match(/receipt\.append\(vector\('([^']+)'\)/)[1];
 const [a,b]=d.split('M').filter(Boolean).map(s=>s.trim().split(/\s+/).map(Number));const w1=a[4]-a[0],start2=b[0]-a[0];
 ok(start2>0&&start2/w1>=0.5&&start2/w1<=0.65,'second tick covers ~40% of the first '+start2/w1);
 const css=fs.readFileSync('mirpanel-admin/community/public/support-chat-next.css','utf8');ok(/\.ps-list-tick\{letter-spacing:-\.42em/.test(css),'list ticks overlap');
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser.close();server.closeAllConnections();server.close();await f.close();}
