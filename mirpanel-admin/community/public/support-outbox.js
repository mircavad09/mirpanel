// Immutable snapshots on explicit submit; ordered network work per thread.
// Composing, navigation and the live feed never wait for an acknowledgement.
export function supportOutbox({transmit,accepted,changed=()=>{}}){
 const items=new Map(),tails=new Map();let generation=0,ordinal=0;
 function schedule(item){
  if(item.queued||item.sending)return;item.failed=false;item.queued=true;const turn=generation,key=item.queueKey||item.threadId||'new';
  const task=(tails.get(key)||Promise.resolve()).catch(()=>{}).then(async()=>{
   if(turn!==generation||!items.has(item.id))return;item.queued=false;item.sending=true;changed();
   try{const data=await transmit(item);if(turn!==generation)return;await accepted(item,data);items.delete(item.id);}
   catch(error){if(turn===generation){item.failed=true;item.error=error.message||'Göndəriş alınmadı.';}}
   finally{item.sending=false;if(turn===generation)changed();}
  });tails.set(key,task);void task.finally(()=>{if(tails.get(key)===task)tails.delete(key);});changed();
 }
 return {items,enqueue(value){const item={...value,id:value.id||crypto.randomUUID(),ordinal:++ordinal};items.set(item.id,item);schedule(item);return item;},retry(id){const item=items.get(id);if(item?.failed)schedule(item);},acknowledge(messages,sender){for(const m of messages||[])if(m.sender===sender&&m.client_id)items.delete(m.client_id);},clear(){generation++;items.clear();tails.clear();},idle:()=>Promise.all([...tails.values()])};
}
