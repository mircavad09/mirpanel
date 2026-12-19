export const pollDelay=(hidden,idleMs,interval=15000)=>hidden?null:Math.max(interval,idleMs>=120000?60000:15000);

// Real-time events and direct user actions do not go through this fallback.
export function visiblePoll(run,{interval=15000}={}){
 let timer,stopped=false,running=false,last=Date.now();
 const activity=()=>{const idle=Date.now()-last>=120000;last=Date.now();if(idle&&!running)arm();};
 function arm(){
  clearTimeout(timer);
  const delay=pollDelay(document.hidden,Date.now()-last,interval);
  if(!stopped&&!running&&delay!==null)timer=setTimeout(async()=>{
   if(document.hidden||stopped)return;
   running=true;
   try{await run();}catch{}finally{running=false;arm();}
  },delay);
 }
 const visibility=()=>{if(!document.hidden)last=Date.now();arm();};
 for(const event of ['pointerdown','keydown','touchstart','scroll'])window.addEventListener(event,activity,{passive:true});
 document.addEventListener('visibilitychange',visibility);
 arm();
 return ()=>{stopped=true;clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);
  for(const event of ['pointerdown','keydown','touchstart','scroll'])window.removeEventListener(event,activity);};
}
