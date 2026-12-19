import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertUniqueReadyEmails} from '../../mirpanel-admin/community/ready-stock.mjs';

test('replacement checkout hold expires for both open reservation states',()=>{
 const source=readFileSync(new URL('../../mirpanel-admin/community/problem-stock.mjs',import.meta.url),'utf8');
 assert.match(source,/p\.status in \('reserved','reviewing'\) and p\.expires_at>clock_timestamp\(\)/);
});

test('ready account duplicate guard rejects existing and repeated addresses case-insensitively',async()=>{
 const security={decryptSecret:value=>value};
 const query=async sql=>({rows:sql.includes('select u.id,u.message_cipher')?[{
  id:'fixture',message_cipher:JSON.stringify({id:'fixture',account:{email:'numune@example.com'}})
 }]:sql.includes('to_regclass')?[{present:false}]:[]});
 await assert.rejects(assertUniqueReadyEmails({query},security,'synthetic',[{email:' NUMUNE@example.com '}]),{status:409});
 await assert.rejects(assertUniqueReadyEmails({query},security,'synthetic',[{email:'numune@example.com'},{email:'Numune@example.com'}]),{status:409});
 await assertUniqueReadyEmails({query},security,'synthetic',[{email:'different@example.com'}]);
});
