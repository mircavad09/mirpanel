// Owner-only "Komanda": team accounts, seller products, activity log.
const main=document.getElementById('teamMain');
const h=(tag,attrs={},...kids)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='on')for(const [ev,fn] of Object.entries(v))e.addEventListener(ev,fn);else if(v===true)e.setAttribute(k,'');else if(v!==undefined&&v!==null&&v!==false)e.setAttribute(k,v);}for(const k of kids.flat())e.append(k?.nodeType?k:String(k??''));return e;};
let csrf='',products=[];
async function api(path,method='GET',body){
 const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:method==='GET'?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));if(r.status===401){location.replace('/');throw Error('Sessiya bitib.');}if(!r.ok)throw Error(d.error||'Əməliyyat alınmadı.');return d;
}
const guard=fn=>async(...a)=>{try{await fn(...a);}catch(e){alert(e.message);}};
const field=(label,input)=>h('label',{},label,input);
const productChecks=(selected=[])=>h('div',{class:'teamProducts'},...products.map(p=>h('label',{},h('input',{type:'checkbox',value:p.id,checked:selected.includes(p.id)}),' ',p.title)));
const checked=box=>[...box.querySelectorAll('input:checked')].map(i=>i.value);
const roleName=r=>r==='staff'?'İşçi':'Satıcı';

