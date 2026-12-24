import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {identityCipher,identityPhoto,agreements,createTeamIdentity} from '../../mirpanel-admin/team/team-identity.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../../mirpanel-admin/team/team-v2.mjs';
import {createTeamHttp} from '../../mirpanel-admin/team/team-http.mjs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {chromium,webkit} from 'playwright';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';

const sharp=createRequire(import.meta.url)('../../receipt-worker/node_modules/sharp');
const picture=()=>sharp({create:{width:96,height:48,channels:3,background:'#808080'}});
const png=await picture().png().toBuffer();
test('identity documents bind ciphertext to both IDs, fail closed without key and accept only safe images',async()=>{
 const account=randomUUID(),document=randomUUID(),cipher=identityCipher(randomBytes(32).toString('base64'));
 const image=await identityPhoto(png,'image/png');
 const sealed=cipher.seal(image,account,document);
 assert.notDeepEqual(sealed,cipher.seal(image,account,document));
 assert.equal(sealed.indexOf(image),-1);
 assert.deepEqual(cipher.open(sealed,account,document),image);
 assert.throws(()=>cipher.open(sealed,randomUUID(),document));
 assert.throws(()=>cipher.open(sealed,account,randomUUID()));
 assert.equal(identityCipher(''),null);
 for(const [bytes,type] of [[Buffer.from('<svg/>'),'image/png'],[Buffer.from('<html/>'),'image/jpeg'],[png,'image/webp'],[Buffer.alloc(8*1024*1024+1),'image/png']])
  await assert.rejects(identityPhoto(bytes,type),error=>error.status===400||error.status===413);
 const exif=await picture().withExif({IFD0:{Copyright:'Synthetic'}}).jpeg().toBuffer();
 await assert.rejects(identityPhoto(exif,'image/jpeg'),{code:'IDENTITY_METADATA'});
 assert.equal(agreements.az.version,1);
 assert.equal(agreements.az.hash,'a558005e8f2dd706b31c3895506db9eb938c6cf17318fd2d2e8033dabbfdf172');
 assert.equal(agreements.en.hash,'42b21a16f02d7cf78e76e53e90b0271301a4337e1d7985dee18c4d4b16755a0b');
});

