// YD-2 guards (AGENTS 174): a date formatter is made once, not once per row. Each one keeps about 50 KB outside the
// JavaScript heap, so the reports and lists of the panel filled the 512 MB of the live server step by step.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {startLoad} from './yd1-load.mjs';

const admin=new URL('../../mirpanel-admin/',import.meta.url),skip=process.env.MIRPANEL_SHOP_TEST_PORT?false:'MIRPANEL_SHOP_TEST_PORT not set';
test('the server code makes formatters only at the top of a file',()=>{
 const wrong=[];
 for(const file of readdirSync(admin,{recursive:true}).map(f=>f.replaceAll('\\','/')).filter(f=>f.endsWith('.mjs')&&!/node_modules|test/.test(f)))
  readFileSync(new URL(file,admin),'utf8').split('\n').forEach((line,i)=>{
   // `const x=new Intl…` at the start of a line runs once; toLocale…String with settings makes a new one at every call.
   if(/new Intl\.(DateTime|Number)Format\(/.test(line)&&!/^const \w+ ?= ?(\(locale,options\)=>)?new Intl/.test(line)||/\.toLocale(Date|Time)?String\([^)]*\{/.test(line))wrong.push(file+':'+(i+1));
  });
 assert.deepEqual(wrong,[]);
});

test('the dates read as before',async()=>{
 const f=await import(new URL('baku-format.mjs',admin)),z={timeZone:'Asia/Baku'},day={year:'numeric',month:'2-digit',day:'2-digit'};
 // Midnight and the end of a year in Baku (UTC+4), an ordinary day, one-digit months.
 for(const text of ['2026-12-31T19:59:59Z','2026-12-31T20:00:00Z','2027-01-02T03:04:05Z','2026-07-15T12:30:00Z']){const d=new Date(text);
  assert.equal(f.isoDay.format(d),new Date(+d+4*3600000).toISOString().slice(0,10));
  assert.equal(f.isoMonth.format(d),new Date(+d+4*3600000).toISOString().slice(0,7));
  assert.equal(f.clock.format(d),new Date(+d+4*3600000).toISOString().slice(11,16));
  assert.equal(f.hourOfDay.format(d),new Date(+d+4*3600000).toISOString().slice(11,13));
  assert.equal(f.isoDay.format(d),new Intl.DateTimeFormat('sv-SE',{...z,...day}).format(d));
  assert.equal(f.fullStamp.format(d),d.toLocaleString('az-AZ',z));
  assert.equal(f.dateOnly.format(d),d.toLocaleDateString('az-AZ',z));
 }
});

test('a month report, the order lists and the panel make no new formatter',{skip,timeout:110000},async()=>{
 const h=await startLoad({orders:300,flags:['--import='+new URL('yd2-formatters.mjs',import.meta.url).href]});
 try{
  const made=async()=>{await new Promise(r=>setTimeout(r,1100));return h.lines('FORMATTERS').at(-1).count;};
  await made();const before=await made();assert(before>0,'the counter works');
  await h.work['month report, 1500 orders']();await h.work['order lists']();
  await Promise.all(['/api/admin/community/renewals','/api/admin/payment-ready-stock','/api/admin/team/activity','/api/admin/community/dashboard'].map(p=>h.get(p,h.owner)));
  assert.equal(await made()-before,0);
 }finally{await h.close();}
});
