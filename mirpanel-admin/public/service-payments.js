// "Xidmət ödənişləri": only shows what the server knows. Opening a payment page changes nothing here.
const el=(tag,css,...kids)=>{const node=document.createElement(tag);if(css)node.className=css;node.append(...kids.filter(x=>x!=null));return node;};
const paths={render:'M5 4h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M5 13h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z M7 7.5h.01 M7 16.5h.01',
 domain:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
 supabase:'M12 2.5c4.4 0 8 1.3 8 3s-3.600 3-8 3-8-1.300-8-3 3.600-3 8-3z M4 5.5v13c0 1.700 3.600 3 8 3s8-1.300 8-3v-13 M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3',
 resend:'M5.500 5h13A2.500 2.500 0 0 1 21 7.500v9a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 16.500v-9A2.500 2.500 0 0 1 5.500 5z M4 7.500l8 6 8-6',
 cloudflare:'M7 19a4.500 4.500 0 0 1-.500-9A6 6 0 0 1 18 9.500 4.800 4.800 0 0 1 17.500 19z',
 open:'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6',check:'M5 12.500l4.500 4.500L19 7.500'};
function icon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',paths[name]);svg.append(path);return svg;
}
function badge(due){
 const button=document.querySelector('.navBtn[data-view="servicePayments"]');if(!button)return;
 if(due>0){button.dataset.pendingCount=String(due);button.setAttribute('aria-label','Xidmət ödənişləri · '+due+' ödəniş vaxtı');}
 else{delete button.dataset.pendingCount;button.removeAttribute('aria-label');}
}
const left=row=>row.days==null?(row.id==='domain'?'Tarix yoxlanılır':'Tarix məlum deyil'):row.days<0?'Vaxtı keçib':row.days===0?'Bu gün':row.days+' gün qalıb';
// On a phone the state stands in front of the date, in one line.
function stateLine(row,paid,due){
 const word=due?null:paid?el('span','xo-inline xo-paid',icon('check'),'Ödənilib'):row.id==='domain'?null:el('span','xo-inline xo-wait','Qəbz gözlənilir');
 return row.date?el('small','',word,word&&el('span','xo-inline',' · '),row.date):word&&el('small','',word);
}
function service(row){
 const due=row.state==='due',paid=row.state==='paid';
 const state=due?el('a','xo-pay',icon('open'),'Ödənişə keç'):paid?el('span','xo-paid',icon('check'),'Ödənilib'):row.id==='domain'?'':el('span','xo-wait','Qəbz gözlənilir');
 if(due){state.href=row.url;state.target='_blank';state.rel='noopener noreferrer';}
 const node=el('article','xo-row'+(due?' is-due':''),el('span','xo-icon',icon(row.id)),el('div','xo-name',el('b','',row.name),el('small','',row.note)),
  el('div','xo-date',el('b','',left(row)),stateLine(row,paid,due)),el('div','xo-state',state));
 node.dataset.service=row.id;return node;
}
const time=value=>{const d=new Date(new Date(value).getTime()+4*3600000).toISOString();return d.slice(8,10)+'.'+d.slice(5,7)+'.'+d.slice(0,4)+' '+d.slice(11,16);};
async function copy(text,button){
 const done=await window.MirpanelCopy.copy(text);
 button.textContent=done?'Kopyalandı':'Alınmadı, əl ilə seçin';setTimeout(()=>{button.textContent='Kopyala';},2000);
}
function setup(data,api,draw){
 const {address,domain,gmail}=data.setup,form=el('form','xo-form'),input=el('input'),save=el('button','btn','Yadda saxla'),note=el('p','xo-note');
 input.value=domain||'';input.placeholder='ad.resend.app';input.autocomplete='off';input.spellcheck=false;input.maxLength=200;note.setAttribute('role','status');
 form.append(el('label','','Resend-dəki qəbul domeni',input),save);
 form.onsubmit=async event=>{event.preventDefault();save.disabled=true;note.textContent='';
  try{draw(await api('/api/admin/service-payments',{method:'POST',body:JSON.stringify({domain:input.value})}),true);}catch(error){note.textContent=error.message;save.disabled=false;}};
 const body=el('div','xo-setup',form,note);
 if(address){const button=el('button','btn','Kopyala');button.type='button';button.onclick=()=>void copy(address,button);
  body.append(el('small','','Gmail-də qəbzləri bu ünvana yönləndirin:'),el('div','xo-address',el('code','',address),button));}
 if(gmail)body.append(el('p','xo-gmail',...(gmail.code?['Gmail təsdiq kodu: ',el('b','',gmail.code)]:['Gmail-in təsdiq məktubu gəldi, kod mövzuda yoxdur. Resend → Emails → Receiving bölməsində məktubu açın və içindəki təsdiq linkinə basın.'])));
 const box=el('details','xo-fold',el('summary','','Qurulum'),body);box.dataset.fold='setup';return box;
}
function unknown({count,items}){
 const box=el('details','xo-fold',el('summary','','Tanınmayan məktub: '+count),el('div','xo-mails',...items.map(x=>el('div','xo-mail',el('b','',x.from||'—'),el('span','',x.subject||'(mövzu yoxdur)'),el('small','',time(x.at))))));
 box.dataset.fold='unknown';return box;
}
let host,latest=0;
function paint(target,data,api,openSetup=false){
 const open=new Set([...target.querySelectorAll('details[open]')].map(x=>x.dataset.fold));if(openSetup)open.add('setup');
 const draw=(next,keep)=>{badge(next.due);paint(target,next,api,keep);};
 const folds=[unknown(data.unknown),setup(data,api,draw)];for(const fold of folds)fold.open=open.has(fold.dataset.fold);
 target.replaceChildren(el('div','xo-page',el('header','xo-top',el('h2','','Xidmət ödənişləri'),el('small','','Bu gün: '+data.today)),
  el('section','xo-list',...data.services.map(service)),...folds));
}
async function refresh(api){
 const mine=++latest,data=await api('/api/admin/service-payments');if(mine!==latest)return;
 badge(data.due);
 // What the owner is typing in the setup is never replaced by a refresh.
 if(host&&!host.contains(document.activeElement?.closest?.('.xo-form')||null))paint(host,data,api);
}
export async function mountServicePayments(target,api){
 host=target;
 try{await refresh(api);}catch(error){if(!target.querySelector('.xo-page'))target.replaceChildren(el('p','xo-note',error.message||'Yüklənmədi. Yenidən açın.'));}
}
let watching=false;
export function watchServicePayments(api){
 if(watching)return;watching=true;let read=0;
 const look=()=>{if(document.hidden||Date.now()-read<600000)return;read=Date.now();void refresh(api).catch(()=>{});};
 look();setInterval(look,3600000);document.addEventListener('visibilitychange',look);
}
