import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const window={};
runInNewContext(readFileSync('mirpanel-admin/public/team-i18n.js','utf8'),{window,localStorage:{getItem:()=>null}});
const {dict,t}=window.MirpanelTeamI18n;
const files=execFileSync('git',['ls-files','-z','--','*.js','*.mjs'],{encoding:'utf8'}).split('\0')
 .filter(file=>file&&!file.startsWith('scripts/')&&!file.includes('/vendor/'));
const missing=new Map();
for(const file of files){
 const code=readFileSync(file,'utf8');
 for(const match of code.matchAll(/\bt\s*\(\s*(['"])([\w.-]+)\1(?=\s*[,)]{1})/g)){
  // The Settings page's local shorthand adds the namespace before lookup.
  const prefix=code[match.index-1]==='.'?'':file.endsWith('/team-settings-page.js')?'team.settings.':file.endsWith('/support-orders.js')?'chat.':'';
  const key=prefix+match[2];
  const languages=Object.keys(dict).filter(lang=>!Object.hasOwn(dict[lang],key));
  if(languages.length)missing.set(key,{file,languages});
 }
}
assert.equal(missing.size,0,JSON.stringify([...missing],null,2));
assert.equal(t.call(window.MirpanelTeamI18n,'seller.orders.problemAgain','en'),'Report again');
assert.equal(t.call(window.MirpanelTeamI18n,'seller.orders.passwordUpdated','az'),'Müştəri şifrəni yenilədi');
assert.equal(t.call(window.MirpanelTeamI18n,'unlisted.test.key','az'),'Translation unavailable');
console.log('PASS literal t() keys, required seller translations and English fallback');
