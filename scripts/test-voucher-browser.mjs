import fs from 'node:fs/promises';import assert from 'node:assert/strict';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out='../../outputs/voucher-fields-20261202';await fs.mkdir(out,{recursive:true});
const fixtures=[
 {kind:'voucher',codes:['DEMO-Ab_Cd-123'],instructions:'Sintetik istifadə təlimatı',text:'DEMO-Ab_Cd-123'},
 {kind:'voucher',codes:['DEMO-ONE','DEMO-TWO','Aa-'.repeat(110)],instructions:'<script>window.bad=true</script>',text:'DEMO-ONE\nDEMO-TWO'},
 {kind:'voucher',codes:[],text:'Köhnə qeydin birmənalı olmayan mətni saxlanılır.'},
 {text:'Sintetik hesab üçün təlimat',email:'demo@example.test',password:'Demo-only',netflixRoom:{name:'1',code:'0000'}},
 {text:'Oyun hesabına yükləmə təchizatçı tərəfindən təsdiqləndi.'}
];
const rows=fixtures.map((d,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),orderCode:'SINAQ-'+i,status:'completed',paymentConfirmed:true,amount:5,currency:'AZN',createdAt:'2026-12-01T19:00:00Z',items:[{title:i===3?'Sintetik hesab':'Sintetik voucher',planName:'Sınaq paketi',quantity:1,unitCents:500}],deliveries:[{id:'d'+i,line:0,quantity:1}]}));
const data={accountId:'synthetic',orders:rows,nextCursor:null,deliveryDetails:Object.fromEntries(fixtures.map((d,i)=>['d'+i,d]))};
const html='<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/browser-orders.css"><style>body{margin:0;background:#101214;color:white;font:15px Arial}.account-panel{padding:8px}button{color:inherit}</style><body class="account-panel"><div id="browserOrdersError"></div><div id="browserOrders"></div><button id="browserOrdersMore">Daha</button><dialog id="browserReceipt"><div id="browserReceiptContent"></div></dialog><script>window.mirpanelAccountMounting=true</script><script src="/browser-orders.js"></script>';
for(const engine of [chromium,webkit])for(const width of [320,390,430,1440]){
 const b=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{const p=await b.newPage({viewport:{width,height:1000}}),errors=[];p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{write:async items=>{if(window.failCopy)throw Error('Denied');window.copied=await(await items[0].getType('text/plain')).text();},writeText:async text=>{if(window.failCopy)throw Error('Denied');window.copied=text;}}}));
 await p.route('https://synthetic.test/**',async r=>{const path=new URL(r.request().url()).pathname;if(path==='/')return r.fulfill({contentType:'text/html',body:html});try{return r.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await fs.readFile(path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.slice(18):'.'+path,'utf8')});}catch{return r.fulfill({contentType:'text/javascript',body:''});}});
 await p.route('https://synthetic.test/',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<meta charset="utf-8">'+html}));
 await p.goto('https://synthetic.test/');await p.evaluate(()=>{const b=document.createElement('button');b.id='browserReceiptClose';document.getElementById('browserReceipt').append(b);});await p.evaluate(d=>window.mountBrowserOrders({initial:d,api:async path=>path.startsWith('my-orders/codes/')?d.deliveryDetails[path.split('/').at(-1)]:d}),data);
 console.log(JSON.stringify({stage:'mounted',engine:engine.name(),width,orders:await p.locator('[data-order-id]').count(),errors}));await p.locator('[data-order-id]').first().waitFor();
 for(let i=0;i<rows.length;i++){const card=p.locator('[data-order-id="'+rows[i].id+'"]');if(!await card.evaluate(n=>n.open))await card.locator('summary').click();}
 await p.locator('[data-delivery="d1"] .browser-voucher-code').first().waitFor({state:'attached'});
 assert.equal(await p.locator('.browser-voucher-code').count(),4);assert.equal(await p.locator('[data-delivery="d0"]').evaluate(n=>n.closest('.browser-order-instructions').querySelector('h3').textContent),'Alınmış kodlar');
 assert.equal(await p.locator('[data-delivery="d3"]').evaluate(n=>n.closest('.browser-order-instructions').querySelector('h3').textContent),'Alınmış hesablar');
 await p.locator('[data-order-id="'+rows[0].id+'"] summary').click();
 assert.equal(await p.locator('[data-delivery="d0"] [data-copy-delivery]').isVisible(),false);
 const copy=p.locator('[data-delivery="d0"] [data-copy-delivery-code="0"]');await copy.click();await p.waitForFunction(()=>window.copied!==undefined);assert.equal(await p.evaluate(()=>window.copied),fixtures[0].codes[0]);await p.waitForFunction(()=>document.querySelector('[data-delivery="d0"] [data-delivery-status]').textContent==='Kopyalandı');
 await p.evaluate(()=>window.failCopy=true);await copy.click();await p.waitForFunction(()=>document.querySelector('[data-delivery="d0"] [data-delivery-status]').textContent.includes('mümkün olmadı'));assert(!await p.evaluate(()=>window.bad));
 assert.equal(await p.locator('[data-delivery="d1"] pre').textContent(),fixtures[1].instructions);
 assert.equal(await p.locator('[data-delivery="d2"] pre').textContent(),fixtures[2].text);
 assert.equal(await p.locator('[data-delivery="d3"] [data-copy-delivery-field="email"]').count(),1);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);await p.locator('[data-delivery="d0"]').screenshot({path:out+'/'+engine.name()+'-'+width+'-synthetic.png'});
 await p.setContent('<meta charset="utf-8"><style>dialog{max-width:90vw}textarea{max-width:100%}</style>');
 await p.addScriptTag({content:await fs.readFile('mirpanel-admin/public/unified-delivery-admin.js','utf8')});
 await p.evaluate(()=>window.MirpanelUnifiedDelivery.open('synthetic',{api:async(url,init)=>{if(init){window.manualVoucher=JSON.parse(init.body);return {status:'completed'};}return {lines:[{index:0,title:'Synthetic voucher',plan:'Test',remaining:1,deliveryAllowed:true,mode:'credentials',serviceAllowed:false}]};},apply(){},toast(){}}));
 const dlg=p.locator('dialog[open]');await dlg.locator('[name=mode]').selectOption('voucher');await dlg.locator('[name=voucherCodes]').fill('Aa-Bb_1\nCc-Dd_2');await dlg.locator('[name=voucherInstructions]').fill('Synthetic instructions');await dlg.locator('[type=submit]').click();await p.waitForFunction(()=>window.manualVoucher);
 const manual=await p.evaluate(()=>window.manualVoucher);assert.deepEqual(manual.codes,['Aa-Bb_1','Cc-Dd_2']);assert.equal(manual.instructions,'Synthetic instructions');assert.equal(manual.mode,'credentials');assert.equal(manual.email,undefined);
 await p.setContent('<meta charset="utf-8"><style>body{margin:0}.codes-voucher{display:grid}</style><main id="codesTest"></main>');
 await p.evaluate(async delivery=>{
  window.failCopy=false;
  const {mountCodes}=await import('/community-assets/account-codes.js?v=voucher-test');
  const el=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,String(v));for(const c of children.flat())if(c!=null)n.append(c);return n;};
  const button=(text,fn)=>{const b=el('button',{type:'button'},text);b.onclick=fn;return b;};
  const initial={codes:[{id:'d0',title:'Synthetic voucher',plan:'Demo',orderCode:'SINAQ',lineIndex:0}]};
  mountCodes({content:document.getElementById('codesTest'),el,button,initial,api:async path=>path.endsWith('/d0')?delivery:initial});
 },fixtures[0]);
 await p.getByRole('button',{name:'Göstər',exact:true}).click();await p.locator('.codes-voucher').waitFor();assert.equal(await p.locator('.codes-copy').isVisible(),false);
 await p.locator('.codes-voucher button').click();await p.waitForFunction(()=>document.querySelector('.codes-feedback')?.textContent==='Kopyalandı'||document.querySelector('.codes-card')?.textContent.includes('Kopyalandı'));
 assert.equal(await p.evaluate(()=>window.copied),fixtures[0].codes[0]);
 console.log(JSON.stringify({engine:engine.name(),width,exactCopy:true,failedCopyNotSuccess:true,multipleLongCodes:true,accountPreserved:true,manualStructuredForm:true,codesTabCopy:true,overflow:false,synthetic:true}));await p.close();
 }finally{await b.close();}
}
