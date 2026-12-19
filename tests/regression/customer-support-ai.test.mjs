import test from 'node:test';
import assert from 'node:assert/strict';
import {setAnthropicFetch} from '../../mirpanel-admin/community/anthropic.mjs';
import {requestCustomerSupportReply,supportCatalog,cachedSupportCatalog} from '../../mirpanel-admin/community/support-ai-reply.mjs';

const env={ANTHROPIC_API_KEY_CUSTOMER:'customer-fixture',ANTHROPIC_API_KEY:'operator-fixture'};
const catalog=supportCatalog({products:[{id:'netflix',seoSlug:'netflix-sexsi-almaq',title:'Netflix Şəxsi',plans:[{label:'1 ay',price:5.99}]}]});
const input={catalog,history:[{sender:'customer',body:'salam netflix qiymeti fixture-unlabelled-secret test@example.test #66666'}]};
const reply=(value)=>Response.json({content:[{type:'text',text:typeof value==='string'?value:JSON.stringify(value)}]});

test('customer AI uses its own key, forwards safe words and links only to a known product',async()=>{
 setAnthropicFetch(async(_url,options)=>{
  assert.equal(options.headers['x-api-key'],'customer-fixture');
  const payload=JSON.parse(options.body),context=JSON.parse(payload.messages[0].content);
  assert.equal(payload.model,'claude-haiku-5-5');
  assert.match(context.conversation[0].text,/salam netflix/);
  assert.doesNotMatch(JSON.stringify(payload),/fixture-unlabelled-secret|example\.test|66666/);
  assert.equal(context.catalog[0].plans[0].price,5.99);
  return reply({action:'answer',text:'Netflix Şəxsi · 1 ay 5,99 ₼.',product:1,summary:''});
 });
 try{
  const result=await requestCustomerSupportReply(input,env);
  assert.match(result.text,/5,99 ₼/);
  assert.match(result.text,/\/mehsul\/netflix-sexsi$/);
 }finally{setAnthropicFetch();}
});

test('invalid, empty and invented-link provider output is rejected',async()=>{
 try{
  for(const value of ['HANDOFF','   ',{action:'answer',text:'https://wrong.example/',product:0,summary:''}]){
   setAnthropicFetch(async()=>reply(value));
   await assert.rejects(requestCustomerSupportReply(input,env),{code:/^AI_(?:FAILED|INVALID_REPLY)$/});
  }
 }finally{setAnthropicFetch();}
});

test('the customer transport aborts at twenty seconds',{timeout:23000},async()=>{
 setAnthropicFetch(async(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true})));
 try{await assert.rejects(requestCustomerSupportReply(input,env),{code:'AI_TIMEOUT'});}
 finally{setAnthropicFetch();}
});

test('cached catalog shares one stock read and projects only shopper facts',async()=>{
 let loads=0,stocks=0;
 const load=async()=>{loads++;return {products:[{id:'netflix',title:'Netflix',plans:[{price:5,oldPrice:6,label:'1 ay',cost:4},{price:2,active:false}]}]};};
 const stock=async()=>{stocks++;return new Map([['netflix',['var']]]);};
 const [first,second]=await Promise.all([cachedSupportCatalog(load,null,stock),cachedSupportCatalog(load,null,stock)]);
 assert.equal(first,second);
 assert.equal(loads,1);assert.equal(stocks,1);
 assert.deepEqual(first[0].plans,[{name:'1 ay',price:5,currency:'AZN',stock:'var',oldPrice:6}]);
});
