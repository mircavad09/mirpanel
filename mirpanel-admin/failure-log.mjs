// The reason behind a 5xx answer, without anything a customer typed: a database message can quote a value and a
// thrown text can quote an input, so only the error class, its code, the database object and our own source line are kept.
const last=new Map(),GAP=60000,LIMIT=100;
const word=value=>typeof value==='string'&&/^[\w.:-]{1,80}$/.test(value)?value:undefined;
export function failureReason(error){
 const own=String(error?.stack||'').split('\n').find(line=>/^\s*at /.test(line)&&!/node_modules|node:/.test(line));
 const at=own?.match(/([\w.-]+\.m?js):(\d+):\d+\)?$/);
 // A programming mistake names an identifier or a property, never a stored value.
 const name=word(error?.name)||'Error';
 const missing=/^(?:ReferenceError|TypeError)$/.test(name)?String(error.message).match(/^([\w$.]{1,60}) is not (?:defined|a function|iterable)$|\(reading '([\w$]{1,60})'\)$/):null;
 return Object.fromEntries(Object.entries({name,code:word(error?.code),schema:word(error?.schemaName),routine:word(error?.routine),table:word(error?.table),column:word(error?.column),
  missing:missing?.[1]||missing?.[2],at:at?at[1]+':'+at[2]:undefined,cause:error?.cause?failureReason({...error.cause,name:error.cause.name,message:error.cause.message,stack:error.cause.stack,cause:undefined}).code:undefined}).filter(([,value])=>value!==undefined));
}
// One line per address and reason a minute.
export function logFailure(route,error,{now=Date.now,write=console.warn}={}){
 const text=JSON.stringify({route,...failureReason(error)}),at=now();
 if(last.get(text)>at-GAP)return false;
 if(last.size>=LIMIT)last.clear();
 last.set(text,at);write('REQUEST_FAILED '+text);return true;
}
