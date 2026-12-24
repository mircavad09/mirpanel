import {setTimeout as wait} from 'node:timers/promises';
import {startupSchema} from './community/schema-setup.mjs';
import {runInBackground} from './database-pool.mjs';

export function startupUnavailable(pathname,ready){
 if(ready||!pathname.startsWith('/api/'))return null;
 return {code:'SCHEMA_NOT_READY',error:pathname.startsWith('/api/payments/')
  ?'Ödəniş müvəqqəti əlçatmazdır, bir az sonra yenidən cəhd edin'
  :'Server hazırlanır. Bir az sonra yenidən cəhd edin.'};
}

export function createDeployStartup({prepare,workers=[],retryMs=30000,delay=()=>10000+Math.floor(Math.random()*10001),gapMs=500,maxStartMs=5000,log=console}){
 const abort=new AbortController(),signal=abort.signal;
 let ready=false,starting;
 const tasks=[],stops=[];
 const safeName=value=>/^[a-z0-9-]+$/.test(value??'')?value:'startup';
 async function prepareAndStart(){
  while(!signal.aborted){
   try{await runInBackground(()=>startupSchema(prepare,signal));break;}
   catch(error){
    if(signal.aborted)return;
    log.warn('SCHEMA_DEFERRED name='+safeName(error.schemaName));
    await wait(retryMs,undefined,{signal});
   }
  }
  if(signal.aborted)return;
  ready=true;
  for(const {stop} of workers)if(stop)stops.push(stop);
  // One worker after another, on the background share of the connections: the first minute after a deploy
  // belongs to customers. A slow start (an index build) does not hold back the workers after it.
  tasks.push((async()=>{
   await wait(delay(),undefined,{signal});
   for(const {name,start} of workers){
    if(signal.aborted)return;
    const task=runInBackground(async()=>{
     const cleanup=await start(signal);
     if(typeof cleanup==='function'){
      if(signal.aborted)await cleanup();else stops.push(cleanup);
     }
    },safeName(name)).catch(()=>{if(!signal.aborted)log.warn('WORKER_START_DEFERRED name='+safeName(name));});
    tasks.push(task);
    await Promise.race([task,wait(maxStartMs,undefined,{signal})]);
    await wait(gapMs,undefined,{signal});
   }
  })().catch(()=>{}));
 }
 return {
  ready:()=>ready&&!signal.aborted,
  start(){return starting??=prepareAndStart().catch(()=>{if(!signal.aborted)log.warn('SCHEMA_DEFERRED name=startup');});},
  async stop(){
   abort.abort();ready=false;
   await Promise.allSettled([starting,...tasks,...stops.map(stop=>Promise.resolve().then(stop))]);
  }
 };
}

export function installDeployShutdown(server,startup,closePool,{deadline=25000,closeStreams=()=>{},exit=code=>process.exit(code)}={}){
 let stopping;
 return ()=>{
  if(stopping)return stopping;
  const cap=setTimeout(()=>{server.closeAllConnections();exit(1);},deadline);
  stopping=(async()=>{
   const http=new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
   // Live streams never finish by themselves; the browser reconnects to the new server. Requests that have
   // started keep their connection until they are answered.
   const idle=setInterval(()=>server.closeIdleConnections?.(),250);
   server.closeIdleConnections?.();
   await Promise.allSettled([http,startup.stop(),Promise.resolve().then(closeStreams)]);
   clearInterval(idle);
   try{await closePool();clearTimeout(cap);exit(0);}catch{clearTimeout(cap);exit(1);}
  })();
  return stopping;
 };
}
