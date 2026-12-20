const idleLimit=120000;
const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

// A lease is scoped to an authenticated operator and browser tab.
export function createSupportViewers(now=Date.now){
 const tabs=new Map();
 function prune(at){
  for(const [key,entry] of tabs)if(entry.touched+600000<=at)tabs.delete(key);
 }
 function update(actor,tab,turn,threadId,idle,profile){
  if(!uuid.test(tab||'')||!Number.isSafeInteger(turn)||turn<1)return;
  const at=now(),key=actor+':'+tab,previous=tabs.get(key);
  prune(at);
  if(previous&&turn<previous.turn)return;
  if(!profile&&threadId&&(!previous||previous.turn!==turn||previous.threadId!==threadId))return;
  if(threadId&&(!Number.isFinite(idle)||idle<0||idle>=idleLimit))return;
  const same=previous?.threadId===threadId&&previous.until>at;
  tabs.set(key,{actor,turn,threadId,profile:profile||previous?.profile,since:same?previous.since:at,
   until:threadId?at+idleLimit-idle:at,touched:at,typingUntil:same?previous.typingUntil:0});
  if(tabs.size>2000)tabs.delete(tabs.keys().next().value);
 }
 function typing(actor,threadId,active){
  for(const entry of tabs.values())if(entry.actor===actor&&entry.threadId===threadId)entry.typingUntil=active?now()+15000:0;
 }
 function close(threadId){
  for(const entry of tabs.values())if(entry.threadId===threadId){entry.threadId=null;entry.until=0;}
 }
 function snapshot(ids){
  const at=now(),requested=new Set(ids),result=Object.create(null),seen=new Map();
  prune(at);
  for(const entry of tabs.values()){
   if(!entry.threadId||entry.until<=at||!requested.has(entry.threadId))continue;
   const key=entry.threadId+':'+entry.actor,prior=seen.get(key);
   if(prior){prior.since=Math.min(prior.since,entry.since);prior.until=Math.max(prior.until,entry.until);prior.typingUntil=Math.max(prior.typingUntil,entry.typingUntil);continue;}
   const item={key:entry.actor,...entry.profile,since:entry.since,until:entry.until,typingUntil:entry.typingUntil};
   seen.set(key,item);(result[entry.threadId]??=[]).push(item);
  }
  return result;
 }
 return {update,typing,close,snapshot};
}
export const supportViewers=createSupportViewers();
