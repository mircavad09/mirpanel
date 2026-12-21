import {bakuDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';
import {OWNER_NOTIFY_ID} from './team-settings.mjs';
import {adminDeliveryCompletions} from '../community/order-delivery.mjs';

export function createTeamNotifyWorker({settings,finance,readRegistry,readStock,queueStockDigest,dedicatedSellerNotices=false,now=()=>new Date(),log=console.warn}){
 let running,timer;
 async function run(){
  const pool=await settings.pool();
  const {rows:recipients}=await pool.query(`select s.account_id id,coalesce(a.role,'owner') role,a.login,a.session_version version,s.email_verified_at,
   s.stock_threshold,s.notify_stock,s.notify_expiry,s.notify_daily
   from mirpanel_community.team_notify_settings s left join mirpanel_community.team_accounts a on a.id=s.account_id
   where (s.account_id=$1 or (s.email_verified_at is not null and not a.blocked))
    and (s.notify_stock or s.notify_expiry or s.notify_daily)`,[OWNER_NOTIFY_ID]);
  const date=now(),day=bakuDate(date),hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',hourCycle:'h23'}).format(date);
  let stock,registry,dailyCompletions;
  for(const member of recipients){
   try{
    member.products=(await pool.query('select product_id from mirpanel_community.team_product_access where account_id=$1',[member.id])).rows.map(x=>x.product_id);
    if(member.notify_stock&&(member.role!=='seller'||(!dedicatedSellerNotices&&member.products.length))){
     stock??=await readStock();
     const items=stock.products.filter(p=>member.role!=='seller'||member.products.includes(p.id)).flatMap(p=>{
      const plans=p.plans?.filter(plan=>plan.readyManaged!==false&&Number.isInteger(plan.ready))||[];
      return plans.length?plans.map(plan=>({productId:p.id,product:p.title,plan:plan.title,count:plan.ready})):
       Number.isInteger(p.readyTotal)?[{productId:p.id,product:p.title,plan:'-',count:p.readyTotal}]:[];
     });
     await queueStockDigest(member.id,items,date.toISOString());
    }
    if(member.notify_expiry&&(member.role!=='seller'||member.products.includes('netflix'))){
     registry??=await readRegistry();
     for(const a of registry.accounts){
      const offset=[3,1,0].find(n=>shiftCalendarDays(day,n)===a.endsOn);
      if(offset!==undefined&&!(dedicatedSellerNotices&&member.role==='seller'&&offset===0))await settings.notify(member.id,'expiry',a.id+':'+a.endsOn+':'+offset,{account:a.email,endsOn:a.endsOn});
     }
    }
    // The day key is durable; retries during the 21:00 hour cannot duplicate mail.
    if(member.notify_daily&&hour==='21'){
     if(member.role==='seller'){
      const [sales,orders]=await Promise.all([finance.view(member,null,day.slice(0,7)),finance.orders(member,'today')]);
      const [revenue,cost,profit]=sales.today.USD;
      await settings.notify(member.id,'daily',day,{orders:orders.counts.today,sales:revenue,cost,profit});
     }else{
      dailyCompletions??=(await adminDeliveryCompletions(pool,{since:new Date(day+'T00:00:00+04:00')}))
       .filter(order=>bakuDate(new Date(order.completedAt))===day).length;
      await settings.notify(member.id,'daily',day,{orders:dailyCompletions});
     }
    }
   }catch{log('team_notify_failed');}
  }
 }
 const wake=()=>running??=(run().catch(()=>log('team_notify_failed')).finally(()=>{running=null;}));
 return {wake,start(){if(timer)return;timer=setInterval(wake,60000);timer.unref?.();void wake();},stop(){clearInterval(timer);timer=null;return running;}};
}
