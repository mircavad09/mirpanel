import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
const {chromium,webkit}=await import(process.env.MIRPANEL_PLAYWRIGHT||'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const out='outputs/staff-profile-scope';mkdirSync(out,{recursive:true});
const live=process.argv.includes('--live-assets');
const base=live?'https://mirpanel-frankfurt.onrender.com':'https://mirpanel.test';
const tagged='staff-profile-scope-1';
const entry='/admin-wallet-users.js?v='+tagged;
if(live){
 for(const file of ['admin-wallet-users.js','admin-staff-support.js']){
  const r=await fetch(base+'/'+file+'?v='+tagged);assert.equal(r.status,200);
  assert.equal((await r.text()).replaceAll('\r\n','\n'),readFileSync('mirpanel-admin/public/'+file,'utf8').replaceAll('\r\n','\n'));
 }
}
for(const [engine,width] of [[chromium,1440],[webkit,390]]){
 const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:940},isMobile:width===390});
  page.setDefaultTimeout(9000);
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(url.origin!==base)return route.abort();
   if(p==='/fixture')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/admin.css"><body style="margin:12px"><main id="fixture"></main><script type="module">
    import {mountUsers} from "${entry}";
    const ordinary={id:'customer',name:'Müştəri ••••',orderCount:0},staff={id:'staff',name:'Dəstək hesabı ••••',orderCount:0};
    let role={enabled:true,workspace:{users:true,orders:false,support:true,topups:false,preview:false}};
    window.writes=[];
    await mountUsers({root:document.querySelector('main'),alive:()=>true,call:async(path,body)=>{
     if(path.startsWith('/users?'))return {users:[ordinary,staff],total:2};
     if(path.startsWith('/users/'))return {user:path.endsWith('staff')?staff:ordinary,profile:{},orders:[],totalCents:0};
     if(path.startsWith('/wallet?'))return {cents:0,items:[]};
     if(path==='/staff-role'){window.writes.push(body);role=body;return role;}
     if(path.startsWith('/staff-role?'))return path.endsWith('staff')?role:{enabled:false,workspace:{support:true}};
     if(path==='/staff-policy')return {plans:[],history:[]};
     throw Error('Unexpected test request: '+path);
    }});
    </script>`});
   if(!/^\/(?:[a-z0-9.-]+|community-assets\/[a-z0-9.-]+)\.(?:m?js|css)$/.test(p))return route.fulfill({status:404,body:''});
   if(live)return route.continue();
   const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.split('/').at(-1):p.startsWith('/admin')?'mirpanel-admin/public'+p:p.slice(1);
   try{return route.fulfill({contentType:p.endsWith('.css')?'text/css':'text/javascript; charset=utf-8',body:readFileSync(file)});}
   catch{return route.fulfill({status:404,body:''});}
  });
  await page.goto(base+'/fixture');
  await page.getByText('Dəstək işçisi dəvət et',{exact:true}).waitFor();
  const profile=page.locator('.wu-detail-head').locator('..');
  const open=async name=>{
   await page.locator('.wu-identity').filter({hasText:name}).click();
   await page.getByRole('heading',{name,exact:true}).waitFor();
   await page.getByRole('button',{name:'Balansı idarə et'}).waitFor();
  };
  const noStaff=async()=>{
   assert.equal(await profile.locator('fieldset').count(),0);
   assert.equal(await profile.getByText('İşçi icazələrini saxla',{exact:true}).count(),0);
   assert.equal(await profile.getByText('Dəstək işçisi girişi',{exact:true}).count(),0);
   assert.equal(await profile.getByText(/İcazələr müstəqildir/).count(),0);
   assert.deepEqual(await page.locator('[data-user-tab]').allTextContents(),['Balans','Xüsusi qiymətlər','Statistika','Referallar','Digər','Sifarişlər']);
  };
  await open('Müştəri ••••');await noStaff();
  const policies=page.getByText('Məhsul/paket üzrə əvəzləmə qaydaları və tarixçə',{exact:true});
  await policies.click();await page.getByText('Son əvəzləmələr və admin baxışı').waitFor();await policies.click();
  await profile.screenshot({path:out+'/customer-'+width+'.png'});
  await page.getByRole('button',{name:'← Geri'}).click();
  await open('Dəstək hesabı ••••');
  const save=page.getByRole('button',{name:'İşçi icazələrini saxla'});
  await save.waitFor();
  assert.equal(await page.getByRole('link',{name:'Dəstək işçisi girişi'}).getAttribute('href'),'https://mirpanel.com/destek-isci');
  assert.equal(await profile.getByRole('checkbox',{name:'İstifadəçilər',exact:true}).isChecked(),true);
  await profile.getByRole('checkbox',{name:'Sifarişlər',exact:true}).check();
  await save.click();await page.getByText('İşçi icazələri saxlanıldı.').waitFor();
  assert.deepEqual((await page.evaluate(()=>window.writes[0])).workspace,{users:true,orders:true,support:true,topups:false,preview:false});
  await profile.screenshot({path:out+'/staff-'+width+'.png'});
  await profile.getByRole('checkbox',{name:'İşçi hesabının panelə girişi'}).uncheck();
  await save.click();await save.waitFor({state:'detached'});await noStaff();
  assert.equal((await page.evaluate(()=>window.writes[1])).enabled,false);
  await policies.waitFor();
  console.log('PASS '+engine.name()+' '+width+': customer, staff permission edit/revocation, invite, tabs, replacement history');
 }finally{await browser.close();}
}
