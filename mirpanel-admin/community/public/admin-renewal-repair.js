const path='/api/admin/community/renewals/repair';
const issueText={
 a:['Bitib, amma Hazırlanır görünür','Bitdi statusu veriləcək'],
 b:['Ödənilib, köhnə bitib, hesab verilməyib','Uyğun stok varsa avtomatik təhvil veriləcək; yoxdursa Gözləyən-də qalacaq'],
 c:['Vaxtı bitməyib, səhvən Gözləyən-də','Yenilənənlər-ə köçəcək']
};
const states={
 paid_waiting:'Yenilənənlər-ə köçürüldü',
 delivered:'təhvil verildi',
 awaiting_delivery:'Gözləyən-də qaldı — təhvil gözlənilir',
 display_only:'Bitdi statusu göstərilir — qeyd dəyişdirilmədi',
 unverified:'xəta: yeniləmə əlaqəsi təsdiqlənmədi'
};
const baku=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'2-digit',month:'2-digit',year:'numeric'});
function dateLabel(value){
 if(/^\d{4}-\d{2}-\d{2}$/.test(value||''))return value.split('-').reverse().join('.');
 const time=Date.parse(value);
 return Number.isFinite(time)?baku.format(time).replaceAll('/','.'):'—';
}
const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
const action=text=>{const node=el('button',text);node.type='button';node.className='btn';return node;};
const message=(error,fallback)=>String(error?.message||fallback).slice(0,160);

export function createRenewalRepair(anchor,{api,onApplied}){
 const region=el('div'),section=el('section'),summary=el('div'),resultList=el('ul'),status=el('p');
 region.id='adminRenewalRepair';region.hidden=true;section.className='paymentScheduledRenewals renewalRepairBlock';section.hidden=true;
 summary.className='paymentScheduledRenewals renewalRepairResults';summary.hidden=true;
 summary.setAttribute('aria-live','polite');status.setAttribute('role','status');
 const title=el('h3'),description=el('p','Bu sifarişlər köhnə qaydada yaranıb. Düzəlt basanda düzgün bölməyə köçürüləcək, stok varsa avtomatik təhvil veriləcək.');
 const list=el('ul');list.className='renewalRepairRows';
 const submit=action('Seçilənləri düzəlt');submit.classList.add('primary');
 const dialog=el('dialog'),question=el('p'),cancel=action('Ləğv et'),confirm=action('Düzəlt');
 dialog.className='renewalRepairDialog';question.id='renewalRepairQuestion';dialog.setAttribute('aria-labelledby',question.id);
 const controls=el('div');controls.append(cancel,confirm);dialog.append(question,controls);
 section.append(title,description,list,submit,dialog);summary.append(status,resultList);
 region.append(section,summary);anchor.before(region);
 let rows=[],deselected=new Set(),loading,busy=false,selection=[];
 const codes=()=>rows.map(row=>row.code).filter(code=>!deselected.has(code));
 const state=()=>{
  const count=codes().length;
  submit.disabled=busy||count<1||count>50;
  submit.textContent=busy?'Düzəldilir…':'Seçilənləri düzəlt';
  submit.title=count>50?'Bir dəfəyə ən çox 50 sifariş seçin.':'';
  list.querySelectorAll('input').forEach(input=>{input.disabled=busy;});
 };
 function render(){
  title.textContent='İlişmiş köhnə yeniləmələr · '+rows.length;
  section.hidden=!rows.length;
  list.replaceChildren(...rows.map(row=>{
   const entry=el('li'),label=el('label'),input=el('input'),code=el('strong','№ '+row.code);
   input.type='checkbox';input.checked=!deselected.has(row.code);
   input.onchange=()=>{if(input.checked)deselected.delete(row.code);else deselected.add(row.code);state();};
   label.append(input,code);entry.append(label,el('span',row.product||'—'),el('span',row.plan||'—'),
    el('time',dateLabel(row.date)),el('span',issueText[row.issue][0]),el('span',issueText[row.issue][1]));
   return entry;
  }));
  state();
 }
 function notice(text,results=[]){
  status.textContent=text;resultList.replaceChildren(...results.map(line=>el('li',line)));
  summary.hidden=!text&&!results.length;
 }
 function refresh(){
  if(loading)return loading;
  loading=(async()=>{
   try{
    const data=await api(path);
    if(!Array.isArray(data?.rows))throw Error('Gözlənilməyən cavab.');
    rows=data.rows.filter(r=>Object.hasOwn(issueText,r.issue)&&typeof r.code==='string'&&/^[A-Za-z0-9-]{1,40}$/.test(r.code));
    deselected=new Set([...deselected].filter(code=>rows.some(row=>row.code===code)));
    render();
    return true;
   }catch(error){
    status.textContent='Təmir siyahısı yenilənmədi: '+message(error,'Yenidən cəhd edin.');
    summary.hidden=false;
    return false;
   }
  })().finally(()=>{loading=null;});
  return loading;
 }
 submit.onclick=()=>{
  if(busy||submit.disabled||dialog.open)return;
  selection=codes();
  question.textContent=selection.length+' sifariş düzəldiləcək. Davam edilsin?';
  dialog.showModal();
 };
 cancel.onclick=()=>dialog.close();
 confirm.onclick=async()=>{
  if(busy||!dialog.open)return;
  const orderCodes=selection;
  busy=true;confirm.disabled=true;dialog.close();state();notice('');
  try{
   const response=await api(path,{method:'POST',body:JSON.stringify({apply:true,orderCodes})});
   if(!Array.isArray(response?.results))throw Error('Təmirin nəticəsi təsdiqlənmədi.');
   const byCode=new Map(response.results.map(r=>[r.code,r]));
   const results=(outOfStock=new Set())=>orderCodes.map(code=>{
    const item=byCode.get(code);
    if(item?.state==='awaiting_delivery'&&outOfStock.has(code))return '№ '+code+' — stok yoxdur, Gözləyən-də qaldı';
    return '№ '+code+' — '+(item?(Object.hasOwn(states,item.state)?states[item.state]:'xəta: '+message(item,'Nəticə məlum deyil.')):'artıq təmir siyahısında deyil');
   });
   notice('Təmir nəticəsi',results());
   // The repair response gives a state, not the reason. Verify the reason
   // against the existing delivery list without guessing for other orders.
   if(response.results.some(item=>item.state==='awaiting_delivery')){
    try{
     const delivery=await api('/api/admin/community/renewals?filter=delivery');
     const outOfStock=new Set((delivery.rows||[]).filter(r=>r.reason==='Yeniləmə · stok yoxdur').map(r=>String(r.orderCode)));
     notice('Təmir nəticəsi',results(outOfStock));
    }catch{/* Keep the confirmed, more general result. */}
   }
   await refresh();
   try{await onApplied();}catch{status.textContent='Təmir nəticəsi — sifariş siyahısı yenilənmədi. «Yenilə» düyməsini basın.';}
  }catch(error){notice('Təmir tamamlanmadı: '+message(error,'Yenidən cəhd edin.'));}
  finally{busy=false;confirm.disabled=false;state();}
 };
 return {refresh,show(visible){region.hidden=!visible;if(!visible&&dialog.open)dialog.close();},isBusy:()=>busy};
}
