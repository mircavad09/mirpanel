// "Sheets-dən idxal et": reads the "Netflix Şəxsi — Otaq stoku" sheet into the account registry.
// Preview writes nothing. Import runs in ONE transaction, is idempotent and never re-assigns a
// room that is already bound to another customer. Passwords never appear in the preview.
import crypto from 'node:crypto';
import {shiftCalendarDays,safeCalendarDate} from '../payment-order-lifecycle.mjs';
import {readProductMessages} from './ready-stock-product-messages.mjs';

const S='mirpanel_community.',G=S+'netflix_room_groups',U=S+'netflix_room_units',L=S+'netflix_room_legacy';
const fail=(status,message)=>Object.assign(Error(message),{status});
const digest=(secret,value)=>crypto.createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
const accountKey=(secret,email)=>digest(secret,['netflix-room-account',email.trim().toLowerCase()]);
const emailPattern=/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const MONTHS=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
const blank=v=>v==null||String(v).trim()===''||/^[-–—]+$/.test(String(v).trim());
const cell=v=>v==null?'':String(v).trim();

// "1 yanvar 2026", "01.01.2026", "2026-01-01" or a Sheets serial number -> "2026-01-01".
export function parseSheetDate(value){
 if(typeof value==='number'&&Number.isFinite(value)){const d=new Date(Date.UTC(1899,11,30)+Math.round(value)*86400000);return d.toISOString().slice(0,10);}
 const s=cell(value).toLowerCase();let y,m,d,x;
 if((x=/^(\d{1,2})\s+([a-zəöüığşç]+)\s+(\d{4})$/.exec(s))){d=+x[1];m=MONTHS.indexOf(x[2])+1;y=+x[3];if(!m)return null;}
 else if((x=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s))){d=+x[1];m=+x[2];y=+x[3];}
 else if((x=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s))){y=+x[1];m=+x[2];d=+x[3];}
 else return null;
 const iso=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
 return safeCalendarDate(iso)?iso:null;
}
const paidEnd=status=>{const x=/Ödənilmiş müddətin sonu:\s*(.+)$/im.exec(cell(status));return x?parseSheetDate(x[1].trim()):null;};

// rows: sheet rows after the header (A..H). Sheet row number = index + 2.
export function parseSheetImport(rows){
 const accounts=new Map(),problems=[];
 (rows||[]).forEach((r,i)=>{
  const line=i+2,[A,B,C,D,E,F]=r||[];
  if(blank(B)&&blank(C))return;// separator rows
  const email=cell(C).toLowerCase(),room=/^(.+?)\s*·\s*(\d{4})$/.exec(cell(B));
  if(!emailPattern.test(email))return problems.push({line,reason:'Gmail düzgün deyil'});
  if(!room)return problems.push({line,reason:'Otaq adı və PIN "ad · 1234" formatında deyil'});
  if(blank(D))return problems.push({line,reason:'Şifrə boşdur'});
  let customerId=null;
  if(!blank(A)){if(!/^\d{1,12}$/.test(cell(A)))return problems.push({line,reason:'Müştəri ID-si düzgün deyil'});customerId=cell(A);}
  let acc=accounts.get(email);
  if(!acc){acc={email,password:cell(D),dateE:null,dateF:null,rooms:[]};accounts.set(email,acc);}
  if(acc.password!==cell(D))return problems.push({line,reason:'Eyni Gmail üçün fərqli şifrə'});
  const name=room[1].trim();
  if(acc.rooms.some(x=>x.name.toLowerCase()===name.toLowerCase()))return problems.push({line,reason:'Bu Gmail-də eyni adlı otaq təkrarlanır'});
  if(acc.rooms.length>=5)return problems.push({line,reason:'Bir Gmail-də 5-dən çox otaq'});
  const e=parseSheetDate(E),f=paidEnd(F);
  if(!blank(E)&&!e)problems.push({line,reason:'Bitmə tarixi oxunmadı'});
  if(e&&(!acc.dateE||e>acc.dateE))acc.dateE=e;
  if(f&&(!acc.dateF||f>acc.dateF))acc.dateF=f;
  acc.rooms.push({line,name,pin:room[2],customerId});
 });
 return {accounts:[...accounts.values()],problems};
}
const fingerprint=rows=>crypto.createHash('sha256').update(JSON.stringify(rows||[])).digest('hex').slice(0,32);

