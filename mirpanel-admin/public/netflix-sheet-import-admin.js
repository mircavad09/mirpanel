// "Sheets-dən idxal et": preview (no writes) -> admin picks the date column -> one-transaction import.
const endpoint='/api/admin/payment-ready-stock';
const h=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')n.className=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(v!==false&&v!=null)n.setAttribute(k,v===true?'':v);}n.append(...kids.flat().filter(x=>x!=null&&x!==false));return n;};
const fmt=d=>d?d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4):'—';
const safe=(e,fallback)=>{const m=String(e?.message||'');return !m||/lock timeout|statement|relation|column|syntax|violat|deadlock|55P03/i.test(m)?fallback:m;};

export function mountSheetImport(host,api,reload){
 const call=body=>api(endpoint,{method:'POST',body:JSON.stringify({netflixSheetImport:body})});
 const out=h('div',{role:'status'});
 const open=async()=>{
  out.replaceChildren(h('p',{class:'muted'},'Cədvəl oxunur…'));
  let p;try{p=await call({action:'preview'});}catch(e){out.replaceChildren(h('p',{class:'muted'},safe(e,'Cədvəl oxunmadı. Bir az sonra yenidən cəhd edin.')));return;}
  const pick=name=>h('label',{},h('input',{type:'radio',name:'sheetDateSource',value:name}),' ',name==='E'?'E — "Bitmə tarixi"':'F — "Ödənilmiş müddətin sonu"');
  const status=h('p',{class:'muted'});
  const confirm=h('button',{class:'btn primary',type:'button',onclick:async()=>{
   const source=out.querySelector('input[name="sheetDateSource"]:checked')?.value;
   if(!source){status.textContent='Bitmə tarixinin hansı sütundan götürüləcəyini seçin.';return;}
   confirm.disabled=true;status.textContent='İdxal olunur…';
   try{const r=await call({action:'import',source,fingerprint:p.fingerprint});
    out.replaceChildren(h('p',{},r.message),r.problems.length?h('ul',{},...r.problems.map(x=>h('li',{},x.line+'-ci sətir: '+x.reason))):null);reload?.();}
   catch(e){confirm.disabled=false;status.textContent=safe(e,'İdxal olunmadı. Bir az sonra yenidən cəhd edin.');}
  }},'Təsdiqlə və idxal et');
  out.replaceChildren(
   h('p',{},`${p.gmails} Gmail · ${p.rooms} otaq · ${p.sold} satılmış · ${p.free} boş · ${p.problems.length} problemli sətir`),
   p.problems.length?h('ul',{},...p.problems.map(x=>h('li',{},x.line+'-ci sətir: '+x.reason))):null,
   h('fieldset',{},h('legend',{},'Gmail bitmə tarixi hansı sütundan götürülsün?'),pick('E'),' ',pick('F')),
   h('table',{class:'cmsTable'},h('thead',{},h('tr',{},h('th',{},'Gmail'),h('th',{},'Otaq'),h('th',{},'E: Bitmə tarixi'),h('th',{},'F: Ödənilmiş müddətin sonu'))),
    h('tbody',{},...p.accounts.map(a=>h('tr',{},h('td',{},a.email),h('td',{},a.sold+'/'+a.rooms),h('td',{},fmt(a.dateE)),h('td',{},fmt(a.dateF)))))),
   h('div',{},confirm,' ',h('button',{class:'btn',type:'button',onclick:()=>out.replaceChildren()},'Ləğv et')),status);
 };
 const section=h('section',{class:'panel netflix-sheet-import'},h('h3',{},'Sheets-dən idxal'),
  h('p',{class:'muted'},'"Netflix Şəxsi — Otaq stoku" vərəqi əvvəlcə önizlənir; bazaya yalnız təsdiqdən sonra yazılır.'),
  h('button',{class:'btn',type:'button',onclick:open},'Sheets-dən idxal et'),out);
 queueMicrotask(()=>host.append(section));
}