test('Chromium and WebKit settings: scroll gate, Escape, seller English, upload and 30-second owner view',{timeout:90000},async()=>{
 const shots=process.env.MIRPANEL_IDENTITY_SCREENSHOTS;
 if(shots)await mkdir(shots,{recursive:true});
 const assetNames=new Set(['team-settings-page.js','team-settings-page.css','team-identity-ui.js','team-i18n.js']);
 const documentId=randomUUID(),member=randomUUID();
 const verified={id:documentId,state:'verified',reviewed_at:'2026-12-24T11:20:00Z',submitted_at:'2026-12-24T11:10:00Z'};
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch(process.platform==='win32'&&engine===chromium?{channel:'chrome'}:{});
  try{
   for(const width of [390,1280])for(const role of ['staff','seller','owner']){
    const page=await browser.newPage({viewport:{width,height:width===390?844:900}});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const en=role==='seller',owner=role==='owner',latest=agreements[en?'en':'az'];
    const data={document:en?{...verified,state:'rejected',rejection:'unclear'}:null,agreement:en?{...latest,accepted_at:verified.reviewed_at}:null,
     agreementText:en?latest:null,uploadEnabled:true,latest};
    await page.exposeBinding('fixtureApi',async(_,path,{body,raw}={})=>{
     if(path==='/api/team/chat/lang')return {lang:'az'};
     if(path==='/api/team/settings')return {status:'online',second_currency:'none',notify_order:true,sound_order:true,notify_stock:true,stock_threshold:2};
     if(path.endsWith('/accept')){data.agreement={...latest,accepted_at:verified.reviewed_at};data.agreementText=latest;return data;}
     if(path.endsWith('/upload')){assert(raw);data.document={...verified,state:'pending'};return data;}
     if(path.endsWith('/image'))return (await identityPhoto(png,'image/png')).toString('base64');
     if(owner)return {rows:[{id:member,name:'Long Synthetic Display Name '.repeat(4),role:'staff',document:verified,accepted_at:verified.reviewed_at}]};
     return data;
    });
    await page.route('https://panel.test/**',async route=>{
     const path=new URL(route.request().url()).pathname.slice(1);
     if(path&&assetNames.has(path))return route.fulfill({body:await readFile('mirpanel-admin/public/'+path),contentType:path.endsWith('.css')?'text/css':'text/javascript'});
     if(path)return route.fulfill({status:404});
     return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
      <script src="/team-i18n.js"></script><script type="module">import {openTeamSettings,profilePhotoIcon} from '/team-settings-page.js';
      window.MirpanelTeam=${owner?'null':JSON.stringify({id:member,role,login:'fixture-staff'})};
      window.openFixture=()=>openTeamSettings({tab:${JSON.stringify(owner?'id':'profile')},
       profile:async root=>{const h=document.createElement('div');h.className='teamSettingsProfileHeader';h.append(profilePhotoIcon(),'Long Synthetic Display Name '.repeat(4));root.append(h);},
       ownerSecurity:()=>document.createElement('section'),api:async(path,opts={})=>{
        const data=await window.fixtureApi(path,{...opts,raw:!!opts.raw,signal:undefined});
        if(opts.image)return new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/webp'});
        return data;
       }});openFixture();</script>`});
    });
    await page.goto('https://panel.test/');
    const settings=page.locator('.teamSettingsModal');
    await settings.waitFor();
    if(owner){
     await settings.locator('summary').click();
     if(shots&&engine===chromium)await page.screenshot({path:join(shots,'owner-'+width+'-after.png')});
     await page.clock.install();
     await settings.getByRole('button',{name:'Göstər'}).click();
     const image=settings.locator('.teamIdentityReveal');await image.waitFor();
     const url=await image.getAttribute('src');assert.match(url,/^blob:/);
     await page.clock.fastForward(30001);
     assert.equal(await image.count(),0);
     assert.equal(await page.evaluate(async url=>fetch(url).then(()=>true,()=>false),url),false);
    }else{
     await settings.getByText(en?'ID card':'Şəxsiyyət vəsiqəsi',{exact:true}).waitFor();
     if(shots&&engine===chromium)await page.screenshot({path:join(shots,role+'-'+width+'-after.png')});
     if(en){
      assert.match(await settings.innerText(),/Photo is unclear|Send again/);
      assert.match(await settings.innerText(),/24 Dec, 15:20/);
      assert.doesNotMatch(await settings.innerText(),/razılaşma|dekabr|vəsiqə|göndər/i);
     }else{
      const open=settings.getByRole('button',{name:'Oxu və qəbul et'});
      const sheet=page.locator('.teamAgreementDialog'),accept=sheet.getByRole('button',{name:'Qəbul edirəm'});
      await open.click();await sheet.waitFor();assert.equal(await accept.isDisabled(),true);
      await sheet.getByRole('button',{name:'Bağla'}).click();await open.waitFor();
      await open.click();await page.keyboard.press('Escape');await sheet.waitFor({state:'detached'});
      assert.equal(data.agreement,null);
      await open.click();await sheet.locator('.teamAgreementScroll').press('End');
      await page.waitForFunction(()=>!document.querySelector('.teamAgreementDialog footer button').disabled);
      await accept.click();await settings.getByText(/Qəbul edildi · 24 dekabr/).waitFor();
      await settings.locator('input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png});
      const submit=settings.getByRole('button',{name:'Yoxlamaya göndər'});
      await page.waitForFunction(()=>![...document.querySelectorAll('.teamSettingsModal button')].find(x=>x.textContent==='Yoxlamaya göndər').disabled);
      await submit.click();await settings.getByText('Yoxlanılır',{exact:true}).first().waitFor();
     }
    }
    assert.equal(await settings.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    assert.deepEqual(errors,[]);
    await page.close();
   }
  }finally{await browser.close();}
 }
});

test('real PostgreSQL and team HTTP protect ID bytes, keep acceptance and audit each owner view',{timeout:45000},async()=>{
 const f=await shopFixture(),staff={id:f.id(),login:'fixture-staff',role:'staff'},seller={id:f.id(),login:'fixture-seller',role:'seller'},owner={role:'owner',login:'owner'};
 try{
  const store=createTeamStore(async()=>f.pool),v2=createTeamV2(async()=>f.pool),identity=createTeamIdentity({getPool:async()=>f.pool,secret:randomBytes(32).toString('base64')});
  await store.ready();await v2.ready();await identity.ready();
  await f.pool.query("insert into team_accounts(id,login,password_hash,role) values($1,$2,'fixture',$3),($4,$5,'fixture',$6)",[staff.id,staff.login,staff.role,seller.id,seller.login,seller.role]);
  const routes=createTeamHttp({store,v2,identity,secret:'only a synthetic test signing key',secure:false,
   readRawBody:async req=>req.raw??Buffer.from(JSON.stringify(req.body??{})),sameOrigin:req=>req.sameOrigin!==false,safeEqual:(a,b)=>!!a&&a===b,
   getOrder:async()=>null,isOwnerSession:async req=>req.owner===true,ownerMutation:(req,res)=>{
    if(req.headers['x-csrf-token']==='fake-owner-csrf')return true;res.status=403;return false;
   },json:(res,status,value)=>{res.status=status;res.value=value;}});
  async function request(path,{method='GET',actor,body,cookie,csrf,headers={},raw}={}){
   const req={method,url:path,owner:actor==='owner',headers:{...headers,cookie,'x-csrf-token':csrf},body,raw};
   const gateway={headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},writeHead(code,fields){this.status=code;for(const [k,v] of Object.entries(fields))this.setHeader(k,v);},end(value){this.value=value;}};
   await routes.handle(req,gateway,path);return gateway;
  }
  async function auth(actor){
   // The production team cookie binds role and version, and is rechecked in PostgreSQL.
   const {createHmac}=await import('node:crypto'),sign=value=>createHmac('sha256','only a synthetic test signing key').update(value);
   const payload=Buffer.from(JSON.stringify({id:actor.id,r:actor.role,v:1,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
   const token=payload+'.'+sign('team-session:'+payload).digest('base64url');
   return {cookie:'mirpanel_team='+token,csrf:sign('team-csrf:'+token).digest('hex')};
  }
  const sw=await auth(staff),sl=await auth(seller),base='/api/team/identity',admin='/api/admin/team/identity';
  const own=async()=> (await request(base,sw)).value;
  const accept=await own();assert.equal(accept.latest.language,'az');
  assert.equal((await request(base,sl)).value.latest.language,'en');
  const upload=(opts=sw,id=f.id())=>request(base+'/upload',{...opts,method:'POST',raw:png,headers:{'x-identity-request':id,'content-type':'image/png'}});
  assert.equal((await upload()).value.code,'IDENTITY_ACCEPT_FIRST');
  assert.equal((await request(base+'/accept',{method:'POST',body:accept.latest,cookie:sw.cookie})).status,403);
  assert.equal((await request(base+'/accept',{...sw,method:'POST',body:{version:1,hash:accept.latest.hash,accountId:seller.id}})).status,200);
  assert.equal((await request(base,sl)).value.agreement,null);
  const idem=f.id(),results=await Promise.all([upload(sw,idem),upload(sw,idem)]);
  assert.equal(results.filter(r=>r.status===200).length,2);
  assert.equal((await upload()).status,409);
  const ownerAuth={actor:'owner',csrf:'fake-owner-csrf'};
  const current=async()=> (await request(admin,ownerAuth)).value.rows.find(row=>row.id===staff.id).document;
  const first=(await current()).id, reveal=options=>request(admin+'/image',{method:'POST',body:{documentId:first},...options});
  for(const denied of [{},sw,sl,{actor:'owner'}])assert.equal((await reveal(denied)).status,403);
  for(const principal of [{},sw,sl])assert.equal((await request(base+'/image',{...principal,method:'POST',body:{documentId:first}})).status,403);
  const listed=await request(admin,ownerAuth);
  assert.equal(listed.status,200);
  for(const payload of [listed.value,await own()])assert.doesNotMatch(JSON.stringify(payload),/cipher|image\/(?:png|webp)|bytes/);
  const image=await reveal(ownerAuth);
  assert.equal(image.headers['cache-control'],'private, no-store');assert.equal(image.headers['x-content-type-options'],'nosniff');
  assert.equal(image.value.toString('ascii',8,12),'WEBP');
  const db=(await f.pool.query("select cipher from team_identity_documents where id=$1",[first])).rows[0];
  assert.equal(db.cipher.indexOf(image.value),-1);
  await f.pool.query("create function synthetic_deny_view() returns trigger language plpgsql as $$ begin if new.action='identity.viewed' then raise exception 'synthetic audit failure'; end if; return new; end $$; create trigger synthetic_deny_view before insert on team_audit_log for each row execute function synthetic_deny_view()");
  assert.equal((await reveal(ownerAuth)).status,503);
  assert.equal((await f.pool.query("select count(*)::int n from team_audit_log where action='identity.viewed'")).rows[0].n,1);
  const review=(action,documentId=first)=>request(admin+'/review',{...ownerAuth,method:'POST',body:{accountId:staff.id,documentId,action,reason:'unclear'}});
  assert.equal((await review('reject')).status,200);
  assert.equal((await own()).document.rejection,'unclear');
  assert.equal((await f.pool.query('select cipher is null gone from team_identity_documents where id=$1',[first])).rows[0].gone,true);
  assert.equal((await upload()).status,200);
  const next=(await current()).id;
  assert.equal((await review('approve')).status,409);
  assert.equal((await review('approve',next)).status,200);
  assert.equal((await own()).document.state,'verified');
  assert.equal((await upload()).value.code,'IDENTITY_LOCKED');
  assert.equal((await review('request',next)).status,200);
  assert.equal((await own()).document,null);
  assert.equal((await review('remind')).value.already,false);
  assert.equal((await review('remind')).value.already,true);
  assert.equal((await own()).reminded,true);
  assert.equal((await upload()).status,200);
  const last=(await current()).id;
  assert.equal((await review('approve',last)).status,200);
  assert.equal((await review('remove',last)).status,200);
  assert.equal((await own()).document,null);
  assert.equal((await own()).agreement.hash,accept.latest.hash);
  await assert.rejects(createTeamIdentity({getPool:async()=>f.pool,secret:''}).upload(staff,f.id(),png,'image/png'),{code:'IDENTITY_UNAVAILABLE'});
 }finally{await f.close();}
});
