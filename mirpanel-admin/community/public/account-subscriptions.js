import {openSubscriptionPicker} from './subscription-picker.js?v=payment-return-1';
import {renewalDate,renewalIcon,ensureRenewalCardStyle} from './renewal-card.js?v=renewal-deferred-1';
import {supportDate} from './support-staff-display.js?v=support-q-1';
const svgPaths={
 calendar:'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16M8 15h2m4 0h2',
 wallet:'M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v10H6a3 3 0 0 1-3-3V7m17 5h-4v4h4m-3-2h.01',
 plus:'M12 5v14M5 12h14',
 warning:'M12 3 2 21h20ZM12 9v5m0 3h.01',
 refresh:'M20 8a8 8 0 1 0 0 8m0-13v5h-5',
 box:'m3 7 9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5m-9 5v10'
};
const icon=kind=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(s.namespaceURI,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');p.setAttribute('d',svgPaths[kind]);s.append(p);return s;};
export const urgency=days=>days>=11?'green':days>=8?'orange':days>=4?'amber':'red';
const azMoney=cents=>(cents/100).toFixed(2).replace('.',',')+' ₼';
const knownPrice=cents=>Number.isSafeInteger(cents)&&cents>=0;
const expired=row=>row.expired===true||Number.isInteger(row.days)&&row.days<0;
// An unpaid bank attempt never locks a renewal: opening the packages closes it.
const unpaidAttempt=row=>row.openRenewal?.unpaidAttempt===true&&!row.renewalBlocked;
const pendingRenewal=row=>!unpaidAttempt(row)&&(!!row.openRenewal||row.renewalBlocked||['reserved','pending','preparing','renewal_waiting','renewed'].includes(row.renewalStatus)||['pending','paid'].includes(row.appleRenewalPayment?.state));
const expiredNetflix=row=>row.productId==='netflix'&&expired(row);
const dayLabel=days=>days===0?'Bu gün bitir':Math.max(0,days)+' gün qaldı';
const dateLabel=iso=>supportDate(iso);
function productPhoto(el,source){
 const photo=el('span',{class:'subs-image'},icon('box'));
 try{const url=new URL(source,location.origin);if(source&&['https:','http:'].includes(url.protocol)){const img=el('img',{src:url.href,alt:'',loading:'lazy'});img.onerror=()=>img.remove();photo.append(img);}}catch{}
 return photo;
}
export function summarize(rows){
 const active=rows.filter(x=>!expired(x)&&Number.isInteger(x.days)&&x.days>=0);
 const soon=active.filter(x=>x.days<=30&&!x.roomDetached);
 const planned=soon.filter(x=>x.paidRenewal?.state==='paid_waiting');
 const unpaid=soon.filter(x=>!x.openRenewal?.paid&&!x.paidRenewal);
 let total=0,unpriced=0,estimated=0;
 for(const row of unpaid){
  if(knownPrice(row.renewalCents))total+=row.renewalCents;
  else if(knownPrice(row.lastPurchaseCents)){total+=row.lastPurchaseCents;estimated++;}
  else unpriced++;
 }
 return {active:active.length,soon:soon.length,planned:planned.length,week:unpaid.filter(x=>x.days<=7).length,unpriced,estimated,total:unpaid.length&&unpriced===unpaid.length?null:total};
}
export function mountSubscriptions({content,el,button,link,api,validate,initial,initialRequest,onData,onUnauthorized,spinner,readOnly=false}){
 const life=new AbortController(),root=el('div',{class:'account-subscriptions'}),count=el('span',{class:'subs-count',hidden:''}),body=el('div',{class:'subs-body'}),notice=el('p',{class:'subs-notice',role:'status'});
 const css='/community-assets/account-subscriptions.css?v=bell-menu-2';
 if(!document.head.querySelector('link[data-subscriptions]'))document.head.append(el('link',{rel:'stylesheet',href:css,'data-subscriptions':'','data-shell-persistent':''}));
 const heading=el('header',{class:'subs-panel'},el('div',{class:'subs-heading'},el('span',{class:'subs-icon'},icon('calendar')),el('h1',{},'Abunəliklərim'),count),el('p',{},'Abunəliklərinizin nə vaxt bitdiyini bir baxışda görün'));
 root.append(heading,notice,body);content.replaceChildren(root);
 const loading=()=>spinner?.()||el('div',{class:'account-skeleton','aria-label':'Abunəliklər yoxlanılır','aria-busy':'true'});
 let running=false,dialog=null,soonOnly=false,deepLinkHandled=false,hasData=!!initial,lastData=null,refreshFailed=false,applePending=false;
 const alive=()=>!life.signal.aborted&&root.isConnected;
 function picker(row,resumeDraft){
  if(row.paidRenewal)return;
  if(row.openRenewal?.paid&&row.openRenewal.orderCode){
   location.href=((window.MirpanelPreview||window.MirpanelManagement)?location.pathname:'/profil')+'?tab=sifarislerim&order='+encodeURIComponent(row.openRenewal.orderCode);
   return;
  }
  if(dialog?.open)return;
  dialog=openSubscriptionPicker({root,row,api,el,button,resumeDraft,onClose:()=>dialog=null,onDone:()=>void load(true)});
 }
 function card(row){
  const photo=productPhoto(el,row.currentImage||row.image);
  const known=Number.isInteger(row.days),endingSoon=known&&row.days>=1&&row.days<=7;
  const ended=expired(row),newPurchase=expiredNetflix(row)&&!pendingRenewal(row),blocked=!unpaidAttempt(row)&&(row.renewalBlocked||['reserved','pending','preparing','renewal_waiting','renewed'].includes(row.renewalStatus));
  const migrated=row.productId==='netflix'&&(row.convertedMonthly||row.legacyTerm===true);
  const remaining=el('strong',{class:'subs-days','data-tone':ended?'expired':known?urgency(row.days):'unknown'},ended?(migrated?'Vaxtı bitib':'Bitdi'):migrated?'Aktiv':known?dayLabel(row.days):'Müddət məlum deyil');
  if(ended)remaining.prepend(icon('calendar'));
  const time=row.expiresOn?el('time',{datetime:row.expiresOn,title:'Bakı vaxtı'},dateLabel(row.expiresOn)):null;
  const rowStatus=newPurchase||unpaidAttempt(row)?null:row.renewalMessage||{reserved:'Ödəniş gözlənilir',pending:'Ödəniş yoxlanılır',renewal_waiting:'Yenilənəcək',preparing:'Hazırlanır',renewed:'Yenilənib — yeni alış tarixçədə saxlanılıb',failed:'Son yeniləmə tamamlanmadı'}[row.renewalStatus];
  const expiry=time?el('span',{class:'subs-expiry'},ended?'Bitdi: ':'Bitir: ',time):null;
  const item=el('article',{class:'subs-card','data-subscription-id':row.id,tabindex:'-1','data-expired':String(ended),'data-ending-soon':endingSoon?'true':undefined},
   el('div',{class:'subs-card-head'},photo,el('div',{class:'subs-product'},el('h2',{},row.title),el('p',{},el('span',{class:'subs-plan'},row.plan),expiry)),remaining));
  if(migrated&&row.refundCents>0)item.append(el('p',{class:'subs-renew-status'},'Balansa qaytarılıb: '+azMoney(row.refundCents)));
  if(row.planStopped){
   item.append(el('p',{class:'subs-renew-status'},'Plan dayandırılıb — bitmə: ',time.cloneNode(true)));
   expiry?.remove();
   return item;
  }
  if(row.paidRenewal){
   ensureRenewalCardStyle();
   const old=row.paidRenewal.expiresOn||row.expiresOn;
   const validDate=/^\d{4}-\d{2}-\d{2}$/.test(old||'');
   const date=validDate?dateLabel(old):null;
   const badge=el('span',{class:'subs-renewed-badge'});
   badge.innerHTML=renewalIcon()+' Yenilənib';
   item.querySelector('h2').after(badge);
   remaining.remove();
   if(expiry)expiry.remove();
   const remainingDays=validDate?Math.max(0,Math.floor((Date.parse(old+'T00:00:00+04:00')+14400000)/86400000)-Math.floor((Date.now()+14400000)/86400000)):null;
   const details=el('div',{class:'subs-renewed-details'});
   if(date)details.append(el('span',{},'Cari abunə bitir: ',el('time',{datetime:old},date)));
   if(remainingDays!==null)details.append(el('span',{},'Qalıb: '+remainingDays+' gün'));
   const {plannedStartsOn,plannedEndsOn}=row.paidRenewal;
   if(/^\d{4}-\d{2}-\d{2}$/.test(plannedStartsOn||'')&&/^\d{4}-\d{2}-\d{2}$/.test(plannedEndsOn||'')){
    details.append(el('span',{},'Yeni müddət: ',el('time',{datetime:plannedStartsOn},dateLabel(plannedStartsOn)),
     ' – ',el('time',{datetime:plannedEndsOn},dateLabel(plannedEndsOn))));
   }
   const done=row.paidRenewal.state==='delivered';
   if(done&&date)badge.append(' · Bitir: '+date);
   const message=done?'Yeniləməniz tamamlanıb.':plannedStartsOn&&row.paidRenewal.state==='paid_waiting'?'Yeniləmə ödənilib — '+dateLabel(plannedStartsOn)+' tarixində aktivləşəcək.':!date?'Yeniləməniz ödənilib.':row.paidRenewal.method==='new_account'?
    'Yeniləməniz ödənilib. '+date+'-da cari abunə bitən kimi yeni hesab məlumatları Sifarişlərim-də görünəcək.':
    'Yeniləməniz ödənilib. Cari abunəniz '+date+'-da bitən kimi yeni müddət avtomatik başlayacaq.';
   const disabled=el('button',{type:'button',class:'subs-renew subs-renewed-button',disabled:'disabled'},'Yenilənib');
   if(done&&details.querySelector('time'))details.querySelector('time').append(' '+(renewalDate(row.paidRenewal.expiresAt)?.time||'00:00'));
   const bar=done&&row.paidRenewal.progress!=null?el('progress',{class:'subs-progress','aria-label':'Qalan müddət','data-tone':remainingDays===0?'red':remainingDays<7?'orange':'green',max:100,value:row.paidRenewal.progress}):null;
   item.append(details,el('p',{class:'subs-renew-status'},message),el('div',{class:'subs-actions'},bar,disabled));
   return item;
  }
  if(!newPurchase&&!expiredNetflix(row)&&knownPrice(row.renewalCents))item.append(el('dl',{class:'subs-prices'},el('div',{},el('dt',{title:'Cari yeniləmə qiyməti'},'Yeniləmə'),el('dd',{},azMoney(row.renewalCents)))));
  if(row.renewalStatus==='renewal_waiting'){expiry?.append(el('strong',{class:'subs-renew-status'},' · Yenilənəcək'));item.append(el('p',{class:'subs-renew-status'},'Yeniləmə ödənişi qəbul edilib. Mövcud abunəliyiniz bitəndə icraya yönləndiriləcək'));}
  if(rowStatus&&row.renewalStatus!=='renewal_waiting')item.append(el('p',{class:'subs-renew-status'},rowStatus));
  if(newPurchase){
   if(!readOnly&&row.renewUrl){
    const purchase=button('Yenidən al',()=>picker(row));purchase.className='subs-renew';purchase.prepend(icon('refresh'));
    item.append(el('div',{class:'subs-actions'},purchase));
   }
  }else if((!expiredNetflix(row)||row.openRenewal?.paid)&&(known||row.renewUrl||row.openRenewal?.paid)){
   const locked=blocked||expiredNetflix(row)&&pendingRenewal(row);
   const available=row.renewUrl||row.options?.some(o=>o.canRenew),renew=button(row.openRenewal?.paid?'Müraciətə bax':locked?'Yenilənmə qeydə alınıb':'Yenilə',()=>{if(row.openRenewal?.paid){location.href=((window.MirpanelPreview||window.MirpanelManagement)?location.pathname:'/profil')+'?tab=sifarislerim&order='+encodeURIComponent(row.openRenewal.orderCode);return;}if(!locked&&(!readOnly||window.MirpanelPreview||window.MirpanelManagement)&&available)picker(row);});if((!available||locked)&&!row.openRenewal?.paid)renew.disabled=true;if(readOnly&&!window.MirpanelPreview&&!window.MirpanelManagement)renew.setAttribute('data-view-disabled','');renew.prepend(icon('refresh'));renew.className='subs-renew';
   // Netflix rooms are not extended: "Yenilə" opens the product page for a new room.
   if(row.productId==='netflix'&&!row.openRenewal?.paid){renew.disabled=false;renew.removeAttribute('data-view-disabled');renew.addEventListener('click',e=>{e.stopImmediatePropagation();e.preventDefault();location.href='/mehsul/netflix-sexsi';},{capture:true});}
   if(row.days<=6)renew.dataset.urgent='true';
   const bar=row.progress==null?el('div',{class:'subs-progress subs-progress-unknown','data-tone':urgency(row.days),'aria-hidden':'true'}):el('progress',{class:'subs-progress','aria-label':'Qalan müddət','data-tone':urgency(row.days),max:100,value:row.progress});
   item.append(el('div',{class:'subs-actions'},...(!ended?[bar]:[]),renew));
  }
  if(!newPurchase&&!row.renewUrl&&row.renewalUnavailable)item.append(el('p',{class:'subs-renew-status'},row.renewalUnavailable));
  return item;
 }
 function render(rows,renewals=[]){
  applePending=!readOnly&&rows.some(x=>x.expiredRenewalPaymentId||x.productId==='netflix'&&x.appleRenewalPayment?.state==='pending'&&!x.renewalBlocked);
  const x=summarize(rows);
  count.hidden=false;const endedCount=rows.filter(expired).length;count.textContent=x.active+' aktiv'+(endedCount?' · '+endedCount+' bitmiş':'');
  const list=el('div',{class:'subs-list'}),endList=el('div',{class:'subs-list'}),filterStatus=el('p',{class:'subs-filter-status',role:'status'});
  const endedGroup=el('details',{class:'subs-panel subs-ended','data-expired-group':''},el('summary',{},'Bitənlər · '+endedCount),endList);
  const target=new URLSearchParams(location.search).get('subscription');
  const previousGroup=body.querySelector('[data-expired-group]');
  endedGroup.open=previousGroup?previousGroup.open:rows.some(x=>expired(x)&&x.id===target);
  const toggle=button('Balansı hazırla',()=>{soonOnly=!soonOnly;showRows();});toggle.className='subs-balance';
  function showRows(){
   toggle.setAttribute('aria-pressed',String(soonOnly));
   toggle.replaceChildren(icon('plus'),soonOnly?'Hamısını göstər':'Balansı hazırla');
   toggle.title='30 gün ərzində bitəcək abunəlikləri göstərir; balans əməliyyatı yaratmır.';
   filterStatus.textContent=soonOnly?'30 gün ərzində bitəcək abunəliklər göstərilir.':'';
   const ordered=[...rows].sort((a,b)=>Number(expired(a))-Number(expired(b))||(expired(a)?String(b.expiresOn).localeCompare(String(a.expiresOn)):(a.days??Infinity)-(b.days??Infinity)));
   const shown=ordered.filter(row=>!expired(row)&&(!soonOnly||Number.isInteger(row.days)&&row.days>=0&&row.days<=30));
   list.replaceChildren(...(shown.length?shown.map(card):[el('p',{class:'subs-panel subs-empty'},soonOnly?'30 gün ərzində bitəcək abunəlik yoxdur.':'Aktiv abunəliyiniz yoxdur.')]));
   endList.replaceChildren(...ordered.filter(expired).map(card));endedGroup.hidden=soonOnly;
  }
  showRows();
  if(!deepLinkHandled&&target){const match=[...list.children,...endList.children].find(n=>n.dataset.subscriptionId===target);if(match){deepLinkHandled=true;requestAnimationFrame(()=>{match.scrollIntoView({block:'nearest'});match.focus({preventScroll:true});});}}
  const summary=el('div',{class:'subs-panel subs-summary'},el('span',{class:'subs-icon'},icon('wallet')),el('div',{},
   el('p',{},'30 gündə yenilənəcək'),el('div',{},el('strong',{},x.total===null?'Qiymət məlum deyil':azMoney(x.total)),el('small',{},' · '+x.soon+' abunəlik')),
   x.planned?el('p',{},x.planned+' yeniləmə artıq ödənilib. Göstərilən məbləğ qalan ödənişlər üçündür.'):null,
   x.unpriced?el('p',{},x.unpriced+' abunəliyin qiyməti məlum deyil; cəmə daxil edilməyib.'):null),toggle);
  const warning=x.week?el('p',{class:'subs-warning'},icon('warning'),x.week+' abunəliyin müddəti bu həftə bitir. Kəsilməməsi üçün indidən yeniləyə bilərsiniz.'):null;
  body.replaceChildren(summary,...(warning?[warning]:[]),filterStatus,list,...(endedCount?[endedGroup]:[]),
   ...(rows.some(row=>row.estimated)?[el('p',{class:'subs-footnote'},'Ayrıca bitmə tarixi saxlanmayıbsa, tarix faktiki təhvil günü və məlum paket müddətindən hesablanır.')]:[]));
  if(renewals.length){const history=el('section',{class:'subs-panel'},el('h2',{},'Yenilənmələr'));for(const r of renewals){const source=rows.find(row=>row.id===r.sourceId)||rows.find(row=>row.productId===r.productId);const until=r.state==='delivered'&&r.expiresAt&&Number.isFinite(Date.parse(r.expiresAt))?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',dateStyle:'short'}).format(new Date(r.expiresAt)):null;const card=el('article',{class:'subs-renewal-history'},el('div',{class:'subs-card-head'},productPhoto(el,source?.currentImage||source?.image),el('h3',{},r.title+' · '+r.plan)),el('p',{},r.status),el('p',{},'Əvvəlki sifariş № '+r.sourceOrderCode+' · '+azMoney(r.cents)),until?el('p',{},'Bitir: '+dateLabel(until)):el('p',{},'Başlanğıc: '+supportDate(r.dueAt)));if(r.reason)card.append(el('p',{},r.reason));if(r.orderCode)card.append(link('Yeni sifariş № '+r.orderCode,'/profil?tab=sifarislerim&order='+encodeURIComponent(r.orderCode)));if(!readOnly&&!r.orderId&&r.state!=='cancelled'){const cancel=button('Yenilənməni ləğv et',async()=>{if(!confirm('Yenilənmə ləğv edilsin? Ödənilmiş məbləğ balansa qaytarılacaq.'))return;cancel.disabled=true;try{await api('/api/payments/shop/renewal',{action:'cancel',id:r.id});void load(true);}catch(e){notice.textContent=e.message;cancel.disabled=false;}});card.append(cancel);}history.append(card);}body.append(history);}
  const params=new URLSearchParams(location.search),source=params.get('renewSource'),order=params.get('renewOrder');if(!readOnly&&!deepLinkHandled&&source){deepLinkHandled=true;const row=rows.find(x=>x.id===source);if(row)picker(row,params.get('renewDraft'));}if(!readOnly&&!deepLinkHandled&&order){deepLinkHandled=true;const row=rows.find(r=>r.orderCode===order&&(!params.has('renewLine')||r.sourceLine===Number(params.get('renewLine'))));if(row&&!renewals.some(r=>r.sourceId===row.id&&r.state!=='cancelled'))picker(row);else notice.textContent='Uyğun aktiv abunəlik tapılmadı və ya yenilənmə artıq qeydə alınıb.';}
 }
 async function load(background=false,started=null){
  if(running||!alive())return;running=true;
  if(!hasData){notice.textContent='';body.replaceChildren(loading());}
  try{const result=await(started||api('/api/payments/shop/subscriptions'));if(!alive())return;validate(result);onData?.(result);
   notice.replaceChildren();hasData=true;refreshFailed=false;
   if(!dialog?.open){const signature=JSON.stringify(result);if(signature!==lastData){render(result.subscriptions,result.renewals);lastData=signature;}}
  }
  catch(e){if(!alive())return;refreshFailed=true;
   if([401,403].includes(e.status)){onData?.(null);if(dialog?.open)dialog.close();count.hidden=true;body.replaceChildren();notice.replaceChildren();onUnauthorized?.();return;}
   const retry=button('Yenidən cəhd et',()=>load(hasData));
   if(!hasData){count.hidden=true;body.replaceChildren(el('div',{class:'subs-panel'},el('p',{},'Abunəliklər alınmadı.'),retry));}
   else notice.replaceChildren('Abunəliklər yenilənmədi. ',retry);
  }
  finally{running=false;}
 }
 let elapsed=0;
 const timer=setInterval(()=>{elapsed+=5000;if(!document.hidden&&!dialog?.open&&(applePending||!refreshFailed&&elapsed>=30000)){elapsed=0;void load(true);}},5000);
 const focus=()=>{if(applePending&&!document.hidden&&!dialog?.open)void load(true);};
 window.addEventListener('focus',focus,{signal:life.signal});document.addEventListener('visibilitychange',focus,{signal:life.signal});
 if(initial){validate(initial);render(initial.subscriptions,initial.renewals);lastData=JSON.stringify(initial);}
 void load(!!initial,initialRequest);
 return()=>{life.abort();clearInterval(timer);if(dialog?.open)dialog.close();root.remove();};
}
