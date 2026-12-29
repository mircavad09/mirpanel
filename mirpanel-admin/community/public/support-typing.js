import {supportMessage} from './support-chat-ui.js?v=ds-1';

export function typingBubble(){
 let active,timer;
 function clear(){clearTimeout(timer);active?.node.remove();active=null;}
 return {
  clear,
  show(log,until,{threadId,after,sender,name,avatarUrl,className,dotsOnly=false}){
   const remaining=Date.parse(until)-Date.now();
   if(!Number.isFinite(remaining)||remaining<=0){clear();return;}
   if(active&&(active.threadId!==threadId||active.sender!==sender||active.name!==name||active.avatarUrl!==avatarUrl))clear();
   if(!active){
    const node=supportMessage({id:'welcome',sender,name,avatarUrl,body:''},{className});
    node.classList.add('support-typing-bubble');
    node.removeAttribute('data-message-id');
    node.setAttribute('role','status');
    node.setAttribute('aria-label',name+' yazır');
    node.querySelector('.sc-author').textContent=name;
    node.querySelector('.sc-meta')?.remove();
    node.querySelector('.sc-message-actions')?.remove();
    const text=node.querySelector('.sc-bubble p');
    const dots=document.createElement('span');
    dots.className='support-typing-dots';dots.setAttribute('aria-hidden','true');
    for(let i=0;i<3;i++)dots.append(document.createElement('i'));
    if(dotsOnly){text.append(dots);node.classList.add('is-dots-only');}
    else text.append(dots,' yazır');
    if(sender==='bot'){
     const logo=document.createElement('img');
     logo.className='sc-avatar';logo.src='/community-assets/mirpanel-ai-logo.svg';logo.alt='';logo.width=logo.height=24;
     node.prepend(logo);
    }
    active={node,threadId,after,sender,name,avatarUrl};
   }
   if(active.node.parentNode!==log)log.append(active.node);
   clearTimeout(timer);timer=setTimeout(clear,Math.min(remaining,25000));
  },
  take(message,threadId){
   if(!active||active.threadId!==threadId||active.sender!==message.sender||BigInt(message.seq)<=active.after)return null;
   const node=active.node;
   clearTimeout(timer);active=null;
   return node;
  }
 };
}

export function typingReporter(api){
 let id,updated=0,active=false;
 const report=(threadId,typing)=>{
  if(!threadId||document.hidden)return;
  const now=Date.now();
  if(id===threadId&&(now-updated<12000||!typing&&!active))return;
  id=threadId;active=typing;updated=now;
  void api('typing',{threadId,active:typing}).catch(()=>{if(id===threadId)updated=0;});
 };
 // A sent message ends the state on the server, so the next letter is reported at once.
 report.sent=()=>{id=null;active=false;};
 return report;
}
