// PF-1: editing the profile, "Haqqınızda", ready covers and the reminder choice on the real server.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile,addCustomer} from './pf1-site.mjs';

test('profile fields, private text and covers',{timeout:110000},async()=>{
 const site=await openProfile(),{pool}=site,O=site.front.origin;
 try{
  const c=await site.context();
  const post=async(path,data,who=c)=>{const r=await who.request.post(O+path,{headers:{origin:O},data});return {status:r.status(),data:await r.json().catch(()=>null)};};
  const row=async()=>(await pool.query('select * from mirpanel_community.community_profiles where user_id=$1',['p1'])).rows[0];
  const state=async()=>(await (await c.request.get(O+'/api/community/state')).json()).profile;
  const save=(fields,name='Nümunə Müştəri')=>post('/api/community/profile',{name,...fields});
  await state();await pool.query("update mirpanel_community.community_profiles set whatsapp='+994551112233' where user_id='p1'");

  for(const phone of ['0501234567','501234567','+994501234567','050 123 45 67']){const r=await save({phone});assert.equal(r.status,200,phone+' '+JSON.stringify(r.data));assert.equal((await row()).phone,'+994501234567',phone);}
  assert.equal((await save({phone:'+905321234567'})).status,200);assert.equal((await state()).phone,'+905321234567');
  assert.equal((await save({phone:'12'})).status,400);assert.equal((await row()).phone,'+905321234567');
  assert.equal((await save({socialLinks:{instagram:'instagram.com/numune',facebook:'https://www.facebook.com/numune',tiktok:'tiktok.com/@numune'}})).status,200);
  assert.deepEqual((await row()).social_links,{instagram:'https://instagram.com/numune',facebook:'https://www.facebook.com/numune',tiktok:'https://tiktok.com/@numune'});
  for(const bad of ['example.com/numune','http://instagram.com/numune','https://instagram.com.example.com/x','javascript:alert(1)'])assert.equal((await save({socialLinks:{instagram:bad}})).status,400,bad);

  const html='<img src=x onerror="window.hacked=1"><b>Salam</b>';
  assert.equal((await save({about:'ə'.repeat(300)})).status,200);assert.equal([...(await state()).about].length,300);
  assert.equal((await save({about:'ə'.repeat(301)})).status,400);assert.equal([...(await state()).about].length,300);
  assert.equal((await save({about:html})).status,200);
  assert.equal((await save({phone:'0501234567'},'Yeni Ad')).status,200,'a page that does not know the field');
  assert.equal((await state()).about,html);assert.equal((await row()).whatsapp,'+994551112233');
  const page=await c.newPage();await page.goto(O+'/profil');
  const about=page.locator('.account-tab-content textarea');await page.locator('.mpa-list').first().waitFor();assert.equal(await about.isVisible(),false,'the form waits for the one edit button');await page.getByRole('button',{name:'Redaktə et'}).click();await about.waitFor();assert.equal(await about.inputValue(),html);
  assert.equal(await page.evaluate(()=>window.hacked),undefined);assert.equal(await page.getByText('WhatsApp').count(),0);
  assert.equal(await page.locator('.account-tab-content input[type=tel]').inputValue(),'50 123 45 67');
  await addCustomer(pool,{id:'p2',email:'basqa@example.com',password:'Test-Pass-123',name:'Başqa Müştəri'});
  const other=await site.context({},{email:'basqa@example.com',password:'Test-Pass-123'});
  for(const path of ['/api/community/state','/api/community/account-overview'])assert(!(await (await other.request.get(O+path)).text()).includes('Salam'),path);

  assert.equal((await state()).coverPreset,null);assert.equal((await state()).coverUrl,null);
  for(const preset of ['gold','blue','red','site']){assert.equal((await post('/api/community/profile-cover',{preset})).status,200);const now=await state();assert.equal(now.coverPreset,preset);assert.equal(now.coverUrl,null,'a ready cover never becomes a media address');}
  assert.equal((await post('/api/community/profile-cover',{preset:'../x'})).status,400);
  const image=await page.screenshot({clip:{x:0,y:0,width:900,height:300}});
  const uploaded=await c.request.post(O+'/api/community/profile-media?kind=cover',{headers:{origin:O,'Content-Type':'application/octet-stream'},data:image});assert.equal(uploaded.status(),200,await uploaded.text());
  const own=await state();assert.equal(own.coverPreset,null);assert.match(own.coverUrl,/^\/api\/community\/media\/[a-f0-9-]{36}\.webp$/);
  assert.equal((await c.request.get(O+own.coverUrl)).status(),200);assert((await other.request.get(O+own.coverUrl)).status()>=400,'another customer cannot open it');
  assert.equal((await post('/api/community/profile-cover',{preset:'blue'})).status,200);assert.equal((await state()).coverUrl,null);
  assert.equal((await row()).cover_path,own.coverUrl.split('/').at(-1),'the uploaded photo is kept');

  const choice=async()=>(await (await c.request.get(O+'/api/community/account-overview')).json()).settings.subscriptionReminders;
  assert.equal(await choice(),true);assert.equal((await post('/api/community/subscription-reminders',{enabled:false})).status,200);assert.equal(await choice(),false);
  assert.equal((await post('/api/community/subscription-reminders',{enabled:'x'})).status,400);assert.equal(await choice(),false);
  assert.deepEqual(site.errors.filter(e=>!/ 40\d |status of 40/.test(e)),[]);
 }finally{await site.close();}
});
