// PF-1: the customer view of the administrator and of support workers is read-only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openProfile,startView,addOrder,addTopup,bakuDay,day} from './pf1-site.mjs';
import {extractAdminState} from '../../mirpanel-admin/core.mjs';

const catalog=extractAdminState(readFileSync('app.js','utf8'));
const seed=async f=>{
 const item=(productId,title)=>{const plan=catalog.products.find(p=>p.id===productId).plans[0];return {productId,title,planName:plan.label||'1 ay',sourcePlanKey:plan.id==null?'0':String(plan.id),unitCents:310};},o={};
 o.gone=await addOrder(f,'p1',{at:day(-60),expiresOn:bakuDay(-3),items:[item('canva','Bitmiş sınaq')]});
 o.live=await addOrder(f,'p1',{at:day(-5),expiresOn:bakuDay(25),items:[item('youtube','Davam edən sınaq')]});
 o.last=await addOrder(f,'p1',{at:day(-1),items:[item('capcut','Son sınaq')]});
 o.topup=await addTopup(f,'p1',{cents:700,at:day(-4)});for(let n=0;n<3;n++)await addTopup(f,'p1',{cents:900+n,at:day(-2)});
 return o;
};
test('administrator and support view: six sections, nothing can be changed',{timeout:110000},async()=>{
 const site=await openProfile({seed}),o=site.data;
 try{for(const staff of [false,true]){
  const view=await startView(site,{staff,catalog:async()=>catalog}),c=await site.browser.newContext({viewport:{width:1280,height:900}});
  try{
   await c.route('**/*',r=>new URL(r.request().url()).origin===view.origin?r.continue():r.abort());const page=await c.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   for(const [tab,ready] of Object.entries({profilim:'.mpa-sts',sifarislerim:'[data-order-id]',kodlarim:staff?'.mpa-emp':'.codes-card',abuneliklerim:'.subs-card',odenislerim:'.mpa-pay',xerclerim:'.ex-metric'})){
    await page.goto(view.url+'?tab='+tab);await page.locator(ready).first().waitFor();
    assert.equal(await page.getByRole('button',{name:'Çıxış',exact:true}).filter({visible:true}).count(),0);assert.equal(await page.locator('.mpa-settings,[role=switch],input[type=file]:not([disabled])').count(),0,tab);
    if(tab==='profilim'){for(const name of ['Üzlüyü dəyiş','Profil şəklini dəyiş','Redaktə et']){await page.getByRole('button',{name}).first().click({force:true});await page.locator('.customer-view-notice').filter({visible:true}).waitFor();assert.equal(await page.locator('dialog[open]').count(),0);}const about=page.locator('.account-tab-content textarea');if(staff)assert.equal(await about.count(),0,'support never sees this text');else assert.equal(await about.evaluate(n=>n.readOnly),true);}
    if(staff)assert(!/Numune-Sifre|hesab\d+@example/.test(await page.content()),'delivered accounts stay private');
   }
   assert.deepEqual(errors,[]);assert(!view.calls.some(x=>x.startsWith('POST /api/community/')&&!x.includes('/start')&&!x.includes('customer-view')),view.calls.join());
   const before=(await site.pool.query("select md5(string_agg(p::text,'')) h from mirpanel_community.community_profiles p")).rows[0].h;
   for(const [path,data] of [['/api/community/profile',{name:'Dəyişmə'}],['/api/community/profile-cover',{preset:'red'}],['/api/community/subscription-reminders',{enabled:false}],['/api/community/purchase-privacy',{anonymous:true}],['/api/community/profile-push/enable',{}],['/api/auth/password-code/send',{}],['/api/auth/password-code/verify',{code:'111111',password:'Yeni-Sifre-1'}],['/api/community/marketing-preferences',{subscribed:true}]])assert.equal((await view.api(path,data)).status,403,path);
   for(const path of ['/api/community/profile-push/config','/api/auth/get-session',...(staff?['/api/payments/my-orders/codes/'+o.last.deliveries[0],'/api/payments/my-orders/'+o.last.id+'/inputs']:[])])assert.equal((await view.api(path)).status,403,path);
   assert.equal((await site.pool.query("select md5(string_agg(p::text,'')) h from mirpanel_community.community_profiles p")).rows[0].h,before);
   if((await site.pool.query("select to_regclass('mirpanel_community.customer_profile_settings') t")).rows[0].t)assert.equal((await site.pool.query('select 1 from mirpanel_community.customer_profile_settings')).rowCount,0);assert.equal((await site.pool.query("select 1 from mirpanel_community.verification where id like '%password%'")).rowCount,0,'no code is made');
   if(staff){const text=await (await view.api('/api/community/state')).text();assert(!text.includes('about'));}
  }finally{await c.close();await view.close();}
 }}finally{await site.close();}
});
