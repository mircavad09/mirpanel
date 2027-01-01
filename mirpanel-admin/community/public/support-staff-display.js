const baku=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'});
const bakuHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',hourCycle:'h23'});
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
export function staffSupportDay(value,now=new Date(),relative=true){
 const date=new Date(value);if(!value||!Number.isFinite(+date))return '';
 const today=baku.format(new Date(now)),day=baku.format(date);
 if(relative&&day===today)return 'Bu gün';
 if(relative&&day===new Date(Date.parse(today)-86400000).toISOString().slice(0,10))return 'Dünən';
 const [,month,n]=day.split('-');return Number(n)+' '+months[Number(month)-1];
}
export function supportDate(value,language='az'){
 if(!value)return '—';
 const calendar=/^\d{4}-\d{2}-\d{2}$/.test(value);
 const date=new Date(calendar?value+'T12:00:00+04:00':value);
 if(!Number.isFinite(+date))return '—';
 const day=staffSupportDay(date,new Date(),false);
 const label=language==='en'?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'long'}).format(date):day;
 if(calendar)return label;
 const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
 return label+' · '+time;
}
// The last event of a conversation in the list when it is a reaction.
export function reactionPreview({emoji,by,name,kind,text},english=false){
 const what=kind==='image'?(english?'Photo':'Şəkil'):kind==='file'?(english?'File':'Fayl'):'“'+(text||'')+'”';
 if(by==='me')return english?'You reacted '+emoji+': '+what:'Siz '+emoji+' qoydunuz: '+what;
 if(by==='staff')return (name||(english?'Agent':'Əməkdaş'))+(english?' reacted '+emoji+': ':' '+emoji+' qoydu: ')+what;
 return emoji+(english?' reacted: ':' qoydu: ')+what;
}
export function staffSupportAfterHours(value=new Date()){return Number(bakuHour.format(new Date(value)))<10;}
export const supportProblemPrompt='Salam, hansı məhsulla bağlı kömək edək?';
export const supportNotifyInvite='Cavab yazanda xəbəriniz olsun deyə bildirişləri aktiv edin.';
export const supportAwayTitle='Operatorlar 10:00-da qayıdır';
export const supportAwayText='Mesajınız növbədə qalır, operator gələn kimi cavab verəcək.';
export const supportProblemConfirmation='✅ Təşəkkürlər, məlumatlar operatora çatdı. Gün ərzində həll ediləcək.';
