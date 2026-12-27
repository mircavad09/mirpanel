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
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {createHmac} from 'node:crypto';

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
 assert.equal(agreements.az.version,1);
 assert.equal(agreements.az.hash,'a558005e8f2dd706b31c3895506db9eb938c6cf17318fd2d2e8033dabbfdf172');
 assert.equal(agreements.en.hash,'42b21a16f02d7cf78e76e53e90b0271301a4337e1d7985dee18c4d4b16755a0b');
});

// Everything below is synthetic: made-up colours, made-up coordinates, a made-up name.
const privateFields={IFD0:{Copyright:'Synthetic Person'},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'10/1 20/1 30/1',GPSLongitudeRef:'E',GPSLongitude:'11/1 21/1 31/1'}};
const xmp='<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="Synthetic Person"/></rdf:RDF></x:xmpmeta>';
const segment=(marker,body)=>{const head=Buffer.from([255,marker,0,0]);head.writeUInt16BE(body.length+2,2);return Buffer.concat([head,body]);};
const afterStart=(jpeg,...parts)=>Buffer.concat([jpeg.subarray(0,2),...parts,jpeg.subarray(2)]);
const caption=Buffer.from('Synthetic Person');
const iptc=segment(0xed,Buffer.concat([Buffer.from('Photoshop 3.0\0'),Buffer.from('8BIM'),Buffer.from([4,4,0,0,0,0,0,5+caption.length]),
 Buffer.from([0x1c,2,120,0,caption.length]),caption,Buffer.alloc((5+caption.length)%2)]));
const exifSegment=await (async()=>{
 const jpeg=await picture().withExif(privateFields).jpeg().toBuffer(),at=jpeg.indexOf(Buffer.from([255,0xe1]));
 return jpeg.subarray(at,at+2+jpeg.readUInt16BE(at+2));
})();
async function assertPrivate(image){
 const meta=await sharp(image).metadata();
 assert.equal(meta.format,'webp');
 for(const kind of ['exif','xmp','iptc','orientation'])assert.equal(meta[kind],undefined,kind);
 for(const mark of ['Synthetic Person','EXIF','Exif','XMP ','xmpmeta','8BIM','Photoshop'])assert.equal(image.indexOf(mark),-1,mark);
 return meta;
}

test('VQ-1: private metadata is removed instead of refusing the photo, for JPG, PNG and WEBP',async()=>{
 for(const format of ['jpeg','png','webp']){
  let bytes=await picture().withExif(privateFields).withXmp(xmp)[format]().toBuffer();
  if(format==='jpeg')bytes=afterStart(bytes,iptc);
  const before=await sharp(bytes).metadata();
  assert(before.exif&&before.xmp,'the '+format+' fixture must really carry metadata');
  if(format==='jpeg')assert(before.iptc);
  const meta=await assertPrivate(await identityPhoto(bytes,'image/'+format));
  assert.deepEqual([meta.width,meta.height],[96,48]);
 }
});

test('VQ-1: EXIF orientation is applied to the pixels before metadata is dropped',async()=>{
 // Upright picture: red on top, blue at the bottom. The stored pixels are turned as a phone sensor writes them.
 const upright=await sharp({create:{width:60,height:100,channels:3,background:'#0000ff'}})
  .composite([{input:{create:{width:60,height:50,channels:3,background:'#ff0000'}},left:0,top:0}]).png().toBuffer();
 for(const [orientation,turn] of [[1,0],[3,180],[6,270],[8,90]])for(const format of ['jpeg','png','webp']){
  const bytes=await sharp(await sharp(upright).rotate(turn).png().toBuffer()).withMetadata({orientation})[format]({quality:95}).toBuffer();
  assert.equal((await sharp(bytes).metadata()).orientation,orientation);
  const image=await identityPhoto(bytes,'image/'+format);
  const meta=await assertPrivate(image);
  assert.deepEqual([meta.width,meta.height],[60,100],format+' '+orientation);
  const {data,info}=await sharp(image).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const at=(x,y)=>[...data.subarray((y*info.width+x)*info.channels,(y*info.width+x)*info.channels+3)];
  for(const x of [5,55]){
   const top=at(x,8),bottom=at(x,92);
   assert(top[0]>200&&top[2]<60,format+' '+orientation+' top '+top);
   assert(bottom[2]>200&&bottom[0]<60,format+' '+orientation+' bottom '+bottom);
  }
 }
});

