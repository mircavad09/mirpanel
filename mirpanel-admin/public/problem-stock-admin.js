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

export async function openProblemStock({api,endpoint,source,button,productName,translate:t,deliveryId,onSent,readCurrent,resolveWorking,openDraft,report}){
 if(document.querySelector('dialog[open]'))return;
 if(!document.querySelector('link[data-problem-stock-modal]')){
  const css=element('link');css.rel='stylesheet';css.href='/problem-stock-modal.css?v=bulk-replacement-1';css.dataset.problemStockModal='';document.head.append(css);
 }
 const language=t('Bağla')==='Bağla'?'az':'en';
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
  const anchor=deliveryId?rows.find(row=>row?.deliveryId===deliveryId)||report:rows[0];
  if(!anchor){status.textContent=t('Bu hesab üçün aktiv sifariş tapılmadı.');return;}
  const meta=[productName,orderRef(anchor),anchor.customer].filter(Boolean);
  subtitle.textContent=meta.join(' · ');status.textContent='';
  const current=element('section'),actions=element('div'),works=element('button',t('✓ Hesab işləyir, problem müştəridədir'));
  const broken=element('button',t('✗ Hesab həqiqətən xarabdır')),loading=element('p',t('Yüklənir…'));
  current.className='problemStockCurrent';actions.className='problemStockDecision';
  works.type=broken.type='button';works.hidden=!resolveWorking;works.disabled=true;broken.disabled=!source;
  if(readCurrent){const ribbon=element('span',t('YENİ'));ribbon.className='problemStockNew';current.append(ribbon,loading);}
  actions.append(works,broken);current.append(actions);content.append(current);
  if(source&&window.MirpanelTeam?.role!=='seller'&&window.MirpanelTeamChat?.shareProblem){
   const share=element('button',t('📤 Satıcıya göndər'));share.type='button';content.append(share);
   share.onclick=async()=>{
    share.disabled=true;
    try{await window.MirpanelTeamChat.shareProblem(source,anchor.deliveryId);status.textContent=t('Problem kartı satıcıya göndərildi.');}
    catch(error){status.textContent=t(error.message);}
    finally{share.disabled=false;}
   };
  }
  let productImage;
  if(readCurrent)void Promise.resolve().then(()=>readCurrent(anchor)).then(data=>{
   if(!current.isConnected)return;
   const line=data?.lines?.find(line=>line.accounts?.some(account=>account.deliveryId===anchor.deliveryId));
   const account=!data?.cancelled&&line?.accounts.find(account=>account.deliveryId===anchor.deliveryId);
   if(!account||account.unavailable){loading.textContent=t('Təhvil verilən hesab məlumatı tapılmadı.');return;}
   productImage=line.image;loading.remove();renderCurrent(current,actions,line,account,anchor,t,language);
   works.disabled=false;
  }).catch(error=>{loading.textContent=t(error.message);});
  works.onclick=async()=>{
   if(busy)return;
   works.disabled=broken.disabled=true;setBusy(true);
   try{const {threadId}=await resolveWorking(anchor);dialog.close();await openDraft?.(threadId,workingDraft);}
   catch(error){status.textContent=t(error.message);works.disabled=broken.disabled=false;}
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
   finally{broken.disabled=false;setBusy(false);}
  };

  function renderBulk({rows,email,brokenAt}){
   const card=element('section'),summary=element('div'),logo=element(productImage?'img':'span'),product=element('div');
   card.className='problemStockBroken';summary.className='problemStockCurrentHeading';logo.className='problemStockLogo';
   if(productImage){logo.src=productImage;logo.alt='';}else logo.textContent=productName?.slice(0,2);
   product.append(element('strong',[productName,anchor.plan].filter(Boolean).join(' · ')));
   if(anchor.expiresOn)product.append(element('small',t('bitir')+' '+dateLabel(anchor.expiresOn,true,language)));
   const badge=element('span',brokenAt?t('✗ Artıq xarab')+' ('+stamp(brokenAt)+')':t('✗ Xarab işarələndi'));
   badge.className='problemStockCurrentTag';summary.append(logo,product,badge);card.append(summary);
   if(email){
    const address=element('div');address.className='problemStockCredential';
    address.append(element('span',t('E-poçt')),element('div',email));card.append(address);
   }
   const list=element('section'),head=element('h4'),hint=element('p',t('Stok hər müştəri üçün −1. Eyni hesabın boş yeri varsa o, yoxdursa fərqli hesab — sistem özü seçir.'));
   list.className='problemStockBuyers';const others=Math.max(0,rows.length-1);
   for(const [label,kind] of [['Bu hesab daha {n} müştəridə var','Desktop'],['Daha {n} müştəridə var','Mobile']]){
    const part=element('span',t(label).replace('{n}',others));part.className='problemStock'+kind+'Text';head.append(part);
   }
   list.append(head);
   const selections=new Map(),previews=new Map();
   let timer,revision=0;
   for(const row of [...rows].sort((a,b)=>Number(b.deliveryId===anchor.deliveryId)-Number(a.deliveryId===anchor.deliveryId))){
    const done=row.replacement,label=element(done?'div':'label'),main=element('div'),info=element('small');
    label.className='problemStockBuyer'+(done?' is-done':'');
    if(done){const lock=element('span','🔒');lock.setAttribute('aria-hidden','true');label.append(lock);}
    else{
     const check=element('input');check.type='checkbox';check.checked=true;check.setAttribute('aria-label',t('Sifarişi seç')+' '+row.code);
     check.onchange=updatePreview;
     selections.set(row.deliveryId,check);label.append(check);
    }
    if(row.customer){
     const avatar=element('span',row.customer.trim().split(/\s+/).slice(0,2).map(name=>name[0]).join('').toLocaleUpperCase());
     avatar.className='problemStockBuyerAvatar';avatar.setAttribute('aria-hidden','true');label.append(avatar);
     main.append(element('strong',row.customer),document.createTextNode(' · '));
    }
    main.append(document.createTextNode(orderRef(row)));label.append(main);list.append(label);
    if(done){
     info.textContent=[done.actor,stamp(done.at)].filter(Boolean).join(' · ');
     const sent=element('span',t('✓ Əvəzləmə göndərilib'));sent.className='problemStockSent';label.append(sent);
    }else{
     info.textContent=t(row.reported||report&&row.deliveryId===anchor.deliveryId?'problem bildirib':'hələ yazmayıb');
     if(row.reported||report&&row.deliveryId===anchor.deliveryId)info.className='is-reported';
     const next=element('span',row.nextEmail?t('yeni:')+' '+row.nextEmail:'');
     next.className='problemStockNext';next.hidden=!row.nextEmail;label.append(next);previews.set(row.deliveryId,next);
    }
    main.append(info);
   }
   list.append(hint);status.textContent='';content.replaceChildren(status,card,list);footer.hidden=false;
   function selected(){return [...selections].filter(([,check])=>check.checked).map(([deliveryId])=>({deliveryId}));}
   function updatePreview(){
    const choices=selected(),currentRevision=++revision;
    for(const node of previews.values())node.hidden=true;
    clearTimeout(timer);paint();
    if(!choices.length)return;
    timer=setTimeout(async()=>{
     if(!dialog.open||busy)return;
     try{
      const {rows}=await request('bulk',{rows:choices});
      if(!dialog.open||busy||currentRevision!==revision)return;
      for(const row of rows){
       const node=previews.get(row.deliveryId);
       if(!node||!row.nextEmail)continue;
       node.textContent=t('yeni:')+' '+row.nextEmail;node.hidden=false;
      }
     }catch{/* Sending rechecks stock in the transaction. */}
    },250);
   }
   dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});
   function paint(){
    const count=selected().length;
    send.disabled=busy||!count;
    send.textContent='🔁 '+t('Əvəzləməni göndər')+' · '+count;
    const suffix=element('span',' '+t('sifariş'));suffix.className='problemStockDesktopText';send.append(suffix);
   }
   paint();
   send.onclick=async()=>{
    if(busy||!selected().length)return;
    clearTimeout(timer);pending??={requestId:crypto.randomUUID(),bulk:true,rows:selected()};setBusy(true);paint();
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
function renderCurrent(card,actions,line,account,row,t,language){
 const heading=element('div'),product=element('div'),logo=element(line.image?'img':'span'),badge=element('span',t('Hazırda müştəridədir'));
 heading.className='problemStockCurrentHeading';logo.className='problemStockLogo';badge.className='problemStockCurrentTag';
 if(line.image){logo.src=line.image;logo.alt='';logo.onerror=()=>logo.replaceWith(Object.assign(element('span',line.title?.slice(0,2)),{className:logo.className}));}
 else logo.textContent=line.title?.slice(0,2);
 const delivered=dateLabel(account.at,false,language),expires=dateLabel(row.expiresOn,true,language);
 product.append(element('strong',[line.title,line.plan].filter(Boolean).join(' · ')),
  element('small',[delivered&&delivered+' '+t('verildi'),expires&&t('bitir')+' '+expires].filter(Boolean).join(' · ')));
 heading.append(logo,product,badge);card.insertBefore(heading,actions);
 const values=new Map(account.fields.map(field=>[field.key,field.value]));
 function field(label,show,hidden,copy){
  const item=element('div'),name=element('span',t(label)),value=element('div',hidden||show),tools=element('div');
  item.className='problemStockCredential';
  const tool=(icon,label)=>{const b=element('button',icon);b.type='button';b.setAttribute('aria-label',t(label));tools.append(b);return b;};
  if(hidden){
   const eye=tool('👁','Göstər / gizlət');eye.setAttribute('aria-pressed','false');
   eye.onclick=()=>{const revealed=eye.getAttribute('aria-pressed')==='true';eye.setAttribute('aria-pressed',String(!revealed));value.textContent=revealed?hidden:show;};
  }
  if(copy)tool('⧉','Kopyala').onclick=()=>navigator.clipboard.writeText(show);
  item.append(name,value,tools);card.insertBefore(item,actions);
 }
 if(values.has('email'))field('E-poçt',values.get('email'),null,true);
 if(values.has('password'))field('Şifrə',values.get('password'),'••••••••••',true);
 const profile=values.get('roomName')||values.get('profile'),pin=values.get('roomCode')||values.get('pin');
 if(profile||pin)field('Profil / PIN',[profile,pin&&'PIN '+pin].filter(Boolean).join(' · '),pin&&[profile,'PIN ••••'].filter(Boolean).join(' · '),false);
 const count=account.history?.length||0,history=element('div',t('Köhnə hesablar')+' ('+count+') · '+t(count?'əvəzləmə olub':'əvəzləmə olmayıb'));
 history.className='problemStockHistory';card.append(history);
}
