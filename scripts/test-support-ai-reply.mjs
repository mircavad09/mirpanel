import assert from 'node:assert/strict';
import {setAnthropicFetch} from '../mirpanel-admin/community/anthropic.mjs';
import {requestCustomerSupportReply,supportOwnedOrderFacts} from '../mirpanel-admin/community/support-ai-reply.mjs';

const env={ANTHROPIC_API_KEY:'synthetic-key-do-not-send'};
const order={code:'50001',product:'Netflix',plan:'1 ay',status:'Hazırlanır',password:'order-secret',ownerProfit:555};
const orders=await supportOwnedOrderFacts({async query(sql,args){
 assert.match(sql,/where l\.user_id=\$1/);assert.deepEqual(args,['fixture-user']);
 assert(!sql.includes('message_cipher'));return {rows:[order]};
}},'fixture-user');
const history=[{sender:'customer',body:'#50001 #50002 Netflix işləmir secretValue99',hasImage:true}];
const input={orders,history,now:new Date('2026-12-19T22:00:00Z')};
let calls=0;
setAnthropicFetch(async(url,{body,signal})=>{
 calls++;assert.equal(url,'https://api.anthropic.com/v1/messages');assert(signal instanceof AbortSignal);
 for(const secret of ['50002','secretValue99','order-secret','ownerProfit',env.ANTHROPIC_API_KEY])assert(!body.includes(secret),secret);
 const data=JSON.parse(JSON.parse(body).messages[0].content);
 assert.equal(data.offHours,true);assert.equal(data.hours.start,'10:00');
 assert.equal(data.orders[0].status,'Hazırlanır');
 assert.match(data.conversation[0].text,/50001/);
 assert.equal(data.conversation[0].attachment,true);
 return Response.json({content:[{type:'text',text:JSON.stringify({action:'handoff',text:'Texniki problemi operatora ötürdüm.',product:0,summary:'Netflix giriş problemi'})}]});
});
try{
 const result=await requestCustomerSupportReply(input,env);
 assert.equal(result.action,'handoff');
 assert.match(result.summary,/Netflix/);
 await assert.rejects(requestCustomerSupportReply(input,{}),{code:'AI_UNAVAILABLE'});
 assert.equal(calls,1);
 setAnthropicFetch(async()=>Response.json({error:{message:'private upstream detail'}},{status:503}));
 await assert.rejects(requestCustomerSupportReply(input,env),{code:'AI_FAILED'});
 console.log('PASS support AI transport, own-order facts, safe message context, image metadata and fallback');
}finally{setAnthropicFetch(null);}
