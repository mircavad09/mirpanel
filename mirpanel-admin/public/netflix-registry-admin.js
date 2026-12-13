// "Netflix hesabları": Gmail registry, daily expiries and "Sıfırla və satışa çıxar".
// The table (owner only) shows every room with PIN and the Gmail password in plain text.
import {parseNetflixStockText} from './netflix-stock-paste.js?v=netflix-paste-1';
import {mountSheetImport} from './netflix-sheet-import-admin.js?v=sheet-import-1';
const endpoint='/api/admin/payment-ready-stock';
const h=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')n.className=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(v!==false&&v!=null)n.setAttribute(k,v===true?'':v);}n.append(...kids.flat().filter(x=>x!=null&&x!==false));return n;};
const fmt=d=>d?d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4):'';
const statusLabel={active:'Aktiv',today:'Bu gün bitir',expired:'Bitib'};
// Never show raw database errors (e.g. lock timeouts) to the admin.
const safeError=(e,fallback)=>{const m=String(e?.message||'');return !m||/lock timeout|statement|relation|column|syntax|violat|deadlock|55P03/i.test(m)?fallback:m;};
const addDays=(d,n)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};

export function mountNetflixRegistry(host,api){
 if(!host)return;
 let data={accounts:[],today:''},filter='all';
 const call=body=>api(endpoint,{method:'POST',body:JSON.stringify({netflixRegistry:body})});
 mountSheetImport(host,api,()=>load());
 const message=h('p',{class:'muted',role:'status'});
 const summary=h('div',{class:'formGrid'});
 const search=h('input',{type:'search',placeholder:'Gmail, müştəri ID və ya ad','aria-label':'Axtarış',oninput:()=>render()});
 const select=h('select',{'aria-label':'Filtr',onchange:e=>{filter=e.target.value;render();}},
  ...[['all','Hamısı'],['today','Bu gün bitənlər'],['week','Bu həftə bitənlər'],['full','Tam satılıb'],['free','Boş otağı var']].map(([v,t])=>h('option',{value:v},t)));
 const table=h('table',{class:'cmsTable netflix-registry-table'});
 if(!document.querySelector('style[data-nr-css]'))document.head.append(h('style',{'data-nr-css':''},'.netflix-registry-table tr.nrHead td{background:#1b1e21;color:#e8eaed;padding:4px 8px;height:24px;line-height:24px;border:0}.nrHeadRow{display:flex;align-items:center;justify-content:space-between;gap:8px}.nrHeadRow strong{color:#e8eaed;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nrHeadRow .nrReset{font-size:12px;padding:2px 8px;line-height:16px;min-height:0;height:auto;flex:none}.netflix-registry-table .nrFree{color:#11804a;font-weight:600}.nrCopy{border:0;background:none;cursor:pointer;font-size:13px;margin-left:4px;color:#5b6475}'));
 const bulk=h('textarea',{rows:5,spellcheck:'false',autocomplete:'off',placeholder:'Hər sətirdə bir hesab, məsələn:\ngmail@gmail.com, Şifrə123, 31.12.2026'});
 const one={email:h('input',{type:'email',autocomplete:'off',placeholder:'Gmail'}),password:h('input',{type:'text',autocomplete:'off',placeholder:'Şifrə'}),date:h('input',{type:'date'})};
 const save=async body=>{message.textContent='Saxlanılır…';try{const r=await call({action:'save',...body});
  message.textContent=`${r.added} hesab əlavə olundu, ${r.updated} yeniləndi`+(r.errors.length?'. Səhv sətirlər: '+r.errors.map(e=>e.line+'-ci sətir ('+e.reason+')').join('; '):'');
  if(!r.errors.length)bulk.value='';await load();}catch(e){message.textContent=safeError(e,'Saxlanmadı. Bir az sonra yenidən cəhd edin.');}};
 host.replaceChildren(
  h('section',{class:'panel'},h('h3',{},'Hesab reyestri'),summary,
   h('div',{class:'formGrid'},
    h('label',{class:'wide'},'Toplu əlavə',bulk),
    h('div',{},h('button',{class:'btn primary',type:'button',onclick:()=>save({text:bulk.value})},'Hamısını əlavə et')),
    h('label',{},'Gmail',one.email),h('label',{},'Şifrə',one.password),h('label',{},'Bitmə tarixi',one.date),
    h('div',{},h('button',{class:'btn',type:'button',onclick:()=>{const [y,m,d]=one.date.value.split('-');save({text:[one.email.value,one.password.value,d&&d+'.'+m+'.'+y].join(', ')});}},'Əlavə et')),
    h('label',{},'Axtarış',search),h('label',{},'Filtr',select)),
   message,table));
 const months='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
 const day=d=>/^\d{4}-\d{2}-\d{2}/.test(d||'')?Number(d.slice(8,10))+' '+months[Number(d.slice(5,7))-1]:'—';
 function visible(){
  const q=search.value.trim().toLowerCase(),weekEnd=addDays(data.today,6);
  return data.accounts.filter(a=>(!q||a.email.toLowerCase().includes(q)||(a.roomList||[]).some(r=>[r.customerId,r.customerName].some(v=>v&&String(v).toLowerCase().includes(q))))&&(filter==='all'||filter==='today'&&a.endsOn===data.today||
   filter==='week'&&a.endsOn>=data.today&&a.endsOn<=weekEnd||filter==='full'&&a.rooms>0&&a.sold>=a.rooms||filter==='free'&&a.sold<a.rooms)).sort((x,y)=>String(x.endsOn).localeCompare(String(y.endsOn))||x.email.localeCompare(y.email));
 }
 const COLS=['Müştəri ID','Otaq və PIN','Gmail','Şifrə','Bitmə tarixi','Müştəri adı'];
 function render(){
  summary.replaceChildren(h('div',{class:'cmsListItem compact'},h('strong',{},'Bu gün bitənlər ('+data.endingToday+')')),
   h('div',{class:'cmsListItem compact'},h('strong',{},'Sabah bitənlər ('+data.endingTomorrow+')')));
  const list=visible(),body=[];
  list.forEach(a=>{
   body.push(h('tr',{class:'nrHead','data-account':a.id},h('td',{colspan:6},h('div',{class:'nrHeadRow'},h('strong',{},a.email),h('button',{class:'btn small nrReset',type:'button',onclick:()=>openReset(a)},'Sıfırla və satışa çıxar')))));
   for(const r of a.roomList||[])body.push(h('tr',{'data-room':r.id},h('td',{},r.customerId||'—'),h('td',{},r.name+(r.pin?' · '+r.pin:'')),h('td',{},a.email),
    h('td',{},h('code',{},a.password||'—'),a.password?h('button',{class:'nrCopy',type:'button',title:'Kopyala','aria-label':'Kopyala',onclick:async e=>{try{await navigator.clipboard.writeText(a.password);e.currentTarget.textContent='✓';}catch{}}},'⧉'):null),
    h('td',{},day(a.displayEndsOn||a.endsOn)),r.customerName?h('td',{},r.customerName):h('td',{class:'nrFree'},'Boş')));
  });
  table.replaceChildren(h('thead',{},h('tr',{},...COLS.map(t=>h('th',{},t)))),h('tbody',{},body.length?body:h('tr',{},h('td',{colspan:6},'Hesab tapılmadı.'))));
 }
 function openReset(a){
  const password=h('input',{type:'text',autocomplete:'off',required:true});
  const rooms=h('textarea',{rows:6,spellcheck:'false',placeholder:'1 1234\n2 5678\n3 9012\n4 3456\n5 7890'});
  const ends=h('input',{type:'date',value:addDays(data.today,30)});
  const out=h('p',{class:'muted',role:'status'});
  const dialog=h('dialog',{class:'netflix-registry-dialog'},h('form',{method:'dialog',onsubmit:async e=>{e.preventDefault();
    // Reuse the stock paste parser: "email, password" header + five "N PIN" lines.
    const parsed=parseNetflixStockText(a.email+', '+(password.value||'-')+'\n'+rooms.value);
    if(parsed.errors.length){out.textContent=parsed.errors.map(x=>x.message).join(' ');return;}
    const list=parsed.accounts[0].rooms;if(list.length!==5){out.textContent='5 otaq yazın.';return;}
    out.textContent='Saxlanılır…';
    try{const r=await call({action:'reset',id:a.id,password:password.value,rooms:list,endsOn:ends.value});message.textContent=r.message;dialog.close();dialog.remove();await load();}
    catch(err){out.textContent=safeError(err,'Sıfırlanmadı. Bir az sonra yenidən cəhd edin.');}}},
   h('h3',{},'Sıfırla və satışa çıxar'),h('p',{},a.email),
   h('label',{},'Yeni şifrə',password),h('label',{},'5 otaq (ad PIN)',rooms),h('label',{},'Yeni bitmə tarixi',ends),out,
   h('div',{},h('button',{class:'btn primary',type:'submit'},'Təsdiqlə'),' ',h('button',{class:'btn',type:'button',onclick:()=>{dialog.close();dialog.remove();}},'Ləğv et'))));
  document.body.append(dialog);dialog.showModal();
 }
 async function load(){try{data=await api(endpoint+'/netflix-table').then(x=>x.registry||{preparing:true}).catch(e=>{if(e.status===403)throw Object.assign(Error('Bu cədvəl yalnız sahibə açıqdır.'),{status:403});return call({action:'list'});});if(data.preparing){message.textContent='Hazırlanır… bir az sonra yenidən açın.';render();setTimeout(()=>{if(host.isConnected)void load();},30000);return;}message.textContent='';render();}catch(e){message.textContent=safeError(e,'Hazırlanır… bir az sonra yenidən açın.');setTimeout(()=>{if(host.isConnected)void load();},30000);}}
 load();
}
