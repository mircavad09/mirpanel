const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const button=(text)=>{const n=el('button',text);n.type='button';n.className='btn';return n;};
const field=(text,input)=>{const label=el('label',text);label.append(input);return label;};
const checkbox=text=>{const input=el('input');input.type='checkbox';const label=field(' '+text,input);label.prepend(input);label.className='readyStockCheck';return [label,input];};
const states={empty:'Boş',ready:'Satışa hazır',sold:'Satılıb',renew:'Ödənilib · yeniləmə gözləyir',renewed:'Yenilənib',pending:'Bank təsdiqi gözlənilir',release:'Boşluq təsdiqi gözlənilir',stockDateRequired:'Stok tarixi tələb olunur',blocked:'Yoxlama tələb olunur'};
const grouping=new WeakMap();
const displayDate=value=>value?value.split('-').reverse().join('.'):'Təsdiqlənməyib';

export function mountNetflixAccountRestock(row,{send,afterSave,initialDate=''}){
 const email=row.querySelector('[name=email]'),password=row.querySelector('[name=password]'),oldFields=[...row.querySelectorAll('[name=name],[name=pin]')].map(x=>x.closest('label'));
 row.dataset.netflixRestockRow='';attachPasswordVisibility(password);
 const area=el('div'),status=el('p');area.dataset.netflixRestockControls='';status.setAttribute('role','status');area.append(status);
 const content=el('div'),lookup=button(''),toolbar=el('div');
 const copy=button('Kopyala'),copyStatus=el('small');
 copy.hidden=true;copy.setAttribute('aria-label','Saxlanmış şifrəni kopyala');copyStatus.setAttribute('role','status');
 lookup.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 7v5h-5M20 12a8 8 0 1 0-2.3 5.7"/></svg>';
 lookup.classList.add('netflixRestockRefresh');lookup.setAttribute('aria-label','Hesabı yenidən yoxla');lookup.title='Hesabı yenidən yoxla';
 lookup.hidden=!email.value||!email.validity.valid;
 toolbar.className='netflixRestockToolbar';toolbar.append(status,copy,copyStatus,lookup);area.replaceChildren(toolbar,content);row.append(area);
 const parent=row.parentElement;
 const redrawGroup=()=>{
  const shown=new Map();
  for(const card of parent.children){
   const controls=grouping.get(card);
   if(!controls)continue;
   const key=card.dataset.netflixAccount;
   const first=key&&shown.get(key);
   controls.content.hidden=!!first;
   controls.status.hidden=!!first;
   controls.note.hidden=!first;
   if(first)controls.note.textContent='Bu hesabın otaq bölgüsü '+first.getAttribute('aria-label')+' bölməsində göstərilir.';
   else if(key)shown.set(key,card);
  }
 };
 const note=el('p');note.hidden=true;area.append(note);grouping.set(row,{content,status,note});
 row.addEventListener('netflix-restock-remove',redrawGroup);
 const drafts=new Map();
 let revision=0,timer,requestId=null,preview=null,options={},saving=false,lookupFailed=false,savedPassword=null,passwordEdited=false;
 const syncCopy=()=>{copy.hidden=savedPassword==null;copy.disabled=saving||password.value!==savedPassword;copy.title=copy.disabled?'Yeni şifrəni əvvəl saxlayın.':'';};
 copy.onclick=async()=>{
  if(savedPassword==null||password.value!==savedPassword||saving)return;
  try{await navigator.clipboard.writeText(savedPassword);copyStatus.textContent='Şifrə kopyalandı.';}
  catch{copyStatus.textContent='Kopyalama alınmadı. Saxlanmış şifrəni sahədən kopyalayın.';}
 };
 const existing=value=>{row.dataset.existingNetflix=value?'true':'false';for(const label of oldFields){label.hidden=value;label.querySelector('input').disabled=value;}};
 const clear=()=>{drafts.clear();delete row.saveNetflixAccount;delete row.dataset.netflixAccount;content.replaceChildren();status.textContent='';preview=null;requestId=null;options={};lookupFailed=false;redrawGroup();};
 function draw(data){
  preview=data;requestId=crypto.randomUUID();
  savedPassword=data.password??null;
  if(!passwordEdited)password.value=savedPassword??'';
  syncCopy();
  const heading=el('h4','Otaq bölgüsü'),list=el('div');list.className='netflixRestockGrid';
  const inputs=new Map(),roomFields=new Map();
  for(const r of [...data.rooms].sort((a,b)=>(a.number??99)-(b.number??99))){
   const card=el('article'),number=el('select'),head=el('div');
   const displayState=r.displayState||r.state;
   card.className='netflixRestockRoom';head.className='netflixRestockRoomHead';
   card.dataset.roomId=r.id;card.dataset.roomState=displayState;card.dataset.roomNumber=r.number??'';
   number.setAttribute('aria-label',r.name+' otağının nömrəsi');number.append(new Option('—',''));
   for(let i=1;i<=5;i++)number.append(new Option(String(i),String(i)));
   number.value=r.number??'';inputs.set(r.id,number);
   number.hidden=data.completeNumbers;
   head.append(data.completeNumbers?el('span',String(r.number)):number,el('strong',r.name));
   const fields=el('div'),name=el('input'),pin=el('input');
   fields.className='netflixRestockFields';
   const draft=drafts.get(r.id);
   name.value=draft?.name??r.name??'';name.maxLength=50;name.autocomplete='off';
   pin.value=draft?.pin??r.pin??'';pin.type='text';pin.maxLength=4;pin.inputMode='numeric';pin.autocomplete='off';pin.spellcheck=false;
   const editable=['ready','release'].includes(r.state)||r.empty===true;
   name.readOnly=pin.readOnly=!editable;
   fields.append(field('Otaq adı',name),field('Otaq kodu (PIN)',pin));
   if(editable)roomFields.set(r.id,{name,pin,room:r});
   if(data.completeNumbers)head.replaceChildren(el('strong','Otaq '+r.number));
   card.append(head,fields);
   card.append(el('small','Stok tarixi: '+displayDate(r.stockEndsOn)));
   if(r.paidUntil){
    const clock=r.paidUntilAt?new Date(r.paidUntilAt).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}):null;
    card.append(el('small','Ödənilmiş müddətin sonu: '+displayDate(r.paidUntil)+(clock?' · '+clock+' (Bakı)':'')));
   }
   if(displayState!=='blocked'&&!(data.stockDateIssue&&displayState==='stockDateRequired'))card.append(el('strong',states[displayState]||''));
   if(r.customer?.number)card.append(el('small',[r.customer.name,'#'+r.customer.number].filter(Boolean).join(' · ')));
   if(r.renewal?.orderCode)card.append(el('small','Yeniləmə №'+r.renewal.orderCode));
   else if(r.orderCode)card.append(el('small','Sifariş №'+r.orderCode));
   if(r.roomIssue||r.displayState==='sold'&&r.state==='blocked'&&r.reason?.startsWith('Bu gün bitir')||['blocked','pending','release','stockDateRequired'].includes(displayState)&&!(data.stockDateIssue&&displayState==='stockDateRequired'))card.append(el('small',r.roomIssue||r.reason));
   list.append(card);
  }
  const expiry=el('input');expiry.type='date';expiry.value=data.stockEndsOn||'';
  const recalc=button('Bölgünü yenilə');
  let canSave=false,proof=null,verifyTurn=0,verifying=false;
  const verify=button('Təsdiq et'),verifyLabel=el('div'),verifyStatus=el('small');
  verify.classList.add('netflixRestockVerify');verifyStatus.setAttribute('role','status');
  verifyLabel.append(verify,el('span','Yeni şifrənin Netflix-də işlədiyini yoxladım'),verifyStatus);
  const [renewLabel,renew]=checkbox('Göstərilən yeniləmələri Netflix-də faktiki icra etdim.');
  const [emptyLabel,empty]=checkbox('Satışa açılacaq otaqları Netflix-də boşaltdım və köhnə girişi bağladım.');
  const renews=data.rooms.some(r=>r.state==='renew');renewLabel.hidden=!renews;
  emptyLabel.hidden=!data.rooms.some(r=>r.state==='release');
  const dirty=()=>[...inputs].some(([id,input])=>input.value!==String(data.rooms.find(r=>r.id===id).number??''))||expiry.value!==(data.stockEndsOn||'');
  const changed=()=>[...roomFields].filter(([,x])=>x.name.value!==x.room.name||x.pin.value!==x.room.pin);
  const validation=el('p');validation.setAttribute('role','status');
  const update=()=>{
   const invalid=changed().map(([,x])=>!x.name.value.trim()?'Otaq '+x.room.number+' · Otağın adını yazın.':
    !/^\d{4}$/.test(x.pin.value)?'Otaq '+x.room.number+' · PIN dörd rəqəm olmalıdır.':
    x.room.state==='release'&&!empty.checked?'Otaq '+x.room.number+' · Boşaldıldığını təsdiqləyin.':null).find(Boolean);
   const blocked=invalid||data.stockDateIssue||(!data.completeNumbers?'Otaqların 1–5 nömrəsini tamamlayın.':
    dirty()?'Dəyişdirilmiş tarix və ya otaq düzülüşü yenidən yoxlanmalıdır.':!proof?'Cari şifrə üçün “Təsdiq et” düyməsinə basın.':
    renews&&!renew.checked?'Ödənilmiş yeniləmələrin Netflix-də icra olunduğunu təsdiqləyin.':'');
   validation.textContent=blocked||'';
   for(const {name,pin} of roomFields.values())name.disabled=pin.disabled=saving;
   verify.disabled=saving||verifying||!preview||!!proof||!password.value.trim()||dirty();
   canSave=!saving&&!!preview&&!blocked;
   syncCopy();
  };
  password.oninput=()=>{passwordEdited=true;verifyTurn++;verifying=false;proof=null;verifyStatus.textContent='';copyStatus.textContent='';update();};
  renew.onchange=empty.onchange=update;
  verify.onclick=async()=>{
   if(verify.disabled)return;
   const turn=revision,attempt=++verifyTurn,candidate=password.value;
   verifying=true;verifyStatus.textContent='Yoxlama qeyd olunur…';update();
   try{
    const result=await send({...options,...(expiry.value?{stockEndsOn:expiry.value}:{}),action:'verifyPassword',accountId:data.accountId,revision:data.revision,email:email.value,password:candidate,passwordVerified:true});
    if(turn!==revision||attempt!==verifyTurn||candidate!==password.value||!row.isConnected)return;
    if(!result.verified||!result.passwordProof)throw Error('Təsdiq qeydə alınmadı.');
    proof=result.passwordProof;verifyStatus.textContent='Təsdiqləndi';
   }catch(error){if(turn===revision&&attempt===verifyTurn)verifyStatus.textContent=error.message||'Təsdiq qeydə alınmadı.';}
   finally{if(attempt===verifyTurn){verifying=false;update();}}
  };
  for(const i of inputs.values())i.onchange=update;
  for(const card of list.children){
   const room=data.rooms.find(r=>r.id===card.dataset.roomId);
   const [name,pin]=card.querySelectorAll('.netflixRestockFields input');
   name.oninput=pin.oninput=()=>{drafts.set(room.id,{name:name.value,pin:pin.value});update();};
  }
  const recheck=()=>{
   options={numbers:Object.fromEntries([...inputs].filter(([,n])=>n.value).map(([id,n])=>[id,Number(n.value)])),...(expiry.value?{stockEndsOn:expiry.value}:{})};void load();
  };
  recalc.onclick=recheck;
  expiry.onchange=recheck;
  async function save(){
   if(saving)return true;
   update();if(!canSave){status.textContent=validation.textContent||'Hesabı yenidən yoxlayın.';return true;}
   const turn=revision;const payload={...options,...(expiry.value?{stockEndsOn:expiry.value}:{}),action:'confirm',email:email.value,accountId:data.accountId,revision:data.revision,requestId,password:password.value,passwordVerified:true,passwordProof:proof,renewalsApplied:renew.checked,releaseEmpty:empty.checked,
    rooms:Object.fromEntries(changed().map(([id,x])=>[id,{name:x.name.value,pin:x.pin.value}]))};
   const locked=[email,password,lookup,recalc,verify,renew,empty,expiry,...inputs.values()];
   saving=true;for(const n of locked)n.disabled=true;status.textContent='Tətbiq edilir…';
   update();
   try{
    const result=await send(payload);
    if(!row.isConnected||turn!==revision)return;
    savedPassword=payload.password;passwordEdited=false;drafts.clear();preview=null;delete row.saveNetflixAccount;
    const remaining=new Set(result.rooms.filter(r=>r.state!=='renewed'&&r.orderCode).map(r=>r.orderCode)).size;
    const unresolved=result.rooms.filter(r=>r.state==='blocked'&&!r.orderCode&&r.displayState==='blocked').length;
    status.textContent=result.renewed+' sifariş təhvil verildi · '+remaining+' müəyyən edilmiş sifariş qaldı · '+result.sellable+' otaq satışa hazırdır'+
     (unresolved?' · '+unresolved+' otağın əlaqəsi dəqiqləşdirilməlidir.':'.');
    const head=el('h4','Yekun stok nəticəsi'),list=el('ol');
    for(const r of result.rooms)list.append(el('li','Otaq '+r.number+(r.orderCode?' · Sifariş №'+r.orderCode:'')+' — '+
     (r.state==='renewed'?'Təhvil verildi':r.state==='ready'?'Satışa hazırdır':r.reason||states[r.displayState||r.state]||'Dəqiqləşdirilməlidir.')));
    content.replaceChildren(head,list);await afterSave?.(result);
   }catch(error){status.textContent=error.message;if(error.status===409||error.status===400){proof=null;verifyStatus.textContent='';}if(error.status===409)preview=null;}
   finally{saving=false;for(const n of locked)n.disabled=false;update();}
   return true;
  }
  row.saveNetflixAccount=save;
  const stockOptions=el('details'),actions=el('div');
  stockOptions.className='netflixRestockOptions';
  const dateNote=data.stockDateIssue||({sheet:'Mənbə: Google Sheets',suggested:'Təklif: Bakı vaxtı ilə bu gündən 30 gün sonra',manual:'Adminin seçdiyi tarix',stored:'Saxlanmış stok tarixi'}[data.stockDateSource]);
  stockOptions.append(el('summary','Stok seçimləri'),field('Yeni stok tarixi',expiry));
  if(dateNote)stockOptions.append(el('small',dateNote));
  stockOptions.append(emptyLabel);
  if(!data.completeNumbers)stockOptions.append(recalc);
  stockOptions.open=true;
  actions.className='netflixRestockActions';actions.append(verifyLabel,renewLabel,stockOptions);
  const accountEnd=el('p','Hesabın bitmə tarixi: '+displayDate(data.accountEndsOn));
  content.replaceChildren(accountEnd,heading,list,validation,actions);
  status.textContent=data.password==null?'Saxlanmış hesab şifrəsi təsdiqlənmədi. Cari şifrəni daxil edin.':data.completeNumbers?'Mövcud hesab tapıldı. Təhvildən əvvəl aşağıdakı otaq bölgüsünü yoxlayın.':'Beş otağın 1–5 nömrəsini təsdiqləyib bölgünü yeniləyin.';
  update();
 }
 async function load(){
  delete row.saveNetflixAccount;
  const turn=++revision;preview=null;lookupFailed=false;
  if(!email.value||!email.validity.valid){existing(false);status.textContent='';return;}
  existing(true);status.textContent='Netflix hesabı yoxlanılır…';
  try{
   const data=await send({...options,action:'preview',email:email.value});
   if(!row.isConnected||turn!==revision)return;
   existing(data.found===true);
   if(data.found){row.dataset.netflixAccount=data.accountId;draw(data);}
   else{
    const expiry=el('input');expiry.type='date';expiry.name='stockEndsOn';
    expiry.value=content.querySelector('[name=stockEndsOn]')?.value||initialDate||data.stockEndsOn||'';
    content.replaceChildren(field('Yeni stok tarixi',expiry),el('small','Təklif: əlavə olunduğu gündən 30 gün sonra'));
    delete row.dataset.netflixAccount;status.textContent='Yeni Netflix hesabı — otaq məlumatını daxil edin.';
   }
   redrawGroup();
  }catch(error){if(turn===revision&&row.isConnected){lookupFailed=true;status.textContent=error.name==='AbortError'?'Hesab yoxlaması vaxtında tamamlanmadı. Yenidən yoxlayın.':error.message||'Hesab yoxlanılmadı. Yenidən yoxlayın.';}}
 }
 email.addEventListener('input',()=>{
  if(saving)return;
  if(savedPassword!=null||row.dataset.netflixAccount)password.value='';
  passwordEdited=false;savedPassword=null;copyStatus.textContent='';syncCopy();
  revision++;clearTimeout(timer);initialDate='';clear();lookup.hidden=!email.value||!email.validity.valid;existing(!lookup.hidden);
  timer=setTimeout(()=>void load(),220);
 });
 lookup.onclick=()=>{clearTimeout(timer);if(!saving)void load();};
 if(email.value&&email.validity.valid)void load();
 return ()=>saving||!!preview||lookupFailed||row.dataset.existingNetflix==='true';
}
export function attachPasswordVisibility(field){
 if(!field||field.nextElementSibling?.hasAttribute('data-password-visibility'))return;
 field.type='text';
 const button=document.createElement('button');button.type='button';button.className='btn';button.dataset.passwordVisibility='';button.textContent='👁';
 const update=()=>{
  const mask=field.type==='password',key=mask?'login.showPassword':'login.hidePassword';
  button.setAttribute('aria-pressed',String(mask));
  button.setAttribute('aria-label',window.MirpanelTeamI18n?.t?.(key)||(mask?'Şifrəni göstər':'Şifrəni gizlət'));
 };
 button.onclick=()=>{field.type=field.type==='text'?'password':'text';update();};
 update();field.after(button);
}
