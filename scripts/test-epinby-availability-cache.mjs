import assert from 'node:assert/strict';
import {shopFixture} from './shop-test-fixture.mjs';
import {createEpinbyAvailabilityCache} from '../mirpanel-admin/epinby-availability-cache.mjs';
const f=await shopFixture();
try{
 const cache=createEpinbyAvailabilityCache(async()=>f.pool),at=Date.now(),items=[{id:2366,type:'VOUCHER',fields:[],game_id:12,category_id:159,stock_status:'FINITE',stock_count:41}];
 assert.deepEqual(await cache.load('1'),[]);await cache.save('[12,159]','1',at,items);
 const reopened=createEpinbyAvailabilityCache(async()=>f.pool),rows=await reopened.load('1');assert.equal(rows.length,1);assert.deepEqual(rows[0].products,items);assert.equal(+rows[0].checked_at,at);
 await cache.save('[12,159]','1',at+1,[{...items[0],stock_count:40}]);assert.equal((await reopened.load('1')).length,1);assert.equal((await reopened.load('1'))[0].products[0].stock_count,40);assert.deepEqual(await reopened.load('2'),[]);
 const security=(await f.pool.query("select relrowsecurity from pg_class where oid='mirpanel_community.epinby_availability_cache'::regclass")).rows[0];assert.equal(security.relrowsecurity,true);
 for(const role of ['anon','authenticated'])assert.equal((await f.pool.query("select has_table_privilege($1,'mirpanel_community.epinby_availability_cache','SELECT') ok",[role])).rows[0].ok,false);
 console.log('PASS isolated SQL cache: durable reload, unique scope upsert, credential version isolation, RLS, no public access');
}finally{await f.close();}
