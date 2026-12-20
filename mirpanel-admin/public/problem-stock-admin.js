function element(tag,text){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 return node;
}

export async function openProblemStock({api,endpoint,source,button,productName,translate:t,deliveryId,onSent,readCurrent,resolveWorking,openDraft,report}){
 if(document.querySelector('.problemStockDialog[open]'))return;
 if(!document.querySelector('link[data-problem-stock-modal]')){
  const css=element('link');css.rel='stylesheet';css.href='/problem-stock-modal.css?v=team-mobile-e-1';css.dataset.problemStockModal='';document.head.append(css);
 }
 const dialog=element('dialog'),title=element('h3',t('⚠ Problemli hesab')),form=element('form'),status=element('p',t('Yüklənir…'));
 const close=element('button','✕'),heading=element('header'),subtitle=element('small'),headingText=element('div');
 heading.className='problemStockHeading';close.setAttribute('aria-label',t('Bağla'));
 headingText.append(title,subtitle);heading.append(headingText,close);
 dialog.className='readyAssignedDialog problemStockDialog';dialog.setAttribute('aria-label',title.textContent);
 close.className='btn';close.type='button';close.onclick=()=>dialog.close();
 status.setAttribute('role','status');form.autocomplete='off';form.hidden=true;
 dialog.append(heading,status,form);document.body.append(dialog);dialog.showModal();
 const outside=e=>{const box=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientY<box.top||e.clientY>box.bottom||e.clientX<box.left||e.clientX>box.right);};
 let backdropPress=false;
 dialog.addEventListener('pointerdown',e=>{backdropPress=outside(e);});
 dialog.addEventListener('click',e=>{if(matchMedia('(width < 768px)').matches&&backdropPress&&outside(e)&&!close.disabled)dialog.close();backdropPress=false;});
 const draftId=crypto.randomUUID();let heldAny=false,expiryTimer;
 dialog.addEventListener('close',()=>{
  clearTimeout(expiryTimer);
  if(heldAny)void request('release',{draftId}).catch(()=>{});
  form.reset();dialog.remove();if(button.isConnected)button.focus();
 });
 let confirmRepeat=false;
 const request=(action,extra={})=>api(endpoint,{method:'POST',body:JSON.stringify({...source,action,...(confirmRepeat?{confirmRepeat:true}:{}),...extra})});
 function field(label,name,type='text'){
  const node=element('label',t(label)),input=element('input');input.name=name;input.type=type;
  input.autocomplete=type==='password'?'new-password':'off';input.spellcheck=false;
  input.placeholder=t(label);input.setAttribute('aria-label',t(label));node.replaceChildren(input);return [node,input];
 }
 const makeButton=(label,type='button')=>{const b=element('button',t(label));b.type=type;b.className='btn';return b;};
 let rows,repeatRequired;
 try{({rows,repeatRequired}=source?await request('open'):{rows:[report]});}catch(e){status.textContent=e.message;return;}
 if(!dialog.open)return;
 if(deliveryId)rows=rows.filter(row=>row.deliveryId===deliveryId);
 if(!rows.length){status.textContent=t('Bu hesab üçün aktiv sifariş tapılmadı.');return;}
 async function confirmReplacement(){
  if(!repeatRequired||confirmRepeat)return true;
  const prompt=element('div'),yes=makeButton('Bəli'),no=makeButton('Xeyr');
  status.textContent=t(deliveryId?'Bu sifariş üçün əvəzləməyə davam edilsin?':'Bu hesab artıq əvəzlənib. Yenə də əvəzləmək istəyirsiniz?');
  prompt.append(yes,no);status.after(prompt);no.focus();
  const accepted=await new Promise(resolve=>{
   yes.onclick=()=>resolve(true);no.onclick=()=>{dialog.close();resolve(false);};
   dialog.addEventListener('close',()=>resolve(false),{once:true});
  });
  prompt.remove();if(!accepted||!dialog.open)return false;confirmRepeat=true;status.textContent='';return true;
 }
 status.textContent='';
 const single=rows.length===1;
 subtitle.textContent=[productName,...(single?['№'+rows[0].code,rows[0].customer]:[rows.length+' '+t('sifariş')])].filter(Boolean).join(' · ');
 const set=element('div'),commonEmail=field('Yeni e-poçt','commonEmail','email'),commonPass=field('Yeni şifrə','commonPassword','password');
 const apply=makeButton('Seçilənlərə doldur'),take=makeButton('📦 Stokdan');
 const stockHint=element('span');stockHint.setAttribute('role','status');
 set.className='problemStockCommon';set.setAttribute('role','group');set.setAttribute('aria-label',t('Hamısına eyni hesab'));
 set.append(commonEmail[0],commonPass[0],apply,take,stockHint);
 const selectBar=element('div'),selectAll=element('input'),selectLabel=element('label'),selectionCount=element('span');
 selectBar.className='problemStockSelect';selectAll.type='checkbox';selectLabel.append(selectAll,t('Hamısını seç'));selectBar.append(selectLabel,selectionCount);
 const wrap=element('div'),table=element('table'),head=element('thead'),body=element('tbody'),headers=element('tr');
 wrap.className='problemStockTable';table.dataset.mobileTable='native';table.append(head,body);head.append(headers);wrap.append(table);
 const showRoom=source?.kind==='room'||rows.some(row=>row.roomName),showPin=source?.kind==='room'||rows.some(row=>row.roomCode);
 for(const label of ['Seç','№','Müştəri','Bitir','Yeni e-poçt','Yeni şifrə',...(showRoom?['Profil / otaq']:[]),...(showPin?['PIN']:[])])headers.append(element('th',t(label)));
 const items=rows.map(row=>{
  const tr=element('tr'),check=element('input'),selection=element('td');
  check.type='checkbox';check.checked=true;check.setAttribute('aria-label',t('Sifarişi seç')+' '+row.code);
  selection.append(check);tr.append(selection);
  const expiry=row.expiresOn?.split('-').reverse().map((part,index)=>index===2?part.slice(-2):part).join('.');
  for(const [kind,value] of [['number','#'+row.code],['customer',row.customer],['expiry',expiry]]){
   const cell=element('td',value||'—');cell.className='problemStock-'+kind;tr.append(cell);
  }
  const mobileMeta=element('td','#'+row.code+(expiry?' · '+expiry:''));mobileMeta.className='problemStock-mobileMeta';tr.append(mobileMeta);
  const fields={};
  for(const [key,label,type,max] of [['email','Yeni e-poçt','email',254],['password','Yeni şifrə','password',512],
   ['roomName','Yeni profil / otaq','text',400],['roomCode','Yeni PIN','text',4]]){
   if(key==='roomName'&&!showRoom||key==='roomCode'&&!showPin)continue;
   const td=element('td');td.className='problemStock-'+key;
   if(key==='roomName')td.title=row.roomName||'';
   const [labelNode,input]=field(label,key,type);input.maxLength=max;
   if(key==='roomCode'){input.inputMode='numeric';input.pattern='[0-9]{4}';}
   if(key==='roomName')input.placeholder=row.roomName||input.placeholder;
   fields[key]=input;td.append(labelNode);tr.append(td);
  }
  body.append(tr);
  return {id:row.deliveryId,check,fields,target:null};
 });
 const [reasonLabel,reason]=field('Səbəb','reason');reason.maxLength=500;reason.placeholder=t('Səbəb (istəyə görə)');
 const send=makeButton('Əvəzləməni göndər','submit');send.classList.add('problemStockSend');
 const footer=element('footer');footer.className='problemStockFooter';footer.append(reasonLabel,send);
 const replacement=element('fieldset'),separator=element('div',t('Yeni hesab ver (yalnız "✗ xarabdır" basılandan sonra aktiv olur)'));
 replacement.className='problemStockReplacement';replacement.disabled=true;separator.className='problemStockSeparator';
 if(single){
  set.classList.add('problemStockSingle');
  const fields=items[0].fields;
  set.replaceChildren(fields.email.parentNode,fields.password.parentNode,take,stockHint);
  if(fields.roomName)set.append(fields.roomName.parentNode,fields.roomCode.parentNode);
 }
 replacement.append(set);
 if(!single)replacement.append(selectBar,wrap);
 replacement.append(footer);form.append(separator,replacement);form.hidden=false;
 if(window.MirpanelTeam?.role!=='seller'&&window.MirpanelTeamChat?.shareProblem){
  const share=makeButton('📤 Satıcıya göndər');form.insertBefore(share,separator);
  share.onclick=async()=>{share.disabled=true;try{for(const row of selected())await window.MirpanelTeamChat.shareProblem(source,row.id);status.textContent=t('Problem kartı satıcıya göndərildi.');}catch(error){status.textContent=error.message;}finally{share.disabled=false;}};
 }

 const selected=()=>items.filter(row=>row.check.checked);
 let busy=false,pending=null,available=0,countRevision=0;
 const stockRows=()=>selected().map(row=>({deliveryId:row.id}));
 async function countStock(){
  const revision=++countRevision;
  available=0;stockHint.textContent=t('Stok yoxlanılır…');paint();
  try{
   const {rows}=await request('count',{rows:stockRows()});
   if(!dialog.open||revision!==countRevision)return;
   available=Math.max(0,...rows.map(row=>row.count));
   stockHint.textContent=available?t('Stokda uyğun hesab')+': '+available:t('Stokda hazır hesab yoxdur');
  }catch(e){if(dialog.open&&revision===countRevision)stockHint.textContent=e.message;}
  finally{if(dialog.open&&revision===countRevision)paint();}
 }
 async function releaseStock(keep){
  const hadHold=heldAny;heldAny=false;clearTimeout(expiryTimer);
  for(const row of items)if(row.target){
   row.target=null;
   for(const input of Object.values(row.fields))if(input!==keep)input.value='';
  }
  if(hadHold)try{await request('release',{draftId});}catch(e){heldAny=true;if(dialog.open)status.textContent=e.message;}
 }
 function paint(){
  const count=selected().length;
  const suffix=' · '+count+' '+t('sifariş');
  send.replaceChildren(...['Əvəzləməni göndər','Göndər'].map((label,index)=>{const text=element('span','🔁 '+t(label)+suffix);text.className=index?'problemStockMobileText':'problemStockDesktopText';return text;}));
  selectionCount.textContent=count+' / '+items.length+' '+t('seçilib');
  selectAll.checked=count===items.length;selectAll.indeterminate=count>0&&count<items.length;selectAll.disabled=busy||!!pending;
  send.disabled=busy||!count;apply.disabled=busy||!!pending||!count;
  take.disabled=apply.disabled||!available;
  close.disabled=busy;
  for(const row of items){row.check.disabled=busy||!!pending;for(const input of Object.values(row.fields))input.disabled=busy||!!pending||!row.check.checked;}
  reason.disabled=busy||!!pending;
 }
 async function changeSelection(){busy=true;paint();await releaseStock();busy=false;void countStock();}
 selectAll.onchange=()=>{for(const row of items)row.check.checked=selectAll.checked;void changeSelection();};
 for(const row of items){
  row.check.onchange=changeSelection;
  for(const input of Object.values(row.fields))input.oninput=()=>{
   if(row.target){
    busy=true;paint();
    void releaseStock(input).finally(()=>{busy=false;status.textContent=t('Stok seçimi ləğv edildi. Bu sətir üçün yeni hesabın bütün məlumatlarını daxil edin.');void countStock();});
   }
  };
 }
 apply.onclick=async()=>{
  if(!commonEmail[1].reportValidity())return;
  busy=true;paint();await releaseStock();
  for(const row of selected()){row.target=null;row.fields.email.value=commonEmail[1].value;row.fields.password.value=commonPass[1].value;}
  commonPass[1].value='';
  busy=false;void countStock();
 };
 take.onclick=async()=>{
  busy=true;paint();await releaseStock();
  try{
   heldAny=true;
   const {rows:stock}=await request('reserve',{draftId,rows:stockRows()});
   if(!dialog.open){void request('release',{draftId}).catch(()=>{});return;}
   for(const candidate of stock){
    const row=items.find(item=>item.id===candidate.deliveryId);row.target=candidate.id;
    for(const [key,input] of Object.entries(row.fields))input.value=candidate[key]||'';
   }
   status.textContent=stock.length===selected().length?t('Stok məlumatları dolduruldu.'):stock.length+' / '+selected().length+' '+t('sətir dolduruldu. Qalan sətirlər üçün uyğun boş stok tapılmadı.');
   if(stock.length){
    available=0;stockHint.textContent=t('Rezerv müddəti: 15 dəqiqə');
    const expires=Math.min(...stock.map(row=>Date.parse(row.expiresAt)));
    expiryTimer=setTimeout(()=>{if(!dialog.open)return;void releaseStock().then(()=>{status.textContent=t('Stok rezervinin vaxtı bitib.');void countStock();});},Math.max(0,expires-Date.now()));
   }else void countStock();
  }catch(e){await releaseStock();status.textContent=e.message;void countStock();}finally{busy=false;paint();}
 };
 form.onsubmit=async event=>{
  event.preventDefault();if(replacement.disabled||busy||!selected().length)return;
  pending??={requestId:crypto.randomUUID(),draftId,reason:reason.value,rows:selected().map(row=>({deliveryId:row.id,
   ...(row.target?{targetId:row.target}:Object.fromEntries(Object.entries(row.fields).map(([key,input])=>[key,input.value])))}))};
  busy=true;paint();
  try{
   const {sent}=await request('send',pending);form.hidden=true;form.reset();pending=null;heldAny=false;clearTimeout(expiryTimer);
   status.textContent=sent+' '+t('sifarişə əvəzləmə göndərildi.');
   if(sent)await onSent?.();
  }catch(e){status.textContent=e.message;if(e.status>=400&&e.status<500)pending=null;}
  finally{busy=false;paint();}
 };
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 paint();
 const cards=element('div');status.after(cards);
 const activate=async()=>{
  if(!source||!replacement.disabled||!await confirmReplacement())return;
  replacement.disabled=false;void countStock();
 };
 for(const row of rows){
  const current=element('section');current.className='problemStockCurrent';cards.append(current);
  const ribbon=element('span',t('YENİ'));ribbon.className='problemStockNew';
  current.append(ribbon);
  const actions=element('div');actions.className='problemStockDecision';
  const works=makeButton('✓ Hesab işləyir, problem müştəridədir'),broken=makeButton('✗ Hesab həqiqətən xarabdır');
  works.hidden=!resolveWorking;works.disabled=true;broken.disabled=!source;
  broken.onclick=activate;
  actions.append(works,broken);
  const working=async()=>{
   works.disabled=true;
   try{
    const {threadId}=await resolveWorking(row);
    dialog.close();
    await openDraft?.(threadId,workingDraft);
   }catch(e){status.textContent=e.message;works.disabled=false;}
  };
  works.onclick=working;
  const loading=element('p',t('Yüklənir…'));current.append(loading,actions);
  void Promise.resolve().then(()=>readCurrent?.(row)).then(data=>{
   if(!dialog.open)return;
   const line=data?.lines?.find(line=>line.accounts?.some(account=>account.deliveryId===row.deliveryId));
   const account=!data?.cancelled&&line?.accounts.find(account=>account.deliveryId===row.deliveryId);
   if(!account||account.unavailable){loading.textContent=t('Təhvil verilən hesab məlumatı tapılmadı.');return;}
   loading.remove();
   renderCurrent(current,actions,line,account,row,t);
   works.disabled=false;
  }).catch(e=>{loading.textContent=e.message;});
 }
}

