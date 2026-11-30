// Handle-only pointer sorting; the existing editor owns data and persistence.
(() => {
 const mounts=new WeakMap();
 function mount(host,{move}){
  mounts.get(host)?.();const controller=new AbortController(),signal=controller.signal;let drag=null,raf=0;
  const rows=()=>[...host.querySelectorAll(':scope > .planRow')];
  function clear(){for(const r of rows())r.classList.remove('packageDropBefore','packageDropAfter');}
  function target(){if(!drag)return;clear();const others=rows().filter(r=>r!==drag.row);let chosen=others.find(r=>drag.y<r.getBoundingClientRect().top+r.getBoundingClientRect().height/2);const after=!chosen;chosen||=others.at(-1);drag.target=chosen?.dataset.planId;drag.after=after;chosen?.classList.add(after?'packageDropAfter':'packageDropBefore');}
  function tick(){if(!drag?.active)return;const y=drag.y,edge=64,delta=y<edge?-Math.min(20,(edge-y)/3):y>innerHeight-edge?Math.min(20,(y-innerHeight+edge)/3):0;if(delta){let n=host.parentElement;while(n&&!(n.scrollHeight>n.clientHeight&&/auto|scroll/.test(getComputedStyle(n).overflowY)))n=n.parentElement;(n||document.scrollingElement).scrollBy(0,delta);target();}raf=requestAnimationFrame(tick);}
  function end(commit=false){if(!drag)return;const d=drag;drag=null;cancelAnimationFrame(raf);clear();d.row.classList.remove('packageDragging');d.ghost?.remove();document.body.classList.remove('packageSortActive');if(d.handle.hasPointerCapture?.(d.pointer))d.handle.releasePointerCapture(d.pointer);if(commit&&d.active&&d.target)move(d.row.dataset.planId,d.target,d.after);}
  host.addEventListener('click',e=>{if(e.target.closest('[data-package-handle]')){e.preventDefault();e.stopPropagation();}},{capture:true,signal});
  host.addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-package-handle]');if(!handle||e.button!==0||drag)return;const row=handle.closest('.planRow');if(!row||!host.contains(row))return;e.preventDefault();e.stopPropagation();drag={row,handle,pointer:e.pointerId,y:e.clientY,startX:e.clientX,startY:e.clientY,active:false};handle.focus({preventScroll:true});handle.setPointerCapture(e.pointerId);},{signal});
  host.addEventListener('pointermove',e=>{if(!drag||drag.pointer!==e.pointerId)return;drag.y=e.clientY;if(!drag.active){if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<6)return;drag.active=true;const ghost=document.createElement('div');ghost.className='packageSortGhost';ghost.textContent=drag.row.querySelector('[data-package-title]').textContent;ghost.style.width=Math.min(drag.row.getBoundingClientRect().width,innerWidth-24)+'px';drag.ghost=ghost;document.body.append(ghost);drag.row.classList.add('packageDragging');document.body.classList.add('packageSortActive');raf=requestAnimationFrame(tick);}e.preventDefault();drag.ghost.style.left=Math.max(8,Math.min(innerWidth-drag.ghost.offsetWidth-8,e.clientX-30))+'px';drag.ghost.style.top=Math.max(4,e.clientY-24)+'px';target();},{signal});
  host.addEventListener('pointerup',e=>{if(drag?.pointer===e.pointerId){e.preventDefault();end(true);}},{signal});host.addEventListener('pointercancel',()=>end(false),{signal});host.addEventListener('lostpointercapture',()=>end(false),{signal});document.addEventListener('keydown',e=>{if(e.key==='Escape')end(false);},{signal});window.addEventListener('blur',()=>end(false),{signal});
  mounts.set(host,()=>{end(false);controller.abort();});
 }
 window.MirpanelPackageSort={mount};
})();
