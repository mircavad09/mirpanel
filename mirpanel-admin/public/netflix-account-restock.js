const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const button=(text)=>{const n=el('button',text);n.type='button';n.className='btn';return n;};
const field=(text,input)=>{const label=el('label',text);label.append(input);return label;};
const checkbox=text=>{const input=el('input');input.type='checkbox';const label=field(' '+text,input);label.prepend(input);label.className='readyStockCheck';return [label,input];};
const states={ready:'Satışa hazır',release:'Təsdiqlə satışa açılır',renew:'Yeniləmə üçün ayrılıb',reserved:'Yeniləmə üçün ayrılıb',renewed:'Yeniləmə təhvil verildi',blocked:'Satışa açılmır'};

export function mountNetflixAccountRestock(row,{send,afterSave}){
 const email=row.querySelector('[name=email]'),password=row.querySelector('[name=password]'),oldFields=[...row.querySelectorAll('[name=name],[name=pin]')].map(x=>x.closest('label'));
 row.dataset.netflixRestockRow='';
 const area=el('div'),status=el('p');area.dataset.netflixRestockControls='';status.setAttribute('role','status');area.append(status);
 const content=el('div'),lookup=button('Hesabı yoxla');row.append(lookup,area);area.append(content);
 let revision=0,timer,requestId=null,preview=null,options={},saving=false,lookupFailed=false;
 const existing=value=>{row.dataset.existingNetflix=value?'true':'false';for(const label of oldFields){label.hidden=value;label.querySelector('input').disabled=value;}};
 const clear=()=>{content.replaceChildren();status.textContent='';preview=null;requestId=null;options={};lookupFailed=false;};
 function draw(data){
  preview=data;requestId=crypto.randomUUID();
  const table=el('table'),caption=el('caption','Təsdiqdən əvvəl otaq bölgüsü');table.className='netflixRestockTable';table.append(caption);
  const header=el('tr');for(const t of ['Otaq','Saxlanmış ad və PIN','Yekun əməliyyat']){const cell=el('th',t);cell.scope='col';header.append(cell);}table.append(el('thead'));table.tHead.append(header);
  const tbody=el('tbody'),inputs=new Map();
  for(const r of [...data.rooms].sort((a,b)=>(a.number??99)-(b.number??99))){
   const tr=el('tr'),number=el('select'),slot=el('td'),credentials=el('td'),decision=el('td');
   number.setAttribute('aria-label',r.name+' otağının nömrəsi');number.append(new Option('—',''));
   for(let i=1;i<=5;i++)number.append(new Option(String(i),String(i)));
   number.value=r.number??'';inputs.set(r.id,number);slot.append(number);
   credentials.append(el('strong',r.name),el('small','PIN: '+r.pin));
   decision.append(el('strong',states[r.state]),el('small',r.reason+(r.paidUntil?' · Ödənilib: '+r.paidUntil:'')));
   tr.dataset.roomState=r.state;tr.append(slot,credentials,decision);tbody.append(tr);
  }
  table.append(tbody);
  const expiry=el('input');expiry.type='date';expiry.value=options.stockEndsOn||'';
  const recalc=button('Bölgünü yenilə'),confirm=button('Şifrəni saxla və tətbiq et');confirm.classList.add('primary');
  const [verifyLabel,verify]=checkbox('Yeni şifrənin Netflix-də işlədiyini yoxladım.');
  const [renewLabel,renew]=checkbox('Göstərilən yeniləmələri Netflix-də faktiki icra etdim.');
  const [emptyLabel,empty]=checkbox('Satışa açılacaq otaqları Netflix-də boşaltdım və köhnə girişi bağladım.');
  const renews=data.rooms.some(r=>r.state==='renew');renewLabel.hidden=!renews;
  emptyLabel.hidden=!data.rooms.some(r=>r.state==='release');
  const dirty=()=>[...inputs].some(([id,input])=>input.value!==String(data.rooms.find(r=>r.id===id).number??''))||expiry.value!==(options.stockEndsOn||'');
  const update=()=>{confirm.disabled=saving||!data.completeNumbers||dirty()||!verify.checked||(renews&&!renew.checked)||!password.value.trim();};
  password.oninput=update;verify.onchange=renew.onchange=empty.onchange=expiry.onchange=update;
  for(const i of inputs.values())i.onchange=update;
  recalc.onclick=()=>{
   options={numbers:Object.fromEntries([...inputs].filter(([,n])=>n.value).map(([id,n])=>[id,Number(n.value)])),...(expiry.value?{stockEndsOn:expiry.value}:{})};void load();
  };
  confirm.onclick=async()=>{
   update();if(confirm.disabled)return;
   const turn=revision;const payload={...options,action:'confirm',email:email.value,accountId:data.accountId,revision:data.revision,requestId,password:password.value,passwordVerified:true,renewalsApplied:renew.checked,releaseEmpty:empty.checked};
   saving=true;confirm.disabled=true;for(const n of [email,password,lookup,recalc,verify,renew,empty,expiry,...inputs.values()])n.disabled=true;status.textContent='Tətbiq edilir…';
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
  status.textContent=data.completeNumbers?'Mövcud hesab tapıldı. E-poçt, otaq adları və PIN-lər dəyişməyəcək.':'Beş otağın 1–5 nömrəsini təsdiqləyib bölgünü yeniləyin.';
  update();
 }
 async function load(){
  const turn=++revision;preview=null;content.replaceChildren();lookupFailed=false;
  if(!email.value||!email.validity.valid){existing(false);status.textContent='';return;}
  existing(true);status.textContent='Netflix hesabı yoxlanılır…';
  try{
   const data=await send({...options,action:'preview',email:email.value});
   if(!row.isConnected||turn!==revision)return;
   existing(data.found===true);if(data.found)draw(data);else status.textContent='Yeni Netflix hesabı — otaq məlumatını daxil edin.';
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
