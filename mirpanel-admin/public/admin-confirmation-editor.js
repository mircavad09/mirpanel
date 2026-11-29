(()=>{'use strict';
 if(window.MirpanelConfirmationEditor)return;
 const fields=['orderConfirmationDescription','orderConfirmationFooterText'],sizes=new WeakMap();let frame;
 function fit(el){if(!el||!el.getClientRects().length)return;const width=el.clientWidth;if(!width)return;const old=sizes.get(el)||{},scroll=el.scrollTop,css=getComputedStyle(el),minimum=parseFloat(css.minHeight)||110,maximum=parseFloat(css.maxHeight)||720;
 el.style.height='auto';const height=Math.min(maximum,Math.max(minimum,el.scrollHeight+parseFloat(css.borderTopWidth)+parseFloat(css.borderBottomWidth),old.manual||0));el.style.height=height+'px';el.scrollTop=scroll;sizes.set(el,{...old,width,height});
 }
 function refresh(){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>fields.forEach(id=>fit(document.getElementById(id))));}
 for(const id of fields){const el=document.getElementById(id);if(!el)continue;el.wrap='soft';el.addEventListener('input',()=>fit(el));let before;
 el.addEventListener('pointerdown',()=>{before=el.getBoundingClientRect().height;});window.addEventListener('pointerup',()=>{if(before===undefined)return;const height=el.getBoundingClientRect().height;if(Math.abs(height-before)>2){sizes.set(el,{...sizes.get(el),manual:height,height});}before=undefined;});
 const ro=new ResizeObserver(()=>{const old=sizes.get(el);if(el.clientWidth&&old?.width!==el.clientWidth)refresh();});ro.observe(el);
 }
 document.addEventListener('mirpanel:product-render',()=>{for(const id of fields){const el=document.getElementById(id);if(el)sizes.delete(el);}refresh();});
 document.addEventListener('toggle',refresh,true);document.addEventListener('click',e=>{if(e.target.closest('.productEditorNav'))refresh();});window.addEventListener('resize',refresh);
 window.MirpanelConfirmationEditor={refresh};refresh();
})();
