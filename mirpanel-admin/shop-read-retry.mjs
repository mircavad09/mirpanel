// Idempotent shop reads only (quote, wallet, status). Purchases are never retried here.
export const TRANSIENT_CODES=new Set(['ECONNRESET','EPIPE','UND_ERR_SOCKET','ETIMEDOUT']);
export const isTransient=e=>TRANSIENT_CODES.has(e?.code)||/Connection terminated unexpectedly/.test(String(e?.message||''));
export async function retryRead(stage,run,{delays=[100,400],log=console.warn,wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 for(let attempt=0;;attempt++){
  try{return await run();}
  catch(e){if(!isTransient(e)||attempt>=delays.length)throw e;log('SHOP_UPSTREAM_RETRY',JSON.stringify({stage,attempt:attempt+1,code:e.code||'CONNECTION_TERMINATED'}));await wait(delays[attempt]);}
 }
}
