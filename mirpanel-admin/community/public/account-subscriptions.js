import {node,glyph,button,linkTo,pictureNode,watchPictures,sectionHead,emptyCard,money,dayName,dayOf,when,openSheet,sheetActions} from './account-kit.js?v=pf-1';
import {subscriptionEnded as expired,activeSubscriptions} from './subscription-state.js?v=pf-1';
import {openSubscriptionPicker} from './subscription-picker.js?v=pf-1';
const knownPrice=cents=>Number.isSafeInteger(cents)&&cents>=0;
const validDay=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'');
export const urgency=days=>days>7?'g':days>3?'y':'r';
// An unpaid bank attempt never locks a renewal: opening the packages closes it.
const unpaidAttempt=row=>row.openRenewal?.unpaidAttempt===true&&!row.renewalBlocked;
const busyStates=['reserved','pending','preparing','renewal_waiting','renewed'];
const pendingRenewal=row=>!unpaidAttempt(row)&&(!!row.openRenewal||row.renewalBlocked||busyStates.includes(row.renewalStatus)||['pending','paid'].includes(row.appleRenewalPayment?.state));
const expiredNetflix=row=>row.productId==='netflix'&&expired(row);
const leftText=days=>days===0?'Bu gün bitir':Math.max(0,days)+' gün qaldı';
// What renewing everything that ends within 30 days costs. A price that is not known is
// counted apart and never guessed from an older purchase.
export function summarize(rows){
 const active=activeSubscriptions(rows);
 const soon=active.filter(row=>Number.isInteger(row.days)&&row.days<=30&&!row.roomDetached&&!row.planStopped&&!row.openRenewal?.paid&&!row.paidRenewal);
 const priced=soon.filter(row=>knownPrice(row.renewalCents));
 return {active:active.length,soon:soon.length,unpriced:soon.length-priced.length,total:priced.reduce((sum,row)=>sum+row.renewalCents,0)};
}
export function mountSubscriptions({content,head,balance,api,validate,initial,initialRequest,onData,onUnauthorized,spinner,readOnly=false}){
 const life=new AbortController(),count=node('span',{class:'mpa-tag g subs-count',hidden:true}),heading=head?.()||sectionHead('cal','Abunəliklərim','Nə vaxt bitir, bir baxışda görün');
 heading.append(count);
 const notice=node('p',{class:'mpa-c mpa-note subs-notice',role:'status'}),body=node('div',{class:'mpa-list subs-body'}),root=node('div',{class:'mpa-list account-subscriptions'},heading,notice,body);
 content.replaceChildren(root);watchPictures(body,life.signal);
 const loading=()=>spinner?.()||emptyCard('Yüklənir…');
 const preview=()=>!!(window.MirpanelPreview||window.MirpanelManagement);
 const orderUrl=code=>(preview()?location.pathname:'/profil')+'?tab=sifarislerim&order='+encodeURIComponent(code);
 let running=false,dialog=null,deepLinkHandled=false,hasData=!!initial,lastData=null,refreshFailed=false,applePending=false;
 const alive=()=>!life.signal.aborted&&root.isConnected;
 function picker(row){
  if(row.paidRenewal)return;
  if(row.openRenewal?.paid&&row.openRenewal.orderCode){location.href=orderUrl(row.openRenewal.orderCode);return;}
  if(dialog?.open)return;
  dialog=openSubscriptionPicker({root,row,api,balance,onClose:()=>{dialog=null;},onDone:()=>void load(true)});
 }
 function renewButton(row,ended){
  const paid=row.openRenewal?.paid,locked=!unpaidAttempt(row)&&(row.renewalBlocked||busyStates.includes(row.renewalStatus))||expiredNetflix(row)&&pendingRenewal(row);
  const available=row.renewUrl||row.options?.some(o=>o.canRenew),mayAct=!readOnly||preview();
  const b=button(paid?'Müraciətə bax':locked?'Yenilənmə qeydə alınıb':ended?'Yenidən al':'Yenilə',()=>{
   if(paid){location.href=orderUrl(row.openRenewal.orderCode);return;}
   // Netflix rooms are not extended: "Yenilə" opens the product page for a new room.
   if(row.productId==='netflix'&&!ended){location.href='/mehsul/netflix-sexsi';return;}
   if(!locked&&mayAct&&available)picker(row);
  },'mpa-b'+(ended||paid||locked?'':' y')+' subs-renew',paid||locked||ended?null:'re');
  if(!paid&&(locked||!available)&&!(row.productId==='netflix'&&!ended))b.disabled=true;
  if(!mayAct&&!paid&&!(row.productId==='netflix'&&!ended))b.setAttribute('data-view-disabled','');
  return b;
 }
 const bar=(value,label='Qalan müddət')=>{const n=node('div',{class:'mpa-pb subs-progress',role:'progressbar','aria-label':label,'aria-valuemin':0,'aria-valuemax':100,'aria-valuenow':Math.round(value)},node('i'));n.firstChild.style.width=Math.min(100,Math.max(0,value))+'%';return n;};
 const note=(text,cls='')=>node('p',{class:'mpa-m mpa-wide subs-renew-status'+cls},text);
 function card(row){
  const ended=expired(row),known=Number.isInteger(row.days),migrated=row.productId==='netflix'&&(row.convertedMonthly||row.legacyTerm===true),renewal=row.paidRenewal;
  const day=validDay(renewal?.expiresOn)?renewal.expiresOn:row.expiresOn,left=renewal&&validDay(day)?Math.max(0,Math.round((Date.parse(day)-Date.parse(dayOf(Date.now())))/86400000)):row.days;
  const meta=node('span',{class:'mpa-m subs-plan'},[row.plan,row.planStopped?'':validDay(day)?node('time',{datetime:day},dayName(day)+(ended&&!renewal?' bitib':' bitir')):''].filter(Boolean).flatMap((part,i)=>i?[' · ',part]:[part]));
  const item=node('article',{class:(ended&&!renewal?'mpa-r':'mpa-c mpa-p mpa-su')+' subs-card','data-subscription-id':row.id,tabindex:'-1','data-expired':String(ended)},pictureNode(row.currentImage||row.image),node('div',{class:'mpa-x'},node('b',{},row.title),meta));
  const refunded=migrated&&row.refundCents>0?'Balansa qaytarılıb: '+money(row.refundCents):'';
  if(renewal){
   const done=renewal.state==='delivered',{plannedStartsOn:from,plannedEndsOn:to}=renewal;
   item.append(node('span',{class:'mpa-tag g subs-renewed-badge'},glyph('ck',14,2.4),'Yenilənib'));
   if(done&&renewal.progress!=null)item.append(bar(renewal.progress));
   if(validDay(from)&&validDay(to))item.append(note('Yeni müddət: '+dayName(from)+' – '+dayName(to)));
   item.append(note(done?'Yeniləməniz tamamlanıb.'+(left?' '+leftText(left)+'.':''):from&&renewal.state==='paid_waiting'?'Yeniləmə ödənilib, '+dayName(from)+' tarixində aktivləşəcək.':!validDay(day)?'Yeniləməniz ödənilib.':
    'Yeniləməniz ödənilib. '+(renewal.method==='new_account'?dayName(day)+' tarixində cari abunə bitən kimi yeni hesab məlumatları Sifarişlərim bölməsində görünəcək.':'Cari abunəniz '+dayName(day)+' tarixində bitən kimi yeni müddət avtomatik başlayacaq.')));
   if(refunded)item.append(note(refunded));
   return item;
  }
  if(ended){
   const status=pendingRenewal(row)&&!row.openRenewal?.paid?row.renewalMessage||'Yeniləmə yoxlanılır':row.renewUrl||row.openRenewal?.paid?'':row.renewalUnavailable||'';
   for(const text of [refunded,status])if(text)item.querySelector('.mpa-x').append(node('span',{class:'mpa-m subs-renew-status'},text));
   if(!row.planStopped&&(row.renewUrl||row.openRenewal?.paid)&&!(readOnly&&!preview()&&!row.openRenewal?.paid))item.append(renewButton(row,true));
   return item;
  }
  item.append(node('span',{class:'mpa-tag '+(migrated&&!known?'g':known?urgency(row.days):'')+' subs-days'},known?leftText(row.days):migrated?'Aktiv':'Müddət məlum deyil'));
  if(refunded)item.append(note(refunded));
  if(row.planStopped){item.append(note('Plan dayandırılıb'+(validDay(row.expiresOn)?' — bitmə: '+dayName(row.expiresOn):'')));return item;}
  if(row.progress!=null)item.append(bar(row.progress));
  const state=unpaidAttempt(row)?'':row.renewalStatus==='renewal_waiting'?'Yeniləmə ödənişi qəbul edilib. Mövcud abunəliyiniz bitəndə icraya yönləndiriləcək.':row.renewalMessage||{reserved:'Ödəniş gözlənilir',pending:'Ödəniş yoxlanılır',preparing:'Hazırlanır',renewed:'Yenilənib, yeni alış tarixçədə saxlanılıb',failed:'Son yeniləmə tamamlanmadı'}[row.renewalStatus]||'';
  if(state)item.append(note(state,' mpa-white'));
  const price=knownPrice(row.renewalCents)?node('span',{class:'mpa-m'},'Yeniləmə qiyməti ',node('b',{class:'mpa-white subs-price'},money(row.renewalCents))):node('span',{class:'mpa-m'},row.renewUrl||row.productId==='netflix'?'Yeniləmə qiyməti məlum deyil':row.renewalUnavailable||'Yeniləmə qiyməti məlum deyil');
  if(knownPrice(row.renewalCents)&&!row.renewUrl&&row.productId!=='netflix'&&row.renewalUnavailable)item.append(note(row.renewalUnavailable));
  item.append(node('div',{class:'mpa-sf subs-actions'},price,known||row.renewUrl||row.openRenewal?.paid?renewButton(row,false):null));
  return item;
 }
 function wallet(x){
  const cents=balance?.(),knows=Number.isSafeInteger(cents),short=knows?x.total-cents:0;
  const title=!x.soon?'Balansınız':x.soon===1?'30 gündə bitən abunəliyi yeniləmək üçün':'30 gündə bitən '+x.soon+' abunəliyi yeniləmək üçün';
  // "Çatır" is said only when every price is known.
  const state=!x.soon||!knows?null:short>0?node('span',{class:'mpa-yellow mpa-days'},(x.unpriced?'ən azı ':'')+money(short)+' çatmır'):x.unpriced?null:node('span',{class:'mpa-green mpa-days'},'Balansınız çatır');
  const amount=!x.soon?money(cents):x.unpriced===x.soon?'Qiymət məlum deyil':money(x.total);
  const text=[x.soon?'':'30 gün ərzində bitən abunəlik yoxdur.',x.unpriced&&x.unpriced<x.soon?x.unpriced+' abunəliyin qiyməti məlum deyil, cəmə daxil edilməyib.':'',x.soon&&knows?'Balansınız: '+money(cents):''].filter(Boolean).join(' ');
  return node('section',{class:'mpa-c mpa-p subs-summary'},node('div',{class:'mpa-hd'},node('span',{class:'mpa-q'},glyph('wal',20)),node('div',{},node('span',{class:'mpa-m'},title),node('p',{class:'subs-total'},node('b',{},amount),' ',state)),
   readOnly?null:linkTo('Artır','/balans','mpa-b'+(short>0?' y':''),'plus')),text?node('p',{class:'mpa-m subs-summary-note'},text):null);
 }
 function history(renewals,rows){
  const list=node('div',{class:'mpa-rows'});
  for(const r of renewals){
   const source=rows.find(row=>row.id===r.sourceId)||rows.find(row=>row.productId===r.productId),until=r.state==='delivered'?dayOf(r.expiresAt||NaN):'';
   const text=node('div',{class:'mpa-x'},node('b',{},r.title+' · '+r.plan),node('span',{class:'mpa-m'},r.status+' · № '+r.sourceOrderCode+' · '+money(r.cents)),node('br'),node('span',{class:'mpa-m'},until?dayName(until)+' bitir':'Başlanğıc: '+when(r.dueAt)));
   if(r.reason)text.append(node('br'),node('span',{class:'mpa-m'},r.reason));
   const actions=node('div',{class:'mpa-ac'});
   if(r.orderCode)actions.append(linkTo('Yeni sifariş',orderUrl(r.orderCode)));
   if(!readOnly&&!r.orderId&&r.state!=='cancelled')actions.append(button('Ləğv et',()=>cancelRenewal(r)));
   list.append(node('div',{class:'mpa-r subs-renewal-history'},pictureNode(source?.currentImage||source?.image),text,actions.childElementCount?actions:null));
  }
  return node('section',{class:'mpa-c mpa-p'},node('div',{class:'mpa-t'},node('h2',{},'Yenilənmələr')),list);
 }
 function cancelRenewal(r){
  if(dialog?.open)return;
  const status=node('p',{class:'mpa-err',role:'alert'}),yes=button('Bəli, ləğv et',async()=>{
   if(dialog.busy)return;dialog.busy=true;yes.disabled=true;
   try{await api('/api/payments/shop/renewal',{action:'cancel',id:r.id});dialog?.close(true);void load(true);}
   catch(e){if(dialog){dialog.busy=false;yes.disabled=false;status.textContent=e.message;}}
  },'mpa-b y');
  dialog=openSheet({title:'Yenilənmə ləğv edilsin?',host:root,onClose:()=>{dialog=null;}});
  dialog.body.append(node('p',{},'Ödənilmiş məbləğ balansınıza qaytarılacaq.'),status,sheetActions(button('Geri',()=>dialog?.close()),yes));
 }
 function render(rows,renewals=[]){
  applePending=!readOnly&&rows.some(x=>x.expiredRenewalPaymentId||x.productId==='netflix'&&x.appleRenewalPayment?.state==='pending'&&!x.renewalBlocked);
  const x=summarize(rows),params=new URLSearchParams(location.search),target=params.get('subscription');
  const live=activeSubscriptions(rows).sort((a,b)=>(a.days??Infinity)-(b.days??Infinity)),done=rows.filter(expired).sort((a,b)=>String(b.expiresOn).localeCompare(String(a.expiresOn)));
  count.hidden=false;count.textContent=x.active+' aktiv';
  const parts=[];
  if(live.length||done.length)parts.push(wallet(x));
  parts.push(...(live.length?live.map(card):[emptyCard('Aktiv abunəliyiniz yoxdur.',linkTo('Məhsullara bax','/mehsullar'))]));
  if(done.length){
   const before=body.querySelector('[data-expired-group]'),group=node('details',{class:'mpa-c mpa-o subs-ended','data-expired-group':''},node('summary',{class:'mpa-oh'},node('div',{class:'mpa-x'},node('b',{},'Bitənlər · '+done.length)),node('span',{class:'mpa-arr'},glyph('dn'))),node('div',{class:'mpa-rows subs-ended-list'},done.map(card)));
   group.open=before?before.open:params.has('ended')||done.some(row=>row.id===target);parts.push(group);
  }
  if(renewals.length)parts.push(history(renewals,rows));
  if(rows.some(row=>row.estimated))parts.push(node('p',{class:'mpa-m subs-footnote'},'Ayrıca bitmə tarixi saxlanmayıbsa, tarix təhvil günü və paket müddətindən hesablanır.'));
  body.replaceChildren(...parts);openLinked(rows,renewals,params,target);
 }
 function openLinked(rows,renewals,params,target){
  if(deepLinkHandled)return;
  if(target){const match=[...body.querySelectorAll('[data-subscription-id]')].find(n=>n.dataset.subscriptionId===target);if(match){deepLinkHandled=true;requestAnimationFrame(()=>{match.scrollIntoView({block:'center'});match.focus({preventScroll:true});});}}
  if(readOnly||deepLinkHandled)return;
  const source=params.get('renewSource'),order=params.get('renewOrder');
  if(source){deepLinkHandled=true;const row=rows.find(x=>x.id===source);if(row)picker(row);else notice.textContent='Uyğun aktiv abunəlik tapılmadı.';}
  else if(order){
   deepLinkHandled=true;const row=rows.find(r=>r.orderCode===order&&(!params.has('renewLine')||r.sourceLine===Number(params.get('renewLine'))));
   if(row&&!renewals.some(r=>r.sourceId===row.id&&r.state!=='cancelled'))picker(row);else notice.textContent='Uyğun aktiv abunəlik tapılmadı və ya yenilənmə artıq qeydə alınıb.';
  }
 }
 async function load(background=false,started=null){
  if(running||!alive())return;running=true;
  if(!hasData){notice.textContent='';body.replaceChildren(loading());}
  try{
   const result=await(started||api('/api/payments/shop/subscriptions'));if(!alive())return;validate?.(result);onData?.(result);
   if(refreshFailed||background)notice.replaceChildren();hasData=true;refreshFailed=false;
   if(!dialog?.open){const signature=JSON.stringify([result,balance?.()]);if(signature!==lastData){render(result.subscriptions,result.renewals);lastData=signature;}}
  }catch(e){
   if(!alive())return;refreshFailed=true;
   if([401,403].includes(e.status)){onData?.(null);if(dialog?.open)dialog.close(true);count.hidden=true;body.replaceChildren();notice.replaceChildren();onUnauthorized?.();return;}
   if(!hasData){count.hidden=true;body.replaceChildren(emptyCard('Abunəliklər alınmadı.',button('Yenidən cəhd et',()=>load())));}
   else notice.replaceChildren('Abunəliklər yenilənmədi. ',button('Yenidən cəhd et',()=>load(true),'mpa-link'));
  }finally{running=false;}
 }
 let elapsed=0;
 const timer=setInterval(()=>{elapsed+=15000;if(!document.hidden&&!dialog?.open&&(applePending||!refreshFailed&&elapsed>=30000)){elapsed=0;void load(true);}},15000);
 const focus=()=>{if(applePending&&!document.hidden&&!dialog?.open)void load(true);};
 window.addEventListener('focus',focus,{signal:life.signal});document.addEventListener('visibilitychange',focus,{signal:life.signal});
 if(initial){validate?.(initial);render(initial.subscriptions,initial.renewals);lastData=JSON.stringify([initial,balance?.()]);}
 void load(!!initial,initialRequest);
 return()=>{life.abort();clearInterval(timer);if(dialog?.open)dialog.close(true);root.remove();};
}
