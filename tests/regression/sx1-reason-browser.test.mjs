// SX-1: in every window the reason may stay empty, on a phone and on a computer. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import {openWindows,windows,customerOrders} from './sx1-windows.mjs';

test('every window: active confirmation, no focus in the empty reason, no overflow',{timeout:110000},async()=>{
 const w=await openWindows();
 try{
  for(const width of [390,1280])for(let i=0;i<windows.length;i+=4)await Promise.all(windows.slice(i,i+4).map(async spec=>{
   const page=await w.browser.newPage({viewport:{width,height:850}}),errors=[],where=(spec.shot||spec.name)+' '+width;page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
   try{
    await page.goto(w.base+'/w/'+spec.name);await spec.open(page);
    const box=page.locator(spec.box).first(),reason=box.locator('textarea,input[name=reason],[aria-label^="Səbəb"]').last(),confirm=box.getByRole('button',{name:spec.confirm,exact:typeof spec.confirm==='string'}).last();
    await reason.waitFor();await spec.fill?.(page);
    if(!spec.fill)assert.equal(await reason.evaluate(n=>n===document.activeElement),false,'focus '+where);
    const label=await reason.evaluate(n=>(n.closest('label')?.textContent||'')+' '+(n.getAttribute('aria-label')||''));
    assert(label.includes(spec.english?'Reason (optional)':'Səbəb (istəyə görə)'),where+': '+label);
    if(spec.customer)assert((await box.innerText()).includes(spec.english?'the customer will see it':'Yazsanız, müştəri görəcək'),where+' tells who sees it');
    assert.equal(await reason.evaluate(n=>n.required||n.minLength>0),false,where);assert.equal(await reason.evaluate(n=>n.maxLength),spec.max,where);
    await page.waitForFunction(b=>!b.disabled,await confirm.elementHandle());
    const fits=await box.evaluate(d=>{const r=d.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&document.documentElement.scrollWidth<=innerWidth+1&&[...d.querySelectorAll('button,textarea,input,small,label')].filter(n=>n.offsetWidth&&getComputedStyle(n).visibility!=='hidden').every(n=>{const b=n.getBoundingClientRect();return b.left>=r.left-1&&b.right<=r.right+1;});});
    assert(fits,'overflow '+where);
    if(spec.name==='chatcard'){
     // A ready reason can be chosen and taken back.
     const ready=box.getByText('Çek oxunmur',{exact:true});await ready.click();assert.equal(await reason.inputValue(),'Çek oxunmur');
     await ready.click();assert.equal(await reason.inputValue(),'');assert.equal(await confirm.isDisabled(),false);
    }
    // Spaces alone are the same as nothing.
    if(width===390)await reason.fill('   ');
    await confirm.click();if(spec.then)await box.getByRole('button',{name:spec.then,exact:typeof spec.then==='string'}).click();
    const sent=async()=>spec.name==='seller'?w.server.writes:page.evaluate(()=>window.writes);
    for(let n=0;n<60&&!(await sent()).length;n++)await page.waitForTimeout(50);
    const writes=await sent();assert.equal(writes.length,1,where);assert.equal((writes[0].reason||'').trim(),'',where);
    if(spec.name==='seller')w.server.writes.length=0;
    if(spec.name==='chatcard'){
     await page.getByText('Səbəb yazılmayıb',{exact:false}).waitFor();const customer=await page.locator('main > *').last().innerText();
     assert.match(customer,/ləğv edildi|ləğv olundu/i);assert.doesNotMatch(customer,/Səbəb/);
    }
    if(spec.name==='topups')await page.getByText('Səbəb yazılmayıb · Ləğv etdi: Sınaq admini',{exact:true}).waitFor();
    if(spec.name==='staff')await page.getByText('Səbəb yazılmayıb',{exact:true}).waitFor();
    assert.deepEqual(errors,[],where);
   }catch(e){e.message=where+': '+e.message;throw e;}finally{await page.close();}
  }));
 }finally{await w.close();}
});

test('customer: cancelled orders without a reason read like a finished sentence',{timeout:60000},async()=>{
 const w=await openWindows();
 try{for(const width of [390,1280]){
  const page=await w.browser.newPage({viewport:{width,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(w.base+'/w/orders');await customerOrders(page);
  const read=async n=>{const card=page.locator('[data-order-code="'+(9000+n)+'"]');await card.waitFor();if(!await card.evaluate(x=>x.open))await card.locator('summary').first().click();await page.waitForTimeout(150);return card.innerText();};
  const [full,part,card,written,unknown]=[await read(1),await read(2),await read(3),await read(4),await read(5)];
  for(const text of [full,part,card])assert.doesNotMatch(text,/Ləğv səbəbi|Səbəb —|Səbəb yazılmayıb|qeydə alınmayıb|növbəti addımlar|null|undefined/);
  assert.match(full,/Sifarişiniz ləğv edildi\./);assert.match(full,/5,49\s*₼ balansınıza qaytarıldı\./);
  assert.match(part,/Sifarişinizin bir hissəsi ləğv edildi\./);assert.match(card,/Sifarişiniz ləğv edildi\./);assert.doesNotMatch(card,/balansınıza/);assert.match(card,/Kart üzrə geri ödəniş gözlənilir/);
  assert.match(written,/Ləğv səbəbi\s+Sınaq səbəbi/i);assert.match(unknown,/qeydə alınmayıb/);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.close();
 }}finally{await w.close();}
});
