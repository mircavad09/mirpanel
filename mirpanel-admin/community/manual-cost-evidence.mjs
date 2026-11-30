import {exactMoney,exactDecimal} from '../epinby-finance.mjs';
const fail=message=>Object.assign(Error(message),{status:400});
export function manualCostEvidence(input,actor,now=Date.now()){
 if(input==null)return null;
 const decimal=/^\d{1,9}(?:\.\d{1,8})?$/;
 const amount=String(input.amount??'').trim().replace(',','.');
 const currency=String(input.currency||'').toUpperCase(),exchangeRate=currency==='AZN'?'1':String(input.exchangeRate??'').trim().replace(',','.');
 const at=Date.parse(input.purchasedAt),note=String(input.note||'').trim();
 if(input.confirmed!==true||!['epinby_manual','ready_stock','manual','other'].includes(input.purchaseSource)||!['AZN','USD','EUR','GBP','TRY'].includes(currency)||!decimal.test(amount)||!decimal.test(exchangeRate)||Number(exchangeRate)<=0||Number(exchangeRate)>10000||!Number.isFinite(at)||at<Date.UTC(2000,0)||at>now+300000||note.length>500)throw fail('Faktiki maya, valyuta, alış tarixi, məzənnə və mənbəni düzgün daxil edib təsdiqləyin.');
 return {source:'admin_actual',purchaseSource:input.purchaseSource,amount,currency,exchangeRate,azn:exactDecimal(exactMoney(amount)*exactMoney(exchangeRate)/exactMoney('1')),purchasedAt:new Date(at).toISOString(),enteredAt:new Date(now).toISOString(),enteredBy:actor,note};
}
export function sameManualCost(a,b){const keys=['purchaseSource','amount','currency','exchangeRate','azn','purchasedAt','note'];return (!a&&!b)||!!a&&!!b&&keys.every(k=>a[k]===b[k]);}
