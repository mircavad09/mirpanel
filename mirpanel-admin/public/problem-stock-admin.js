function element(tag,text){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 return node;
}

const bakuTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function stamp(value){
 const date=new Date(value);
 if(!value||!Number.isFinite(date.getTime()))return '';
 const parts=Object.fromEntries(bakuTime.formatToParts(date).map(({type,value})=>[type,value]));
 return parts.day+'.'+parts.month+' '+parts.hour+':'+parts.minute;
}
const orderRef=row=>'№'+row.code;
const initials=name=>String(name||'').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toLocaleUpperCase();
function productLogo(image,name){
 const fallback=element('span',initials(name));fallback.className='problemStockLogo';fallback.setAttribute('aria-hidden','true');
 if(!image)return fallback;
 const logo=element('img');logo.className=fallback.className;logo.alt='';
 logo.onerror=()=>logo.replaceWith(fallback);
 logo.src=new URL(image,location.origin+'/').href;
 return logo;
}

const english={
 'Yeni e-poçt':'New email','Yeni şifrə':'New password','Yeni otaq adı':'New room name','Yeni PIN':'New PIN',
 'Səbəb (istəyə görə)':'Reason (optional)','📦 Stokdan':'📦 From stock','☑ Hamısı':'☑ All','{n} seçili':'{n} selected',
 '↓ daha {n}':'↓ {n} more','✓ Hesab işləyir':'✓ Account works','✗ Həqiqətən xarabdır':'✗ Actually faulty',
 '✗ Xarab işarələndi':'✗ Marked faulty','✗ Xarabdır':'✗ Faulty','✓ İşləyir':'✓ Works','📦 Stok':'📦 Stock',
 '📤 Satıcıya göndər':'📤 Send to seller',
 'YENİ HESAB VER · AKTİV':'NEW ACCOUNT · ACTIVE',
 'YENİ HESAB VER (YALNIZ “✗ XARABDIR” BASILANDAN SONRA AKTİV OLUR)':'NEW ACCOUNT (ENABLED AFTER MARKING FAULTY)',
 'Stok hər seçilmiş sifarişə ayrı yer ayırır (−{n}). Əl ilə yazılan hesab yalnız bu sifarişə gedir.':'Stock allocates a separate slot per selected order (−{n}). Manual credentials go to this order only.',
 'Stokda uyğun hesab yoxdur.':'No matching stock account.','Bu sifariş üçün əl ilə əvəzləmə mümkün deyil.':'Manual replacement is unavailable for this order.'
};

