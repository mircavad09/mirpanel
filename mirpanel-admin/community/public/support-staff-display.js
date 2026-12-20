const baku=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'});
const bakuHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',hourCycle:'h23'});
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
export function staffSupportDay(value,now=new Date(),relative=true){
 const date=new Date(value);if(!value||!Number.isFinite(+date))return '';
 const today=baku.format(new Date(now)),day=baku.format(date);
 if(relative&&day===today)return 'Bu gün';
 if(relative&&day===new Date(Date.parse(today)-86400000).toISOString().slice(0,10))return 'Dünən';
 const [year,month,n]=day.split('-');return Number(n)+' '+months[Number(month)-1]+(year===today.slice(0,4)?'':' '+year);
}
export function staffSupportAfterHours(value=new Date()){return Number(bakuHour.format(new Date(value)))<10;}
export const supportAwayTitle='Operatorlar 10:00-da qayıdır';
export const supportAwayText='Mesajınız növbədə qalır, operator gələn kimi cavab verəcək.';
export const supportProblemConfirmation='✅ Təşəkkürlər, məlumatlar operatora çatdı. Gün ərzində həll ediləcək.';
