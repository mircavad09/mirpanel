import {supportMoney} from './support-orders.js?v=br-1a';

const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action,cls)=>{const node=el('button',text,cls);node.type='button';if(action)node.onclick=action;return node;};
const money=cents=>cents==null||!Number.isFinite(Number(cents))?'—':supportMoney(Number(cents)/100);
const known=value=>value==null?'—':String(value);
const months='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
const baku=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const parts=value=>Object.fromEntries(baku.formatToParts(new Date(value)).map(x=>[x.type,x.value]));
const valid=value=>!!value&&Number.isFinite(Date.parse(value));
const dayLabel=(value,year=false)=>{if(!valid(value))return '';const p=parts(/^\d{4}-\d{2}-\d{2}$/.test(value)?value+'T12:00:00+04:00':value);return Number(p.day)+' '+months[p.month-1]+(year?' '+p.year:'');};
const clock=value=>{if(!valid(value))return '';const p=parts(value);return p.hour+':'+p.minute;};
const icons={close:'m6 6 12 12M18 6 6 18',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',up:'M12 19V5m-6 6 6-6 6 6',down:'M12 5v14m-6-6 6 6 6-6',back:'M4 10h11a5 5 0 0 1 0 10h-4M8 6l-4 4 4 4',copy:'M9 9h11v11H9zM5 15H4V4h11v1',done:'m5 12 5 5L20 7',plus:'M12 5v14M5 12h14',minus:'M5 12h14'};
function icon(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 path.setAttribute('d',icons[name]);svg.append(path);return svg;
}
function copyButton(value,label){
 let timer;
 const node=button(null,async()=>{
  clearTimeout(timer);let done=true;
  try{await navigator.clipboard.writeText(value);}catch{done=false;}
  node.replaceChildren(icon(done?'done':'close'));node.dataset.copied=done?'1':'0';
  timer=setTimeout(()=>{node.replaceChildren(icon('copy'));delete node.dataset.copied;},1500);
 },'ps-copy');
 node.setAttribute('aria-label',label+' kopyala');node.append(icon('copy'));return node;
}
const methods={card:'Bank kartı',birbank:'Birbank',m10:'m10','apple-pay':'Apple Pay','google-pay':'Google Pay',wallet:'Balans',unknown:null};
const methodName=value=>Object.hasOwn(methods,value)?methods[value]:value||null;

function sheet(label,kind,trigger){
 const dialog=el('dialog',null,'ps-customer-sheet '+kind);
 dialog.dataset.mobileInline='';dialog.setAttribute('aria-label',label);
 dialog.addEventListener('click',event=>{
  if(event.target!==dialog)return;
  const {left,right,top,bottom}=dialog.getBoundingClientRect();
  if((event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)&&!dialog.busy?.())dialog.close();
 });
 dialog.addEventListener('cancel',event=>{if(dialog.busy?.())event.preventDefault();});
 dialog.addEventListener('close',()=>{dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true});},{once:true});
 return dialog;
}

