// SR-1 (AGENTS 134) on the real server process: the retired link and the home page banners. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {overlapHarness,sleep} from './deploy-overlap-harness.mjs';
import {createHomepageBannersRepository} from '../../mirpanel-admin/homepage-banners-repository.mjs';

test('SR-1.8: a saved link of the retired route is answered once and the server keeps running',async()=>{
 const h=await overlapHarness({customers:1});
 try{
  const server=await h.start('sr1');
  for(const query of ['','?id=11111111-1111-4111-8111-111111111111']){
   const response=await fetch(server.base+'/api/payments/shop/whatsapp'+query,{redirect:'manual'});
   assert.equal(response.status,302);assert.equal(response.headers.get('location'),'https://mirpanel.com/profil?tab=sifarislerim');
  }
  await sleep(500);
  assert.equal(server.exit,null,'the process stopped: '+server.log.slice(-600));
  assert.equal((await fetch(server.base+'/healthz')).status,200);
  assert.doesNotMatch(server.log,/ERR_HTTP_HEADERS_SENT/);
 }finally{await h.close();}
});

const row=(n,url)=>({id:'00000000-0000-4000-8000-00000000000'+n,legacy_image:'assets/banner-'+n+'.webp',title:'Sınaq '+n,sort_order:n,active:true,updated_at:'2026-12-28T00:00:00Z',options:{placement:'side',focus:'center',linkType:'custom',url,newTab:false}});
function store(rows){
 const writes=[];
 const client={writes,storage:{from:()=>({})},from(table){
  const answer={data:table==='homepage_banner_settings'?{initialized:true}:rows,error:null};
  const query={select:()=>query,eq:()=>query,order:()=>query,single:async()=>answer,then:(ok,no)=>Promise.resolve(answer).then(ok,no)};
  for(const name of ['update','insert','delete'])query[name]=()=>{writes.push(name);return query;};
  return query;
 }};
 return client;
}
test('SR-1.5: a stored banner that leads to the messenger stays with the owner and never reaches customers',async()=>{
 const client=store([row(1,'https://wa.me/994000000000'),row(2,'/?productRequest=1'),row(3,'https://api.whatsapp.com/send?phone=994000000000'),row(4,'/#chat')]);
 const banners=createHomepageBannersRepository(client,{bucket:'synthetic',loadCatalog:async()=>({products:[]})});
 assert.deepEqual((await banners.list()).banners.map(b=>b.url),['/?productRequest=1','/#chat']);
 assert.equal((await banners.list(true)).banners.length,4);
 assert.deepEqual(client.writes,[],'stored banners are not changed');
});
