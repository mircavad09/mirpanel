// One rule for "active": the menu, the profile card and the section itself.
export const subscriptionEnded=row=>row.expired===true||Number.isInteger(row.days)&&row.days<0;
export const activeSubscriptions=rows=>(rows||[]).filter(row=>!subscriptionEnded(row));
export const knownPrice=cents=>Number.isSafeInteger(cents)&&cents>=0;
// What the next 30 days need. An unknown price is counted apart and never guessed.
export function summarize(rows){
 const active=activeSubscriptions(rows);
 const soon=active.filter(row=>Number.isInteger(row.days)&&row.days<=30&&!row.roomDetached&&!row.planStopped&&!row.openRenewal?.paid&&!row.paidRenewal);
 const priced=soon.filter(row=>knownPrice(row.renewalCents));
 return {active:active.length,soon:soon.length,unpriced:soon.length-priced.length,total:priced.reduce((sum,row)=>sum+row.renewalCents,0)};
}
