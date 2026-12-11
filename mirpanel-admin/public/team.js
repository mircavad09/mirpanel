// Team panel (staff / seller). The server enforces every permission; this menu only mirrors it.
let me,csrf='';
const main=document.getElementById('teamMain'),nav=document.getElementById('teamNav'),crumb=document.getElementById('crumb');
const h=(tag,attrs={},...kids)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='on')for(const [ev,fn] of Object.entries(v))e.addEventListener(ev,fn);else if(v!==undefined&&v!==null)e.setAttribute(k,v);}for(const k of kids.flat())e.append(k?.nodeType?k:String(k??''));return e;};
async function api(path,body){
 const r=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));
 if(r.status===401){location.replace('/team/login');throw Error('Sessiya bitib.');}
 if(!r.ok)throw Object.assign(Error(d.error||'Əməliyyat alınmadı.'),{status:r.status});return d;
}
const money=c=>c==null||c===''?'—':(Number(c)/100).toFixed(2).replace('.',',')+' ₼';
const panel=(title,...body)=>h('section',{class:'workspace'},h('div',{class:'panel'},h('div',{class:'panelHead'},h('div',{},h('h2',{},title))),...body));
const note=t=>h('p',{class:'formError',role:'status'},t);
const guard=fn=>async(...a)=>{try{await fn(...a);}catch(e){alert(e.message);}};
const pick=(o,...keys)=>{for(const k of keys)if(o?.[k]!=null&&o[k]!=='')return o[k];return '';};

