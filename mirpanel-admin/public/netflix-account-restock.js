const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const button=(text)=>{const n=el('button',text);n.type='button';n.className='btn';return n;};
const field=(text,input)=>{const label=el('label',text);label.append(input);return label;};
const checkbox=text=>{const input=el('input');input.type='checkbox';const label=field(' '+text,input);label.prepend(input);label.className='readyStockCheck';return [label,input];};
const states={ready:'Satışa hazır',release:'Təsdiqlə satışa açılır',renew:'Yeniləmə üçün ayrılıb',reserved:'Yeniləmə üçün ayrılıb',renewed:'Yeniləmə təhvil verildi',stockDateRequired:'Hazır stok namizədi',blocked:'Satışa açılmır'};
const grouping=new WeakMap();

export function mountNetflixAccountRestock(row,{send,afterSave}){
 const email=row.querySelector('[name=email]'),password=row.querySelector('[name=password]'),oldFields=[...row.querySelectorAll('[name=name],[name=pin]')].map(x=>x.closest('label'));
 row.dataset.netflixRestockRow='';
 const area=el('div'),status=el('p');area.dataset.netflixRestockControls='';status.setAttribute('role','status');area.append(status);
 const content=el('div'),lookup=button('Hesabı yoxla');row.append(lookup,area);area.append(content);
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
 const existing=value=>{row.dataset.existingNetflix=value?'true':'false';for(const label of oldFields){label.hidden=value;label.querySelector('input').disabled=value;}};
 const clear=()=>{delete row.dataset.netflixAccount;content.replaceChildren();status.textContent='';preview=null;requestId=null;options={};lookupFailed=false;redrawGroup();};
 function draw(data){
  preview=data;requestId=crypto.randomUUID();
  const table=el('table'),caption=el('caption','Təsdiqdən əvvəl otaq bölgüsü');table.className='netflixRestockTable';table.append(caption);
  const header=el('tr');for(const t of ['Otaq','Otaq məlumatı','Yekun əməliyyat']){const cell=el('th',t);cell.scope='col';header.append(cell);}table.append(el('thead'));table.tHead.append(header);
  const tbody=el('tbody'),inputs=new Map(),roomFields=new Map();
  for(const r of [...data.rooms].sort((a,b)=>(a.number??99)-(b.number??99))){
   const tr=el('tr'),number=el('select'),slot=el('td'),credentials=el('td'),decision=el('td');
   number.setAttribute('aria-label',r.name+' otağının nömrəsi');number.append(new Option('—',''));
   for(let i=1;i<=5;i++)number.append(new Option(String(i),String(i)));
   number.value=r.number??'';inputs.set(r.id,number);slot.append(number);
   const name=el('input'),pin=el('input');
   name.value=r.name;name.maxLength=50;name.autocomplete='off';
   pin.type='password';pin.value=r.pin;pin.maxLength=4;pin.inputMode='numeric';pin.autocomplete='off';
   if(['ready','release'].includes(r.state)){
    credentials.append(field('Otaq adı',name),field('PIN',pin));roomFields.set(r.id,{name,pin,room:r});
   }else if(['renew','reserved'].includes(r.state)){
    name.readOnly=pin.readOnly=true;credentials.append(field('Otaq adı',name),field('PIN',pin));
   }else credentials.append(el('strong',r.name),el('small','PIN: ••••'));
   decision.append(el('strong',states[r.state]),el('small',r.reason+(r.paidUntil?' · Ödənilib: '+r.paidUntil:'')));
   if(r.customer&&['renew','reserved'].includes(r.state))decision.append(el('small',[r.customer.name,'#'+r.customer.number].filter(Boolean).join(' · ')));
   tr.dataset.roomState=r.state;tr.append(slot,credentials,decision);tbody.append(tr);
  }
  table.append(tbody);
  const expiry=el('input');expiry.type='date';expiry.value=options.stockEndsOn||'';
  const recalc=button('Bölgünü yenilə'),confirm=button('Təhvil et');confirm.classList.add('primary');
  const [verifyLabel,verify]=checkbox('Yeni şifrənin Netflix-də işlədiyini yoxladım.');
  const [renewLabel,renew]=checkbox('Göstərilən yeniləmələri Netflix-də faktiki icra etdim.');
  const [emptyLabel,empty]=checkbox('Satışa açılacaq otaqları Netflix-də boşaltdım və köhnə girişi bağladım.');
  const renews=data.rooms.some(r=>r.state==='renew');renewLabel.hidden=!renews;
  emptyLabel.hidden=!data.rooms.some(r=>r.state==='release');
  const dirty=()=>[...inputs].some(([id,input])=>input.value!==String(data.rooms.find(r=>r.id===id).number??''))||expiry.value!==(options.stockEndsOn||'');
  const changed=()=>[...roomFields].filter(([,x])=>x.name.value!==x.room.name||x.pin.value!==x.room.pin);
  const update=()=>{
   for(const {name,pin,room} of roomFields.values())name.disabled=pin.disabled=saving||room.state==='release'&&!empty.checked;
   confirm.disabled=saving||!preview||!data.completeNumbers||dirty()||!verify.checked||(renews&&!renew.checked)||!password.value.trim()||
    changed().some(([,x])=>!x.name.value.trim()||!/^\d{4}$/.test(x.pin.value)||x.name.disabled);
  };
  password.oninput=update;verify.onchange=renew.onchange=empty.onchange=expiry.onchange=update;
  for(const i of inputs.values())i.onchange=update;
  for(const {name,pin} of roomFields.values())name.oninput=pin.oninput=update;
  recalc.onclick=()=>{
   options={numbers:Object.fromEntries([...inputs].filter(([,n])=>n.value).map(([id,n])=>[id,Number(n.value)])),...(expiry.value?{stockEndsOn:expiry.value}:{})};void load();
  };
  confirm.onclick=async()=>{
   update();if(confirm.disabled)return;
   const turn=revision;const payload={...options,action:'confirm',email:email.value,accountId:data.accountId,revision:data.revision,requestId,password:password.value,passwordVerified:true,renewalsApplied:renew.checked,releaseEmpty:empty.checked,
    rooms:Object.fromEntries(changed().map(([id,x])=>[id,{name:x.name.value,pin:x.pin.value}]))};
   saving=true;confirm.disabled=true;for(const n of [email,password,lookup,recalc,verify,renew,empty,expiry,...inputs.values()])n.disabled=true;status.textContent='Tətbiq edilir…';
   update();
   try{
    const result=await send(payload);
    if(!row.isConnected||turn!==revision)return;
    password.value='';preview=null;status.textContent=result.renewed+' yeniləmə təhvil verildi · '+result.sellable+' otaq satışa hazırdır.';
    const head=el('h4','Yekun stok nəticəsi'),list=el('ol');
    for(const r of result.rooms)list.append(el('li','Otaq '+r.number+' — '+(states[r.state]||r.state)+(r.reason?' · '+r.reason:'')));
    content.replaceChildren(head,list);await afterSave?.(result);
   }catch(error){status.textContent=error.message;if(error.status===409){preview=null;verify.checked=false;}}
   finally{saving=false;for(const n of [email,password,lookup,recalc,verify,renew,empty,expiry,...inputs.values()])n.disabled=false;update();}
  };
  content.replaceChildren(table,field('Satışa açılacaq otaqların yeni stok tarixi (lazımdırsa)',expiry),recalc,verifyLabel,renewLabel,emptyLabel,confirm);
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
   if(data.found){row.dataset.netflixAccount=data.accountId;draw(data);}
   else{delete row.dataset.netflixAccount;status.textContent='Yeni Netflix hesabı — otaq məlumatını daxil edin.';}
   redrawGroup();
  }catch(error){if(turn===revision&&row.isConnected){lookupFailed=true;status.textContent=error.message||'Hesab yoxlanılmadı.';}}
 }
 email.addEventListener('input',()=>{
  if(saving)return;
  revision++;clearTimeout(timer);clear();password.value='';existing(!!email.value&&email.validity.valid);
  timer=setTimeout(()=>void load(),220);
 });
 lookup.onclick=()=>{clearTimeout(timer);if(!saving)void load();};
 if(email.value&&email.validity.valid)void load();
 return ()=>saving||!!preview||lookupFailed||row.dataset.existingNetflix==='true';
}
