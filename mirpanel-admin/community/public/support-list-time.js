// Live support list stamp, Asia/Baku calendar days (a day ends at 00:00 Baku).
// Today: HH:MM · yesterday: "Dünən" · 2–6 days: "N gün əvvəl" · 7 days: "1 həftə əvvəl" · 8+ days: DD.MM.YY.
const TZ='Asia/Baku';
const dayFmt=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'});
const timeFmt=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const parts=d=>{const [y,m,day]=dayFmt.format(d).split('-').map(Number);return {y,m,day};};
const AZ={yesterday:'Dünən',days:'{n} gün əvvəl',week:'1 həftə əvvəl'};
export function supportListTime(stamp,now=new Date(),labels=AZ){
 const d=new Date(stamp);if(!stamp||Number.isNaN(d.getTime()))return '';
 const a=parts(d),b=parts(now),diff=Math.round((Date.UTC(b.y,b.m-1,b.day)-Date.UTC(a.y,a.m-1,a.day))/86400000);
 if(diff<=0)return timeFmt.format(d);
 if(diff===1)return labels.yesterday;
 if(diff<=6)return labels.days.replace('{n}',diff);
 if(diff===7)return labels.week;
 return String(a.day).padStart(2,'0')+'.'+String(a.m).padStart(2,'0')+'.'+String(a.y%100).padStart(2,'0');
}
