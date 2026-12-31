// Synthetic orders for the compact order cards (SK-1). Every name, number and account is invented.
import {answer,data,order,NOW} from './ms1-orders-data.mjs';
export {NOW};
const picture=name=>'/assets/'+name+'.png';
const items=(...rows)=>rows.map(([title,planName,quantity,unitCents])=>({title,planName,quantity,unitCents}));
const art=(...rows)=>rows.map(([title,name])=>({title,image:picture(name)}));
const waiting={status:'approved',remainingDelivery:[1]};
const SPOTIFY='Spotify Premium (Öz hesabınız)';
const login=(email,password,extra=[])=>[{label:'E-poçt',value:email},{label:'Şifrə',value:password},...extra];
export const LONG={email:'cox.uzun.numune.musteri.unvani.sinaq.ucun.yazilib@numune-uzun-domen-adi.example.com',password:'CoxUzunNumuneSifre-1234567890-abcdefghijklmnopqrstuvwxyz-0987654321',name:'Nümunə Uzunsoyadlı Müştəri Adıgözəlzadə-Şahverdiyeva',title:'Adobe Creative Cloud bütün proqramlar və bulud yaddaşı ilə tam paket (Öz hesabınız)'};
// Orders of the owner and the worker; "fields" is what the customer wrote for every line.
export const orders=(()=>{
 const two=order(17101,{...waiting,title:SPOTIFY,cents:1348,remainingDelivery:[1,1],createdAt:'2026-12-29T17:27:00Z',items:items([SPOTIFY,'1 Ay',1,549],['Netflix Şəxsi','1 Ay',1,799]),artwork:art([SPOTIFY,'spotify'],['Netflix Şəxsi','netflix'])});
 const same=order(17102,{...waiting,title:SPOTIFY,cents:1098,remainingDelivery:[1,1],createdAt:'2026-12-29T17:29:00Z',items:items([SPOTIFY,'1 Ay',1,549],[SPOTIFY,'1 Ay',1,549]),artwork:art([SPOTIFY,'spotify'],[SPOTIFY,'spotify'])});
 const one=order(17103,{...waiting,title:SPOTIFY,plan:'1 Ay',picture:'spotify',cents:549,createdAt:'2026-12-29T17:25:00Z'});
 const bare=order(17104,{...waiting,title:'Netflix Şəxsi',plan:'1 Ay',cents:799,createdAt:'2026-12-29T17:20:00Z'});
 const many=order(17105,{...waiting,title:SPOTIFY,cents:2696,remainingDelivery:[4,1],createdAt:'2026-12-29T17:10:00Z',items:items([SPOTIFY,'1 Ay',4,549],['Canva Pro','1 Ay',1,500]),artwork:art([SPOTIFY,'spotify'],['Canva Pro','canva'])});
 const long=order(17106,{...waiting,title:LONG.title,plan:'12 Ay',picture:'adobe',cents:123456,customerName:LONG.name,createdAt:'2026-12-29T17:05:00Z'});
 const partly=order(17107,{...waiting,title:SPOTIFY,cents:1348,remainingDelivery:[0,1],createdAt:'2026-12-29T17:00:00Z',items:items([SPOTIFY,'1 Ay',1,549],['Netflix Şəxsi','1 Ay',1,799]),artwork:art([SPOTIFY,'spotify'],['Netflix Şəxsi','netflix'])});
 return {two,same,one,bare,many,long,partly};
})();
export const fields={
 [orders.two.id]:[login('aysel.numune@example.com','Numune2027'),[]],
 [orders.same.id]:[login('kamran.numune@example.com','Sinaq.4455'),login('leyla.numune@example.com','Sinaq.7788')],
 [orders.one.id]:[login('nigar.numune@example.com','Numune1122')],
 [orders.bare.id]:[[]],
 [orders.many.id]:[[{label:'Şifrə',value:'Dord-1'},{label:'E-poçt',value:'dord.numune@example.com'},{label:'PIN',value:'0408'},{label:'Profil adı',value:'Nümunə'},{label:'Qeyd',value:'  '}],[]],
 [orders.long.id]:[login(LONG.email,LONG.password)],
 [orders.partly.id]:[login('hisse.numune@example.com','Hisse-1'),[]]};
const given=(title,email,password)=>({title,plan:'1 Ay',accounts:[{kind:'stock',at:'2026-12-29T17:02:00Z',fields:[{key:'email',label:'E-poçt',value:email},{key:'password',label:'Şifrə',value:password}]}]});
export function ownerAnswer(url,{role='owner'}={}){
 const u=new URL(url,'http://local'),q=u.searchParams,known=answer(url,{role}),id=u.pathname.split('/').at(-2);
 if(u.pathname.endsWith('/details')&&fields[id])return {lines:fields[id].map((list,index)=>({index,fields:list}))};
 if(u.pathname.endsWith('/delivered-accounts')&&id===orders.partly.id)return {cancelled:false,lines:[given(SPOTIFY,'verilen.numune@example.com','Verilen-1')]};
 if(!known?.orders||q.get('search'))return known;
 if((q.get('tab')||'pending')!=='pending'||q.get('pendingStage')==='customer')return known;
 const strip=o=>{if(role==='owner')return o;const {finance,costEvidence,...rest}=o;return rest;};
 return {...known,orders:[...Object.values(orders).map(strip),...known.orders]};
}

