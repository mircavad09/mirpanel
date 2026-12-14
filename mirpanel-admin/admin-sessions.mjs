import crypto from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
const transient=e=>/^08|^(53300|57P0[123]|55P03|57014|PGRST00[0-3]|ECONNRESET|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|AbortError|TimeoutError)$/.test(e?.code||e?.cause?.code||e?.name||'')||
 /^(502|503|504)$/.test(String(e?.status||''))||/timeout|failed to fetch|fetch failed|connection terminated/i.test(String(e?.message||''));
export const ADMIN_IDLE_MS=60*60*1000;
// Only hashed bearer IDs are stored. Password changes invalidate existing sessions.
export function createAdminSessions({client,username,password,secret,now=Date.now,wait=delay}){
 const memory=new Map();
 const hash=id=>crypto.createHash('sha256').update(id).digest('hex');
 const binding=crypto.createHmac('sha256',secret||password).update(JSON.stringify([username,password])).digest('hex');
 const csrf=id=>crypto.createHmac('sha256',secret||password).update('admin-csrf:'+id).digest('hex');
 async function action(kind,id){
  if(!/^[a-f0-9]{64}$/.test(id||''))return null;
  const session=await actionHash(kind,hash(id));
  return session&&{...session,csrfToken:csrf(id)};
 }
 async function actionHash(kind,key){
  if(!/^[a-f0-9]{64}$/.test(key||''))return null;
  if(client){
   for(let attempt=0;;attempt++){
    let response;
    try{response=await client.rpc('admin_session_action',{p_action:kind,p_hash:key,p_binding:binding});}
    catch(error){response={error};}
    if(!response.error)return response.data?.expiresAt?{role:'admin',expiresAt:Date.parse(response.data.expiresAt)}:null;
    if(kind==='read'&&attempt===0&&(transient(response.error)||transient(response))){await wait(300);continue;}
    throw Object.assign(Error('Admin sessiya xidməti cavab vermir. Yenidən cəhd edin.'),{status:503,code:'ADMIN_SESSION_STORE_UNAVAILABLE'});
   }
  }
  // Isolated installations without a configured database only. Production uses RPC.
  let row=memory.get(key);
  if(kind==='revoke'){memory.delete(key);return null;}
  if(kind==='create')row={expiresAt:now()+ADMIN_IDLE_MS};
  else if(!row||row.expiresAt<=now()){memory.delete(key);return null;}
  else if(kind==='touch')row.expiresAt=now()+ADMIN_IDLE_MS;
  memory.set(key,row);return {...row,role:'admin'};
 }
 return {scope:id=>({hash:hash(id),binding}),create:async()=>{const id=crypto.randomBytes(32).toString('hex');return{id,session:await action('create',id)};},read:id=>action('read',id),readHash:key=>actionHash('read',key),touch:id=>action('touch',id),revoke:id=>action('revoke',id)};
}
