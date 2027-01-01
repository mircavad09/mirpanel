import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SUPPORT_WELCOME} from '../../mirpanel-admin/community/private-support.mjs';
import {SUPPORT_AI_OPERATOR_PROMPT} from '../../mirpanel-admin/community/support-ai-reply.mjs';

test('the welcome has one authenticated source and intake asks for details before handoff',()=>{
 assert.equal(SUPPORT_WELCOME,'Salam, xoş gəlmisiniz! Sualınızı yazın, operator cavab verəcək.');
 assert.match(SUPPORT_AI_OPERATOR_PROMPT,/Əvvəlcə qısaca yazın/);
 const ui=readFileSync('mirpanel-admin/community/public/private-support-customer.js','utf8');
 assert.doesNotMatch(ui,/Mesajınız qəbul edildi|mesajlarınızı oxuyacaq/);
});
