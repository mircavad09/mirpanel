// Immutable snapshots on explicit submit; ordered network work per thread.
const imageRetries=[1000,3000,7000];
const isImage=item=>!!item.draft?.file;
const keyFor=item=>item.queueKey||item.threadId||'new';
const retryable=error=>!error.status||[408,425,429].includes(error.status)||error.status>=500;

export function supportOutbox({transmit,accepted,exitSend,changed=()=>{},strictOrder=false,startReady=false,sleep,wait=sleep|| (ms=>new Promise(resolve=>setTimeout(resolve,ms)))}){
 const items=new Map(),tails=new Map();let generation=0,ordinal=0;
 const blocked=item=>strictOrder&&[...items.values()].some(previous=>
  previous.ordinal<item.ordinal&&keyFor(previous)===keyFor(item)&&(!previous.failed||!isImage(previous)&&!isImage(item)));
 function next(key){
  const item=[...items.values()].find(p=>keyFor(p)===key&&!p.failed&&!blocked(p));
  if(item)schedule(item);
 }
 function schedule(item){
  if(item.queued||item.sending)return;
  item.failed=false;item.error='';item.queued=true;
  const turn=generation,key=keyFor(item),active=()=>turn===generation&&items.has(item.id);
  const prior=tails.get(key)||Promise.resolve();
  const earlier=[...items.values()].filter(p=>p.ordinal<item.ordinal&&keyFor(p)===key);
  const ready=startReady&&item.threadId&&item.payload&&earlier.every(p=>p.sending&&!p.failed&&!p.waiting&&p.payload);
  const run=async()=>{
   if(!active())return;
   item.queued=false;
   if(!ready&&blocked(item))return;
   item.sending=true;changed();
   try{
    for(let attempt=0;active();attempt++){
     try{
      const data=await transmit(item);
      if(!active())return;
      items.delete(item.id);await accepted(item,data);break;
     }catch(error){
      if(!active())return;
      const delay=imageRetries[attempt];
      if(delay&&retryable(error)){item.waiting=true;await wait(delay);item.waiting=false;continue;}
      item.failed=true;
      item.error=isImage(item)?error.status===413?'Şəkil çox böyükdür.':retryable(error)?'İnternet zəifdir, yenidən cəhd edin.':error.message:error.message||'Göndəriş alınmadı.';
      break;
     }
    }
   }finally{
    item.sending=false;
    if(turn===generation){if(strictOrder)next(key);changed();}
   }
  };
  const task=ready?Promise.all([prior.catch(()=>{}),run()]):prior.catch(()=>{}).then(run);
  tails.set(key,task);
  void task.finally(()=>{if(tails.get(key)===task)tails.delete(key);});
  changed();
 }
 return {
  items,
  enqueue(value){const item={...value,id:value.id||crypto.randomUUID(),ordinal:++ordinal};items.set(item.id,item);schedule(item);return item;},
  retry(id){const item=items.get(id);if(item?.failed)schedule(item);},
  flush(){for(const item of items.values())if(!item.failed&&!item.onExit&&(!item.sending||item.waiting)&&exitSend?.(item)!==false)item.onExit=true;},
  acknowledge(messages,sender){for(const m of messages||[])if(m.sender===sender&&m.client_id){const item=items.get(m.client_id);items.delete(m.client_id);if(strictOrder&&item&&!item.sending)next(keyFor(item));}},
  clear(){generation++;items.clear();tails.clear();},
  idle:async()=>{do{await Promise.all([...tails.values()]);}while(strictOrder&&tails.size);}
 };
}
