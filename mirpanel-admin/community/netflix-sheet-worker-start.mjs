// Retry only worker initialization, never an order or a room allocation.
const starting=new WeakMap();
export function startNetflixSheetWorker(poolFactory,start,{wait=ms=>new Promise(r=>setTimeout(r,ms)),report=(...args)=>console.info(...args),signal}={}){
 if(starting.has(poolFactory))return starting.get(poolFactory);
 const run=(async()=>{for(let attempt=0;!signal?.aborted;attempt++){
  try{await start(await poolFactory());report('NETFLIX_ROOM_SHEET_WORKER_READY');return true;}
  catch(error){const code=String(error?.code||error?.name||'UNKNOWN').replace(/[^A-Z0-9_]/gi,'').slice(0,50);report('NETFLIX_ROOM_SHEET_START_RETRY',code);await wait(Math.min(60000,2000*2**Math.min(attempt,5)));}
 }return false;})();starting.set(poolFactory,run);return run;
}
