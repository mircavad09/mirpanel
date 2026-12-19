import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {readSupportAISettings,supportAIEnabled} from '../../mirpanel-admin/community/support-ai-reply.mjs';

test('pre-existing AI settings remain stored but customer AI defaults to disabled',async()=>{
 const db={query:async()=>({rows:[{enabled:true,entries:[{question:'example'}],hours:{start:'10:00',end:'00:00'}}]})};
 assert.equal((await readSupportAISettings(db)).enabled,false);
 assert.equal(await supportAIEnabled(db),false);
});
test('the shared typing indicator has only its three decorative dots',()=>{
 const source=readFileSync('mirpanel-admin/community/public/support-typing.js','utf8');
 assert.match(source,/text\.append\(dots,' yazır'\)/u);
});
