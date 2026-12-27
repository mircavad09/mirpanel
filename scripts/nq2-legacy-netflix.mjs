import {readFile,writeFile,stat,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {convertLegacyMonthly,validateLegacyBatch} from '../mirpanel-admin/netflix-legacy-monthly.mjs';

const [mode,approval,backup,planFile,report]=process.argv.slice(2);
const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const outside=path=>isAbsolute(path)&&(isAbsolute(relative(root,path))||relative(root,path).startsWith('..'+sep));
const reject=()=>{throw Error('NQ2_OPERATOR_INPUT_INVALID');};
try{
 if(!['dry-run','apply'].includes(mode)||![approval,backup,planFile,...(mode==='apply'?[report]:[])].every(p=>p&&outside(p))||
  !process.env.DATABASE_URL||!process.env.NQ2_PG_RESTORE||(await stat(backup)).size<1_000_000)reject();
 const index=execFileSync(process.env.NQ2_PG_RESTORE,['--list',backup],{encoding:'utf8',stdio:['ignore','pipe','ignore']});
 if(!['payment_orders','netflix_room_legacy','netflix_room_units','wallet_ledger','payment_audit_log'].every(table=>new RegExp('TABLE DATA \\S+ '+table+' ').test(index)))reject();
 const source=await readFile(approval,'utf8');
 const rows=source.split(/\r?\n/).flatMap(line=>{
  const match=/^(\d+)\s*\|\s*(\d+)\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d+),(\d{2})\s*\|\s*(\d{4}-\d{2}-\d{2}|dəyişmir)\s*$/.exec(line);
  if(!match)return [];
  const [,code,member,oldExpiry,whole,fraction,end]=match;
  return [{code,member,oldExpiry,expiresOn:end==='dəyişmir'?oldExpiry:end,cents:Number(whole)*100+Number(fraction),release:false}];
 });
 const roomApproval=/^1\. 2-ci otaq: №(\d+)-in qaytarılması/m.exec(source);
 const release=rows.find(row=>row.code===roomApproval?.[1]);if(!release)reject();release.release=true;
 validateLegacyBatch(rows);
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:7000});
 let results;
 try{
  const stored=mode==='apply'?JSON.parse(await readFile(planFile,'utf8')):null;
  if(stored&&(stored.backup!==backup||JSON.stringify(stored.input)!==JSON.stringify(rows)))reject();
  results=[];
  for(const input of rows){
   const prior=stored?.results.find(q=>q.code===input.code);
   if(stored&&(!prior||prior.review)){results.push({...input,review:prior?.review||'Dry-run nəticəsi yoxdur.'});continue;}
   try{results.push(await convertLegacyMonthly(pool,input,{apply:!!stored,quote:prior}));}
   catch(e){if(e.code!=='LEGACY_REVIEW')throw e;results.push({...input,review:e.message});}
  }
 }finally{await pool.end();}
 if(mode==='dry-run')await writeFile(planFile,JSON.stringify({backup,input:rows,results},null,2),{flag:'wx'});
 if(mode==='apply'){
  const amount=n=>n==null?'':(n/100).toFixed(2).replace('.',',');
  const table=[['Sifariş №','Müştəri ID','Qaytarılan ₼','Balans əvvəl','Balans sonra','Yeni bitmə','Status','Qeyd'],
   ...results.map(r=>[r.code,r.member,amount(r.review?0:r.cents),amount(r.before),amount(r.after),r.review?'':r.expiresOn,
    r.review?'Əl ilə baxılmalı':'Tamamlandı',r.review||(r.replayed?'Təkrar yazılış yoxdur.':'')])];
  await writeFile(report,'\uFEFF'+table.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n',{flag:'wx'});
 }
 console.log(JSON.stringify({mode,ready:results.filter(r=>!r.review).length,review:results.filter(r=>r.review).map(r=>({code:r.code,reason:r.review})),
  newCredits:mode==='apply'?results.filter(r=>r.ledgerId&&!r.replayed).length:0,totalCents:results.filter(r=>!r.review&&!r.replayed).reduce((n,r)=>n+r.cents,0)}));
}catch(e){console.error('NQ2_STOP '+(e.code||e.message==='NQ2_OPERATOR_INPUT_INVALID'&&e.message||e.name));process.exitCode=1;}
