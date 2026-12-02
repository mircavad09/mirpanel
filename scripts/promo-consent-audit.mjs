import fs from 'node:fs';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
const key=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)[1].trim().replace(/^['"]|['"]$/g,'');
const response=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+key}});
if(!response.ok)throw Error('Render '+response.status);
const env=Object.fromEntries((await response.json()).map(x=>[x.envVar.key,x.envVar.value]));
const pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},options:'-c search_path=mirpanel_community,public -c default_transaction_read_only=on -c statement_timeout=15000',max:1});
try{
 console.log(JSON.stringify({mailConfigurationKeys:Object.keys(env).filter(k=>/RESEND|MAIL|NEWSLETTER|MARKETING/.test(k))}));
 console.log(JSON.stringify({classification:(await pool.query(`select count(*)::int total,count(*) filter(where coalesce(p.blocked,false))::int blocked,count(*) filter(where not coalesce(p.blocked,false) and u.email !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+\\.[^[:space:]<>@]+$')::int invalid,count(*) filter(where not coalesce(p.blocked,false) and u.email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+\\.[^[:space:]<>@]+$')::int no_marketing_consent,count(distinct lower(trim(u.email)))::int unique_addresses from "user" u left join community_profiles p on p.user_id=u.id`)).rows}));
 const columns=(await pool.query("select table_schema,table_name,column_name,data_type from information_schema.columns where table_schema in('public','mirpanel_community') and (column_name ~* 'email|marketing|newsletter|consent|unsubscribe|suppress|blocked|banned' or table_name ~* 'campaign|marketing|newsletter|suppression') order by 1,2,ordinal_position")).rows;
 console.log(JSON.stringify({columns}));
 console.log(JSON.stringify({users:(await pool.query('select count(*)::int total from mirpanel_community."user"')).rows}));
 console.log(JSON.stringify({gate:(await pool.query("select value from verification where id='mirpanel-resend-sending-gate'")).rows}));
 console.log(JSON.stringify({queued:(await pool.query("select state,count(*)::int n from customer_order_mail group by state")).rows}));
 console.log(JSON.stringify({verificationTypes:(await pool.query("select split_part(identifier,':',1) kind,count(*)::int n from verification where identifier ~* 'marketing|campaign|newsletter|promo|unsubscribe|suppres' group by 1")).rows}));
 for(const path of ['/contacts?limit=1','/broadcasts?limit=100','/emails?limit=1']){
  const r=await fetch('https://api.resend.com'+path,{headers:{Authorization:'Bearer '+env.ORDER_MAIL_RESEND_API_KEY}});const d=await r.json().catch(()=>({}));
  console.log(JSON.stringify({providerPath:path,status:r.status,keys:Object.keys(d),rows:d.data?.length,hasMore:d.has_more,error:r.ok?undefined:d.name,items:path.startsWith('/broadcasts')?d.data?.map(x=>({id:x.id,name:x.name,status:x.status,created_at:x.created_at})):undefined}));
 }
}finally{await pool.end();}
