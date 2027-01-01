// Dates and words of "Not expired yet". Pure: the seller's choice is a calendar day in Baku.
import {bakuDate,safeCalendarDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';

export const WAIT_DAYS=60;
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
export const azDay=day=>Number(day.slice(8,10))+' '+months[Number(day.slice(5,7))-1];
// 2 yanvarda, 4 apreldə
export const azDayIn=day=>azDay(day)+(day.slice(5,7)==='04'?'də':'da');
// 00:00 in Baku of that day: the order is back in "Orders" from this moment.
export const waitEnd=day=>Date.parse(day+'T00:00:00+04:00');
export const daysUntil=(day,today)=>Math.round((Date.parse(day)-Date.parse(today))/86400000);
export function waitChoice(value,now=Date.now()){
 const day=typeof value==='string'?safeCalendarDate(value):'',today=bakuDate(new Date(now));
 if(!day||day!==value||day<shiftCalendarDays(today,1)||day>shiftCalendarDays(today,WAIT_DAYS))
  throw Object.assign(Error('Choose a date from tomorrow up to '+WAIT_DAYS+' days ahead'),{status:400,code:'WAIT_DATE'});
 return day;
}
const when=(day,today)=>daysUntil(day,today)===1?'sabah':daysUntil(day,today)+' gün sonra';
export const waitMessage=(day,today)=>'Salam! Spotify hesabınızın vaxtı '+when(day,today)+', '+azDayIn(day)+' bitir. Bitən kimi yeniləyəcəyik, sizdən heç nə tələb olunmur.';
export const waitMailIntro=(day,today)=>'Hazırkı paketinizin vaxtı '+when(day,today)+' bitir. Bitən kimi yeniləyib sizə xəbər verəcəyik.';
export const waitTitle=day=>'Hesabınız '+azDayIn(day)+' yenilənəcək';
export const waitOrderText=day=>'Hesabınızın vaxtı '+azDayIn(day)+' bitir, həmin gün yenilənəcək';
export const waitPushText=(day,code)=>waitOrderText(day)+' · № '+code;
export const waitTeamText=day=>'Vaxtını gözləyir · '+azDay(day);
