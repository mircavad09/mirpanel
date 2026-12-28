import {activeSubscriptions} from './public/subscription-state.js';
import {customerSubscriptions} from './subscriptions.mjs';
import {expenseReport} from './expense-report.mjs';
import {readProfileSettings} from './profile-settings.mjs';
import {walletBalance} from './wallet.mjs';

// One small answer for the profile page and the menu numbers. Every number comes
// from the function its own section uses, so the two can never disagree. A part
// that could not be read is null, never zero. Reads run one after another.
export async function accountOverview(db,userId,{orders,catalog,staff=false,tiers=[]}){
 const part=async read=>{try{return await read();}catch(error){if([401,403].includes(error.status))throw error;console.warn('ACCOUNT_OVERVIEW_PART',String(error.code||error.name).slice(0,40));return null;}};
 let products;const load=()=>products??=Promise.resolve().then(()=>catalog());
 const list=await part(()=>orders.overview(null));
 // Support workers do not see delivered accounts, so their view has no number for them either.
 const codeCount=staff?null:await part(async()=>(await orders.codes(null)).codes.length);
 const subscriptions=await part(async()=>activeSubscriptions((await customerSubscriptions(db,userId,load,null,{data:await load().catch(()=>null),stock:null,light:true})).subscriptions));
 const expenses=await part(()=>expenseReport(db,userId,load));
 const balance=await part(()=>walletBalance(db,userId));
 const settings=staff?null:await part(()=>readProfileSettings(db,userId));
 const credential=staff?null:await part(async()=>(await db.query(`select 1 from mirpanel_community.account where "userId"=$1 and "providerId"='credential' and password is not null limit 1`,[userId])).rowCount>0);
 return {accountId:userId,balanceCents:balance===null?null:Number(balance),orderCount:list?.orderCount??null,codeCount,
  subscriptionCount:subscriptions?.length??null,monthCents:expenses?.monthCents??null,recentOrders:list?.recent??null,
  soonest:subscriptions?.slice(0,3).map(row=>({id:row.id,title:row.title,plan:row.plan,image:row.currentImage||row.image||'',days:row.days,expiresOn:row.expiresOn,productId:row.productId,
   renewed:!!row.paidRenewal,planStopped:!!row.planStopped}))??null,
  levels:tiers.map(({id,name,cents})=>({id,name,cents})),
  ...(staff?{}:{settings:{subscriptionReminders:settings?.subscriptionReminders??null,passwordLogin:credential}})};
}
