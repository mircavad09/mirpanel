// YD-1 guards (AGENTS 171) on the real server, started with the settings of the live start command: sign-ins do
// not hold ordinary pages, and the same work again and again does not make the process bigger.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startLoad,startCommand} from './yd1-load.mjs';

const skip=process.env.MIRPANEL_SHOP_TEST_PORT?false:'MIRPANEL_SHOP_TEST_PORT not set';
test('four sign-ins at once: every answer is right and ordinary pages do not wait',{skip,timeout:110000},async()=>{
 const h=await startLoad({...startCommand(),orders:40});
 try{
  const all=await Promise.all([h.team('yd.one'),h.team('yd.two'),h.team('yd.three','Wrong-Pass-1234'),h.team('yd.four')]);
  assert.deepEqual(all.map(x=>x.status),[200,200,401,200]);
  assert.deepEqual((await Promise.all([h.customer(),h.customer(),h.customer('Wrong-Pass-1234'),h.customer()])).map(x=>x.status),[200,200,401,200]);
  const page=async()=>{const from=performance.now();await h.get('/api/payments/shop/prices');return performance.now()-from;};
  await page();const quiet=[];for(let i=0;i<9;i++)quiet.push(await page());
  let busy=true;const signs=Promise.all(Array.from({length:4},()=>h.customer())).then(r=>{busy=false;return r;}),during=[];
  while(busy)during.push(await page());
  assert((await signs).every(x=>x.status===200));assert(during.length>0);
  const middle=list=>list.toSorted((a,b)=>a-b)[list.length>>1];
  assert(middle(during)<middle(quiet)+150,'page while signing in, ms: '+middle(during).toFixed(0)+', quiet: '+middle(quiet).toFixed(0));
  await new Promise(r=>setTimeout(r,1300)); // the line of these checks is written
  const lines=h.lines('SERVER_MEMORY');assert(lines.reduce((n,x)=>n+x.passwordChecks,0)>=12,'the checks are counted');
 }finally{await h.close();}
});

// The numbers come from Linux itself, so this part runs where the live server does (CI too).
test('the same work ten times over: the process stays small and stops growing',{skip:skip||(process.platform==='linux'?false:'Linux memory numbers'),timeout:118000},async()=>{
 const start=startCommand();
 // In its 512 MB the live server gets a 1 MB semi-space from V8; a big test machine would choose 16 to 64.
 start.flags.push('--max-semi-space-size=1');
 const h=await startLoad(start);
 try{
  const round=async()=>{for(const [name,work] of Object.entries(h.work))if(name!=='idle')await work();await new Promise(r=>setTimeout(r,700));const {rss,peak}=h.memory(),line=h.lines('SERVER_MEMORY').at(-1);return {rss,peak,outside:rss-line.heapTotal,line};};
  for(let i=0;i<3;i++)await round();
  const rounds=[];for(let i=0;i<10;i++)rounds.push(await round());
  const middle=(list,key)=>list.map(x=>x[key]).toSorted((a,b)=>a-b)[list.length>>1],show=key=>key+' '+rounds.map(x=>x[key].toFixed(0)).join(' → ');
  console.log(show('rss'),'|',show('outside'),'| peak',rounds.at(-1).peak);
  assert.equal(rounds.at(-1).line.heapLimit,211,'the heap limit of the live server');
  // A reading taken during a garbage collection is 30 MB higher; a leak would raise the lowest one too.
  const low=list=>Math.min(...list.map(x=>x.rss));
  assert(low(rounds.slice(-5))-low(rounds.slice(0,5))<15,'growth in the last five, MB: '+show('rss'));
  // Outside the JavaScript heap: about 240 MB, and 430 MB while freed memory stayed with the threads.
  assert(middle(rounds.slice(-5),'outside')<320,show('outside'));
  assert.equal(rounds.at(-1).line.arenaLimit,2,'the setting of the start command reaches the process');
  assert(rounds.at(-1).peak<450,'peak MB '+rounds.at(-1).peak);
 }finally{await h.close();}
});
