import test from 'node:test';
import assert from 'node:assert/strict';
import {canRecoverSupportAI} from '../../mirpanel-admin/community/support-ai-recovery.mjs';
import {requestCustomerSupportReply} from '../../mirpanel-admin/community/support-ai-reply.mjs';
const now=Date.parse('2026-12-19T17:19:00Z'),old=new Date(now-31*60000),recent=new Date(now-5*60000);
test('old claims return to AI, real recent replies and intentional handoffs do not',()=>{
 assert(canRecoverSupportAI({mode:'agent',status:'in_progress',activity:old},false,now));
 assert(!canRecoverSupportAI({mode:'agent',status:'in_progress',activity:recent},true,now));
 assert(!canRecoverSupportAI({mode:'waiting',status:'waiting',activity:old},false,now));
 assert(canRecoverSupportAI({mode:'waiting',status:'waiting',activity:old},true,now));
 assert(!canRecoverSupportAI({mode:'waiting',status:'closed',activity:old},true,now));
});
test('the reported unaccented CapCut question uses real catalog facts without a provider',async()=>{
 const r=await requestCustomerSupportReply({history:[{sender:'customer',body:'salam capcut neciyedir?'}],orders:[],knowledge:[],
  catalog:[{name:'CapCut',url:'https://mirpanel.com/mehsul/capcut',plans:[{name:'1 ay',price:4.99}]}]},{});
 assert.match(r.text,/4,99 ₼/);
 assert.match(r.text,/https:\/\/mirpanel\.com\/mehsul\/capcut/);
});
