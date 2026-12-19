import {addCalendarMonthsMinusDay,bakuDate,safeCalendarDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';

export function renewalExpiryEvidence({saved,deliveries=[],period,chain,now=Date.now()}={}){
 const first=deliveries.filter(value=>value!=null).map(value=>new Date(value).getTime()).filter(Number.isFinite).sort((a,b)=>a-b)[0];
 const start=first===undefined?null:bakuDate(new Date(first));
 const calculated=start&&Number.isInteger(period?.count)&&period.count>0&&
  (period.unit==='months'?addCalendarMonthsMinusDay(start,period.count):period.unit==='days'?shiftCalendarDays(start,period.count-1):null);
 const dates={saved:safeCalendarDate(saved)||null,delivery:calculated||null,chain:safeCalendarDate(chain)||null};
 const ranked=Object.values(dates).filter(Boolean).sort();
 const lastPaidOn=ranked.at(-1)||null;
 const releaseAt=lastPaidOn?new Date(shiftCalendarDays(lastPaidOn,1)+'T00:00:00+04:00').toISOString():null;
 return {dates,lastPaidOn,releaseAt,conflict:ranked.length>1&&lastPaidOn>shiftCalendarDays(ranked[0],1),
  queue:!releaseAt?'manual':Date.parse(releaseAt)>now?'scheduled':'pending'};
}
