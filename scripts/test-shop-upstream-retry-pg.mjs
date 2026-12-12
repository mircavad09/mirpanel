// Real socket reset: a TCP proxy in front of the throwaway test Postgres resets a pooled connection mid-query.
import assert from 'node:assert/strict';
import net from 'node:net';
import {createRequire} from 'node:module';
import {retryRead} from '../mirpanel-admin/shop-read-retry.mjs';
const pg=createRequire(new URL('../mirpanel-admin/',import.meta.url))('pg');
const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT||55611);let resetNext=0,conns=0;
const proxy=net.createServer(c=>{conns++;const u=net.connect(port,'127.0.0.1');c.on('data',d=>{if(resetNext>0&&d[0]===0x51){resetNext--;c.resetAndDestroy();u.destroy();return;}u.write(d);});u.on('data',d=>c.write(d));u.on('error',()=>c.destroy());c.on('error',()=>u.destroy());u.on('close',()=>c.destroy());});
await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
const pool=new pg.Pool({host:'127.0.0.1',port:proxy.address().port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',database:'postgres',max:1,idleTimeoutMillis:4000,keepAlive:true,keepAliveInitialDelayMillis:4000});
pool.on('error',()=>{});const logs=[];
try{
 await pool.query('select 1');assert.equal(conns,1);
 resetNext=1;
 const r=await retryRead('/quote',()=>pool.query('select 6 as v'),{log:(...a)=>logs.push(a.join(' '))});
 assert.equal(r.rows[0].v,6);assert.equal(conns,2,'retry used a fresh connection');
 assert.equal(logs.length,1);assert.match(logs[0],/^SHOP_UPSTREAM_RETRY \{"stage":"\/quote","attempt":1,"code":"(ECONNRESET|CONNECTION_TERMINATED)","causeCode":(null|"ECONNRESET")\}$/);
 console.log('PASS: real reset ->',logs[0]);
}finally{await pool.end();proxy.close();}
