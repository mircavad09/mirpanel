// Synthetic orders for the "Sifarişlər" section. Every name, number and account is invented.
export const NOW='2026-12-29T17:30:00Z';
const uuid=n=>'00000000-0000-4000-9000-'+String(n).padStart(12,'0');
const image=name=>'/assets/'+name+'.png';
let n=0;
const finance=(sale,fee,cost)=>({saleCents:sale,feeCents:fee,costCents:cost,profitCents:sale-fee-cost,feeState:'confirmed'});
export const order=(code,extra={})=>{const {title='Netflix Ümumi',plan='1 aylıq',cents=360,picture='netflix',quantity=1,...rest}=extra;return {
 id:uuid(++n),orderCode:String(code),productId:picture||'none',productTitle:title,planName:plan,quantity,amount:cents/100,currency:'AZN',status:'completed',
 artwork:[{title,planName:plan,quantity,image:picture?image(picture):null}],items:[{title,planName:plan,quantity,unitCents:cents/quantity}],
 createdAt:'2026-12-29T17:16:00Z',completedAt:null,paymentConfirmed:true,paymentSource:'epoint',paymentMethodLabel:'Birbank',paymentConfirmedAtBaku:'29.12.2026 21:16',
 epointEvidence:{status:'success',rrn:'600000000'+(100+n),transaction:'te_sintetik_'+n,cardMask:'•••• 4419'},externalPayment:{feeBasisPoints:300,state:'paid'},
 customerId:'u'+n,customerNumber:22000+n,customerName:'Nümunə Müştəri '+n,remainingDelivery:null,finance:finance(cents,Math.round(cents*.03),70),...rest};};