async function render(){
 const {accounts}=await api('/api/team/accounts');const chatLangs=(await api('/api/team/accounts/chat-langs').catch(()=>({langs:{}}))).langs||{};
 const login=h('input',{autocomplete:'off'}),password=h('input',{type:'password',autocomplete:'new-password',minlength:8}),gmail=h('input',{type:'email'}),role=h('select',{},h('option',{value:'staff'},'İşçi'),h('option',{value:'seller'},'Satıcı')),prods=productChecks();
 const prodWrap=h('div',{hidden:true},h('p',{},'Satıcının məhsulları:'),prods);role.addEventListener('change',()=>{prodWrap.hidden=role.value!=='seller';});
 const create=h('form',{class:'panel',on:{submit:guard(async e=>{e.preventDefault();await api('/api/team/accounts','POST',{login:login.value,password:password.value,gmail:gmail.value,role:role.value,products:role.value==='seller'?checked(prods):[]});render();})}},
  h('div',{class:'panelHead'},h('div',{},h('h2',{},'Hesab yarat'),h('p',{},'Gmail yalnız qeyd üçündür, girişdə işlənmir.'))),
  field('Ad (login)',login),field('Şifrə (min 8)',password),field('Gmail',gmail),field('Rol',role),prodWrap,h('button',{class:'btn primary',type:'submit'},'Yarat'));
 const rows=accounts.map(a=>{const box=productChecks(a.products);return h('tr',{},
  h('td',{},a.login),h('td',{},roleName(a.role)),h('td',{},a.gmail||'—'),h('td',{},a.blocked?'Bloklanıb':'Aktiv'),
  h('td',{},a.role==='seller'?h('div',{},box,h('button',{class:'btn',type:'button',on:{click:guard(async()=>{await api('/api/team/accounts/'+a.id,'PATCH',{products:checked(box)});render();})}},'Məhsulları saxla')):'—'),
  h('td',{},
   a.role==='seller'?h('button',{class:'btn',type:'button',on:{click:guard(async()=>{
    const {mountSellerFinance}=await import('/team-seller-finance.js?v=1');
    const content=h('div'),dialog=h('dialog',{class:'sellerFinanceDialog'},h('button',{class:'btn',type:'button',on:{click:()=>dialog.close()}},'Bağla'),content);
    document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
    mountSellerFinance(content,{owner:true,accountId:a.id,request:(path,body)=>api(path,body?'POST':'GET',body)});
   })}},'Satıcı qiymətləri'):null,' ',
   (()=>{const s=h('select',{'aria-label':'Çat dili','data-chat-lang':a.id},h('option',{value:''},'Dil seçilməyib'),...[['az','Azərbaycanca'],['en','English'],['hi','हिन्दी'],['ur','اردو']].map(([v,n])=>h('option',{value:v},n)));s.value=chatLangs[a.id]||'';s.addEventListener('change',guard(async()=>{if(s.value)await api('/api/team/accounts/'+a.id+'/chat-lang','POST',{lang:s.value});}));return s;})(),' ',
   h('button',{class:'btn',type:'button',on:{click:guard(async()=>{const p=prompt('Yeni şifrə (min 8):');if(!p)return;await api('/api/team/accounts/'+a.id,'PATCH',{password:p});alert('Şifrə dəyişdi; köhnə sessiyalar bağlandı.');})}},'Şifrə'),' ',
   h('button',{class:'btn',type:'button',on:{click:guard(async()=>{await api('/api/team/accounts/'+a.id,'PATCH',{blocked:!a.blocked});render();})}},a.blocked?'Blokdan çıxar':'Blokla'),' ',
   h('button',{class:'btn',type:'button',on:{click:guard(async()=>{if(!confirm(a.login+' hesabı silinsin?'))return;await api('/api/team/accounts/'+a.id,'DELETE');render();})}},'Sil')));});
 const who=h('select',{},h('option',{value:''},'Hamısı'),...accounts.map(a=>h('option',{value:a.login},a.login))),from=h('input',{type:'date'}),to=h('input',{type:'date'}),log=h('tbody');
 const loadLog=guard(async()=>{const q=new URLSearchParams();if(who.value)q.set('actor',who.value);if(from.value)q.set('from',from.value);if(to.value){const d=new Date(to.value);d.setDate(d.getDate()+1);q.set('to',d.toISOString().slice(0,10));}
  const {entries}=await api('/api/team/audit?'+q);log.replaceChildren(...entries.map(e=>h('tr',{},h('td',{},e.actor_login),h('td',{},new Date(e.created_at).toLocaleString('az')),h('td',{title:e.action},e.actionLabel||e.action),h('td',{},e.target||''),h('td',{},describe(e.detail)))));});
 const teamPane=h('div',{class:'teamTabPane','data-team-tab':'team'}),textPane=h('div',{class:'teamTabPane','data-team-tab':'texts',hidden:true});
 const tabs=h('div',{class:'teamTabs',role:'tablist'},...[['team','Komanda'],['texts','Hazır mesajlar']].map(([id,label],i)=>h('button',{class:'btn'+(i?'':' primary'),type:'button',role:'tab','aria-selected':String(!i),'data-tab':id,on:{click:()=>{for(const b of tabs.children){const on=b.dataset.tab===id;b.classList.toggle('primary',on);b.setAttribute('aria-selected',String(on));}teamPane.hidden=id!=='team';textPane.hidden=id!=='texts';}}},label)));
 main.replaceChildren(tabs,teamPane,textPane);
 teamPane.append(h('section',{class:'workspace'},create,
  h('div',{class:'panel'},h('div',{class:'panelHead'},h('div',{},h('h2',{},'Komanda'))),h('table',{class:'dataTable'},h('thead',{},h('tr',{},...['Ad','Rol','Gmail','Status','Məhsullar',''].map(x=>h('th',{},x)))),h('tbody',{},...rows))),
  h('div',{class:'panel'},h('div',{class:'panelHead'},h('div',{},h('h2',{},'Fəaliyyət'))),h('div',{class:'toolbar'},field('Şəxs',who),field('Başlanğıc',from),field('Son',to),h('button',{class:'btn',type:'button',on:{click:loadLog}},'Filtr')),h('table',{class:'dataTable'},h('thead',{},h('tr',{},...['Kim','Nə vaxt','Nə etdi','Hədəf','Təfərrüat'].map(x=>h('th',{},x)))),log))));
 loadLog();
 textPane.append(hoursForm(),textList('templates','Hazır mesajlar','Komanda canlı dəstəkdə ⚡ düyməsi və ya “/” yazmaqla seçir. Sıra burada dəyişir.',500),textList('quick-questions','Sürətli suallar','Müştəri dəstək vidcetində görür. "Operator" növü operatora qoşur.',160));
}
// Reply templates and widget quick questions: AZ + EN text, add / edit / delete.
// Working hours of live support (Baku time): the customer widget shows Onlayn only inside them.
function hoursForm(){
 const from=h('input',{type:'time',required:true,'aria-label':'Başlanğıc'}),to=h('input',{type:'time',required:true,'aria-label':'Son'}),state=h('span',{class:'muted',role:'status'});
 api('/api/team/hours').then(d=>{from.value=d.from;to.value=d.to;}).catch(e=>{state.textContent=e.message;});
 return h('form',{class:'workspace teamHours',on:{submit:guard(async e=>{e.preventDefault();const d=await api('/api/team/hours','POST',{from:from.value,to:to.value});from.value=d.from;to.value=d.to;state.textContent='Saxlanıldı: '+d.from+'–'+d.to;})}},
  h('h2',{},'İş saatı'),h('p',{class:'muted'},'Bakı vaxtı. Əməkdaş panel açıq olanda və bu saatlarda müştəri “Onlayn” görür, əks halda “Oflayn”.'),
  h('div',{class:'toolbar'},field('Başlanğıc',from),field('Son',to),h('button',{class:'btn primary',type:'submit'},'Saxla')),state);
}
function textList(kind,title,hint,max){
 const box=h('section',{class:'workspace teamTextList','data-team-list':kind}),list=h('div',{class:'teamTextRows'});
 const az=h('textarea',{maxlength:max,rows:2,'aria-label':title+' · AZ',placeholder:'AZ mətn'}),en=h('textarea',{maxlength:max,rows:2,'aria-label':title+' · EN',placeholder:'EN text'});
 const kindSelect=()=>kind==='quick-questions'?h('select',{'aria-label':'Növ'},h('option',{value:'question'},'Sual'),h('option',{value:'operator'},'Operator')):null;
 const type=kindSelect(),key=kind==='templates'?'templates':'questions';
 let items=[];
 async function load(){const d=await api('/api/team/'+kind);items=d[key]||[];list.replaceChildren(...items.map(row));}
 // Order (templates): move one row up/down, then store the new positions.
 const move=(x,step)=>guard(async()=>{const i=items.findIndex(y=>y.id===x.id),j=i+step;if(i<0||j<0||j>=items.length)return;const next=[...items];[next[i],next[j]]=[next[j],next[i]];for(const [n,y] of next.entries())await api('/api/team/'+kind+'/'+y.id,'PATCH',{az:y.az,en:y.en,sort:n,...(y.kind?{kind:y.kind}:{})});await load();});
 function row(x){const ra=h('textarea',{maxlength:max,rows:2,'aria-label':'AZ'}),re=h('textarea',{maxlength:max,rows:2,'aria-label':'EN'}),rk=kindSelect();ra.value=x.az;re.value=x.en;if(rk)rk.value=x.kind;
  return h('div',{class:'teamTextRow','data-id':x.id},ra,re,rk||'',
   kind==='templates'?h('button',{class:'btn',type:'button','aria-label':'Yuxarı',title:'Yuxarı',on:{click:move(x,-1)}},'↑'):'',kind==='templates'?h('button',{class:'btn',type:'button','aria-label':'Aşağı',title:'Aşağı',on:{click:move(x,1)}},'↓'):'',
   h('button',{class:'btn',type:'button',on:{click:guard(async()=>{await api('/api/team/'+kind+'/'+x.id,'PATCH',{az:ra.value,en:re.value,...(kind==='templates'?{sort:x.sort??0}:{}),...(rk?{kind:rk.value}:{})});await load();})}},'Saxla'),
   h('button',{class:'btn danger',type:'button',on:{click:guard(async()=>{if(!confirm('Silinsin?'))return;await api('/api/team/'+kind+'/'+x.id,'DELETE');await load();})}},'Sil'));}
 const add=h('button',{class:'btn primary',type:'button',on:{click:guard(async()=>{await api('/api/team/'+kind,'POST',{az:az.value,en:en.value,...(kind==='templates'?{sort:items.length}:{}),...(type?{kind:type.value}:{})});az.value='';en.value='';await load();})}},'Əlavə et');
 box.append(h('h2',{},title),h('p',{class:'muted'},hint),list,h('div',{class:'teamTextRow teamTextNew'},az,en,type||'',add));
 load().catch(e=>list.replaceChildren(h('p',{class:'formError'},e.message)));return box;
}
function describe(d={}){if(d.oldCents!=null||d.newCents!=null)return `${(Number(d.oldCents)/100).toFixed(2)} → ${(Number(d.newCents)/100).toFixed(2)} ₼`;return Object.entries(d).filter(([k])=>k!=='path').map(([k,v])=>k+': '+(Array.isArray(v)?v.join(', '):v)).join('; ');}
try{
 const s=await api('/api/session');csrf=s.csrfToken||'';
 const state=await api('/api/admin/state').catch(()=>null);
 products=(state?.data?.products||[]).filter(p=>p?.id).map(p=>({id:p.id,title:p.title||p.name||p.id}));
 await render();
}catch(e){main.replaceChildren(h('p',{class:'formError'},e.message));}
