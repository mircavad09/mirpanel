// Extra "İdarə paneli" cards, recent orders and the 7-day sales chart.
// Uses the existing dashboard card classes; data comes from /api/admin/community/dashboard.
const node=(tag,attrs={},...children)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs))if(v!=null)e.setAttribute(k,v);e.append(...children.filter(c=>c!=null));return e;};
const money=cents=>(Number(cents||0)/100).toLocaleString('az-AZ',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₼';
const missing='Məlumat alınmadı';
function change(now,before){
 if(!before)return now?'↑ yeni':'—';
 const pct=Math.round((now-before)/before*100);
 return (pct>=0?'↑ ':'↓ ')+Math.abs(pct)+'% dünənlə';
}
function card(key,value,label,{note,action}={}){
 const tag=action?'button':'article';
 const e=node(tag,{class:'stat dashboardCard','data-dashboard-card':key,...(action?{type:'button'}:{}),'data-state':value===missing?'failed':''},node('strong',{},String(value)),node('span',{},label),note?node('small',{},note):null);
 if(action)e.addEventListener('click',action);
 return e;
}
function chart(week){
 const max=Math.max(1,...week.map(d=>d.cents)),w=44,gap=12,h=120,svgNS='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(svgNS,'svg');
 svg.setAttribute('viewBox',`0 0 ${week.length*(w+gap)} ${h+36}`);svg.setAttribute('role','img');svg.setAttribute('aria-label','Son 7 günün satışı');svg.style.cssText='width:100%;max-width:560px;height:auto';
 week.forEach((d,i)=>{
  const bh=Math.round(d.cents/max*h),x=i*(w+gap);
  const rect=document.createElementNS(svgNS,'rect');Object.entries({x,y:h-bh,width:w,height:Math.max(bh,1),rx:4,fill:'#ffcf33'}).forEach(([k,v])=>rect.setAttribute(k,v));
  const title=document.createElementNS(svgNS,'title');title.textContent=`${d.day}: ${d.orders} sifariş · ${money(d.cents)}`;rect.append(title);
  const label=document.createElementNS(svgNS,'text');Object.entries({x:x+w/2,y:h+16,'text-anchor':'middle','font-size':11,fill:'currentColor'}).forEach(([k,v])=>label.setAttribute(k,v));
  label.textContent=d.day.slice(8)+'.'+d.day.slice(5,7);
  const count=document.createElementNS(svgNS,'text');Object.entries({x:x+w/2,y:h+31,'text-anchor':'middle','font-size':10,fill:'currentColor',opacity:.7}).forEach(([k,v])=>count.setAttribute(k,v));
  count.textContent=d.orders;
  svg.append(rect,label,count);
 });
 return svg;
}
export function renderDashboardExtras(host,data,{openStock}={}){
 const s=data.sales,p=data.payments,low=data.lowStock;
 const cards=node('div',{class:'cmsCards'},
  card('salesToday',s?s.today.orders+' · '+money(s.today.cents):missing,'Bu gün satış',{note:s?change(s.today.cents,s.yesterday.cents):null}),
  card('paymentsToday',p?p.success+' / '+p.failed:missing,'Bu gün ödənişlər (uğurlu / uğursuz)'),
  card('lowStock',low?low.length:missing,'Stok xəbərdarlığı (3-dən az)',{note:low?.length?low.slice(0,4).map(x=>x.title+': '+x.ready).join(' · '):null,action:openStock}),
  card('stockWaiting',data.stockWaiting??missing,'Hazır hesab növbəsi (stok gözləyən)',{note:data.readyQueue?.remaining!=null?'Boş hesab: '+data.readyQueue.remaining:null}),
  card('expiringSoon',data.expiringSoon??missing,'3 gün içində bitən abunəliklər')
 );
 const rows=data.recentOrders;
 const table=rows?node('table',{class:'dashboardRecentOrders',style:'width:100%;border-collapse:collapse'},
  node('thead',{},node('tr',{},...['Nömrə','Müştəri','Məhsul','Məbləğ','Status'].map(t=>node('th',{style:'text-align:left;padding:6px'},t)))),
  node('tbody',{},...rows.map(o=>node('tr',{},...['№'+o.code,o.customer,o.product,o.amount==null?'—':money(Math.round(o.amount*100)),o.status].map(t=>node('td',{style:'padding:6px;border-top:1px solid #2a2a2a'},String(t)))))))
  :node('p',{},missing);
 host.replaceChildren(cards,
  node('section',{class:'dashboardChart','aria-label':'Son 7 günün satışı'},node('h3',{},'Son 7 günün satışı'),s?chart(s.week):node('p',{},missing)),
  node('section',{'aria-label':'Son 10 sifariş'},node('h3',{},'Son 10 sifariş'),table));
}