async function customersByNumber(db,numbers){
 if(!numbers.length)return new Map();
 const {rows}=await db.query(`select member_number::text n,user_id from ${S}community_member_numbers where member_number::text=any($1::text[])`,[numbers]);
 return new Map(rows.map(r=>[r.n,r.user_id]));
}

// Preview: counts, problems, and both candidate dates per Gmail. No writes, no passwords.
export async function previewSheetImport(pool,rows){
 const {accounts,problems}=parseSheetImport(rows);
 const found=await customersByNumber(pool,[...new Set(accounts.flatMap(a=>a.rooms.map(r=>r.customerId)).filter(Boolean))]);
 const all=[...problems];let sold=0,free=0;
 for(const a of accounts)for(const r of a.rooms){
  if(!r.customerId){free++;continue;}
  if(found.has(r.customerId))sold++;else all.push({line:r.line,reason:'Müştəri ID-si '+r.customerId+' tapılmadı — otaq idxal olunmayacaq'});
 }
 all.sort((a,b)=>a.line-b.line);
 return {fingerprint:fingerprint(rows),gmails:accounts.length,rooms:accounts.reduce((n,a)=>n+a.rooms.length,0),sold,free,problems:all,
  accounts:accounts.map(a=>({email:a.email,rooms:a.rooms.length,sold:a.rooms.filter(r=>r.customerId).length,dateE:a.dateE,dateF:a.dateF}))};
}

async function upsertAccount(c,security,secret,actor,{email,password,endsOn}){
 const key=accountKey(secret,email);
 const groups=(await c.query(`select id,account_cipher from ${G} where account_key=$1 order by ends_on desc,created_at desc,id for update`,[key])).rows;
 if(!groups.length){
  const id=crypto.randomUUID();
  await c.query(`insert into ${G}(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by) values($1,$2,$3,$4,$5,$6,$7)`,
   [id,digest(secret,['netflix-registry',id]),key,security.encryptSecret(JSON.stringify({id,email,password})),shiftCalendarDays(endsOn,-30),endsOn,actor]);
  return {id,key};
 }
 for(const g of groups){const a=JSON.parse(security.decryptSecret(g.account_cipher));if(a.id!==g.id)throw Error('ROOM_ACCOUNT_REFERENCE_MISMATCH');
  if(a.password!==password)await c.query(`update ${G} set account_cipher=$2 where id=$1`,[g.id,security.encryptSecret(JSON.stringify({...a,password}))]);}
 await c.query(`update ${G} set ends_on=$2::date,starts_on=least(starts_on,$2::date-1) where id=$1`,[groups[0].id,endsOn]);
 return {id:groups[0].id,key};
}

