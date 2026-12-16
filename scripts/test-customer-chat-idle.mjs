import assert from 'node:assert/strict';
import {customerHeaderOperator} from '../mirpanel-admin/community/public/customer-chat-header.js';

const lastCustomerAt='2026-12-16T04:00:00Z',start=Date.parse(lastCustomerAt);
const operator={name:'Synthetic Operator',avatarUrl:'/api/team/avatar/owner?v=1',online:true};
const thread=Object.freeze({status:'in_progress',mode:'agent',assigned:true,operator,lastCustomerAt});
assert.equal(customerHeaderOperator(thread,start+9*60000),operator);
assert.equal(customerHeaderOperator(thread,start+10*60000),null);
assert.equal(customerHeaderOperator({...thread},start+11*60000),null);
assert.equal(customerHeaderOperator({...thread,lastCustomerAt:'2026-12-16T04:11:00Z'},start+12*60000),operator);
assert.equal(customerHeaderOperator({...thread,status:'closed'},start+1000),null);
assert.equal(thread.assigned,true);
console.log('PASS: server timestamp drives 9/10/11 min header, reload and new activity; assignment unchanged');