const waiting={status:'approved',remainingDelivery:[1]};
const done=(at,extra={})=>({status:'completed',customerStatus:'completed',completedAt:at,createdAt:new Date(Date.parse(at)-6e4).toISOString(),remainingDelivery:[0],...extra});
export const data=(()=>{
 n=0;
 const delivery=[order(16102,waiting),order(16101,{...waiting,title:'CapCut Pro',picture:'capcut',cents:599,createdAt:'2026-12-29T16:58:00Z',supplierProgress:{waitingBalance:true}}),
  order(16099,{...waiting,title:'Spotify Premium',plan:'2 ədəd',picture:'spotify',cents:1000,quantity:2,remainingDelivery:[1],createdAt:'2026-12-29T16:40:00Z',items:[{title:'Spotify Premium',planName:'1 aylıq',quantity:2,unitCents:500}]}),
  order(16095,{...waiting,title:'Netflix Ümumi',cents:1040,remainingDelivery:[1,1],createdAt:'2026-12-29T14:10:00Z',items:[{title:'Netflix Ümumi',planName:'1 aylıq',quantity:1,unitCents:360},{title:'Şəkilsiz məhsul',planName:'3 aylıq',quantity:1,unitCents:680}],artwork:[{title:'Netflix Ümumi',image:image('netflix')},{title:'Şəkilsiz məhsul',image:null}]}),
  order(16090,{...waiting,title:'Şəkilsiz məhsul',picture:null,cents:680,createdAt:'2026-12-28T09:10:00Z'})];
 const customer=[order(15960,{...waiting,title:'Adobe Creative Cloud',picture:'adobe',cents:1599,createdAt:'2026-12-26T15:05:00Z',waitingSince:'2026-12-26T16:10:00Z'}),
  order(16080,{...waiting,title:'Spotify Premium',picture:'spotify',cents:500,createdAt:'2026-12-29T11:05:00Z',waitingSince:'2026-12-29T13:12:00Z'})];
 const today=[order(16098,done('2026-12-29T17:02:00Z')),order(16097,done('2026-12-29T16:21:00Z',{title:'CapCut Pro',picture:'capcut',cents:599})),order(16096,done('2026-12-29T15:44:00Z',{title:'Spotify Premium',picture:'spotify',cents:500,paymentSource:'wallet',paymentMethodLabel:'',epointEvidence:null,externalPayment:null}))];
 const all=[...today,order(15901,done('2026-12-28T15:44:00Z')),order(15900,done('2026-12-28T12:20:00Z',{title:'Canva Pro',picture:'canva',cents:499}))];
 const november=[order(14011,done('2026-11-30T15:44:00Z')),order(14010,done('2026-11-12T12:20:00Z',{title:'Canva Pro',picture:'canva',cents:499}))];
 const cancelled=[
  order(16071,{status:'cancelled',rawStatus:'cancelled',cancelledAt:'2026-12-29T12:31:00Z',createdAt:'2026-12-29T10:05:00Z',archiveInfo:{reason:'Müştəri fikrini dəyişdi',code:'customer_request',source:'recorded',by:{role:'staff',name:'Nümunə İşçi'},at:'2026-12-29T12:31:00Z'},refundState:'wallet_refunded',refundCents:360}),
  order(16070,{title:'CapCut Pro',picture:'capcut',cents:599,status:'cancelled',rawStatus:'cancelled',cancelledAt:'2026-12-29T11:00:00Z',createdAt:'2026-12-20T10:05:00Z',archiveInfo:{reason:'Səbəb yazılmayıb',code:'reason_not_recorded',source:'recorded',by:null,at:'2026-12-29T11:00:00Z'},refundState:'wallet_refunded',refundCents:250,completedAt:'2026-12-20T10:09:00Z'}),
  order(16069,{title:'Canva Pro',picture:'canva',cents:499,status:'cancelled',rawStatus:'cancelled',cancelledAt:'2026-12-28T11:00:00Z',createdAt:'2026-12-28T10:05:00Z',archiveInfo:{reason:'Stokda qalmadı',code:'stock',source:'recorded',by:{role:'owner',name:'Nümunə Admin'},at:'2026-12-28T11:00:00Z'},refundState:null,refundCents:0}),
  order(16068,{title:'Netflix Ümumi',status:'cancelled',rawStatus:'cancelled',paymentConfirmed:false,cancelledAt:'2026-12-28T09:00:00Z',createdAt:'2026-12-28T08:45:00Z',archiveInfo:{reason:'Ödəniş tamamlanmayıb',code:'provider',source:'verified-provider-status',by:null,at:'2026-12-28T09:00:00Z'},refundState:null,refundCents:0,epointEvidence:null})];
 const ended=[order(15100,done('2026-11-28T15:44:00Z',{expiresOn:'2026-12-28',expiry:{code:'expired',label:'Bitib'}})),order(15101,done('2026-11-29T15:44:00Z',{title:'CapCut Pro',picture:'capcut',cents:599,expiresOn:'2026-12-29',expiry:{code:'expired',label:'Bitib'}}))];
 const requests={[customer[0].id]:{id:'q1',status:'waiting_customer',reason:'password',reasonLabel:{az:'Şifrə yanlışdır',en:'Wrong password'},createdAt:'2026-12-26T16:10:00Z',readAt:'2026-12-26T18:22:00Z',history:[{id:'q1',by:'Nümunə İşçi',createdAt:'2026-12-26T16:10:00Z',state:'sent'}]},
  [customer[1].id]:{id:'q2',status:'waiting_customer',reason:'email',reasonLabel:{az:'E-poçt səhvdir',en:'Wrong email'},createdAt:'2026-12-29T13:12:00Z',readAt:null}};
 const actors={[today[0].id]:{completedBy:'Nümunə İşçi'},[today[1].id]:{automatic:true},[today[2].id]:{completedBy:'Nümunə Satıcı',spotifyClaim:{history:[{at:'2026-12-29T15:20:00Z',action:'received'},{at:'2026-12-29T15:22:00Z',action:'take',actor:'Nümunə Satıcı'},{at:'2026-12-29T15:44:00Z',action:'deliver',actor:'Nümunə Satıcı'}]}},[all[3].id]:{completedBy:'Nümunə İşçi'},[all[4].id]:{completedBy:'Nümunə Admin'}};
 return {delivery,customer,today,all,november,cancelled,ended,requests,actors};
})();
export const counts={pending:0,delivery:29,waiting:12,pendingTotal:41,today:37,all:5572,cancelled:417,expiring:86};
const metric=(count,revenue,cost,paymentFee,refund,x={})=>({count,revenue,cost,paymentFee,refund,profit:Math.round((revenue-cost-paymentFee)*100)/100,missingCostCount:0,estimatedCostCount:0,...x});
const products=scale=>[['netflix','Netflix Ümumi',168*scale,604.8*scale,117.6*scale,18.14*scale,3.6],['capcut','CapCut Pro',90*scale,539.1*scale,270*scale,16.17*scale,2.5],['spotify','Spotify Premium',61*scale,305*scale,122*scale,9.15*scale,0]]
 .map(([id,title,count,...v])=>({productId:id,title,image:image(id),...metric(count,...v.map(x=>Math.round(x*100)/100))}));
export const report=(scale=1)=>{const p=products(scale),sum=key=>Math.round(p.reduce((s,x)=>s+x[key],0)*100)/100;return {...metric(sum('count'),sum('revenue'),sum('cost'),sum('paymentFee'),sum('refund')),products:p,
 plans:p.flatMap(x=>[{...x,productTitle:x.title,planId:'0',planName:'1 aylıq'}]),paymentMethods:[{label:'MirPanel balansı',count:120*scale,revenue:604.2*scale},{label:'Epoint •••• 0000',count:140*scale,revenue:620.7*scale},{label:'LeoBank •••• 4419',count:59*scale,revenue:224*scale}],
 days:[{date:'2026-12-29',...metric(3,14.59,2.1,.29,0)},{date:'2026-12-28',...metric(2,8.59,1.4,.26,0)}],topProduct:'Netflix Ümumi'};};
