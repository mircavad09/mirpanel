// Admin-only pricing preview. No fees, orders or accounting records are written.
(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.MirpanelPackageProfit=value;})(typeof window!=='undefined'?window:globalThis,()=>{
 function parse(value){
  if(value==null||typeof value==='string'&&value.trim()==='')return {state:'empty',cents:null,decimal:null,input:''};
  if(!['number','string'].includes(typeof value)||typeof value==='number'&&(!Number.isFinite(value)||value<0))return {state:'invalid',cents:null,decimal:null,input:typeof value==='string'?value:'',error:'Maya formatı yanlışdır — mənfi olmayan, ən çox iki onluq rəqəmli məbləğ olmalıdır.'};
  const s=typeof value==='number'?value.toString():value.trim().replace(',','.');
  if(!/^\d+(?:\.\d{1,2})?$/.test(s))return {state:'invalid',cents:null,decimal:null,input:typeof value==='string'?value:'',error:'Maya formatı yanlışdır — mənfi olmayan, ən çox iki onluq rəqəmli məbləğ olmalıdır.'};
  const [w,f='']=s.split('.'),n=Number(w)*100+Number(f.padEnd(2,'0'));
  if(!Number.isSafeInteger(n)||n>999999999)return {state:'invalid',cents:null,decimal:null,input:typeof value==='string'?value:'',error:'Maya məbləği icazə verilən həddi aşır.'};
  const decimal=Math.floor(n/100)+'.'+String(n%100).padStart(2,'0');return {state:'valid',cents:n,decimal,input:decimal};
 }
 const cents=value=>parse(value).cents;
 const money=n=>n===null?'—':(n<0?'−':'')+Math.floor(Math.abs(n)/100).toLocaleString('en-US').replaceAll(',',' ')+','+String(Math.abs(n)%100).padStart(2,'0')+' ₼';
 function calculate(sale,cost){const saleCents=cents(sale),costCents=cents(cost),feeCents=saleCents===null?null:Number((BigInt(saleCents)*300n+5000n)/10000n);return {saleCents,costCents,feeCents,profitCents:saleCents===null||costCents===null?null:saleCents-costCents-feeCents};}
 function paint(panel,sale,cost,{estimated=false,draft=false}={}){const m=calculate(sale,cost);panel.replaceChildren();const part=(label,value,cls)=>{const n=document.createElement('div');if(cls)n.className=cls;const caption=document.createElement('span'),strong=document.createElement('strong');caption.textContent=label;strong.textContent=value;n.append(caption,strong);panel.append(n);};
 part(estimated?'Maya (təxmini):':'Maya:',money(m.costCents));part('Onlayn ödəniş komissiyası — 3%:',m.saleCents===null?'satış qiymətinin 3%-i':money(m.feeCents));part(estimated?'Təxmini xalis qazanc:':'Xalis qazanc:',m.saleCents===null?'satış qiyməti daxil edilməyib':money(m.profitCents),m.profitCents===null?'':m.profitCents<0?'loss':m.profitCents>0?'gain':'neutral');
 const note=document.createElement('small');note.textContent=parse(cost).state==='invalid'?parse(cost).error+' Qazanc hesablanmır.':m.costCents===null?'Maya məlum deyil — qazanc hesablanmır':m.saleCents===null?'Etibarlı cari satış qiyməti daxil edin.':(draft?'Saxlanmamış maya ilə önizləmə. ':'')+'3% onlayn ödəniş önizləməsidir; ayrıca vergi və ya əlavə tutulma deyil.';panel.append(note);return m;
 }
 return {parse,cents,money,calculate,paint};
});
