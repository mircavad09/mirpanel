const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const button=(text)=>{const n=el('button',text);n.type='button';n.className='btn';return n;};
const field=(text,input)=>{const label=el('label',text);label.append(input);return label;};
const checkbox=text=>{const input=el('input');input.type='checkbox';const label=field(' '+text,input);label.prepend(input);label.className='readyStockCheck';return [label,input];};
const states={ready:'Satışda',sold:'Satılıb',renew:'Ödənilib · yeniləmə gözləyir',renewed:'Yenilənib',pending:'Bank təsdiqi gözlənilir',release:'Boşluq təsdiqi gözlənilir',stockDateRequired:'Stok tarixi tələb olunur',blocked:'Yoxlama tələb olunur'};
const grouping=new WeakMap();

export function mountNetflixAccountRestock(row,{send,afterSave}){
 const email=row.querySelector('[name=email]'),password=row.querySelector('[name=password]');
 const name=row.querySelector('[name=name]'),pin=row.querySelector('[name=pin]');
 row.dataset.netflixRestockRow='';
 const area=el('div'),status=el('p');area.dataset.netflixRestockControls='';status.setAttribute('role','status');area.append(status);
 const content=el('div'),lookup=button(''),toolbar=el('div');
 lookup.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 7v5h-5M20 12a8 8 0 1 0-2.3 5.7"/></svg>';
 lookup.classList.add('netflixRestockRefresh');lookup.setAttribute('aria-label','Hesabı yenidən yoxla');lookup.title='Hesabı yenidən yoxla';
 lookup.hidden=!email.value||!email.validity.valid;
 toolbar.className='netflixRestockToolbar';toolbar.append(status,lookup);area.replaceChildren(toolbar,content);row.append(area);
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
 let revision=0,timer,requestId=null,preview=null,options={},saving=false,lookupFailed=false;
 let editorRoom=null;
 const edits=new Map();
 const existing=value=>{row.dataset.existingNetflix=value?'true':'false';};
 const clear=()=>{delete row.dataset.netflixAccount;content.replaceChildren();status.textContent='';preview=null;requestId=null;options={};lookupFailed=false;editorRoom=null;edits.clear();redrawGroup();};
 function roomPicker(rooms,update=()=>{}){
  const select=el('select');
  select.append(new Option('Otaq seçin',''));
  const key=r=>r.id??String(r.number);
  for(const r of rooms)select.append(new Option([r.number,r.name].filter(Boolean).join(' · '),key(r)));
  const named=rooms.filter(r=>r.name&&r.name.trim().normalize('NFC').toLowerCase()===name.value.trim().normalize('NFC').toLowerCase());
  const current=rooms.find(r=>key(r)===editorRoom)??(named.length===1?named[0]:rooms.length===1?rooms[0]:null);
  if(current){
   editorRoom=key(current);select.value=editorRoom;
   if(!edits.has(editorRoom)){name.value ||= current.name;pin.value ||= current.pin;}
   if(current.id&&[name.value,pin.value].some((value,i)=>value!==[current.name,current.pin][i]))
    edits.set(current.id,{name:name.value,pin:pin.value});
  }
  select.onchange=()=>{
   const r=rooms.find(x=>key(x)===select.value);
   const unassigned=!editorRoom;
   editorRoom=r?key(r):null;
   const pair=edits.get(editorRoom)??r;
   if(!unassigned||!r){name.value=pair?.name??'';pin.value=pair?.pin??'';}
   else{
    name.value ||= pair.name;pin.value ||= pair.pin;
    edits.set(editorRoom,{name:name.value,pin:pin.value});
   }
   update();
  };
  name.oninput=pin.oninput=()=>{
   if(editorRoom)edits.set(editorRoom,{name:name.value,pin:pin.value});
   update();
  };
  return field('Hesabdakı otaq',select);
 }
 function draw(data){
  preview=data;requestId=crypto.randomUUID();
  const heading=el('h4','Otaq bölgüsü'),list=el('div');list.className='netflixRestockGrid';
  const inputs=new Map();
  for(const r of [...data.rooms].sort((a,b)=>(a.number??99)-(b.number??99))){
   const card=el('article'),number=el('select'),head=el('div');
   const displayState=r.displayState||r.state;
   card.className='netflixRestockRoom';head.className='netflixRestockRoomHead';
   card.dataset.roomState=displayState;card.dataset.roomNumber=r.number??'';
   number.setAttribute('aria-label',r.name+' otağının nömrəsi');number.append(new Option('—',''));
   for(let i=1;i<=5;i++)number.append(new Option(String(i),String(i)));
   number.value=r.number??'';inputs.set(r.id,number);
   number.hidden=data.completeNumbers;
   head.append(data.completeNumbers?el('span',String(r.number)):number,el('strong',r.name));
   const pinText=el('small','PIN '+r.pin);pinText.className='netflixRestockPin';head.append(pinText);
   card.append(head,el('strong',states[displayState]||states.blocked));
   if(r.customer?.number)card.append(el('small',[r.customer.name,'#'+r.customer.number].filter(Boolean).join(' · ')));
   if(r.renewal?.orderCode)card.append(el('small','Yeniləmə №'+r.renewal.orderCode));
   if(['blocked','pending','release','stockDateRequired'].includes(displayState))card.append(el('small',r.reason));
   list.append(card);
  }
  const expiry=el('input');expiry.type='date';expiry.value=options.stockEndsOn||'';
  const recalc=button('Bölgünü yenilə'),confirm=button('Saxla');confirm.classList.add('primary');
  const [verifyLabel,verify]=checkbox('Yeni şifrənin Netflix-də işlədiyini yoxladım.');
  const [renewLabel,renew]=checkbox('Göstərilən yeniləmələri Netflix-də faktiki icra etdim.');
  const [emptyLabel,empty]=checkbox('Satışa açılacaq otaqları Netflix-də boşaltdım və köhnə girişi bağladım.');
  const renews=data.rooms.some(r=>r.state==='renew');renewLabel.hidden=!renews;
  emptyLabel.hidden=!data.rooms.some(r=>r.state==='release');
  const dirty=()=>[...inputs].some(([id,input])=>input.value!==String(data.rooms.find(r=>r.id===id).number??''))||expiry.value!==(options.stockEndsOn||'');
  const changed=()=>data.rooms.flatMap(r=>{
   const draft=edits.get(r.id);
   return draft&&(draft.name!==r.name||draft.pin!==r.pin)?[[r.id,draft,r]]:[];
  });
  const validation=el('p');validation.setAttribute('role','status');
  const update=()=>{
   validation.textContent=!editorRoom&&(name.value||pin.value)?'Daxil etdiyiniz məlumat üçün hesabdakı otağı seçin.':changed().map(([,draft,r])=>!draft.name.trim()?'Otaq adı tapılmadı.':!/^\d{4}$/.test(draft.pin)?'PIN 4 rəqəm olmalıdır.':
    r.state==='ready'||r.state==='release'&&empty.checked?'':'Mövcud müştəri–otaq əlaqəsi və ya otağın boşluğu bu dəyişikliyə icazə vermir.').find(Boolean)??'';
   confirm.disabled=saving||!preview||!data.completeNumbers||dirty()||!verify.checked||(renews&&!renew.checked)||!password.value.trim()||
    !!validation.textContent;
  };
  password.oninput=update;verify.onchange=renew.onchange=empty.onchange=expiry.onchange=update;
  for(const i of inputs.values())i.onchange=update;
  recalc.onclick=()=>{
   options={numbers:Object.fromEntries([...inputs].filter(([,n])=>n.value).map(([id,n])=>[id,Number(n.value)])),...(expiry.value?{stockEndsOn:expiry.value}:{})};void load();
  };
  confirm.onclick=async()=>{
   update();if(confirm.disabled)return;
   const turn=revision;const payload={...options,action:'confirm',email:email.value,accountId:data.accountId,revision:data.revision,requestId,password:password.value,passwordVerified:true,renewalsApplied:renew.checked,releaseEmpty:empty.checked,
    rooms:Object.fromEntries(changed().map(([id,x])=>[id,x]))};
   const locked=[email,password,name,pin,picker.querySelector('select'),lookup,recalc,verify,renew,empty,expiry,...inputs.values()];
   saving=true;confirm.disabled=true;for(const n of locked)n.disabled=true;status.textContent='Tətbiq edilir…';
   update();
   try{
    const result=await send(payload);
    if(!row.isConnected||turn!==revision)return;
    password.value='';preview=null;status.textContent=result.renewed+' yeniləmə təhvil verildi · '+result.sellable+' otaq satışa hazırdır.';
    const head=el('h4','Yekun stok nəticəsi'),list=el('ol');
    for(const r of result.rooms)list.append(el('li','Otaq '+r.number+' — '+(states[r.displayState||r.state]||states.blocked)));
    content.replaceChildren(head,list);await afterSave?.(result);
   }catch(error){status.textContent=error.message;if(error.status===409){preview=null;verify.checked=false;}}
   finally{saving=false;for(const n of locked)n.disabled=false;update();}
  };
  const stockOptions=el('details'),actions=el('div');
  stockOptions.className='netflixRestockOptions';
  stockOptions.append(el('summary','Stok seçimləri'),field('Yeni stok tarixi',expiry),emptyLabel,recalc);
  if(!data.completeNumbers)stockOptions.open=true;
  actions.className='netflixRestockActions';actions.append(verifyLabel,renewLabel,stockOptions,confirm);
  const picker=roomPicker(data.rooms,update);
  content.replaceChildren(heading,picker,validation,list,actions);
  status.textContent=data.completeNumbers?'Mövcud hesab tapıldı. Təhvildən əvvəl aşağıdakı otaq bölgüsünü yoxlayın.':'Beş otağın 1–5 nömrəsini təsdiqləyib bölgünü yeniləyin.';
  update();
 }
 async function load(){
  const turn=++revision;preview=null;content.replaceChildren();lookupFailed=false;
  if(!email.value||!email.validity.valid){existing(false);status.textContent='';return;}
  existing(true);status.textContent='Netflix hesabı yoxlanılır…';
  try{
   const data=await send({...options,action:'preview',email:email.value});
   if(!row.isConnected||turn!==revision)return;
   existing(data.found===true);
   if(data.reviewRequired){
    lookupFailed=true;
    status.textContent=data.issues.join(' ');
    content.append(roomPicker(data.rooms));
   }else if(data.found){row.dataset.netflixAccount=data.accountId;draw(data);}
   else{delete row.dataset.netflixAccount;status.textContent='Yeni Netflix hesabı — otaq məlumatını daxil edin.';}
   redrawGroup();
  }catch(error){if(turn===revision&&row.isConnected){lookupFailed=true;status.textContent=error.message||'Hesab yoxlanılmadı.';}}
 }
 email.addEventListener('input',()=>{
  if(saving)return;
  revision++;clearTimeout(timer);clear();lookup.hidden=!email.value||!email.validity.valid;existing(!lookup.hidden);
  timer=setTimeout(()=>void load(),220);
 });
 lookup.onclick=()=>{clearTimeout(timer);if(!saving)void load();};
 if(email.value&&email.validity.valid)void load();
 return ()=>saving||!!preview||lookupFailed||row.dataset.existingNetflix==='true';
}
