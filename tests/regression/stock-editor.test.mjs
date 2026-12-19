import test from 'node:test';
import assert from 'node:assert/strict';
import {assertUniqueReadyEmails} from '../../mirpanel-admin/community/ready-stock.mjs';

test('ready account duplicate guard rejects existing and repeated addresses case-insensitively',async()=>{
 const security={decryptSecret:value=>value};
 const query=async sql=>({rows:sql.includes('select u.id,u.message_cipher')?[{
  id:'fixture',message_cipher:JSON.stringify({id:'fixture',account:{email:'numune@example.com'}})
 }]:sql.includes('to_regclass')?[{present:false}]:[]});
 await assert.rejects(assertUniqueReadyEmails({query},security,'synthetic',[{email:' NUMUNE@example.com '}]),{status:409});
 await assert.rejects(assertUniqueReadyEmails({query},security,'synthetic',[{email:'numune@example.com'},{email:'Numune@example.com'}]),{status:409});
 await assertUniqueReadyEmails({query},security,'synthetic',[{email:'different@example.com'}]);
});
