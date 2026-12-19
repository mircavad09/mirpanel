import {open,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renewalExpiryDryRun} from '../mirpanel-admin/community/scheduled-renewals.mjs';

const csv=value=>'"'+String(value??'').replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"';
const root=await realpath(fileURLToPath(new URL('..',import.meta.url)));
const [output]=process.argv.slice(2);
const connectionString=process.env.PG_DUMP_DATABASE_URL||process.env.DATABASE_URL||process.env.COMMUNITY_DATABASE_URL;
if(!output||!isAbsolute(output)||!output.toLowerCase().endsWith('.csv')||!connectionString){
 console.error('Mütləq CSV yolu və mövcud baza əlaqəsi tələb olunur.');
 process.exitCode=2;
}else{
 const {Pool}=createRequire(new URL('../mirpanel-admin/package.json',import.meta.url))('pg');
 const pool=new Pool({connectionString,max:1,connectionTimeoutMillis:5000,statement_timeout:25000});
 try{
  const parent=await realpath(dirname(output)),rel=relative(root,parent);
  if(!rel||(rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel)))throw Error('OUTPUT_INSIDE_REPO');
  const data=await renewalExpiryDryRun(pool);
  const header=['order_code','product','customer_number','previous_order_code','stored_last_paid_on','first_delivery_last_paid_on','chain_last_paid_on','releases_at','decision','conflict'];
  const rows=data.map(r=>[r.code,r.product,r.customerNumber,r.sourceCode,r.dates.saved,r.dates.delivery,r.dates.chain,r.releaseAt,r.queue,r.conflict].map(csv).join(','));
  const file=await open(resolve(output),'wx',0o600);
  try{await file.writeFile([header.join(','),...rows].join('\n')+'\n');}finally{await file.close();}
  console.log('CSV yazıldı; yoxlanan sifariş: '+data.length);
 }catch(e){
  console.error(e.message==='OUTPUT_INSIDE_REPO'?'CSV repodan kənarda olmalıdır.':'Quru yoxlama alınmadı; bağlantını və çıxış yolunu yoxlayın.');
  process.exitCode=1;
 }finally{await pool.end();}
}
