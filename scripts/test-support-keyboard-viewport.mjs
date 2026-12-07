import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const live=process.argv.includes('--live');
const out='../../outputs/support-keyboard';fs.mkdirSync(out,{recursive:true});
const assets=new Map();
for(const file of ['support-widget.js','support-widget.css']){
 const local=fs.readFileSync(file,'utf8');
 if(live){const r=await fetch('https://mirpanel.com/'+file+'?v=support-keyboard-20261207');assert.equal(r.status,200);const text=await r.text();assert.equal(text.replaceAll('\r\n','\n'),local.replaceAll('\r\n','\n'));assets.set(file,text);}
 else assets.set(file,local);
}
const sample={thread:{id:'test',status:'open',mode:'waiting'},authenticated:true,messages:Array.from({length:28},(_,i)=>({id:'m'+i,seq:i+1,sender:'staff',body:'Sınaq mesajı '+(i+1),created_at:'2026-12-07T10:00:00Z'}))};
for(const [name,engine,width,height] of [['WebKit',webkit,390,844],['WebKit',webkit,667,420],['Chrome',chromium,1440,900]]){
 const b=await engine.launch({headless:true,...(name==='Chrome'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try{
  const p=await b.newPage({viewport:{width,height},isMobile:name==='WebKit',hasTouch:name==='WebKit',reducedMotion:'reduce'});let sends=0;const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
   const mock=new EventTarget();Object.assign(mock,{height:innerHeight,offsetTop:0,scale:1});
   Object.defineProperty(window,'visualViewport',{configurable:true,value:mock});
   window.testViewport=(height,offsetTop=0)=>{Object.assign(mock,{height,offsetTop});mock.dispatchEvent(new Event('resize'));mock.dispatchEvent(new Event('scroll'));};
  });
  await p.route('https://chat.test/**',r=>{
   const req=r.request(),path=new URL(req.url()).pathname;
   if(path.startsWith('/api/community/support/')){
    if(/send|upload/.test(path))sends++;
    if(path.endsWith('/events'))return r.fulfill({contentType:'text/event-stream',body:''});
    return r.fulfill({json:path.endsWith('/availability')?{online:true}:sample});
   }
   if(req.isNavigationRequest())return r.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0;background:#111;color:#eee}.site-header,.browser-bottom-nav{position:fixed;left:0;right:0;height:64px;background:#222}.site-header{top:0}.browser-bottom-nav{bottom:0}@media(min-width:851px){nav{display:none}}article{height:200px;padding:12px;border-bottom:1px solid #555}</style><body class="has-bottom-nav"><header class="site-header">MirPanel sınaq</header><nav class="browser-bottom-nav">Naviqasiya</nav><main>${Array.from({length:20},(_,i)=>'<article id="item-'+i+'">Məhsul '+i+'</article>').join('')}</main><script src="/support-widget.js"></script>`});
   const file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.slice(18):path.slice(1);
   if(!file||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404,body:''});
   return r.fulfill({contentType:(file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'application/octet-stream')+'; charset=utf-8',body:assets.get(file)||fs.readFileSync(file)});
  });
  await p.goto('https://chat.test/');const panel=p.locator('#aiSupportPanel'),draft=panel.getByRole('textbox',{name:'Dəstək mesajınız'}),send=panel.getByRole('button',{name:'Mesajı göndər'});
  await p.evaluate(()=>{scrollTo(0,1160);testViewport(innerHeight);});const starting=await p.evaluate(()=>({y:scrollY,marker:document.querySelector('#item-6').getBoundingClientRect().top}));
  await p.locator('#aiSupportToggle').click();await draft.waitFor();await p.locator('.support-private-message').first().waitFor();
  const background=async(locked=true)=>assert(Math.abs(await p.locator('#item-6').evaluate((n,locked)=>n.getBoundingClientRect().top-(locked?visualViewport.offsetTop:0),locked)-starting.marker)<2);
  await background();await draft.click();await draft.fill('Birinci sətir\nİkinci sətir\nÜçüncü sətir');
  if(name==='WebKit'){
   const short=height===420?220:455;
   const verify=async(h,offset,keyboard)=>{
    await p.evaluate(([h,y])=>{testViewport(h,y);document.querySelector('nav').style.top=(h-100)+'px';},[h,offset]);
    await p.waitForFunction(({h,y,k})=>{const p=document.querySelector('#aiSupportPanel'),box=p.getBoundingClientRect(),field=p.querySelector('textarea').getBoundingClientRect(),btn=p.querySelector('[type=submit]').getBoundingClientRect();return p.hasAttribute('data-support-keyboard')===k&&box.top>=y&&box.bottom<=y+h&&field.bottom<=box.bottom&&btn.bottom<=box.bottom&&(!k||y+h-btn.bottom<28);},{h,y:offset,k:keyboard});
    await background();
   };
   await verify(short,95,true);
   const log=panel.locator('.support-messages');assert(await log.evaluate(n=>n.scrollHeight>n.clientHeight));
   await log.evaluate(n=>n.scrollTop=0);assert.equal(await log.evaluate(n=>n.scrollTop),0);await background();
   assert.equal(await draft.evaluate(n=>getComputedStyle(n).fontSize),'16px');assert(await send.isVisible());
   await p.screenshot({path:out+'/webkit-'+width+'-keyboard-simulated.png'});
   await draft.blur();await verify(height,0,false);assert(await panel.isVisible());assert.equal((await draft.inputValue()).split('\n').length,3);
   await draft.click();await verify(short,40,true);assert.equal((await draft.inputValue()).split('\n').length,3);
  }
  await panel.getByRole('button',{name:'Söhbəti bağla'}).click();await panel.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>scrollY),starting.y);await background(false);assert.equal(sends,0);assert.deepEqual(errors,[]);
  console.log(name+' '+width+'×'+height+' PASS: focus, draft, '+(name==='WebKit'?'simulated visual viewport and internal scrolling, ':'')+'background and scroll restore; zero sends');
 }finally{await b.close();}
}
