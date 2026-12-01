import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const id='12345678-1234-4234-8234-000000000001',path='/api/payments/shop';
const live=process.argv.includes('--live-assets');
let rows=[],saved=null;
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
 const input=async()=>{const parts=[];for await(const p of req)parts.push(p);return JSON.parse(Buffer.concat(parts));};
 if(u.pathname===path+'/subscriptions')return json({accountId:'a',subscriptions:rows});
 if(u.pathname===path+'/renewal'){const b=await input();if(b.action==='quote')return json({cents:549,dueAt:'2026-12-03T20:00:00.000Z',method:'new_account',plan:'1 ay'});saved=b;return json({status:'Ödənilib — yenilənmə tarixi gözlənilir'});}
 if(u.pathname===path+'/quote'){
  const {items:[x]}=await input();
  return json({balanceCents:1000,items:[{...x,available:4,unitCents:549,planName:'1 ay',sourcePlanKey:'month',terms:'Sınaq şərtləri',termsVersion:'current',fields:[]}]});
 }
 if(u.pathname===path+'/draft'){saved=await input();return json({draftId:id,lineId:id,termsVersion:'current'});}
 if(u.pathname==='/mehsul/capcut-pro'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><html lang="az"><title>CapCut paketləri</title><main>Paket seçin</main>');}
 if(u.pathname==='/profil'){
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.end(`<!doctype html><html lang="az"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/community-assets/account-panel.css"><body class="profile-screen"><main id="communityApp" class="community-shell"><section class="account-panel"><aside class="account-sidebar"></aside><div class="account-tab-content" id="app"></div></section></main><script type="module">
   import {mountSubscriptions} from '/community-assets/account-subscriptions.js?v=subscription-card-parity-1';
   window.MirpanelCart={apiVersion:6,read:()=>[],checkout:()=>[],set(){},clear(){},commitDraft(){window.committed=true},open(){window.cartOpen=true}};
   const el=(tag,a,...children)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(a))e.setAttribute(k,String(v));e.append(...children.filter(v=>v!=null));return e;};
   const button=(label,fn)=>{const b=el('button',{type:'button'},label);b.onclick=fn;return b;};
   const api=(u,data)=>fetch(u,{method:data?'POST':'GET',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}).then(r=>r.json());
   mountSubscriptions({content:document.querySelector('#app'),el,button,link:(label,href,cls)=>el('a',{href,class:cls},label),api,validate:d=>{if(d.accountId!=='a')throw Error();}});
  </script></body></html>`);
 }
 const file=u.pathname.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+u.pathname.slice(18):u.pathname.slice(1);
 if(live&&u.pathname.startsWith('/community-assets/')){
  const response=await fetch('https://mirpanel.com'+u.pathname+u.search);
  res.writeHead(response.status,{'Content-Type':response.headers.get('content-type')});
  return res.end(Buffer.from(await response.arrayBuffer()));
 }
 if(file==='assets/capcut.png'){res.setHeader('Content-Type','image/png');return res.end(fs.readFileSync(file));}
 if(/\.(js|css)$/.test(file)&&!file.includes('..')&&fs.existsSync(file)){
  res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');return res.end(fs.readFileSync(file));
 }
 res.writeHead(404);res.end();
});
const row=(productId,title,days,price,renewalStatus=null)=>({id,productId,title,days,plan:'1 ay',expiresOn:'2026-12-03',progress:35,renewalStatus,renewalCents:price,options:[{index:0,key:'month',label:'1 ay',cents:549,canRenew:true}]});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/profil?tab=subscriptions';
try{
 for(const [engine,width] of [chromium,webkit].flatMap(engine=>[1440,320,390,430].map(width=>[engine,width]))){
  const b=await engine.launch({headless:true,...(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
  try{
   const p=await b.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:width<600});
   rows=[];saved=null;await p.goto(url);await p.getByText('Aktiv abunəliyiniz yoxdur.').waitFor();
   assert.equal(await p.locator('.subs-count').textContent(),'0 aktiv');
   rows=[row('capcut','CapCut Pro',6,549),row('netflix','Netflix Şəxsi',10,299)];
   await p.reload();await p.getByText('2 aktiv').waitFor();
   assert.match(await p.locator('.subs-summary').textContent(),/8[.,]48/);
   assert.equal(await p.getByRole('button',{name:'Balansı hazırla'}).getAttribute('aria-pressed'),'false');
   await p.getByText('1 abunəliyin müddəti bu həftə bitir.',{exact:false}).waitFor();
   const cap=p.locator('.subs-card').filter({hasText:'CapCut Pro'}),net=p.locator('.subs-card').filter({hasText:'Netflix Şəxsi'});
   assert.equal(await cap.locator('progress').getAttribute('data-tone'),'amber');
   assert.equal(await cap.getByRole('button',{name:'Yenilə'}).getAttribute('data-urgent'),'true');
   assert.equal(await net.locator('progress').getAttribute('data-tone'),'orange');
   assert.equal(await net.getByRole('button',{name:'Yenilə'}).getAttribute('data-urgent'),null);
   assert.equal(await cap.locator('time').textContent(),'03.12.2026');
   await cap.getByRole('button',{name:'Yenilə'}).click();
   const modal=p.getByRole('dialog',{name:'Yenilənməni planlaşdır'}),next=modal.getByRole('button',{name:'Yenilənməni təsdiqlə'});
   assert.equal(await next.isDisabled(),true);
   assert.equal(await modal.getByText('Netflix Şəxsi',{exact:true}).count(),0);
   await modal.getByRole('button',{name:/1 ay/}).click();await modal.getByText('Planlaşdırılan başlanğıc:',{exact:false}).waitFor();await modal.getByRole('checkbox').check();await next.click();
   await modal.waitFor({state:'hidden'});
   assert.equal(saved.sourceId,id);assert.equal(saved.expectedCents,549);assert.equal(saved.mode,'prepaid');
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   rows=[row('capcut','CapCut Pro',3,null,'preparing'),row('netflix','Netflix Şəxsi',7,299,'failed')];
   await p.reload();await p.getByText('Hazırlanır',{exact:true}).waitFor();await p.getByText('Son yeniləmə tamamlanmadı',{exact:true}).waitFor();
   await p.getByText('1 abunəliyin qiyməti məlum deyil; cəmə daxil edilməyib.').waitFor();
   assert.equal(await cap.locator('progress').getAttribute('data-tone'),'red');
   assert.equal(await net.locator('progress').getAttribute('data-tone'),'amber');
   assert.equal(await net.getByRole('button',{name:'Yenilə'}).getAttribute('data-urgent'),null);
   assert.equal(await cap.getByRole('button',{name:'Yenilənmə qeydə alınıb'}).isDisabled(),true);
   const old={...row('capcut','CapCut Pro',28,null),plan:'Silinmiş CapCut paketi',lastPurchaseCents:499};
   rows=[{...old,days:5,expiresOn:'2026-11-14'}, {...old,days:30,expiresOn:'2026-12-09'},{...row('netflix','Netflix Şəxsi',31,null),options:[]}];
   saved=null;await p.reload();
   await p.getByText('30 gündə yenilənəcək',{exact:true}).waitFor();
   await p.getByText('9,98 ₼ · 2 abunəlik',{exact:true}).waitFor();
   assert.equal(await p.getByText(/Təxmini cəm/).count(),0);
   await p.locator('.subs-warning').getByText('1 abunəliyin müddəti bu həftə bitir. Kəsilməməsi üçün indidən yeniləyə bilərsiniz.',{exact:true}).waitFor();
   assert.equal(await p.getByText('Son alış qiyməti',{exact:true}).count(),0);
   assert.equal(await p.getByText('Silinmiş CapCut paketi',{exact:false}).count(),2);
   assert.deepEqual(await cap.locator('time').allTextContents(),['14.11.2026','09.12.2026']);
   const summaryButton=p.getByRole('button',{name:'Balansı hazırla'});
   await p.waitForFunction(()=>[...document.styleSheets].some(s=>s.href?.includes('account-subscriptions.css')));
   assert.deepEqual(await summaryButton.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.color,s.fontWeight];}),['rgb(8, 122, 85)','rgb(255, 255, 255)','600']);
   await summaryButton.click();
   assert.equal(await p.locator('.subs-card').count(),2);
   assert.equal(await p.getByText('Netflix Şəxsi',{exact:true}).count(),0);
   await p.getByRole('button',{name:'Hamısını göstər'}).click();
    assert.equal(await net.getByRole('button',{name:'Yenilə'}).isDisabled(),true);
   await cap.first().getByRole('button',{name:'Yenilə'}).click();
   await modal.getByText('5,49 ₼',{exact:true}).waitFor();
   assert.equal(saved,null,'Opening the picker must not write a draft');
   await modal.getByRole('button',{name:/1 ay/}).click();await modal.getByText('Planlaşdırılan başlanğıc:',{exact:false}).waitFor();await modal.getByRole('checkbox').check();await next.click();
   await modal.waitFor({state:'hidden'});
   assert.equal(saved.sourceId,id);
   rows=[old,{...old,days:7}];await p.reload();
   await p.getByText('1 abunəliyin müddəti bu həftə bitir. Kəsilməməsi üçün indidən yeniləyə bilərsiniz.',{exact:true}).waitFor();
   rows=[{...old,days:5},{...old,days:7}];await p.reload();
   await p.getByText('2 abunəliyin müddəti bu həftə bitir. Kəsilməməsi üçün indidən yeniləyə bilərsiniz.',{exact:true}).waitFor();
   rows=[old];await p.reload();await p.getByText('4,99 ₼ · 1 abunəlik',{exact:true}).waitFor();
   assert.equal(await p.locator('.subs-warning').count(),0);
   {
    const longPlan='1 Aylıq (0–500 AI kredit) endirim (Telefon)';
    rows=[8,7,6,1].map((days,i)=>({...row('capcut','CapCut Pro',days,null),id:id.slice(0,-1)+(i+1),plan:i===1?longPlan:'7 gün',expiresOn:'2026-11-'+(10+days),image:'/assets/capcut.png',lastPurchaseCents:499}));
    await p.reload();
    await p.getByText(longPlan,{exact:false}).waitFor();
    await p.waitForFunction(()=>[...document.styleSheets].some(s=>s.href?.includes('account-subscriptions.css')));
    const cards=p.locator('.subs-card');
    for(const [i,card] of (await cards.all()).entries()){
     const product=await card.locator('.subs-product').boundingBox(),days=await card.locator('.subs-days').boundingBox();
     const image=await card.locator('.subs-image').boundingBox(),title=await card.locator('h2').boundingBox(),plan=await card.locator('.subs-plan').boundingBox(),date=await card.locator('.subs-expiry').boundingBox();
     const renew=await card.locator('.subs-renew').boundingBox(),progress=await card.locator('progress').boundingBox();
     assert(image.x+image.width<=title.x && product.x+product.width<=days.x && plan.y>=title.y+title.height && date.y>=plan.y+plan.height && date.x===title.x);
     assert(renew.height>=44 && progress.x+progress.width<=renew.x);
     assert(Math.abs(progress.y+progress.height/2-renew.y-renew.height/2)<1);
     const badgeStyle=await card.locator('.subs-days').evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.color,s.borderRadius];});
     if(i===3)assert.notEqual(badgeStyle[0],'rgb(120, 14, 27)');
     else assert.deepEqual(badgeStyle,['rgb(120, 14, 27)','rgb(255, 209, 214)','999px']);
     const buttonStyle=await card.locator('.subs-renew').evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.color,s.borderRadius,getComputedStyle(n.querySelector('svg')).stroke];});
     assert.equal(buttonStyle[2],'999px');
     if(i>=2)assert.deepEqual(buttonStyle,['rgb(255, 206, 39)','rgb(23, 19, 0)','999px','rgb(23, 19, 0)']);
    }
    assert.equal(await p.getByText('Son alış qiyməti',{exact:true}).count(),0);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const screenshot=width===390?process.env.MIRPANEL_SUBS_SCREENSHOT:width===1440?process.env.MIRPANEL_SUBS_DESKTOP_SCREENSHOT:null;
    if(screenshot)await cards.nth(2).screenshot({path:screenshot});
    const renewButton=cards.last().getByRole('button',{name:'Yenilə'});
    if(width<600)await renewButton.tap();else await renewButton.click();
    await modal.getByRole('button',{name:/1 ay/}).click();await modal.getByText('Planlaşdırılan başlanğıc:',{exact:false}).waitFor();await modal.getByRole('checkbox').check();await next.click();
    await modal.waitFor({state:'hidden'});
    assert.equal(saved.sourceId,rows[0].id);
   }
   rows=[{...row('netflix','Aktiv paket',2,299),id:'active'}, {...row('capcut','Bitmiş CapCut',0,549),id:'expired',expired:true,plan:'7 gün',expiresOn:'2026-11-30',renewUrl:'/mehsul/capcut-pro'}, {...row('closed','Satışdan çıxmış',0,500),id:'closed',expired:true,expiresOn:'2026-11-29',renewUrl:null,options:[],renewalUnavailable:'Məhsulun satışı hazırda bağlıdır.'}, {...row('pending','Yenilənən paket',0,500,'preparing'),id:'pending',expired:true,expiresOn:'2026-11-28',renewUrl:'/mehsul/capcut-pro'}];saved=null;await p.reload();await p.getByText('1 aktiv · 3 bitmiş',{exact:true}).waitFor();
   const expiredCard=p.locator('.subs-card').filter({hasText:'Bitmiş CapCut'});assert.equal(await expiredCard.locator('.subs-days').innerText(),'Bitdi');assert((await expiredCard.innerText()).includes('Bitdi: 30.11.2026'));assert.equal(await p.locator('.subs-card').first().locator('h2').innerText(),'Aktiv paket');assert.equal(await p.locator('.subs-card').filter({hasText:'Yenilənən paket'}).getByRole('button',{name:'Yenilənmə qeydə alınıb'}).isDisabled(),true);assert((await p.locator('.subs-card').filter({hasText:'Satışdan çıxmış'}).innerText()).includes('satışı hazırda bağlıdır'));assert((await p.locator('.subs-summary').innerText()).includes('2,99'));assert.equal(saved,null);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await expiredCard.getByRole('link',{name:'Yenilə'}).click();await p.waitForURL('**/mehsul/capcut-pro');assert(new URL(p.url()).pathname==='/mehsul/capcut-pro');assert.equal(saved,null);
   console.log('PASS '+engine.name()+' '+width+'px: expired history, counters, current package link, blocked renewal, yellow actions, consent');
  }finally{await b.close();}
 }
}finally{await new Promise(r=>server.close(r));}
