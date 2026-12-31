import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {checks,runChecks,selectChecks,shardOf} from './run-postgres.mjs';

const runner=fileURLToPath(new URL('./run-postgres.mjs',import.meta.url));
const workflow=readFileSync(new URL('../../.github/workflows/regression.yml',import.meta.url),'utf8').replaceAll('\r\n','\n');
const key=args=>args.join(' ');

test('the parts together are the whole list: nothing is lost and nothing runs twice',()=>{
 assert.deepEqual(selectChecks([]),checks,'without options everything runs in the written order');
 const added=[...checks,['--test','tests/regression/brand-new-file.test.mjs'],['scripts/test-brand-new.mjs']];
 for(const list of [checks,added])for(const total of [1,2,5,7]){
  const parts=Array.from({length:total},(_,at)=>selectChecks([`--shard=${at+1}/${total}`],list));
  assert.deepEqual(parts.flat().map(key).sort(),list.map(key).sort(),`${list.length} files in ${total} parts`);
  for(const part of parts)assert.deepEqual(part,list.filter(args=>part.includes(args)),'a part keeps the written order');
 }
});

test('the parts are even by measured time and a file without a time still gets a part',()=>{
 const times=JSON.parse(readFileSync(new URL('./durations.json',import.meta.url),'utf8'));
 const sums=[1,2,3,4,5].map(part=>shardOf(checks,part,5).reduce((sum,args)=>sum+(times[args.find(arg=>arg.endsWith('.mjs'))]||10),0));
 assert.ok(Math.max(...sums)-Math.min(...sums)<15,sums.join(' '));
 const list=['a','b','c','d'].map(name=>[name+'.mjs']);
 assert.deepEqual([1,2].map(part=>shardOf(list,part,2,{'a.mjs':30,'b.mjs':1}).flat()),[['a.mjs'],['b.mjs','c.mjs','d.mjs']]);
});

test('--only takes the named files; a wrong option stops before any test runs',()=>{
 assert.deepEqual(selectChecks(['--only=guard-registry']),[['--test','tests/regression/guard-registry.test.mjs']]);
 assert.deepEqual(selectChecks(['--only=guard-registry,ci1-shards']).length,2);
 const wrong=['--shard=0/5','--shard=6/5','--shard=1','--shard=1/0','--shard=','--shard=1/5x','--only=','--only=no-such-test','--only=guard-registry,no-such-test','--shrad=1/5','1/5'];
 for(const option of wrong)assert.throws(()=>selectChecks([option]),Error,option);
 assert.throws(()=>selectChecks(['--shard=1/5','--shard=2/5']));
 assert.throws(()=>selectChecks(['--shard=2/2','--only=guard-registry']),/no test to run/);
 for(const option of ['--shard=6/5','--only=no-such-test']){
  const run=spawnSync(process.execPath,[runner,option],{encoding:'utf8',env:{...process.env,MIRPANEL_SHOP_TEST_PORT:'1'},timeout:20000});
  assert.notEqual(run.status,0,option);assert.equal(run.stdout,'',option);
 }
});

test('a red file is counted, named in the table and does not stop the files after it',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ci1-')),file=name=>join(dir,name),lines=[];
 try{
  writeFileSync(file('red.mjs'),'process.exit(3)');writeFileSync(file('green.mjs'),'');
  const env={...process.env,REGRESSION_RESULTS:file('part.tsv')};
  assert.equal(runChecks([[file('red.mjs')],[file('green.mjs')]],{env,stdio:'ignore',write:text=>lines.push(text),warn:text=>lines.push(text)}),1);
  assert.match(lines.join('\n'),/FAIL +[\d.]+ s  .*red\.mjs[\s\S]*ok +[\d.]+ s  .*green\.mjs[\s\S]*2 files, 1 failed/);
  assert.deepEqual(readFileSync(file('part.tsv'),'utf8').trim().split('\n').map(line=>line.split('\t')[0]),['FAIL','ok']);
  assert.equal(runChecks([[file('green.mjs')]],{env:process.env,stdio:'ignore',write(){}}),0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('CI starts every part, and "regression" is green only when all of them are',()=>{
 const [,parts]=/^        part: \[([\d, ]+)\]$/m.exec(workflow)||[];
 assert.deepEqual(parts?.split(',').map(Number),[1,2,3,4,5]);
 assert.match(workflow,/fail-fast: false/);
 assert.match(workflow,/--shard=\$\{\{ matrix\.part \}\}\/\$\{\{ strategy\.job-total \}\}\n/);
 assert.match(workflow,/^  pull_request:$/m);assert.match(workflow,/^  merge_group:$/m);
 const last=workflow.split(/^  regression:$/m)[1];
 assert.match(last,/^    name: regression\n    needs: part\n    if: always\(\)$/m);
 assert.match(last,/PARTS: \$\{\{ needs\.part\.result \}\}/);
 assert.match(last.trimEnd(),/\[ "\$PARTS" = success \]$/);
 const testStep=workflow.split('- run: npm run test:regression')[1].split('- if: always()')[0];
 assert.doesNotMatch(testStep,/continue-on-error/);
});

// One slow answer of the Ubuntu mirror took all twenty minutes of a part before its first test.
test('the browsers and their system packages come from a cache that main keeps for every pull request',()=>{
 const read=path=>{const url=new URL('../../.github/'+path,import.meta.url);return existsSync(url)?readFileSync(url,'utf8').replaceAll('\r\n','\n'):'';};
 const step='      - uses: ./.github/actions/browsers\n',main=read('workflows/playwright-cache.yml'),action=read('actions/browsers/action.yml');
 for(const text of [workflow,main]){assert(text.includes(step));assert.doesNotMatch(text,/playwright install/);}
 assert(workflow.indexOf(step)<workflow.indexOf('- run: npm run test:regression'));
 assert.match(main,/^  push:\n    branches: \[main\]$/m);
 assert.match(action,/path: ~\/\.cache\/playwright-packages\n        key: playwright-packages-\$\{\{ steps\.versions\.outputs\.image \}\}/);
 const cached=action.indexOf('sudo dpkg --install'),download=action.indexOf('--with-deps');
 assert(cached>0&&cached<download,'packages of the same image are installed without the network');
});