export async function openProblemStock({api,endpoint,source,button,productName,translate,deliveryId,orderCode,onSent,readCurrent,resolveWorking,openDraft,report}){
 if(document.querySelector('dialog[open]'))return;
 if(!document.querySelector('link[data-problem-stock-modal]')){
  const css=element('link');css.rel='stylesheet';css.href=new URL('./problem-stock-modal.css?v=urgent-u-1',import.meta.url).href;css.dataset.problemStockModal='';document.head.append(css);
 }
 const language=translate('Bağla')==='Bağla'?'az':'en';
 const t=text=>language==='en'?(english[text]||translate(text)):text;
 const dialog=element('dialog'),title=element('h3',t('⚠ Problemli hesab')),status=element('p',t('Yüklənir…'));
 const close=element('button','✕'),heading=element('header'),subtitle=element('small'),headingText=element('div');
 const content=element('div'),footer=element('footer'),send=element('button');
 heading.className='problemStockHeading';close.setAttribute('aria-label',t('Bağla'));
 headingText.append(title,subtitle);heading.append(headingText,close);
 dialog.className='readyAssignedDialog problemStockDialog';dialog.setAttribute('aria-label',title.textContent);
 content.className='problemStockBody';footer.className='problemStockBulkFooter';footer.hidden=true;
 send.type=close.type='button';send.className='btn problemStockSend';close.className='btn';close.onclick=()=>dialog.close();
 status.setAttribute('role','status');content.append(status);footer.append(send);
 dialog.append(heading,content,footer);document.body.append(dialog);dialog.showModal();
 let busy=false,pending=null;
 function setBusy(value){
  busy=value;close.disabled=value;
  for(const check of content.querySelectorAll('input[type=checkbox]'))check.disabled=value||!!pending;
 }
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 dialog.addEventListener('close',()=>{dialog.remove();if(button?.isConnected)button.focus();});
 let outsidePress=false;
 const outside=event=>{const box=dialog.getBoundingClientRect();return event.target===dialog&&(event.clientY<box.top||event.clientY>box.bottom||event.clientX<box.left||event.clientX>box.right);};
 dialog.addEventListener('pointerdown',event=>{outsidePress=outside(event);});
 dialog.addEventListener('click',event=>{if(matchMedia('(width < 768px)').matches&&outsidePress&&outside(event)&&!busy)dialog.close();outsidePress=false;});
 const request=(action,extra={})=>api(endpoint,{method:'POST',body:JSON.stringify({...source,action,...extra})});
 try{
  const {rows}=source?await request('open'):{rows:[report]};
  if(!dialog.open)return;
  const anchor=deliveryId?rows.find(row=>row?.deliveryId===deliveryId)||report:
   orderCode?rows.find(row=>String(row?.code)===String(orderCode)):rows[0];
  if(!anchor){status.textContent=t('Bu hesab üçün aktiv sifariş tapılmadı.');return;}
  const meta=[productName,orderRef(anchor),anchor.customer].filter(Boolean);
  subtitle.textContent=meta.join(' · ');status.textContent='';
  const current=element('section'),actions=element('div'),works=element('button',t('✓ Hesab işləyir, problem müştəridədir'));
  const broken=element('button',t('✗ Hesab həqiqətən xarabdır')),loading=element('p',t('Yüklənir…'));
  current.className='problemStockCurrent';actions.className='problemStockDecision';
  works.type=broken.type='button';works.disabled=true;broken.disabled=!source;
  if(readCurrent){const ribbon=element('span',t('YENİ'));ribbon.className='problemStockNew';current.append(ribbon,loading);}
  actions.append(works,broken);current.append(actions);content.append(current);
  if(source&&window.MirpanelTeam?.role!=='seller'&&window.MirpanelTeamChat?.shareProblem){
   const share=element('button',t('📤 Satıcıya göndər'));share.type='button';share.className='problemStockShare';content.append(share);
   share.onclick=async()=>{
    share.disabled=true;
    try{await window.MirpanelTeamChat.shareProblem(source,anchor.deliveryId);status.textContent=t('Problem kartı satıcıya göndərildi.');}
    catch(error){status.textContent=t(error.message);}
    finally{share.disabled=false;}
   };
  }
  const fields=element('fieldset'),legend=element('legend',t('YENİ HESAB VER (YALNIZ “✗ XARABDIR” BASILANDAN SONRA AKTİV OLUR)'));
  fields.disabled=true;fields.className='problemStockFields';
  function input(name,type='text'){
   const node=element('input');node.type=type;node.placeholder=t(name);node.setAttribute('aria-label',t(name));return node;
  }
  const entry=element('div'),emailInput=input('Yeni e-poçt','email'),password=input('Yeni şifrə','password'),stock=element('button',t('📦 Stokdan'));
  stock.type='button';stock.setAttribute('aria-pressed','false');entry.className='problemStockEntry';
  emailInput.autocomplete=password.autocomplete='off';
  entry.append(emailInput,password,stock);
  const room=element('div'),roomName=input('Yeni otaq adı'),roomCode=input('Yeni PIN');
  room.className='problemStockRoom';roomCode.inputMode='numeric';roomCode.maxLength=4;room.append(roomName,roomCode);
  room.hidden=source?.kind!=='room'&&!anchor.roomName;
  const reason=input('Səbəb (istəyə görə)');reason.maxLength=500;
  const hint=element('p');hint.className='problemStockHint';hint.hidden=true;
  fields.append(legend,entry,room,reason,hint);content.append(fields);footer.hidden=false;send.disabled=true;
  function labelSend(count){
   send.textContent='🔁 '+t('Əvəzləməni göndər')+' · '+count;
   const suffix=element('span',' '+t('sifariş'));suffix.className='problemStockDesktopText';send.append(suffix);
  }
  labelSend(1);
  let productImage;
  if(readCurrent)void Promise.resolve().then(()=>readCurrent(anchor)).then(data=>{
   if(!current.isConnected)return;
   const line=data?.lines?.find(line=>line.accounts?.some(account=>account.deliveryId===anchor.deliveryId));
   const account=!data?.cancelled&&line?.accounts.find(account=>account.deliveryId===anchor.deliveryId);
   if(!account||account.unavailable){loading.textContent=t('Təhvil verilən hesab məlumatı tapılmadı.');return;}
   productImage=line.image;loading.remove();
   renderCurrent(current,actions,line,account,anchor,t,language,async()=>{
    const data=await readCurrent(anchor,true);
    return data?.cancelled?null:data?.lines?.flatMap(line=>line.accounts||[]).find(account=>account.deliveryId===anchor.deliveryId);
   },status);
   works.disabled=!resolveWorking;
  }).catch(error=>{loading.textContent=t(error.message);});
  works.onclick=async()=>{
   if(busy)return;
   works.disabled=broken.disabled=true;setBusy(true);
   try{const {threadId}=await resolveWorking(anchor);dialog.close();await openDraft?.(threadId,workingDraft);}
   catch(error){status.textContent=t(error.message);works.disabled=false;broken.disabled=dialog.classList.contains('problemStockBulk');}
   finally{setBusy(false);}
  };
  broken.onclick=async()=>{
   if(busy)return;
   broken.disabled=true;setBusy(true);
   try{
    const result=await request('bulk');
    if(!dialog.open)return;
    if(!result.rows.some(row=>!row.replacement)){status.textContent=t('Bu hesab üçün aktiv sifariş tapılmadı.');return;}
    dialog.classList.add('problemStockBulk');
    const mobileSubtitle=element('span',[productName,orderRef(anchor),result.maskedEmail].filter(Boolean).join(' · '));
    mobileSubtitle.className='problemStockMobileText';const desktopSubtitle=element('span',meta.join(' · '));desktopSubtitle.className='problemStockDesktopText';
    subtitle.replaceChildren(desktopSubtitle,mobileSubtitle);
    setBusy(false);renderBulk(result);
   }catch(error){status.textContent=t(error.message);}
   finally{broken.disabled=dialog.classList.contains('problemStockBulk');setBusy(false);}
  };

  function renderBulk({rows,email,brokenAt}){
   const card=element('section'),summary=element('div'),product=element('div');
   card.className='problemStockBroken';summary.className='problemStockCurrentHeading';
   product.append(element('strong',[productName,anchor.plan].filter(Boolean).join(' · ')));
   if(email)product.append(element('small',email));
   const badge=element('span',t('✗ Xarab işarələndi'));
   if(brokenAt)badge.title=stamp(brokenAt);
   badge.className='problemStockCurrentTag';summary.append(productLogo(productImage,productName),product,badge);
   function responsiveLabel(node,desktop,mobile){
    const wide=element('span',t(desktop)),narrow=element('span',t(mobile));
    wide.className='problemStockDesktopText';narrow.className='problemStockMobileText';
    node.replaceChildren(wide,narrow);
   }
   responsiveLabel(works,'✓ Hesab işləyir','✓ İşləyir');
   responsiveLabel(broken,'✗ Həqiqətən xarabdır','✗ Xarabdır');
   broken.setAttribute('aria-pressed','true');
   card.append(summary,actions);
   const list=element('section'),head=element('h4'),all=element('button'),buyers=element('div'),more=element('div');
   list.className='problemStockBuyers';const others=Math.max(0,rows.length-1);
   for(const [label,kind] of [['Bu hesab daha {n} müştəridə var','Desktop'],['Daha {n} müştəridə var','Mobile']]){
    const part=element('span',t(label).replace('{n}',others));part.className='problemStock'+kind+'Text';head.append(part);
   }
   all.type='button';head.append(all);buyers.className='problemStockBuyerList';
   buyers.tabIndex=0;buyers.setAttribute('aria-label',t('Sifarişi seç'));
   more.className='problemStockMore';list.append(head,buyers,more);
   const selections=new Map();let stockMode=false,revision=0,available=false,checking=false;
   for(const row of [...rows].sort((a,b)=>Number(b.deliveryId===anchor.deliveryId)-Number(a.deliveryId===anchor.deliveryId))){
    const done=row.replacement,label=element(done?'div':'label');
    label.className='problemStockCustomerLine'+(done?' is-done':'');
    if(done){const lock=element('span','🔒','problemStockCustomerLock');lock.setAttribute('aria-hidden','true');label.append(lock);}
    else{
     const check=element('input');check.type='checkbox';check.checked=true;check.setAttribute('aria-label',t('Sifarişi seç')+' '+row.code);
     check.onchange=selectionChanged;
     selections.set(row.deliveryId,check);label.append(check);
    }
    if(row.customer){
     const avatar=element('span',row.customer.trim().split(/\s+/).slice(0,2).map(name=>name[0]).join('').toLocaleUpperCase());
     avatar.className='problemStockBuyerAvatar';avatar.setAttribute('aria-hidden','true');label.append(avatar);
    }
    const name=element('strong',row.customer);name.className='problemStockBuyerName';if(row.customer)name.title=row.customer;
    const code=element('span',orderRef(row));code.className='problemStockBuyerCode';
    label.append(name,code);buyers.append(label);
    if(done){
     const sent=element('span',t('✓ Əvəzləmə göndərilib'));sent.className='problemStockSent';label.append(sent);
     sent.title=[done.actor,stamp(done.at)].filter(Boolean).join(' · ');
    }else{
     const reported=row.reported||report&&row.deliveryId===anchor.deliveryId;
     const info=element('span',t(reported?'problem bildirib':'hələ yazmayıb'));
     info.className='problemStockBuyerStatus'+(reported?' is-reported':'');label.append(info);
    }
   }
   status.textContent='';content.replaceChildren(status,card,list,fields);footer.hidden=false;
   legend.textContent=t('YENİ HESAB VER · AKTİV');hint.hidden=false;
   function updateMore(){
    const remaining=Math.max(0,Math.ceil((buyers.scrollHeight-buyers.clientHeight-buyers.scrollTop-1)/(buyers.firstElementChild?.offsetHeight||1)));
    more.textContent=remaining?t('↓ daha {n}').replace('{n}',remaining):'';
   }
   buyers.addEventListener('scroll',updateMore,{passive:true});
   const size=new ResizeObserver(updateMore);size.observe(buyers);
   dialog.addEventListener('close',()=>size.disconnect(),{once:true});
   function selected(){return [...selections].filter(([,check])=>check.checked).map(([deliveryId])=>({deliveryId}));}
   const manual=()=>[emailInput.value.trim(),password.value,room.hidden||roomName.value.trim()&&/^\d{4}$/.test(roomCode.value)].every(Boolean)&&emailInput.checkValidity()&&selections.has(anchor.deliveryId);
   function selectionChanged(){
    revision++;stockMode=available=checking=false;delete entry.dataset.stock;
    stock.setAttribute('aria-pressed','false');responsiveLabel(stock,'📦 Stokdan','📦 Stok');emailInput.placeholder=t('Yeni e-poçt');
    status.textContent='';paint();
   }
   all.onclick=()=>{
    const turnOn=selected().length!==selections.size;
    for(const check of selections.values())check.checked=turnOn;
    selectionChanged();
   };
   for(const field of [emailInput,password,roomName,roomCode])field.oninput=selectionChanged;
   stock.onclick=async()=>{
    const choices=selected();if(!choices.length||busy||pending)return;
    const turn=++revision;stockMode=checking=true;available=false;paint();
    status.textContent=t('Stok yoxlanılır…');
    try{
     const result=await request('bulk',{rows:choices});
     if(!dialog.open||turn!==revision)return;
     const offered=choices.map(choice=>result.rows.find(row=>row.deliveryId===choice.deliveryId)?.nextEmail);
     available=offered.every(Boolean);
     if(available){
      entry.dataset.stock='true';emailInput.value=password.value=roomName.value=roomCode.value='';
      emailInput.placeholder=offered[0];stock.setAttribute('aria-pressed','true');
      responsiveLabel(stock,'📦 Stokdan','📦 Stok');stock.append(' ✓');
     }
     status.textContent=available?'':t('Stokda uyğun hesab yoxdur.');
    }catch(error){if(turn===revision)status.textContent=t(error.message);}
    finally{if(turn===revision){checking=false;paint();}}
   };
   function paint(){
    const count=selected().length;
    fields.disabled=busy||!!pending;all.disabled=fields.disabled||!selections.size;
    stock.disabled=!count||checking;
    works.disabled=busy||!!pending||!resolveWorking||loading.isConnected;broken.disabled=true;
    all.textContent=t('☑ Hamısı')+' · '+t('{n} seçili').replace('{n}',count);
    all.setAttribute('aria-pressed',String(count>0&&count===selections.size));
    hint.textContent=t('Stok hər seçilmiş sifarişə ayrı yer ayırır (−{n}). Əl ilə yazılan hesab yalnız bu sifarişə gedir.').replace('{n}',count);
    send.disabled=busy||!pending&&!(stockMode?available:manual());
    labelSend(stockMode||!manual()?count:1);
   }
   responsiveLabel(stock,'📦 Stokdan','📦 Stok');paint();
   send.onclick=async()=>{
    if(send.disabled)return;
    pending??={requestId:crypto.randomUUID(),reason:reason.value,...(stockMode?{bulk:true,rows:selected()}:{confirmRepeat:true,rows:[{
     deliveryId:anchor.deliveryId,email:emailInput.value.trim(),password:password.value,...(room.hidden?{}:{roomName:roomName.value,roomCode:roomCode.value})
    }]})};setBusy(true);paint();
    try{
     const {sent}=await request('send',pending);
     pending=null;footer.hidden=true;content.replaceChildren(status);
     status.textContent=sent+' '+t('sifarişə əvəzləmə göndərildi.');
     if(sent)await onSent?.();
    }catch(error){
     if(error.status>=400&&error.status<500)pending=null;
     status.textContent=t(error.message);
    }finally{setBusy(false);paint();}
   };
  }
 }catch(error){status.textContent=t(error.message);}
}

