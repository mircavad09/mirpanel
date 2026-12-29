// Every heavy helper process (receipt check, image re-encoding) shares the server's 512 MB. They used to have
// separate limits, so seven could run at once. Now one queue serves the whole server: a request waits its turn
// instead of being refused. Receipts belong to a payment and go before profile and banner pictures.
export const CHILD_LIMIT=1;
const WAIT_MS=25000,QUEUE_LIMIT=60;
let running=0,alive=0;const waiting=[];
const next=()=>{while(running<CHILD_LIMIT&&waiting.length){const task=waiting.shift();clearTimeout(task.timer);running++;task.start();}};
export const childStats=()=>({running,waiting:waiting.length,alive});
export function trackChild(child){alive++;let open=true;const gone=()=>{if(open){open=false;alive--;}};child.once('close',gone);child.once('error',gone);return child;}
export async function withChildTurn(work,{first=false,busy=()=>Object.assign(Error('Server məşğuldur. Bir az sonra yenidən cəhd edin.'),{status:503,code:'CHILD_QUEUE_BUSY'}),waitMs=WAIT_MS}={}){
 await new Promise((resolve,reject)=>{
  if(waiting.length>=QUEUE_LIMIT)return reject(busy());
  const task={first,start:resolve};
  task.timer=setTimeout(()=>{waiting.splice(waiting.indexOf(task),1);reject(busy());},waitMs);
  const at=first?waiting.findIndex(other=>!other.first):-1;
  if(at<0)waiting.push(task);else waiting.splice(at,0,task);
  next();
 });
 try{return await work();}finally{running--;next();}
}
