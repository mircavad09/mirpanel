const defaultReason='Əvvəlki hesabda texniki problem yarandı.';
function element(tag,text){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 return node;
}

export async function openProblemStock({api,endpoint,source,button,translate:t}){
 if(document.querySelector('.problemStockDialog[open]'))return;
 const dialog=element('dialog'),title=element('h3',t('⚠ Problemli hesab')),form=element('form'),status=element('p',t('Yüklənir…'));
 const close=element('button',t('Bağla'));
 dialog.className='readyAssignedDialog problemStockDialog';dialog.setAttribute('aria-label',title.textContent);
 close.className='btn';close.type='button';close.onclick=()=>dialog.close();
 status.setAttribute('role','status');form.autocomplete='off';form.hidden=true;
 dialog.append(title,status,form,close);document.body.append(dialog);dialog.showModal();
 dialog.addEventListener('close',()=>{form.reset();dialog.remove();if(button.isConnected)button.focus();});
 const request=(action,extra={})=>api(endpoint,{method:'POST',body:JSON.stringify({...source,action,...extra})});
 function field(label,name,type='text'){
  const node=element('label',t(label)),input=element('input');input.name=name;input.type=type;
  input.autocomplete=type==='password'?'new-password':'off';input.spellcheck=false;node.append(input);return [node,input];
 }
 const makeButton=(label,type='button')=>{const b=element('button',t(label));b.type=type;b.className='btn';return b;};
 let rows;
 try{({rows}=await request('open'));}catch(e){status.textContent=e.message;return;}
 if(!dialog.open)return;
 if(!rows.length){status.textContent=t('Bu hesab üçün aktiv sifariş tapılmadı.');return;}
 status.textContent='';
 const set=element('fieldset'),commonEmail=field('Yeni e-poçt','commonEmail','email'),commonPass=field('Yeni şifrə','commonPassword','password');
 const apply=makeButton('Seçilənlərə doldur'),take=makeButton('📦 Stokdan götür');
 set.append(element('legend',t('Hamısına eyni məlumat')),commonEmail[0],commonPass[0],apply,take);
 const wrap=element('div'),table=element('table'),head=element('thead'),body=element('tbody'),headers=element('tr');
 wrap.className='problemStockTable';table.append(head,body);head.append(headers);wrap.append(table);
 for(const label of ['Seç','№','Müştəri','Plan','Profil / otaq','PIN','Bitmə tarixi','Yeni hesab'])headers.append(element('th',t(label)));
 const items=rows.map(row=>{
  const tr=element('tr'),check=element('input'),selection=element('td');
  check.type='checkbox';check.checked=true;check.setAttribute('aria-label',t('Sifarişi seç')+' '+row.code);
  selection.append(check);tr.append(selection);
  for(const value of [row.code,row.customer,row.plan,row.roomName,row.roomCode,row.expiresOn?.split('-').reverse().join('.')])tr.append(element('td',value||'—'));
  const td=element('td'),fields={};
  for(const [key,label,type,max] of [['email','Yeni e-poçt','email',254],['password','Yeni şifrə','password',512],
   ['roomName','Yeni profil / otaq','text',400],['roomCode','Yeni PIN','text',4]]){
   if((key==='roomName'||key==='roomCode')&&!row.roomName&&source.kind!=='room')continue;
   const [labelNode,input]=field(label,key,type);input.maxLength=max;
   if(key==='roomCode'){input.inputMode='numeric';input.pattern='[0-9]{4}';}
   fields[key]=input;td.append(labelNode);
  }
  tr.append(td);body.append(tr);
  return {id:row.deliveryId,check,fields,target:null};
 });
 const [reasonLabel,reason]=field('Səbəb','reason');reason.maxLength=500;reason.placeholder=t(defaultReason);
 const send=makeButton('Əvəzləməni göndər','submit');send.classList.add('problemStockSend');
 form.append(set,wrap,reasonLabel,send);form.hidden=false;
 const selected=()=>items.filter(row=>row.check.checked);
 let busy=false,pending=null;
 function paint(){
  const count=selected().length;send.textContent=t('Əvəzləməni göndər')+' · '+count+' '+t('sifariş');
  send.disabled=busy||!count;apply.disabled=take.disabled=busy||!!pending||!count;
  close.disabled=busy;
  for(const row of items){row.check.disabled=busy||!!pending;for(const input of Object.values(row.fields))input.disabled=busy||!!pending||!row.check.checked;}
  reason.disabled=busy||!!pending;
 }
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
   status.textContent=stock.length===selected().length?t('Stok məlumatları dolduruldu.'):t('Bəzi sətirlər üçün uyğun boş stok tapılmadı.');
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
  }catch(e){status.textContent=e.message;if(e.status>=400&&e.status<500)pending=null;}
  finally{busy=false;paint();}
 };
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 paint();
}