const views={
 async users(){
  const out=h('div'),q=h('input',{placeholder:'Ad, e-poçt və ya ID ilə axtar'});
  const load=guard(async()=>{const d=await api('/api/admin/users?q='+encodeURIComponent(q.value)+'&page=1');const list=d.users||d.items||d.rows||[];out.replaceChildren(table(['Ad','E-poçt','ID',''],list.map(u=>[pick(u,'name','displayName'),pick(u,'email'),pick(u,'id'),userActions(u)])));if(!list.length)out.append(note('Nəticə yoxdur.'));});
  q.addEventListener('keydown',e=>{if(e.key==='Enter')load();});
  main.replaceChildren(panel('İstifadəçilər',h('div',{class:'toolbar'},q,h('button',{class:'btn primary',type:'button',on:{click:load}},'Axtar')),out));load();
 },
 async support(){
  const list=h('div'),thread=h('div');
  const open=guard(async id=>{const d=await api('/api/admin/community/support/thread?id='+encodeURIComponent(id));const msgs=d.messages||d.items||[];const box=h('textarea',{rows:3,placeholder:'Cavab yazın'});
   thread.replaceChildren(h('div',{class:'panel'},...msgs.map(m=>h('p',{},h('strong',{},pick(m,'senderName','author','role')||'—'),': ',pick(m,'body','text'))),box,h('button',{class:'btn primary',type:'button',on:{click:guard(async()=>{if(!box.value.trim())return;await api('/api/admin/community/support/send',{threadId:id,body:box.value.trim(),clientId:crypto.randomUUID()});open(id);})}},'Göndər')));});
  const d=await api('/api/admin/community/support/list?page=1').catch(e=>({error:e.message}));
  const items=d.items||d.threads||[];
  list.replaceChildren(...(d.error?[note(d.error)]:items.length?items.map(t=>h('button',{class:'navBtn',type:'button',on:{click:()=>open(t.id)}},pick(t,'customerName','name','title')||t.id)):[note('Açıq müraciət yoxdur.')]));
  main.replaceChildren(panel('Canlı dəstək',list,thread));
 },
 async orders(){
  const out=h('div');
  const load=guard(async()=>{const d=await api('/api/admin/payment-orders?tab=all&page=1&listOnly=true');const list=d.orders||[];
   out.replaceChildren(table(['Kod','Məhsul','Status','Məbləğ',''],list.map(o=>[o.orderCode,o.productTitle||'',o.rawStatus||o.status||'',money(o.amountCents??o.totalCents),orderActions(o)])));if(!list.length)out.append(note('Sifariş yoxdur.'));});
  main.replaceChildren(panel('Sifarişlər',out));load();
 },
 async topups(){
  const out=h('div');
  const load=guard(async()=>{const d=await api('/api/admin/community/shop',{action:'list'});const list=d.topups||d.items||[];
   out.replaceChildren(table(['Tarix','Ad','Məbləğ','Status',''],list.map(t=>[new Date(t.submitted_at||t.created_at).toLocaleString('az'),t.name||'',money(t.requested_cents),t.status,t.status==='reviewing'?h('span',{},
    h('button',{class:'btn',type:'button',on:{click:guard(async()=>{const r=await api('/api/admin/community/shop',{action:'receipt',id:t.id});if(r.url)window.open(r.url,'_blank','noopener');})}},'Çek'),' ',
    h('button',{class:'btn primary',type:'button',on:{click:guard(async e=>{const amount=prompt('Təsdiq məbləği (₼):',(Number(t.requested_cents)/100).toFixed(2));if(!amount)return;e.target.disabled=true;await api('/api/admin/community/shop',{action:'approve',id:t.id,amount});load();})}},'Təsdiqlə'),' ',
    h('button',{class:'btn',type:'button',on:{click:guard(async()=>{const reason=prompt('Rədd səbəbi:');if(!reason)return;await api('/api/admin/community/shop',{action:'reject',id:t.id,reason});load();})}},'Rədd et')):'' ])));if(!list.length)out.append(note('Müraciət yoxdur.'));});
  main.replaceChildren(panel('Balans müraciətləri',out));load();
 },
 async stock(){
  const out=h('div');const d=await api('/api/admin/payment-ready-stock');
  out.replaceChildren(...(d.products||[]).map(p=>h('div',{class:'panel'},h('h3',{},p.title),...(p.plans||[]).map(pl=>{const box=h('textarea',{rows:3,placeholder:'Hər sətirdə bir hesab (e-poçt:şifrə)'});return h('div',{},h('p',{},`${pl.title} — hazır: ${pl.ready??0}`),box,h('button',{class:'btn primary',type:'button',on:{click:guard(async()=>{const accounts=box.value.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf(':');return {email:x.slice(0,i),password:x.slice(i+1)};});if(!accounts.length)return;await api('/api/admin/payment-ready-stock',{productId:p.id,index:pl.index,planSignature:pl.signature,requestId:crypto.randomUUID(),accounts});box.value='';views.stock();})}},'Stok əlavə et'));}))));
  if(!(d.products||[]).length)out.append(note('Sizə məhsul təyin edilməyib.'));
  main.replaceChildren(panel('Hazır hesab stoku',out));
 }
};
function table(head,rows){return h('table',{class:'dataTable'},h('thead',{},h('tr',{},...head.map(x=>h('th',{},x)))),h('tbody',{},...rows.map(r=>h('tr',{},...r.map(c=>h('td',{},c))))));}
function userActions(u){
 const id=u.id;return h('span',{},
  h('button',{class:'btn',type:'button',on:{click:guard(async()=>{const action=confirm('Bloklamaq üçün OK, blokdan çıxarmaq üçün Ləğv et')?'ban':'unban';await api('/api/admin/community/moderate',{action,targetId:id,minutes:null,confirmed:action==='ban',requestId:crypto.randomUUID()});alert('Saxlanıldı.');})}},'Blok / aç'),' ',
  h('button',{class:'btn',type:'button',on:{click:guard(async()=>{const amount=prompt('Balansa əlavə (₼), çıxmaq üçün mənfi yazın:');if(!amount)return;const reason=prompt('Səbəb (min 3 simvol):');if(!reason)return;const n=Number(amount.replace(',','.'));const kind=n<0?'debit':'credit';await api('/api/admin/community/wallet/'+kind,{userId:id,amount:Math.abs(n).toFixed(2),reason,requestId:crypto.randomUUID(),confirmed:true});alert('Balans yeniləndi.');})}},'Balans'));
}
function orderActions(o){
 if(me.role==='seller')return h('button',{class:'btn primary',type:'button',on:{click:guard(async()=>{const d=await api('/api/admin/payment-orders/'+o.id+'/delivery');alert(JSON.stringify(d.fields||d.delivery||d,null,1).slice(0,1500));})}},'Təhvil');
 return h('span',{},h('button',{class:'btn',type:'button',on:{click:guard(async()=>{await api('/api/admin/payment-orders/'+o.id+'/contacted',{});alert('Qeyd edildi.');})}},'Əlaqə saxlanıldı'));
}
function show(view){for(const b of nav.querySelectorAll('.navBtn'))b.classList.toggle('active',b.dataset.view===view);crumb.textContent=me.views.find(v=>v[0]===view)?.[1]||'';views[view]().catch(e=>main.replaceChildren(panel('Xəta',note(e.message))));}
document.getElementById('logoutBtn').addEventListener('click',async()=>{await fetch('/api/team/logout',{method:'POST',credentials:'same-origin'});location.replace('/team/login');});
try{
 me=await api('/api/team/me');csrf=me.csrfToken;
 document.getElementById('teamIdentity').textContent=me.login+' · '+(me.role==='staff'?'İşçi':'Satıcı');
 nav.replaceChildren(...me.views.map(([id,label])=>h('button',{class:'navBtn',type:'button','data-view':id,on:{click:()=>show(id)}},label)));
 show(me.views[0][0]);
}catch(e){main.replaceChildren(panel('Xəta',note(e.message)));}
