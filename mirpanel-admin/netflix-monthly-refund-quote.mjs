import {addCalendarMonthsMinusDay,safeCalendarDate,shiftCalendarDays} from './payment-order-lifecycle.mjs';

export function quoteNetflixMonthlyRefund({cents,months,deliveredOn,today,alreadyRefundedCents=0n}){
 if(![3,6].includes(months)||typeof cents!=='bigint'||cents<=0n||
    typeof alreadyRefundedCents!=='bigint'||alreadyRefundedCents<0n||
    !safeCalendarDate(deliveredOn)||!safeCalendarDate(today)||deliveredOn>today){
  throw new RangeError('Netflix plan məlumatı düzgün deyil.');
 }
 const denominator=BigInt(months);
 const numerator=cents*(denominator-1n);
 const step=denominator*10n;
 const roundedCents=(numerator+step-1n)/step*10n;
 const maximumWholeCents=numerator/denominator;
 const lastCoveredDay=addCalendarMonthsMinusDay(deliveredOn,1);
 const expiresOn=lastCoveredDay<today?today:lastCoveredDay;
 const rounding=roundedCents*denominator-numerator;
 return {
  refundMonths:months-1,roundedCents,maximumWholeCents,expiresOn,
  cutoff:shiftCalendarDays(expiresOn,1)+'T00:00:00+04:00',
  differenceCents:roundedCents>alreadyRefundedCents?roundedCents-alreadyRefundedCents:0n,
  canApply:rounding>=0n&&rounding<step&&alreadyRefundedCents<=roundedCents
 };
}