// The balance itself: the same part in the window opened from the chat and in the profile.
function balanceView(host,{id,api,mutateWallet,alive,onBalance,onName,onBusy}){
 const view=el('div',null,'ps-balance'),amount=el('strong','—','ps-balance-value'),controls=el('div',null,'ps-balance-controls'),status=el('p',null,'ps-balance-status'),history=el('div',null,'ps-balance-history');
 const more=button('Daha çox',()=>void read(page+1),'ps-more-rows'),retry=button('Yenidən cəhd et',()=>void read(1),'ps-retry'),posted=new Set();
 const top=el('div',null,'ps-balance-top');status.setAttribute('role','status');more.hidden=retry.hidden=true;
 top.append(el('span','Hazırkı balans','ps-balance-label'),amount,controls,status,retry);view.append(top,history,more);host.append(view);
 let account,page=0,reading=false,sending=false,locked=false,lastDay='';
 const busy=()=>sending||locked;
 function entryRow(entry){
  const cents=Number(entry.cents),manual=['admin_credit','admin_debit'].includes(entry.kind),row=button(null,null,'ps-balance-entry'),text=el('span',null,'ps-entry-text'),mark=el('span',null,'ps-entry-icon');
  mark.append(icon(entry.kind==='purchase_refund'?'back':cents<0?'up':'down'));
  text.append(el('b',entry.title),el('small',[clock(entry.at),manual?entry.actor_name:entry.product||methodName(entry.method)].filter(Boolean).join(' · ')));
  row.append(mark,text,el('span',(cents<0?'−':'+')+money(Math.abs(cents)),'ps-entry-sum '+(cents<0?'out':'in')));
  const facts=[['Sifariş',entry.orderCode&&'№ '+entry.orderCode],['RRN',entry.rrn,true],['Əməliyyat',entry.transaction,true],['Səbəb',entry.reason]].filter(x=>x[1]);
  if(!facts.length){row.disabled=true;return [row];}
  const details=el('div',null,'ps-entry-details');details.hidden=true;details.id='ps-entry-'+crypto.randomUUID();
  row.setAttribute('aria-expanded','false');row.setAttribute('aria-controls',details.id);
  row.onclick=()=>{
   details.hidden=!details.hidden;row.setAttribute('aria-expanded',String(!details.hidden));
   if(!details.childElementCount)for(const [label,value,copy] of facts){const line=el('div');line.append(el('span',label),el('b',value));if(copy)line.append(copyButton(String(value),label));details.append(line);}
  };
  return [row,details];
 }
 async function read(next){
  if(reading)return;
  reading=true;more.disabled=true;retry.hidden=true;
  try{
   const result=await api('balance',null,'?'+new URLSearchParams({id,page:next}));
   if(!alive())return;
   account=result;page=next;amount.textContent=money(result.cents);onBalance?.(result.cents);onName?.(result.name);
   if(next===1){posted.clear();history.replaceChildren();lastDay='';}
   for(const entry of result.items){
    if(entry.id!=null&&posted.has(entry.id))continue;
    if(entry.id!=null)posted.add(entry.id);
    const day=dayLabel(entry.at,parts(entry.at).year!==parts(new Date()).year);
    if(day!==lastDay){history.append(el('p',day,'ps-balance-day'));lastDay=day;}
    history.append(...entryRow(entry));
   }
   if(next===1&&!result.items.length)history.append(el('p','Balans əməliyyatı yoxdur.','ps-empty'));
   more.hidden=!result.more;status.textContent='';
   if(next===1)actions();
  }catch(error){if(alive()){status.textContent=error.message||'Balans yüklənmədi.';retry.hidden=next!==1;}}
  finally{reading=false;more.disabled=false;}
 }
 function actions(){
  if(!mutateWallet||!account)return;
  const pair=el('div',null,'ps-balance-actions'),add=button(null,()=>form('credit')),take=button(null,()=>form('debit'));
  add.append(icon('plus'),el('span','Əlavə et'));take.append(icon('minus'),el('span','Çıx'));add.className='in';take.className='out';
  pair.append(add,take);controls.replaceChildren(pair);
 }
 function form(kind){
  const debit=kind==='debit',box=el('form',null,'ps-balance-form'),value=el('input'),reason=el('input'),field=el('span',null,'ps-amount-field');
  const amountLabel=el('label',debit?'Çıxılacaq məbləğ':'Əlavə olunacaq məbləğ'),reasonLabel=el('label','Səbəb (istəyə görə)'),nextLine=el('p',null,'ps-next-balance'),nextValue=el('b');
  const submit=el('button',debit?'Çıx':'Əlavə et','ps-confirm'),back=button('Ləğv et',()=>{status.textContent='';actions();}),row=el('div',null,'ps-form-actions');
  value.inputMode='decimal';value.placeholder='0,00';value.maxLength=10;value.setAttribute('aria-label','Məbləğ');reason.maxLength=300;reason.setAttribute('aria-label','Səbəb (istəyə görə)');
  field.append(value,el('i','₼'));amountLabel.append(field);reasonLabel.append(reason);nextLine.append('Yeni balans ',nextValue);submit.type='submit';row.append(back,submit);
  box.append(amountLabel,reasonLabel,nextLine,row);controls.replaceChildren(box);
  let pending;
  const normalize=()=>value.value.trim().replace(',','.');
  const validAmount=()=>/^\d{1,7}(?:\.\d{1,2})?$/.test(normalize())?Math.round(Number(normalize())*100):0;
  function paint(){
   const cents=validAmount(),next=Number(account.cents)+(debit?-cents:cents);
   nextValue.textContent=next<0?'Balans kifayət etmir':money(next);
   submit.textContent=pending&&locked?'Yenidən yoxla':debit?'Çıx':'Əlavə et';
   submit.disabled=sending||cents<1||cents>100000000||next<0;
   value.disabled=reason.disabled=back.disabled=busy();onBusy?.(busy());
  }
  value.oninput=reason.oninput=paint;paint();value.focus();
  box.onsubmit=async event=>{
   event.preventDefault();if(submit.disabled||sending)return;
   pending??={userId:account.id,amount:normalize(),...(reason.value.trim()?{reason:reason.value.trim()}:{}),confirmed:true,requestId:crypto.randomUUID(),
    ...(debit?{expectedCents:Number(account.cents)}:{})};
   sending=true;status.textContent='';paint();
   try{await mutateWallet(kind,pending);}
   catch(error){
    if(error.status===409){sending=locked=false;onBusy?.(false);controls.replaceChildren();await read(1);status.textContent=error.message;return;}
    // Without a clear answer the same request is repeated, never a new one.
    locked=!error.status||error.status>=500;if(!locked)pending=null;status.textContent=error.message;
    sending=false;paint();return;
   }
   sending=locked=false;onBusy?.(false);controls.replaceChildren();await read(1);
  };
 }
 void read(1);
 return {busy};
}

