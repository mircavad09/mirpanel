// PF-1: the server searches, filters and counts every order, not one page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile,addOrder,signedIn,bakuDay,day} from './pf1-site.mjs';

const item=(title,extra={})=>({productId:'ordinary',title,planName:'1 ay',unitCents:310,...extra});
const seed=async f=>{
  const o={},add=(name,at,order)=>addOrder(f,'p1',{at:day(at),...order}).then(x=>{o[name]=x;});
  for(let n=0;n<35;n++)await addOrder(f,'p1',{at:day(-40-n),items:[item('Sınaq məhsulu')],expiresOn:bakuDay(-5)});
  await add('oldest',-75,{items:[item('Çiçək Şəkli İşığı')],expiresOn:bakuDay(-5)});
  await add('refused',-30,{status:'cancelled',delivered:false,items:[item('Ləğv qaytarılmadan')],cancellation:{full:true,mode:'pending',at:day(-29).toISOString(),reason:'Məhsul stokda qalmadı',lines:[{index:0,quantity:1}]}});
  await add('returned',-28,{status:'cancelled',delivered:false,refund:310,items:[item('Ləğv qaytarma ilə')],cancellation:{full:true,mode:'pending',at:day(-27).toISOString(),reason:'Məhsul stokda qalmadı',refundCents:310,refundStatus:'wallet_refunded',lines:[{index:0,quantity:1}]}});
  await add('waiting',-26,{delivered:false,items:[item('Hazırlanan məhsul')]});
  await add('partial',-24,{items:[item('Qismən məhsul',{quantity:2,delivery:[{email:'bir@example.com',password:'Numune-1'}]})]});
  await add('several',-22,{items:[item('Birinci məhsul'),item('İkinci məhsul',{productId:'unlimited',quantity:2,delivery:[{email:'iki@example.com',password:'Numune-2',message:'1. Tətbiqi açın\n2. Daxil olun'},{email:'uc@example.com',password:'Numune-3',message:'1. Tətbiqi açın\n2. Daxil olun'}]})]});
  await add('code',-20,{items:[item('Oyun kodu',{delivery:{message:'Kod: ABCD-EFGH-1234'}})]});
  await add('room',-18,{items:[item('Otaqlı məhsul',{delivery:{email:'otaq@example.com',password:'Numune-4',message:'Otaq adı: SINAQ 7\nOtaq kodu: 0417\n1. Tətbiqi açın\n2. Otağı seçin'}})]});
  await add('plain',-16,{items:[item('Endirimsiz məhsul')],expiresOn:bakuDay(20)});
  await add('last',-1,{items:[item('Son məhsul',{oldUnitCents:2500})],expiresOn:bakuDay(26)});
  return o;
};
test('the server searches, filters and counts all 45 orders',{timeout:110000},async()=>{
 const site=await openProfile({seed,launch:false}),{data:o}=site;
 try{
  const api=await signedIn(site),list=async q=>(await api('/api/payments/my-orders?'+q)).data;
  const all=await list('counts=1');assert.deepEqual(all.counts,{all:45,completed:41,cancelled:2});assert.equal(all.orders.length,20);
  const walk=async q=>{const seen=[];let cursor='',pages=0;do{const page=await list(q+(cursor?'&cursor='+encodeURIComponent(cursor):''));seen.push(...page.orders.map(x=>x.orderCode));cursor=page.nextCursor;assert(++pages<9);}while(cursor);assert.equal(new Set(seen).size,seen.length,'no order twice');return seen;};
  assert.equal((await walk('')).length,45);assert.equal((await walk('status=completed')).length,41);assert.deepEqual((await walk('status=cancelled')).sort(),[o.refused.code,o.returned.code].sort());
  assert.equal((await walk('q=sinaq')).length,36-1);assert.equal((await walk('q=CICEK%20sekli%20isigi')).length,1);assert.equal((await walk('q='+o.last.code)).length,1);
  assert.equal((await walk('q=sinaq&status=cancelled')).length,0);
 }finally{await site.close();}
});
