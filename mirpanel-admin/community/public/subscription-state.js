// One rule for "active": the menu, the profile card and the section itself.
export const subscriptionEnded=row=>row.expired===true||Number.isInteger(row.days)&&row.days<0;
export const activeSubscriptions=rows=>(rows||[]).filter(row=>!subscriptionEnded(row));
