// Measures how long the panel is really used. Only times and the open section name leave the browser:
// no key values, no pointer positions, no screen contents.
export const IDLE=300000,PIECE=600000,EVERY=60000;
const DAY=86400000,BAKU=14400000,ORPHAN=180000,CLOCK_SLACK=5000,MAX_BATCH=50,MAX_KEPT=300;

export function createOnlineTime({send,member,store=null,page=()=>'',now=()=>Date.now(),steady=()=>performance.now(),id=()=>crypto.randomUUID()}){
 const prefix='mirpanel.online:'+member+':',tab=id(),key=prefix+tab;
 // clock = server time - this computer's time. Intervals are kept in server time, so a wrong clock is harmless.
 let clock=null,base=now()-steady(),span=null,queue=[],early=null,sentAt=-Infinity,busy=false,allowed=true,left=false;
 const time=()=>now()+clock;
 // The computer slept or its clock was changed: ask the server for the time before counting further.
 function checkClock(){
  const next=now()-steady();
  if(Math.abs(next-base)>CLOCK_SLACK){base=next;clock=null;sentAt=-Infinity;}
 }
 const pieceEnd=start=>Math.min(start+PIECE,(Math.floor((start+BAKU)/DAY)+1)*DAY-BAKU);
 // Counts up to t, but never past five minutes after the last action. Pieces are cut at Baku midnight.
 function advance(t){
  while(span){
   const stop=span.last+IDLE,cut=pieceEnd(span.start),until=Math.min(t,stop);
   if(until<cut){span.end=Math.max(span.end,until);if(t>=stop){queue.push(span);span=null;}return;}
   const {last,page:section}=span;
   queue.push({...span,end:cut});
   span=cut<stop?{id:id(),start:cut,end:cut,first:null,last,page:section}:null;
  }
 }
 function close(t){advance(t);if(span){queue.push(span);span=null;}}
 function act(t){
  if(span&&t<span.last-CLOCK_SLACK)close(span.end);
  advance(t);
  if(!span)span={id:id(),start:t,end:t,first:t,last:t,page:page()};
  else{span.last=Math.max(span.last,t);span.end=Math.max(span.end,t);span.first??=t;span.page=page();}
 }
 const pending=()=>[...queue,...(span?[span]:[])];
 function save(){
  queue=queue.slice(-MAX_KEPT);
  try{const spans=pending();if(spans.length)store?.setItem(key,JSON.stringify({at:now(),spans}));else store?.removeItem(key);}catch{}
 }
 // Intervals that a closed or crashed page of the same account could not send.
 function adopt(){
  try{
   const names=[];for(let i=0;i<store.length;i++)names.push(store.key(i));
   for(const name of names){
    if(!name?.startsWith(prefix)||name===key)continue;
    let saved=null;try{saved=JSON.parse(store.getItem(name));}catch{}
    if(saved&&Math.abs(now()-saved.at)<ORPHAN)continue;
    if(Array.isArray(saved?.spans))queue.push(...saved.spans);
    store.removeItem(name);
   }
  }catch{}
 }
 function setClock(serverTime,from,to){
  if(!Number.isFinite(serverTime)||clock!==null&&to-from>10000)return;
  const next=Math.round(serverTime-(from+to)/2);
  if(clock===null){
   // An interval that was already running is in server time and simply continues.
   clock=next;if(early){const {first,last}=early;early=null;act(first+clock);act(last+clock);}
   advance(time());
  }else if(Math.abs(next-clock)>CLOCK_SLACK){if(span)close(span.end);clock=next;}
 }
 async function signal({leave=false}={}){
  if(busy&&!leave)return;
  checkClock();
  if(clock!==null){advance(time());if(!leave)adopt();}
  const batch=(clock===null?[]:[...queue.slice(0,MAX_BATCH),...(span?[span]:[])]).map(x=>({...x}));
  save();sentAt=now();left=leave;busy=true;
  const from=now();
  try{
   const reply=await send({tab,leave,spans:batch},{leave});
   const status=reply?.status??200;
   if(status===401||status===403){allowed=false;if(clock!==null)close(time());}
   else if(status===200||status===400){
    // 400: the server will never accept these, keeping them would block the rest.
    queue=queue.filter(x=>!batch.some(y=>y.id===x.id&&y.end>=x.end&&y.last>=x.last));
    if(status===200){allowed=true;setClock(reply.serverTime,from,now());}
   }
  }catch{/* Kept in the browser and sent with the next signal. */}
  finally{busy=false;save();}
 }
 return {
  action(){
   if(!allowed)return;
   checkClock();
   if(clock===null){const t=now();early={first:early?.first??t,last:t};return;}
   act(time());
  },
  async tick(){
   checkClock();
   if(clock!==null){advance(time());if(span)save();}
   if(Math.abs(now()-sentAt)>=EVERY)await signal();
  },
  start:()=>signal(),
  leave:()=>signal({leave:true}),
  async back(){if(left)await signal();},
  pending
 };
}

export function mountOnlineTime({send,member,page}){
 let store=null;try{store=window.localStorage;}catch{}
 const counter=createOnlineTime({send,member,store,page});
 let actedAt=-Infinity,x=null,y=null;
 const act=event=>{
  if(!event.isTrusted)return;
  const t=performance.now();if(t-actedAt<1000)return;
  actedAt=t;counter.action();
 };
 for(const name of ['pointerdown','keydown','wheel','touchstart','touchmove'])document.addEventListener(name,act,{passive:true,capture:true});
 // Browsers repeat pointermove when the page changes under a resting mouse; only a changed position is a movement.
 // The position is compared here and never stored or sent.
 document.addEventListener('pointermove',event=>{
  if(event.screenX===x&&event.screenY===y)return;
  const known=x!==null;x=event.screenX;y=event.screenY;
  if(known)act(event);
 },{passive:true,capture:true});
 setInterval(()=>void counter.tick(),15000);
 document.addEventListener('visibilitychange',()=>void counter.tick());
 addEventListener('pagehide',()=>void counter.leave());
 addEventListener('pageshow',()=>void counter.back());
 void counter.start();
 return counter;
}