export function supportProfilePanel(api,{mutateWallet,showOrders,startView}={}){
 let profileDialog,balanceDialog,current=null;
 function close(){
  for(const dialog of [balanceDialog,profileDialog])if(dialog?.open)dialog.close();
  profileDialog=balanceDialog=null;current=null;
 }
 const failure=(error,retry)=>{const box=el('div',null,'ps-profile-failure');box.append(el('p',error?.message||'Məlumat yüklənmədi.'),button('Yenidən cəhd et',retry,'ps-retry'));return box;};
 async function show(id,trigger,presence){
  if(!id||profileDialog?.open)return;
  current=id;
  const host=profileDialog=sheet('Müştəri profili','ps-profile-panel',trigger),alive=()=>host.open&&current===id;
  const body=el('div','Yüklənir…','ps-profile-body');body.setAttribute('aria-live','polite');
  const x=button(null,()=>{if(!host.busy?.())host.close();},'ps-profile-close');x.setAttribute('aria-label','Müştəri profilini bağla');x.append(icon('close'));
  host.append(x,body);document.body.append(host);host.showModal();
  async function load(){
   body.replaceChildren('Yüklənir…');
   let profile;
   try{profile=await api('profile',null,'?'+new URLSearchParams({id}));}
   catch(error){if(alive())body.replaceChildren(failure(error,load));return;}
   if(alive())render(profile);
  }
  function render(p){
   const identity=el('section',null,'ps-profile-identity'),avatar=el('span',String(p.name||'M').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toLocaleUpperCase('az'),'ps-profile-avatar'),person=el('div');
   if(/^\/(?:api\/admin\/community\/support\/avatar\?id=[a-f0-9-]{36}|community-assets\/avatar-[a-z]+\.webp)$/i.test(p.avatarUrl||'')){
    const img=el('img');img.src=p.avatarUrl;img.alt='';img.onerror=()=>img.remove();avatar.append(img);
   }
   const registered=Date.parse(p.registeredAt),age=Number.isFinite(registered)?Math.max(0,Math.floor((Date.now()-registered)/86400000)):null;
   const seen=presence?.seenAt||p.lastSeen,online=el('small',presence?.online?'Onlayn':valid(seen)?'Oflayn · '+dayLabel(seen)+', '+clock(seen):'Oflayn','ps-profile-presence'+(presence?.online?' is-online':''));
   person.append(el('strong',p.name),el('small',[p.memberNumber?'Üzv #'+p.memberNumber:null,age===null?null:age+' gündür müştəri'].filter(Boolean).join(' · ')),online);
   identity.append(avatar,person);
   const nodes=[identity];
   if(p.canPreview&&startView){
    const eye=button(null,async()=>{
     const tab=window.open('about:blank','_blank');note.textContent='';
     if(!tab){note.textContent='Yeni pəncərə açılmadı. Brauzerdə icazə verin.';return;}
     tab.opener=null;eye.disabled=true;
     try{
      const url=new URL((await startView(p.id)).url,location.origin);
      if(!(url.origin==='https://mirpanel.com'&&url.pathname==='/'&&url.hash.startsWith('#customer-view=')||url.origin===location.origin&&/^\/(?:isci-baxis|admin\/customer-view)\/[a-f0-9-]{36}$/.test(url.pathname)))throw Error('Baxış keçidi düzgün deyil.');
      tab.location.replace(url.href);
     }catch(error){tab.close();note.textContent=error.message||'Baxış açılmadı.';}
     finally{eye.disabled=false;}
    },'ps-profile-eye'),note=el('p',null,'ps-profile-note');
    note.setAttribute('role','status');eye.append(icon('eye'),el('span','Müştərinin gözündən bax'));nodes.push(eye,note);
   }
   const stats=el('div',null,'ps-profile-stats'),numbers={};
   for(const [key,label,value] of [['balance','Balans',money(p.balanceCents)],['spent','Xərcləyib',money(p.spentCents)],['orders','Sifariş',known(p.orderCount)],['active','Aktiv',known(p.activeCount)]]){
    const card=el('div',label);numbers[key]=el('b',value,key==='active'&&p.activeCount?'is-active':null);card.append(numbers[key]);stats.append(card);
   }
   const tabs=el('div',null,'ps-profile-tabs'),panel=el('section',null,'ps-profile-section');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Profil bölmələri');
   panel.setAttribute('role','tabpanel');panel.id='ps-profile-section';nodes.push(stats,tabs,panel);
   let turn=0;
   const views={general,orders,balance,payments};
   function open(key){
    if(host.busy?.())return;
    const mine=++turn,box=el('div','Yüklənir…');host.busy=null;
    for(const tab of tabs.children){const on=tab.dataset.tab===key;tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;}
    panel.replaceChildren(box);
    const here=()=>alive()&&mine===turn&&box.isConnected;
    Promise.resolve(views[key](box,here)).catch(error=>{if(here())box.replaceChildren(failure(error,()=>open(key)));});
   }
   for(const [key,label] of [['general','Ümumi'],['orders','Sifarişlər'],['balance','Balans'],['payments','Ödənişlər']]){
    const tab=button(label,()=>open(key));tab.dataset.tab=key;tab.setAttribute('role','tab');tab.setAttribute('aria-controls',panel.id);tabs.append(tab);
   }
   tabs.onkeydown=event=>{
    const step={ArrowRight:1,ArrowLeft:-1}[event.key];if(!step)return;
    const all=[...tabs.children],next=all[(all.indexOf(document.activeElement)+step+all.length)%all.length];event.preventDefault();next.focus();next.click();
   };
   const read=(action,extra)=>api(action,null,'?'+new URLSearchParams({id,...extra}));
   function orderRow(order){
    const line=order.items?.[0]||{},product=line.product||order.product_title||'—',active=order.bucket==='active',row=button(null,()=>{host.close();showOrders?.(id,trigger,order.id);},'ps-profile-row');
    const art=el('span',product.trim().charAt(0).toUpperCase(),'ps-profile-art'),text=el('span',null,'ps-entry-text'),side=el('span',null,'ps-profile-side');
    if(line.image)try{const url=new URL(line.image,location.origin);if(['http:','https:'].includes(url.protocol)){const img=el('img');img.src=url.href;img.alt='';img.onerror=()=>img.remove();art.append(img);}}catch{}
    const detail=el('small',(active?[line.package||order.plan_name,order.expiresOn?dayLabel(order.expiresOn)+' bitir':order.presentation?.state==='preparing'||order.presentation?.state==='reviewing'?order.presentation.label:null]
     :[order.order_code?'№ '+order.order_code:null,dayLabel(order.created_at)]).filter(Boolean).join(' · '));
    if(order.adminAssigned)detail.append(' ',el('span','Admin bağlayıb','ps-admin-tag'));
    text.append(el('b',product+(order.items?.length>1?' +'+(order.items.length-1):'')),detail);
    if(active)side.append(el('span',order.days==null?'Aktiv':order.days>0?order.days+' gün':'Bu gün bitir','in'));
    else{
     if(order.amount!=null)side.append(el('span',supportMoney(order.amount,order.currency)));
     const state=order.bucket==='cancelled'?(['cancelled','canceled'].includes(order.presentation?.state)?'Ləğv edilib':order.presentation?.label||'Ləğv edilib'):order.adminAssigned&&order.presentation?.label||'Bitib';
     side.append(el('small',state,order.bucket==='cancelled'?'out':''));
    }
    row.append(art,text,side);return row;
   }
   async function general(box,here){
    const result=await read('orders',{filter:'active'});if(!here())return;
    const facts=el('dl',null,'ps-profile-facts');
    for(const [label,value] of [['E-poçt',p.email],...(p.phone?[['Telefon',p.phone]]:[]),['Qeydiyyat',dayLabel(p.registeredAt,true)],
     ['Xüsusi qiymət',p.specialPrices?.map(r=>r.product+' · '+money(r.cents)).join(' / ')],['Referal',p.referralBasisPoints==null?null:(Number(p.referralBasisPoints)/100).toLocaleString('az')+'%']]){
     const row=el('div'),field=el('dd',value||'Yoxdur');if(label==='E-poçt'&&value)field.append(copyButton(value,'E-poçt'));
     row.append(el('dt',label),field);facts.append(row);
    }
    const list=el('div',null,'ps-profile-list');for(const order of result.orders)list.append(orderRow(order));
    if(!result.orders.length)list.append(el('p','Yoxdur','ps-empty'));
    if(result.more)list.append(button('Daha çox',()=>open('orders'),'ps-more-rows'));
    box.replaceChildren(el('h4','Aktiv hesablar'),list,el('h4','Məlumat'),facts);
   }
   async function orders(box,here){
    let page=0;const seen=new Set(),active=el('div',null,'ps-profile-list'),other=el('div',null,'ps-profile-list'),activeTitle=el('h4','Aktiv hesablar'),otherTitle=el('h4','Digər sifarişlər'),note=el('p',null,'ps-balance-status');
    const more=button('Daha çox',async()=>{more.disabled=true;note.textContent='';try{await next();}catch(error){if(here())note.textContent=error.message;}finally{more.disabled=false;}},'ps-more-rows');
    async function next(){
     const result=await read('orders',{page:page+1});if(!here())return;
     page++;for(const order of result.orders)if(!seen.has(order.id)){seen.add(order.id);(order.bucket==='active'?active:other).append(orderRow(order));}
     activeTitle.hidden=!active.childElementCount;otherTitle.hidden=!other.childElementCount;more.hidden=!result.more;
     numbers.orders.textContent=known(result.counts?.all);numbers.active.textContent=known(result.counts?.active);
    }
    await next();if(!here())return;
    box.replaceChildren(...(seen.size?[activeTitle,active,otherTitle,other,note,more]:[el('p','Hələ sifariş yoxdur','ps-empty')]));
   }
   function balance(box,here){
    box.replaceChildren();
    const view=balanceView(box,{id,api,mutateWallet,alive:here,onBalance:cents=>{numbers.balance.textContent=money(cents);}});host.busy=view.busy;
   }
   async function payments(box,here){
    let filter='all',page=0;const chips=el('div',null,'ps-profile-filters'),list=el('div',null,'ps-profile-list'),gone=el('details',null,'ps-profile-left'),note=el('p',null,'ps-balance-status');let reading=0;
    const paymentRow=(row,left=false)=>{
     const node=el('div',null,'ps-profile-row'),text=el('span',null,'ps-entry-text'),side=el('span',null,'ps-profile-side'),at=[dayLabel(row.at),clock(row.at)].filter(Boolean).join(' · ');
     text.append(el('b',left?methodName(row.method)||row.title:row.title),el('small',[at,left?null:methodName(row.method)].filter(Boolean).join(' · ')));
     if(row.reason)text.append(el('small','Səbəb: '+row.reason));
     side.append(el('span',money(row.cents)));
     if(!left)side.append(el('small',{success:'Uğurlu',failed:'Uğursuz'}[row.status]||'Yoxlanılır',{success:'in',failed:'out'}[row.status]||'wait'));
     node.append(text,side);return node;
    };
    const more=button('Daha çox',()=>void next().catch(error=>{if(here())note.textContent=error.message;}),'ps-more-rows');
    async function next(reset=false){
     const mine=++reading,result=await read('payments',{status:filter,page:reset?1:page+1});if(!here()||mine!==reading)return;
     page=result.page;note.textContent='';if(reset)list.replaceChildren();
     chips.replaceChildren(...[['all','Hamısı'],['success','Uğurlu'],['failed','Uğursuz']].map(([key,label])=>{
      const chip=button(label+' '+known(result.counts?.[key]),()=>{filter=key;void next(true).catch(error=>{if(here())note.textContent=error.message;});});chip.setAttribute('aria-pressed',String(key===filter));return chip;}));
     for(const row of result.items)list.append(paymentRow(row));
     if(reset&&!result.items.length)list.append(el('p','Ödəniş yoxdur','ps-empty'));
     more.hidden=!result.more;
     if(result.left){gone.hidden=!result.counts.left;const open=gone.open;gone.replaceChildren(el('summary','Ödəmədən çıxıb · '+result.counts.left+' cəhd'),...result.left.map(row=>paymentRow(row,true)));gone.open=open;}
    }
    await next(true);if(here())box.replaceChildren(chips,list,more,note,gone);
   }
   body.replaceChildren(...nodes);open('general');
  }
  // The desk runs one action at a time: a slow profile must not hold its other buttons.
  void load();
 }
 async function showBalance(id,trigger,name,onBalance){
  if(!id||balanceDialog?.open)return;
  current=id;
  const dialog=balanceDialog=sheet('Balans','ps-balance-sheet',trigger),header=el('header'),title=el('span',name),x=button(null,()=>{if(!dialog.busy?.())dialog.close();});
  x.setAttribute('aria-label','Balansı bağla');x.append(icon('close'));header.append(title,x);dialog.append(header);document.body.append(dialog);dialog.showModal();
  const view=balanceView(dialog,{id,api,mutateWallet,alive:()=>dialog.open,onBalance,onName:value=>{title.textContent=name||value;},onBusy:value=>{x.disabled=value;}});
  dialog.busy=view.busy;
 }
 return {show,showBalance,close,suspend:close,switchTo(id){if(current&&current!==id)close();},destroy:close};
}
