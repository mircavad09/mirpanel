import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out='outputs/epinby-fields-20261203';await fs.mkdir(out,{recursive:true});
const assets=new Map();
for(const name of ['cart-entry.js','cart-entry.css','checkout-fields.js','entry-styles.js','order-terms-read.js','request-lifecycle.mjs']){
 const local=await fs.readFile(name==='request-lifecycle.mjs'?name:'mirpanel-admin/community/public/'+name,'utf8');
 if(process.argv.includes('--live-assets')){const r=await fetch('https://mirpanel.com/'+(name==='request-lifecycle.mjs'?'':'community-assets/')+name+'?v=epinby-recipient-20261203');assert(r.ok);const s=await r.text();assert.equal(s.replaceAll('\r\n','\n'),local.replaceAll('\r\n','\n'));assets.set(name,s);}else assets.set(name,local);
}
const field=(key,label,required=true)=>({key,label,required,type:'text',maxLength:400,minLength:0,digits:0,options:[]});
const fixtures=[
 {id:'free_fire',title:'Free Fire — synthetic',plans:[{label:'Test package',fields:[field('player_id','Player ID')]}]},
 {id:'mobile_legends',title:'Mobile Legends — synthetic',plans:[{label:'Test package',fields:[field('player_id','Player ID'),field('server_id','Server ID',false)]}]},
 {id:'telegram_premium',title:'Telegram Premium — synthetic',plans:[{label:'Test package',fields:[field('player_id','Telegram username')]}]},
 {id:'valorant_turkey',title:'Valorant — synthetic',plans:[{label:'Voucher',fields:[]}]},
 {id:'multi',title:'Different SKU fields — synthetic',plans:[{label:'Top-up',fields:[field('player_id','Player ID')]},{label:'Voucher',fields:[]},{label:'Other top-up',fields:[field('player_id','User ID'),{...field('input_2','Zone'),type:'select',options:['A','B']}]}]}
];
for(const engine of [chromium,webkit]){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{for(const width of [320,390,430,1440]){
  const ctx=await browser.newContext({viewport:{width,height:900}}),page=await ctx.newPage();let calls=0,drafts=[],slowRelease,slowStarted;
  const slow=new Promise(r=>slowStarted=r);let mode='verified';
  await ctx.route('https://form.test/**',async route=>{
   const req=route.request(),url=new URL(req.url()),name=url.pathname.split('/').at(-1);
   if(assets.has(name))return route.fulfill({contentType:name.endsWith('.css')?'text/css':'text/javascript',body:assets.get(name)});
   if(name==='cart-ready.js')return route.fulfill({contentType:'text/javascript',body:'export async function ensureCart(){return {commitDraft(saved,line){window.saved=line},open(){window.opened=true}}}'});
   if(name==='terms'){
    const p=fixtures.find(x=>x.id===url.searchParams.get('productId')),index=Number(url.searchParams.get('planIndex')),plan=p.plans[index];
    return route.fulfill({json:{items:[{productId:p.id,planIndex:index,planName:plan.label,terms:'Synthetic terms',termsVersion:p.id+'-'+index,fields:plan.fields,accountCheck:!!plan.fields.length,unitCents:123,confirmationEnabled:false}]}});
   }
   if(name==='epinby-account'){
    calls++;const body=req.postDataJSON();
    if(body.values.player_id==='slow'){slowStarted();await new Promise(r=>slowRelease=r);return route.fulfill({json:{state:'verified',name:'Old response',allowCheckout:true}}).catch(()=>{});}
    if(mode==='network')return route.fulfill({status:503,json:{error:'Synthetic outage'}});
    if(mode==='invalid')return route.fulfill({json:{state:'invalid',message:'Hesab tapılmadı.',allowCheckout:false}});
    if(mode==='subscription')return route.fulfill({json:{state:'unavailable',message:'Təchizatçı ad yoxlamasına giriş vermədi. Hesab adı təsdiqlənməyib.',allowCheckout:true}});
    return route.fulfill({json:{state:'verified',name:'Synthetic player '+body.values.player_id,allowCheckout:true}});
   }
   if(name==='draft'){drafts.push(req.postDataJSON());return route.fulfill({json:{draftId:drafts.at(-1).id,termsVersion:drafts.at(-1).termsVersion}});}
   return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#101114;color:white}</style><button id="open">Open</button><script type="module">import {startCartEntry} from "/community-assets/cart-entry.js";const fixtures='+JSON.stringify(fixtures)+';window.openTest=(id,index=0)=>{const p=fixtures.find(x=>x.id===id);return startCartEntry(p,p.plans[index]);};window.ready=true;</script>'});
  });
  await page.goto('https://form.test/');await page.waitForFunction(()=>window.ready);
  const dialog=page.locator('dialog[open]'),next=dialog.getByRole('button',{name:/Səbətə at/}),confirm=dialog.locator('.cart-entry-recipient-confirm input');
  const open=async(id,index=0)=>{if(await dialog.count()){const old=page.locator('dialog');await dialog.getByRole('button',{name:'Bağla',exact:true}).click();await old.waitFor({state:'detached'});}await page.locator('dialog').waitFor({state:'detached'});await page.evaluate(([id,index])=>window.openTest(id,index),[id,index]);};
  await open('free_fire');const player=dialog.getByLabel('Player ID',{exact:true});assert.equal(await player.count(),1);assert.equal(await dialog.getByLabel('Server ID',{exact:true}).count(),0);
  await player.fill('slow');await slow;await player.fill('000123');await confirm.waitFor();slowRelease();
  assert.equal(await dialog.getByText('Old response',{exact:true}).count(),0);assert(await next.isDisabled());
  await confirm.check();assert(await next.isEnabled());await player.fill('changed');assert(await next.isDisabled());assert.equal(await confirm.count(),0);await confirm.waitFor();assert.equal(await confirm.isChecked(),false);
  mode='invalid';await player.fill('bad');await dialog.getByText('Hesab tapılmadı.',{exact:true}).waitFor();assert(await next.isDisabled());assert.equal(await confirm.count(),0);
  mode='network';await player.fill('offline');await dialog.getByRole('button',{name:'Yenidən cəhd et'}).waitFor();assert(await next.isDisabled());
  mode='verified';await dialog.getByRole('button',{name:'Yenidən cəhd et'}).click();await confirm.waitFor();
  assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth&&d.getBoundingClientRect().right<=innerWidth));
  await dialog.screenshot({path:out+'/'+(process.argv.includes('--live-assets')?'live':'local')+'-'+engine.name()+'-'+width+'-verified.png'});
  await open('mobile_legends');await player.fill('00123');await confirm.waitFor();assert.equal(await dialog.getByLabel('Server ID',{exact:true}).getAttribute('required'),null);await dialog.getByLabel('Server ID',{exact:true}).fill('0004');assert(await next.isDisabled());await confirm.waitFor();
  await open('telegram_premium');assert.equal(await player.count(),0);const username=dialog.getByLabel('Telegram username',{exact:true});await username.fill('@synthetic_user');await confirm.waitFor();assert.equal(await dialog.locator('input[type="password"],input[type="email"],input[type="tel"]').count(),0);
  mode='subscription';await username.fill('@unverified_user');await confirm.waitFor();assert.equal(await dialog.locator('.player-result-card').count(),0);assert(await next.isDisabled());await confirm.check();const before=drafts.length;await next.dblclick().catch(()=>{});await page.waitForFunction(()=>window.opened===true);assert.equal(drafts.length,before+1);assert.deepEqual(drafts.at(-1).values,{player_id:'@unverified_user'});
  await open('valorant_turkey');assert.deepEqual(drafts.at(-1).values,{});assert.equal(await dialog.count(),0);
  await open('multi');assert.equal(await player.count(),1);await open('multi',2);assert.equal(await player.count(),0);assert.equal(await dialog.getByLabel('User ID',{exact:true}).inputValue(),'');assert.equal(await dialog.getByLabel('Zone',{exact:true}).count(),1);await dialog.getByLabel('User ID',{exact:true}).fill('anything');const count=calls;await page.waitForTimeout(600);assert.equal(calls,count);await dialog.getByLabel('Zone',{exact:true}).selectOption('A');await confirm.waitFor();
  await open('multi',1);assert.deepEqual(drafts.at(-1).values,{});assert.equal(await dialog.count(),0);
  console.log(engine.name(),width,'PASS player/optional server/username/voucher/select; stale, invalid, outage, confirmation reset, duplicate submit, SKU change');await ctx.close();
 }}finally{await browser.close();}
}
