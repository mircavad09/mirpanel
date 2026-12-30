// Real server.mjs on a throwaway test database for team-shell checks. Synthetic data only.
import fs from 'node:fs';import http from 'node:http';import crypto from 'node:crypto';import {spawn} from 'node:child_process';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
// The next test may need the same port: wait until this server has really gone.
async function stopped(child){
 if(child.exitCode!==null||child.signalCode!==null)return;
 const gone=new Promise(resolve=>child.once('exit',resolve)),force=setTimeout(()=>child.kill('SIGKILL'),5000);
 child.kill();await gone;clearTimeout(force);
}
export async function startTeamShell({port=55464,syntheticOwnerEmail=null,prepare=null,clockFile=null,liveCatalog=false}={}){
 const f=await shopFixture(),{pool,shop,id,method,rpc,db}=f;
 await pool.query(db.read('mirpanel-admin/community/order-delivery-migration.sql'));
 for(const m of ['supabase/migrations/202611090911_fulfillment_cancellation.sql'])await pool.query(db.read(m));
 // The full server init expects the production community schema: apply every community migration
 // (twice, since some depend on others); failures of already-applied or unrelated files are ignored.
 const dir='mirpanel-admin/community/',files=fs.readdirSync(dir).filter(n=>n.endsWith('.sql')&&!/rollback|verification/.test(n)).sort();
 for(let pass=0;pass<2;pass++)for(const n of files){try{await pool.query(db.read(dir+n));}catch{}}
 await pool.query("insert into community_profiles(user_id,display_name,phone) values('a','Sintetik Müştəri','+994500000001') on conflict(user_id) do update set display_name=excluded.display_name");
 const hash='a'.repeat(64),orders={};
 for(const productId of ['ordinary','unlimited']){
  const q=await shop.quote({},[{productId,planIndex:0,quantity:1}],hash);
  const card=await shop.checkout({user:'a'},hash,{items:[{productId,planIndex:0,quantity:1,termsVersion:q.items[0].termsVersion}],mode:'card',methodId:method,requestId:id(),consentAccepted:true});
  const receipt={path:'cart/'+card.id+'/synthetic.png',mimeType:'image/png',size:3,sha256:crypto.createHash('sha256').update('abc').digest('hex')};f.files.set(receipt.path,Buffer.from('abc'));
  await shop.savedReceipt({user:'a'},hash,'cart',card.id,receipt);const o=await shop.submit({user:'a'},hash,card.id);
  await rpc('approve_payment_order_v7',[o.orderId,null,'synthetic-admin']);orders[productId]=o.orderId;
 }
 const topup=id();await pool.query("insert into mirpanel_community.wallet_topups(id,user_id,request_id,requested_cents,method_id,status,submitted_at) values($1,'a',$2,400,$3,'reviewing',now())",[topup,id(),method]);
 const store=createTeamStore(async()=>pool),owner={login:'owner',role:'owner'};
 await store.create(owner,{login:'qa.staff',password:'Synthetic-staff-1',role:'staff'});
 await store.create(owner,{login:'qa.seller.a',password:'Synthetic-seller-1',role:'seller',products:['ordinary']});
 await store.create(owner,{login:'qa.seller.b',password:'Synthetic-seller-2',role:'seller',products:['unlimited']});
 if(prepare)await prepare(pool);
 // Supabase REST stand-in: admin sessions in memory, payment_orders read from the test database.
 const sessions=new Map(),json=(r,s,v,h={})=>{r.writeHead(s,{'Content-Type':'application/json',...h});r.end(JSON.stringify(v));};
 const upstream=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://local');let raw='';for await(const b of req)raw+=b;
  if(u.pathname==='/rest/v1/rpc/admin_session_action'){const p=JSON.parse(raw),key=p.p_hash+':'+p.p_binding;let row=sessions.get(key);if(p.p_action==='revoke'){sessions.delete(key);return json(res,200,null);}if(p.p_action==='create'||p.p_action==='touch'&&row){row={expiresAt:new Date(Date.now()+3600000).toISOString()};sessions.set(key,row);}return json(res,200,row||null);}
  if(u.pathname==='/rest/v1/rpc/consume_payment_rate_limit')return json(res,200,{allowed:true});
  if(u.pathname==='/rest/v1/rpc/employee_system_ready')return json(res,200,5);
  // Other RPCs run against the test database when the function exists there.
  if(u.pathname.startsWith('/rest/v1/rpc/')){const name=u.pathname.slice(13);if(!/^[a-z0-9_]+$/.test(name))return json(res,400,{});const args=raw?JSON.parse(raw):{},keys=Object.keys(args).filter(k=>/^[a-z0-9_]+$/.test(k));
   const exists=(await pool.query("select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1",[name])).rowCount;if(!exists)return json(res,200,null);
   try{const {rows}=await pool.query('select public.'+name+'('+keys.map((k,i)=>k+'=>$'+(i+1)).join(',')+') as v',keys.map(k=>Array.isArray(args[k])?args[k]:args[k]&&typeof args[k]==='object'?JSON.stringify(args[k]):args[k]));return json(res,200,rows[0]?.v??null);}catch(e){console.error('HARNESS_RPC_FAIL',name,e.message);return json(res,400,{message:e.message,code:e.code});}}
  if(u.pathname==='/rest/v1/payment_orders'){
   let sql="select o.*,o.checkout_snapshot->'items' as cart_items,o.checkout_snapshot->>'productId' as snapshot_product,null::jsonb as payment_methods,'[]'::jsonb as payment_reservations from public.payment_orders o where true";const args=[];
   for(const [k,v] of u.searchParams){
    if(k==='id'&&v.startsWith('eq.')){args.push(v.slice(3));sql+=` and o.id=$${args.length}`;}
    if(k==='id'&&v.startsWith('in.(')){args.push(v.slice(4,-1).split(',').map(x=>x.replace(/"/g,'')));sql+=` and o.id=any($${args.length}::uuid[])`;}
    if(k==='status'&&v.startsWith('eq.')){args.push(v.slice(3));sql+=` and o.status=$${args.length}`;}
    if(k==='status'&&v.startsWith('in.(')){args.push(v.slice(4,-1).split(','));sql+=` and o.status=any($${args.length})`;}
   }
   const {rows}=await pool.query(sql+' order by created_at desc',args);
   const single=String(req.headers.accept||'').includes('vnd.pgrst.object');
   return json(res,200,single?rows[0]||null:rows,{'Content-Range':`0-${Math.max(rows.length-1,0)}/${rows.length}`});
  }
  return json(res,200,[]);}catch(e){json(res,500,{message:String(e.message)});}
 });
 await new Promise(r=>upstream.listen(0,'127.0.0.1',r));const authBase='http://127.0.0.1:'+upstream.address().port,base='http://127.0.0.1:'+port;
 const url=new URL('postgres://localhost');Object.assign(url,{hostname:f.connection.host,port:String(f.connection.port),username:f.connection.user,password:f.connection.password||'',pathname:'/'+f.database});
 const password=crypto.randomBytes(18).toString('base64url'),authSecret=crypto.randomBytes(48).toString('base64url');
 const encryptionKey=crypto.randomBytes(32).toString('base64'),tokenSecret=crypto.randomBytes(32).toString('base64');
 const serverUrl=new URL('../mirpanel-admin/server.mjs',import.meta.url).href;
 // clockFile: milliseconds added to the server's Date.now(), re-read while it runs.
 const code=`import fs from 'node:fs';if(${JSON.stringify(clockFile)}){const real=Date.now;let shift=0;setInterval(()=>{try{shift=Number(fs.readFileSync(${JSON.stringify(clockFile)},'utf8'))||0;}catch{}},25).unref();Date.now=()=>real()+shift;}${liveCatalog?"const raw=fs.readFileSync('app.js'),catalogFile={type:'file',encoding:'base64',size:raw.length,sha:(await import('node:crypto')).createHash('sha1').update('blob '+raw.length+String.fromCharCode(0)).update(raw).digest('hex'),content:raw.toString('base64')};":''}const native=globalThis.fetch;globalThis.fetch=(u,o)=>String(u?.url||u).startsWith(${JSON.stringify(authBase)})?native(u,o):String(u?.url||u).includes('/contents/app.js')?Promise.resolve(Response.json(${liveCatalog?'catalogFile':"{sha:'synthetic',content:fs.readFileSync('app.js').toString('base64')}"})):Promise.resolve(Response.json({message:'isolated'},{status:401}));if(${JSON.stringify(syntheticOwnerEmail)}){const {registerHooks}=await import('node:module');registerHooks({load(url,ctx,next){const entry=next(url,ctx);return url.endsWith('/community/owner-auth.mjs')?{...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,\"export const OWNER_EMAIL='\"+${JSON.stringify(syntheticOwnerEmail)}+\"';\")}:entry;}});}await import(${JSON.stringify(serverUrl)});`;
 const logs=[];
 const env={...process.env,PORT:String(port),ADMIN_USERNAME:'synthetic-admin',ADMIN_PASSWORD:password,MIRPANEL_GITHUB_TOKEN:'synthetic',SUPABASE_URL:authBase,SUPABASE_SECRET_KEY:'synthetic',PAYMENT_ENCRYPTION_KEY_B64:encryptionKey,PAYMENT_TOKEN_SECRET_B64:tokenSecret,TEAM_SESSION_SECRET:crypto.randomBytes(32).toString('hex'),COOKIE_SECURE:'false',RENDER_EXTERNAL_URL:base,COMMUNITY_OWNER_ENABLED:'true',COMMUNITY_PUBLIC_ENABLED:'true',COMMUNITY_TEST:'true',COMMUNITY_ORIGIN:'http://127.0.0.1:55464',COMMUNITY_DATABASE_URL:url.href,COMMUNITY_AUTH_SECRET:authSecret,COMMUNITY_GOOGLE_CLIENT_ID:'synthetic',COMMUNITY_GOOGLE_CLIENT_SECRET:'synthetic'};
 const child=spawn(process.execPath,['--input-type=module','-e',code],{windowsHide:true,env,stdio:['ignore','pipe','pipe']});
 child.stderr.on('data',b=>logs.push(String(b)));child.stdout.on('data',b=>logs.push(String(b)));
 try{
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs.join('').slice(-800))),25000);const check=()=>{if(logs.join('').includes('Mirpanel admin:')){clearTimeout(t);resolve();}};child.stdout.on('data',check);child.on('exit',()=>reject(Error('SERVER_EXIT '+logs.join('').slice(-1500))));});
 }catch(e){child.kill();upstream.close();await f.close();throw e;}
 return {base,pid:child.pid,f,pool,orders,topup,authSecret,security:createPaymentSecurity({encryptionKey,tokenSecret}),ownerLogin:{username:'synthetic-admin',password},logs,async close(){await stopped(child);upstream.close();await f.close();}};
}
