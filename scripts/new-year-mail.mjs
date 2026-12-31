// The only way to start the New Year letter: writes one one-use command that the live server takes within 30 seconds.
// node scripts/new-year-mail.mjs status | count | test | stop | send --owner-said=göndər | continue --owner-said=göndər --complaints=0
// Prints numbers only, never a name or an address.
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {commandId,summaryId,letterCounts} from '../mirpanel-admin/community/new-year-mail.mjs';
import {readMarketing,writeMarketing} from '../mirpanel-admin/community/marketing-mail.mjs';
const [action='status',...rest]=process.argv.slice(2),option=name=>rest.find(x=>x.startsWith(`--${name}=`))?.split('=')[1];
if(!['status','count','test','stop','send','continue'].includes(action))throw Error('UNKNOWN_ACTION');
const url=process.env.DATABASE_URL,pool=new pg.Pool({connectionString:url,max:1,ssl:/localhost|127\.0\.0\.1/.test(url)?undefined:{rejectUnauthorized:false}});
try{
 if(action!=='status'){
  await writeMarketing(pool,commandId,{action,at:new Date().toISOString(),ownerSaid:option('owner-said'),...(option('complaints')!==undefined?{complaints:Number(option('complaints'))}:{})});
  for(let i=0;i<45&&await readMarketing(pool,commandId);i++)await new Promise(r=>setTimeout(r,1000));
  if(await readMarketing(pool,commandId)){await pool.query('delete from mirpanel_community.verification where id=$1',[commandId]);console.log('The server did not take the command; it was removed.');}
  else await new Promise(r=>setTimeout(r,6000));
 }
 const {list,result,action:last,at}=await readMarketing(pool,summaryId)||{};
 console.log(JSON.stringify({last,result,at,list,now:await letterCounts(pool)},null,1));
}finally{await pool.end();}
