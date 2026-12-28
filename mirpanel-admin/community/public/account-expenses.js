import {node,glyph,button,linkTo,pictureNode,watchPictures,sectionHead,emptyCard,money,when,months} from './account-kit.js?v=pf-1';
const short=['Yan','Fev','Mar','Apr','May','İyn','İyl','Avq','Sen','Okt','Noy','Dek'];
const monthIndex=key=>Number(key.slice(5,7))-1,monthName=key=>{const name=months[monthIndex(key)];return name[0].toLocaleUpperCase('az')+name.slice(1);};
const percent=value=>value>0&&value<1?'<1%':Math.round(value)+'%';
export function mountExpenses({content,head,api,validate,ui={},onUnauthorized,readOnly=false}){
 let run=0,data,selected=ui.expenseMonth;
 const life=new AbortController(),body=node('div',{class:'mpa-list expense-body'}),root=node('div',{class:'mpa-list expense-report'},head?.()||sectionHead('bar','Xərclərim','Nəyə nə qədər xərcləmisiniz'),body);
 content.replaceChildren(root);watchPictures(body,life.signal);
 const metric=(title,value)=>node('div',{class:'mpa-c ex-metric'},node('span',{class:'mpa-m'},title),node('b',{},value));
 const metrics=d=>node('div',{class:'mpa-gd ex-metrics'},metric('Ümumi xərc',d?money(d.totalCents):'—'),metric('Sifariş sayı',d?String(d.orderCount):'—'),metric('Orta sifariş',d?money(d.averageCents):'—'),metric('Bu ay',d?money(d.monthCents):'—'));
 function savings(s){
  const rows=[];
  if(s.discountCents!==null)rows.push(node('div',{class:'mpa-line'},node('span',{},'Endirimlərdən qənaət'),node('b',{},money(s.discountCents))));
  rows.push(node('div',{class:'mpa-line'},node('span',{},'Ödəmədiyiniz bank haqqı'),s.bankFeeCents>0?node('b',{},(s.feeEstimated?'təxminən ':'')+money(s.bankFeeCents)):node('b',{class:'mpa-green'},'MirPanel ödəyir')));
  return node('section',{class:'mpa-c mpa-p mpa-qn ex-savings'},node('div',{class:'mpa-hd'},node('span',{class:'mpa-q g'},glyph('pig',21)),node('div',{},node('span',{class:'mpa-m'},'MirPanel-də qənaətiniz'),s.totalCents>0?node('b',{class:'mpa-green ex-saving-total'},money(s.totalCents)):null)),
   node('div',{class:'mpa-qr'},rows),node('p',{class:'mpa-m'},'Bir çox saytda kartla ödəyəndə üstünə 2%-ə yaxın bank haqqı əlavə olunur. MirPanel.com onu özü ödəyir.'));
 }
 function monthList(m){
  const orders=data.orders.filter(o=>o.month===m.key);
  return [node('div',{class:'mpa-t'},node('h2',{},monthName(m.key)),node('b',{class:'mpa-strong'},money(m.cents))),...(orders.length?orders.map(o=>{
   const lines=o.lines||[],back=lines.some(x=>x.refundedCents>0);
   const row=node('a',{class:'mpa-r ex-order',href:o.url,'aria-label':'Sifariş № '+o.code+' · '+money(o.cents)},pictureNode(lines.find(x=>x.image)?.image),node('div',{class:'mpa-x'},node('b',{},lines.map(x=>x.title+(x.quantity>1?' × '+x.quantity:'')).join(', ')||'Sifariş № '+o.code),node('span',{class:'mpa-m'},when(o.date)+(back?' · Qismən qaytarılıb':''))),node('b',{class:'mpa-strong mpa-nw'},money(o.cents)),node('span',{class:'mpa-m'},glyph('rt',17)));
   return row;
  }):[node('p',{class:'mpa-m ex-empty-month'},'Bu ayda alış yoxdur.')])];
 }
 function draw(){
  const d=data,max=Math.max(1,...d.months.map(m=>m.cents)),list=node('section',{class:'mpa-c mpa-p ex-month','aria-live':'polite'}),bars=node('div',{class:'mpa-ch ex-chart',role:'group','aria-label':'Son 12 ayın xərcləri'});
  const choose=m=>{selected=ui.expenseMonth=m.key;for(const b of bars.children)b.setAttribute('aria-pressed',String(b.dataset.month===selected));list.replaceChildren(...monthList(m));};
  for(const m of d.months){
   const b=button('',()=>choose(m),'mpa-bar ex-bar'),column=node('i');column.style.height=Math.round(m.cents/max*110)+'px';
   b.dataset.month=m.key;b.setAttribute('aria-label',monthName(m.key)+': '+money(m.cents));b.title=monthName(m.key)+' '+m.key.slice(0,4)+' · '+money(m.cents);
   b.append(node('u',{},m.cents?money(m.cents).replace(' ₼',''):''),column,short[monthIndex(m.key)]);bars.append(b);
  }
  const categories=node('section',{class:'mpa-c mpa-p ex-categories'},node('div',{class:'mpa-t'},node('h2',{},'Nəyə xərcləmisiniz')),d.categories.length?d.categories.map(c=>{
   const fill=node('i');fill.style.width=c.percent+'%';
   return node('div',{class:'mpa-cat ex-category'},node('div',{class:'mpa-line'},node('span',{},c.name),node('b',{},money(c.cents)+' ',node('span',{class:'mpa-m'},'· '+percent(c.percent)))),node('div',{class:'mpa-pb'},fill));
  }):node('p',{class:'mpa-m'},'Hələ alışınız yoxdur.'));
  const top=node('section',{class:'mpa-c mpa-p ex-top'},node('div',{class:'mpa-t'},node('h2',{},'Ən çox aldıqlarınız')),d.topProducts.length?d.topProducts.slice(0,10).map(p=>{
   const buy=p.buyUrl&&!readOnly?linkTo('Yenidən al',p.buyUrl,'mpa-b ex-buy'):null;buy?.setAttribute('data-buy-again','');
   return node('div',{class:'mpa-r ex-frequent'},pictureNode(p.image),node('div',{class:'mpa-x'},node('b',{},p.title),node('span',{class:'mpa-m'},[p.plan,p.count+' alış',money(p.cents)].filter(Boolean).join(' · '))),buy);
  }):node('p',{class:'mpa-m'},'Hələ alışınız yoxdur.'));
  body.replaceChildren(metrics(d),savings(d.savings),node('section',{class:'mpa-c mpa-p'},node('div',{class:'mpa-t'},node('h2',{},'Son 12 ay'),node('span',{class:'mpa-m'},'Aya basın · ₼')),bars),node('div',{class:'mpa-two'},list,node('div',{class:'mpa-list'},categories,top)),node('p',{class:'mpa-m ex-basis'},'Qaytarılan məbləğlər çıxılıb, balans artırma xərc sayılmır.'));
  choose(d.months.find(m=>m.key===selected)||d.months.at(-1));
 }
 async function load(){
  const turn=++run;body.replaceChildren(metrics(null),node('div',{class:'mpa-c ex-wait','aria-busy':'true','aria-label':'Xərclər yüklənir'}),node('div',{class:'mpa-c ex-wait'}));
  try{const d=await api('/api/community/expenses');if(life.signal.aborted||turn!==run)return;validate?.(d);data=d;draw();}
  catch(e){if(life.signal.aborted||turn!==run)return;if(e.status===401){onUnauthorized?.();return;}body.replaceChildren(emptyCard('Xərclər yüklənmədi.',button('Yenidən cəhd et',()=>void load())));}
 }
 void load();return()=>{life.abort();run++;root.remove();};
}