test('VQ-1: wrong type, broken, animated and oversized direct requests are still refused',async()=>{
 const frames=Buffer.concat([Buffer.alloc(40*40*3,40),Buffer.alloc(40*40*3,200)]);
 const animated=await sharp(frames,{raw:{width:40,height:80,channels:3,pageHeight:40}}).webp({loop:0,delay:[100,100]}).toBuffer();
 assert.equal((await sharp(animated).metadata()).pages,2);
 // Animated PNG: an acTL chunk in front of the picture data.
 const {crc32}=await import('node:zlib');
 const body=Buffer.concat([Buffer.from('acTL'),Buffer.from([0,0,0,2,0,0,0,0])]),control=Buffer.alloc(20);
 control.writeUInt32BE(8,0);body.copy(control,4);control.writeUInt32BE(crc32(body),16);
 const apng=Buffer.concat([png.subarray(0,33),control,png.subarray(33)]);
 const jpeg=await picture().jpeg().toBuffer();
 const noise=await sharp({create:{width:400,height:400,channels:3,background:'#888',noise:{type:'gaussian',mean:128,sigma:60}}}).jpeg().toBuffer();
 const large=await sharp({create:{width:2001,height:20,channels:3,background:'#888'}}).withExif(privateFields).jpeg().toBuffer();
 const pixels=await sharp({create:{width:2100,height:2100,channels:3,background:'#888'}}).jpeg().toBuffer();
 for(const [name,bytes,type,code] of [
  ['type mismatch',jpeg,'image/png','IDENTITY_FORMAT'],['svg',Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),'image/svg+xml','IDENTITY_FORMAT'],
  ['html',Buffer.from('<html></html>'),'image/jpeg','IDENTITY_FORMAT'],['broken',noise.subarray(0,Math.floor(noise.length/2)),'image/jpeg','IDENTITY_FORMAT'],
  ['animated webp',animated,'image/webp','IDENTITY_FORMAT'],['animated png',apng,'image/png','IDENTITY_FORMAT'],
  ['2001 px',large,'image/jpeg','IDENTITY_DIMENSIONS'],['pixel limit',pixels,'image/jpeg','IDENTITY_FORMAT'],
  ['8 MB',Buffer.concat([jpeg,Buffer.alloc(8*1024*1024)]),'image/jpeg','IDENTITY_SIZE']
 ])await assert.rejects(identityPhoto(bytes,type),{code},name);
});

