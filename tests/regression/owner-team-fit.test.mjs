import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {groupOwnerEvents} from '../../mirpanel-admin/public/owner-team-journal.js';

test('team cards fit long seller data at all four widths', {timeout:60000}, async()=>{
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const out=process.env.MIRPANEL_OWNER_TEAM_SHOTS; if(out)await mkdir(out,{recursive:true});
 const measurements=[];
 try{
  for(const width of [390,768,1280,1920]){
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000);
   await page.route('http://localhost:31313/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="az"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/admin-mobile-v2.css"><body style="margin:12px"><main id="ownerTeamView"></main></body></html>'});
    const file=url.pathname.slice(1);
    if(!/^[a-z0-9-]+\.(?:js|css)$/.test(file))return route.abort();
    try{return await route.fulfill({contentType:file.endsWith('.js')?'text/javascript':'text/css',body:await readFile('mirpanel-admin/public/'+file)});}catch{return route.abort();}
   });
   await page.goto('http://localhost:31313/');
   await page.evaluate(async()=>{
    const {mountOwnerTeam}=await import('/team-admin.js');
    const names=['Netflix Şəxsi','Amazon Prime Video','Spotify Premium (Öz hesabınız)'];
    const products=names.map((title,i)=>({id:'p'+i,title}));
    const accounts=[0,1,2].map(i=>({id:''+i,login:'synthetic-'+i,gmail:'very-long-synthetic-email-for-team-layout@example.test',role:i===0?'staff':'seller',products:products.map(p=>p.id),createdAt:'2026-12-12T12:00:00+04:00',panelLang:'en'}));
    const now=new Date('2026-12-22T15:50:00+04:00').getTime();
    const members=Object.fromEntries(accounts.map((a,i)=>[a.id,{name:'Nümunə İşçi '+i,presence:i===0?'online':i===1?'idle':'offline',online:i===0,lastSeen:new Date(now-(i===2?86400000:180000)).toISOString(),activeSeconds:3120,loginCount:5,firstActive:new Date(now-3600000).toISOString(),lastActive:new Date(now-60000).toISOString(),yesterday:{seconds:2400,login_count:8,first_active:new Date(now-90000000).toISOString(),last_active:new Date(now-86400000).toISOString()}}]));
    const responses={'/api/admin/team/accounts':{accounts},'/api/admin/team/activity':{asOf:new Date(now).toISOString(),members},'/api/admin/team/seller-balance/summary':{balances:{1:-1992,2:8970}},'/api/admin/team/profile':null};
    const journal=Array.from({length:15},(_,i)=>({action:'support.claim',actionLabel:'Söhbəti götürdü',actorName:'Nümunə İşçi',actor_login:'synthetic',thread:'test',customer:'Nümunə Müştəri',created_at:new Date(now-i*60000).toISOString()}));
    mountOwnerTeam(document.querySelector('main'),async path=>path.includes('/audit?')?{entries:journal,next:null}:path.includes('/seller-balance')&&!path.endsWith('/summary')?{balance:-1992,rows:[]}:responses[path],()=>products);
   });
   await page.locator('.ownerTeamCard').nth(2).waitFor();
   await page.locator('.sellerBalanceCompact').first().waitFor();
   await page.evaluate(()=>document.fonts.ready);
   const size=await page.evaluate(()=>({page:[document.documentElement.scrollWidth,document.documentElement.clientWidth],cards:[...document.querySelectorAll('.ownerTeamCard')].map(c=>({width:[c.scrollWidth,c.clientWidth],buttons:[...c.querySelectorAll('button,summary')].filter(b=>b.getClientRects().length).every(b=>{const r=b.getBoundingClientRect(),a=c.getBoundingClientRect();return r.left>=a.left-1&&r.right<=a.right+1})}))}));
   measurements.push({width,...size});
   if(out)await page.screenshot({path:out+'/team-'+width+'.png',fullPage:true});
   const seller=page.locator('.ownerTeamCard').nth(1);
   await seller.getByLabel('Əməliyyatlar').click();
   assert.equal(await seller.locator('.ownerTeamMenu').getAttribute('open'),'');
   await seller.getByLabel('Əməliyyatlar').click();
   await seller.getByText('Qiymətlər',{exact:true}).click();
   await page.getByRole('dialog',{name:'Satıcı qiymətləri'}).waitFor();await page.keyboard.press('Escape');
   await seller.getByText('Dəyiş',{exact:true}).click();
   await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
   await seller.getByText('＋ Artır',{exact:true}).click();
   await page.locator('.sellerBalanceDialog').waitFor();await page.keyboard.press('Escape');
   await seller.getByText('− Çıx',{exact:true}).click();
   await page.locator('.sellerBalanceDialog').waitFor();await page.keyboard.press('Escape');
   await seller.getByRole('button',{name:'Tarixçə'}).click();
   await page.locator('.sellerBalanceDialog').waitFor();await page.keyboard.press('Escape');
   await page.locator('.ownerTeamHeader').getByRole('button',{name:'Fəaliyyət jurnalı'}).click();
   const journal=page.locator('.ownerJournalDialog');await journal.getByText(/15 dəfə/).waitFor();
   assert.equal(await journal.locator('.ownerJournalRow').count(),1);
   assert.match(await journal.locator('h3').innerText(),/22 dekabr/i);
   if(out)await journal.screenshot({path:out+'/journal-'+width+'.png'});
   await page.close();
  }
  console.log(JSON.stringify(measurements));
  for(const m of measurements){assert.ok(m.page[0]<=m.page[1],JSON.stringify(m));for(const c of m.cards){assert.ok(c.width[0]<=c.width[1],JSON.stringify(m));assert.ok(c.buttons,JSON.stringify(m));}}
 }finally{await browser.close();}
});

test('consecutive claims in the same conversation and Baku day are grouped',()=>{
 const rows=Array.from({length:15},(_,i)=>({action:'support.claim',thread:'synthetic',actor_login:'test',created_at:new Date(Date.parse('2026-12-22T11:59:00+04:00')-i*60000).toISOString()}));
 assert.equal(groupOwnerEvents(rows).length,1);
 assert.equal(groupOwnerEvents(rows)[0].count,15);
});
