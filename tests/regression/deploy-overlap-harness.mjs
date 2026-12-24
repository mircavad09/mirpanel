// Two real server.mjs processes behind a stand-in for the session-mode pooler. Synthetic data only, no network.
import fs from 'node:fs';import net from 'node:net';import http from 'node:http';import path from 'node:path';import crypto from 'node:crypto';
import {spawn} from 'node:child_process';import {fileURLToPath,pathToFileURL} from 'node:url';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
const here=fileURLToPath(new URL('../../',import.meta.url));
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const listen=server=>new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server.address().port)));

// One client connection = one place, exactly like session mode. Above the limit the login gets the live error.
// Every answer takes a few milliseconds, as over a real network.
export async function sessionPooler(target,limit=15,latency=Number(process.env.OVERLAP_LATENCY_MS??5)){
 const open=new Set(),state={limit,peak:0,refused:0,get open(){return open.size;}};
 const refusal=()=>{const f=Buffer.from('SFATAL\0VFATAL\0CXX000\0M(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: '+limit+'\0\0');
  const b=Buffer.alloc(5+f.length);b.write('E');b.writeInt32BE(4+f.length,1);f.copy(b,5);return b;};
 const server=net.createServer(client=>{
  client.on('error',()=>{});client.setNoDelay(true);
  client.once('data',first=>{
   if(open.size>=state.limit){state.refused++;client.end(refusal());return;}
   open.add(client);state.peak=Math.max(state.peak,open.size);
   const up=net.connect(target.port,target.host);up.setNoDelay(true);up.on('error',()=>client.destroy());up.write(first);
   client.pipe(up);up.on('data',b=>setTimeout(()=>{if(!client.destroyed)client.write(b);},latency));
   client.on('close',()=>{open.delete(client);up.destroy();});up.on('close',()=>client.destroy());
  });
 });
 state.port=await listen(server);
 state.cut=()=>{for(const c of open)c.destroy();};
 state.close=()=>{for(const c of open)c.destroy();return new Promise(r=>server.close(r));};
 return state;
}

