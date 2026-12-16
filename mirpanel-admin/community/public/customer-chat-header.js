export const customerHeaderIdleMs=10*60*1000;
export function customerHeaderOperator(thread,now=Date.now()){
 if(thread?.status==='closed'||thread?.mode!=='agent')return null;
 const last=Date.parse(thread.lastCustomerAt);
 return Number.isFinite(last)&&now-last>=customerHeaderIdleMs?null:thread.operator;
}
