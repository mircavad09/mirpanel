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

 // Decorate only added/updated tables and dialogs. Payment and role logic stay in their existing handlers.
 const root=document.documentElement;
 // Shared so asynchronous list updates can bail out before touching editors.
 const dirtyForms=new WeakSet();
 for(const name of ['input','change'])document.addEventListener(name,event=>{
  const form=event.target.closest?.('form[data-admin-preserve]');
  if(form)dirtyForms.add(form);
 },true);
 document.addEventListener('reset',event=>dirtyForms.delete(event.target),true);
 window.MirpanelAdminEditorActive=(scope=document)=>{
  if(document.querySelector('dialog[open],#modal:not(.hidden)'))return true;
  const active=document.activeElement;
  if(active?.matches('input,textarea,select,[contenteditable=true]')&&scope.contains(active))return true;
  return [...scope.querySelectorAll('form[data-admin-preserve]')].some(form=>!form.closest('[hidden],.hidden,details:not([open])')&&dirtyForms.has(form));
 };
 const profileTabsObserved=new WeakSet();
 function profileTabHints(){
  if(!mq.matches)return;
  for(const tabs of document.querySelectorAll('.wallet-users .wu-tabs')){
   const update=()=>{tabs.dataset.mpScrollEnd=String(tabs.scrollLeft+tabs.clientWidth>=tabs.scrollWidth-2);};
   if(!profileTabsObserved.has(tabs)){profileTabsObserved.add(tabs);tabs.addEventListener('scroll',update,{passive:true});}
   update();
  }
 }
 let refreshPosition;
 function compactFilterActions(){
  const button=document.querySelector('.mv2FilterToggle'),refresh=document.getElementById('paymentOrdersRefresh');
  if(!mq.matches){
   if(refreshPosition?.marker.isConnected)refreshPosition.marker.replaceWith(refreshPosition.refresh);
   refreshPosition=null;return;
  }
  if(!button||!refresh||refreshPosition?.refresh===refresh)return;
  const marker=document.createComment('order refresh');refresh.before(marker);button.before(refresh);
  refreshPosition={marker,refresh};
 }
 const compactCards=new Map();
 // Move existing elements, not copies: original delegated click handlers,
 // permission checks and data are preserved. Restore on a desktop resize.
 function compactOrders(){
  for(const [card,state] of compactCards){
   if(mq.matches&&card.isConnected)continue;
   for(const [node,marker] of state.moved)if(marker.isConnected)marker.replaceWith(node);
   state.menu.remove();state.cancelNote?.remove();card.classList.remove('mpCompactOrder','mpTerminalOrder');compactCards.delete(card);
  }
  if(!mq.matches)return;
  for(const card of document.querySelectorAll('.paymentOrderAdminCard[data-payment-order-id]')){
   if(compactCards.has(card))continue;
   const body=card.querySelector('.paymentOrderCardDetails'),actions=body?.querySelector('.paymentOrderActions');
   if(!body||!actions)continue;
   const moved=[];
   const details=el('details',{class:'mpOrderExtra'}),menu=el('details',{class:'mpOrderMenu'});
   details.append(el('summary',{},'Ətraflı məlumat'));menu.append(el('summary',{'aria-label':'Əlavə əməliyyatlar'},'⋯'));
   const move=(node,target)=>{const marker=document.createComment('mobile layout');node.before(marker);target.append(node);moved.push([node,marker]);};
   compactCards.set(card,{moved,details,menu});
   card.classList.add('mpCompactOrder');
   for(const dl of [...body.children].filter(node=>node.matches('dl:not(.paymentCancellationArchive)'))){
    for(const row of [...dl.children]){
     const label=(row.querySelector(':scope > dt > span')||row.querySelector(':scope > dt'))?.textContent.trim();
     if(label==='Epoint'){
      const copy=row.querySelector('[data-copy-epoint-rrn]');
      if(copy){
       const buttonLabel=copy.getAttribute('aria-label');
       if(!buttonLabel)copy.setAttribute('aria-label','RRN kopyala');
       for(let node=copy.nextSibling;node;){
        const next=node.nextSibling;
        if(node.textContent.trim())move(node,details);
        node=next;
       }
      }
     }
     if(label&&!['Məhsul','Müştəri','Ödəniş üsulu','Epoint'].includes(label))move(row,details);
    }
   }
   for(const node of body.querySelectorAll(':scope > .paymentFieldHelp,:scope > .paymentCancellationArchive,.paymentOrderMoney > div > small,.paymentOrderCostEvidence,.paymentFulfillmentActions > small'))move(node,details);
   for(const node of body.querySelectorAll('[data-order-procurement-cost],[data-completed-refund],[data-cancel-fulfillment]'))move(node,menu);
   if(body.querySelector('.deliveredAccountHost')){
    for(const node of body.querySelectorAll('[data-open-receipt]'))move(node,menu);
    if(card.querySelector('.status-cancelled,.status-rejected,.status-expired'))for(const node of actions.querySelectorAll(':scope > small'))move(node,details);
   }
   if(details.childElementCount>1)menu.append(details);
   if(menu.childElementCount>1)actions.append(menu);
   if(card.querySelector('.status-cancelled,.status-rejected,.status-expired')){
    card.classList.add('mpTerminalOrder');
    const archive=details.querySelector('.paymentCancellationArchive');
    const value=label=>[...archive?.querySelectorAll('dt')||[]].find(dt=>dt.textContent===label)?.nextElementSibling?.textContent.trim();
    const reason=value('Ləğv səbəbi'),refund=value('Qaytarma');
    if(archive){
     const summary=[reason&&!/^[a-z0-9_]+$/i.test(reason)?reason:'Sifariş ləğv edildi',
      refund?.startsWith('MirPanel balansına qaytarılıb')?refund.replace('MirPanel balansına qaytarılıb','Balansa qaytarıldı').replace(': ',' '):null].filter(Boolean).join(' · ');
     const note=el('p',{class:'mpOrderCancellation',title:summary},summary);
     body.querySelector('.paymentOrderFinance')?.before(note);compactCards.get(card).cancelNote=note;
    }
   }
  }
 }
 function mobileTable(table){
  if(!table.tHead?.rows.length||!table.tBodies.length||table.matches('[data-mobile-table="native"],.wu-user-list'))return;
  const columns=[];
  for(const cell of table.tHead.rows[table.tHead.rows.length-1].cells){
   const label=cell.querySelector('[data-column-label]')?.textContent||cell.textContent;
   for(let i=0;i<cell.colSpan;i++)columns.push(label.trim());
  }
  if(columns.length<2)return;
  table.dataset.mpCards='';
  for(const body of [...table.tBodies,...(table.tFoot?[table.tFoot]:[])])for(const row of body.rows){
   let index=0;
   for(const cell of row.cells){
    const label=cell.colSpan===1?columns[index]||'':'';
    if(cell.dataset.mpColumn!==label)cell.dataset.mpColumn=label;
    index+=cell.colSpan;
   }
  }
 }
 function mobileDialogs(){
  const dialogs=[...document.querySelectorAll('dialog[open]:not([data-mobile-inline])')];
  root.classList.toggle('mpMobileModalOpen',mq.matches&&dialogs.length>0);
  if(!mq.matches)return;
  for(const modal of dialogs){
   if(modal.querySelector(':scope > .mpMobileDialogClose'))continue;
   const close=el('button',{type:'button',class:'btn mpMobileDialogClose','aria-label':tr('Pəncərəni bağla','Close dialog')},'×');
   close.onclick=()=>modal.close();
   modal.prepend(close);
  }
 }
 function mobileViewport(){
  const active=mq.matches,viewport=window.visualViewport;
  root.style.setProperty('--mp-vv-height',active&&viewport?viewport.height+'px':'');
  root.style.setProperty('--mp-vv-top',active&&viewport?viewport.offsetTop+'px':'');
 }
 function mobileStructure(){
  profileTabHints();
  compactFilterActions();
  compactOrders();
  if(mq.matches)for(const table of document.querySelectorAll('table'))mobileTable(table);
  mobileDialogs();mobileViewport();
 }
 function watchMobileStructure(){
  new MutationObserver(records=>{
   if(!mq.matches)return;
   const tables=new Set();let dialogs=false;
   for(const record of records){
    if(record.type==='attributes'){if(record.target.matches('dialog'))dialogs=true;continue;}
    const table=record.target.closest?.('table');if(table)tables.add(table);
    for(const node of [...record.addedNodes,...record.removedNodes])if(node.nodeType===1){
     if(node.matches('table'))tables.add(node);
     for(const nested of node.querySelectorAll('table'))tables.add(nested);
     if(node.matches('dialog')||node.querySelector('dialog'))dialogs=true;
    }
   }
   for(const table of tables)if(table.isConnected)mobileTable(table);
   compactOrders();
   compactFilterActions();
   profileTabHints();
   if(dialogs)mobileDialogs();
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
  mobileStructure();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watchMobileStructure,{once:true});else watchMobileStructure();
 mq.addEventListener('change',mobileStructure);
 window.visualViewport?.addEventListener('resize',mobileViewport,{passive:true});
 window.visualViewport?.addEventListener('scroll',mobileViewport,{passive:true});

 // Keyboard: lift the sticky support composer by the part of the screen the keyboard covers.
 const vv=window.visualViewport;if(vv){const kb=()=>{const h=mq.matches?Math.max(0,Math.round(innerHeight-vv.height-vv.offsetTop)):0;document.documentElement.style.setProperty('--mv2-kb',h+'px');};vv.addEventListener('resize',kb);vv.addEventListener('scroll',kb);kb();}
})();
