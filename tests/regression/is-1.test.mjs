import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {CLIENT_ROUTES,teamRule} from '../../mirpanel-admin/team/team-access.mjs';
import {spotifyOwnOrder} from '../../mirpanel-admin/team/spotify-two-sellers.mjs';

test('support detail and redirect are staff-only team routes',()=>{
 const prefix='/api/admin/community/support/';
 for(const [method,path] of [['GET','order'],['POST','redirect-owner'],['POST','config'],['POST','return-ai']]){
  for(const role of ['staff','seller']){
   const expected=role==='staff'&&['order','redirect-owner'].includes(path);
   assert.equal(teamRule(role,method,prefix+path,{}).allow,expected,role+' '+path);
   assert.equal(CLIENT_ROUTES[role].some(([verb,rule])=>verb===method&&new RegExp(rule).test(prefix+path)),expected);
  }
 }
 assert.equal(teamRule('staff','POST',prefix+'redirect-owner',{}).audit,'support.redirect-owner');
});

test('Spotify own-account claims cover more than one purchased unit',()=>{
 const order={product_id:'spotify',product_title:'Spotify Öz hesabınız',plan_name:'1 ay',quantity:2,payment_confirmed:true,status:'approved'};
 assert.equal(spotifyOwnOrder(order),true);
});

test('Netflix expiry badge distinguishes today from yesterday',()=>{
 const source=readFileSync('mirpanel-admin/public/netflix-registry-admin.js','utf8');
 assert.doesNotMatch(source,/a\.days<=0/);
 assert.match(source,/Bu gün bitir/);
});

test('staff order details fail closed on rejected audit or blocked access',{timeout:60000},async()=>{
 const [{supportAdminFixture},{supportOrderDetail,supportStaff,supportCustomer},{createTeamStore}]=await Promise.all([
  import('../../scripts/support-admin-fixture.mjs'),
  import('../../mirpanel-admin/community/private-support.mjs'),
  import('../../mirpanel-admin/team/team-store.mjs')
 ]);
 const f=await supportAdminFixture(),{pool,security,ids,orders,id}=f;
 const store=createTeamStore(async()=>pool);
 try{
  const staff=await store.create({role:'owner',login:'fixture'},{login:'fixture.staff',role:'staff',password:'Test-Pass-123'});
  const team={id:staff.id,role:'staff',version:1};
  const view=(thread=ids.a,order=orders.a,member=team)=>supportOrderDetail(pool,'owner',thread,order,security,{team:member});
  const detail=await view();
  assert(detail.deliveries.some(delivery=>delivery.fields.some(field=>field.value==='FAKE-DELIVERY-SECRET')));
  assert.equal((await pool.query("select count(*)::int n from mirpanel_community.team_audit_log where actor_id=$1 and action='support.order-view' and target=$2",[team.id,orders.a])).rows[0].n,1);
  await assert.rejects(view(ids.a,orders.d),{status:404});
  await assert.rejects(view(ids.a,orders.a,{...team,role:'seller'}),{status:403});
  await pool.query(`create function reject_fixture_view() returns trigger language plpgsql as $$begin
     if new.action='support.order-view' then raise exception 'fixture audit failure'; end if;
     return new;
   end;$$;
   create trigger reject_fixture_view before insert on mirpanel_community.team_audit_log for each row execute function reject_fixture_view()`);
  await assert.rejects(view(),/fixture audit failure/);
  await store.update({role:'owner',login:'fixture'},team.id,{blocked:true});
  await assert.rejects(view(),{status:403});
  const redirect={threadId:ids.a,requestId:id()};
  await supportStaff(pool,'owner','redirect-owner',redirect);
  await supportStaff(pool,'owner','redirect-owner',redirect);
  const current=await supportCustomer(pool,f.identities.a,'thread',{}, {id:ids.a});
  assert.equal(current.thread.operatorName,'MirPanel');
  assert.equal(current.messages.filter(m=>m.body==='Mesajınız adminə yönləndirildi. Sizə cavab verəcək.').length,1);
 }finally{await f.close();}
});
