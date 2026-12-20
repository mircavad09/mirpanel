const S='mirpanel_community.';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const chatDenied=()=>Object.assign(Error('Bu söhbətə icazəniz yoxdur.'),{status:403,code:'TEAM_FORBIDDEN'});
export const dmRoom=(one,two)=>'dm:'+([one,two].sort().join(':'));
export const TEAM_ROOMS_SCHEMA=`create table if not exists ${S}team_chat_room_reads(
 account_id text not null,room_id text not null,last_read_at timestamptz not null,primary key(account_id,room_id));
create table if not exists ${S}team_chat_typing(
 account_id text not null,room_id text not null,until_at timestamptz not null,primary key(account_id,room_id));
revoke all on ${S}team_chat_room_reads,${S}team_chat_typing from public;`;

export async function resolveChatRoom(db,actor,me,room='main'){
 if(room==='main'||room==='problems')return room;
 const id=/^dm:([^:]+)$/.exec(room)?.[1];
 if(!id||id===me||id!=='owner'&&!uuid.test(id))throw chatDenied();
 const peer=id==='owner'?{role:'owner'}:(await db.query(`select role,blocked from ${S}team_accounts where id=$1`,[id])).rows[0];
 if(!peer||peer.blocked||actor.role==='seller'&&peer.role==='seller')throw chatDenied();
 return dmRoom(me,id);
}

export async function chatPeers(db,actor,me){
 const {rows:[rels]}=await db.query(`select to_regclass('${S}team_profiles') profiles,to_regclass('${S}owner_support_profile') owner,
  to_regclass('${S}team_presence') presence,to_regclass('${S}team_product_access') grants`);
 const presence=key=>rels.presence?`exists(select 1 from ${S}team_presence t where t.member_key=${key} and t.seen_at>clock_timestamp()-interval '2 minutes')`:'false';
 const rows=(await db.query(`select a.id::text,a.login,a.role,${rels.profiles?"coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),a.login) name,case when p.avatar is not null then p.avatar_version end version":'a.login name,null version'},
  ${presence('a.id::text')} online,
  ${rels.grants?`array(select product_id from ${S}team_product_access where account_id=a.id order by product_id)`:"'{}'::text[]"} products
  from ${S}team_accounts a ${rels.profiles?`left join ${S}team_profiles p on p.account_id=a.id`:''}
  where not a.blocked and a.id::text<>$1 and ($2<>'seller' or a.role<>'seller') order by a.role,a.login`,[me,actor.role])).rows;
 if(me!=='owner'){
  const owner=(await db.query(`select ${presence("'owner'")} online
   ${rels.owner?`,nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'') name,
   case when p.avatar is not null then p.avatar_version end version
   from (values(true)) as base(id) left join ${S}owner_support_profile p on p.id=base.id`:''}`)).rows[0];
  rows.unshift({id:'owner',name:owner?.name||'Sahib',login:'owner',role:'owner',version:owner?.version,online:owner?.online,products:[]});
 }
 return rows.map(({version,...row})=>({...row,avatar:version!=null?'/api/team/avatar/'+row.id+'?v='+version:null}));
}
