// Keyed DOM reconciliation, not page reloads. No network calls or session touches.
(()=>{'use strict';
 const attrs=['data-payment-order-id','data-review-order-id','data-canonical-order','data-user-id','data-live-key','data-product-id','data-unit','data-live-group'],selector=attrs.filter(a=>a!=='data-live-group').map(a=>'['+a+']').join(','),dirty=new WeakSet(),notices=new WeakMap();
 const key=e=>{if(e?.nodeType!==1)return'';for(const a of attrs)if(e.hasAttribute(a))return a+':'+e.getAttribute(a);if(e.id)return'id:'+e.id;if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)){const row=e.closest(selector),field=e.name||e.getAttribute('data-note')||e.getAttribute('data-quantity');if(row&&field)return'control:'+key(row)+':'+field;}return'';};
 document.addEventListener('input',e=>dirty.add(e.target),true);document.addEventListener('change',e=>dirty.add(e.target),true);
 function anchor(root){const rows=[...root.querySelectorAll(selector)].filter(e=>e.getClientRects().length),visible=rows.find(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.top<innerHeight;})||rows.find(e=>{const r=e.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight;});return visible?{element:visible,id:attrs.map(a=>visible.getAttribute(a)).find(Boolean),index:rows.indexOf(visible),key:key(visible),top:visible.getBoundingClientRect().top,rows}:null;}
 function message(root,text){let p=root.parentElement.querySelector(':scope > [data-live-message]');if(!p){p=document.createElement('p');p.dataset.liveMessage='';p.setAttribute('role','status');root.before(p);}p.textContent=text;}
 function preserve(root,work){if(!root)return work();const a=anchor(root),x=scrollX,y=scrollY;const scrolls=[];for(let p=root;p&&p!==document.body;p=p.parentElement)if(p.scrollHeight>p.clientHeight&&/(auto|scroll)/.test(getComputedStyle(p).overflowY))scrolls.push([p,p.scrollTop]);
  const restore=()=>{if(!a){scrollTo(x,y);for(const[p,t]of scrolls)p.scrollTop=t;return;}let next=[...root.querySelectorAll(selector)].find(e=>key(e)===a.key);
   if(!next){
    const current=new Map([...root.querySelectorAll(selector)].map(row=>[key(row),row]));
    const neighbors=[...a.rows.slice(a.index+1),...a.rows.slice(0,a.index).reverse()];
    next=neighbors.map(row=>current.get(key(row))).find(Boolean)??[...current.values()][a.index];
   }
   if(next){for(const[p]of scrolls){if(p.contains(next)){p.scrollTop+=next.getBoundingClientRect().top-a.top;break;}}const delta=next.getBoundingClientRect().top-a.top;if(Math.abs(delta)>0.5)scrollBy(0,delta);}else scrollTo(x,y);
  };const result=work();if(result?.then)return result.finally(restore);restore();return result;
 }
 function update(root,markup,skip){if(!root)return;return preserve(root,()=>{
  const template=document.createElement('template');if(typeof markup==='string')template.innerHTML=markup;else for(const n of markup)template.content.append(n);
  const pool=new Map([...root.querySelectorAll('*')].map(e=>[key(e),e]).filter(([k])=>k));
  function patch(old,fresh){if(old.nodeType!==1){if(old.nodeValue!==fresh.nodeValue)old.nodeValue=fresh.nodeValue;return;}
   if(skip?.(old,fresh))return;
   const edited=dirty.has(old)||old===document.activeElement,control=/^(INPUT|TEXTAREA|SELECT)$/.test(old.tagName),open=old.tagName==='DETAILS'?old.open:null;
   for(const a of[...old.attributes])if(!fresh.hasAttribute(a.name)&&!(edited&&['value','checked','selected'].includes(a.name))&&a.name!=='open')old.removeAttribute(a.name);
   for(const a of fresh.attributes)if(!(edited&&['value','checked','selected'].includes(a.name))&&a.name!=='open'&&old.getAttribute(a.name)!==a.value)old.setAttribute(a.name,a.value);
   for(const p of['onclick','onchange','oninput','onsubmit'])if(fresh[p])old[p]=fresh[p];
   if(!(control&&edited)&&old.type!=='file'){children(old,fresh);if(control){old.value=fresh.value;if(old.tagName==='INPUT')old.checked=fresh.checked;}}
   if(open!==null)old.open=open;
  }
  function children(parent,fresh){let cursor=parent.firstChild;const keep=new Set();for(const n of[...fresh.childNodes]){const k=key(n);let match=k?pool.get(k):cursor&&!key(cursor)&&cursor.nodeType===n.nodeType&&cursor.nodeName===n.nodeName?cursor:null;if(match&&match.nodeName!==n.nodeName)match=null;if(!match)match=n.cloneNode(false);if(match!==cursor)parent.insertBefore(match,cursor);keep.add(match);patch(match,n);cursor=match.nextSibling;}for(const n of[...parent.childNodes])if(!keep.has(n))n.remove();}
  children(root,template.content);
 });}
 function notice(root,count,onShow,label='Yeni qeydlər var'){let b=notices.get(root);if(!count){b?.remove();notices.delete(root);return;}if(!b){b=document.createElement('button');b.type='button';b.className='btn primary';b.style.cssText='min-height:44px;max-width:100%;white-space:normal;position:sticky;top:8px;z-index:5;display:block';b.dataset.liveNew='';notices.set(root,b);root.before(b);}b.textContent=label+' · '+count;b.onclick=async()=>{await onShow();b.remove();notices.delete(root);root.scrollIntoView({block:'start'});};}
 // Copying for every order card: the clipboard first, then the old way that iPhone Safari and refused pages still allow.
 async function copy(text){
  try{await navigator.clipboard.writeText(text);return true;}catch{}
  const focus=document.activeElement,box=document.createElement('textarea');
  box.value=text;box.readOnly=true;box.setAttribute('aria-hidden','true');box.style.cssText='position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
  (document.querySelector('dialog[open]')||document.body).append(box);
  let done=false;
  try{box.focus({preventScroll:true});box.setSelectionRange(0,text.length);done=document.execCommand('copy');}catch{}
  box.remove();focus?.focus?.({preventScroll:true});return done;
 }
 const words={az:['Kopyalandı','Kopyalama alınmadı. Mətni basılı saxlayıb əl ilə kopyalayın.'],en:['Copied','Could not copy. Press and hold the text to copy it.']},timers=new WeakMap();
 // The answer stands where the finger is: on the button itself, or beside the order number.
 async function copyFrom(button,text,english=false){
  const [good,bad]=words[english?'en':'az'],done=await copy(text),host=button.closest('.moBox,.moHead')||button.parentElement;
  host.querySelector('.moCopyFailed')?.remove();
  if(!done){const p=document.createElement('p');p.className='moCopyFailed';p.setAttribute('role','alert');p.textContent=bad;host.append(p);setTimeout(()=>p.remove(),6000);return false;}
  const name=button.querySelector('em');clearTimeout(timers.get(button));
  if(name){name.dataset.word??=name.textContent;name.textContent=good;timers.set(button,setTimeout(()=>{name.textContent=name.dataset.word;},1500));}
  else{button.querySelector('.moCopied')?.remove();const note=document.createElement('span');note.className='moCopied';note.setAttribute('role','status');note.textContent=good;button.append(note);timers.set(button,setTimeout(()=>note.remove(),1500));}
  return true;
 }
 // Open "Ətraflı" needs the whole width; a class is cheaper than :has() on every card.
document.addEventListener('toggle',event=>{const info=event.target;if(info.classList?.contains('moInfo'))info.closest('.moBody')?.classList.toggle('isWide',info.open);},true);
window.MirpanelCopy={copy,from:copyFrom,icon:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/></svg>'};
 window.AdminLive={update,preserve,anchor,notice,isDirty:e=>dirty.has(e),clearDirty:e=>dirty.delete(e),message};
})();
