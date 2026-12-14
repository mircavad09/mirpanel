import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';

registerHooks({load(url,context,nextLoad){
 const entry=nextLoad(url,context);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")};
}});
if(process.argv[1]===fileURLToPath(import.meta.url))await run();

async function run(){
 process.env.NODE_OPTIONS=(process.env.NODE_OPTIONS||'')+' --import='+import.meta.url;
 const {startTeamShell}=await import('./team-shell-harness.mjs');
 const {createTeamV2}=await import('../mirpanel-admin/team/team-v2.mjs');
 const {supportCustomer}=await import('../mirpanel-admin/community/private-support.mjs');
 const h=await startTeamShell(),{base,pool}=h;
 try{
  const holder=createTeamV2(async()=>pool);
  const staff=(await pool.query("select id from mirpanel_community.team_accounts where login='qa.staff'")).rows[0].id;
  await holder.saveProfile({id:staff,role:'staff'},{firstName:'Synthetic',lastName:'Staff'});
  await holder.saveOwnerProfile({firstName:'Synthetic',lastName:'Owner'});
  const thread=(await supportCustomer(pool,{userId:'a'},'product-request',{
   clientId:randomUUID(),productName:'Synthetic product',note:'Synthetic support request'
  })).thread.id;
  function session(){
   const cookies=new Map();
   return {cookies,async request(path,{body,csrf,extraCookies,expected=200}={}){
    const cookie=[...cookies,...(extraCookies||[])].map(([key,value])=>key+'='+value).join('; ');
    const headers={Cookie:cookie,Origin:base};
    if(csrf)headers['X-CSRF-Token']=csrf;
    if(body)headers['Content-Type']='application/json';
    const r=await fetch(base+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(6000)});
    for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],at=pair.indexOf('=');cookies.set(pair.slice(0,at),pair.slice(at+1));}
    const data=await r.json();assert.equal(r.status,expected,path+' '+JSON.stringify(data?.error||''));return data;
   }};
  }
  const owner=session(),operator=session();
  await owner.request('/api/login',{body:h.ownerLogin});
  await operator.request('/api/team/login',{body:{login:'qa.staff',password:'Synthetic-staff-1'}});
  const ownerCsrf=(await owner.request('/api/session')).csrfToken,staffCsrf=(await operator.request('/api/team/me')).csrfToken;
  const ownerPath='/api/admin/community/support/',staffPath='/api/team/panel/admin/community/support/';
  await operator.request(ownerPath+'thread?id='+thread,{expected:401});
  await owner.request(ownerPath+'claim',{csrf:ownerCsrf,body:{threadId:thread,requestId:randomUUID()}});
  const staffMessage={threadId:thread,clientId:randomUUID(),body:'Synthetic staff reply'};
  const ownerMessage={threadId:thread,clientId:randomUUID(),body:'Synthetic owner reply'};
  const assertAuthor=(d,message,id,name)=>{
   const rows=d.messages.filter(m=>m.client_id===message.clientId);assert.equal(rows.length,1);
   assert.equal(rows[0].authorName,name);assert.equal(rows[0].team_author_id,id);assert(Object.hasOwn(rows[0],'authorAvatar'));return rows[0];
  };
  const sent=await operator.request(staffPath+'send',{csrf:staffCsrf,body:staffMessage});
  assert.equal(sent.me.authorName,'Synthetic Staff');
  const staffRow=assertAuthor(sent,staffMessage,staff,'Synthetic Staff');
  assertAuthor(await owner.request(ownerPath+'thread?id='+thread),staffMessage,staff,'Synthetic Staff');
  assertAuthor(await operator.request(staffPath+'send',{csrf:staffCsrf,body:staffMessage}),staffMessage,staff,'Synthetic Staff');
  const own=await owner.request(ownerPath+'send',{csrf:ownerCsrf,body:ownerMessage,extraCookies:operator.cookies});
  assert.equal(own.me.authorName,'Synthetic Owner');
  assertAuthor(own,ownerMessage,'owner','Synthetic Owner');
  assertAuthor(await operator.request(staffPath+'thread?id='+thread+'&after='+staffRow.seq),ownerMessage,'owner','Synthetic Owner');
  console.log('T1 PASS: separate HTTP sessions, staff send + owner poll, owner send + staff incremental poll, both cookies on owner route, no duplicate');
 }finally{await h.close();}
}
