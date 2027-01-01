import fs from 'node:fs';
import {randomBytes,randomUUID} from 'node:crypto';
import {ensureSchema} from './community/schema-setup.mjs';
import {withDatabaseTransaction} from './database-pool.mjs';

// "Xidmət ödənişləri": when Render, Supabase, Resend, Cloudflare and the domain have to be paid. Nothing is paid
// or marked by hand: a date moves only when a paid receipt arrives by mail or the public domain record changes.
const S='mirpanel_community.',DOMAIN='mirpanel.com',HOUR=3600000;
const RDAP='https://rdap.verisign.com/com/v1/domain/'+DOMAIN;
const schema=fs.readFileSync(new URL('./service-payments.sql',import.meta.url),'utf8');
export const ensureServicePayments=pool=>ensureSchema(pool,'service-payments',schema,{
 seed:c=>c.query(`insert into ${S}service_payment_setup(id,address) values(true,$1) on conflict do nothing`,[randomBytes(16).toString('hex')])});

// The payment pages, from each company's own documentation. Never taken from a message or the database.
export const SERVICES={
 render:{name:'Render',note:'Saytın serveri',url:'https://dashboard.render.com/billing'},
 supabase:{name:'Supabase',note:'Məlumat bazası',url:'https://supabase.com/dashboard/org/_/billing'},
 resend:{name:'Resend',note:'Məktublar',url:'https://resend.com/settings/billing'},
 cloudflare:{name:'Cloudflare',note:'Saytın ünvanı və sürəti',url:'https://dash.cloudflare.com/?to=/:account/billing'},
 domain:{name:'Domen: '+DOMAIN,note:'Spaceship · illik',url:'https://www.spaceship.com/application/domain-list-application/'},
};

// ---- dates: whole days of Asia/Baku (UTC+4 all year) as YYYY-MM-DD ----
export const bakuDate=at=>new Date(new Date(at).getTime()+4*HOUR).toISOString().slice(0,10);
const bakuHour=at=>new Date(new Date(at).getTime()+4*HOUR).getUTCHours();
export const daysUntil=(due,today)=>Math.round((Date.parse(due)-Date.parse(today))/86400000);
const inMonth=(year,month,day)=>new Date(Date.UTC(year,month,Math.min(day,new Date(Date.UTC(year,month+1,0)).getUTCDate()))).toISOString().slice(0,10);
// Cloudflare bills every 30 days, so its real day slowly comes before the kept one.
const EARLY={cloudflare:7};
// The next payment day after a receipt of `date`: the payment day nearest before it (or a few days after it,
// when it was paid early) is the one that was paid. So a late payment does not move the day, and an extra
// receipt in the middle of a period gives the date that is already known.
export function nextDue(service,anchor,date){
 const [y,m]=date.split('-').map(Number);
 if(service==='render')return inMonth(y,m,1);
 const latest=new Date(Date.parse(date)+(EARLY[service]??3)*86400000).toISOString().slice(0,10),[ly,lm]=latest.split('-').map(Number);
 return inMonth(ly,lm-1,anchor)<=latest?inMonth(ly,lm,anchor):inMonth(ly,lm-1,anchor);
}

