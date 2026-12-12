// Idempotent shop reads only (quote, wallet, status). Purchases are never retried here.
export const TRANSIENT_CODES=new Set(['ECONNRESET','EPIPE','ETIMEDOUT','ECONNREFUSED','EAI_AGAIN','UND_ERR_SOCKET','UND_ERR_CLOSED','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT']);
const TRANSIENT_TEXT=/fetch failed|socket hang up|other side closed|Connection terminated unexpectedly|ECONNRESET|EPIPE|ETIMEDOUT|UND_ERR_SOCKET|UND_ERR_CLOSED/i;
// Walk the error, its cause chain and AggregateError members (undici, pg, supabase-js wrappers).
function* chain(e,depth=0){if(!e||depth>5)return;yield e;if(Array.isArray(e.errors))for(const x of e.errors)yield* chain(x,depth+1);if(e.cause&&e.cause!==e)yield* chain(e.cause,depth+1);}
export function transientCode(e){
 for(const x of chain(e)){
  if(typeof x!=='object')continue;
  for(const v of [x.code,x.errno,x.cause?.code])if(typeof v==='string'&&TRANSIENT_CODES.has(v))return v;
  // supabase-js turns a network failure into {message:'TypeError: fetch failed', details:'...ECONNRESET...'}.
  const text=[x.message,x.details].filter(v=>typeof v==='string').join(' ');if(TRANSIENT_TEXT.test(text))return (text.match(/ECONNRESET|EPIPE|ETIMEDOUT|UND_ERR_[A-Z_]+/)||[])[0]||(/Connection terminated/i.test(text)?'CONNECTION_TERMINATED':'FETCH_FAILED');
 }
 return null;
}
export const isTransient=e=>!!transientCode(e);
// The shape of an error for diagnostics: names and codes only, never message text, amounts or people.
export function errorShape(e,source){return {name:e?.name||null,code:typeof e?.code==='string'?e.code:null,causeCode:typeof e?.cause?.code==='string'?e.cause.code:null,errno:e?.errno??null,syscall:e?.syscall||null,source,transient:transientCode(e)};}
export async function retryRead(stage,run,{delays=[100,300,800],log=console.warn,wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 for(let attempt=0;;attempt++){
  try{return await run(attempt);}
  catch(e){const code=transientCode(e);if(!code||attempt>=delays.length)throw e;log('SHOP_UPSTREAM_RETRY',JSON.stringify({stage,attempt:attempt+1,code,causeCode:typeof e?.cause?.code==='string'?e.cause.code:null}));await wait(delays[attempt]);}
 }
}
