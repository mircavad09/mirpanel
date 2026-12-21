const el=(tag,value,cls)=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;if(cls)e.className=cls;return e;};
const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const usd=cents=>(Number(cents)<0?'−':'')+money.format(Math.abs(Number(cents))/100);
const button=(text,run,cls='btn')=>{const e=el('button',text,cls);e.type='button';e.onclick=run;return e;};
const label=(text,field)=>{const l=el('label',text);l.append(field);return l;};
const fields={topup:'Balans artırıldı',order:'Sifariş təhvil',netflix:'Netflix satışı',adjust:'Düzəliş',adjustment_debit:'Balansdan silindi'};
const time=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Baku'});
function dialog(title,show=true){
 const d=el('dialog',null,'sellerBalanceDialog'),heading=el('h3',title);
 heading.id='seller-balance-'+crypto.randomUUID();d.setAttribute('aria-labelledby',heading.id);d.append(heading);
 d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);if(show)d.showModal();return d;
}
const readFile=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);});
export function mountSellerBalance(host,{owner=false,sellerId,initialBalance,onBalance,request,historyOnly=false,compact=false}){
 const phrase=text=>owner?text:window.MirpanelTeamI18n?.phrase(text)??text;
 if(!document.querySelector('#seller-balance-style')){
  const css=el('link');css.id='seller-balance-style';css.rel='stylesheet';css.href='/team-seller-balance.css?v=owner-adjustments-1';document.head.append(css);
 }
 const root=(owner?'/api/admin/team':'/api/team')+'/seller-balance',query=owner?'sellerId='+encodeURIComponent(sellerId):'';
 const path=(suffix='',params={})=>root+suffix+'?'+[query,new URLSearchParams(params).toString()].filter(Boolean).join('&');
 const balance=el('strong','—'),box=el('section',null,'sellerBalanceBox'),status=el('p');status.setAttribute('role','status');
 let current='0';
 function paint(cents){current=cents;balance.textContent=usd(cents);box.dataset.negative=String(Number(cents)<0);onBalance?.(cents);}
 if(compact)box.classList.add('sellerBalanceCompact');
 box.append(el('span',compact?'Balans':'Cari balans'),balance);
 async function refresh(){try{const d=await request(path());paint(d.balance);}catch(e){status.textContent=e.message;}}
 function openReceipt(id){
  const url=path('/receipt/'+encodeURIComponent(id)),d=dialog('Ödəniş qəbzi'),img=el('img');img.src=url;img.alt='Ödəniş qəbzi';
  const download=el('a','⬇ Yüklə','btn');download.href=path('/receipt/'+encodeURIComponent(id),{download:1});
  img.onerror=()=>d.append(el('p','Qəbzi açmaq mümkün olmadı.'));
  d.append(img,download,button('✕ Bağla',()=>d.close()));
 }
 function history(inline){
  const d=inline||dialog('📜 Tarixçə'),filter=el('select'),status=el('p'),rows=el('tbody'),summary=el('p'),table=el('table');
  filter.setAttribute('aria-label','Tarixçə süzgəci');
  for(const [v,n] of [['all','Hamısı'],['topup','Artırma'],['adjustment_debit','Balansdan silinənlər'],['order','Sifarişlər'],['netflix','Stok']])filter.add(new Option(n,v));
  let page=1,turn=0;
  const prev=button('Əvvəlki',()=>{page--;void load();}),next=button('Növbəti',()=>{page++;void load();});
  const header=el('tr');for(const s of ['Tarix · saat','Növ','Təsvir','Məbləğ','Balans','Qəbz'])header.append(el('th',s));
  const head=el('thead');head.append(header);table.append(head,rows);
  const wrap=el('div',null,'sellerBalanceTable');wrap.append(table);
  d.append(filter,status,wrap,summary,prev,next);if(!inline)d.append(button('Bağla',()=>d.close()));
  filter.onchange=()=>{page=1;void load();};
  async function load(){
   const epoch=++turn;status.textContent=phrase('Yüklənir…');prev.disabled=next.disabled=true;
   try{
    const r=await request(path('',{kind:filter.value,page}));if(epoch!==turn)return;
    paint(r.balance);rows.replaceChildren();status.textContent=r.rows.length?'':phrase('Tarixçə boşdur.');
    for(const row of r.rows){
     const tr=el('tr'),at=new Date(row.created_at),parts=time.formatToParts(at);
     const get=k=>parts.find(p=>p.type===k)?.value||'';
     const values=[get('day')+'.'+get('month')+'.'+get('year')+' · '+get('hour')+':'+get('minute'),phrase(fields[row.kind]||''),
      row.kind==='topup'?phrase('Admin tərəfindən')+(row.note?' · '+row.note:''):row.description||'—',
      (Number(row.amount_cents)>0?'+':'')+usd(row.amount_cents),usd(row.balance_after_cents)];
     for(const [i,v] of values.entries()){
      const td=el('td');if(i===1){const tag=el('span',v,'sellerBalanceBadge');tag.dataset.kind=row.kind;td.append(tag);}
      else {td.textContent=v;if(i>=3&&Number(i===3?row.amount_cents:row.balance_after_cents)<0)td.className='sellerBalanceNegative';}tr.append(td);
     }
     const receipt=el('td');if(row.has_receipt)receipt.append(button(phrase('🧾 Qəbzi aç'),()=>openReceipt(row.id),'sellerBalanceReceipt'));tr.append(receipt);rows.append(tr);
    }
    summary.textContent=phrase('Bu ay: artırma +'+usd(r.added)+' · çıxılan −'+usd(r.deducted));
    prev.disabled=page<=1;next.disabled=!r.more;
   }catch(e){if(epoch===turn)status.textContent=e.message;}
  }
  void load();
 }
 function adjustment(debit){
  const name=host.closest('.ownerTeamCard')?.querySelector('.ownerTeamIdentity h2')?.textContent?.trim();
  const title=debit?'➖ Balansdan sil':'💰 Balans artır';
  const d=dialog(title+(name?' · '+name:''),false),form=el('form'),amount=el('input'),note=el('textarea');
  d.classList.add('sellerBalanceAdjustment');d.dataset.debit=String(debit);
  amount.type='text';amount.inputMode='decimal';amount.autofocus=true;amount.autocomplete='off';amount.maxLength=debit?16:8;
  note.maxLength=300;
  const amountWrap=el('span',null,'sellerBalanceAmount');amountWrap.append(el('span','$'),amount);
  form.append(label('Məbləğ (USD)',amountWrap));
  const preview=el('p',null,'sellerBalancePreview'),newBalance=el('strong'),message=el('p',null,'sellerBalanceError');
  const submit=el('button',null,debit?'btn sellerBalanceDebit':'btn primary'),cancel=button('Ləğv et',()=>d.close());
  const actions=el('div',null,'sellerBalanceActions');
  submit.type='submit';message.setAttribute('role','alert');actions.append(cancel,submit);
  let busy=false,attempt,file=null,objectUrl;
  const raw=()=>amount.value.trim().replace(',','.');
  function amountCents(){
   if(!(debit?/^\d{1,13}(?:\.\d{1,2})?$/:/^\d{1,5}(?:\.\d{1,2})?$/).test(raw()))return 0;
   const [whole,fraction='']=raw().split('.');
   return Number(whole)*100+Number(fraction.padEnd(2,'0'));
  }
  function update(){
   const cents=amountCents(),known=balance.textContent!=='—';
   newBalance.textContent=known?usd(Number(current)+(debit?-cents:cents)):'—';
   preview.replaceChildren('Yeni balans: '+(known?usd(current):'—')+' → ',newBalance);
   submit.textContent='✓ Təsdiq et — '+(debit?'−':'')+usd(cents);
   const excessive=debit&&known&&cents>0&&cents>Number(current);
   if(excessive)message.textContent='Balansdan çox silmək olmaz';
   else if(message.textContent==='Balansdan çox silmək olmaz')message.textContent='';
   submit.disabled=busy||!known||!cents||excessive||!debit&&(cents>1000000||!file);
   cancel.disabled=busy;
  }
  if(!debit){
   const receipt=el('input'),drop=el('div',null,'sellerBalanceDrop'),receiptLabel=el('div','Ödəniş qəbzi','sellerBalanceFieldName');
   receipt.type='file';receipt.accept='image/jpeg,image/png,image/webp';receipt.hidden=true;receipt.setAttribute('aria-label','Ödəniş qəbzi');
   const help=el('span','📋 Qəbz şəklini buraya yapışdırın (Ctrl+V) və ya sürüşdürüb buraxın');
   const choose=button('və ya fayl seç',()=>receipt.click(),'sellerBalanceChoose');
   const selected=el('div',null,'sellerBalanceSelected'),image=el('img'),added=el('span');
   const remove=button('✕',()=>selectFile(null),'btn');remove.setAttribute('aria-label','Qəbzi sil');
   image.alt='Qəbzin önizləməsi';selected.append(image,added,remove);selected.hidden=true;
   drop.append(help,choose,selected);
   function selectFile(next,source){
    if(busy)return;
    if(next&&(!['image/jpeg','image/png','image/webp'].includes(next.type)||next.size>5*1024*1024)){
     message.textContent='Qəbz JPG, PNG və ya WebP olmalı və 5 MB-ı keçməməlidir.';return;
    }
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    file=next;attempt=null;message.textContent='';selected.hidden=!file;
    help.hidden=choose.hidden=!!file;
    if(file){objectUrl=URL.createObjectURL(file);image.src=objectUrl;added.textContent=source==='paste'?'✓ Yapışdırıldı':'✓ Əlavə edildi';}
    else{objectUrl=null;image.removeAttribute('src');}
    update();
   }
   receipt.onchange=()=>{if(receipt.files[0])selectFile(receipt.files[0]);receipt.value='';};
   drop.ondragover=e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();};
   drop.ondrop=e=>{e.preventDefault();if(e.dataTransfer?.files[0])selectFile(e.dataTransfer.files[0]);};
   const paste=e=>{
    if(!d.open||busy||[...document.querySelectorAll('dialog:modal')].at(-1)!==d)return;
    const image=[...(e.clipboardData?.items||[])].find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile()
     ||[...(e.clipboardData?.files||[])].find(file=>file.type.startsWith('image/'));
    if(image){e.preventDefault();selectFile(image,'paste');}
   };
   document.addEventListener('paste',paste,true);
   d.addEventListener('close',()=>{document.removeEventListener('paste',paste,true);if(objectUrl)URL.revokeObjectURL(objectUrl);},{once:true});
   const fieldset=el('div',null,'sellerBalanceReceiptField');fieldset.append(receiptLabel,drop,receipt);form.append(fieldset);
  }
  note.required=compact;
  form.append(label(compact?'Səbəb':debit?'Səbəb (istəyə görə)':'Qeyd (istəyə görə)',note));
  if(!debit)form.append(el('p','✉ Satıcıya qəbz şəkli ilə e-poçt avtomatik göndəriləcək','sellerBalanceMailNote'));
  form.append(preview,message,actions);d.append(form);
  form.addEventListener('input',()=>{if(!busy){attempt=null;message.textContent='';update();}});
  form.onsubmit=async e=>{
   e.preventDefault();if(submit.disabled||busy)return;
   busy=true;form.inert=true;message.textContent='';update();
   try{
    attempt??={requestId:crypto.randomUUID(),amount:raw(),...(debit?{reason:note.value}:{note:note.value,mime:file.type,receipt:await readFile(file)})};
    const result=await request(path(debit?'/debit':'/topup'),attempt);
    paint(result.balanceCents);d.close();await refresh();
    status.textContent=debit?'Balansdan silindi.':'Balans artırıldı.';
   }catch(e){message.textContent=e.message||'Əməliyyat saxlanılmadı.';}
   finally{busy=false;form.inert=false;update();}
  };
  d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  update();d.showModal();amount.focus();void refresh().then(update);
 }
 if(historyOnly){history();return;}
 host.replaceChildren(box,status);
 if(owner){
  const historyButton=button(compact?'Tarixçə':'📜 Tarixçə',()=>history());
  historyButton.setAttribute('aria-label','Tarixçə');
  box.append(button(compact?'＋ Artır':'💰 Balans artır',()=>adjustment(false),'btn primary sellerBalanceCredit'),
   button(compact?'− Çıx':'➖ Balansdan sil',()=>adjustment(true),'btn sellerBalanceDebit'),historyButton);
  if(initialBalance!=null)paint(initialBalance);
 }
 else{const section=el('section');section.append(el('h3','Balans'));host.append(section);history(section);}
}
