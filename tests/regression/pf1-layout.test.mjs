// PF-1: six sections at 320, 390, 768 and 1280 px, without tokens and with one sign-out.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile,addOrder,addTopup,bakuDay,day} from './pf1-site.mjs';

const tabs={profilim:'.mpa-sts',sifarislerim:'[data-order-id]',kodlarim:'.codes-card',abuneliklerim:'.subs-card',odenislerim:'.mpa-pay',xerclerim:'.ex-metric'};
const seed=async f=>{
 const item=(productId,title,extra={})=>({productId,title,planName:'1 ay',unitCents:310,oldUnitCents:2500,...extra});
 await addOrder(f,'p1',{at:day(-60),expiresOn:bakuDay(-3),items:[item('canva','Çox uzun adı olan sınaq məhsulu (Hazır şəxsi hesab)')]});
 await addOrder(f,'p1',{at:day(-2),expiresOn:bakuDay(26),items:[item('capcut','CapCut Pro (hazır hesab)'),item('youtube','YouTube Premium',{quantity:2})]});
 for(let n=0;n<4;n++)await addTopup(f,'p1',{cents:1000+n,status:n%2?'rejected':'approved',at:day(-3-n)});
};
// Text that lies on other text, controls under 40 px on a phone, and sideways scrolling.
const inspect=phone=>{
 const problems=[],root=document.querySelector('.account-panel'),shown=n=>{const s=getComputedStyle(n),r=n.getBoundingClientRect();return r.width>1&&r.height>1&&s.visibility!=='hidden'&&s.opacity!=='0'&&!n.closest('[hidden]')&&n.checkVisibility();},strip=n=>{for(let p=n.parentElement;p&&p!==root;p=p.parentElement)if(/auto|scroll/.test(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth+1)return true;return false;};
 if(document.documentElement.scrollWidth>innerWidth)problems.push('page is '+document.documentElement.scrollWidth+' px wide');
 const texts=[...root.querySelectorAll('*')].filter(n=>shown(n)&&!n.closest('.account-tabs')&&[...n.childNodes].some(c=>c.nodeType===3&&c.data.trim())).map(n=>{const range=document.createRange(),own=[...n.childNodes].filter(c=>c.nodeType===3&&c.data.trim());range.setStartBefore(own[0]);range.setEndAfter(own.at(-1));return [n,[...range.getClientRects()]];});
 for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const [a,ra]=texts[i],[b,rb]=texts[j];if(a.contains(b)||b.contains(a))continue;
  if(ra.some(x=>rb.some(y=>Math.min(x.right,y.right)-Math.max(x.left,y.left)>3&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>5)))problems.push('text over text: '+a.textContent.trim().slice(0,30)+' / '+b.textContent.trim().slice(0,30));}
 for(const [n,rects] of texts)if(!strip(n)&&rects.some(r=>r.right>innerWidth+1||r.left<-1))problems.push('text outside: '+n.textContent.trim().slice(0,30));
 if(phone)for(const n of root.querySelectorAll('.account-tab-content button,.account-tab-content summary,.account-tab-content .mpa-b')){if(!shown(n))continue;const r=n.getBoundingClientRect(),area=Math.max(r.height,...[n,...n.children].map(c=>c.getBoundingClientRect().height));
  const after=getComputedStyle(n,'::after'),extra=after.content!=='none'&&after.position==='absolute'?-(parseFloat(after.top)||0)-(parseFloat(after.bottom)||0):0;if(area+Math.max(0,extra)<39.5)problems.push('small control '+Math.round(area)+' px: '+(n.textContent.trim()||n.getAttribute('aria-label')||n.className).slice(0,30));}
 return problems;
};
test('six sections fit every width, without tokens and with one sign-out',{timeout:115000},async()=>{
 const site=await openProfile({seed}),O=site.front.origin;
 try{
  const found=[];
  await Promise.all([[1280,900],[390,844],[320,700],[768,1024]].map(async([width,height])=>{
   const c=await site.context({viewport:{width,height}}),page=await c.newPage();
   for(const [tab,ready] of Object.entries(tabs)){
    await page.goto(O+'/profil?tab='+tab);await page.locator(ready).first().waitFor({timeout:20000});await page.waitForTimeout(500);
    for(const problem of await page.evaluate(inspect,width<768))found.push(width+' '+tab+': '+problem);
    const all=await page.locator('body').innerText();if(/token/i.test(await page.locator('.account-panel').innerText()))found.push(width+' '+tab+': tokens');if(/WhatsApp/i.test(all))found.push(width+' '+tab+': whatsapp');
    const out=await page.getByRole('button',{name:'Çıxış',exact:true}).evaluateAll(b=>b.filter(n=>n.offsetWidth).length),wanted=width>=1024||tab==='profilim'?1:0;if(out!==wanted&&width!==768||out>1)found.push(width+' '+tab+': '+out+' sign-out buttons');
    if(width===390){const strip=await page.evaluate(()=>{const n=document.querySelector('.account-tabs [aria-current=page]').getBoundingClientRect();return n.left>=-1&&n.right<=innerWidth+1;});if(!strip)found.push(tab+': the chosen tab is off the screen');}
   }
   await c.close();
  }));
  assert.deepEqual(found,[]);assert.deepEqual(site.errors,[]);
 }finally{await site.close();}
});