// Import: source 'E' (Bitmə tarixi) or 'F' (Ödənilmiş müddətin sonu), chosen by the admin.
export async function importSheet(pool,security,secret,catalog,actor,rows,{source,fingerprint:expected}={}){
 if(source!=='E'&&source!=='F')throw fail(400,'Bitmə tarixinin hansı sütundan götürüləcəyini seçin.');
 if(expected&&expected!==fingerprint(rows))throw fail(409,'Cədvəl önizləmədən sonra dəyişib. Önizləməni yeniləyin.');
 const {accounts,problems}=parseSheetImport(rows);
 const product=(catalog?.products||[]).find(p=>p.id==='netflix');
 const c=await pool.connect();
 try{
  await c.query('begin');
  const found=await customersByNumber(c,[...new Set(accounts.flatMap(a=>a.rooms.map(r=>r.customerId)).filter(Boolean))]);
  const owner=(await c.query(`select user_id from ${S}owner_identity where id=true`)).rows[0];
  const all=[...problems];let gmails=0,rooms=0,bound=0;
  const message=found.size?((await readProductMessages(c,security,['netflix'])).get('netflix')??''):'';
  for(const a of accounts){
   const endsOn=source==='E'?a.dateE:a.dateF;
   if(!endsOn){all.push({line:a.rooms[0].line,reason:a.email+': seçilmiş sütunda tarix yoxdur — Gmail idxal olunmadı'});continue;}
   const g=await upsertAccount(c,security,secret,actor,{email:a.email,password:a.password,endsOn});gmails++;
   for(const r of a.rooms){
    const userId=r.customerId?found.get(r.customerId):null;
    if(r.customerId&&!userId){all.push({line:r.line,reason:'Müştəri ID-si '+r.customerId+' tapılmadı — otaq idxal olunmadı'});continue;}
    let unit=(await c.query(`select u.id,u.pin_cipher,u.delivery_id,u.legacy_assignment_id,l.user_id legacy_user,
      (select o.user_id from ${S}customer_order_deliveries d join ${S}community_order_owners o on o.order_id=d.order_id where d.id=u.delivery_id) order_user
     from ${U} u left join ${L} l on l.id=u.legacy_assignment_id where u.account_key=$1 and u.room_key=$2 and u.deleted_at is null for update of u`,[g.key,r.name.toLowerCase()])).rows[0];
    if(!unit){
     const id=crypto.randomUUID();
     await c.query(`insert into ${U}(id,group_id,account_key,room_name,room_key,pin_cipher,stock_ends_on,availability) values($1,$2,$3,$4,$5,$6,$7,'available')`,
      [id,g.id,g.key,r.name,r.name.toLowerCase(),security.encryptSecret(JSON.stringify({id,pin:r.pin})),endsOn]);
     unit={id};
    }else{
     const sold=unit.delivery_id||unit.legacy_assignment_id,holder=unit.legacy_user||unit.order_user||null;
     if(sold&&userId&&holder!==userId){all.push({line:r.line,reason:'Otaq artıq başqa müştəriyə bağlıdır — dəyişdirilmədi'});continue;}
     if(sold&&!userId){all.push({line:r.line,reason:'Otaq saytda satılıb, cədvəldə müştəri ID-si yoxdur — dəyişdirilmədi'});continue;}
     if(JSON.parse(security.decryptSecret(unit.pin_cipher)).pin!==r.pin&&!sold)
      await c.query(`update ${U} set pin_cipher=$2 where id=$1`,[unit.id,security.encryptSecret(JSON.stringify({id:unit.id,pin:r.pin}))]);
     await c.query(`update ${U} set stock_ends_on=$2 where id=$1`,[unit.id,endsOn]);
     if(sold){
      if(unit.legacy_assignment_id)await c.query(`update ${L} set paid_until=$2 where id=$1`,[unit.legacy_assignment_id,endsOn]);
      rooms++;bound++;continue;
     }
    }
    rooms++;
    if(!userId)continue;
    if(!owner)throw fail(403,'Sahib-admin təsdiqi tələb olunur.');
    if(!product)throw fail(409,'Netflix Şəxsi kataloqda tapılmadı.');
    // The room shows in the customer's Sifarişlərim / Abunəliklərim; it ends on the Gmail date.
    const assignment=crypto.randomUUID();
    await c.query(`insert into ${L}(id,room_id,user_id,paid_until,product_title,image,message_cipher,actor_id) values($1,$2,$3,$4,$5,$6,$7,$8)`,
     [assignment,unit.id,userId,endsOn,product.title,product.image||'',security.encryptSecret(JSON.stringify({id:assignment,order:assignment,line:0,message})),owner.user_id]);
    if((await c.query(`select 1 from information_schema.columns where table_schema='mirpanel_community' and table_name='netflix_room_legacy' and column_name='order_number'`)).rowCount){
     const number=(await c.query('update public.payment_order_number_counter set last_number=last_number+1 where id=true returning last_number::text n')).rows[0]?.n;
     if(number)await c.query(`update ${L} set order_number=$2 where id=$1`,[assignment,number]);
    }
    await c.query(`update ${U} set legacy_assignment_id=$2 where id=$1 and delivery_id is null`,[unit.id,assignment]);
    bound++;
   }
  }
  all.sort((a,b)=>a.line-b.line);
  await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'netflix.sheet_import','netflix_account','sheet',$2)`,
   [actor,{gmails,rooms,bound,problems:all.length,source}]);
  await c.query('commit');
  return {gmails,rooms,bound,problems:all,message:`${gmails} Gmail, ${rooms} otaq idxal olundu, ${bound} satılmış otaq müştəriyə bağlandı, ${all.length} problemli sətir`};
 }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
}

// Admin dispatcher (POST /api/admin/payment-ready-stock {netflixSheetImport:{action}}).
export async function netflixSheetImport(pool,security,secret,catalog,actor,input,{readRows}={}){
 const read=readRows||(async()=>{const {restockSheetRows}=await import('./netflix-restock-history.mjs');return restockSheetRows({fresh:true});});
 const rows=await read();
 if(input?.action==='preview')return previewSheetImport(pool,rows);
 if(input?.action==='import')return importSheet(pool,security,secret,catalog,actor,rows,input);
 throw fail(400,'Əməliyyat seçin.');
}
