// Checkout balance (server): same source as the header, failures logged as CHECKOUT_BALANCE_FAILED,
// retry succeeds, wallet payment 6.00 / 5.49 -> 0.51. Synthetic data only.
import assert from 'node:assert/strict';
import {shopFixture} from './shop-test-fixture.mjs';
import {displayBalance} from '../mirpanel-admin/shop.mjs';
import {walletBalance} from '../mirpanel-admin/community/wallet.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture(),{pool,shop,catalog,id}=f;
try{
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',600) on conflict(user_id) do update set cents=600");
 // Same value as the header source.
 assert.equal(await displayBalance(pool,'a'),await walletBalance(pool,'a'));
 // (a) first read fails, second succeeds.
 const logs=[];let calls=0;
 const flaky=async(p,u)=>{calls++;if(calls===1)throw Object.assign(Error('synthetic connection reset'),{code:'ECONNRESET'});return walletBalance(p,u);};
 assert.equal(await displayBalance(pool,'a',{read:flaky,log:(...a)=>logs.push(a.join(' '))}),600);
 // (b) a database error is logged (code + message, no amount), never swallowed.
 assert.equal(logs.length,1);assert.match(logs[0],/^CHECKOUT_BALANCE_FAILED \{/);
 const entry=JSON.parse(logs[0].slice('CHECKOUT_BALANCE_FAILED '.length));
 assert.deepEqual([entry.userId,entry.code,entry.attempt],['a','ECONNRESET',1]);assert.equal(JSON.stringify(entry).includes('600'),false,'no amount in the log');
 const dbLogs=[];const broken={query:async()=>{throw Object.assign(Error('relation "wallet_accounts" does not exist'),{code:'42P01'});}};
 assert.equal(await displayBalance(broken,'a',{log:(...a)=>dbLogs.push(a.join(' '))}),null);
 assert.equal(dbLogs.length,2);assert.ok(dbLogs.every(l=>l.startsWith('CHECKOUT_BALANCE_FAILED')&&l.includes('42P01')));
 // (c) 6.00 balance, 5.49 order -> paid by wallet, 0.51 left; quote carries the balance.
 catalog.products.push({id:'synthetic549',title:'Synthetic 5.49',image:'/synthetic.png',active:true,plans:[{label:'1 aylıq',months:1,price:5.49}]});
 const owner='d'.repeat(64),buyer={user:'a'};
 const q0=await shop.quote({},[{productId:'synthetic549',planIndex:0,quantity:1}],owner);
 const d=await shop.saveDraft({},owner,{id:id(),productId:'synthetic549',planIndex:0,termsVersion:q0.items[0].termsVersion,values:{}});
 const line={productId:'synthetic549',planIndex:0,quantity:1,draftId:d.draftId,lineId:d.lineId,termsVersion:d.termsVersion};
 const q=await shop.quote(buyer,[line],owner);assert.equal(q.balanceCents,600);assert.equal(q.totalCents,549);assert.equal(q.balanceUnavailable,undefined);
 const paid=await shop.checkout(buyer,owner,{items:[line],mode:'wallet',requestId:id(),consentAccepted:true});
 assert.equal(paid.paymentConfirmed,true);
 assert.equal(Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents),51);
 console.log('PASS: checkout balance = header source, retry after a failed read, CHECKOUT_BALANCE_FAILED logged (no amount), wallet 6.00/5.49 -> 0.51');
}finally{await f.close();}
