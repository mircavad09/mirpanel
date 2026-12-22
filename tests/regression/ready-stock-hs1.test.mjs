import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../../mirpanel-admin/public/ready-stock-admin.js',import.meta.url),'utf8');
const browser=readFileSync(new URL('../../mirpanel-admin/public/ready-stock-browser.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../../mirpanel-admin/public/ready-stock-admin.css',import.meta.url),'utf8');
test('stock workspace has four exclusive panels and a confirmed-add animation',()=>{
 assert.match(ui,/data-hs-tab/);
 for(const section of ['add','view','sales','settings']) assert.match(ui,new RegExp('data-hs-panel="'+section+'"'));
 assert.match(ui,/type==='accounts'&&Number\(result.added\)>0/);
 assert.match(ui,/setTimeout\(close,1800\)/);
 assert.match(css,/prefers-reduced-motion/);
});
test('stock browser filters by the selected plan, but search spans plans',()=>{
 assert.match(browser,/state\.q\?state\.rows:state\.planRows/);
 assert.match(ui,/planRows/);
});
