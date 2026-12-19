import test from 'node:test';
import assert from 'node:assert/strict';
import {messageCanSound,selectFreshOrders,soundSetting} from '../../notification-sounds.js';
import {paidOrderNotices} from '../../mirpanel-admin/team/paid-order-notices.mjs';
import {readFileSync,statSync} from 'node:fs';
test('support sounds exclude own, old/system and AI staff-side but include AI client-side',()=>{
 assert.equal(messageCanSound(false,'customer'),true);
 assert.equal(messageCanSound(false,'system',true),true);
 assert.equal(messageCanSound(false,'staff'),false);
 assert.equal(messageCanSound(false,'bot'),false);
 assert.equal(messageCanSound(true,'customer'),false);
 assert.equal(messageCanSound(true,'staff'),true);
 assert.equal(messageCanSound(true,'bot'),true);
});
test('shipping assets fit 40 KB and presence stays on its existing timer',()=>{
 for(const clip of ['admin-mesaj','musteri-mesaj','yeni-sifaris'])assert(statSync('sounds/'+clip+'.mp3').size<=40000);
 const panel=readFileSync('mirpanel-admin/public/team-v2.js','utf8');
 assert.match(panel,/setInterval\(\(\)=>void presence\(\),60000\)/);
 assert.doesNotMatch(readFileSync('notification-sounds.js','utf8'),/setInterval\(/);
});
test('paid order query excludes holds and unsuccessful attempts and is product-scoped',async()=>{
 const pool={async query(sql,args){
  assert.match(sql,/payment_confirmed is true/);assert.match(sql,/fulfillment_hold.*<>.*renewal_scheduled/);
  assert.match(sql,/release_at/);assert.match(sql,/limit 50/);assert.deepEqual(args,[['spotify']]);
  return {rows:[{id:'order-1'}]};
 }};
 assert.deepEqual(await paidOrderNotices(pool,['spotify']),['order-1']);
 assert.deepEqual(await paidOrderNotices(pool,[]),[]);
});
test('first snapshot does not sound; new unique IDs do and survive refresh',()=>{
 const first=selectFreshOrders(null,['a']);
 assert.deepEqual(first.fresh,[]);
 const next=selectFreshOrders(first.seen,['a','b','b','c']);
 assert.deepEqual(next.fresh,['b','c']);
 assert.deepEqual(selectFreshOrders(next.seen,['a','b','c']).fresh,[]);
});
test('per-account switches are enabled by default and independent',()=>{
 const stored=new Map(),previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)}});
 try{
  assert.equal(soundSetting('staff-a','admin'),true);
  soundSetting('staff-a','admin',false);
  assert.equal(soundSetting('staff-a','admin'),false);
  assert.equal(soundSetting('staff-a','order'),true);
  assert.equal(soundSetting('staff-b','admin'),true);
 }finally{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}
});