export async function overlapHarness({root=process.env.MIRPANEL_OVERLAP_ROOT||here,customers=12}={}){
 process.env.MIRPANEL_CART_V2_TEST='1';
 const keys={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
 const f=await shopFixture({paymentConfig:{epointProductPaymentsEnabled:true,...keys}}),{pool,db}=f;
 const dir='mirpanel-admin/community/',files=fs.readdirSync(path.join(here,dir)).filter(n=>n.endsWith('.sql')&&!/rollback|verification/.test(n)).sort();
 await pool.query(db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 // Some migrations depend on others: two passes, already applied or unrelated files are ignored.
 for(let pass=0;pass<2;pass++)for(const n of files){try{await pool.query(db.read(dir+n));}catch{}}
 await createTeamStore(async()=>pool).create({login:'owner',role:'owner'},{login:'qa.staff',password:'Test-Pass-123',role:'staff'});
 const authSecret=crypto.randomBytes(48).toString('base64url'),users=[];
 for(let i=0;i<customers;i++){
  const id='overlap-'+i,token=crypto.randomBytes(24).toString('hex');
  await pool.query('insert into "user"(id,name,email,"emailVerified") values($1,$2,$3,true)',[id,'Numune '+i,'numune'+i+'@example.com']);
  await pool.query('insert into wallet_accounts(user_id,cents) values($1,599)',[id]);
  await pool.query(`insert into session(id,"userId",token,"expiresAt","createdAt","updatedAt") values($1,$2,$3,clock_timestamp()+interval '1 day',clock_timestamp(),clock_timestamp())`,[crypto.randomUUID(),id,token]);
  users.push({id,cookie:'__Secure-mirpanel_owner.session_token='+encodeURIComponent(token+'.'+crypto.createHmac('sha256',authSecret).update(token).digest('base64'))});
 }
 const pooler=await sessionPooler({host:f.connection.host,port:f.connection.port});
 const json=(r,v)=>{r.writeHead(200,{'Content-Type':'application/json'});r.end(JSON.stringify(v));};
 const rest=http.createServer(async(req,res)=>{for await(const _ of req);const p=new URL(req.url,'http://local').pathname;json(res,p.endsWith('/consume_payment_rate_limit')?{allowed:true}:p.endsWith('/inventory_snapshot')?await f.rpc('inventory_snapshot'):p.endsWith('/employee_system_ready')?5:p.includes('/rpc/')?null:[]);});
 const restBase='http://127.0.0.1:'+await listen(rest),privateKey='synthetic',servers=[];
 async function start(name){
  const probe=net.createServer(),port=await listen(probe);await new Promise(r=>probe.close(r));
  // Windows cannot deliver SIGTERM to a child, so the message raises the same process event.
  const code=`import fs from 'node:fs';import {createRequire} from 'node:module';
const pg=createRequire(${JSON.stringify(path.join(root,'mirpanel-admin/package.json'))})('pg');
// The proxy closing a socket is not the same as the child pool noticing the loss.
const pools=new Set(),connect=pg.Pool.prototype.connect;
pg.Pool.prototype.connect=function(...args){pools.add(this);return connect.apply(this,args);};
process.on('message',m=>{if(m==='SIGTERM')process.emit('SIGTERM');if(m==='pool-size')process.send({poolSize:[...pools].reduce((n,p)=>n+p.totalCount,0)});});const native=globalThis.fetch;
globalThis.fetch=(u,o)=>{const url=String(u?.url||u);return url.startsWith(${JSON.stringify(restBase)})||url.startsWith('http://127.0.0.1:')?native(u,o):url.includes('/contents/app.js')?Promise.resolve(Response.json({sha:'synthetic',content:fs.readFileSync('app.js').toString('base64')})):Promise.resolve(Response.json({message:'isolated'},{status:401}));};
await import(${JSON.stringify(pathToFileURL(path.join(root,'mirpanel-admin/server.mjs')).href)});`;
  const c=f.connection,url=`postgres://${c.user}${c.password?':'+encodeURIComponent(c.password):''}@127.0.0.1:${pooler.port}/${f.database}`;
  const env={...process.env,PORT:String(port),RENDER:'true',ADMIN_USERNAME:'synthetic-admin',ADMIN_PASSWORD:'Test-Pass-123',MIRPANEL_GITHUB_TOKEN:'synthetic',SUPABASE_URL:restBase,SUPABASE_SECRET_KEY:'synthetic',
   PAYMENT_ENCRYPTION_KEY_B64:keys.encryptionKey,PAYMENT_TOKEN_SECRET_B64:keys.tokenSecret,TEAM_SESSION_SECRET:'0'.repeat(64),RENDER_EXTERNAL_URL:'http://127.0.0.1:'+port,
   COMMUNITY_OWNER_ENABLED:'true',COMMUNITY_PUBLIC_ENABLED:'true',COMMUNITY_TEST:'true',COMMUNITY_ORIGIN:'https://mirpanel.com',COMMUNITY_DATABASE_URL:url,COMMUNITY_AUTH_SECRET:authSecret,
   COMMUNITY_GOOGLE_CLIENT_ID:'synthetic',COMMUNITY_GOOGLE_CLIENT_SECRET:'synthetic',EPOINT_PRIVATE_KEY:privateKey,EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',ORDER_MAIL_PROVIDER:'resend',RESEND_API_KEY:'synthetic'};
  delete env.DATABASE_URL;delete env.NODE_TEST_CONTEXT;
  const child=spawn(process.execPath,['--input-type=module','-e',code],{cwd:root,windowsHide:true,env,stdio:['ignore','pipe','pipe','ipc']});
  const s={name,port,base:'http://127.0.0.1:'+port,child,log:'',exit:null};servers.push(s);
  for(const out of [child.stdout,child.stderr])out.on('data',b=>{s.log+=b;});
  s.exited=new Promise(r=>child.on('exit',code=>{s.exit=code;r(code);}));
  s.sigterm=()=>child.send('SIGTERM');
  s.poolSize=()=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{child.off('message',read);reject(Error('No pool state from child'));},2000);
   function read({poolSize}){clearTimeout(timer);resolve(poolSize);}
   child.once('message',read);child.send('pool-size');
  });
  s.errors=()=>(s.log.match(/EMAXCONNSESSION|_FAILED XX000|Failed to get session|DATABASE_CONNECTION_UNAVAILABLE|WORKER_START_DEFERRED/g)||[]).length;
  for(let i=0;!s.log.includes('Mirpanel admin:');i++){if(s.exit!=null||i>250)throw Error('SERVER_START '+name+' '+s.log.slice(-1500));await sleep(100);}
  return s;
 }
 const headers=(user,extra={})=>({Origin:'https://mirpanel.com','Sec-Fetch-Site':'same-origin',Cookie:user.cookie,...extra});
 const catalog=JSON.parse(JSON.stringify(f.catalog));
 // One page of a customer asks for the balance, the cart price, the support chat and the wallet at once.
 const quoteItem=await(async()=>{const {extractAdminState}=await import('../../mirpanel-admin/core.mjs');const p=extractAdminState(fs.readFileSync(path.join(here,'app.js'),'utf8')).products.find(p=>p.active!==false&&p.plans?.some(x=>x.active!==false));return {productId:p.id,planIndex:p.plans.findIndex(x=>x.active!==false),quantity:1};})();
 const visits=[u=>['/api/payments/shop/wallet?summary=1',{}],u=>['/api/payments/shop/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[quoteItem]})}],u=>['/api/community/support/session',{}],u=>['/api/payments/shop/wallet',{}]];
 // Open loop: requests arrive at a fixed rate, whether or not earlier ones have been answered.
 async function load(pick,{seconds,rate}){
  const all=[],times=[],failures=[];let n=0;const until=Date.now()+seconds*1000,at=Date.now();
  while(Date.now()<until){
   while(n<Math.floor((Date.now()-at)/1000*rate/visits.length)*visits.length){
    const user=users[Math.floor(n/visits.length)%users.length],[url,init]=visits[n%visits.length](user);n++;
    const target=pick(),began=performance.now();
    all.push(fetch(target.base+url,{...init,headers:headers(user,init.headers),signal:AbortSignal.timeout(20000)}).then(async r=>{const body=await r.text();times.push(performance.now()-began);if(r.status>=400)failures.push(target.name+' '+url+' '+r.status+' '+body.slice(0,120));},e=>failures.push(target.name+' '+url+' '+(e.cause?.code||e.name))));
   }
   await sleep(5);
  }
  await Promise.all(all);times.sort((a,b)=>a-b);
  return {requests:n,failures,p50:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],max:times.at(-1)};
 }
 const callback=(server,ref,status='success')=>{
  const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+ref,transaction:'tx_'+ref,status,code:'000',operation_code:'100',amount:'5.00',currency:'AZN'})).toString('base64');
  return fetch(server.base+'/api/payments/epoint/result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,signature:crypto.createHash('sha1').update(privateKey+data+privateKey).digest('base64')}),signal:AbortSignal.timeout(40000)}).then(async r=>({status:r.status,body:await r.json()}));
 };
 return {f,pool,pooler,users,keys,start,load,headers,callback,catalog,servers,async close(){for(const s of servers)if(s.exit==null){s.child.kill();await s.exited;}await pooler.close();await new Promise(r=>{rest.closeAllConnections();rest.close(r);});await f.close();}};
}