// The seller page: the list the server gives to one of the two Spotify sellers.
const money=(...USD)=>({USD,INR:USD.map(v=>v==null?null:Math.round(v*8350)/100),PKR:USD.map(v=>v==null?null:Math.round(v*27800)/100)});
const line=(id,title,extra={})=>({id,title,plan:'1 Month',quantity:1,remaining:1,index:0,image:'https://mirpanel.com'+picture(id==='netflix'?'netflix':id),account:{email:'••••',password:'••••'},delivery:{mode:'credentials',message:'Synthetic instruction'},money:money(2.8,1.9,.9),...extra});
const spotify=(x={})=>line('spotify','Spotify Premium (Own account)',{spotify:true,...x});
export function sellerItems(viewer='Sultan'){
 const other=viewer==='Sultan'?'Hammad':'Sultan',at=Date.parse(NOW),claim=x=>({mine:false,handler:null,other,deadlineAt:null,exclusiveUntil:null,waiting:false,permanent:false,customerRepliedAt:null,previousHandler:null,canFree:true,...x});
 const o=(n,code,x)=>({id:'sk1-'+n,code,state:'pending',createdAt:'2026-12-29T13:0'+n+':00Z',day:'2026-12-29',canDeliver:true,customer:{id:22000+n},...x});
 return [
  o(1,'17251',{canDeliver:false,spotifyClaim:claim({exclusiveUntil:at+4*60000}),lines:[spotify()]}),
  o(2,'17249',{spotifyClaim:claim({mine:true,handler:viewer,deadlineAt:at+1300000,customerRepliedAt:'2026-12-29T17:10:00Z'}),lines:[spotify()]}),
  o(3,'17247',{canDeliver:false,spotifyClaim:claim({handler:other,deadlineAt:at+600000}),lines:[spotify()]}),
  o(4,'17246',{state:'info',canDeliver:false,spotifyClaim:claim({mine:true,handler:viewer,waiting:true}),lines:[spotify()]}),
  o(5,'17244',{lines:[line('netflix','Netflix Private')]}),
  o(6,'17243',{passwordUpdatedAt:'2026-12-29T17:00:00Z',lines:[line('canva','Canva Pro',{money:money(1.5,null,null)})]}),
  o(7,'17242',{state:'info',canDeliver:false,lines:[line('netflix','Netflix Private')]}),
  o(8,'17241',{lines:[line('netflix','Netflix Private'),line('canva','Canva Pro',{index:1,money:money(1.5,1,.5)})]}),
  o(9,'17240',{lines:[line('capcut','CapCut Pro with a very long product name for one own account and every device',{index:0,delivery:{mode:'netflix-stock'}})]})];
}
export const sellerAccounts={'sk1-2':[['aysel.numune@example.com','Numune2027']],'sk1-4':[['cavab.numune@example.com','Cavab-1']],'sk1-5':[['nigar.numune@example.com','Numune1122']],'sk1-6':[['yeni.numune@example.com','Yeni-2']],'sk1-7':[['sorgu.numune@example.com','Sorgu-1']],'sk1-8':[['iki.a@example.com','Iki-A'],['iki.b@example.com','Iki-B']],'sk1-9':[[null,null]]};
const finished=[{id:'sk1-20',code:'17230',state:'completed',createdAt:'2026-12-29T09:00:00Z',completedAt:'2026-12-29T09:20:00Z',day:'2026-12-29',completedDay:'2026-12-29',completedBy:'Sultan',canReportCorrection:true,customer:{id:22020},lines:[line('netflix','Netflix Private',{remaining:0,sale:true})]}];
const cancelled=[{id:'sk1-30',code:'17220',state:'cancelled',createdAt:'2026-12-28T09:00:00Z',day:'2026-12-28',customer:{id:22030},cancellation:{actor:'admin',reason:'Synthetic reason',at:'2026-12-28T10:00:00Z'},lines:[line('netflix','Netflix Private')]}];
export function sellerAnswer(url,viewer){
 const u=new URL(url,'http://local'),q=u.searchParams;
 if(u.pathname.endsWith('/delivered-accounts')){
  const id=u.pathname.split('/').at(-2);
  if(id==='sk1-20')return {cancelled:false,lines:[{index:0,...given('Netflix Private','verilen.numune@example.com','Verilen-1')}]};
  return {lines:(sellerAccounts[id]||[]).map(([email,password],index)=>({index,submitted:{email,password}}))};
 }
 if(u.pathname!=='/api/team/seller-orders')return null;
 const tab=q.get('tab'),list=tab==='pending'?sellerItems(viewer):tab==='cancelled'?cancelled:finished;
 return {items:list.filter(o=>!q.get('search')||o.code.includes(q.get('search'))),counts:{pending:9,today:12,all:318,cancelled:9},pagination:{page:1,pageSize:50,total:list.length,totalPages:1},today:'2026-12-29',month:'2026-12',currencies:['INR','PKR'],
  summary:{count:list.length,...money(2.8,1.9,.9)},options:{products:[{id:'netflix',title:'Netflix'},{id:'spotify',title:'Spotify'}]},report:tab==='pending'||tab==='cancelled'?null:{count:1,...money(2.8,1.9,.9),breakdown:[],archive:[]}};
}
export {data};
