const minutes=new Map(),allowed=/^(?:pg|rest|rpc|storage):[a-z0-9_]{1,64}$/;
export function recordEgress(source,bytes,calls=1,now=Date.now()){
 if(!allowed.test(source))return;
 const minute=Math.floor(now/60000);
 let bucket=minutes.get(minute);
 if(!bucket){for(const key of minutes.keys())if(key<minute-59)minutes.delete(key);minutes.set(minute,bucket=new Map());}
 if(!bucket.has(source)&&bucket.size>=128)source=source.split(':')[0]+':other';
 const row=bucket.get(source)||{bytes:0,calls:0,unknown:0};
 row.bytes+=Number.isSafeInteger(bytes)&&bytes>=0?bytes:0;
 row.calls+=calls;if(bytes==null)row.unknown+=calls;
 bucket.set(source,row);
}
export function egressStats(now=Date.now()){
 const sources=Object.create(null),minute=Math.floor(now/60000);
 for(const [key,bucket] of minutes)if(key>=minute-59&&key<=minute)for(const [name,row] of bucket){
  const total=sources[name]??=( {bytes:0,calls:0,unknown:0} );
  total.bytes+=row.bytes;total.calls+=row.calls;total.unknown+=row.unknown;
 }
 return {windowMinutes:60,scope:'current process; measured response bodies and PostgreSQL data rows, excluding transport overhead',sources};
}
export async function measureSupabaseFetch(input,init,send=fetch){
 const result=await send(input,init);
 const path=new URL(input?.url||input).pathname,match=path.match(/^\/rest\/v1\/(rpc\/)?([a-z0-9_]{1,64})\/?$/);
 const label=match?(match[1]?'rpc:':'rest:')+match[2]:path.startsWith('/storage/v1/')?'storage:response':null;
 if(label){
  const length=result.headers.get('content-length');
  recordEgress(label,(!result.body||String(init?.method||input?.method).toUpperCase()==='HEAD')?0:length!==null&&/^\d+$/.test(length)?Number(length):null);
 }
 return result;
}
export function instrumentPg(pool){
 pool.on?.('connect',client=>{
  let bytes=0;
  client.connection?.on('dataRow',row=>{bytes+=Number(row.length)+1||0;});
  client.connection?.prependListener('readyForQuery',()=>{
   const query=client._getActiveQuery?.()||client._activeQuery;
   if(!query)return;
   const relation=String(query.text||'').match(/\b(?:from|into|update)\s+(?:(?:public|mirpanel_community)\.)?"?([a-z0-9_]{1,64})\b/i)?.[1]?.toLowerCase()||'other';
   recordEgress('pg:'+relation,bytes);bytes=0;
  });
 });
}
