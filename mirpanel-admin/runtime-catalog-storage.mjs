import pg from 'pg';
import {ensureSchema} from './community/schema-setup.mjs';
import {guardPoolErrors} from './pool-recovery.mjs';
const schema=`create table if not exists mirpanel_community.runtime_catalog_snapshots(namespace text not null,version text not null,source text not null check(octet_length(source)<=12000000),verified_at timestamptz not null,primary key(namespace,version));
alter table mirpanel_community.runtime_catalog_snapshots enable row level security;
revoke all on mirpanel_community.runtime_catalog_snapshots from public,anon,authenticated;`;
export function createCatalogStorage(env){
 if(!env.COMMUNITY_DATABASE_URL)return null;
 const pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:env.COMMUNITY_TEST==='true'?false:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},max:1,connectionTimeoutMillis:4000,statement_timeout:5000,query_timeout:6000,idleTimeoutMillis:4000,keepAlive:true,keepAliveInitialDelayMillis:4000});guardPoolErrors(pool,'CATALOG_DATABASE');
 const namespace=(env.MIRPANEL_GITHUB_REPO||'mircavad09/mirpanel')+':'+(env.MIRPANEL_GITHUB_BRANCH||'main');let ready,savedVersion,lastTouch=0;
 // Schema setup is a bounded startup/version task, never a per-request DDL.
 const readOnly=env.MIRPANEL_RUNTIME_ROLE==='standby';
 const initialize=()=>readOnly?Promise.resolve():ready??=ensureSchema(pool,'runtime-catalog-v1',schema).catch(e=>{ready=null;throw e;});
 return {async load(){await initialize();const r=await pool.query('select version as sha,source,verified_at as "verifiedAt" from mirpanel_community.runtime_catalog_snapshots where namespace=$1 order by verified_at desc limit 1',[namespace]);if(r.rows[0]){savedVersion=r.rows[0].sha;lastTouch=Date.parse(r.rows[0].verifiedAt);}return r.rows[0]||null;},
 async save(file){if(readOnly)throw Error('STANDBY_SNAPSHOT_WRITE_BLOCKED');await initialize();const stamp=Date.parse(file.verifiedAt);if(savedVersion===file.sha){if(stamp-lastTouch<300000)return;await pool.query('update mirpanel_community.runtime_catalog_snapshots set verified_at=$3 where namespace=$1 and version=$2',[namespace,file.sha,file.verifiedAt]);lastTouch=stamp;return;}await pool.query('insert into mirpanel_community.runtime_catalog_snapshots(namespace,version,source,verified_at) values($1,$2,$3,$4) on conflict(namespace,version) do update set verified_at=excluded.verified_at',[namespace,file.sha,file.source,file.verifiedAt]);savedVersion=file.sha;lastTouch=stamp;await pool.query('delete from mirpanel_community.runtime_catalog_snapshots where namespace=$1 and version not in(select version from mirpanel_community.runtime_catalog_snapshots where namespace=$1 order by verified_at desc limit 5)',[namespace]);},async close(){await pool.end();}};
}
