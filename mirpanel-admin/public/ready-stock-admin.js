import {createStockBrowser} from './ready-stock-browser.js?v=br-1a';
import {visiblePoll} from '/community-assets/visible-poll.js';
import {openProblemStock} from './problem-stock-admin.js?v=br-1a';
import {mountNetflixAccountRestock,attachPasswordVisibility} from './netflix-account-restock.js?v=visible-password-1';
import {parseNetflixStockText,parseReadyAccountsText,stockCards,netflixStockSummary} from './netflix-stock-paste.js?v=room-outcome-1';
const mounts=new WeakMap();
const stockIcons={add:'M12 5v14M5 12h14',list:'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',cart:'M4 5h2l2 10h9l2-7H7M9 19.5h.01M16 19.5h.01',settings:'M4 7h9m4 0h3M4 17h3m4 0h9M15 5v4M9 15v4',mail:'M4 6h16v12H4zM4 7l8 6 8-6',lock:'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',paste:'M8 5H6v15h12V5h-2M9 3h6v4H9zM9 12h6M9 16h4',x:'M6 6l12 12M18 6 6 18'};
const stockIcon=name=>`<svg class="readyStockHSIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="${stockIcons[name]}"/></svg>`;
function stockAdded(count,where,focus){
 const overlay=document.createElement('div');
 overlay.className='readyStockHSDone';overlay.setAttribute('role','status');
 const rays=Array.from({length:10},(_,i)=>{const a=i*Math.PI/5+.3,c=Math.cos(a),s=Math.sin(a);return `<line class="ray" pathLength="1" x1="${58+c*47}" y1="${58+s*47}" x2="${58+c*66}" y2="${58+s*66}"/>`;}).join('');
 overlay.innerHTML=`<div class="card"><svg viewBox="0 0 116 116" aria-hidden="true"><circle class="disc" cx="58" cy="58" r="38"/><circle class="wave" cx="58" cy="58" r="38"/><circle class="ring" pathLength="1" cx="58" cy="58" r="38" transform="rotate(-90 58 58)"/>${rays}<path class="tick" pathLength="1" d="M41 59l12 12 23-25"/></svg><b></b><span></span></div>`;
 overlay.querySelector('b').textContent=ui('Uğurla əlavə edildi');
 overlay.querySelector('span').textContent=count+' '+ui(count===1||!window.MirpanelTeam||window.MirpanelTeamI18n?.lang()==='az'?'hesab':'hesablar')+' · '+where;
 const close=()=>{clearTimeout(timer);overlay.remove();document.removeEventListener('keydown',key);const target=focus();if(target&&!target.disabled)target.focus({preventScroll:true});};
 const key=e=>{if(e.key==='Escape')close();};const timer=setTimeout(close,1800);
 overlay.onclick=close;document.addEventListener('keydown',key);document.body.append(overlay);
}
const endpoint='/api/admin/payment-ready-stock';
const ui=s=>window.MirpanelTeam ? window.MirpanelTeamI18n?.stockCompact?.(s)??window.MirpanelTeamI18n?.stock?.(s)??s : s;
const stockTextSources=new WeakMap();
function translateStock(node){
 if(!window.MirpanelTeam||!window.MirpanelTeamI18n?.stock)return;
 const walk=document.createTreeWalker(node,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
 for(let n=walk.nextNode();n;n=walk.nextNode()){
  if((n.nodeType===3?n.parentElement:n)?.closest('[data-i18n-data],[data-i18n-skip]'))continue;
  const fields=stockTextSources.get(n)||{};
  stockTextSources.set(n,fields);
  const localize=(key,raw,set)=>{
   if(!raw?.trim())return;
   const original=fields[key]?.last===raw?fields[key].original:raw;
   const next=original.replace(original.trim(),ui(original.trim()));
   fields[key]={original,last:next};
   if(raw!==next)set(next);
  };
  if(n.nodeType===3)localize('text',n.nodeValue,value=>n.nodeValue=value);
  else for(const a of ['aria-label','placeholder','title'])localize(a,n.getAttribute(a),value=>n.setAttribute(a,value));
 }
}
const guideText='Girişdə çətinlik yaşayırsınızsa, zəhmət olmasa, Məlumat və təlimat keçidinə klikləyin.';
const months='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
const dateParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'});
export function roomEndDate(value,now=new Date()){
 const match=String(value).trim().toLocaleLowerCase('az').match(/^(\d{1,2})\s+(\p{L}+)(?:\s+(\d{4}))?$/u);
 if(!match)return null;
 const [,day,month,explicitYear]=match,m=months.indexOf(month);
 if(m<0||Number(day)<1||Number(day)>31)return null;
 const p=Object.fromEntries(dateParts.formatToParts(now).map(x=>[x.type,x.value]));
 const today=Date.parse(p.year+'-'+p.month+'-'+p.day);
 const first=Number(explicitYear||p.year);
 for(let year=first;year<=first+(explicitYear?0:8);year++){
  const iso=String(year).padStart(4,'0')+'-'+String(m+1).padStart(2,'0')+'-'+day.padStart(2,'0');
  const end=Date.parse(iso);
  if(Number.isFinite(end)&&end>=today&&new Date(end).toISOString().slice(0,10)===iso)
   return {iso,label:Number(day)+' '+month+' '+year,days:(end-today)/86400000};
 }
 return null;
}
export function mountReadyStock(host,api){
 if(mounts.has(host)){void mounts.get(host)();return;}
 const team=window.MirpanelTeam;
 let linkedLegacyOrder=team?.role==='seller'?null:new URLSearchParams(location.search).get('netflixLegacyOrder');
 if(!/^\d{1,20}$/.test(linkedLegacyOrder||''))linkedLegacyOrder=null;
 const deliveryReadOnly=['seller','staff'].includes(team?.role);
 const canWrite=section=>!team||team.role==='owner'||!!team.routes?.some(([method,path])=>method==='POST'&&new RegExp(path).test(endpoint+'/'+section));
 const salesReadOnly=!canWrite('sales'),messageReadOnly=!canWrite('message');
 host.innerHTML=`<div class="readyStockLayout">
  <div class="readyStockLeft readyStockHS">
   <form autocomplete="off">
    <section class="readyStockCard readyStockStep readyStockHSHeader">
     <div class="readyStockProductSelect"><span data-product-logo aria-hidden="true"></span><div class="readyStockHSProductInfo"><label><select name="product" aria-label="Məhsul" required></select></label><div class="readyStockHSBadges"><span data-ready-badge></span><span data-sales-badge></span></div></div></div>
     <select name="plan" aria-label="Paket" required class="readyStockHSPlanSelect" tabindex="-1"></select><div data-plan-buttons class="readyStockHSPlans"></div>
     <div hidden><strong data-sales></strong><strong data-ready></strong><strong data-sold></strong></div>
    </section>
    <nav class="readyStockHSTabs" aria-label="Hazır hesab stoku">
     <button type="button" data-hs-tab="add" aria-pressed="true">${stockIcon('add')}Hesab əlavə et</button>
     <button type="button" data-hs-tab="view" aria-pressed="false">${stockIcon('list')}Hesablara bax</button>
     <button type="button" data-hs-tab="sales" aria-pressed="false">${stockIcon('cart')}Satış sayı</button>
     <button type="button" data-hs-tab="settings" aria-pressed="false">${stockIcon('settings')}Ayarlar</button>
    </nav>
    <section class="readyStockCard readyStockStep" data-hs-panel="add">
    <h3>${stockIcon('add')}<span>Hesab əlavə et<small data-plan-context></small></span></h3>
    <div class="readyStockTable" role="table" aria-label="Hesab əlavə et"><div data-messages role="rowgroup"></div></div>
    <div class="readyStockActions readyStockSplit"><button class="btn" type="button" data-add-unit>${stockIcon('add')}Daha bir hesab</button><button class="btn" type="button" data-paste-toggle>${stockIcon('paste')}Siyahı yapışdır</button></div>
    <details data-netflix-paste hidden><summary><span data-paste-summary></span></summary><label><textarea aria-label="Çoxlu hesabı birdən yapışdır" name="netflixPaste" rows="4" spellcheck="false" autocomplete="off"></textarea></label><div class="readyStockActions"><button class="btn" type="button" data-netflix-fill>Cədvələ doldur</button></div></details>
    <button class="btn primary" type="submit">Hesabları stoka əlavə et</button>
    </section>
    <section class="readyStockCard readyStockStep" data-hs-panel="sales" hidden>
     <h3>${stockIcon('cart')}<span>Saytda neçə ədəd satılsın?<small data-plan-context></small></span></h3>
     <div id="readyStockSaleEditor">
      <button class="btn" type="button" data-sales-change="-1" aria-label="Azalt">−</button>
      <input name="sales" type="number" min="0" max="10000" step="1" inputmode="numeric" aria-label="Say" aria-describedby="readyStockSaleHelp">
      <button class="btn" type="button" data-sales-change="1" aria-label="Artır">+</button>
     </div>
     <small id="readyStockSaleHelp">(boş = ∞ · 0 = dayanır)</small>
     <button class="btn primary" type="button" data-save-sales>Bu sayı saxla</button>
     <div class="readyStockActions readyStockSplit"><button class="btn" type="button" data-sale-value="">Limitsiz sat</button><button class="btn" type="button" data-sale-value="0">Satışı dayandır</button></div>
    </section>
    <section class="readyStockCard readyStockStep readyStockMessage" data-hs-panel="settings" hidden>
     <label class="readyStockCheck readyStockDelivery"><span>Avtomatik təhvil <small id="ready-stock-auto-help">${deliveryReadOnly?stockIcon('lock')+' Yalnız admin dəyişir':''}</small></span><input name="auto" type="checkbox" role="switch" aria-describedby="ready-stock-auto-help" ${deliveryReadOnly?'disabled':''}></label>
     <small data-delivery-detail></small>
     <p data-delivery-progress role="status" aria-live="polite"></p>
     <h3>${stockIcon('mail')}Müştəriyə gedən mesaj</h3><small>bütün paketlər üçün</small>
     <textarea aria-label="Müştəriyə göndəriləcək mesaj" id="ready-stock-message" name="template" rows="4" maxlength="8000" spellcheck="false" data-i18n-skip></textarea>
     <div class="readyStockActions readyStockSplit"><button class="btn" type="button" data-add-guide>Təlimat keçidi əlavə et</button><button class="btn primary" type="button" data-save-message>Mesajı saxla</button></div>
    </section>
    <div data-submit-status role="status" aria-live="polite"></div><div data-stock-error role="alert" hidden><span></span><button class="btn" type="button" data-stock-retry></button></div>
   </form>
   <section class="readyStockCard readyStockStep" data-hs-panel="view" hidden>
   <h3>${stockIcon('list')}<span>Hesablara bax<small data-plan-context></small></span></h3>
   <div data-netflix-room-stock hidden></div><div data-saved-accounts hidden></div>
   <details data-sheet-manual class="readyStockSheetQueue"><summary>Google Sheets sinxronizasiyası</summary><div data-sheet-entries></div></details>
   </section>
  </div>
  <section class="readyStockCard"><h3>Məhsullar üzrə hazır stok</h3><p>Bütün paketlər üzrə sifarişə ayrılmamış hazır hesablar.</p><div data-product-list></div></section>
 </div>`;
 translateStock(host.querySelector('.readyStockLeft'));
 const form=host.querySelector('form'),{product,plan,sales,auto,template}=form.elements;
 product.dataset.i18nData='';
 if(window.MirpanelTeam)plan.dataset.i18nDisplay='';
 product.setAttribute('aria-label',ui('Məhsul'));
 const q=s=>host.querySelector(s),messageList=q('[data-messages]'),report=q('[data-submit-status]'),list=q('[data-product-list]');
 const submit=form.querySelector('[type=submit]'),saveSales=q('[data-save-sales]'),add=q('[data-add-unit]');
 if(window.MirpanelTeam?.role!=='seller')for(const node of [add,submit])node.dataset.i18nSkip='';
 const tabButtons=[...host.querySelectorAll('[data-hs-tab]')];
 const panels=[...host.querySelectorAll('[data-hs-panel]')];
 for(const button of tabButtons)button.onclick=()=>{
  for(const tab of tabButtons)tab.setAttribute('aria-pressed',String(tab===button));
  for(const panel of panels)panel.hidden=panel.dataset.hsPanel!==button.dataset.hsTab;
 };
 q('[data-paste-toggle]').onclick=()=>{const paste=q('[data-netflix-paste]');paste.hidden=!paste.hidden;paste.open=!paste.hidden;if(paste.open)form.elements.netflixPaste.focus();};
 for(const b of host.querySelectorAll('[data-sales-change]'))b.onclick=()=>{if(!sales.disabled){sales.value=Math.max(0,Math.min(10000,Number(sales.value||0)+Number(b.dataset.salesChange)));sales.dataset.dirty='true';controls();}};
 for(const b of host.querySelectorAll('[data-sale-value]'))b.onclick=()=>{if(!b.disabled){sales.value=b.dataset.saleValue;sales.dataset.dirty='true';void send('sales');}};
 const deliveryProgress=q('[data-delivery-progress]');
 const saveMessage=q('[data-save-message]'),addGuide=q('[data-add-guide]');
 q('[data-netflix-fill]').onclick=()=>{
  const netflix=product.value==='netflix';
  const {accounts:parsed,errors}=(netflix?parseNetflixStockText:parseReadyAccountsText)(form.elements.netflixPaste.value);
  if(errors.length)return say(errors.slice(0,5).map(e=>stockErrorText(e.message,422)).join(' ')+(errors.length>5?' (+'+(errors.length-5)+' '+ui('xəta')+')':''),true);
  const cards=netflix?stockCards(parsed):parsed;
  if(cards.length>20)return say(ui('Bir dəfəyə ən çox 20 sətir əlavə edin.'),true);
  messageList.replaceChildren();for(const card of cards)addAccount(card);
  form.elements.netflixPaste.value='';
  say(ui('Sətirlər cədvələ dolduruldu.'));
 };
 const drafts=new Map(),lastPlan=new Map(),messageDrafts=new Map();
 let activeDraft=null,activeProduct;
 let products=[],pending=null,busy=false,loaded=false,read=null,currentRooms=[];
 const roomHost=q('[data-netflix-room-stock]');
 roomHost.innerHTML='<p data-room-status role="status"></p><div data-room-lists></div>';
 const roomStatus=roomHost.querySelector('[data-room-status]'),roomLists=roomHost.querySelector('[data-room-lists]');
 let savedAccounts=[],soldHistory=[],accountDialog;
 const accountHost=q('[data-saved-accounts]');
 const manageAccount=(data,review=false)=>api(review?endpoint+'/review':endpoint,{method:'POST',body:JSON.stringify(review?data:{accountManage:data})});
 let roomData=[];
 let stockRows=[];
 const stockBrowser=createStockBrowser({translate:ui,onBulkDelete:async items=>{
  const result=await manageAccount({action:'bulk-delete',items},true);
  await refresh().catch(()=>{});
  return result;
 },onProblem:(row,button)=>openProblemStock({
  // Bound by the admin: no payment order, so the same window works on the binding itself.
  binding:window.MirpanelTeam?.role!=='seller'&&!row.historical&&!row.data.deliveryId&&!row.data.replacementEventId&&assigned({...row.data,legacyAssignmentId:row.kind==='account'?row.data.assigned:row.data.legacyAssignmentId})?
   {unitId:row.id,kind:row.kind,swap:window.MirpanelTeam?null:assignedCommand}:null,
  api,endpoint:endpoint+'/problem',source:{id:row.id,kind:row.kind,productId:product.value,...(row.data.replacementEventId?{eventId:row.data.replacementEventId}:{})},button,productName:row.product,translate:ui,
  deliveryId:row.data.deliveryId,orderCode:row.orderCode,
  ownerAnchor:!window.MirpanelTeam&&row.orderId&&row.data.deliveryId?{orderId:row.orderId,deliveryId:row.data.deliveryId,productId:product.value}:null,
  report:{deliveryId:row.data.deliveryId,orderId:row.orderId,code:row.orderCode||row.data.orderCode,plan:row.data.plan||row.plan,title:row.product,image:row.productImage,expiresOn:row.data.paidUntil,
   customer:typeof row.data.customer==='string'?row.data.customer:row.data.customer?.name},
  readCurrent:(row,reveal)=>api('/api/admin/payment-orders/'+encodeURIComponent(row.orderId)+'/delivered-accounts?'+new URLSearchParams({problemDelivery:row.deliveryId,reveal:reveal?'1':'0'})),
  ...(window.MirpanelTeam?.role!=='seller'?{
   resolveWorking:row=>api('/api/admin/community/support/problem-account-works',{method:'POST',body:JSON.stringify(row.assignmentId?{assignmentId:row.assignmentId}:{orderId:row.orderId,deliveryId:row.deliveryId})}),
   openDraft:(threadId,text)=>window.dispatchEvent(new CustomEvent('mirpanel:problem-account-draft',{detail:{threadId,text}}))
  }:{}),
  refund:window.MirpanelTeam?.role!=='seller',onSent:refresh
 }),onReady:async(row,button)=>{
  button.disabled=true;
  try{await manageAccount({action:'ready',id:row.id,revision:row.data.revision},true);await refresh();accountStatus('Hesab satışa hazırdır.');}
  catch(e){say(e.message||'Hesabı hazır etmək mümkün olmadı.',true);}
  finally{button.disabled=false;}
 },onAccountAction:(row,action,button)=>accountAction(row.data,action,button),
 onSoldView:(row,button)=>assignedAction(row.data,row.kind,'view',button),search:async(productId,q,sold)=>{
  const request=api(endpoint+'/search',{method:'POST',body:JSON.stringify({productId,q,sold})});
  if(!window.MirpanelTeam)return request;
  const result=await request;
  const needle=q.toLocaleLowerCase().replace(/^[#№]\s*/,'');
  const local=stockRows.filter(row=>[row.email,row.room,row.orderCode,row.data.memberNumber,row.data.customer?.memberNumber,row.data.customer?.name].some(value=>String(value??'').toLocaleLowerCase().includes(needle)));
  return {...result,matches:[...local,...result.matches]};
 },renderRow:entry=>{
  if(entry.historical){
   const panel=document.createElement('p');panel.className='readyStockRecordMeta';
   panel.textContent=[entry.product,entry.room,entry.plan,entry.orderCode&&'#'+entry.orderCode,entry.data.soldAt&&roomTime.format(new Date(entry.data.soldAt))].filter(Boolean).join(' · ');
   return panel;
  }
  if(entry.kind==='account')return renderSavedAccount(entry.data);
  const section=roomSection('',roomData.filter(r=>(r.groupId||r.id)===(entry.data.groupId||entry.id)),undefined,entry.id);const group=section.querySelector('.netflixAccountGroup');
  const heading=group.querySelector('.netflixAccountHeader h4');const id=heading.querySelector('code');heading.replaceChildren('Hesab ',id);
  if(!window.MirpanelTeam&&entry.email){
   const existing=document.createElement('button');existing.type='button';existing.className='btn';existing.textContent=ui('Hesabı yenilə');
   existing.onclick=()=>openExistingStockAccount(entry.email);heading.after(existing);
  }
  return group;
 }});
 function openExistingStockAccount(email){
  const dialog=document.createElement('dialog');dialog.className='readyStockCard netflixRoomBind';
  const panel=document.createElement('div'),row=document.createElement('section');
  row.className='readyStockAccount';row.setAttribute('aria-label',ui('Hesabı yenilə'));
  row.innerHTML='<label>E-poçt<input name="email" type="email" autocomplete="off"></label><label>Şifrə<input name="password" type="password" autocomplete="new-password"></label>';
  row.querySelector('[name=email]').value=email;panel.append(row);
  const actions=document.createElement('div'),save=document.createElement('button'),close=document.createElement('button');
  actions.className='readyStockActions';save.type=close.type='button';save.className='btn primary';close.className='btn';
  save.textContent=ui('Saxla');close.textContent=ui('Bağla');actions.append(save,close);dialog.append(panel,actions);host.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});close.onclick=()=>dialog.close();
  save.onclick=async()=>{if(!row.saveNetflixAccount)return;save.disabled=true;try{await row.saveNetflixAccount();}finally{save.disabled=false;}};
  mountNetflixAccountRestock(row,{
   send:data=>api(endpoint,{method:'POST',...(data.action!=='confirm'?{timeoutMs:24000}:{}),body:JSON.stringify({netflixAccountRestock:data})}),
   afterSave:refresh
  });
  dialog.showModal();
 }
 function updateStockBrowser(){
  const id=product.value,netflix=id==='netflix';accountHost.hidden=netflix||!id;
  const parent=netflix?roomLists:accountHost;if(stockBrowser.element.parentElement!==parent)parent.append(stockBrowser.element);
  const title=selected().p?.title,productImage=selected().p?.image;
  stockRows=netflix?roomData.map(r=>({kind:'room',id:r.id,email:r.accountEmail||'',room:r.name,product:title,plan:r.planName||'Bütün uyğun paketlər',orderCode:r.orderCode,
   bucket:assigned(r)?'sold':r.sellable?'ready':'other',manage:!window.MirpanelTeam,data:r})):
   savedAccounts.filter(r=>r.productId===id).map(r=>({kind:'account',id:r.id,email:r.email,product:r.productName||title,plan:r.planName,orderCode:r.orderCode,
    bucket:r.assigned||r.status==='sold'?'sold':r.reviewRequired||r.packageAvailable===false?'other':'ready',manage:!!r.reviewNote||!window.MirpanelTeam&&r.editable,data:r}));
  const liveSales=new Map(stockRows.filter(row=>row.bucket==='sold').map(row=>[row.kind+':'+row.id+':'+(typeof row.data.deliveryId==='string'?row.data.deliveryId:row.orderCode||''),row]));
  const liveByOrder=new Map(stockRows.filter(row=>row.bucket==='sold').map(row=>[row.kind+':'+row.id+':'+row.orderCode,row]));
  for(const sale of soldHistory.filter(row=>row.productId===id)){
   const exactKey=sale.kind+':'+sale.id+':'+sale.saleKey,orderKey=sale.kind+':'+sale.id+':'+sale.orderCode;
   const candidate=liveSales.get(exactKey)||liveByOrder.get(orderKey);
   const live=candidate&&candidate.email?.toLowerCase()===sale.email?.toLowerCase()?candidate:null;
   if(live){liveSales.delete(exactKey);liveSales.delete(orderKey);live.saleKey=sale.saleKey;live.data={...live.data,...sale,replacement:sale.problemPending?null:sale.replacement||live.data.replacement};}
   else stockRows.push({...sale,data:sale,product:title,bucket:'sold',historical:true,manage:true});
  }
  if(netflix){
   const occupancy=new Map();
   for(const room of roomData){
    const key=room.groupId||room.id,group=occupancy.get(key)||{occupied:0,limit:0};
    group.limit++;if(assigned(room))group.occupied++;occupancy.set(key,group);
   }
   for(const row of stockRows){
    const shared=occupancy.get(row.data.groupId||row.id);
    if(shared?.limit>1)row.data={...row.data,shared};
   }
  }
  const quarantined=new Set(soldHistory.filter(row=>row.productId===id&&row.chain?.after).map(row=>row.id));
  stockRows=stockRows.filter(row=>row.bucket!=='ready'||!quarantined.has(row.id));
  const item=selected().item;
  const matches=(row,plan)=>row.kind==='room'?(row.bucket!=='sold'||row.plan===plan.title):row.historical?row.plan===plan.title:row.data.planIndex===plan.index&&row.data.planSignature===plan.signature;
  const rows=stockRows.map(row=>item&&!selected().p.plans.some(plan=>matches(row,plan))
   ?{...row,bucket:row.bucket==='sold'?'sold':'other',productImage,legacyPlan:true}
   :{...row,productImage});
  const planRows=item?rows.flatMap(row=>row.legacyPlan?[{...row,bucket:'other',originalBucket:row.bucket}]:matches(row,item)?[row]:[]):[];
  stockBrowser.update(id,rows,planRows);
  renderCounts(selected().item);
 }
 let lastRooms;
 const assigned=row=>!!(row.deliveryId||row.legacyAssignmentId);
 const roomTime={format:value=>window.MirpanelTeamI18n&&window.MirpanelTeam
  ?window.MirpanelTeamI18n.date(value,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})
  :new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}).format(value)};
 const roomFields='<label>Otaq adı<input name="room" maxlength="50" required></label><label>Otaq kodu (PIN)<input name="pin" type="text" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" spellcheck="false" required></label>';
 const editRoom=data=>api(endpoint,{method:'POST',body:JSON.stringify({netflixRoomEdit:data})});
 const assignedCommand=data=>api(endpoint,{method:'POST',body:JSON.stringify({assignedStock:data})});
 async function assignedAction(row,kind,action,trigger){
  trigger.disabled=true;
  const dialog=document.createElement('dialog');dialog.className='readyAssignedDialog';
  const title=document.createElement('h3'),status=document.createElement('p'),form=document.createElement('form');
  title.textContent=action==='view'?'Hesab məlumatları':action==='save'?'Məlumatları düzəlt':'Otağı / hesabı dəyiş';
  dialog.setAttribute('aria-label',title.textContent);
  status.setAttribute('role','status');form.autocomplete='off';
  const close=document.createElement('button');close.type='button';close.className='btn';close.textContent='Bağla';
  close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{form.reset();dialog.remove();trigger.disabled=false;trigger.focus();});
  dialog.append(title,status,form,close);document.body.append(dialog);dialog.showModal();
  try{
   const current=await assignedCommand({kind,id:row.id,action:'open'});if(!dialog.open)return;
   if(action==='view'){
    const details=document.createElement('p');details.style.whiteSpace='pre-wrap';
    details.textContent=[current.email,current.password,current.name,current.pin,current.message].filter(Boolean).join('\n');
    form.replaceWith(details);dialog.addEventListener('close',()=>{details.textContent='';},{once:true});return;
   }
   function field(label,name,value='',type='text'){
    const l=document.createElement('label'),x=document.createElement(type==='textarea'?'textarea':'input');l.textContent=label;x.name=name;
    if(type!=='textarea')x.type=type;x.value=value??'';x.autocomplete='off';x.spellcheck=false;l.append(x);form.append(l);return x;
   }
   if(action==='save'){
    status.textContent='Bu düzəliş yalnız MirPanel-də saxlanan məlumatı yeniləyir. Lazım olan şifrə / PIN dəyişikliyini xidmətin özündə də edin.';
    if(kind==='account')field('E-poçt','email',current.email,'email');
    attachPasswordVisibility(field(kind==='room'?'Netflix şifrəsi — hesabın bütün bağlı otaqlarına tətbiq olunur':'Şifrə','password',current.password));
    if(kind==='room'){field('Otaq adı','name',current.name);const pin=field('Otaq PIN-i — yalnız bu otaq','pin',current.pin);pin.inputMode='numeric';pin.maxLength=4;pin.pattern='[0-9]{4}';}
    else field('Əlavə məlumat','message',current.message,'textarea');
   }else{
    const result=await assignedCommand({kind,id:row.id,action:'targets'});if(!dialog.open)return;
    status.textContent='Ödənilmiş müddət: '+(result.paidUntil||'Məlum deyil')+'. Mövcud müddət və zəmanət dəyişmir.';
    const search=field('Boş hesab / otaq axtar','search'),label=document.createElement('label'),select=document.createElement('select');
    label.textContent='Yeni hesab / otaq';select.name='targetId';select.required=true;label.append(select);form.append(label);
    const targetInfo=document.createElement('p');targetInfo.setAttribute('role','status');form.append(targetInfo);
    select.onchange=()=>{const t=result.targets.find(t=>t.id===select.value);targetInfo.textContent=t?[t.email,t.name,'Boş',t.endsOn?'Bitmə: '+t.endsOn:'Bitmə tarixi məlum deyil — təsdiq tələb olunur'].join(' · '):'';};
    function options(){const old=select.value,q=search.value.toLocaleLowerCase('az');select.replaceChildren(new Option('Seçin…',''));for(const t of result.targets.filter(t=>[t.email,t.name,t.id].join(' ').toLocaleLowerCase('az').includes(q))){const o=new Option([t.email,t.name,'Boş',t.endsOn?'Bitmə: '+t.endsOn:'Bitmə məlum deyil',t.endsOn&&!t.compatible?'Müddət çatmır':''].filter(Boolean).join(' · '),t.id);o.disabled=!!t.endsOn&&!t.compatible;select.add(o);}if([...select.options].some(o=>o.value===old))select.value=old;}
    options();search.oninput=options;
    if(!result.targets.length)status.textContent+=' Uyğun boş stok tapılmadı.';
    if(kind==='account'){field('Stokda tarix saxlanmayıbsa: təsdiqlənmiş hesab bitmə tarixi','targetEndsOn','','date');field('Bu tarixi yoxlamışam','targetExpiryConfirmed','','checkbox');}
    const dispositionLabel=document.createElement('label'),disposition=document.createElement('select');dispositionLabel.textContent='Köhnə hesab / otaq';disposition.name='disposition';disposition.add(new Option('Satışa qaytarma — yoxlamaya ayır','review'));disposition.add(new Option('Satışa qaytar','return'));dispositionLabel.append(disposition);form.append(dispositionLabel);
    field('Əvvəlki müştərinin girişi ləğv edilib; lazım olan PIN / şifrə yenilənib','accessSecured','','checkbox');
    if(kind==='account')field('Köhnə hesabın şifrəsini məlumat düzəlişi ilə yeniləmişəm','oldCredentialsRotated','','checkbox');
   }
   const reason=field('Səbəb (istəyə görə) — şifrə və PIN yazmayın','reason');reason.maxLength=500;
   const save=document.createElement('button');save.type='submit';save.className='btn primary';save.textContent=action==='save'?'Dəyişiklikləri saxla':'Dəyişməni təsdiqlə';form.append(save);
   let pending;
   form.onsubmit=async e=>{
    e.preventDefault();if(save.disabled)return;
    if(!pending){const values=Object.fromEntries(new FormData(form));for(const key of ['accessSecured','targetExpiryConfirmed','oldCredentialsRotated'])if(form.elements[key])values[key]=form.elements[key].checked;delete values.search;pending={...values,kind,id:row.id,action,revision:current.revision,requestId:crypto.randomUUID()};}
    save.disabled=true;status.textContent='Saxlanılır…';
    try{await assignedCommand(pending);dialog.close();await refresh();roomStatus.textContent='Hesab məlumatları yeniləndi.';accountStatus('Hesab məlumatları yeniləndi.');}
    catch(e){status.textContent=e.message||'Saxlanılmadı. Eyni əməliyyatı yenidən sınayın.';if(e.status&&e.status<500)pending=null;else for(const x of form.elements)if(x!==save)x.disabled=true;save.textContent='Yenidən cəhd et';}
    finally{save.disabled=false;}
   };
   form.querySelector('input,select')?.focus();
  }catch(e){status.textContent=e.message||'Məlumatlar açıla bilmədi.';}
 }
 const assignRoom=data=>api(endpoint,{method:'POST',body:JSON.stringify({netflixRoomAssign:data})});
 let bindingDialog;
 async function openBinding(row,trigger){
  if(bindingDialog?.open)return;
  const dialog=bindingDialog=document.createElement('dialog');
  dialog.className='readyStockCard netflixRoomBind';
  dialog.setAttribute('aria-label','Müştəriyə bağla');
  dialog.innerHTML=`<h3>Müştəriyə bağla</h3><p>Əvvəlki satış — yeni ödəniş yaradılmır. Müştəri sifarişi dərhal görür və "Sifarişiniz hazırdır" məktubu alır.</p>
   <p data-preview>Otaq məlumatı yüklənir…</p>
   <form autocomplete="off">
    <label>Müştəri axtar<input name="customer" type="search" placeholder="Ad, e-poçt və ya MirPanel ID-si"></label>
    <div data-results aria-live="polite"></div><p data-selected aria-live="polite"></p>
    <label>Paket<select name="plan"></select></label>
    <label>Qiymət (boş = paketin qiyməti)<input name="price" inputmode="decimal" placeholder="məs. 7.99" maxlength="12"></label>
    <label>Ödənilmiş müddətin bitmə tarixi (boş = paketin müddəti, bu gündən)<input name="date" placeholder="məs. 1 may və ya 1 may 2027" maxlength="24"></label>
    <p data-date aria-live="polite"></p><p role="status"></p>
    <div class="readyStockActions"><button type="submit" class="btn primary" disabled>Müştəriyə bağla</button><button type="button" class="btn">Bağla</button></div>
   </form>`;
  const form=dialog.querySelector('form'),{customer,date,plan,price}=form.elements;
  for(const item of products.find(p=>p.id==='netflix')?.plans||[])plan.append(new Option(item.title,String(item.index)));
  const preview=dialog.querySelector('[data-preview]'),results=dialog.querySelector('[data-results]'),selected=dialog.querySelector('[data-selected]'),status=dialog.querySelector('[role=status]');
  const save=form.querySelector('[type=submit]'),close=form.querySelector('[type=button]');
  let user=null,roomReady=false,busy=false,timer,revision=0;
  const update=()=>{
   const end=roomEndDate(date.value);
   dialog.querySelector('[data-date]').textContent=end?end.label+' · '+Math.max(0,end.days)+' gün qalıb':date.value?'Tarixi “1 may” və ya “1 may 2027” kimi yazın.':plan.value?'Bitmə tarixi seçilmiş paketin müddətinə görə hesablanacaq.':'';
   save.disabled=busy||!roomReady||!user||(date.value.trim()?!end||end.days<0:!plan.value);
   return end;
  };
  date.oninput=plan.onchange=update;
  customer.oninput=()=>{
   const q=customer.value.trim(),version=++revision;
   clearTimeout(timer);user=null;selected.textContent='';results.replaceChildren();update();
   if(!q)return;
   timer=setTimeout(async()=>{
    results.textContent='Axtarılır…';
    try{
     const {users}=await assignRoom({action:'search',q});
     if(!dialog.open||revision!==version)return;
     results.replaceChildren(...users.map(person=>{
      const pick=document.createElement('button');pick.type='button';pick.className='btn';
      const label=person.name+' · #'+person.memberNumber;
      pick.textContent=label+' · '+person.email;
      pick.onclick=()=>{user=person;customer.value=label;selected.textContent='Seçildi: '+label;results.replaceChildren();update();date.focus();};
      return pick;
     }));
     if(!users.length)results.textContent='Müştəri tapılmadı.';
    }catch(e){if(dialog.open&&revision===version)results.textContent=e.message||'Axtarış alınmadı.';}
   },250);
  };
  close.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  dialog.onclose=()=>{clearTimeout(timer);preview.textContent='';dialog.remove();if(trigger.isConnected)trigger.focus();};
  form.onsubmit=async e=>{
   e.preventDefault();const end=update();if(save.disabled)return;
   busy=true;customer.disabled=date.disabled=close.disabled=true;update();status.textContent='Saxlanılır…';
   try{
    const result=await assignRoom({action:'confirm',id:row.id,userId:user.id,planIndex:plan.value===''?null:Number(plan.value),price:price.value.trim().replace(',','.')||null,paidUntil:end?end.iso:null});
    dialog.close();
    await refresh();
    roomStatus.textContent=result.reused?'Mövcud təhvil qorundu; onun tarixi dəyişdirilmədi.':
     'Otaq '+row.name+' · '+user.name+' (#'+user.memberNumber+') hesabına bağlandı.';
   }catch(error){status.textContent=error.message||'Otaq bağlana bilmədi.';}
   finally{busy=false;customer.disabled=date.disabled=close.disabled=false;update();}
  };
  roomHost.append(dialog);dialog.showModal();
  try{
   const room=await assignRoom({action:'open',id:row.id});
   if(!dialog.open)return;
   preview.textContent=room.email+' · Otaq '+room.room+' · PIN '+room.pin;
   roomReady=true;update();
  }catch(e){if(dialog.open)preview.textContent=e.message||'Otaq açıla bilmədi.';}
 }
 async function openRoom(node,row,button){
  button.disabled=true;roomStatus.textContent='';
  try{
   const result=await editRoom({action:'open',id:row.id});
   if(!node.isConnected)return;
   const form=document.createElement('form');
   form.autocomplete='off';form.className='netflixRoomEdit';
   form.innerHTML='<div class="readyStockAccount netflixRoomRow">'+roomFields+'</div><div class="readyStockActions"><button type="submit" class="btn primary">Dəyişikliyi saxla</button><button type="button" class="btn">Bağla</button></div>';
   const {room,pin}=form.elements,save=form.querySelector('[type=submit]'),close=form.querySelector('[type=button]');
   room.value=result.name;pin.value=result.pin;
   if(!result.editable){room.readOnly=pin.readOnly=true;save.remove();}
   const expiryLabel=document.createElement('label'),expiry=document.createElement('input'),expirySave=document.createElement('button');
   expiryLabel.textContent='Netflix hesabının bitmə tarixi';expiry.type='date';expiry.value=row.endsOn;
   expirySave.type='button';expirySave.className='btn';expirySave.textContent='Bitmə tarixini saxla';expiryLabel.append(expiry,expirySave);form.append(expiryLabel);
   expirySave.onclick=async()=>{
    expirySave.disabled=true;
    try{await editRoom({action:'expiry',id:row.id,endsOn:expiry.value});await refresh();roomStatus.textContent='Hesabın bitmə tarixi yeniləndi. Müştərinin ödənilmiş müddəti qorundu.';}
    catch(e){roomStatus.textContent=e.message||'Tarix saxlanılmadı.';}
    finally{expirySave.disabled=false;}
   };
   const dismiss=()=>{pin.value='';if(form.elements.password)form.elements.password.value='';form.remove();button.hidden=false;button.focus();};
   close.onclick=dismiss;
   form.onsubmit=async event=>{
    event.preventDefault();if(!result.editable||save.disabled)return;
    save.disabled=close.disabled=room.disabled=pin.disabled=true;
    try{
     const updated=await editRoom({action:'save',id:row.id,name:room.value,pin:pin.value});
     if(!node.isConnected)return;
     row.name=updated.name;
     node.dataset.roomName=row.name;
     node.querySelector('[data-room-summary]').textContent=roomSummary(row);
     node.querySelector('.netflixRoomDeleteAction')?.setAttribute('aria-label',removeRoomLabel(row));
     const list=node.parentElement;
     const next=[...list.children].find(other=>other!==node&&roomOrder.compare(other.dataset.roomName,row.name)>0);
     list.insertBefore(node,next||null);
     dismiss();updateStockBrowser();roomStatus.textContent='Otaq yeniləndi.';
    }catch(e){roomStatus.textContent=e.message||'Otaq saxlanılmadı.';}
    finally{save.disabled=close.disabled=room.disabled=pin.disabled=false;}
   };
   button.hidden=true;node.append(form);pin.focus();
   void editRoom({action:'password',id:row.id}).then(({password})=>{
    if(!form.isConnected||typeof password!=='string')return;
    const label=document.createElement('label'),field=document.createElement('input');
    label.textContent='Netflix şifrəsi';field.name='password';field.type='text';field.readOnly=true;field.value=password;
    field.autocomplete='off';field.spellcheck=false;label.append(field);form.prepend(label);
   }).catch(e=>{if(form.isConnected&&e.status!==403)roomStatus.textContent='Netflix şifrəsi açıla bilmədi.';});
  }catch(e){roomStatus.textContent=e.message||'Otaq açıla bilmədi.';}
  finally{button.disabled=false;}
 }
 const roomOrder=new Intl.Collator('az',{numeric:true,sensitivity:'base'});
 const roomSummary=row=>'Otaq '+row.name+' · '+(row.statusLabel||({free:'Satılmayıb',sold:'Satılıb',expired:'Müddəti bitib',review:'Yoxlama tələb olunur'}[row.status]||'—'));
 const removeRoomLabel=row=>'Sil · Otaq '+row.name+' · '+(row.accountEmail||'Netflix Şəxsi');
 function sheetSyncStatus(sync){
  const entry=document.createElement('article');entry.className='readyStockSheetQueueEntry';
  entry.style.cssText='border-top:1px solid #363b40;padding:10px 0;display:grid;gap:6px;overflow-wrap:anywhere';
  const title=document.createElement('strong'),state=document.createElement('span'),reason=document.createElement('p'),fix=document.createElement('p');
  title.textContent=sync.orderCode?'Sifariş №'+sync.orderCode:'Otaq '+(sync.roomName||'—')+' · sifariş nömrəsi yoxdur';
  state.textContent=sync.needsReview?'Yoxlama tələb edir':'Avtomatik təkrar cəhd gözlənilir';
  state.style.color=sync.needsReview?'#ffce69':'#a4ccd9';
  reason.textContent=sync.message||'İlkin yoxlama gözlənilir.';fix.textContent=sync.fix||'';
  reason.style.margin=fix.style.margin='0';entry.append(title,state,reason,fix);
  if(sync.nextAt&&Number.isFinite(Date.parse(sync.nextAt))){const next=document.createElement('small');next.textContent='Növbəti yoxlama: '+roomTime.format(new Date(sync.nextAt));entry.append(next);}
  if(sync.state!=='done'&&(sync.deliveryId||sync.roomRetryId||sync.renewalOrderId)){
   const retry=document.createElement('button');retry.type='button';retry.className='btn';retry.style.cssText='justify-self:start;max-width:100%;white-space:normal';
   retry.textContent=sync.needsReview?'Düzəliş etdim — yenidən yoxla':'İndi yenidən cəhd et';
   retry.onclick=async()=>{
    retry.disabled=true;
    try{
     const action={...(sync.renewalOrderId?{renewalOrderId:sync.renewalOrderId,renewalLine:sync.renewalLine}:{}),...(sync.retryDelivery!==false&&sync.deliveryId?{deliveryId:sync.deliveryId}:{}),...(sync.roomRetryId?{roomId:sync.roomRetryId}:{})};
     await api(endpoint,{method:'POST',body:JSON.stringify({netflixSheetIdRetry:action})});
     await refresh();roomStatus.textContent='Mövcud sinxronizasiya yenidən yoxlanacaq. Yeni təhvil və ya ödəniş yaradılmadı.';
    }catch(e){roomStatus.textContent=e.message;retry.disabled=false;}
   };
   entry.append(retry);
  }
  return entry;
 }

 function showRooms(rows,manual,force,queue){
  if(Array.isArray(rows))currentRooms=rows;
  const snapshot=JSON.stringify([rows,manual,queue]);
  if(!force&&snapshot===lastRooms)return;
  lastRooms=snapshot;
  const manualList=q('[data-sheet-manual]');
  const entries=(queue||[...manual,...(rows||[]).map(r=>r.sheetCustomerId).filter(Boolean)]).filter(r=>r.state!=='done');
  manualList.querySelector('summary').textContent=ui('Google Sheets sinxronizasiyası')+(entries.length?' · '+entries.length:'');
  manualList.querySelector('[data-sheet-entries]').replaceChildren(...entries.map(sheetSyncStatus));
  if(!entries.length)manualList.querySelector('[data-sheet-entries]').textContent='Gözləyən sinxronizasiya yoxdur.';
  if(!Array.isArray(rows)){
   roomData=[];
   roomLists.replaceChildren();
   roomStatus.textContent='Otaq stoku bazada hələ aktiv deyil.';
   return;
  }
  roomStatus.textContent='';roomData=rows;
 }
 function roomSection(title,rows,empty,onlyRoomId){
  const section=document.createElement('section'),heading=document.createElement('h3'),roomList=document.createElement('ul');
  heading.textContent=title;
  section.setAttribute('aria-label',title);section.append(heading);
  if(!rows.length){
   const note=document.createElement('p');note.textContent=empty;section.append(note);return section;
  }
  section.append(roomList);
  const groups=new Map();
  for(const row of rows){const key=row.groupId||row.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
  roomList.replaceChildren(...[...groups].map(([groupId,groupRows])=>{
   const group=document.createElement('li'),header=document.createElement('div'),heading=document.createElement('h4'),rotate=document.createElement('button'),items=document.createElement('ul');
   const accountId=document.createElement('code');
   group.className='netflixAccountGroup';header.className='netflixAccountHeader';
   heading.textContent=groupRows[0].accountEmail||'Netflix hesabı';
   accountId.textContent=groupId.slice(0,8);heading.append(' ',accountId);
   rotate.type='button';rotate.className='btn';rotate.textContent='Şifrəni yenilə';
   header.append(heading,rotate);group.append(header,items);
   const reviewCount=groupRows.filter(row=>row.canMarkReady).length;
   if(reviewCount){
    const ready=document.createElement('button');ready.type='button';ready.className='btn';ready.textContent='Satışa hazır et ('+reviewCount+')';
    ready.onclick=async()=>{
     if(!confirm('Bu hesabda yoxlama gözləyən '+reviewCount+' otağın Netflix-də boş olduğunu təsdiqləyirsiniz?'))return;
     ready.disabled=true;
     try{
      const {released}=await api(endpoint,{method:'POST',body:JSON.stringify({netflixRoomsReady:{groupId}})});
      await refresh();roomStatus.textContent=released?released+' otaq satışa hazırdır.':'Satışa açıla bilən otaq qalmayıb.';
     }catch(e){roomStatus.textContent=e.message;ready.disabled=false;}
    };
    group.insertBefore(ready,items);
   }
   rotate.onclick=async()=>{
    rotate.disabled=true;roomStatus.textContent='';
    try{
     const preview=await api(endpoint,{method:'POST',body:JSON.stringify({netflixAccountPassword:{action:'preview',groupId}})});
     const form=document.createElement('form');form.className='netflixPasswordForm';form.autocomplete='off';
     const info=document.createElement('p');info.textContent=preview.email+' · Təsirlənəcək aktiv otaqlar: '+preview.activeRooms+' · Müştərilər: '+preview.activeCustomers;
     const label=document.createElement('label'),password=document.createElement('input'),save=document.createElement('button'),close=document.createElement('button');
     label.textContent='Yeni Netflix şifrəsi';password.type='text';password.name='newPassword';password.maxLength=512;password.required=true;password.autocomplete='off';password.spellcheck=false;label.append(password);attachPasswordVisibility(password);
     save.type='submit';save.className='btn primary';save.textContent='Şifrəni saxla';close.type='button';close.className='btn';close.textContent='Bağla';
     const note=document.createElement('p');note.textContent='Yalnız MirPanel-də saxlanan şifrə yenilənir. Netflix-in özündə şifrəni əvvəlcə özünüz dəyişin. Abunəlik müddəti dəyişmir.';
     form.append(info,label,note,save,close);group.insertBefore(form,items);rotate.hidden=true;
     close.onclick=()=>{password.value='';form.remove();rotate.hidden=false;rotate.disabled=false;};
     form.onsubmit=async event=>{
      event.preventDefault();save.disabled=close.disabled=true;
      try{
       const result=await api(endpoint,{method:'POST',body:JSON.stringify({netflixAccountPassword:{action:'rotate',groupId,password:password.value,expectedRevision:preview.revision}})});
       password.value='';form.remove();rotate.hidden=false;rotate.disabled=false;await refresh();roomStatus.textContent=result.changed?'Şifrə yeniləndi. Bildirişlər növbəyə əlavə edildi.':'Şifrə eynidir. Əlavə bildiriş yaradılmadı.';
      }catch(e){roomStatus.textContent=e.message||'Şifrə saxlanılmadı.';}finally{save.disabled=close.disabled=false;}
     };
    }catch(e){roomStatus.textContent=e.message||'Hesab açıla bilmədi.';rotate.disabled=false;}
   };
   items.replaceChildren(...groupRows.sort((a,b)=>roomOrder.compare(a.name,b.name)).filter(row=>!onlyRoomId||row.id===onlyRoomId).map(row=>{
   const node=document.createElement('li');
   node.dataset.roomName=row.name;
   const bar=document.createElement('div'),meta=document.createElement('div'),actions=document.createElement('div');
   bar.className='netflixRoomBar';meta.className='netflixRoomMeta';actions.className='netflixRoomActions';
   const summary=document.createElement('strong'),edit=document.createElement('button');
   summary.dataset.roomSummary='';summary.textContent=roomSummary(row);
   edit.type='button';edit.className='btn netflixRoomEditAction';edit.textContent=assigned(row)?'Məlumatları düzəlt':'Redaktə et';edit.onclick=()=>void (assigned(row)?assignedAction(row,'room','save',edit):openRoom(node,row,edit));
   meta.append(summary);
   if(row.legacyAssignmentId){
    const bound=document.createElement('span');bound.className='netflixRoomBound';bound.textContent='Müştəriyə bağlı';meta.append(bound);
   }
   actions.append(edit);
   if(assigned(row)){const swap=document.createElement('button');swap.type='button';swap.className='btn';swap.textContent='Otağı / hesabı dəyiş';swap.onclick=()=>void assignedAction(row,'room','swap',swap);actions.append(swap);}
   bar.append(meta,actions);node.append(bar);
   const dates=[row.endsOn&&'Hesabın bitməsi: '+row.endsOn,assigned(row)&&'Ödənilmiş müddətin sonu: '+(row.paidUntil||'—')].filter(Boolean);
   if(dates.length){
    const detail=document.createElement('small');detail.className='netflixRoomDates';detail.textContent=dates.join(' · ');node.append(detail);
   }
   if(assigned(row)){
    const detail=document.createElement('p');
    detail.className='netflixRoomCustomer';
    if(row.customer){
     const customer=document.createElement('a');
     customer.href='/admin.html?'+new URLSearchParams({topupUser:row.customer.id})+'#communityUsers';
     customer.textContent=row.customer.name+(row.customer.memberNumber?' (#'+row.customer.memberNumber+')':'');
     detail.append(customer);
    }else detail.textContent='Müştəri qeydi tapılmadı';
    if(row.assignedAt){
     const time=document.createElement('time');time.dateTime=row.assignedAt;
     time.textContent=(row.legacyAssignmentId?'Bağlama tarixi: ':'Təhvil tarixi: ')+roomTime.format(new Date(row.assignedAt));
     detail.append(time);
    }else detail.append(' · Tarix qeydə alınmayıb');
    node.append(detail);
   }
   if(row.canDelete){
    const remove=document.createElement('button');remove.type='button';remove.className='btn netflixRoomDeleteAction';remove.textContent='Sil';
    remove.setAttribute('aria-label',removeRoomLabel(row));
    remove.onclick=async()=>{
     if(!confirm((row.accountEmail||'Netflix Şəxsi')+' · Otaq '+row.name+' silinsin?'))return;
     remove.disabled=true;
     try{
      await api(endpoint,{method:'POST',body:JSON.stringify({netflixRoomDelete:{id:row.id}})});
      await refresh();roomStatus.textContent='Otaq satış stokundan silindi.';
     }catch(e){roomStatus.textContent=e.message;remove.disabled=false;}
    };
    actions.append(remove);
   }

   if(!assigned(row)&&row.status!=='reserved'){
    const bind=document.createElement('button');
    bind.type='button';bind.className='btn netflixRoomBindAction';bind.textContent='Müştəriyə bağla';
    bind.onclick=()=>void openBinding(row,bind);actions.append(bind);
   }
   if(!row.legacyAssignmentId&&row.deliveryId&&row.status==='expired'){
    const button=document.createElement('button');
    button.type='button';button.className='btn';button.textContent='Boşalt və satışa qaytar';button.disabled=!!row.active;button.title=row.active?'Ödənilmiş müddət davam edir.':'';
    button.onclick=async()=>{
     const [year,month,day]=(row.endsOn||'').split('-');
     const input=prompt('Otağın yeni bitmə tarixi (məs. 10 dekabr)',row.endsOn?Number(day)+' '+months[Number(month)-1]+' '+year:'');
     if(input===null)return;
     const date=roomEndDate(input);
     if(!date||date.days<1){roomStatus.textContent='Gələcək bitmə tarixini yazın.';return;}
     if(!confirm('Bu otağı Netflix-də boşaltdığınızı və girişini bağladığınızı təsdiqləyirsiniz?'))return;
     button.disabled=true;
     try{
      await api(endpoint,{method:'POST',body:JSON.stringify({restockNetflixRoom:{id:row.id,deliveryId:row.deliveryId||null,endsOn:date.iso,confirmedEmpty:true}})});
      await refresh();
      roomStatus.textContent='Otaq yenidən satışa çıxarıldı.';
     }catch(error){roomStatus.textContent=error.message;button.disabled=false;}
    };
    actions.append(button);
   }

   return node;
  }));return group;
  }));
  return section;
 }
 function accountStatus(text){say(text);}
 async function accountAction(row,action,trigger){
  if(accountDialog?.open)return;
  trigger.disabled=true;
  try{
   const current=await manageAccount({action:'open',id:row.id},!!row.reviewNote);
   if(action==='view'){
    const dialog=accountDialog=document.createElement('dialog');dialog.className='readyStockCard readyAccountEditor';
    dialog.setAttribute('aria-label','Hesab məlumatları');
    const heading=document.createElement('h3'),details=document.createElement('pre'),close=document.createElement('button');
    heading.textContent='Hesab məlumatları';details.textContent=[current.email,current.password,current.message].filter(Boolean).join('\n');
    close.type='button';close.className='btn';close.textContent='Bağla';close.onclick=()=>dialog.close();
    dialog.onclose=()=>{dialog.remove();if(trigger.isConnected)trigger.focus();};
    dialog.append(heading,details,close);accountHost.append(dialog);dialog.showModal();return;
   }
   if(action==='copy'){
    await navigator.clipboard.writeText([current.email,current.password,current.message].filter(Boolean).join('\n'));
    accountStatus('Məlumat kopyalandı.');return;
   }
   if(action==='delete'){
    if(!confirm('Hesabı satışa hazır stokdan silmək istəyirsiniz? '+(row.email||'Hazır hesab')+' · '+row.planName))return;
    await manageAccount({action:'delete',id:row.id,revision:current.revision});await refresh();accountStatus('Hesab satışa hazır stokdan silindi.');return;
   }
   const dialog=accountDialog=document.createElement('dialog');dialog.className='readyStockCard readyAccountDialog';
   if(action==='edit')dialog.classList.add('readyAccountEditor');
   dialog.setAttribute('aria-label',action==='edit'?'Hesabı redaktə et':'Müştəriyə bağla');
   const heading=document.createElement('h3'),preview=document.createElement('p'),status=document.createElement('p'),form=document.createElement('form');
   heading.textContent=action==='edit'?'Hesabı redaktə et':'Müştəriyə bağla';preview.textContent=(row.email||'Hazır mesaj')+' · '+current.planName;status.setAttribute('role','status');form.autocomplete='off';
   form.innerHTML=action==='edit'?`<label>Hesabın e-poçtu<input name="email" type="email" maxlength="254" autocomplete="off"></label><label>Hesabın şifrəsi<input name="password" type="text" maxlength="512" autocomplete="off" spellcheck="false"></label><label>Hesaba aid əlavə məlumat<textarea name="message" rows="4" maxlength="8000" spellcheck="false"></textarea></label>`:
    `<p>Əvvəlki satışın bağlanmasıdır. Əlavə ödəniş və balans tutulması yaradılmır. Hesab saxlanmış paketinə bağlanır.</p><label>Müştəri axtar<input name="customer" type="search" placeholder="Ad, e-poçt və ya MirPanel ID-si" autocomplete="off"></label><div data-results></div><p data-selected></p><label>Ödənilmiş son tarix<input name="date" type="date" required></label><label class="readyStockCheck"><input name="verified" type="checkbox" required> Hesabı, paketi və müştərinin ödənilmiş son tarixini yoxladım</label>`;
   const actions=document.createElement('div'),save=document.createElement('button'),close=document.createElement('button');actions.className='readyStockActions';save.type='submit';save.className=action==='edit'?'mbtn':'btn primary';save.textContent=action==='edit'?'Yadda saxla':'Müştəriyə bağla';close.type='button';close.className='btn';close.textContent='Bağla';actions.append(save,close);form.append(status,actions);dialog.append(heading,preview,form);accountHost.append(dialog);
   let user=null,timer,revision=0,saving=false,originalAccountValues;
   const update=()=>{save.disabled=saving||current.reserved||(action==='bind'&&(!user||!form.elements.date.value||!form.elements.verified.checked));};
   if(action==='edit'){
    form.elements.email.value=current.email;form.elements.password.value=current.password;form.elements.message.value=current.message;attachPasswordVisibility(form.elements.password);
    originalAccountValues={email:form.elements.email.value,password:form.elements.password.value,message:form.elements.message.value};
    if(!row.assigned&&!row.reviewNote){
     const label=document.createElement('label'),select=document.createElement('select');label.textContent='Paket';select.name='accountPlan';select.append(new Option('Paketi seçin',''));
     for(const item of products.find(p=>p.id===row.productId)?.plans||[])select.append(new Option(item.title,String(item.index)));
     select.value=current.planIndex===null||current.planIndex===undefined?'':String(current.planIndex);
     select.required=!current.packageAvailable;label.append(select);form.prepend(label);
     if(!current.packageAvailable)status.textContent='Saxlanmış paket tam uyğun deyil. Düzgün paketi seçib yadda saxlayın.';
    }
   }
   else{
    const {customer,date,verified}=form.elements;date.oninput=verified.onchange=update;
    customer.oninput=()=>{
     clearTimeout(timer);user=null;const run=++revision,term=customer.value.trim(),results=form.querySelector('[data-results]');results.replaceChildren();form.querySelector('[data-selected]').textContent='';update();if(!term)return;
     timer=setTimeout(async()=>{try{
      const result=await manageAccount({action:'search',q:term});if(!dialog.open||run!==revision)return;
      results.replaceChildren(...result.users.map(person=>{const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=person.name+' · #'+person.memberNumber+' · '+person.email;b.onclick=()=>{user=person;form.querySelector('[data-selected]').textContent='Seçildi: '+person.name+' · #'+person.memberNumber;results.replaceChildren();update();};return b;}));if(!result.users.length)results.textContent='Müştəri tapılmadı.';
     }catch(e){if(dialog.open&&run===revision)results.textContent=e.message||'Axtarış alınmadı.';}},250);
    };
   }
   if(current.reserved)status.textContent='Paket aktiv rezervdədir. Hazırda dəyişiklik etmək mümkün deyil.';
   close.onclick=()=>dialog.close();dialog.oncancel=e=>{if(saving)e.preventDefault();};dialog.onclose=()=>{clearTimeout(timer);for(const input of form.querySelectorAll('input,textarea'))input.value='';dialog.remove();if(trigger.isConnected)trigger.focus();};
   form.onsubmit=async e=>{
    e.preventDefault();update();if(save.disabled)return;saving=true;close.disabled=true;update();status.textContent='Saxlanılır…';
    const values=action==='edit'?{email:form.elements.email.value,password:form.elements.password.value,message:form.elements.message.value}:{userId:user.id,paidUntil:form.elements.date.value,planSignature:row.planSignature};
    if(action==='edit'&&!row.reviewNote&&form.elements.accountPlan?.value){
     const index=Number(form.elements.accountPlan.value),item=products.find(p=>p.id===row.productId)?.plans.find(p=>p.index===index);
     if(index!==current.planIndex&&item){values.index=index;values.planSignature=item.signature;}
    }
    const scopeOnly=action==='edit'&&values.index!==undefined&&['email','password','message'].every(key=>values[key]===originalAccountValues[key]);
    const command=scopeOnly?{action:'relink',id:row.id,revision:current.revision,index:values.index,planSignature:values.planSignature,fromSignature:row.planSignature}:{action:action==='edit'?'edit':'bind',id:row.id,revision:current.revision,...values};
    try{await manageAccount(command,!!row.reviewNote);dialog.close();await refresh();accountStatus(action==='edit'?'Hesab yeniləndi.':'Hesab müştəriyə bağlandı. Əlavə balans tutulmadı.');}
    catch(error){status.textContent=error.message||'Saxlanılmadı.';}finally{saving=false;close.disabled=false;update();}
   };
   update();dialog.showModal();
  }catch(e){say(e.message||'Hesab açıla bilmədi.',true);}finally{trigger.disabled=false;}
 }
 function renderSavedAccount(row){
    const card=document.createElement('article'),details=document.createElement('div'),name=document.createElement('strong'),planName=document.createElement('p'),actions=document.createElement('div');card.className='readySavedAccount';details.className='readySavedDetails';name.textContent=row.email||'Hazır mesajla saxlanmış hesab';planName.textContent=(row.productName||products.find(p=>p.id===row.productId)?.title||'Məhsul adı tapılmadı')+' · '+(row.planName||'Paket adı tapılmadı');actions.className='readySavedActions';details.append(name,planName);card.append(details);
    if(row.reviewRequired){const warning=document.createElement('p');warning.className='warningBox';warning.textContent=row.reviewNote||'Ləğv edilmiş sifarişin hesabı — yoxlama tələb olunur. Avtomatik satışa qaytarılmayıb.';details.append(warning);}
    if(row.customer){const customer=document.createElement('p');customer.textContent=row.customer.name+(row.customer.id?' · #'+row.customer.id:'')+(row.customer.assignedAt?' · Bağlanma / təhvil: '+roomTime.format(new Date(row.customer.assignedAt)):'')+(row.paidUntil?' · Ödənilib: '+row.paidUntil:'');details.append(customer);}
    for(const [action,label,cls] of [['edit',row.assigned?'Məlumatları düzəlt':'Redaktə et','readyAccountEdit'],['delete','Sil','readyAccountDelete'],['bind','Müştəriyə bağla','readyAccountBind']]){if(row.reviewNote&&action!=='edit')continue;const b=document.createElement('button');b.type='button';b.className='btn '+cls;b.textContent=label;b.disabled=!row.editable||row.assigned&&action!=='edit';b.title=b.disabled?'Təhvil və sifariş tarixçəsi qorunur':'';b.onclick=()=>void (row.assigned&&action==='edit'?assignedAction(row,'account','save',b):accountAction(row,action,b));actions.append(b);}
    if(row.assigned){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent='Otağı / hesabı dəyiş';b.onclick=()=>void assignedAction(row,'account','swap',b);actions.append(b);}
    card.append(actions);return card;
 }
 function renderSavedAccounts(){updateStockBrowser();}

 const selected=()=>{const p=products.find(x=>x.id===product.value);return {p,item:p?.plans.find(x=>String(x.index)===plan.value)};};
 const accounts=(draft=false)=>[...messageList.children].map(row=>{
  const value=name=>row.querySelector('[name='+name+']')?.value??'';
  const account={email:value('email').trim(),password:row.dataset.existingNetflix==='true'?'':value('password')};
  if(row.dataset.roomRequest)return {...account,requestId:row.dataset.roomRequest,name:value('name').trim(),pin:value('pin').trim(),...(draft&&row.netflixBlocked?{blocked:row.netflixBlocked}:{})};
  return account;
 });
 const stockError=q('[data-stock-error]'),retry=q('[data-stock-retry]');
 retry.onclick=()=>void refresh();
 function showReadError(failed){
  const english=window.MirpanelTeam&&window.MirpanelTeamI18n?.lang()!=='az';
  stockError.hidden=!failed;
  stockError.firstElementChild.textContent=english?'Stock list could not load. Your last saved data is safe.':'Stok siyahısı yüklənmədi. Son saxlanmış məlumat təhlükəsizdir.';
  retry.textContent=english?'Retry':'Yenidən yüklə';
 }
 form.addEventListener('input',e=>{if(e.target===sales)sales.dataset.dirty='true';controls();});
 const stockErrorText=(text,status)=>window.MirpanelTeam?.role==='seller'&&window.MirpanelTeamI18n?.lang()!=='az'?window.MirpanelTeamI18n.error(text,status):text;
 const say=(text,error=false)=>{report.toggleAttribute('data-i18n-skip',error&&window.MirpanelTeam?.role!=='seller');const translated=ui(text);report.textContent=error&&translated===text&&/[əışğçöü]/iu.test(text)?stockErrorText(text):translated;report.dataset.error=String(error);};
 function controls(){
  const locked=busy||!!pending,absent=!selected().item;
  product.disabled=locked||!loaded;plan.disabled=locked||!loaded;auto.disabled=deliveryReadOnly||locked||absent||selected().item?.readyManaged===false;
  sales.disabled=salesReadOnly||locked||absent;
  for(const node of messageList.querySelectorAll('input,button'))if(!node.closest('[data-netflix-restock-controls]'))node.disabled=locked||absent||node.closest('label[hidden]')!==null;
  template.disabled=messageReadOnly||locked||!selected().p;
  addGuide.setAttribute('aria-disabled',String(template.disabled||template.value.trimEnd().split(/\r?\n/).at(-1)===guideText));
  const dirty=template.value!==(selected().p?.message??'');
  saveMessage.classList.toggle('primary',dirty);
  saveMessage.setAttribute('aria-disabled',String(messageReadOnly||busy||!selected().p||!!(pending&&pending.type!=='message')||(!pending&&!dirty)));
  add.disabled=locked||absent||accounts().length>=20;
  const filled=accounts().filter(row=>row.email||row.password||row.name||row.pin).length;
  const addLabel=filled+' hesabı stoka əlavə et';
  submit.textContent=filled?(window.MirpanelTeam?.role==='seller'?ui(addLabel):addLabel):ui('Stoka əlavə et');
  submit.disabled=busy||absent||(!pending&&!filled)||(pending&&pending.type!=='accounts');
  for(const cell of messageList.querySelectorAll('.readyStockRemove'))cell.hidden=messageList.children.length<2;
  for(const b of host.querySelectorAll('[data-plan-buttons] button'))b.disabled=locked||absent;
  for(const b of host.querySelectorAll('[data-sales-change],[data-sale-value]'))b.disabled=sales.disabled;
  const pasteToggle=q('[data-paste-toggle]');pasteToggle.disabled=locked||absent;q('[data-netflix-fill]').disabled=locked||absent;
  saveSales.disabled=salesReadOnly||busy||absent||(pending&&pending.type!=='sales');
  for(const b of list.querySelectorAll('button'))b.disabled=locked;
 }
 function numberAccounts(){
  [...messageList.children].forEach((row,index)=>{
   const title=ui('Hesab')+' '+(index+1);
   row.querySelector('[data-row-number]').textContent=index+1;
   row.setAttribute('aria-label',title);
  });
 }
 function addAccount(value={}){
  const row=document.createElement('div'),heading=document.createElement('span');
  row.className='readyStockEntry';row.setAttribute('role','row');
  heading.dataset.rowNumber='';heading.setAttribute('role','cell');
  const remove=document.createElement('button'),removeCell=document.createElement('span');remove.type='button';remove.className='btn';remove.innerHTML=stockIcon('x');remove.setAttribute('aria-label',ui('Sətiri sil'));removeCell.setAttribute('role','cell');removeCell.append(remove);
  remove.onclick=()=>{
   const nearby=row.nextElementSibling||row.previousElementSibling;
   row.remove();numberAccounts();row.dispatchEvent(new Event('netflix-restock-remove'));controls();
   (nearby?.querySelector('button')||add).focus();
  };
  removeCell.className='readyStockRemove';row.append(heading);
  const fields=[['E-poçt','email','email',254],['Şifrə','password','text',512]];
  if(selected().p?.id==='netflix'){
   row.dataset.roomRequest=value.requestId||crypto.randomUUID();
   fields.push(['Otaq','name','text',50],['PIN','pin','text',4]);
   row.addEventListener('input',()=>{row.dataset.roomRequest=crypto.randomUUID();});
  }
  for(const [name,field,type,max] of fields){
   const label=document.createElement('label'),box=document.createElement('input'),caption=document.createElement('span');
   label.setAttribute('role','cell');caption.textContent=ui(name);box.placeholder=ui(name);box.setAttribute('aria-label',ui(name));box.name=field;box.type=type;box.maxLength=max;box.autocomplete=field==='password'?'new-password':'off';box.value=value[field]||'';
   if(field==='password'||field==='pin'){box.spellcheck=false;box.autocapitalize='off';}
   if(field==='pin'){box.inputMode='numeric';box.pattern='[0-9]{4}';}
   label.append(caption,box);if(field==='email'||field==='password'){label.classList.add('readyStockHSField');label.insertAdjacentHTML('afterbegin',stockIcon(field==='email'?'mail':'lock'));}if(field==='password'){label.classList.add('readyStockPassword');attachPasswordVisibility(box);box.type='password';box.nextElementSibling.setAttribute('aria-label',ui('Şifrəni göstər'));box.nextElementSibling.setAttribute('aria-pressed','true');}row.append(label);
  }
  row.append(removeCell);
  messageList.append(row);numberAccounts();controls();
  if(row.dataset.roomRequest&&value.blocked){
   const manual=document.createElement('div'),email=row.querySelector('[name=email]');
   manual.className='netflixDirectStock';
   row.append(manual);
   if(value.blocked){
    row.netflixBlocked=value.blocked;
    const reason=document.createElement('p');reason.setAttribute('role','status');reason.className='warningBox';reason.textContent=stockErrorText(value.blocked.reason,422);
    if(window.MirpanelTeam?.role!=='seller'&&value.blocked.orderCode){
     const link=document.createElement('a'),code=encodeURIComponent(value.blocked.orderCode);
     link.href=value.blocked.legacyOrder?'/admin.html?netflixLegacyOrder='+code+'#readyStock':'/admin.html?paymentOrder='+code+'#paymentOrders';
     link.textContent='Sifarişi aç';link.target='_blank';link.rel='noopener';reason.append(' · ',link);
    }
    manual.append(reason);
    const clear=()=>{delete row.netflixBlocked;reason.remove();};
    for(const input of [email,row.querySelector('[name=name]')])input.addEventListener('input',clear,{once:true});
   }
   controls();
  }
 }
 function fillPlans(wanted){
  plan.replaceChildren();for(const x of products.find(x=>x.id===product.value)?.plans||[])plan.add(new Option(x.title,String(x.index)));
  if([...plan.options].some(x=>x.value===wanted))plan.value=wanted;
 }
 function rememberDraft(){
  if(activeProduct){
   const saved=products.find(p=>p.id===activeProduct)?.message??'';
   if(template.value!==saved)messageDrafts.set(activeProduct,template.value);
   else messageDrafts.delete(activeProduct);
  }
  if(activeDraft){
   const paste=q('[data-netflix-paste]');
   drafts.set(activeDraft.key,{accounts:accounts(true),paste:form.elements.netflixPaste.value,pasting:paste.open&&!paste.hidden,sales:sales.dataset.dirty==='true'?sales.value:undefined});
  }
 }
 function renderPlan(){
  const {p,item}=selected();
  const netflix=p?.id==='netflix';
  const planTitle=item?(window.MirpanelTeam?window.MirpanelTeamI18n?.display(item.title)??item.title:item.title):'';
  for(const context of host.querySelectorAll('[data-plan-context]')){
   context.dataset.i18nData='';
   context.textContent=p?[p.title,planTitle].filter(Boolean).join(', '):'';
  }
  roomHost.hidden=!netflix;renderSavedAccounts();
  q('.readyStockTable').classList.toggle('is-netflix',netflix);
  q('[data-paste-summary]').textContent=window.MirpanelTeam&&window.MirpanelTeamI18n?.lang()!=='az'
   ?'Paste many: '+(netflix?'email, password, room, PIN':'email, password')+' — one per line'
   :'Çoxlu yapışdır: '+(netflix?'e-poçt, şifrə, otaq, PIN':'e-poçt, şifrə')+' — hər sətirdə bir hesab';
  form.elements.netflixPaste.placeholder=window.MirpanelTeam&&window.MirpanelTeamI18n?.lang()!=='az'?(netflix?'email, password, room, PIN':'email, password'):(netflix?'e-poçt, şifrə, otaq, PIN':'e-poçt, şifrə');
  const logo=q('[data-product-logo]');logo.innerHTML=stockIcon('cart');
  try{const url=new URL(p?.image,'https://mirpanel.com/');if(p?.image&&url.protocol==='https:'){const image=new Image();image.src=url.href;image.alt='';image.onerror=()=>image.remove();logo.append(image);}}catch{}
  activeProduct=p?.id;template.value=messageDrafts.get(activeProduct)??p?.message??'';
  updateStockBrowser();
  sales.value=item?.sales==null?'':String(item.sales);sales.dataset.dirty='false';
  const draftKey=item?JSON.stringify([p.id,item.index,item.signature]):null;
  if(activeDraft?.key!==draftKey)deliveryProgress.textContent='';
  activeDraft=draftKey?{key:draftKey}:null;
  if(p&&item)lastPlan.set(p.id,plan.value);
  const draft=drafts.get(draftKey);
  if(draft?.sales!==undefined){sales.value=draft.sales;sales.dataset.dirty='true';}
  form.elements.netflixPaste.value=draft?.paste||'';
  const paste=q('[data-netflix-paste]');paste.hidden=!draft?.pasting;paste.open=!!draft?.pasting;
  const planButtons=q('[data-plan-buttons]');planButtons.replaceChildren();
  for(const option of plan.options){const button=document.createElement('button');button.type='button';button.textContent=window.MirpanelTeamI18n&&window.MirpanelTeam?window.MirpanelTeamI18n.display(option.textContent):option.textContent;button.setAttribute('aria-pressed',String(option.selected));button.onclick=()=>{rememberDraft();plan.value=option.value;renderPlan();};planButtons.append(button);}
  q('[data-delivery-detail]').textContent=ui(netflix?'Netflix ayrıca qaydayla işləyir':item?.autoWallet?'Ödənişdən sonra avtomatik təhvil verilir.':'Hesabı müştəriyə siz göndərirsiniz.');
  auto.checked=!!item?.autoWallet;
  messageList.replaceChildren();
  for(const value of draft?.accounts||[{}])addAccount(value);
  updateProductCounts();
  controls();
 }
 function renderCounts(item){
  q('[data-ready-badge]').textContent=item?.ready?item.ready+' '+ui('hazır hesab var'):ui('Hazır hesab yoxdur');
  q('[data-ready-badge]').classList.toggle('is-ok',!!item?.ready);
  q('[data-sales-badge]').textContent=item?.sales===null?ui('Limitsiz satılır'):item?.sales===0?ui('Satış dayandırılıb'):ui('Saytda')+' '+(item?.sales??0)+' '+ui('ədəd satılır');
  q('[data-sales-badge]').classList.toggle('is-ok',item?.sales!==0);
  q('[data-sales-badge]').classList.toggle('is-no',item?.sales===0);
  q('[data-sales]').textContent=!item?'—':item.sales===null?ui('Limitsiz'):item.sales;
  q('[data-ready]').textContent=item?item.ready:'—';
  q('[data-sold]').textContent=item?stockRows.filter(row=>row.bucket==='sold'&&
   (row.kind==='room'||row.historical?row.plan===item.title:row.data.planIndex===item.index&&row.data.planSignature===item.signature)).length:'—';
 }
 function updateProductCounts(){
  const {p,item}=selected();
  for(const button of list.querySelectorAll('[data-product]')){
   const product=products.find(entry=>entry.id===button.dataset.product);
   if(!product)continue;
   const active=p?.id===product.id;
   const duration=title=>String(title).replace(/^(\d+) aylıq$/u,'$1 ay');
   button.setAttribute('aria-pressed',String(active));
   button.querySelector('[data-product-ready]').textContent=product.readyTotal+' '+ui('hazır');
   button.classList.toggle('is-empty',Number(product.readyTotal)===0);
   const total=button.querySelector('[data-product-total]');
   total.hidden=!active||!item;
   const plans=product.id==='netflix'?[]:product.plans.map(plan=>duration(plan.title)+' '+plan.ready);
   total.textContent=ui('Cəmi')+': '+product.readyTotal+(plans.length?' ('+plans.join(' · ')+')':'');
   if(product.unmatchedReady)total.textContent+=' · '+product.unmatchedReady+' '+ui('köhnə paketdə — yoxlama tələb olunur');
  }
 }
 function renderProducts(){
  list.replaceChildren();
  for(const x of [...products].sort((a,b)=>Number(!a.readyTotal)-Number(!b.readyTotal))){
   const b=document.createElement('button');b.type='button';b.className='readyStockProduct';b.dataset.product=x.id;
   const image=document.createElement('span');image.className='readyStockImage';image.textContent='◇';image.setAttribute('aria-hidden','true');
   try{
    const url=new URL(x.image,'https://mirpanel.com/');
    if(x.image&&url.protocol==='https:'){
     const img=document.createElement('img');img.src=url.href;img.alt='';img.loading='lazy';img.addEventListener('error',()=>img.remove(),{once:true});image.append(img);
    }
   }catch{}
   const title=document.createElement('strong'),numbers=document.createElement('span');
   title.textContent=x.title;numbers.dataset.productReady='';if(window.MirpanelTeam){title.dataset.i18nData='';}
   const total=document.createElement('small');total.dataset.productTotal='';
   const copy=document.createElement('span');copy.className='readyStockProductCopy';copy.append(title,numbers);
   b.append(image,copy,total);b.onclick=()=>{if(product.value!==x.id){rememberDraft();product.value=x.id;fillPlans(lastPlan.get(x.id));renderPlan();}};list.append(b);
  }
 }
 async function refresh(){
  if(read)await read.catch(()=>{});
  if(pending||read)return;
  const focused=document.activeElement;
  const entry=focused?.closest('.readyStockEntry');
  const focusIndex=entry?Array.prototype.indexOf.call(messageList.children,entry):-1;
  retry.disabled=true;
  const request=read=api(endpoint);
  try{const next=await request,p=product.value,i=plan.value;showRooms(next.netflixRooms,next.netflixSheetManual??[],true,next.netflixSheetQueue);rememberDraft();savedAccounts=next.accounts||[];soldHistory=next.soldHistory||[];products=next.products;loaded=true;product.replaceChildren(...products.map(x=>new Option(x.title,x.id)));if(products.some(x=>x.id===p))product.value=p;fillPlans(i);renderProducts();renderPlan();if(focusIndex>=0&&focused.name)messageList.children[focusIndex]?.querySelector('[name='+CSS.escape(focused.name)+']')?.focus({preventScroll:true});showReadError(false);}
  catch{showReadError(true);}
  finally{if(read===request)read=null;retry.disabled=false;controls();}
  if(linkedLegacyOrder&&products.some(p=>p.id==='netflix')){
   if(product.value!=='netflix'){product.value='netflix';fillPlans(lastPlan.get('netflix'));renderPlan();}
   tabButtons.find(b=>b.dataset.hsTab==='view')?.click();
   stockBrowser.openSold(linkedLegacyOrder);linkedLegacyOrder=null;
  }
 }
 async function send(type,retried=false){
  if(busy||pending&&pending.type!==type||type==='sales'&&salesReadOnly||type==='message'&&messageReadOnly)return;
  const {p,item}=selected();if(!item)return;
  if(!pending){
   const data={productId:p.id,index:item.index,planSignature:item.signature,requestId:crypto.randomUUID()};
   if(type==='message'){
    if(!template.value.trim())return say('Hazır mesajı yazın.',true);
    pending={type,data:{productId:p.id,message:template.value}};
   }else if(type==='sales'){
    const raw=sales.value.trim();
    if(sales.validity.badInput||!sales.reportValidity()||(raw!==''&&(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)>10000)))return say('Boş (limitsiz) və ya 0–10000 arası tam stok sayı yazın.',true);
    Object.assign(data,{expectedVersion:p.version,available:raw===''?null:Number(raw)});
   }else{
    const values=accounts().filter(x=>x.email||x.password||x.name||x.pin);
   if(p.id==='netflix'){
     if(!values.length||values.some(x=>!x.email))return say('Hesabın e-poçtunu yazın.',true);
     if(values.some(x=>!x.password.trim()))return say('Hesabın şifrəsini yazın.',true);
     if(values.some(x=>!x.name))return say('Otaq adı tapılmadı. Otaq adını yazın.',true);
     if(values.some(x=>!/^\d{4}$/.test(x.pin)))return say('PIN 4 rəqəm olmalıdır.',true);
     pending={type,data:{netflixRoomCards:values,...(window.MirpanelTeam?.role==='seller'?{productId:p.id,index:item.index,planSignature:item.signature}:{})}};
    }else{
    if(values.some(x=>!x.email||!x.password.trim()))return say('Hər hesab üçün e-poçt və şifrə yazın.',true);
    Object.assign(data,{accounts:values});
    if(auto.checked!==item.autoWallet)data.autoWallet=auto.checked;
    if(!data.accounts.length&&data.autoWallet===undefined)return say('Hesab əlavə edin və ya təhvil ayarını dəyişin.',true);
    }
   }
   pending??={type,data};
  }
  busy=true;controls();say('Saxlanılır…');
  try{
   const result=await api(endpoint+(type==='accounts'?'':'/'+type),{method:'POST',body:JSON.stringify(pending.data)});
   const submitted=pending.data.netflixRoomCards;
   if(type==='accounts'&&Number(result.added)>0)stockAdded(Number(result.added),p.title+', '+(window.MirpanelTeam?window.MirpanelTeamI18n?.display(item.title)??item.title:item.title),()=>messageList.querySelector('input'));
   pending=null;if(type==='accounts'){
    drafts.delete(activeDraft?.key);messageList.replaceChildren();
    for(const row of submitted??[]){
     const blocked=result.blocked?.find(r=>r.email===row.email.toLowerCase()&&r.roomKey===row.name.normalize('NFC').toLowerCase());
     if(blocked)addAccount({...row,requestId:undefined,blocked});
    }
    if(!messageList.children.length)addAccount();
   }
   if(type==='sales')sales.dataset.dirty='false';
   if(type==='message'){p.message=result.message;messageDrafts.delete(p.id);template.value=result.message;}
   const fulfillment=result.fulfillment;
   const notice=fulfillment?.orders?' '+fulfillment.orders+' sifarişə '+fulfillment.units+' hesab təhvil verildi.':fulfillment?.pending?' Gözləyən sifarişlərin təhvili arxa planda yenidən yoxlanacaq.':'';
   say((type==='message'?'Hazır mesaj saxlanıldı.':type==='sales'?'Satış stoku saxlanıldı.':result.added?'':'Təhvil ayarı saxlanıldı.')+notice);
   if(fulfillment?.units){
    window.dispatchEvent(new Event('mirpanel:ready-stock-delivered'));
    try{localStorage.setItem('mirpanel.ready-stock-delivered',String(Date.now()));}catch{}
   }
   await refresh();
   if(result.netflixBatch){
    if(Array.isArray(result.netflixBatch.roomIds)){
     say(netflixStockSummary(result)+notice);
     for(const outcome of result.roomOutcomes||[]){
      const line=document.createElement('div'),badge=document.createElement('strong');
      line.className='netflixDirectOutcome';line.append(ui('Otaq')+' '+outcome.name+' ');
      badge.textContent=ui(outcome.kind==='released'?'↻ Yenidən satışa':'✓ Yeni');line.append(badge);report.append(line);
     }
     return;
    }
    const rooms=currentRooms.filter(r=>result.netflixBatch.groupIds.includes(r.groupId));
    if(rooms.length===result.netflixBatch.total){const assigned=rooms.filter(r=>r.deliveryId||r.legacyAssignmentId).length,reserved=rooms.filter(r=>r.status==='reserved').length,free=rooms.filter(r=>r.sellable).length,review=rooms.length-assigned-reserved-free;
     say(result.added+' yer əlavə edildi: '+assigned+' təhvil verildi, '+reserved+' rezervdə, '+free+' satışa açıqdır.'+(review?' '+review+' yoxlama tələb edir.':'')+' Satış limiti hazır yer sayından ayrıdır.');}
   }
  }catch(e){
   if(type==='accounts'&&e.code==='READY_STOCK_PLAN_CHANGED'&&!retried&&pending?.data?.accounts){
    const data=pending.data;pending=null;busy=false;
    await refresh();
    const next=products.find(x=>x.id===data.productId)?.plans?.find(x=>x.index===data.index);
    if(next&&selected().p?.id===data.productId){pending={type,data:{...data,planSignature:next.signature,requestId:crypto.randomUUID()}};return send(type,true);}
   }
   const reason=e.serverMessage||(window.MirpanelTeam?null:e.message);
   if([400,409,422].includes(e.status)){pending=null;say(reason||'Məlumat dəyişib. Yenidən cəhd edin.',true);await refresh();}
   else say((reason||'Nəticə təsdiqlənmədi.')+' Eyni düymə ilə yenidən cəhd edin. Mətnlər qorunub.',true);
  }finally{busy=false;controls();}
 }
 product.onchange=()=>{rememberDraft();fillPlans(lastPlan.get(product.value));renderPlan();};
 auto.onchange=async()=>{
  if(deliveryReadOnly||busy||pending)return;const {p,item}=selected();if(!item)return;
  const enabled=auto.checked,previous=!!item.autoWallet,waiting=item.allowWaiting;
  if(typeof waiting!=='boolean'){auto.checked=previous;deliveryProgress.dataset.error='true';deliveryProgress.textContent=ui('Təhvil ayarı saxlanılmadı.');return;}
  busy=true;controls();deliveryProgress.dataset.error='false';deliveryProgress.textContent=ui('Saxlanılır…');
  try{
   const result=await api(endpoint,{method:'POST',body:JSON.stringify({readyDeliverySettings:{productId:p.id,index:item.index,planSignature:item.signature,autoWallet:enabled,allowWaiting:waiting}})});
   item.autoWallet=enabled;
   if(result.fulfillment?.units)window.dispatchEvent(new Event('mirpanel:ready-stock-delivered'));
   await refresh();
   deliveryProgress.textContent=ui('✓ saxlandı');
  }
  catch(e){auto.checked=previous;deliveryProgress.dataset.error='true';deliveryProgress.textContent=e.message||ui('Təhvil ayarı saxlanılmadı.');}finally{busy=false;controls();}
 };
 plan.onchange=()=>{rememberDraft();renderPlan();};add.onclick=()=>{addAccount();messageList.lastElementChild.querySelector('input').focus();};
 template.oninput=controls;saveMessage.onclick=()=>{if(saveMessage.getAttribute('aria-disabled')!=='true')void send('message');};
 addGuide.onclick=()=>{
  if(addGuide.getAttribute('aria-disabled')==='true')return;
  const text=template.value.trimEnd(),next=(text?text+'\n\n':'')+guideText;
  if(next.length>template.maxLength){say('Keçid üçün hazır mesajı bir qədər qısaldın.',true);return;}
  template.value=next;controls();template.focus();template.setSelectionRange(next.length,next.length);
  say('Keçid hazır mesaja əlavə edildi. Hazır mesajı saxlayın.');
 };
 saveSales.onclick=()=>void send('sales');form.onsubmit=e=>{e.preventDefault();void send('accounts');};
 let detailCheckedAt=Date.now();
 async function pollRooms(){
  const visible=()=>host.isConnected&&!document.hidden&&!host.closest('[hidden],.hidden');
  const editing=()=>window.MirpanelAdminEditorActive?.(host)||document.querySelector('.readyAssignedDialog[open]')||host.querySelector('.readyStockRecordOperations:not([hidden]),dialog[open]');
  if(!visible()||read||busy||pending||editing())return;
  const full=Date.now()-detailCheckedAt>=60000;
  read=api(endpoint+(full?'':'?view=summary'));
  try{
   const next=await read;
   if(!visible()||busy||pending||editing())return;
   for(const stock of next.products){
    const current=products.find(p=>p.id===stock.id);
    if(!current)continue;
    current.readyTotal=stock.readyTotal;
    for(const item of current.plans){
     const plan=stock.plans.find(p=>p.index===item.index&&p.signature===item.signature);
     if(plan){item.ready=plan.ready;item.sales=plan.sales;item.waiting=plan.waiting;item.allowWaiting=plan.allowWaiting;item.autoWallet=plan.autoWallet;}
    }
    if(selected().p?.id===stock.id){
     auto.checked=!!selected().item?.autoWallet;
     if(sales.dataset.dirty!=='true'&&document.activeElement!==sales)sales.value=selected().item?.sales??'';
    }
    current.unmatchedReady=stock.unmatchedReady;
   }
   updateProductCounts();renderCounts(selected().item);
   if(full){
    detailCheckedAt=Date.now();
    showRooms(next.netflixRooms,next.netflixSheetManual??[],false,next.netflixSheetQueue);
    savedAccounts=next.accounts||[];soldHistory=next.soldHistory||[];renderSavedAccounts();
   }
   showReadError(false);
  }catch{showReadError(true);}
  finally{read=null;}
 }
 const stopPolling=visiblePoll(()=>host.isConnected?pollRooms():stopPolling());
 window.addEventListener('pagehide',stopPolling,{once:true});
 if(window.MirpanelTeam)document.addEventListener('mirpanel:team-language',()=>{
  if(!host.isConnected)return;
  translateStock(host.querySelector('.readyStockLeft'));
  product.setAttribute('aria-label',ui('Məhsul'));
  if(!pending&&!busy)void refresh();
 });
 addAccount();mounts.set(host,refresh);void refresh();
}
