function element(tag,text){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 return node;
}

export async function openProblemStock({api,endpoint,source,button,productName,translate:t,deliveryId,onSent}){
 if(document.querySelector('.problemStockDialog[open]'))return;
 const dialog=element('dialog'),title=element('h3',t('⚠ Problemli hesab')),form=element('form'),status=element('p',t('Yüklənir…'));
 const close=element('button','✕'),heading=element('header'),subtitle=element('small'),headingText=element('div');
 heading.className='problemStockHeading';close.setAttribute('aria-label',t('Bağla'));
 headingText.append(title,subtitle);heading.append(headingText,close);
 dialog.className='readyAssignedDialog problemStockDialog';dialog.setAttribute('aria-label',title.textContent);
 close.className='btn';close.type='button';close.onclick=()=>dialog.close();
 status.setAttribute('role','status');form.autocomplete='off';form.hidden=true;
 dialog.append(heading,status,form);document.body.append(dialog);dialog.showModal();
 dialog.addEventListener('close',()=>{form.reset();dialog.remove();if(button.isConnected)button.focus();});
 let confirmRepeat=false;
 const request=(action,extra={})=>api(endpoint,{method:'POST',body:JSON.stringify({...source,action,...(confirmRepeat?{confirmRepeat:true}:{}),...extra})});
 function field(label,name,type='text'){
  const node=element('label',t(label)),input=element('input');input.name=name;input.type=type;
  input.autocomplete=type==='password'?'new-password':'off';input.spellcheck=false;
  input.placeholder=t(label);input.setAttribute('aria-label',t(label));node.replaceChildren(input);return [node,input];
 }
 const makeButton=(label,type='button')=>{const b=element('button',t(label));b.type=type;b.className='btn';return b;};
 let rows,repeatRequired;
 try{({rows,repeatRequired}=await request('open'));}catch(e){status.textContent=e.message;return;}
 if(!dialog.open)return;
 if(deliveryId)rows=rows.filter(row=>row.deliveryId===deliveryId);
 if(!rows.length){status.textContent=t('Bu hesab üçün aktiv sifariş tapılmadı.');return;}
 if(repeatRequired){
  const prompt=element('div'),yes=makeButton('Bəli'),no=makeButton('Xeyr');
  status.textContent=t(deliveryId?'Bu sifariş üçün əvəzləməyə davam edilsin?':'Bu hesab artıq əvəzlənib. Yenə də əvəzləmək istəyirsiniz?');
  prompt.append(yes,no);status.after(prompt);no.focus();
  const accepted=await new Promise(resolve=>{
   yes.onclick=()=>resolve(true);no.onclick=()=>{dialog.close();resolve(false);};
   dialog.addEventListener('close',()=>resolve(false),{once:true});
  });
  prompt.remove();if(!accepted||!dialog.open)return;confirmRepeat=true;
 }
 status.textContent='';
 subtitle.textContent=[productName,rows.length+' '+t('sifariş')].filter(Boolean).join(' · ');
 const set=element('div'),commonEmail=field('Yeni e-poçt','commonEmail','email'),commonPass=field('Yeni şifrə','commonPassword','password');
 const apply=makeButton('Seçilənlərə doldur'),take=makeButton('📦 Stokdan');
 set.className='problemStockCommon';set.setAttribute('role','group');set.setAttribute('aria-label',t('Hamısına eyni hesab'));
 set.append(commonEmail[0],commonPass[0],apply,take);
 const selectBar=element('div'),selectAll=element('input'),selectLabel=element('label'),selectionCount=element('span');
 selectBar.className='problemStockSelect';selectAll.type='checkbox';selectLabel.append(selectAll,t('Hamısını seç'));selectBar.append(selectLabel,selectionCount);
 const wrap=element('div'),table=element('table'),head=element('thead'),body=element('tbody'),headers=element('tr');
 wrap.className='problemStockTable';table.append(head,body);head.append(headers);wrap.append(table);
 const showRoom=source.kind==='room'||rows.some(row=>row.roomName),showPin=source.kind==='room'||rows.some(row=>row.roomCode);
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
   if(key==='roomName'||key==='roomCode')td.title=(key==='roomName'?row.roomName:row.roomCode)||'';
   const [labelNode,input]=field(label,key,type);input.maxLength=max;
   if(key==='roomCode'){input.inputMode='numeric';input.pattern='[0-9]{4}';}
   if(key==='roomName'||key==='roomCode')input.placeholder=(key==='roomName'?row.roomName:row.roomCode)||input.placeholder;
   fields[key]=input;td.append(labelNode);tr.append(td);
  }
  body.append(tr);
  return {id:row.deliveryId,check,fields,target:null};
 });
 const [reasonLabel,reason]=field('Səbəb','reason');reason.maxLength=500;reason.placeholder=t('Səbəb (istəyə görə)');
 const send=makeButton('Əvəzləməni göndər','submit');send.classList.add('problemStockSend');
 const footer=element('footer');footer.className='problemStockFooter';footer.append(reasonLabel,send);
 form.append(set,selectBar,wrap,footer);form.hidden=false;
 const selected=()=>items.filter(row=>row.check.checked);
 let busy=false,pending=null;
 function paint(){
  const count=selected().length;
  const suffix=' · '+count+' '+t('sifariş');
  send.replaceChildren(...['Əvəzləməni göndər','Göndər'].map((label,index)=>{const text=element('span','🔁 '+t(label)+suffix);text.className=index?'problemStockMobileText':'problemStockDesktopText';return text;}));
  selectionCount.textContent=count+' / '+items.length+' '+t('seçilib');
  selectAll.checked=count===items.length;selectAll.indeterminate=count>0&&count<items.length;selectAll.disabled=busy||!!pending;
  send.disabled=busy||!count;apply.disabled=take.disabled=busy||!!pending||!count;
  close.disabled=busy;
  for(const row of items){row.check.disabled=busy||!!pending;for(const input of Object.values(row.fields))input.disabled=busy||!!pending||!row.check.checked;}
  reason.disabled=busy||!!pending;
 }
 selectAll.onchange=()=>{for(const row of items)row.check.checked=selectAll.checked;paint();};
 for(const row of items){
  row.check.onchange=paint;
  for(const input of Object.values(row.fields))input.oninput=()=>{
   if(row.target){
    row.target=null;
    for(const other of Object.values(row.fields))if(other!==input)other.value='';
    status.textContent=t('Stok seçimi ləğv edildi. Bu sətir üçün yeni hesabın bütün məlumatlarını daxil edin.');
   }
  };
 }
 apply.onclick=()=>{
  if(!commonEmail[1].reportValidity())return;
  for(const row of selected()){row.target=null;row.fields.email.value=commonEmail[1].value;row.fields.password.value=commonPass[1].value;}
  commonPass[1].value='';
 };
 take.onclick=async()=>{
  busy=true;paint();
  try{
   const {rows:stock}=await request('stock',{rows:selected().map(row=>({deliveryId:row.id}))});
   for(const candidate of stock){
    const row=items.find(item=>item.id===candidate.deliveryId);row.target=candidate.id;
    for(const [key,input] of Object.entries(row.fields))input.value=candidate[key]||'';
   }
   status.textContent=stock.length===selected().length?t('Stok məlumatları dolduruldu.'):t(deliveryId?'Stokda uyğun hesab yoxdur.':'Bəzi sətirlər üçün uyğun boş stok tapılmadı.');
  }catch(e){status.textContent=e.message;}finally{busy=false;paint();}
 };
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||!selected().length)return;
  pending??={requestId:crypto.randomUUID(),reason:reason.value,rows:selected().map(row=>({deliveryId:row.id,
   ...(row.target?{targetId:row.target}:Object.fromEntries(Object.entries(row.fields).map(([key,input])=>[key,input.value])))}))};
  busy=true;paint();
  try{
   const {sent}=await request('send',pending);form.hidden=true;form.reset();pending=null;
   status.textContent=sent+' '+t('sifarişə əvəzləmə göndərildi.');
   if(deliveryId&&sent)await onSent?.();
  }catch(e){status.textContent=e.message;if(e.status>=400&&e.status<500)pending=null;}
  finally{busy=false;paint();}
 };
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 paint();
}
