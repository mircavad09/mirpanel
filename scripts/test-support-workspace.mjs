import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {inviteSupport,acceptSupport,workspaceRead,workspaceAccess} from '../mirpanel-admin/community/support-workspace.mjs';
import {setStaffRole,staffRead} from '../mirpanel-admin/community/staff-readonly.mjs';
import {supportCustomer,supportStaff} from '../mirpanel-admin/community/private-support.mjs';
import {createCustomerView,CUSTOMER_VIEW_TTL} from '../mirpanel-admin/customer-view.mjs';

const f=await shopFixture(),{pool}=f;
const denied=(p,status)=>assert.rejects(p,{status});
try{
 await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
 await pool.query(`insert into mirpanel_community."user"(id,name,email,"emailVerified") values('customer','Demo Customer','demo@example.test',true)`);
 const {url}=await inviteSupport(pool,'owner',{email:'a@example.test',permissions:{users:true,orders:true,support:true,preview:true}});
 const token=new URLSearchParams(new URL(url).hash.slice(1)).get('invite');
 await denied(acceptSupport(pool,'b',token),403);
 await acceptSupport(pool,'a',token);
 await denied(acceptSupport(pool,'a',token),403);
 assert.equal((await workspaceRead(pool,'a','/users',new URLSearchParams('q=demo%40example.test'))).rows[0].id,'customer');
 assert.deepEqual(await workspaceRead(pool,'a','/orders',new URLSearchParams()),{rows:[],more:false});
 await denied(workspaceRead(pool,'a','/topups',new URLSearchParams()),403);
 await denied(staffRead(pool,'a','/users'),403);
 await setStaffRole(pool,'owner',{userId:'b',enabled:true,workspace:{support:true}});
 const customer={userId:'customer',guestHash:null},id=(await supportCustomer(pool,customer,'start')).thread.id;
 await supportCustomer(pool,customer,'send',{threadId:id,clientId:randomUUID(),body:'Synthetic support message'});
 assert.equal((await supportStaff(pool,'a','count')).unanswered,1);
 const attempts=await Promise.allSettled(['a','b'].map(actor=>supportStaff(pool,actor,'claim',{requestId:randomUUID(),threadId:id})));
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
 const winner=attempts[0].status==='fulfilled'?'a':'b',other=winner==='a'?'b':'a';
 const list=await supportStaff(pool,other,'list');
 assert.equal(list.threads[0].assigned_to,winner);
 assert.equal(list.threads[0].last_message,undefined);
 assert.equal(list.threads[0].user_id,undefined);
 assert.equal(list.threads[0].avatarUrl,undefined);
 assert.ok(list.threads[0].assignee);

 await denied(supportStaff(pool,other,'thread',{}, {id}),404);
 await denied(supportStaff(pool,winner,'transfer',{threadId:id,requestId:randomUUID(),targetId:other}),403);
 await denied(supportStaff(pool,'b','orders',{}, {id}),winner==='b'?403:404);
 await supportStaff(pool,'owner','transfer',{threadId:id,requestId:randomUUID(),targetId:'a'});
 const reply={threadId:id,clientId:randomUUID(),body:'Synthetic reply'};
 await supportStaff(pool,'a','send',reply);await supportStaff(pool,'a','send',reply);
 const history=await supportCustomer(pool,customer,'thread',{}, {id});
 assert.equal(history.thread.operatorName,'Reader A');
 assert.equal(history.messages.filter(m=>m.body===reply.body).length,1);
 assert.equal((await pool.query('select actor_id from support_messages where client_id=$1',[reply.clientId])).rows[0].actor_id,'a');
 assert.equal((await pool.query('select count(*)::int n from support_actions where thread_id=$1',[id])).rows[0].n,2);

 let now=100000,opens=0;const fake=createCustomerView({
  staff:true,now:()=>now,authorize:async request=>(await workspaceAccess(pool,request.actor)).preview?request.actor:null,
  mutation:()=>true,sessionBinding:r=>r.binding,open:async()=>{opens++;return {name:'Demo Customer'};},
  read:async()=>({readOnly:true}),json:(res,status,value)=>Object.assign(res,{status,value})
 });
 async function call(url,method='GET',binding='session-a',payload){const request={url,method,binding,actor:'a',headers:{},
  async *[Symbol.asyncIterator](){if(payload)yield Buffer.from(JSON.stringify(payload));}};
  const response={};await fake(request,response);return response;
 }
 assert.equal((await call('/api/community/support-view/start','POST','session-a',{userId:'customer',mode:'manage',confirmReal:true})).status,403);
 const opened=await call('/api/community/support-view/start','POST','session-a',{userId:'customer'});
 assert.equal(opened.status,200);assert.equal(opens,1);
 const path=opened.value.url.replace('/isci-baxis/','/api/community/support-view/');
 assert.equal((await call(path+'?path=/api/preview/session')).value.expiresAt,now+CUSTOMER_VIEW_TTL);
 assert.equal((await call(path+'?path=/api/preview/session','GET','session-b')).status,403);
 assert.equal((await call(path+'?path=/api/preview/confirm','POST')).status,403);
 now+=CUSTOMER_VIEW_TTL;
 assert.equal((await call(path+'?path=/api/preview/session')).status,403);
 await setStaffRole(pool,'owner',{userId:'a',enabled:false,workspace:{users:true,orders:true,support:true,preview:true}});
 await denied(workspaceAccess(pool,'a'),403);
 await denied(supportStaff(pool,'a','send',{...reply,clientId:randomUUID()}),403);
 assert.equal((await call(path+'?path=/api/preview/session')).status,403);
 console.log('PASS verified invite, scoped data, concurrent claim, operator reply, owner transfer, 30-minute preview and revocation');
}finally{await f.close();}
