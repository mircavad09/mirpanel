const endpoint=window.MirpanelTeam?'/api/team/netflix-registry':'/api/admin/team/netflix-registry';
const h=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')n.className=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(v!==false&&v!=null)n.setAttribute(k,v===true?'':v);}n.append(...kids.flat().filter(x=>x!=null&&x!==false));return n;};
const months='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
const dateValue=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?new Date(value+'T00:00:00Z'):null;
const age=(date,today)=>date&&today?Math.round((date-today)/86400000):null;
const language=()=>window.MirpanelTeamI18n?.registryLanguage?.()??'az';
const text=(key,args={})=>window.MirpanelTeamI18n?.registry?.(key,args)??key.replace(/\{(\w+)\}/g,(_,name)=>args[name]??'');
function dateLabel(date,today){
 if(!date)return '—';
 const year=date.getUTCFullYear(),showYear=year!==today?.getUTCFullYear(),lang=language();
 if(lang==='az')return date.getUTCDate()+' '+months[date.getUTCMonth()]+(showYear?' '+year:'');
 return new Intl.DateTimeFormat(lang==='en'?'en-GB':lang,{timeZone:'UTC',day:'numeric',month:'long',...(showYear?{year:'numeric'}:{})}).format(date);
}
const mounted=new WeakMap();
export function mountNetflixRegistry(host,api){
 if(!host)return;
 if(mounted.has(host)){void mounted.get(host)();return;}
 if(!document.getElementById('netflix-registry-css'))document.head.append(h('link',{id:'netflix-registry-css',rel:'stylesheet',href:'/netflix-registry-admin.css?v=fix2-1'}));
 let data={accounts:[],today:''},turn=0;
 const canRenew=!window.MirpanelTeam;
 const message=h('p',{class:'nrMessage',role:'status'}),summary=h('div',{class:'nrStats'}),list=h('div',{class:'nrList'});
 const search=h('input',{type:'search',autocomplete:'off',spellcheck:'false',placeholder:text('Gmail, müştəri ID və ya ad'),'aria-label':text('Axtarış'),oninput:render});
 const filter=h('select',{'aria-label':text('Filtr'),onchange:render},...[['all','Hamısı'],['expired','Bitənlər'],['free','Boş otağı olanlar']].map(([value,label])=>h('option',{value},text(label))));
 host.replaceChildren(h('section',{class:'netflixRegistry','data-team-no-translate':true,dir:language()==='ur'?'rtl':null},
  h('h3',{},text('Hesab reyestri')),
  canRenew?h('button',{class:'nrCopy',type:'button',onclick:stockHistoryDialog},'↻ Stok tarixinə görə yenilə'):null,
  canRenew?h('button',{class:'nrCopy',type:'button',onclick:decemberDialog},'↻ 5 hesabı düzəlt (10/13 dekabr)'):null,
  h('aside',{class:'nrNotice'},h('strong',{},text('🔄 Hesablar avtomatik yenilənir')),h('p',{},text('Netflix hesabını “Hazır hesab stoku”na əlavə edin. Bu Gmail siyahıda varsa, bitmə tarixi avtomatik bu gündən +30 gün olur.'))),
  summary,h('div',{class:'nrFilters'},search,filter),message,list));
 const copy=value=>window.MirpanelTeam?.role==='seller'?sellerCopy(value,{label:text('Kopyala'),copied:language()==='az'?'Kopyalandı':'Copied',failed:()=>{message.textContent=text('Kopyalama alınmadı.');}}):h('button',{class:'nrCopy',type:'button',onclick:async e=>{
  const button=e.currentTarget;
  try{await navigator.clipboard.writeText(value);button.textContent=text('Kopyalandı');}catch{message.textContent=text('Kopyalama alınmadı.');}
 }},text('Kopyala'));
 const fullDate=value=>dateValue(value)?value.split('-').reverse().join('.'):value==='infinity'?'Müddətsiz':'—';
 async function decemberDialog(){
  const dialog=h('dialog',{class:'nrRenewDialog nrStockHistory','aria-label':'5 hesabın önizləməsi'});
  const status=h('p',{role:'status'},'Önizləmə yüklənir…'), rows=h('div',{class:'nrHistoryRows'});
  const close=h('button',{type:'button',class:'btn',onclick:()=>dialog.close()},'Bağla');
  const confirm=h('button',{type:'submit',class:'btn primary',disabled:true},'Təsdiq et');
  const url=endpoint+'?decemberFix=1';let pending=false,reviewed=[];
  const form=h('form',{onsubmit:async e=>{
   e.preventDefault();if(confirm.disabled)return;
   pending=true;confirm.disabled=close.disabled=true;
   try{
    const r=await api(url,{method:'POST',body:JSON.stringify({confirm:true,reviewed})});
    dialog.close();await load();
    message.textContent=`✓ ${r.applied} hesab yeniləndi, ${r.already} artıq yenilənmişdi, ${r.missing} tapılmadı.`+(r.skipped?` ${r.skipped} hesabın daha yeni tarixi qorundu.`:'');
   }catch(e){status.textContent=e.message||'Düzəliş saxlanılmadı.';confirm.disabled=false;}
   finally{pending=false;close.disabled=false;}
  }},status,rows,h('div',{class:'nrHistoryActions'},close,confirm));
  dialog.append(form);dialog.addEventListener('cancel',e=>{if(pending)e.preventDefault();});dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
  try{
   const {proposals}=await api(url);if(!dialog.open)return;
   reviewed=proposals.filter(p=>p.status==='ready').map(({id,currentEndsOn})=>({id,currentEndsOn}));
   const tags={ready:'Yenilənəcək',missing:'tapılmadı',ambiguous:'Birdən çox uyğunluq',already:'artıq yenilənib',newer:'Daha yeni tarix var'};
   rows.append(h('table',{class:'nrRooms'},h('thead',{},h('tr',{},...['Login','Cari bitmə','Yenilənmə','Yeni bitmə','Vəziyyət'].map(s=>h('th',{scope:'col'},s)))),
    h('tbody',{},...proposals.map(p=>h('tr',{},...[p.login,fullDate(p.currentEndsOn),fullDate(p.renewedOn),fullDate(p.endsOn),tags[p.status]].map(v=>h('td',{},v)))))));
   status.textContent='Yalnız hesabın bitmə tarixi dəyişir.';confirm.disabled=!proposals.some(p=>p.status==='ready');
  }catch{if(dialog.open)status.textContent='Önizləmə yüklənmədi.';}
 }
 async function stockHistoryDialog(){
  if(document.querySelector('.nrStockHistory[open]'))return;
  const status=h('p',{role:'status'},'Stok tarixçəsi yoxlanılır…'),contents=h('div',{class:'nrHistoryRows'});
  const confirm=h('button',{class:'btn primary',type:'submit',disabled:true},'Təsdiqlə');
  const dialog=h('dialog',{class:'nrRenewDialog nrStockHistory','aria-label':'Stok tarixinə görə yenilə'});
  const close=h('button',{class:'btn',type:'button',onclick:()=>dialog.close()},'Bağla');
  const url=endpoint+'?stockHistory=1';let rows=[],pending=false;
  const sync=()=>{confirm.disabled=pending||!rows.some(r=>r.check.checked);};
  const form=h('form',{onsubmit:async e=>{
   e.preventDefault();if(confirm.disabled)return;
   const selected=rows.filter(r=>r.check.checked).map(({p:{id,stockOn,endsOn}})=>({id,stockOn,endsOn}));
   pending=true;close.disabled=true;sync();status.textContent='Saxlanılır…';
   try{const r=await api(url,{method:'POST',body:JSON.stringify({selected})});dialog.close();await load();message.textContent=r.applied+' hesab yeniləndi.'+(r.skipped?' '+r.skipped+' hesab dəyişdirilmədi.':'');}
   catch(e){status.textContent=e.message||'Yenilənmələr saxlanılmadı.';}
   finally{pending=false;close.disabled=false;sync();}
  }},h('h3',{},'Stok tarixinə görə yenilə'),status,contents,h('div',{class:'nrHistoryActions'},close,confirm));
  dialog.append(form);dialog.addEventListener('cancel',e=>{if(pending)e.preventDefault();});
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  try{
   const result=await api(url);if(!dialog.open)return;
   rows=(result.proposals||[]).map(p=>{const check=h('input',{type:'checkbox',checked:true,onchange:sync,'aria-label':p.localPart});return {p,check};});
   status.textContent=rows.length?'Yalnız Gmail hesabının bitmə tarixi yenilənir; müştərilərin abunə tarixi dəyişmir.':'Yenilənəcək hesab yoxdur';
   if(rows.length){
    const labels=['Seç','Hesab','Hazırkı bitmə','Son stok tarixi','Yeni bitmə','Otaq sayı'];
    const body=rows.map(({p,check})=>h('tr',{},h('td',{},check),h('th',{scope:'row'},p.localPart),
     ...[p.endsOn,p.stockOn,p.newEndsOn,String(p.rooms)].map(s=>h('td',{},s))));
    contents.append(h('table',{class:'nrRooms'},h('thead',{},h('tr',{},...labels.map(s=>h('th',{scope:'col'},s)))),h('tbody',{},...body)));
   }
   sync();
  }catch{if(dialog.open)status.textContent='Stok tarixçəsi yoxlanılmadı.';}
 }
 function renewalDialog(account){
  const date=h('input',{name:'renewedOn',type:'date',max:data.today,value:data.today,required:true});
  const error=h('p',{role:'alert'}),preview=h('p',{role:'status'}),save=h('button',{class:'btn primary',type:'submit'},'Yadda saxla');
  const dialog=h('dialog',{class:'nrRenewDialog','aria-label':'Yenilənmə tarixi'});
  const close=h('button',{class:'btn',type:'button',onclick:()=>dialog.close()},'Bağla');
  const validate=()=>{
   const selected=dateValue(date.value),future=date.value>data.today;
   error.textContent=future?'Yenilənmə tarixi bu gündən sonra ola bilməz. Bitmə tarixini sistem özü hesablayır.':selected?'':'Yenilənmə tarixini seçin.';
   preview.textContent='';
   if(selected&&!future){selected.setUTCDate(selected.getUTCDate()+30);preview.textContent='Bitmə tarixi: '+fullDate(selected.toISOString().slice(0,10))+' (30 gün)';}
   return !!selected&&!future;
  };
  date.addEventListener('input',validate);date.addEventListener('change',validate);validate();
  const form=h('form',{novalidate:true,onsubmit:async e=>{
   e.preventDefault();if(save.disabled||!validate())return;save.disabled=true;
   try{await api(endpoint,{method:'POST',body:JSON.stringify({id:account.id,renewedOn:date.value,expectedEndsOn:account.endsOn})});dialog.close();await load();}
   catch(e){error.textContent=e.message||'Yenilənmə saxlanılmadı.';}
   finally{save.disabled=false;}
  }},h('p',{},'Yalnız Gmail hesabının bitmə tarixi yenilənir; müştərilərin abunə tarixi dəyişmir.'),h('label',{},'Yenilənmə tarixi (hesabı yenilədiyiniz gün)',date),preview,error,h('div',{},close,save));
  dialog.append(form);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
 }
 function render(){
  const today=dateValue(data.today);
  const accounts=(data.accounts??[]).map(account=>({...account,end:dateValue(account.displayEndsOn||account.endsOn)})).map(a=>({...a,days:age(a.end,today)}))
   .sort((a,b)=>(a.end?.getTime()??Infinity)-(b.end?.getTime()??Infinity)||a.email.localeCompare(b.email));
  const free=a=>a.roomList?.filter(r=>r.sellable).length??0;
  summary.replaceChildren(...[
   ['Bitib',accounts.filter(a=>a.days!=null&&a.days<0).length,'expired'],
   ['3 gün içində bitir',accounts.filter(a=>a.days!=null&&a.days>=0&&a.days<=3).length,'soon'],
   ['Aktiv hesab',accounts.filter(a=>a.days>3).length,'active'],
   ['Boş otaq',accounts.reduce((n,a)=>n+free(a),0),'free']
  ].map(([label,count,state])=>h('section',{class:'nrStat','data-state':state},h('span',{},text(label)),h('strong',{},String(count)))));
  const query=search.value.trim().replace(/^#/,'').toLowerCase();
  const shown=accounts.filter(a=>(!query||[a.email,...(a.roomList??[]).flatMap(r=>[r.customerId,r.customerName])].some(v=>v!=null&&String(v).toLowerCase().includes(query)))&&
   (filter.value==='all'||filter.value==='expired'&&a.days!=null&&a.days<0||filter.value==='free'&&free(a)>0));
  list.replaceChildren(...shown.map(a=>{
   const state=a.days==null?'unknown':a.days<0?'expired':a.days<=3?'soon':'active';
   const observation=a.lastRenewal;
   const status=text(state==='unknown'?'Tarix məlum deyil':state==='expired'?'Bitib · {date}':a.days===0?'Bu gün bitir':'{days} gün qalıb · {date}',{days:a.days,date:dateLabel(a.end,today)});
   const renewal=observation?h('small',{class:'nrRenewal'},['owner_manual_backfill','stock_history_backfill'].includes(observation.source)?
    text(observation.source==='stock_history_backfill'?'Son yenilənmə: {date} · Admin (stok tarixçəsi)':'Son yenilənmə: {date} · Admin (əl ilə)',{date:dateLabel(dateValue(observation.renewedOn),today)}):
    text('Son yenilənmə: {date} · {actor} (stokdan)',{date:dateLabel(dateValue(observation.renewedOn),today),actor:observation.actorRole==='owner'?text('Admin'):observation.actorLabel})):null;
   return h('article',{class:'nrAccount','data-state':state},
    h('header',{class:'nrAccountHeader'},h('div',{class:'nrCredentials'},h('div',{},h('strong',{'data-i18n-skip':true},a.email),copy(a.email)),h('div',{},h('code',{'data-i18n-skip':true},a.password||'—'),a.password?copy(a.password):null)),
     h('div',{class:'nrDates'},h('span',{class:'nrBadge'},status),renewal,canRenew?h('button',{class:'nrCopy',type:'button',onclick:()=>renewalDialog(a)},'↻ Yenilənib (tarix)'):null)),
    h('table',{class:'nrRooms'},h('thead',{},h('tr',{},...['Müştəri ID','Otaq','PIN','Müştəri adı'].map((key,i)=>h('th',{scope:'col',class:i===0?'nrCustomerId':''},text(key))))),
     h('tbody',{},...(a.roomList??[]).map(r=>h('tr',{},h('td',{class:'nrCustomerId','data-i18n-skip':true},r.customerId||'—'),h('td',{'data-i18n-skip':true},r.name),
      h('td',{},h('code',{class:'nrPin','data-i18n-skip':true},r.pin||'—')),h('td',{},r.customerName?h('span',{'data-i18n-skip':true},r.customerName):(r.sellable?h('span',{class:'nrFree'},text('Boş — satışda')):text('Satışda deyil'))))))));
  }));
  if(!shown.length)list.append(h('p',{class:'nrMessage'},text('Hesab tapılmadı.')));
 }
 async function load(){
  const revision=++turn;
  try{
   const d=await api(endpoint);
   if(revision!==turn||!host.isConnected)return;
   data=d;message.textContent='';render();
  }catch{if(revision===turn)message.textContent=text('Hesab reyestri yüklənmədi. Yenidən cəhd edin.');}
 }
 if(window.MirpanelTeam)document.addEventListener('mirpanel:team-language',()=>{
  if(!host.isConnected)return;
  const previous=filter.value,query=search.value;
  mounted.delete(host);mountNetflixRegistry(host,api);
  const searchNew=host.querySelector('input[type=search]'),filterNew=host.querySelector('select');
  if(searchNew&&filterNew){searchNew.value=query;filterNew.value=previous;}
 },{once:true});
 mounted.set(host,load);void load();
}
import {sellerCopy} from './team-seller-finance.js?v=br-1a';
