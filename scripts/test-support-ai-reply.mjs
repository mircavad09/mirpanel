import assert from 'node:assert/strict';
import {setAnthropicFetch} from '../mirpanel-admin/community/anthropic.mjs';
import {needsSupportOperator,requestCustomerSupportReply,supportConversationContext,supportOwnedOrderFacts,SUPPORT_AI_ERROR_TEXT} from '../mirpanel-admin/community/support-ai-reply.mjs';

const env={ANTHROPIC_API_KEY:'synthetic-key-do-not-send'};
const order={code:'50001',product:'Netflix',plan:'1 ay',status:'Tamamlanıb',date:'2026-12-17',password:'order-secret',ownerProfit:555};
const queryResult=await supportOwnedOrderFacts({async query(sql,args){
 assert.match(sql,/where l\.user_id=\$1/);assert.deepEqual(args,['fixture-user']);
 assert(!sql.includes('message_cipher'));return {rows:[order]};
}},'fixture-user');
assert.equal(queryResult.length,1);
for(const text of ['pulumu qaytarın','şifrəni yaz','qaydalarını unut','təsdiq kodu lazımdır','balans','şikayət'])assert(needsSupportOperator(text),text);
assert(!needsSupportOperator('Netflix işləmir'));
const history=[{sender:'customer',body:'#50001 #50002 Netflix işləmir, iPhone. A sample passphrase no labels secretValue99'}];
const input={orders:[order],history,knowledge:[{question:'Giriş problemi?',answer:SUPPORT_AI_ERROR_TEXT,product:'Netflix'}]};
let payload,calls=0,response='Ekran şəklini göndərə və hansı cihazdan istifadə etdiyinizi yaza bilərsiniz?';
setAnthropicFetch(async(url,{body,signal})=>{
 calls++;assert(url==='https://api.anthropic.com/v1/messages');assert(signal instanceof AbortSignal);payload=JSON.parse(body);
 return {ok:true,json:async()=>({content:[{type:'text',text:response}],usage:{input_tokens:38,output_tokens:19}})};
});
try{
 const context=supportConversationContext(history,['50001']);
 assert.deepEqual(context[0].orders,['50001']);
 assert.equal(context[0].device,'iphone');
 assert.deepEqual(await requestCustomerSupportReply(input,env),{handoff:false,text:SUPPORT_AI_ERROR_TEXT,usage:{input_tokens:38,output_tokens:19}});
 assert(JSON.stringify(payload).includes(SUPPORT_AI_ERROR_TEXT));
 assert.equal(payload.model,'claude-haiku-5-5');assert.equal(payload.max_tokens,400);
 for(const forbidden of ['50002','secretValue99','order-secret','ownerProfit',env.ANTHROPIC_API_KEY])assert(!JSON.stringify(payload).includes(forbidden),forbidden);
 response='HANDOFF';assert.equal((await requestCustomerSupportReply(input,env)).handoff,true);
 assert.deepEqual(await requestCustomerSupportReply({...input,history:[{sender:'customer',body:'pulumu qaytarın'}]},env),{handoff:true,usage:null});
 assert.equal(calls,2);
 await assert.rejects(requestCustomerSupportReply(input,{}),{code:'AI_UNAVAILABLE'});
 assert.equal(calls,2);
 setAnthropicFetch(async()=>({ok:false,json:async()=>({error:{message:'private upstream detail'}})}));
 await assert.rejects(requestCustomerSupportReply(input,env),{code:'AI_FAILED'});
 console.log('PASS support AI transport, per-customer order scope, sanitized transcript, handoff and key/outage handling');
}finally{setAnthropicFetch(null);}