const renewal=(k,x={})=>({id:'r'+k,title:'Netflix Ümumi',plan:'1 aylıq',image:image('netflix'),cents:360,customer:'Nümunə Müştəri '+k,customerId:22100+k,sourceOrderCode:String(15000+k),orderCode:String(16040+k),orderId:uuid(500+k),dueAt:'2026-12-29T20:00:00Z',paidAt:'2026-12-27T10:00:00Z',state:'paid_waiting',status:'Ödənilib',method:'operator',stockAvailable:false,payment:{method:'Birbank',rrn:'60000000'+(700+k),transaction:'te_yenilenme_'+k},...x});
export const renewals=[renewal(1),renewal(2,{title:'CapCut Pro',image:image('capcut'),cents:599,dueAt:'2026-12-30T20:00:00Z',method:'new_account',stockAvailable:true}),renewal(3,{title:'Şəkilsiz məhsul',image:null,cents:680,dueAt:'2027-01-03T20:00:00Z',payment:{method:'MirPanel balansı',rrn:null,transaction:null}})];
const account=(email,x={})=>({cancelled:false,lines:[{title:'Məhsul',plan:'1 aylıq',accounts:[{kind:'stock',at:'2026-12-29T17:02:00Z',fields:[{key:'email',label:'E-poçt',value:email},{key:'password',label:'Şifrə',value:'Numune-1'}],...x}]}]});
// What the panel asks for. Staff and sellers get the same rows the real server gives them: without money.
export function answer(path,{role='owner',settings={}}={}){
 const u=new URL(path,'http://local'),q=u.searchParams,p=u.pathname.replace('/api/admin/team/','/api/team/').replace('/api/team/panel/','/api/'),strip=o=>{if(role==='owner')return o;const {finance,costEvidence,...rest}=o;return rest;};
 if(p.endsWith('/delivered-accounts')){const id=p.split('/').at(-2),gone=data.cancelled.find(o=>o.id===id);return gone?gone.completedAt?{...account('kohne@example.com'),cancelled:true}:{cancelled:true,lines:[]}:account('hesab@example.com');}
 if(p.endsWith('/details'))return {lines:[{index:0,fields:[{label:'E-poçt',value:'musteri@example.com'},{label:'Şifrə',value:'Test-Pass-123'}]}]};
 if(p==='/api/team/info-requests')return {requests:data.requests};
 if(p==='/api/team/order-actors')return {actors:data.actors};
 if(p==='/api/team/order-renewals'||p==='/api/admin/community/renewals')return {rows:q.get('filter')==='waiting'?renewals:renewals.slice(0,1).map(r=>({...r,state:q.get('filter')==='unrenewed'?'unrenewed':'delivered',status:'Tamamlanıb',cents:undefined})),page:1,pages:1,total:renewals.length,policies:[],counts:{paid:14,all:3,week:2,tomorrow:1}};
 if(p!=='/api/admin/payment-orders')return null;
 if(q.get('countsOnly')==='true')return {counts:{...counts,...settings.counts}};
 if(q.get('reportOnly')==='true'){const old=q.get('dateFrom')&&q.get('dateFrom')<'2026-12';return {statistics:q.get('tab')==='today'?{...report(),...metric(37,131.29,26.6,3.9,3.6),products:[],plans:[],paymentMethods:[],days:[]}:report(old?2:1),missingCosts:[],costReview:[],reportScope:{ok:true},appliedFilters:{}};}
 const tab=q.get('tab')||'pending',search=q.get('search');
 let rows=tab==='pending'?q.get('pendingStage')==='customer'?data.customer:data.delivery:tab==='today'?data.today:tab==='all'?q.get('dateFrom')&&q.get('dateFrom')<'2026-12'?data.november:data.all:tab==='cancelled'?data.cancelled:tab==='expiring'?data.ended:[];
 if(search)rows=Object.values(data).filter(Array.isArray).flat().filter(o=>o.orderCode===search);
 const total={pending:q.get('pendingStage')==='customer'?12:29,today:37,all:5572,cancelled:417,expiring:86}[tab]??rows.length;
 return {orders:rows.map(strip),permissions:{manage:true,fields:true},statistics:{},pagination:{page:1,pageSize:20,total:search?rows.length:total,totalPages:search?1:Math.ceil(total/20)},filters:{products:[{value:'netflix',label:'Netflix Ümumi'}],methods:[],durations:[{value:'1',label:'1 ay'}]},appliedFilters:search?{exactSearch:true}:{},selection:tab==='expiring'?{ids:rows.map(o=>o.id),total:86}:{ids:[],total:0},liveWindow:{newBeforeAnchor:0}};
}
