const tables={room:'mirpanel_community.netflix_room_units',account:'mirpanel_community.ready_stock_units'};
const active=alias=>`coalesce((to_jsonb(${alias})->'replacement_hold'->>'expiresAt')::timestamptz>statement_timestamp(),false)`;
export const noReplacementHold=(alias)=>` and not ${active(alias)}`;
export const replacementHeld=row=>Date.parse(row?.replacement_hold?.expiresAt)>Date.now();

export async function installReplacementHold(db,kind){
 const name=tables[kind];
 const {rows:[{installed}]}=await db.query(`select exists(select 1 from pg_attribute
  where attrelid=to_regclass($1) and attname='replacement_hold' and not attisdropped) installed`,[name]);
 if(!installed){
  await db.query("set local lock_timeout='2s'");
  await db.query(`alter table ${name} add column if not exists replacement_hold jsonb`);
 }
}

export async function holdReplacementUnit(db,kind,id,hold){
 const {rows}=await db.query(`update ${tables[kind]} u set replacement_hold=
  $2::jsonb||jsonb_build_object('expiresAt',statement_timestamp()+interval '15 minutes')
  where id=$1 and delivery_id is null ${noReplacementHold('u')}
  returning replacement_hold->>'expiresAt' "expiresAt"`,[id,hold]);
 return rows[0];
}

export async function releaseReplacementUnits(db,kind,draft,actor,source){
 const name=tables[kind];
 const {rows:[{installed}]}=await db.query(`select exists(select 1 from pg_attribute
  where attrelid=to_regclass($1) and attname='replacement_hold' and not attisdropped) installed`,[name]);
 if(!installed)return;
 await db.query(`update ${name} set replacement_hold=null where replacement_hold @> $1::jsonb`,[{draft,actor,source}]);
}

export async function consumeReplacementUnit(db,kind,id,delivery,hold){
 const {rowCount}=await db.query(`update ${tables[kind]} u set delivery_id=$2,replacement_hold=null
  ${kind==='room'?',sale_reservation_id=null':''} where id=$1 and delivery_id is null
  and replacement_hold @> $3::jsonb and ${active('u')}`,[id,delivery,hold]);
 return rowCount===1;
}
