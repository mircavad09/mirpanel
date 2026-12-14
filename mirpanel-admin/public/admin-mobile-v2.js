// Phone layout for the admin shell (owner, staff, seller): ⚙ menu with AZ/EN + Tənzimləmələr (+ owner actions),
// 🔔 live-support sound popover, left drawer with backdrop and scroll lock, collapsible filters.
// Only acts at ≤768px; on wider screens every moved element goes back to its place (desktop unchanged).
// Also (all widths): hides the empty "Admin təsdiqi gözlənilir" box and fills an empty pending counter.
(()=>{
 if(window.MirpanelMobileV2)return;
 const mq=matchMedia('(max-width:768px)');
 const i18n=()=>window.MirpanelTeam?window.MirpanelTeamI18n:null;
 const tr=(az,en)=>i18n()?.lang()==='en'?en:az;
 const el=(tag,attrs={},text)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(text!=null)e.textContent=text;return e;};
 const homes=new Map();
 const park=(node,target)=>{if(!node||node.parentElement===target)return;if(!homes.has(node)){const mark=document.createComment('mv2');node.before(mark);homes.set(node,mark);}target.append(node);};
 const unpark=()=>{for(const [node,mark] of homes){if(mark.isConnected)mark.replaceWith(node);}homes.clear();};
 let gear,bell,menu,bellMenu,backdrop;
 const closePops=except=>{for(const [m,b] of [[menu,gear],[bellMenu,bell]])if(m&&m!==except){m.classList.remove('mv2Open');b?.setAttribute('aria-expanded','false');}};
 function header(){
  const h=document.querySelector('.adminMenuHeader');if(!h)return;
  if(!gear){
   gear=el('button',{type:'button',class:'mv2Gear','aria-haspopup':'true','aria-expanded':'false','aria-label':tr('Tənzimləmələr','Settings'),'data-team-no-translate':''},'⚙');
   bell=el('button',{type:'button',class:'mv2Bell','aria-expanded':'false','aria-pressed':'false','aria-label':tr('Canlı dəstək · səs','Live support · sound'),'data-team-no-translate':''},'🔔');
   menu=el('div',{class:'mv2Menu',role:'menu','data-team-no-translate':''});bellMenu=el('div',{class:'mv2Menu mv2BellMenu'});
   const toggle=(m,b)=>e=>{e.stopPropagation();const open=!m.classList.contains('mv2Open');closePops();m.classList.toggle('mv2Open',open);b.setAttribute('aria-expanded',String(open));};
   gear.onclick=toggle(menu,gear);bell.onclick=toggle(bellMenu,bell);
   document.addEventListener('click',e=>{if(!e.target.closest?.('.mv2Menu,.mv2Gear,.mv2Bell'))closePops();});
   document.addEventListener('keydown',e=>{if(e.key==='Escape')closePops();});
   document.body.append(menu,bellMenu);
  }
  if(!bell.isConnected)h.append(bell);
  const compactDrawer=document.documentElement.classList.contains('mpDrawerShell');
  const gearTarget=(compactDrawer&&matchMedia('(max-width:400px)').matches&&window.MirpanelTeam)?document.querySelector('.mpDrawerFoot'):h;
  if(gearTarget&&gear.parentElement!==gearTarget)gearTarget.append(gear);
  const menuHost=gearTarget===h?document.body:document.getElementById('adminSidebar');
  if(menuHost&&menu.parentElement!==menuHost)menuHost.append(menu);
  // Team: AZ/EN + Tənzimləmələr. Owner: Yenilə / Yayımla and the save status.
  const team=h.querySelector(':scope>.teamControls'),actions=h.querySelector(':scope>.headerActions'),sound=h.querySelector(':scope>.ps-notifications');
  if(team)park(team,menu);if(actions&&!window.MirpanelTeam)park(actions,menu);
  if(sound)park(sound,bellMenu);
  const s=bellMenu.querySelector('.ps-notifications');bell.hidden=!s&&!window.MirpanelTeam;
  let notificationSettings=bellMenu.querySelector('.mpNotificationSettings');
  if(!s&&window.MirpanelTeam&&!notificationSettings){
   notificationSettings=el('button',{type:'button',class:'btn mpNotificationSettings'},tr('Bildiriş ayarları','Notification settings'));
   notificationSettings.onclick=()=>{closePops();window.MirpanelTeamV2?.openSettings('email');};bellMenu.append(notificationSettings);
  }
  if(s)notificationSettings?.remove();
  if(s){const on=s.querySelector('button[aria-pressed]')?.getAttribute('aria-pressed')==='true';bell.setAttribute('aria-pressed',String(on));}
  gear.hidden=!menu.children.length;
 }
 // Drawer: the existing menu toggles .mobileMenuOpen; add the backdrop, scroll lock and outside-click close.
 function drawer(){
  const side=document.getElementById('adminSidebar');if(!side)return;
  if(!backdrop){backdrop=el('div',{class:'mv2Backdrop','aria-hidden':'true'});document.body.append(backdrop);
   backdrop.addEventListener('click',()=>{const c=side.querySelector('.mobileMenuClose');if(c)c.click();else document.querySelector('.mobileMenuToggle')?.click();});}
  const open=(mq.matches||document.documentElement.classList.contains('mpDrawerShell'))&&side.classList.contains('mobileMenuOpen');
  backdrop.classList.toggle('mv2Open',open);document.documentElement.classList.toggle('mv2DrawerOpen',open);
  const c=side.querySelector('.mobileMenuClose');if(c&&!c.getAttribute('aria-label'))c.setAttribute('aria-label',tr('Menyunu bağla','Close menu'));
 }
 // Filters: collapsed behind "Filtrlər ▾ (n)" on phones.
 const defaults=new WeakMap();
 function filters(){
  for(const form of document.querySelectorAll('#paymentOrderFilters')){
   // Default = the value written in the markup (selected option / value attribute), not what a loader set later.
   defaults.set(form,new Map([...form.querySelectorAll('select,input')].map(f=>[f,f.type==='checkbox'?f.defaultChecked:f.tagName==='SELECT'?([...f.options].find(o=>o.defaultSelected)||f.options[0])?.value??'':f.defaultValue])));
   let btn=form.previousElementSibling?.classList.contains('mv2FilterToggle')?form.previousElementSibling:null;
   if(!btn){btn=el('button',{type:'button',class:'btn mv2FilterToggle','aria-expanded':'false','aria-controls':form.id||''});form.before(btn);form.classList.add('mv2Filters','mv2Collapsed');
    btn.onclick=()=>{const open=form.classList.toggle('mv2Collapsed')===false;btn.setAttribute('aria-expanded',String(open));paintFilter(form,btn);};
    form.addEventListener('submit',()=>{if(mq.matches){form.classList.add('mv2Collapsed');btn.setAttribute('aria-expanded','false');}});}
   paintFilter(form,btn);
  }
 }
 function paintFilter(form,btn){
  const d=defaults.get(form),n=[...(d||[])].filter(([f,v])=>f.isConnected&&!f.closest('[hidden]')&&(f.type==='checkbox'?f.checked:f.value)!==v).length;
  const label=tr('Filtrlər','Filters')+' '+(form.classList.contains('mv2Collapsed')?'▾':'▴'),text=label+(n?' ('+n+')':'');
  if(btn.dataset.text!==text){btn.dataset.text=text;btn.replaceChildren(el('span',{},label),...(n?[el('b',{'aria-label':n+' '+tr('aktiv filtr','active filters')},String(n))]:[]));}
 }
 // Copy icon: no text on phones, but a readable name for screen readers.
 function copyButtons(){}
 // A5: the "Admin təsdiqi gözlənilir" queue is not shown while it is empty (or not loaded / not allowed).
 function review(){
  const box=document.getElementById('employeeReviewSection');if(!box)return;
  const n=Number(String(document.getElementById('employeeReviewCount')?.textContent||'').replace(/\D+/g,'')||0);
  const hide=!(n>0);if(box.hidden!==hide)box.hidden=hide;
 }
 // A6: pending counter from the filtered list when the summary did not fill it.
 function counter(){
  const info=document.getElementById('paymentOrdersPageInfo');if(!info||!info.textContent.trim())return;
  const m=info.textContent.match(/·\s*(\d+)/),total=m?m[1]:String(document.querySelectorAll('#paymentOrdersList [data-payment-order-id]').length);
  for(const id of ['paymentDeliveryCount','paymentPendingTabCount']){const n=document.getElementById(id);if(!n)continue;const t=n.textContent.trim();
   if((t===''||t==='—'||n.dataset.mv2Filled)&&t!==total){n.textContent=total;n.dataset.mv2Filled='1';}}
 }
 let wasMobile=null,queued=false;
 function apply(){
  queued=false;
  const drawerShell=document.documentElement.classList.contains('mpDrawerShell');
  if(mq.matches||drawerShell)header();
  if(mq.matches){filters();copyButtons();}
  else if(wasMobile&&!drawerShell){unpark();closePops();}
  wasMobile=mq.matches;drawer();review();counter();
 }
 const schedule=()=>{if(!queued){queued=true;requestAnimationFrame(apply);}};
 new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','aria-pressed','hidden']});
 mq.addEventListener('change',()=>{for(const f of document.querySelectorAll('.mv2Filters'))f.classList.toggle('mv2Collapsed',mq.matches);apply();});
 matchMedia('(max-width:400px)').addEventListener('change',()=>{closePops();apply();});
 document.addEventListener('input',e=>{const f=e.target.closest?.('.mv2Filters');if(f){const b=f.previousElementSibling;if(b?.classList.contains('mv2FilterToggle'))paintFilter(f,b);}});
 document.addEventListener('change',e=>{const f=e.target.closest?.('.mv2Filters');if(f){const b=f.previousElementSibling;if(b?.classList.contains('mv2FilterToggle'))paintFilter(f,b);}});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply);else apply();
 window.MirpanelMobileV2={apply};
 // Keyboard: lift the sticky support composer by the part of the screen the keyboard covers.
 const vv=window.visualViewport;if(vv){const kb=()=>{const h=mq.matches?Math.max(0,Math.round(innerHeight-vv.height-vv.offsetTop)):0;document.documentElement.style.setProperty('--mv2-kb',h+'px');};vv.addEventListener('resize',kb);vv.addEventListener('scroll',kb);kb();}
})();
