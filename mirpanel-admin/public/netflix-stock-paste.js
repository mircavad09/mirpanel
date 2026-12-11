// Parses pasted Netflix stock text. One account is:
//   email, password
//   1 1111
//   2 2222   (room number 1–5, then a 4-digit PIN; "1-1111", "1:1111", tabs work)
// Several accounts may follow each other. Nothing here is sent or logged.
const suffix=n=>{
 if(n%100===0&&n>0)return 'cü';
 const d=n%10,t=Math.floor(n/10)%10;
 if(d)return ({1:'ci',2:'ci',3:'cü',4:'cü',5:'ci',6:'cı',7:'ci',8:'ci',9:'cu'})[d];
 return ({1:'cu',2:'ci',3:'cu',4:'cı',5:'ci',6:'cı',7:'ci',8:'ci',9:'cı'})[t];
};
export const lineLabel=n=>n+'-'+suffix(n)+' sətir';
const emailPattern=/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export function parseNetflixStockText(text){
 const accounts=[],errors=[];let current=null;
 const lines=String(text??'').replace(/^﻿/,'').split(/\r\n|\r|\n/);
 const error=(index,message)=>errors.push({line:index+1,message:lineLabel(index+1)+': '+message});
 lines.forEach((raw,index)=>{
  const line=raw.replace(/[   ]/g,' ').trim();
  if(!line)return;
  const head=line.match(/^([^\s,;:]+@[^\s,;:]+)\s*[,;:\t ]\s*(.*)$/);
  if(head||line.includes('@')){
   if(!head||!emailPattern.test(head[1]))return error(index,'e-poçt düzgün deyil.');
   const password=head[2].trim();
   if(!password)return error(index,'e-poçtdan sonra şifrə yazın ("email, şifrə").');
   if(password.length>512)return error(index,'şifrə çox uzundur.');
   current={email:head[1],password,rooms:[],line:index+1};accounts.push(current);return;
  }
  const room=line.match(/^(\d+)\s*(?:[-:.,;)\t]\s*|\s+)(\S+)$/);
  if(!room)return error(index,'otaq sətiri "1 1234" formatında olmalıdır.');
  if(!current)return error(index,'otaqdan əvvəl "email, şifrə" sətiri yazın.');
  const number=Number(room[1]),pin=room[2];
  if(number<1||number>5)return error(index,'otaq nömrəsi 1–5 olmalıdır.');
  if(!/^\d{4}$/.test(pin))return error(index,'PIN 4 rəqəm olmalıdır.');
  if(current.rooms.some(r=>r.name===String(number)))return error(index,'"'+number+'" otağı bu hesabda təkrarlanır.');
  current.rooms.push({name:String(number),pin,line:index+1});
 });
 for(const account of accounts)if(!account.rooms.length)errors.push({line:account.line,message:lineLabel(account.line)+': bu hesab üçün otaq yazılmayıb.'});
 if(!accounts.length&&!errors.length)errors.push({line:0,message:'Mətn boşdur.'});
 errors.sort((a,b)=>a.line-b.line);
 return {accounts:errors.length?[]:accounts.map(({line,...a})=>({...a,rooms:a.rooms.map(({line,...r})=>r)})),errors};
}

// "X otaq əlavə olundu, Y otaq ötürüldü (səbəb)" for the admin.
export function netflixStockSummary(result){
 const added=(result.added||0)+(result.released||0),skipped=(result.unchanged||0)+(result.blocked?.length||0);
 const reasons=[];
 if(result.unchanged)reasons.push(result.unchanged+' otaq eyni məlumatla artıq stokdadır');
 for(const b of result.blocked||[])reasons.push('"'+b.name+'" ('+b.email+'): '+String(b.reason).replace(/\.$/,''));
 let text=added+' otaq əlavə olundu, '+skipped+' otaq ötürüldü'+(reasons.length?' ('+reasons.join('; ')+')':'')+'.';
 if(result.updated)text+=' '+result.updated+' otağın PIN-i və ya hesab şifrəsi yeniləndi.';
 if(result.released)text+=' Əlavə olunanlardan '+result.released+' otaq müddəti bitdiyi üçün satışa qaytarıldı.';
 return text;
}
// The rows the admin form already sends: one card per room.
export const stockCards=accounts=>accounts.flatMap(a=>a.rooms.map(r=>({email:a.email,password:a.password,name:r.name,pin:r.pin})));