const workingDraft='Hesabı yoxladıq, hazırda işləyir ✅ Zəhmət olmasa hesabdan çıxıb e-poçt və şifrəni yenidən daxil edin. Problem davam edərsə, ekran şəkli göndərin.';
const bakuDay=new Intl.DateTimeFormat('en',{timeZone:'Asia/Baku',day:'numeric',month:'numeric',year:'numeric'});
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
function dateLabel(value,includeYear=false){
 const date=new Date(value);
 if(!value||!Number.isFinite(date.getTime()))return '';
 const parts=Object.fromEntries(bakuDay.formatToParts(date).map(({type,value})=>[type,value]));
 return parts.day+' '+months[Number(parts.month)-1]+(includeYear?' '+parts.year:'');
}
function renderCurrent(card,actions,line,account,row,t){
 const heading=element('div'),product=element('div'),logo=element(line.image?'img':'span'),badge=element('span',t('Hazırda müştəridədir'));
 heading.className='problemStockCurrentHeading';logo.className='problemStockLogo';badge.className='problemStockCurrentTag';
 if(line.image){logo.src=line.image;logo.alt='';logo.onerror=()=>logo.replaceWith(Object.assign(element('span',line.title?.slice(0,2)),{className:logo.className}));}
 else logo.textContent=line.title?.slice(0,2);
 const delivered=dateLabel(account.at),expires=dateLabel(row.expiresOn,true);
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
