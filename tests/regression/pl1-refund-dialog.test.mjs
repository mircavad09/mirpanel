// PL-1: the refund window itself. A tiny synthetic server answers instead of the shop.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import test from 'node:test';

const files=['completed-order-refund.js','cancellation-message-form.js','refund-dialog.css','problem-stock-admin.js','problem-stock-modal.css'];
const lines=[{index:0,title:'Netflix Şəxsi',plan:'1 ay',quantity:2,remainingQuantity:2,paidCents:1198,refundedCents:0,remainingCents:1198}];
const unit=(ordinal,room,deliveryId)=>({index:0,ordinal,room,deliveryId,cancelled:false});
// The scenario is chosen by the page address; every number here is synthetic.
const page=`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href="/admin.css"><body style="background:#111"><button id=start>Aç</button>
<script type=module>
import {openCompletedRefund,openPendingCancellation} from '/completed-order-refund.js';
import {openProblemStock} from '/problem-stock-admin.js';
const kind=location.search.slice(1),lines=${JSON.stringify(lines)};
window.calls=[];window.done=0;window.gate=new Promise(r=>window.release=r);let lost=kind==='lost',paid=new Set();
const term=n=>({remainingDays:18,totalDays:30,cents:359*n});
const base={orderCode:'10021',canEditAmount:kind!=='staff',paidCents:kind==='two'?1198:599,previousRefundCents:kind==='two'?100:0,lines:kind==='two'?lines:[{...lines[0],quantity:1,paidCents:599,remainingCents:599}],
 units:kind==='two'?[${JSON.stringify(unit(0,'1','one'))},${JSON.stringify(unit(1,'3','two'))}]:[${JSON.stringify(unit(0,'3','two'))}]};
const answer=(selected,cents)=>{const n=selected.reduce((a,l)=>a+l.quantity,0),full=599*n;return {...base,selected,fullCents:full,refundCents:cents??full,term:kind==='noterm'?null:term(n),previewToken:'t'+n+'-'+(cents??full)};};
window.api=async(url,options)=>{
 const body=options?.body?JSON.parse(options.body):null;calls.push({url,body});
 if(url.includes('cancel-fulfillment'))return body?{ok:true}:{orderCode:'10022',lines:[{title:'Sınaq',plan:'1 ay',quantity:1}],refundCents:599,paidCents:599,method:kind==='card'?'ABB · 1234':'MirPanel balansı',refundStatus:kind==='card'?'card_pending':'wallet_refunded',previewToken:'p'};
 if(url.includes('completed-refund')){
  if(!body){await window.gate;return answer([{index:0,quantity:1,ordinals:[kind==='two'?1:0]}]);}
  if(body.quote){if(body.refundCents>599*2)throw Object.assign(Error('Məbləğ'),{status:400});return answer(body.lines,body.refundCents);}
  if(paid.has(body.previewToken))throw Object.assign(Error('Bu hissə artıq ləğv edilib'),{status:409});
  paid.add(body.previewToken);if(lost){lost=false;throw Error('Bağlantı kəsildi.');}
  return {ok:true};
 }
 if(body.action==='context')return {anchor:{orderId:'order',deliveryId:'two',code:'10021',customer:'Sınaq'},revision:'1'};
 if(body.action==='bulk')return {rows:[{deliveryId:'two',code:'10021',customer:'Sınaq',reported:true,nextEmail:'new…@example.com'}]};
};
const updated=()=>{done++;};
start.onclick=()=>{
 if(kind==='pending'||kind==='card')return void openPendingCancellation('order',{api,updated,returnFocus:start});
 if(!kind.startsWith('problem'))return void openCompletedRefund('order',{api,updated,returnFocus:start});
 if(kind==='problem-seller')window.MirpanelTeam={role:'seller'};
 void openProblemStock({api,endpoint:'/problem',source:null,ownerAnchor:{orderId:'order',deliveryId:'two',productId:'prime'},deliveryId:'two',report:{orderId:'order',deliveryId:'two',code:'10021',productLineId:'order:0:0'},
  button:start,productName:'Sınaq',translate:x=>x,refund:kind!=='problem-denied',onSent:updated,resolveWorking:async()=>({}),
  readCurrent:async()=>kind==='problem-cancelled'?{cancelled:true,lines:[]}:{lines:[{title:'Sınaq',plan:'1 ay',accounts:[{deliveryId:'two',at:'2026-12-20',fields:[{key:'email',value:'numune@example.com'}]}]}]}});
};
</script>`;
test('refund window: loading, typing, choices, limits, retry and layout',{timeout:100000},async()=>{
 const server=createServer(async(req,res)=>{
  const name=new URL(req.url,'http://local').pathname.slice(1);
  if(!name){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(page);}
  if(![...files,'admin.css'].includes(name)){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',(name.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8');res.end(await readFile('mirpanel-admin/public/'+name));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{}),shots=process.env.MIRPANEL_PL1_SHOTS;
 if(shots)await mkdir(shots,{recursive:true});
 try{await Promise.all([390,1280].map(async width=>{
  const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(6000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const open=async(kind,ready=true)=>{
   await page.goto('http://127.0.0.1:'+server.address().port+'/?'+kind);await page.locator('#start').click();
   if(ready)await page.evaluate(()=>window.release());
  };
  const dialog=page.locator('.refundDialog'),amount=dialog.locator('input[name=amount]'),submit=dialog.locator('button[type=submit]'),reason=dialog.locator('textarea');
  const label=text=>page.waitForFunction(text=>document.querySelector('.refundDialog button[type=submit]')?.textContent===text,text);
  const enabled=()=>page.waitForFunction(()=>document.querySelector('.refundDialog button[type=submit]')?.disabled===false);
  const pressed=()=>dialog.locator('[aria-pressed=true]').allInnerTexts();
  const fits=async()=>assert(await dialog.evaluate(d=>{
   const r=d.getBoundingClientRect(),items=[...d.querySelectorAll('h2,p,dl>div,button,textarea,.refundAmount,.completedRefundLine')].filter(e=>e.offsetWidth).map(e=>e.getBoundingClientRect());
   return r.left>=0&&r.right<=innerWidth&&d.scrollWidth<=d.clientWidth&&document.documentElement.scrollWidth<=innerWidth&&
    items.every(a=>a.left>=r.left&&a.right<=r.right)&&items.every((a,i)=>items.every((b,j)=>i>=j||a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1));
  }),'layout '+width);

  // A slow answer never looks like zero.
  await open('one',false);await dialog.waitFor();
  assert.doesNotMatch(await dialog.innerText(),/0,00/);assert.equal(await amount.getAttribute('placeholder'),'Hesablanır…');assert.equal(await submit.isDisabled(),true);
  await page.evaluate(()=>window.release());await label('Ləğv et və 5,99 ₼ qaytar');
  assert.equal(await dialog.getByRole('heading').innerText(),'Sifariş ləğv edilsin?');
  const text=await dialog.innerText();
  for(const part of ['№10021 · Netflix Şəxsi · 1 ay · Otaq 3','18 gün / 30','Tam · 5,99 ₼','Qalan 18 gün · 3,59 ₼','müştərinin balansına keçir, hesab müştəridə bağlanır.'])assert(text.includes(part),part+' missing in '+text);
  assert.doesNotMatch(text,/Əvvəl qaytarılıb/);
  assert.equal(await amount.inputValue(),'5,99');assert.equal(await amount.getAttribute('inputmode'),'decimal');
  assert.equal(await reason.inputValue(),'');assert.equal(await reason.getAttribute('maxlength'),'1000');
  assert.deepEqual(await pressed(),['Tam · 5,99 ₼']);
  await fits();
  if(shots)await page.screenshot({path:shots+'/legv-sifaris-'+width+'.png'});
  await dialog.getByRole('button',{name:/Qalan 18/}).click();await label('Ləğv et və 3,59 ₼ qaytar');
  assert.equal(await amount.inputValue(),'3,59');assert.deepEqual(await pressed(),['Qalan 18 gün · 3,59 ₼']);
  // Own amount: comma or dot, at most two decimals, never above the full amount.
  for(const wrong of ['0','0,00','6','5,995','iki','-1','6,00',''] ){
   await amount.fill(wrong);assert.equal(await submit.isDisabled(),true,wrong);
   assert.notEqual(await dialog.locator('.refundWrong').innerText(),'');assert.deepEqual(await pressed(),[]);
  }
  await fits();
  await amount.fill('2.00');await label('Ləğv et və 2,00 ₼ qaytar');await enabled();
  assert.deepEqual(await pressed(),[]);assert.equal(await dialog.locator('.refundWrong').innerText(),'');
  // SX-1: nothing has to be written, and the empty field does not open the keyboard.
  assert.equal(await reason.evaluate(el=>el.required),false);assert.equal(await submit.isDisabled(),false,'the reason is optional');
  await reason.fill('Sınaq səbəbi');await submit.click();await dialog.waitFor({state:'detached'});
  const sent=await page.evaluate(()=>calls.filter(c=>c.body&&!c.body.quote));
  assert.equal(sent.length,1);assert.deepEqual([sent[0].body.refundCents,sent[0].body.previewToken,sent[0].body.reason],[200,'t1-200','Sınaq səbəbi']);
  assert.equal(await page.evaluate(()=>done),1);

  // Several units: each choice recalculates the amount, the days and the field.
  await open('two');await label('Ləğv et və 5,99 ₼ qaytar');
  assert.match(await dialog.innerText(),/Əvvəl qaytarılıb\s*1,00 ₼/);
  await dialog.locator('select').selectOption('2');await label('Ləğv et və 11,98 ₼ qaytar');
  await dialog.getByRole('button',{name:'Qalan 18 gün · 7,18 ₼'}).waitFor();await fits();
  await dialog.getByRole('checkbox').first().uncheck();await label('Ləğv et və 5,99 ₼ qaytar');

  // Staff see the full amount only; an unknown period offers no days.
  await open('staff');await label('Ləğv et və 5,99 ₼ qaytar');
  assert.equal(await amount.evaluate(el=>el.readOnly),true);assert.equal(await dialog.locator('.refundChoices').isVisible(),false);
  await open('noterm');await label('Ləğv et və 5,99 ₼ qaytar');
  assert.doesNotMatch(await dialog.innerText(),/Qalan/);

  // A lost answer is retried with exactly the same confirmation.
  await open('lost');await label('Ləğv et və 5,99 ₼ qaytar');await reason.fill('Sınaq');await submit.click();
  await dialog.getByText(/ikinci qaytarma yaradılmayacaq/).waitFor();await submit.click();await dialog.waitFor({state:'detached'});
  const retried=await page.evaluate(()=>calls.filter(c=>c.body&&!c.body.quote).map(c=>JSON.stringify(c.body)));
  assert.equal(retried.length,2);assert.equal(retried[0],retried[1]);assert.equal(await page.evaluate(()=>done),1);

  // Not delivered yet: the same window, always the full amount.
  for(const kind of ['pending','card']){
   await open(kind);await enabled();await fits();
   assert.equal(await dialog.getByRole('heading').innerText(),'Sifariş ləğv edilsin?');
   assert.equal(await amount.inputValue(),'5,99');assert.equal(await amount.evaluate(el=>el.readOnly),true);
   assert.doesNotMatch(await dialog.innerText(),/Qalan|Tam ·/);
   if(kind==='card')assert.match(await dialog.innerText(),/Əl ilə karta qaytarılacaq: 5,99 ₼\. Köçürmə avtomatik icra edilmir\./);
   else{await label('Ləğv et və 5,99 ₼ qaytar');if(shots)await page.screenshot({path:shots+'/legv-tehvilsiz-'+width+'.png'});}
   await reason.fill('Sınaq');await submit.click();await dialog.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>done),1);
  }

  // Problem window: the button stays after "xarabdır", "Geri" keeps everything typed.
  await open('problem');
  const problem=page.locator('.problemStockDialog'),refund=problem.getByRole('button',{name:'Ödənişi geri qaytar',exact:true});
  await refund.waitFor();await problem.getByRole('button',{name:/xarabdır/}).click();
  await problem.getByLabel('Yeni e-poçt').fill('numune2@example.com');
  const place=await problem.evaluate(d=>{const a=[...d.querySelectorAll('.problemStockDecision button')].map(b=>b.getBoundingClientRect()),b=d.querySelector('.problemStockRefund button').getBoundingClientRect();
   return {below:a.every(r=>r.bottom<=b.top),centre:Math.abs((Math.min(...a.map(r=>r.left))+Math.max(...a.map(r=>r.right)))/2-(b.left+b.right)/2),fits:d.scrollWidth<=d.clientWidth};});
  assert(place.below&&place.centre<=2&&place.fits,JSON.stringify(place));
  if(shots)await page.screenshot({path:shots+'/problem-xarab-'+width+'.png'});
  await refund.click();await label('5,99 ₼ geri qaytar');
  assert.equal(await dialog.getByRole('heading').innerText(),'Ödəniş geri qaytarılsın?');
  const asked=await page.evaluate(()=>calls.find(c=>c.url.includes('completed-refund')).url);assert.match(asked,/delivery=two&unit=0/);
  await dialog.getByRole('button',{name:'Geri',exact:true}).click();await dialog.waitFor({state:'detached'});
  assert.equal(await problem.getByLabel('Yeni e-poçt').inputValue(),'numune2@example.com');
  await refund.click();await label('5,99 ₼ geri qaytar');await reason.fill('Sınaq');await submit.click();
  await problem.waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.body?.previewToken).map(c=>c.body.problem)),[{deliveryId:'two'}]);
  for(const kind of ['problem-seller','problem-denied','problem-cancelled']){
   await open(kind);await problem.waitFor();await page.waitForTimeout(250);assert.equal(await refund.count()>0&&await refund.isVisible(),false,kind);
  }
  assert.deepEqual(errors,[]);await page.close();
 }));}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
});
