import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import http from 'node:http';
import {pathToFileURL} from 'node:url';

// OV-1: the real panel script in a real browser. Synthetic accounts, a fake clock and no server.
const load=async()=>import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT.replace(/^file:\/\/\//,'')).href:'playwright');
const start=Date.parse('2026-12-27T12:00:00+04:00');

async function open(browser,{team}){
 const page=await browser.newPage({viewport:{width:1280,height:800}}),beats=[];page.setDefaultTimeout(5000);
 let moved=0;const opened=Date.now(),serverTime=()=>start+moved+Date.now()-opened;
 await page.clock.install({time:start});
 // A real loopback server: requests sent while a page closes are not visible to browser-level routing.
 const server=http.createServer(async(request,response)=>{
  const path=new URL(request.url,'http://local').pathname,end=(type,body,status=200)=>{response.writeHead(status,{'content-type':type});response.end(body);};
  let raw='';for await(const part of request)raw+=part;
  if(path==='/team'||path==='/admin.html')return end('text/html',`<!doctype html><html lang="az"><script>window.MirpanelTeam=${JSON.stringify(team)};</script><script src="/team-i18n.js"></script><body style="height:4000px"><button>Nümunə</button><script src="/team-v2.js" defer></script></body></html>`);
  if(path.endsWith('/activity/heartbeat')){beats.push({path,body:JSON.parse(raw)});return end('application/json',JSON.stringify({ok:true,serverTime:serverTime(),rejected:[]}));}
  if(/^\/[a-z0-9-]+\.(?:js|css)$/.test(path)){try{return end(path.endsWith('.js')?'text/javascript':'text/css',await readFile('mirpanel-admin/public'+path));}catch{return end('text/plain','',404);}}
  return end('application/json','{"csrfToken":"synthetic"}');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 await page.goto('http://127.0.0.1:'+server.address().port+(team?'/team':'/admin.html'));
 const until=async n=>{for(let i=0;i<100&&beats.length<n;i++)await new Promise(r=>setTimeout(r,30));assert(beats.length>=n,'signal '+n+' of '+beats.length);};
 await until(1);
 const forward=async ms=>{const n=beats.length;for(let done=0;done<ms;done+=2000){moved+=2000;await page.clock.runFor(2000);}await until(n+1);};
 const spans=()=>{const last=new Map();for(const b of beats)for(const s of b.body.spans)last.set(s.id,s);return [...last.values()];};
 return {page,beats,forward,spans,server};
}

test('mouse movement counts, page-made events do not; hidden tab goes on; nothing private is sent',{timeout:60000},async()=>{
 const {chromium,webkit}=await load();
 // Owner in Chrome, seller in WebKit (the iPhone engine).
 for(const [engine,options,team] of [[chromium,process.platform==='win32'?{channel:'chrome'}:{},null],[webkit,{},{id:'11111111-1111-4111-8111-111111111111',login:'numune',role:'seller',views:[],routes:[],lang:'en',csrfToken:'synthetic'}]]){
  const browser=await engine.launch(options);
  try{
   const {page,beats,forward,spans,server}=await open(browser,{team});
   assert.equal(beats[0].path,team?'/api/team/activity/heartbeat':'/api/admin/team/activity/heartbeat');
   // Synthetic events, programmatic scrolling and a refresh of the page contents are not activity.
   await page.evaluate(()=>{for(const [T,n] of [[PointerEvent,'pointermove'],[PointerEvent,'pointerdown'],[KeyboardEvent,'keydown'],[WheelEvent,'wheel']])for(let i=0;i<3;i++)document.body.dispatchEvent(new T(n,{bubbles:true,screenX:i,screenY:i}));scrollTo(0,500);document.body.append('x');});
   await forward(76000);assert.deepEqual(spans(),[],'no action, no time');
   // Movement alone, without a click.
   await page.mouse.move(100,100);await page.mouse.move(140,120);await page.mouse.move(180,140);
   await forward(76000);
   assert.equal(spans().length,1,'mouse movement counts');
   const first=spans()[0];assert(first.end-first.start>=25000&&first.end-first.start<=80000,JSON.stringify(first));
   // Many movements do not make more requests.
   const before=beats.length;for(let i=0;i<40;i++)await page.mouse.move(200+i,200);await page.clock.runFor(1000);
   assert.equal(beats.length,before);
   await page.keyboard.type('gizli-soz');
   await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{get:()=>'hidden'});Object.defineProperty(document,'hidden',{get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});
   for(let i=0;i<6;i++)await forward(76000);
   const total=spans().reduce((sum,s)=>sum+s.end-s.start,0),last=Math.max(...spans().map(s=>s.last));
   assert.equal(Math.max(...spans().map(s=>s.end)),last+300000,'stops exactly five minutes after the last action');
   assert(total>=370000&&total<=390000,'hidden tab: '+total);
   for(const {body} of beats){
    assert.deepEqual(Object.keys(body).sort(),['accountId','leave','spans','tab']);
    for(const s of body.spans)assert.deepEqual(Object.keys(s).sort(),['end','first','id','last','page','start']);
   }
   assert(!JSON.stringify(beats).includes('gizli'));
   const count=beats.length;await page.keyboard.press('a');await page.goto('about:blank');
   for(let i=0;i<50&&beats.length===count;i++)await new Promise(r=>setTimeout(r,30));
   assert.equal(beats.at(-1).body.leave,true,'the rest is sent when the page closes');assert(beats.at(-1).body.spans.length>=1);
   await page.close();server.closeAllConnections();server.close();
  }finally{await browser.close();}
 }
});

test('the team page shows the owner time, first–last action and matching totals',{timeout:60000},async()=>{
 const {chromium}=await load();const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const out=process.env.MIRPANEL_ONLINE_SHOTS;if(out)await mkdir(out,{recursive:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000);
  await page.route('http://localhost:31315/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="az"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/admin-mobile-v2.css"><body style="margin:12px"><main id="ownerTeamView"></main></body></html>'});
   if(!/^\/[a-z0-9-]+\.(?:js|css)$/.test(path))return route.abort();
   try{return await route.fulfill({contentType:path.endsWith('.js')?'text/javascript':'text/css',body:await readFile('mirpanel-admin/public'+path)});}catch{return route.abort();}
  });
  await page.goto('http://localhost:31315/');
  await page.evaluate(async()=>{
   const {mountOwnerTeam}=await import('/team-admin.js');
   const at=v=>new Date('2026-12-27T'+v+':00+04:00').toISOString();
   const owner={online:true,presence:'online',lastSeen:at('17:58'),firstActive:at('09:12'),lastActive:at('17:58'),activeSeconds:7500,loginCount:0,timeline:[[at('10:12'),3600],[at('18:00'),3900]],
    yesterday:{seconds:3600,login_count:0,first_active:null,last_active:null},week:Array.from({length:7},(_,i)=>({day:'2026-12-'+(21+i),seconds:i===6?7500:i===5?3600:0}))};
   const responses={'/api/admin/team/accounts':{accounts:[]},'/api/admin/team/activity':{asOf:at('18:00'),members:{owner}},'/api/admin/team/seller-balance/summary':{balances:{}},'/api/admin/team/profile':{displayName:'Nümunə Sahib'}};
   mountOwnerTeam(document.querySelector('main'),async path=>responses[path],()=>[]);
  });
  const card=page.locator('.ownerTeamCard').first();await card.waitFor();const text=(await card.innerText()).replace(/\s+/g,' ');
  assert.match(text,/Onlayn/);assert.match(text,/2 s 5 dəq/);assert.match(text,/09:12–17:58/);
  assert.match((await page.locator('#ownerTeamView').innerText()).replace(/\s+/g,' '),/Bu gün aktiv 2 s 5 dəq/i);
  assert.equal(await card.locator('.ownerTeamTimelineBar i').count(),2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
  if(out)await page.screenshot({path:out+'/owner-'+width+'.png',fullPage:true});
  await page.close();
 }}finally{await browser.close();}
});
