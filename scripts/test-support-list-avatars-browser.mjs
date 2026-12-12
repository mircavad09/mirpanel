import {supportListTime} from '../mirpanel-admin/community/public/support-list-time.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {supportListAvatar,supportStaff,supportCustomer} from '../mirpanel-admin/community/private-support.mjs';
import {SupportEvents} from '../mirpanel-admin/community/support-events.mjs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const fixture=await supportAdminFixture();
const {pool,ids,identities,id}=fixture;
const png=fs.readFileSync('assets/logo.png');
const avatar=id(),missing=id();
await pool.query("insert into profile_media(id,user_id,kind,bytes) values($1,'a','avatar',$2)",[avatar,png]);
await pool.query("update community_profiles set avatar_path=$1 where user_id='a'",[avatar+'.webp']);
await pool.query("insert into community_profiles(user_id,display_name,avatar_path) values('c','Sınaq şəkil xətası',$1)",[missing+'.webp']);
await pool.query("update support_messages set created_at='2026-12-08T21:07:00Z' where thread_id=$1",[ids.a]);
assert.deepEqual((await supportListAvatar(pool,ids.a)).bytes,png);
for(const invalid of [ids.b,ids.c,ids.guest,'bogus',id()])assert.equal(await supportListAvatar(pool,invalid),null);

const events=new SupportEvents(pool);
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  const route=url.pathname;
  const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  if(route==='/admin.html'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
   return res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;background:#101214;color:#eee}button{color:inherit}</style><header class="topbar"></header><section id="liveSupportView"></section><script type="module" src="/admin-private-support.js"></script>');
  }
  if(route==='/api/session')return json({csrfToken:'fixture'});
  if(route==='/api/admin/community/support/events')return events.open(req,res,async()=>null);
  if(route==='/api/admin/community/support/avatar'){
   const media=await supportListAvatar(pool,url.searchParams.get('id'));
   if(!media)return json({},404);
   res.writeHead(200,{'Content-Type':'image/png'});return res.end(media.bytes);
  }
  if(route.startsWith('/api/admin/community/support/')){
   let body={};if(req.method==='POST'){let data='';for await(const chunk of req)data+=chunk;body=JSON.parse(data);}
   return json(await supportStaff(pool,'owner',route.split('/').at(-1),body,Object.fromEntries(url.searchParams),{adminTimeline:true}));
  }
  const file=route.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+route.slice(18):route==='/admin-private-support.js'?'mirpanel-admin/public/admin-private-support.js':route==='/checkout-sounds.js'?'checkout-sounds.js':null;
  if(!file||!fs.existsSync(file)||!fs.statSync(file).isFile())return json({},404);
  res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));
 }catch(e){console.error(e.message);res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,out='outputs/support-list-avatars';
fs.mkdirSync(out,{recursive:true});
try{
 for(const [engine,width] of [[chromium,1440],[webkit,390]]){
  const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   await pool.query("delete from support_staff_reads where actor_id='owner'");
   const page=await browser.newPage({viewport:{width,height:920},timezoneId:'America/Los_Angeles'});
   await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   page.on('pageerror',error=>console.error(error.message));
   await page.goto(origin+'/admin.html#canli-destek');
   const row=key=>page.locator('[data-thread-id="'+ids[key]+'"]');
   const a=row('a'),badge=a.locator('.ps-unread-count');
      await a.waitFor({timeout:5000}).catch(async e=>{console.error(await page.locator('body').innerText());throw e;});
   assert.equal(await a.locator('.ps-list-avatar img').count(),1,await a.innerHTML());
   await a.locator('.ps-list-avatar img').evaluate(img=>img.decode());
   await row('guest').locator('.ps-list-avatar svg').waitFor();
   assert.equal(await row('b').locator('.ps-list-avatar img').count(),0);
   await row('c').locator('.ps-list-avatar img').waitFor({state:'detached'});
   assert.equal(await row('c').locator('.ps-list-avatar svg').count(),1);
   assert.equal(await a.locator('small').innerText(),supportListTime('2026-12-08T21:07:00Z'));
   const before=Number(await badge.innerText());
   await supportCustomer(pool,identities.a,'send',{threadId:ids.a,clientId:id(),body:'Uzun sınaq mesajı '.repeat(12)});
   await badge.getByText(String(before+1),{exact:true}).waitFor();
   const fit=await a.evaluate(e=>e.querySelector('b').getBoundingClientRect().right<=e.getBoundingClientRect().right);
   assert.equal(fit,true);
   assert.equal(await badge.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(21, 132, 73)');
   const queue=page.locator('.ps-queue');
   await queue.screenshot({path:out+'/'+engine.name()+'-'+width+'.png',mask:[queue.locator('.ps-thread strong'),queue.locator('.ps-thread>span')],maskColor:'#27292b'});
   await a.click();
   await badge.waitFor({state:'detached'});
   await pool.query("update support_messages set created_at='2026-12-08T21:07:00Z' where thread_id=$1",[ids.a]);
   console.log('PASS '+engine.name()+' '+width+': avatar, missing image, guest, Baku time, live unread increment and read reset');
  }finally{await browser.close();}
 }
}finally{await events.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await fixture.close();}
