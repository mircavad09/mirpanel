import {supportDate,supportMoney,epointEvidenceText,copyEpointRrn} from './support-orders.js?v=support-q-1';

const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action,cls)=>{const node=el('button',text,cls);node.type='button';node.onclick=action;return node;};
const money=cents=>supportMoney(Number(cents)/100);
const bakuDay=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric'});
const azMonths=['yan','fev','mar','apr','may','iyn','iyl','avq','sen','okt','noy','dek'];
const mobile=()=>matchMedia('(max-width: 768px)').matches;

function sheet(label,kind,trigger){
 const dialog=el('dialog',null,'ps-customer-sheet '+kind);
 dialog.dataset.mobileInline='';
 dialog.setAttribute('aria-label',label);
 dialog.addEventListener('click',event=>{
  if(event.target!==dialog)return;
  const {left,right,top,bottom}=dialog.getBoundingClientRect();
  if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)dialog.close();
 });
 dialog.addEventListener('close',()=>{dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true});},{once:true});
 return dialog;
}

export function supportProfilePanel(api,{mutateWallet,showOrders}={}){
 let profileDialog,balanceDialog,current;
 function close(){
  for(const dialog of [balanceDialog,profileDialog])if(dialog?.open)dialog.close();
  profileDialog=balanceDialog=null;current=null;
 }
 async function show(id,trigger,presence){
  if(!id||profileDialog?.open)return;
  current=id;
  const host=profileDialog=sheet('Müştəri profili','ps-profile-panel',trigger);
  const head=el('header'),title=el('h3','Müştəri profili'),x=button(mobile()?'←':'✕',()=>host.close());
  x.setAttribute('aria-label',mobile()?'Söhbətə qayıt':'Müştəri profilini bağla');
  head.append(title,x);
  const body=el('div','Müştəri profili yüklənir…','ps-profile-body');body.setAttribute('aria-live','polite');
  host.append(head,body);document.body.append(host);host.showModal();
  try{
   const p=await api('profile',null,'?'+new URLSearchParams({id}));if(!host.open)return;
   const identity=el('section',null,'ps-profile-identity'),avatar=el('span',String(p.name||'M').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toLocaleUpperCase('az'));
   if(/^\/(?:api\/admin\/community\/support\/avatar\?id=[a-f0-9-]{36}|community-assets\/avatar-[a-z]+\.webp)$/i.test(p.avatarUrl||'')){
    const img=el('img');img.src=p.avatarUrl;img.alt='';img.onerror=()=>img.remove();avatar.append(img);
   }
   const online=presence?.online,seenAt=presence?.seenAt||p.lastSeen;
   const bio=el('small',[p.memberNumber?'Üzv #'+p.memberNumber:null].filter(Boolean).join(''));
   if(bio.textContent)bio.append(' · ');
   bio.append(el('span',online?'● onlayn':'Oflayn',online?'is-online':''));
   if(seenAt&&!mobile())bio.append(' · '+new Intl.DateTimeFormat('az',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}).format(new Date(seenAt)));
   identity.append(avatar,el('strong',p.name),bio);
   const stats=el('div',null,'ps-profile-stats'),facts=el('dl',null,'ps-profile-facts');
   const balanceValue=el('strong',money(p.balanceCents));
   const onBalance=event=>void showBalance(id,event.currentTarget,p.name,cents=>{balanceValue.textContent=money(cents);});
   const balance=button('Balans',onBalance,'ps-profile-balance');balance.append(balanceValue);stats.append(balance);
   for(const [label,value] of [['Xərcləyib',money(p.spentCents)],['Sifariş',p.orderCount]]){
    const card=el('div',label);card.append(el('strong',value));stats.append(card);
   }
   const registered=Date.parse(p.registeredAt),age=Number.isFinite(registered)?Math.max(0,Math.floor((Date.now()-registered)/86400000)):null;
   for(const [label,value] of [['E-poçt',p.email],['Qeydiyyat',p.registeredAt?supportDate(p.registeredAt):null],
    ['Müştəri',age===null?null:age+' gündür'],['Xüsusi qiymət',p.specialPrices?.map(r=>r.product+' · '+money(r.cents)).join(' / ')||'Təyin edilməyib'],
    ['Referal',p.referralBasisPoints==null?'Təyin edilməyib':(Number(p.referralBasisPoints)/100).toLocaleString('az')+'%']]){
    const row=el('div'),field=el('dd',value??'—');
    if(label==='E-poçt'&&value){
     const copy=button('⧉',async()=>{try{await navigator.clipboard.writeText(value);copy.textContent='✓';}catch{copy.textContent='⧉';}},'ps-profile-copy');
     copy.setAttribute('aria-label','E-poçtu kopyala');field.append(copy);
    }
    row.append(el('dt',label),field);facts.append(row);
   }
   const orders=el('section',null,'ps-profile-recent'),foot=el('footer');
   orders.append(el('h4','Son sifarişlər'));
   const orderAction=(event,orderId)=>{host.close();showOrders?.(id,trigger||event.currentTarget,orderId);};
   for(const o of p.orders||[]){
    const row=el('div',null,'ps-profile-row');
    const label='№'+o.code+' · '+o.title;
    row.append(o.id?button(label,event=>orderAction(event,o.id)):el('strong',label),
     el('small',[o.presentation?.label,supportDate(o.at),o.epointEvidence&&epointEvidenceText(o.epointEvidence)].filter(Boolean).join(' · ')));
    if(o.epointEvidence?.rrn)row.append(copyEpointRrn(o.epointEvidence.rrn));
    orders.append(row);
   }
   if(!p.orders?.length)orders.append(el('p','Hələ sifariş yoxdur'));
   foot.append(button('💰 Balans',onBalance,'ps-profile-action-balance'),button('🧾 Sifarişlər',orderAction));
   body.replaceChildren(identity,stats,el('h4','Məlumat'),facts,orders,foot);
  }catch(error){
   if(host.open)body.replaceChildren(el('p',error.message),button('Yenidən cəhd et',()=>{host.close();void show(id,trigger,presence);}));
  }
 }
 async function showBalance(id,trigger,name,onBalance){
  if(!id||balanceDialog?.open)return;
  current=id;
  const dialog=balanceDialog=sheet('Balans','ps-balance-sheet',trigger);
  const posted=new Set();
  const header=el('header'),title=el('span',name),x=button('✕',()=>{if(!sending)dialog.close();});
  x.setAttribute('aria-label','Balansı bağla');header.append(title,x);
  const amount=el('strong','—','ps-balance-value'),status=el('p',null,'ps-balance-status'),controls=el('div'),history=el('div'),more=button('Daha çox',()=>void read(page+1));
  status.setAttribute('role','status');more.hidden=true;
  dialog.append(header,amount,el('p','Hazırkı balans','ps-balance-label'),controls,status,el('h4','Tarixçə'),history,more);
  document.body.append(dialog);dialog.showModal();
  let account,page=0,reading=false,sending=false,locked=false;
  const cancel=event=>{if(sending||locked)event?.preventDefault();};
  dialog.addEventListener('cancel',cancel);
  async function read(next){
   if(reading)return;
   reading=true;more.disabled=true;
   try{
    const result=await api('balance',null,'?'+new URLSearchParams({id,page:next}));
    if(!dialog.open)return;
    account=result;page=next;title.textContent=name||result.name;amount.textContent=money(result.cents);onBalance?.(result.cents);
    if(next===1){posted.clear();history.replaceChildren();}
    for(const entry of result.items){
     if(entry.id!=null&&posted.has(entry.id))continue;
     if(entry.id!=null)posted.add(entry.id);
     const row=el('div',null,'ps-balance-entry'),copy=el('div'),cents=Number(entry.cents);
     const manual=entry.kind==='admin_credit'||entry.kind==='admin_debit';
     const date=Object.fromEntries(bakuDay.formatToParts(new Date(entry.at)).map(({type,value})=>[type,value]));
     const details=[Number(date.day)+' '+azMonths[Number(date.month)-1],
      entry.product||(!manual&&entry.method),manual&&entry.actor_name,manual&&entry.reason,
      entry.rrn&&'RRN '+entry.rrn,entry.transaction&&'Əməliyyat '+entry.transaction].filter(Boolean);
     copy.append(el('div',entry.orderCode&&entry.kind==='purchase_debit'?'Sifariş №'+entry.orderCode:entry.title),el('small',details.join(' · ')));
     if(entry.rrn)copy.append(copyEpointRrn(entry.rrn));
     row.append(copy,el('strong',(cents<0?'−':'+')+money(Math.abs(cents)),cents<0?'out':'in'));history.append(row);
    }
    if(next===1&&!result.items.length)history.append(el('p','Balans əməliyyatı yoxdur.'));
    more.hidden=!result.more;status.textContent='';
    if(next===1){x.disabled=false;actions();}
   }catch(error){if(dialog.open)status.textContent=error.message;}
   finally{reading=false;more.disabled=false;}
  }
  function actions(){
   if(!mutateWallet||!account)return;
   const pair=el('div',null,'ps-balance-actions');
   pair.append(button('＋ Əlavə et',()=>form('credit'),'in'),button('− Çıx',()=>form('debit'),'out'));controls.replaceChildren(pair);
  }
  function form(kind){
   const debit=kind==='debit',box=el('form',null,'ps-balance-form'+(debit?' out':'')),value=el('input'),reason=el('input');
   const submit=el('button','✓ Təsdiqlə'),back=button('Ləğv et',()=>{status.textContent='';actions();});
   value.inputMode='decimal';value.placeholder='0,00 ₼';value.setAttribute('aria-label','Məbləğ');value.maxLength=10;
   reason.placeholder='Səbəb';reason.setAttribute('aria-label','Səbəb');reason.maxLength=300;reason.required=true;reason.minLength=3;
   submit.type='submit';box.append(el('h4',debit?'− Balansdan çıx':'＋ Balans əlavə et'),value,reason,submit,back);controls.replaceChildren(box);
   let pending;
   const normalize=()=>value.value.trim().replace(',','.');
   const validAmount=()=>/^\d{1,7}(?:\.\d{1,2})?$/.test(normalize())?Math.round(Number(normalize())*100):0;
   function paint(){
    const cents=validAmount(),next=Number(account.cents)+(debit?-cents:cents);
    submit.textContent=pending&&locked?'Eyni əməliyyatı təkrar yoxla':cents>0&&next>=0?'✓ Təsdiqlə · yeni balans '+money(next):'✓ Təsdiqlə';
    submit.disabled=sending||cents<1||cents>100000000||next<0||reason.value.trim().length<3;
    value.disabled=reason.disabled=back.disabled=sending||locked;x.disabled=sending||locked;
   }
   value.oninput=reason.oninput=paint;paint();value.focus();
   box.onsubmit=async event=>{
    event.preventDefault();if(submit.disabled||sending)return;
    pending??={userId:account.id,amount:normalize(),reason:reason.value.trim(),confirmed:true,requestId:crypto.randomUUID(),
     ...(debit?{expectedCents:Number(account.cents)}:{})};
    sending=true;paint();
    try{await mutateWallet(kind,pending);}
    catch(error){
     if(error.status===409){sending=locked=false;controls.replaceChildren();await read(1);status.textContent=error.message;return;}
     else{locked=!error.status||error.status>=500;if(!locked)pending=null;status.textContent=error.message;}
     sending=false;paint();return;
    }
    sending=locked=false;x.disabled=false;controls.replaceChildren();await read(1);
   };
  }
  dialog.addEventListener('click',event=>{if(event.target===dialog&&(sending||locked))event.stopImmediatePropagation();},{capture:true});
  await read(1);
 }
 return {show,showBalance,close,suspend:close,switchTo(id){if(current&&current!==id)close();},destroy:close};
}
