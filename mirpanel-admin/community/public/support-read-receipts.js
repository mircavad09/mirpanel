export function receiptVisible(rect, viewport) {
 const height=Math.min(rect.height,viewport.bottom-viewport.top);
 return height>0&&rect.right>viewport.left&&rect.left<viewport.right&&
  Math.min(rect.bottom,viewport.bottom)-Math.max(rect.top,viewport.top)>=height/2;
}

export function createReadQueue(send, ready, {schedule=setTimeout,cancel=clearTimeout}={}) {
 let pending=new Map(),running=false,timer,failures=0,generation=0;
 const add=(key,value)=>{if(!pending.has(key)||value>pending.get(key))pending.set(key,value);};
 const flush=async()=>{
  if(running||timer!=null||!ready()||!pending.size)return;
  const batch=pending,turn=generation;pending=new Map();running=true;
  try{await send(batch);if(turn===generation)failures=0;}
  catch{
   if(turn===generation){
    for(const [key,value] of batch)add(key,value);
    timer=schedule(()=>{timer=null;void flush();},Math.min(30000,1000*2**Math.min(failures++,5)));
   }
  }finally{running=false;void flush();}
 };
 const clear=()=>{cancel(timer);timer=null;};
 return {add,flush,wake(){clear();void flush();},reset(){generation++;pending.clear();failures=0;clear();}};
}
