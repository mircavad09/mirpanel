const el=(tag,value,cls)=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;if(cls)e.className=cls;return e;};
const usd=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(cents)/100);
const button=(text,run,cls='btn')=>{const e=el('button',text,cls);e.type='button';e.onclick=run;return e;};
const label=(text,field)=>{const l=el('label',text);l.append(field);return l;};
const fields={topup:'Balans artırıldı',order:'Sifariş təhvil',netflix:'Netflix satışı',adjust:'Düzəliş'};
const time=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Baku'});
function dialog(title){
 const d=el('dialog',null,'sellerBalanceDialog');d.append(el('h3',title));d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();return d;
}
const readFile=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);});
export function mountSellerBalance(host,{owner=false,sellerId,initialBalance,onBalance,request,historyOnly=false}){
 if(!document.querySelector('#seller-balance-style')){
  const css=el('link');css.id='seller-balance-style';css.rel='stylesheet';css.href='/team-seller-balance.css?v=1';document.head.append(css);
 }
 const root=(owner?'/api/admin/team':'/api/team')+'/seller-balance',query=owner?'sellerId='+encodeURIComponent(sellerId):'';
 const path=(suffix='',params={})=>root+suffix+'?'+[query,new URLSearchParams(params).toString()].filter(Boolean).join('&');
 const balance=el('strong','—'),box=el('section',null,'sellerBalanceBox'),status=el('p');status.setAttribute('role','status');
 let current='0';
 function paint(cents){current=cents;balance.textContent=usd(cents);box.dataset.negative=String(Number(cents)<0);onBalance?.(cents);}
 box.append(el('span','Cari balans'),balance);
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
  for(const [v,n] of [['all','Hamısı'],['topup','Artırma'],['order','Sifarişlər'],['netflix','Stok']])filter.add(new Option(n,v));
  let page=1,turn=0;
  const prev=button('Əvvəlki',()=>{page--;void load();}),next=button('Növbəti',()=>{page++;void load();});
  const header=el('tr');for(const s of ['Tarix · saat','Növ','Təsvir','Məbləğ','Balans','Qəbz'])header.append(el('th',s));
  const head=el('thead');head.append(header);table.append(head,rows);
  const wrap=el('div',null,'sellerBalanceTable');wrap.append(table);
  d.append(filter,status,wrap,summary,prev,next);if(!inline)d.append(button('Bağla',()=>d.close()));
  filter.onchange=()=>{page=1;void load();};
  async function load(){
   const epoch=++turn;status.textContent='Yüklənir…';prev.disabled=next.disabled=true;
   try{
    const r=await request(path('',{kind:filter.value,page}));if(epoch!==turn)return;
    paint(r.balance);rows.replaceChildren();status.textContent=r.rows.length?'':'Tarixçə boşdur.';
    for(const row of r.rows){
     const tr=el('tr'),at=new Date(row.created_at),parts=time.formatToParts(at);
     const get=k=>parts.find(p=>p.type===k)?.value||'';
     const values=[get('day')+'.'+get('month')+'.'+get('year')+' · '+get('hour')+':'+get('minute'),fields[row.kind],
      row.kind==='topup'?'Admin tərəfindən'+(row.note?' · '+row.note:''):row.description||'—',
      (Number(row.amount_cents)>0?'+':'')+usd(row.amount_cents),usd(row.balance_after_cents)];
     for(const [i,v] of values.entries()){
      const td=el('td');if(i===1){const tag=el('span',v,'sellerBalanceBadge');tag.dataset.kind=row.kind;td.append(tag);}
      else {td.textContent=v;if(i>=3&&Number(i===3?row.amount_cents:row.balance_after_cents)<0)td.className='sellerBalanceNegative';}tr.append(td);
     }
     const receipt=el('td');if(row.has_receipt)receipt.append(button('🧾 Qəbzi aç',()=>openReceipt(row.id),'sellerBalanceReceipt'));tr.append(receipt);rows.append(tr);
    }
    summary.textContent='Bu ay: artırma +'+usd(r.added)+' · çıxılan −'+usd(r.deducted);
    prev.disabled=page<=1;next.disabled=!r.more;
   }catch(e){if(epoch===turn)status.textContent=e.message;}
  }
  void load();
 }
 function topup(){
  const d=dialog('💰 Balans artır'),form=el('form'),amount=el('input'),receipt=el('input'),note=el('textarea'),email=el('input');
  amount.type='number';amount.required=true;amount.min='0.01';amount.max='10000';amount.step='0.01';
  receipt.type='file';receipt.accept='image/jpeg,image/png,image/webp';receipt.required=true;
  note.maxLength=300;email.type='checkbox';email.checked=true;
  const preview=el('p'),message=el('p'),submit=el('button','✓ Təsdiq et','btn primary'),cancel=button('Ləğv et',()=>d.close());
  submit.type='submit';message.setAttribute('role','alert');let busy=false,attempt;
  const update=()=>{const c=Math.round(Number(amount.value)*100);preview.textContent='Yeni balans: '+(balance.textContent==='—'?'—':usd(current)+' → '+usd(Number(current)+c));submit.textContent='✓ Təsdiq et — '+usd(c);};
  form.oninput=()=>{if(!busy)attempt=null;update();};update();
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;const file=receipt.files[0];if(!file||file.size>5*1024*1024){message.textContent='Qəbz maksimum 5 MB ola bilər.';return;}
   busy=true;submit.disabled=cancel.disabled=true;const inputs=[amount,receipt,note,email];inputs.forEach(f=>f.disabled=true);message.textContent='';
   try{
    attempt??={requestId:crypto.randomUUID(),amount:amount.value,note:note.value,email:email.checked,mime:file.type,receipt:await readFile(file)};
    const r=await request(path('/topup'),attempt);
    d.close();await refresh();status.textContent=r.emailStatus==='pending'?'Balans artırıldı. E-poçt növbəyə göndərilir.':'Balans artırıldı.';
   }catch(e){message.textContent=e.message||'Balans artırılmadı.';}
   finally{busy=false;submit.disabled=cancel.disabled=false;inputs.forEach(f=>f.disabled=false);}
  };
  d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  form.append(label('Məbləğ (USD)',amount),label('Ödəniş qəbzi (Binance şəkli)',receipt),label('Qeyd (istəyə görə)',note),label('Satıcıya e-poçt göndər (qəbz şəkli ilə)',email),preview,message,cancel,submit);d.append(form);
  void refresh().then(update);
 }
 if(historyOnly){history();return;}
 host.replaceChildren(box,status);
 if(owner){box.append(button('💰 Balans artır',topup,'btn primary'),button('📜 Tarixçə',()=>history()));if(initialBalance!=null)paint(initialBalance);}
 else{const section=el('section');section.append(el('h3','Balans'));host.append(section);history(section);}
}
