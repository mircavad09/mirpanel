import test from 'node:test';
import assert from 'node:assert/strict';
import {validateEpinbyDetails} from '../../mirpanel-admin/community/public/checkout-fields.js';
import {gameTopupTerms} from '../../mirpanel-admin/game-topup-terms.mjs';

const productId='pubg_mobile_uc_topup';
const fields=[{key:'player_id',label:'Oyunçu ID',required:true,maxLength:400}];

test('PU-1 requires a numeric player ID, keeps leading zeroes and never assumes a game-specific length',()=>{
 for(const value of ['', 'a123', '12 34','12.3','１２３'])assert.throws(()=>validateEpinbyDetails(fields,{player_id:value},productId),/Oyunçu ID/);
 for(const value of ['7','0001042','0123456789012345'])assert.deepEqual(validateEpinbyDetails(fields,{player_id:value},productId),{player_id:value});
 assert.deepEqual(validateEpinbyDetails(fields,{player_id:'A123'},'pubg_mobile_prime'),{player_id:'A123'});
});

test('PU-1 terms identify the purchased credit as UC',()=>{
 const terms=gameTopupTerms({id:productId,title:'PUBG Mobile UC (ID ilə yükləmə)'},fields);
 assert.match(terms.warning,/^UC /);
 assert(terms.rules.some(rule=>rule.includes('UC geri qaytarılmır')));
 assert.match(gameTopupTerms({id:'pubg_mobile_prime'},fields).warning,/^Seçilmiş paket /);
});
