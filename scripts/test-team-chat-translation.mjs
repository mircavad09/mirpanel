import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {createTeamChat,CHAT_LANGS,translateText} from '../mirpanel-admin/team/team-chat.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {setAnthropicFetch,TRANSLATE_MODEL} from '../mirpanel-admin/community/anthropic.mjs';

registerHooks({load(url,context,next){
 const entry=next(url,context);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")};
}});
const {shopFixture}=await import('./shop-test-fixture.mjs');
const f=await shopFixture();
const pool=f.pool,owner={role:'owner',login:'owner'};
const store=createTeamStore(async()=>pool);
const member=async(login,role)=>({...await store.create(owner,{login,role,password:'Test-Pass-123',products:role==='seller'?['ordinary']:[]}),role});
const az='Hind dilində yaz, urdu dilində yazma.';
const hi='प्रोफ़ाइल फ़ोटो बदलें';
const roman='Kr liya maine apna profile picture change';
const fault='Synthetic translation failure';
const translations=new Map([
 [az,{az,hi:'हिंदी में लिखें, उर्दू में न लिखें।',ur:'ہندی میں لکھیں، اردو میں نہ لکھیں۔'}],
 [hi,{az:'Profil şəklini dəyişin',hi,ur:'پروفائل کی تصویر تبدیل کریں'}],
 [roman,{az:'Profil şəklimi dəyişdim',hi:'मैंने अपनी प्रोफ़ाइल तस्वीर बदल ली है',ur:'میں نے اپنی پروفائل تصویر بدل لی ہے'}]
]);
const calls=[];
const noisy='The message is in Azerbaijani: "'+az+'" Translating into Hindi: ';
setAnthropicFetch(async(_url,options)=>{
 const body=JSON.parse(options.body),message=body.messages[0].content;
 const lang=Object.keys(CHAT_LANGS).find(key=>body.system.includes('into '+CHAT_LANGS[key]+'.'));
 assert(lang);
 assert.equal(body.model,TRANSLATE_MODEL);
 assert.deepEqual(body.messages,[{role:'user',content:message}]);
 assert.equal(body.system,`You are a translator. Translate the user's message into ${CHAT_LANGS[lang]}. The message may be in Azerbaijani, Hindi, Urdu, Roman Hindi/Urdu, or English. Output ONLY the translated text — no explanations, no quotes, no language names, no notes. Keep names, numbers, emails, links, and emojis unchanged. If the message is already in the target language, output it unchanged.`);
 calls.push([message,lang]);
 if(message===fault)return Response.json({}, {status:503});
 const text=translations.get(message)[lang];
 return Response.json({content:[{type:'text',text:message===az&&lang==='hi'?noisy+text:message===az&&lang==='ur'?'Translation: '+text:text}]});
});
const make=()=>createTeamChat(async()=>pool,{translate:(text,lang)=>translateText(text,lang,{ANTHROPIC_API_KEY:'synthetic'})});
const chat=make();
let browser;
try{
 const [staff,hindi,urdu]=await Promise.all([member('synthetic.staff','staff'),member('synthetic.hindi','seller'),member('synthetic.urdu','seller')]);
 assert.equal((await chat.getLang(staff)).lang,'az');
 assert.equal((await chat.getLang(owner)).lang,'az');
 await chat.setMemberLang(hindi.id,'hi');
 await chat.setLang(urdu,'hi');await chat.setLang(urdu,'ur');
 assert.equal((await chat.getLang(urdu)).lang,'ur');
 const view=async(actor,id,service=chat)=>(await service.messages(actor)).messages.find(row=>row.id===id);
 const sent=(await chat.send(owner,{text:az})).id;
 for(const [actor,target] of [[hindi,'hi'],[urdu,'ur']]){
  const row=await view(actor,sent);
  assert.equal(row.text,translations.get(az)[target]);assert.equal(row.translated,true);
 }
 console.log('T1 PASS');

 // A Hindi message written by a staff member with Azerbaijani preferences.
 const second=(await chat.send(staff,{text:hi})).id;
 assert.equal((await view(owner,second)).text,translations.get(hi).az);
 await chat.setLang(staff,'hi');
 // Send from a Hindi speaker so both Azerbaijani readers need translation.
 const hindiMsg=(await chat.send(hindi,{text:hi})).id;
 await chat.setLang(staff,'az');
 assert.equal((await view(staff,hindiMsg)).text,translations.get(hi).az);
 assert.equal((await view(urdu,hindiMsg)).text,translations.get(hi).ur);
 console.log('T2 PASS');

 const third=(await chat.send(urdu,{text:roman})).id;
 for(const [actor,target] of [[owner,'az'],[staff,'az'],[hindi,'hi']]){
  assert.equal((await view(actor,third)).text,translations.get(roman)[target]);
 }
 console.log('T3 PASS');

 const same=await view(staff,sent),own=await view(urdu,third);
 assert.deepEqual([same.text,same.translated,own.text,own.translated],[az,false,roman,false]);
 assert(!calls.some(([message,target])=>message===roman&&target==='ur'));
 assert.equal((await view(hindi,second)).text,hi);
 assert(!calls.some(([message,target])=>message===hi&&target==='hi'));
 const liveFixture=await chat.messages(hindi);
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage();page.setDefaultTimeout(4000);
 await page.route('**/*',async route=>{
  const pathname=new URL(route.request().url()).pathname;
  if(pathname==='/team-chat.js'||pathname==='/team-chat.css')return route.fulfill({path:'mirpanel-admin/public'+pathname});
  if(pathname==='/api/team/chat')return route.fulfill({json:liveFixture});
  if(pathname.startsWith('/api/'))return route.fulfill({json:{csrfToken:'synthetic'}});
  return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8">
   <script>window.MirpanelTeam={role:'seller'};</script><script src="/team-chat.js"></script>`});
 });
 await page.goto('https://fixture.test/team');
 await page.evaluate(()=>window.MirpanelTeamChat.open());
 const message=page.locator('[data-message-id="'+sent+'"]'),original=message.locator('details');
 await original.locator('summary').click();
 assert.equal(await original.locator('p').innerText(),az);
 assert.equal(await original.getAttribute('open'),'');
 await original.locator('summary').click();
 assert.equal(await original.getAttribute('open'),null);
 assert.equal(await page.locator('[data-message-id="'+hindiMsg+'"] details').count(),0);
 console.log('T4 PASS');

 const cachedCalls=calls.length;
 await view(owner,third,make());await view(hindi,sent,make());
 assert.equal(calls.length,cachedCalls);
 assert.equal(calls.filter(([message,target])=>message===roman&&target==='az').length,1);
 const parallel=(await chat.send(urdu,{text:roman})).id;
 await Promise.all([view(owner,parallel,make()),view(staff,parallel,make())]);
 assert.equal(calls.filter(([message,target])=>message===roman&&target==='az').length,2);
 console.log('T5 PASS');

 const failed=await chat.send(staff,{text:fault});
 assert.equal(failed.ok,true);
 const fallback=await view(hindi,failed.id);
 assert.deepEqual([fallback.text,fallback.translated,fallback.translationFailed],[fault,false,true]);
 console.log('T6 PASS');
}finally{
 await browser?.close();setAnthropicFetch();await f.close();
}
