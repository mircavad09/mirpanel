// Server-side Claude calls (Messages API). The key comes only from env ANTHROPIC_API_KEY and never
// leaves the server. Tests replace fetch; no real API call happens there.
export const ANTHROPIC_URL='https://api.anthropic.com/v1/messages';
export const TRANSLATE_MODEL='claude-haiku-5-5';
export const ASSIST_MODEL='claude-sonnet-5-5';
const fail=(message,code,status=503)=>Object.assign(Error(message),{code,status});
let fetchImpl=(...a)=>globalThis.fetch(...a);
// Tests only: swap the transport.
export function setAnthropicFetch(fn){fetchImpl=fn||((...a)=>globalThis.fetch(...a));}
export const aiAvailable=(env=process.env)=>typeof env.ANTHROPIC_API_KEY==='string'&&env.ANTHROPIC_API_KEY.trim().length>0;

// One request; returns the text blocks joined. Throws {code:'AI_UNAVAILABLE'|'AI_FAILED'|'AI_REFUSED'}.
export async function claudeText({model,system,messages,maxTokens=2048,effort,format,thinking,fallback=false,timeout=30000,includeUsage=false,telemetry},env=process.env){
 if(!aiAvailable(env))throw fail('AI hazırda əlçatan deyil.','AI_UNAVAILABLE');
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeout);
 const body={model,max_tokens:maxTokens,messages,...(system?{system}:{})};
 if(thinking)body.thinking=thinking;
 if(effort||format)body.output_config={...(effort?{effort}:{}),...(format?{format}:{})};
 const headers={'x-api-key':env.ANTHROPIC_API_KEY.trim(),'anthropic-version':'2023-06-01','content-type':'application/json'};
 // Sonnet 5.5: server-side fallback on a safety refusal.
 if(fallback){headers['anthropic-beta']='server-side-fallback-2026-07-01';body.fallbacks='default';}
 const started=performance.now();
 let requestId=null,code=null,status=null;
 try{
  const r=await fetchImpl(ANTHROPIC_URL,{method:'POST',headers,body:JSON.stringify(body),signal:ctl.signal});
  status=r.status??null;
  const id=r.headers?.get('request-id');
  requestId=/^req_[a-z0-9_-]{1,100}$/i.test(id||'')?id:null;
  const d=await r.json().catch(()=>null);
  if(!r.ok)throw fail('AI sorğusu alınmadı.','AI_FAILED',502);
  if(d?.stop_reason==='refusal')throw fail('AI bu sorğuya cavab vermədi.','AI_REFUSED',502);
  // Usage only: model and token counts. Never the text, the key or customer data.
  const usage={input_tokens:Number(d?.usage?.input_tokens)||0,output_tokens:Number(d?.usage?.output_tokens)||0};
  if(!telemetry)console.log('AI_USAGE '+JSON.stringify({model,...usage}));
  const text=(Array.isArray(d?.content)?d.content:[]).filter(b=>b?.type==='text').map(b=>b.text).join('').trim();
  if(!text)throw fail('AI boş cavab verdi.','AI_FAILED',502);
  return includeUsage?{text,usage}:text;
 }catch(e){code=ctl.signal.aborted?'AI_TIMEOUT':(/^AI_[A-Z_]+$/.test(e.code||'')?e.code:'AI_FAILED');if(ctl.signal.aborted)throw fail('AI cavabı gecikdi.','AI_TIMEOUT',504);if(e.code)throw e;throw fail('AI sorğusu alınmadı.','AI_FAILED',502);}
 finally{clearTimeout(timer);if(telemetry)console.info(telemetry,JSON.stringify({requestId,model,latencyMs:Math.round(performance.now()-started),status,code}));}
}

// Simple fixed-window limiter in memory: n requests per window per key.
export function rateLimiter(n,windowMs,now=()=>Date.now()){
 const hits=new Map();
 return key=>{const t=now(),list=(hits.get(key)||[]).filter(x=>t-x<windowMs);if(list.length>=n){hits.set(key,list);return false;}list.push(t);hits.set(key,list);if(hits.size>5000)hits.delete(hits.keys().next().value);return true;};
}
