import {bakuDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';

export function createTeamNotifyWorker({settings,finance,readRegistry,readStock,dedicatedSellerNotices=false,now=()=>new Date(),log=console.warn}){
 let running,timer;
 async function run(){
  const pool=await settings.pool();
  const {rows:recipients}=await pool.query(`select a.id,a.role,a.login,a.session_version version,s.email_verified_at,
   s.stock_threshold,s.notify_stock,s.notify_order,s.notify_expiry,s.notify_daily
   from mirpanel_community.team_notify_settings s join mirpanel_community.team_accounts a on a.id=s.account_id
   where s.email_verified_at is not null and not a.blocked and (s.notify_stock or s.notify_order or s.notify_expiry or s.notify_daily)`);
  const date=now(),day=bakuDate(date),hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',hourCycle:'h23'}).format(date);
  let stock,registry;
  for(const member of recipients){
   try{
    member.products=(await pool.query('select product_id from mirpanel_community.team_product_access where account_id=$1',[member.id])).rows.map(x=>x.product_id);
    if(member.role==='seller'&&member.notify_order&&member.products.length){
     const data=await finance.orders(member,'pending');
     for(const o of data.items){
      if(o.state!=='pending'||new Date(o.createdAt)<new Date(member.email_verified_at))continue;
      const line=o.lines.find(l=>member.products.includes(l.id));if(!line)continue;
      await settings.notify(member.id,'order',o.id,{product:line.title,plan:line.plan,quantity:line.quantity,customer:o.customer?.name,profit:line.money.USD[2]});
     }
    }
    if(member.role==='seller'&&member.notify_stock&&member.products.length){
     stock??=await readStock();
     for(const p of stock.products)if(member.products.includes(p.id)&&Number.isInteger(p.readyTotal)&&p.readyTotal<member.stock_threshold&&(!dedicatedSellerNotices||p.readyTotal>0))
      await settings.notify(member.id,'stock',day+':'+p.id,{product:p.title,count:p.readyTotal});
    }
    if(member.notify_expiry&&(member.role==='staff'||member.products.includes('netflix'))){
     registry??=await readRegistry();
     for(const a of registry.accounts){
      const offset=[3,1,0].find(n=>shiftCalendarDays(day,n)===a.endsOn);
      if(offset!==undefined&&!(dedicatedSellerNotices&&member.role==='seller'&&offset===0))await settings.notify(member.id,'expiry',a.id+':'+a.endsOn+':'+offset,{account:a.email,endsOn:a.endsOn});
     }
    }
    // The day key is durable; retries during the 21:00 hour cannot duplicate mail.
    if(member.notify_daily&&hour==='21'&&member.role==='seller'){
     const [sales,orders]=await Promise.all([finance.view(member,null,day.slice(0,7)),finance.orders(member,'today')]);
     await settings.notify(member.id,'daily',day,{orders:orders.counts.today,sales:sales.today.USD[0],cost:sales.today.USD[1],profit:sales.today.USD[2]});
    }
   }catch{log('team_notify_failed');}
  }
 }
 const wake=()=>running??=(run().catch(()=>log('team_notify_failed')).finally(()=>{running=null;}));
 return {wake,start(){if(timer)return;timer=setInterval(wake,60000);timer.unref?.();void wake();}};
}
