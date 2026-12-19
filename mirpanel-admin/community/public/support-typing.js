export function typingIndicator(node){
 let timer;
 return (until,label)=>{
  clearTimeout(timer);
  const remaining=Date.parse(until)-Date.now();
  node.hidden=!Number.isFinite(remaining)||remaining<=0;
  if(node.hidden)return;
  node.textContent=label;
  timer=setTimeout(()=>{node.hidden=true;},Math.min(remaining,15000));
 };
}

export function typingReporter(api){
 let id,updated=0,active=false;
 return (threadId,typing)=>{
  if(!threadId||document.hidden)return;
  const now=Date.now();
  if(id===threadId&&(now-updated<15000||!typing&&!active))return;
  id=threadId;active=typing;updated=now;
  void api('typing',{threadId,active:typing}).catch(()=>{if(id===threadId)updated=0;});
 };
}