const workingDraft='Hesabı yoxladıq, hazırda işləyir ✅ Zəhmət olmasa hesabdan çıxıb e-poçt və şifrəni yenidən daxil edin. Problem davam edərsə, ekran şəkli göndərin.';

function dateLabel(value,includeYear=false,language='az'){
 const date=new Date(value);
 if(!value||!Number.isFinite(date.getTime()))return '';
 if(language==='az'){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric',year:'numeric'}).formatToParts(date).map(({type,value})=>[type,value]));
  const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
  return Number(parts.day)+' '+months[Number(parts.month)-1]+(includeYear?' '+parts.year:'');
 }
 return new Intl.DateTimeFormat(language,{timeZone:'Asia/Baku',day:'numeric',month:'long',...(includeYear?{year:'numeric'}:{})}).format(date);
}
function renderCurrent(card,actions,line,account,row,t,language,readSecret,status){
 const heading=element('div'),product=element('div'),badge=element('span',t('Hazırda müştəridədir'));
 heading.className='problemStockCurrentHeading';badge.className='problemStockCurrentTag';
 const delivered=dateLabel(account.at,false,language),expires=dateLabel(row.expiresOn,true,language);
 product.append(element('strong',[line.title,line.plan].filter(Boolean).join(' · ')),
  element('small',[delivered&&delivered+' '+t('verildi'),expires&&t('bitir')+' '+expires].filter(Boolean).join(' · ')));
 heading.append(productLogo(line.image,line.title),product,badge);card.insertBefore(heading,actions);
 const values=new Map(account.fields.map(field=>[field.key,field.value]));
 function field(label,show,hidden,copy){
  const item=element('div'),name=element('span',t(label)),value=element('div',hidden||show),tools=element('div');
  item.className='problemStockCredential';
  const tool=(icon,label)=>{const b=element('button',icon);b.type='button';b.setAttribute('aria-label',t(label));tools.append(b);return b;};
  if(hidden){
   const eye=tool('👁','Göstər / gizlət');eye.setAttribute('aria-pressed','false');
   eye.onclick=async()=>{
    const revealed=eye.getAttribute('aria-pressed')==='true';
    eye.disabled=true;
    try{value.textContent=revealed?hidden:await show();eye.setAttribute('aria-pressed',String(!revealed));}
    catch(error){status.textContent=t(error.message);}
    finally{eye.disabled=false;}
   };
  }
  if(copy)tool('⧉','Kopyala').onclick=async()=>{
   try{await navigator.clipboard.writeText(hidden?await show():show);}
   catch(error){status.textContent=t(error.message);}
  };
  item.append(name,value,tools);card.insertBefore(item,actions);
 }
 if(values.has('email'))field('E-poçt',values.get('email'),null,true);
 const secret=async(...keys)=>{
  const latest=await readSecret();
  const value=latest?.fields.find(item=>keys.includes(item.key))?.value;
  if(!value)throw Error('Təhvil verilən hesab məlumatı tapılmadı.');
  return value;
 };
 if(values.has('password'))field('Şifrə',()=>secret('password'),'••••••••••',true);
 const profile=values.get('roomName')||values.get('profile'),pin=values.has('roomCode')||values.has('pin');
 const pinLine=value=>[profile,'PIN '+value].filter(Boolean).join(' · ');
 if(pin)field('Profil / PIN',async()=>pinLine(await secret('roomCode','pin')),pinLine('••••'),false);
 else if(profile)field('Profil / PIN',profile,null,false);
 const count=account.history?.length||0,history=element('div',t('Köhnə hesablar')+' ('+count+') · '+t(count?'əvəzləmə olub':'əvəzləmə olmayıb'));
 history.className='problemStockHistory';card.append(history);
}
