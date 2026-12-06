const ready=new WeakMap();
async function ensure(pool){if(!ready.has(pool))ready.set(pool,pool.query(`create table if not exists mirpanel_community.customer_view_grants(id uuid primary key,binding_hash text not null,owner_id text not null,user_id text not null,identity jsonb not null,expires_at timestamptz not null,ended_at timestamptz);alter table mirpanel_community.customer_view_grants enable row level security;revoke all on mirpanel_community.customer_view_grants from public,anon,authenticated;`).catch(e=>{ready.delete(pool);throw e;}));await ready.get(pool);}
const project=r=>r&&({binding:r.binding_hash,owner:r.owner_id,userId:r.user_id,identity:r.identity,expires:new Date(r.expires_at).getTime()});
// Binding hashes are not session bearer credentials. No form values live here.
export async function customerViewGrants(pool,action,id,value){await ensure(pool);
 if(action==='save'){await pool.query('insert into mirpanel_community.customer_view_grants(id,binding_hash,owner_id,user_id,identity,expires_at) values($1,$2,$3,$4,$5,$6)',[id,value.binding,value.owner,value.userId,value.identity,new Date(value.expires)]);return;}
 if(action==='exchange'){
  const {codeHash,tabHash}=value;
  const {rows}=await pool.query(`update mirpanel_community.customer_view_grants
   set identity=(identity-'handoffHash'-'handoffExpires')||jsonb_build_object('tabHash',$3::text)
   where id=$1 and ended_at is null and expires_at>clock_timestamp()
     and identity->>'surface'='storefront' and identity->>'handoffHash'=$2
     and (identity->>'handoffExpires')::bigint > extract(epoch from clock_timestamp())*1000
   returning *`,[id,codeHash,tabHash]);
  return project(rows[0]);
 }
 if(action==='load')return project((await pool.query('select * from mirpanel_community.customer_view_grants where id=$1 and ended_at is null',[id])).rows[0]);
 if(action==='list')return (await pool.query('select * from mirpanel_community.customer_view_grants where binding_hash=$1 and ended_at is null',[id])).rows.map(r=>[r.id,project(r)]);
 if(action==='remove'){const changed=await pool.query(`with ended as (update mirpanel_community.customer_view_grants set ended_at=clock_timestamp() where id=$1 and ended_at is null returning owner_id,user_id,identity) insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details) select owner_id,'customer-view-ended',user_id,'Admin önbaxışı dayandırıldı',jsonb_build_object('reason',$2::text,'mode',coalesce(identity->>'mode','preview')) from ended returning id`,[id,value?.reason||'closed']);return {removed:changed.rowCount>0,audited:true};}
 throw Error('Invalid preview grant operation');
}
