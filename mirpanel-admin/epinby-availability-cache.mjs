// Only public availability/contract evidence, never prices, keys or orders.
export function createEpinbyAvailabilityCache(pool){
 let installed;
 async function db(){const c=await pool();if(!installed){installed=c.query(`create table if not exists mirpanel_community.epinby_availability_cache(scope text primary key,credential_version text not null,checked_at timestamptz not null,products jsonb not null);alter table mirpanel_community.epinby_availability_cache enable row level security;revoke all on mirpanel_community.epinby_availability_cache from public,anon,authenticated`).catch(e=>{installed=null;throw e;});}await installed;return c;}
 return {
  async load(version){return (await(await db()).query('select scope,checked_at,products from mirpanel_community.epinby_availability_cache where credential_version=$1',[String(version)])).rows;},
  async save(scope,version,checkedAt,products){await(await db()).query(`insert into mirpanel_community.epinby_availability_cache(scope,credential_version,checked_at,products) values($1,$2,$3,$4) on conflict(scope) do update set credential_version=excluded.credential_version,checked_at=excluded.checked_at,products=excluded.products`,[scope,String(version),new Date(checkedAt).toISOString(),JSON.stringify(products)]);}
 };
}
