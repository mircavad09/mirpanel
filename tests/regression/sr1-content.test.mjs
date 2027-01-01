import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {extractAdminState,normalizeAdminPayload,patchAppSource} from '../../mirpanel-admin/core.mjs';
import {generateInfoPageFiles,generateLlmsTxt,generateProductListingPageFiles,generateProductPageFiles,patchHomeCatalog,patchHomeHeader} from '../../mirpanel-admin/product-pages.mjs';
import {buildOrderDocument,currentDocumentPolicy} from '../../mirpanel-admin/order-document.mjs';
import {TERMS_TEXT,SITE_PAGE_TEXT} from '../../mirpanel-admin/legal-pages.mjs';

const root=new URL('../../',import.meta.url),read=file=>readFileSync(new URL(file,root),'utf8');
const plain=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
const RETIRED=/whats\s*-?\s*app|wa\.me|(?:\+?994|0)[\s-]*51[\s-]*524[\s-]*35[\s-]*45/i;
const pages=['sertler','haqqimizda','elaqe'];
const OLD=['istifadəçi qeydiyyatı mövcud deyil','sayt balansı olmadığı','qeydiyyat tələb olunmur','WhatsApp avtomatik açılacaq'];

test('SR-1.1: fourteen anchored sections, single numbers in the contents, and the owner text word for word',()=>{
 const html=read('sertler'),ids=[...html.matchAll(/<h2[^>]*id="sertler-(\d+)"[^>]*>([\s\S]*?)<\/h2>/g)];
 assert.deepEqual(ids.map(m=>+m[1]),Array.from({length:14},(_,i)=>i+1));
 const toc=html.match(/<nav class="terms-toc"[\s\S]*?<\/nav>/)?.[0];assert.ok(toc);
 const entries=[...toc.matchAll(/<a href="#sertler-(\d+)">([\s\S]*?)<\/a>/g)];assert.equal(entries.length,14);
 entries.forEach((m,i)=>{assert.equal(+m[1],i+1);assert.match(plain(m[2]),new RegExp('^'+(i+1)+'\\. \\p{L}','u'));assert.equal(plain(m[2]),plain(ids[i][2]));});
 // The list numbers itself no more, otherwise every entry would read "1. 1. …".
 assert.match(read('info-page.css'),/\.terms-toc ol \{[^}]*list-style: none;/);
 const body=plain(html.slice(html.indexOf('id="terms-top"')));
 for(const line of TERMS_TEXT.split('\n')){
  const wanted=line.replace(/^(?:## |- )/,'').replace(/^\[QUTU(?: SONU)?\]\s*/,'').replaceAll('**','').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').trim();
  if(wanted)assert.ok(body.replace(/\s+([.,;:!?])/g,'$1').includes(wanted.replace(/\s+/g,' ')),wanted);
 }
 assert.equal((html.match(/class="terms-key"/g)||[]).length,1);
});
test('SR-1.2: the accepted policy holds the complete sections 4, 6 and 8',()=>{
 const {sections}=currentDocumentPolicy();assert.deepEqual(sections.map(s=>s.id),[4,6,8]);
 for(const section of sections){
  const source=TERMS_TEXT.split(/^## /m).find(part=>part.startsWith(section.id+'. '));
  const clauses=[...source.matchAll(/^(\d+(?:\.\d+)+\.) (.+)$/gm)];assert.ok(clauses.length);
  const got=section.text.replace(/\s+/g,' ').replace(/\s+([.,;:!?])/g,'$1');
  for(const [,number,text]of clauses)assert.ok(got.includes(number+' '+text.replaceAll('**','').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')),number);
 }
 for(const [i,number]of [[0,'4.7.'],[1,'6.7.6.'],[2,'8.10.']])assert.ok(sections[i].text.includes(number+' '),number);
});
test('SR-1.3: an order keeps the terms its customer accepted',()=>{
 const saved=id=>({id,title:id+'. Köhnə başlıq',text:'KÖHNƏ QƏBUL EDİLMİŞ MƏTN '+id,url:'https://mirpanel.com/sertler#sertler-'+id});
 const orderConsent={format:1,acceptedAt:'2026-10-01T08:00:00.000Z',customer:{name:'Nümunə',email:'n***@example.com'},statement:'Köhnə razılıq cümləsi.',policy:{version:'old',sections:[4,6,8].map(saved)},items:[{productId:'x',title:'Nümunə məhsul',planName:'1 ay',quantity:1,unitCents:500,terms:'Köhnə paket şərti',note:''}]};
 const order={id:'11111111-1111-4111-8111-111111111111',order_code:'NUMUNE1',status:'payment_verified',payment_status:'confirmed',amount:5,created_at:'2026-10-01T08:00:00Z',checkout_snapshot:{cartVersion:2,orderConsent}};
 const before=structuredClone(order);let document;
 for(const patch of [{},{payment_confirmed_at:'2026-10-01T08:00:00Z'},{status:'completed',reviewed_at:'2026-10-01T08:00:00Z'}])try{document=buildOrderDocument({...order,...patch});break;}catch(error){if(error.status!==409)throw error;}
 assert.ok(document,'synthetic paid order');
 const text=JSON.stringify(document.sections);
 for(const wanted of ['Köhnə razılıq cümləsi.',...[4,6,8].map(id=>'KÖHNƏ QƏBUL EDİLMİŞ MƏTN '+id)])assert.ok(text.includes(wanted),wanted);
 assert.ok(!text.includes('Eyni sifariş üçün iki dəfə ödəniş olubsa'));assert.doesNotMatch(text,RETIRED);
 assert.deepEqual(order,before);
});
function publish(state){
 const source=patchAppSource(read('app.js'),state),data=extractAdminState(source);
 return new Map([['app.js',source],
  ['index.html',patchHomeCatalog(patchHomeHeader(read('index.html'),data.siteSections,data.cms),data.products,data.categories)],['llms.txt',generateLlmsTxt(data.products,data.categories)],
  ...generateProductPageFiles(data.products,data.siteSections,data.cms,data.content),...generateProductListingPageFiles(data.products,data.siteSections,data.cms,data.categories),...generateInfoPageFiles(data.siteSections,data.ui,data.cms)]);
}
const internal=text=>text.replace(/"(?:flow|orderFlow)":\s*"[a-z_]*whatsapp"/g,'');
test('SR-1.4 and SR-1.9: publishing CMS data full of the retired texts keeps the new pages and shows no messenger',()=>{
 const state=extractAdminState(read('app.js')),old='Sifarişi təsdiqlədikdə WhatsApp avtomatik açılacaq.',link='https://wa.me/994515243545';
 for(const page of Object.values(state.siteSections))if(page&&typeof page==='object')Object.assign(page,{title:'Köhnə başlıq',text:'Saytda istifadəçi qeydiyyatı mövcud deyil. '+old,body:'<p>WhatsApp: <a href="'+link+'">051 524 35 45</a></p>',seoDescription:'WhatsApp dəstəyi',buttonText:'WhatsApp ilə yaz',whatsappNumber:'994515243545',blocks:[{type:'text',text:old}]});
 Object.assign(state.ui,{bannerText:'Saytımızda qeydiyyat tələb olunmur. '+old,heroHint:'Plan seç → WhatsApp açılacaq.',modalWait:old,noPlan:'WhatsApp-da dəqiqləşdirilir',sendWa:'WhatsApp-a göndər',bmSend:"WhatsApp'a göndər"});
 state.products.forEach(product=>{product.desc=(product.desc||'')+' Dəstək WhatsApp üzərindən göstərilir.';for(const key of ['confirmationModal','orderConfirmation'])if(product[key])product[key].footerText=old;});
 state.products[0].formFields=[{key:'custom_phone',type:'tel',label:'Whatsapp nömrəniz',required:true,enabled:true}];
 if(state.cms.homepage?.infoCards)for(const card of Object.values(state.cms.homepage.infoCards))Object.assign(card,{text:old});
 const files=publish(state);
 for(const [name,text]of files)assert.doesNotMatch(internal(String(text)),RETIRED,name+': '+(internal(String(text)).match(new RegExp('.{0,80}(?:'+RETIRED.source+').{0,40}','i'))||[''])[0]);
 for(const page of pages)assert.equal(files.get(page).replace(/\r/g,''),read(page).replace(/\r/g,''),page);
 const field=extractAdminState(files.get('app.js')).products[0].formFields[0];
 assert.deepEqual([field.key,field.label,field.required],['custom_phone','Telefon nömrəniz',true]);
 // Empty retired settings publish as well.
 assert.ok(publish(normalizeAdminPayload(extractAdminState(read('app.js')))).has('elaqe'));
});
test('SR-1.5: no public or panel file shows the messenger; every internal name left is listed here',()=>{
 const tracked=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{cwd:root,encoding:'utf8',maxBuffer:3e7}).split('\0').filter(Boolean);
 // Not shown to anyone: tests, tools, documents, database history and backups.
 const outside=/^(?:tests|scripts|docs|supabase|data|\.github|\.claude|mirpanel-admin\/backups)\/|\.(?:md|sql|png|jpe?g|webp|ico|mp3|wav|woff2?|pdf|zip)$/i;
 const flows=/\b(?:direct|form_then|confirm_then|form_confirm)_whatsapp\b|"flow":\s*"whatsapp"/g;
 // Panel catalogue brand and its SVG key, never a contact link or checkout flow.
 const platformBrand=/'Twitter','WhatsApp','Twitch'/;
 const allowed={
  'mirpanel-admin/panel-labels.mjs':[platformBrand],
  'mirpanel-admin/public/panel-services-admin.js':[platformBrand,/^ whatsapp:(?='<circle fill="#25d366")/m],
  'app.js':[flows],'mehsul.page':[flows],'order-confirmation.js':[flows],
  'mirpanel-admin/public/admin.js':[flows,/flow === "whatsapp"|flow = (?:product\.flow \|\| )?"whatsapp"|\["whatsapp", "Birbaşa ödəniş"\]/g],
  'mirpanel-admin/public/admin.html':[flows,/value="whatsapp"/g],
  'mirpanel-admin/core.mjs':[flows,/"whatsapp"/g,/whatsapp(?:Number|ButtonText)?/g],
  // Rewrites old stored texts and links.
  'mirpanel-admin/customer-copy.mjs':[/[\s\S]+/g],
  // Old saved links lead to the customer's orders.
  'functions/api/payments/[[path]].js':[/\/api\/payments\/shop\/whatsapp/g],'mirpanel-admin/shop-http.mjs':[/path==='\/whatsapp'/g],
  // An element id of the retired button in the page cleaner.
  'page-navigation.js':[/[#.]waFab/g],
  // Stylesheet comments.
  'mirpanel-admin/community/public/support-chat-next.css':[/\/\*[\s\S]*?\*\//g],'mirpanel-admin/public/team-chat.css':[/\/\*[\s\S]*?\*\//g],
  // Order rule 4.7: receipt and bot policies stay as they are.
  'mirpanel-admin/community/bot-policy.mjs':[/[\s\S]+/g],'mirpanel-admin/receipt-policy.mjs':[/[\s\S]+/g],'mirpanel-admin/receipt-shape.mjs':[/[\s\S]+/g]
 };
 // Stored customer data is kept: database columns and internal keys of the hidden field.
 for(const file of ['admin-directory','owner-repository','profile-details','repository'])allowed['mirpanel-admin/community/'+file+'.mjs']=[/whatsapp\w*|\w+Whats[aA]pp\w*/g];
 allowed['mirpanel-admin/customer-management.mjs']=allowed['mirpanel-admin/team/team-access.mjs']=[/\bwhatsapp\w*/g];
 const left=[];
 for(const file of tracked){
  if(outside.test(file))continue;
  let text;try{text=read(file.split('/').map(encodeURIComponent).join('/'));}catch(error){if(error.code==='ENOENT')continue;throw error;}
  for(const rule of allowed[file]||[])text=text.replace(rule,'');
  if(!RETIRED.test(text)&&!/waFab/i.test(text))continue;
  const hit=text.match(new RegExp('.{0,60}(?:'+RETIRED.source+'|waFab).{0,40}','i'));if(hit)left.push(file+': '+hit[0]);
 }
 assert.deepEqual(left,[]);
});
test('SR-1.7: sentences of the retired rules are gone',()=>{
 for(const file of ['index.html','app.js','i18n.js','seo.js','llms.txt','mehsul.page',...pages])for(const sentence of OLD)assert.ok(!read(file).toLocaleLowerCase('az').includes(sentence.toLocaleLowerCase('az')),file+': '+sentence);
 assert.ok(plain(read('haqqimizda')).replace(/\s+([.,])/g,'$1').includes(SITE_PAGE_TEXT.haqqimizda.text));
 assert.ok(plain(read('elaqe')).includes(SITE_PAGE_TEXT.elaqe.text));
 assert.match(read('elaqe'),/<meta name="description" content="MirPanel canlı dəstək: hər gün 10:00–00:00\."/);
});