test('VQ-1: a phone whose canvas writes EXIF sends its ID through the real server; retry keeps one document; ✕ and camera badge stay in place',{timeout:110000},async()=>{
 const shots=process.env.MIRPANEL_IDENTITY_SCREENSHOTS;
 if(shots)await mkdir(shots,{recursive:true});
 const noisy=await sharp({create:{width:3000,height:2250,channels:3,background:'#888',noise:{type:'gaussian',mean:128,sigma:70}}})
  .withMetadata({orientation:6}).jpeg({quality:100,chromaSubsampling:'4:4:4'}).toBuffer();
 const original=afterStart(noisy,iptc);
 assert(original.length>8*1024*1024&&original.length<30*1024*1024,'original is '+original.length);
 const portrait=await sharp({create:{width:200,height:200,channels:3,background:'#3b82f6'}})
  .composite([{input:{create:{width:90,height:90,channels:3,background:'#fde68a'}},left:55,top:40}]).png().toBuffer();
 const f=await shopFixture(),secret='only a synthetic test signing key',sign=value=>createHmac('sha256',secret).update(value);
 const store=createTeamStore(async()=>f.pool),v2=createTeamV2(async()=>f.pool),identity=createTeamIdentity({getPool:async()=>f.pool,secret:randomBytes(32).toString('base64')});
 const failures=new Map(),uploads=[],assets=/^[\w-]+\.(?:js|css)$/;
 const folder=await mkdtemp(join(tmpdir(),'vq1-')),originalFile=join(folder,'synthetic.jpg'),tooLargeFile=join(folder,'too-large.jpg');
 let server;
 try{
  await writeFile(originalFile,original);await writeFile(tooLargeFile,Buffer.concat([original,Buffer.alloc(30*1024*1024+1-original.length)]));
  await store.ready();await v2.ready();await identity.ready();
  const serve=(res,name)=>{void readFile('mirpanel-admin/public/'+name).then(body=>{res.writeHead(200,{'Content-Type':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);},()=>{res.writeHead(404);res.end();});return true;};
  const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  const readRawBody=async(req,limit)=>{let size=0;const parts=[];for await(const part of req){size+=part.length;if(size>limit)throw Object.assign(Error('too large'),{status:413});parts.push(part);}return Buffer.concat(parts);};
  const routes=createTeamHttp({serve,store,v2,identity,secret,secure:false,readRawBody,sameOrigin:()=>true,safeEqual:(a,b)=>!!a&&a===b,
   getOrder:async()=>null,isOwnerSession:async req=>/fixture_owner=1/.test(req.headers.cookie??''),ownerMutation:()=>true,json});
  server=createServer(async(req,res)=>{
   const path=new URL(req.url,'http://fixture').pathname;
   try{
    if(path==='/panel')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}),res.end(`<!doctype html><meta charset=utf-8>
     <meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel=stylesheet href="/admin.css"><link rel=stylesheet href="/team-v2.css"><link rel=stylesheet href="/admin-mobile-v2.css">
     <main class=main></main><script src="/api/team/shell.js"></script><script src="/team-i18n.js"></script><script src="/team-v2.js" defer></script><script src="/admin-mobile-v2.js" defer></script>`);
    if(path==='/api/team/settings')return json(res,200,{status:'online',second_currency:'none',products:['Netflix'],notify_order:true,sound_order:true});
    if(path==='/api/team/chat/lang')return json(res,200,{lang:'az'});
    if(path==='/api/team/identity/upload'){
     // The worst failure: the document is stored, but the answer never reaches the phone.
     const key=req.headers['x-identity-request'];uploads.push(key);
     if(!failures.has(key)){failures.set(key,true);const end=res.end.bind(res);let status;res.writeHead=code=>{status=code;return res;};
      res.end=()=>{assert.equal(status,200,'the server must accept the photo');delete res.writeHead;res.end=end;json(res,503,{code:'IDENTITY_UNAVAILABLE'});};}
    }
    if(await routes.handle(req,res,path))return;
    if(assets.test(path.slice(1)))return serve(res,path.slice(1));
    json(res,404,{});
   }catch(error){if(!res.headersSent)json(res,500,{});else res.end();}
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const base='http://127.0.0.1:'+server.address().port;
  await Promise.all([chromium,webkit].map(async engine=>{
   const name=engine===chromium?'chromium':'webkit';
   const browser=await engine.launch(process.platform==='win32'&&engine===chromium?{channel:'chrome'}:{});
   try{
    for(const width of [390,1280]){
     const role=width===390?'staff':'seller',en=role==='seller',label=name+' '+width;
     const member={id:f.id(),login:'fixture-'+name+'-'+width,role};
     await f.pool.query("insert into team_accounts(id,login,password_hash,role) values($1,$2,'fixture',$3)",[member.id,member.login,role]);
     const row=await v2.profile(member);assert(row);
     await v2.saveAvatar(member,portrait);
     const latest=(await identity.self(member)).latest;await identity.accept(member,latest);
     const payload=Buffer.from(JSON.stringify({id:member.id,r:role,v:1,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
     const context=await browser.newContext({viewport:{width,height:width===390?844:900}});
     await context.addCookies([{name:'mirpanel_team',value:payload+'.'+sign('team-session:'+payload).digest('base64url'),url:base}]);
     const page=await context.newPage(),errors=[];page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
     // What iPhone Safari does: the canvas result carries its own small EXIF block.
     // At the highest quality it is also made too heavy, so the page has to lower the quality.
     await page.addInitScript(exif=>{
      const original=HTMLCanvasElement.prototype.toBlob,block=Uint8Array.from(atob(exif),c=>c.charCodeAt(0));window.qualities=[];
      HTMLCanvasElement.prototype.toBlob=function(done,type,quality){
       return original.call(this,async blob=>{
        const bytes=new Uint8Array(await blob.arrayBuffer());window.qualities.push(quality);
        done(new Blob([bytes.slice(0,2),block,bytes.slice(2),new Uint8Array(quality>.9?8*1024*1024:0)],{type:blob.type}));
       },type,quality);
      };
     },exifSegment.toString('base64'));
     await page.goto(base+'/panel#team-settings');
     const settings=page.locator('.teamSettingsModal'),input=settings.locator('.teamIdentityFront ~ input[type=file]');
     await input.waitFor({state:'attached'});await settings.locator('.teamAvatarLarge img').waitFor();
     await page.waitForTimeout(150);
     if(shots&&engine===chromium){
      await page.screenshot({path:join(shots,'vq1-'+width+'.png')});
      await page.setViewportSize({width,height:600});await settings.evaluate(el=>{el.scrollTop=150;});await page.waitForTimeout(80);
      await page.screenshot({path:join(shots,'vq1-'+width+'-scrolled.png')});
      await settings.evaluate(el=>{el.scrollTop=0;});
     }

     const badge=await settings.locator('.teamSettingsPhotoLink').evaluate(button=>{
      const clear=node=>/^rgba\(.*, 0\)$|^transparent$/.test(getComputedStyle(node).backgroundColor);
      const mark=(clear(button)?button.querySelector('svg'):button).getBoundingClientRect(),photo=button.parentElement.querySelector('.teamAvatarLarge').getBoundingClientRect();
      const over=Math.max(0,Math.min(mark.right,photo.right)-Math.max(mark.left,photo.left))*Math.max(0,Math.min(mark.bottom,photo.bottom)-Math.max(mark.top,photo.top));
      const tap=button.getBoundingClientRect();
      return {width:mark.width,height:mark.height,share:over/(photo.width*photo.height),corner:mark.left>photo.left+photo.width/2&&mark.top>photo.top+photo.height/2,tap:Math.min(tap.width,tap.height)};
     });
     assert(badge.share<=.25,label+' badge covers '+badge.share);assert(badge.corner);
     for(const side of [badge.width,badge.height])assert(side>=20&&side<=22,label+' badge is '+side);
     assert(badge.tap>=44,'the whole photo stays tappable');

     await page.setViewportSize({width,height:460});
     // The phone layout follows the new height a moment later.
     await page.waitForFunction(()=>{const el=document.querySelector('.teamSettingsModal');return el.clientHeight<=460&&el.scrollHeight-el.clientHeight>60;});
     const scrollRange=await settings.evaluate(el=>el.scrollHeight-el.clientHeight);assert(scrollRange>60,label+' must scroll');
     for(const part of [0,.25,.5,.75,1]){
      const found=await settings.evaluate((el,top)=>{
       el.scrollTop=top;
       const header=el.querySelector('.teamSettingsHeader'),box=header.getBoundingClientRect(),frame=el.getBoundingClientRect();
       const crosses=[...el.querySelectorAll('button')].filter(b=>(b.closest('.teamSettingsHeader')||b.classList.contains('mpMobileDialogClose'))&&b.getClientRects().length);
       const close=crosses[0].getBoundingClientRect(),cards=[...el.querySelectorAll('.teamSettingsCard')].map(card=>card.getBoundingClientRect());
       const points=[];for(let x=box.left+13;x<box.right-12;x+=12)for(let y=box.top+1;y<box.bottom;y+=6)points.push(document.elementFromPoint(x,y));
       return {crosses:crosses.length,pinned:Math.abs(box.top-frame.top)<=2,opaque:/^rgb\(/.test(getComputedStyle(header).backgroundColor),
        inside:close.top>=box.top&&close.bottom<=box.bottom&&close.right<=box.right,hidden:points.every(node=>node&&header.contains(node)),
        wide:cards.every(card=>card.left>=box.left-.5&&card.right<=box.right+.5),title:header.querySelector('h2').textContent};
      },scrollRange*part);
      assert.deepEqual(found,{crosses:1,pinned:true,opaque:true,inside:true,hidden:true,wide:true,title:en?'Settings':'Tənzimləmələr'},label+' scroll '+part);
     }
     await page.setViewportSize({width,height:width===390?844:900});

     await settings.getByRole('button',{name:en?'Read':'Oxu',exact:true}).click();
     const agreement=page.locator('.teamAgreementDialog');await agreement.waitFor();await page.waitForTimeout(80);
     assert.equal(await agreement.locator('.mpMobileDialogClose:visible').count(),0,label+' one ✕ in the agreement');
     await agreement.locator('header button').click();await agreement.waitFor({state:'detached'});

     const message=settings.locator('p.teamIdentityError[role=status]');
     await input.setInputFiles(tooLargeFile);
     await message.getByText(en?'Choose a photo up to 30 MB.':'Şəkil 30 MB-dan kiçik olmalıdır.',{exact:true}).waitFor();
     await input.setInputFiles(originalFile);
     const submit=settings.getByRole('button',{name:en?'Send for review':'Yoxlamaya göndər'});
     const chosen=settings.getByAltText(en?'Photo selected':'Şəkil seçildi');await chosen.waitFor();
     const qualities=await page.evaluate(()=>window.qualities);
     assert(qualities.length===2&&qualities[1]<qualities[0],label+' '+qualities);
     const before=uploads.length?new Set(uploads):new Set();
     await submit.evaluate(button=>{button.click();button.click();});
     await message.getByText(en?/temporarily unavailable/:/əlçatan deyil/).waitFor();
     assert.equal(await chosen.count(),1,label+' keeps the photo');
     assert.equal(await settings.locator('.teamIdentityAgreement.is-accepted').count(),1,label+' keeps the agreement');
     assert.equal(await submit.isEnabled(),true);
     await submit.click();
     await settings.locator('.teamIdentityState.is-pending').waitFor();
     assert.equal(await settings.locator('.teamIdentityState').textContent(),en?'In review':'Yoxlanılır');
     assert.doesNotMatch(await settings.innerText(),/EXIF|metadata/i);
     const {rows:documents}=await f.pool.query('select id,request_id,state from team_identity_documents where account_id=$1',[member.id]);
     assert.equal(documents.length,1,label+' one document');assert.equal(documents[0].state,'pending');
     assert.equal(uploads.filter(key=>key===documents[0].request_id).length,2,label+' failed try and repeat share one key');
     assert(!before.has(documents[0].request_id));
     const listed=await (await fetch(base+'/api/admin/team/identity',{headers:{cookie:'fixture_owner=1'}})).json();
     assert.equal(listed.rows.find(item=>item.id===member.id).document.state,'pending');
     const meta=await assertPrivate(await identity.reveal({role:'owner',login:'owner'},documents[0].id));
     assert.deepEqual([meta.width,meta.height],[1500,2000],label+' portrait photo stays upright');
     assert.deepEqual(errors,[]);
     await context.close();
    }
   }finally{await browser.close();}
  }));
 }finally{server?.closeAllConnections();server?.close();await f.close();await rm(folder,{recursive:true,force:true});}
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
