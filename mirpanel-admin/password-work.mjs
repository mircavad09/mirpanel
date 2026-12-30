// Every password check and every new password hash of the server goes through here. While one runs it needs
// 16 MB (staff, sellers) or 32 MB (customers) outside the JavaScript heap, so four at once took up to 128 MB.
// Two run at a time. Staff and customers wait in separate lines served in turn: many wrong customer sign-ins
// cannot hold the staff, and a full line answers at once instead of growing.
export const PASSWORD_LIMIT=2,PASSWORD_LINE=40;
const lines={team:[],customer:[]};
let running=0,started=0,last='customer';
const busy=()=>Object.assign(Error('Hazırda çox giriş var. Bir neçə saniyə sonra yenidən cəhd edin.'),{status:503,code:'PASSWORD_BUSY'});
function next(){
 while(running<PASSWORD_LIMIT){
  const other=last==='team'?'customer':'team',from=lines[other].length?other:lines[last].length?last:null;
  if(!from)return;
  last=from;running++;started++;lines[from].shift()();
 }
}
export async function passwordWork(line,work){
 if(lines[line].length>=PASSWORD_LINE)throw busy();
 await new Promise(resolve=>{lines[line].push(resolve);next();});
 try{return await work();}finally{running--;next();}
}
// Reading the number starts the next minute. A count only: no name, no account, no result.
export function passwordChecks(){const n=started;started=0;return n;}