// ---- which message is a paid receipt ----
const senders={render:['render.com'],supabase:['supabase.com','supabase.io'],resend:['resend.com'],cloudflare:['cloudflare.com']};
// Senders that write for many companies: the company must be named in the subject or in the sender's name.
const shared=['stripe.com','paddle.com'];
const names={render:'render(?: services)?',supabase:'supabase',resend:'resend|plus five five',cloudflare:'cloudflare'};
const under=(domain,roots)=>roots.some(root=>domain===root||domain.endsWith('.'+root));
const paid=/\byour (?:[\w.,&-]+ ){0,4}receipt\b(?= from| for| \W*[\d#[(]|\s*$)|^(?:[\w.,&-]+ ){0,4}receipt (?:from|for|#|\[|\d)|^(?:(?:your )?(?:render|supabase|resend|cloudflare) )?payment receipt\b|\bpayment (?:was |has been |is )?(?:received|successful|succeeded|confirmed|processed|confirmation)\b|\b(?:received|processed) your payment\b|\bthank(?:s| you) for your payment\b|\bpurchase confirmation\b|\binvoice\b.{0,40}\b(?:is |was |has been )?paid\b|\bpaid invoice\b/i;
const notPaid=/fail|declin|unsuccessful|n[’']t\b|\bnot\b|\bunable\b|action (?:is |may be )?(?:required|needed)|upcoming|\bdue\b|unpaid|\bremind|expir|refund|credit note|\bupdate\b|\bverify\b|\bwill\b|attempt|problem|issue with|retry|cancel|\bvoid|pending|dispute|\?|\bhow\b|\bnew\b|introducing|template|webinar|% off|\bsample\b|\btest\b/i;
export function readSender(from){
 const text=String(from||'').trim(),match=/^(.*?)<([^<>\s]+)>$/s.exec(text),address=(match?match[2]:text).toLowerCase();
 return {address,name:match?match[1].replace(/["']/g,'').trim():'',domain:/^[^@\s]+@([a-z0-9.-]+)$/.exec(address)?.[1]||''};
}
export function readReceipt(from,subject){
 const sender=readSender(from),text=String(subject||'').replace(/\s+/g,' ').trim();
 if(!paid.test(text)||notPaid.test(text))return null;
 for(const [service,roots] of Object.entries(senders))if(under(sender.domain,roots))return service;
 if(!under(sender.domain,shared))return null;
 const named=Object.keys(names).filter(service=>new RegExp(`\\b(?:from|to|your) (?:${names[service]})\\b|^(?:${names[service]})\\b(?= (?:payment )?(?:receipt|payment|invoice)\\b)`,'i').test(text)
  ||new RegExp(`^(?:${names[service]})\\b`,'i').test(sender.name));
 return named.length===1?named[0]:null;
}
// Gmail asks the new address once whether it agrees to receive the forwarded letters.
const gmailCode=(from,subject)=>readSender(from).address==='forwarding-noreply@google.com'?{code:/\(#?(\d{6,12})\)/.exec(subject||'')?.[1]||null}:null;

// A signed `email.received` event. Another address is refused silently: true means "do not send it again".
export async function receiveServiceMail(pool,mail){
 await ensureServicePayments(pool);
 const local=mail.recipients.map(to=>readSender(to).address.split('@')[0]);
 const {rows:[setup]}=await pool.query(`select address from ${S}service_payment_setup where id`);
 if(!setup||!local.includes(setup.address))return true;
 const gmail=gmailCode(mail.from,mail.subject),service=gmail?null:readReceipt(mail.from,mail.subject),{domain}=readSender(mail.from);
 const subject=String(mail.subject||'').replace(/[\u0000-\u001f\u007f]+/g,' ').trim().slice(0,200);
 await withDatabaseTransaction(pool,async c=>{
  const kind=gmail?'gmail':service?'receipt':'unknown';
  // Somebody who learned the address cannot fill the table.
  if(kind==='unknown'&&(await c.query(`select count(*)::int n from ${S}service_payment_mails where kind='unknown' and stored_at>now()-interval '1 day'`)).rows[0].n>=200)return;
  const added=await c.query(`insert into ${S}service_payment_mails(id,kind,service,sender_domain,subject,code,received_at) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
   [mail.id,kind,service,domain.slice(0,120),kind==='unknown'?subject:null,gmail?.code??null,mail.at]);
  if(!added.rowCount||!service)return;
  const {rows:[row]}=await c.query(`select due_on::text due,anchor_day from ${S}service_payments where id=$1 for update`,[service]);
  const date=bakuDate(mail.at),anchor=row.anchor_day??Number(date.slice(8)),next=nextDue(service,anchor,date);
  await c.query(`update ${S}service_payments set anchor_day=$2,due_on=greatest(due_on,$3::date),receipt_at=greatest(receipt_at,$4::timestamptz),updated_at=clock_timestamp() where id=$1`,[service,anchor,next,mail.at]);
 });
 return true;
}

// ---- the domain: the registry's public record ----
export async function readDomainDate(fetcher=fetch){
 const response=await fetcher(RDAP,{headers:{Accept:'application/rdap+json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('RDAP_STATUS');
 const text=await response.text();if(text.length>200000)throw Error('RDAP_SIZE');
 const data=JSON.parse(text);
 if(String(data.ldhName).toLowerCase()!==DOMAIN)throw Error('RDAP_NAME');
 const at=Date.parse(data.events?.find(x=>x.eventAction==='expiration')?.eventDate);
 if(!Number.isFinite(at))throw Error('RDAP_DATE');
 // After the last day the registry adds a year by itself for 45 days, also when nobody has paid.
 return {date:bakuDate(at),grace:(data.status||[]).some(x=>/^auto renew period$/i.test(x))};
}

const stateOf=(id,row,today)=>{
 if(!row.due)return 'waiting';
 const days=daysUntil(row.due,today);
 return days<=1?'due':id==='domain'||row.receipt_at?'paid':'waiting';
};
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
export const dayName=date=>Number(date.slice(8))+' '+months[Number(date.slice(5,7))-1];
// "Ödəniş günü 1 fevraldır": the ending follows the last vowel.
const isDay=date=>{const name=dayName(date),vowel=name.match(/[aeəiıoöuü]/g).at(-1);return name+'d'+({a:'ı',ı:'ı',o:'u',u:'u',ö:'ü',ü:'ü'}[vowel]||'i')+'r';};
export const pushText=(id,due,days)=>({title:`${SERVICES[id].name}: ${days} gün qalıb`,body:`Ödəniş günü ${isDay(due)}. Basın, yeniləyin.`});

const receivingDomain=value=>{
 const text=String(value||'').trim().toLowerCase().replace(/^[^@\s]*@/,'');
 if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.resend\.app$/.test(text))throw Object.assign(Error('Ünvan ….resend.app ilə bitməlidir. Onu Resend-də «Receiving address» bölməsindən köçürün.'),{status:400});
 return text;
};

export function createServicePayments({pool:loadPool,workerPool=loadPool,push,fetcher=(...args)=>fetch(...args),now=Date.now}){
 let timer,running;
 async function view(){
  const pool=await loadPool();await ensureServicePayments(pool);
  const {rows:[data]}=await pool.query(`select
   (select json_agg(json_build_object('id',id,'due',due_on::text,'receipt_at',receipt_at)) from ${S}service_payments) services,
   (select json_build_object('address',address,'domain',domain) from ${S}service_payment_setup where id) setup,
   (select count(*)::int from ${S}service_payment_mails where kind='unknown') unknown,
   (select json_agg(x) from(select sender_domain "from",subject,received_at at from ${S}service_payment_mails where kind='unknown' order by stored_at desc limit 50)x) mails,
   (select json_build_object('code',code,'until',stored_at+interval '1 hour') from ${S}service_payment_mails where kind='gmail' and stored_at>now()-interval '1 hour' order by stored_at desc limit 1) gmail`);
  const today=bakuDate(now());
  const services=data.services.map(row=>{const {name,note,url}=SERVICES[row.id],state=stateOf(row.id,row,today);
   return {id:row.id,name,note,due:row.due,date:row.due&&dayName(row.due),days:row.due?daysUntil(row.due,today):null,state,...(state==='due'?{url}:{})};})
   .sort((a,b)=>(a.days??Infinity)-(b.days??Infinity)||a.name.localeCompare(b.name));
  return {today:dayName(today),services,due:services.filter(x=>x.state==='due').length,unknown:{count:data.unknown,items:data.mails||[]},
   setup:{domain:data.setup.domain,address:data.setup.domain?data.setup.address+'@'+data.setup.domain:null,gmail:data.gmail}};
 }
 // The caller has already checked that this is the owner.
 async function handle({request,response,json,body}){
  response.setHeader?.('Cache-Control','private, no-store');
  if(request.method==='POST'){
   const domain=receivingDomain((await body(request,2000)).domain),pool=await loadPool();
   await ensureServicePayments(pool);
   await pool.query(`update ${S}service_payment_setup set domain=$1 where id`,[domain]);
  }
  return json(response,200,await view());
 }
 async function domain(pool){
  const {rows:[row]}=await pool.query(`select due_on::text due,checked_at>$1::timestamptz-interval '23 hours 30 minutes' fresh from ${S}service_payments where id='domain'`,[new Date(now())]);
  if(row.fresh)return;
  let found;
  try{found=await readDomainDate(fetcher);}catch{console.warn('SERVICE_DOMAIN_DATE_UNAVAILABLE');return;}
  const keep=found.grace&&row.due&&found.date>row.due;
  await pool.query(`update ${S}service_payments set due_on=$1,checked_at=$2,updated_at=clock_timestamp() where id='domain'`,[keep?row.due:found.date,new Date(now())]);
 }
 async function notices(pool){
  if(!push||bakuHour(now())<10)return;
  const today=bakuDate(now());
  const {rows}=await pool.query(`select id,due_on::text due,due_on-$1::date days from ${S}service_payments where due_on-$1::date in(1,2)`,[today]);
  if(!rows.length)return;
  const devices=await push.ownerDevices();
  if(!devices.length)return;
  for(const {id,due,days} of rows){
   // The claim is written first and only while the date still stands: no second notice after a restart,
   // from a second server or after a receipt.
   const claim=await pool.query(`insert into ${S}service_payment_pushes as p(service,due_on,stage,state) select id,due_on,$3,'sending' from ${S}service_payments where id=$1 and due_on=$2
    on conflict(service,due_on,stage) do update set state='sending',attempts=p.attempts+1,updated_at=clock_timestamp() where p.state='retry' and p.attempts<3 returning 1`,[id,due,days]);
   if(!claim.rowCount)continue;
   const result=await push.sendOwner(devices,{kind:'service',id:randomUUID(),...pushText(id,due,days)});
   await pool.query(`update ${S}service_payment_pushes set state=$4,updated_at=clock_timestamp() where service=$1 and due_on=$2 and stage=$3`,[id,due,days,result]);
  }
 }
 const tick=()=>running??=(async()=>{
  const pool=await workerPool();await ensureServicePayments(pool);
  await domain(pool);await notices(pool);
 })().catch(()=>console.warn('SERVICE_PAYMENTS_CHECK_FAILED')).finally(()=>{running=null;});
 return {handle,view,tick,start(){timer??=setInterval(()=>void tick(),HOUR);timer.unref?.();void tick();},async stop(){clearInterval(timer);timer=null;await running;}};
}
