import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {ensureSchema} from '../community/schema-setup.mjs';
import {withDatabaseTransaction} from '../database-pool.mjs';

const require=createRequire(import.meta.url);
const S='mirpanel_community.';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const ID_MAX=8*1024*1024;
const reasons=new Set(['unclear','name','expired']);
const fail=(status,code)=>Object.assign(Error(code),{status,code});
const versions={1:Object.fromEntries(['az','en'].map(language=>{
 const text=readFileSync(new URL('./agreements/v1.'+language+'.txt',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 return [language,{language,version:1,text,hash:createHash('sha256').update(text).digest('hex')}];
}))};
export const agreements=versions[1];
export function identityCipher(secret){
 const bytes=Buffer.from(secret||'','base64');
 if(bytes.length!==32||bytes.toString('base64').replace(/=+$/,'')!==String(secret).replace(/=+$/,''))return null;
 const key=Buffer.from(hkdfSync('sha256',bytes,'MirPanel/team-identity','id-card/front/AES-256-GCM/v1',32));
 const aad=(account,document)=>Buffer.from('mirpanel/id-card/v1:'+account+':'+document);
 return {
  seal(bytes,account,document){
   const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(account,document));
   const body=Buffer.concat([cipher.update(bytes),cipher.final()]);
   return Buffer.concat([Buffer.of(1),iv,cipher.getAuthTag(),body]);
  },
  open(bytes,account,document){
   if(!bytes||bytes.length<30||bytes[0]!==1)throw fail(503,'IDENTITY_UNAVAILABLE');
   const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(1,13));
   cipher.setAAD(aad(account,document));cipher.setAuthTag(bytes.subarray(13,29));
   return Buffer.concat([cipher.update(bytes.subarray(29)),cipher.final()]);
  }
 };
}

export async function identityPhoto(bytes,type){
 if(!bytes?.length||bytes.length>ID_MAX)throw fail(413,'IDENTITY_SIZE');
 const mime={'image/jpeg':'jpeg','image/png':'png','image/webp':'webp'}[type];
 const kind=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':
  bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'jpeg':
  bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'webp':null;
 if(!mime||kind!==mime)throw fail(400,'IDENTITY_FORMAT');
 let sharp;try{sharp=require('../../receipt-worker/node_modules/sharp');}catch{throw fail(503,'IDENTITY_UNAVAILABLE');}
 try{
  const image=sharp(bytes,{limitInputPixels:4000000,failOn:'warning',animated:false}),meta=await image.metadata();
  if(meta.format!==kind||!meta.width||!meta.height||meta.pages>1||kind==='png'&&bytes.subarray(0,bytes.indexOf('IDAT')).includes('acTL'))throw fail(400,'IDENTITY_FORMAT');
  if(Math.max(meta.width,meta.height)>2000)throw fail(400,'IDENTITY_DIMENSIONS');
  // Turn the pixels upright first: the new file keeps no EXIF, XMP, IPTC, location or trailing data.
  return await image.autoOrient().webp({quality:92}).toBuffer();
 }catch(error){if(error.status)throw error;throw fail(400,'IDENTITY_FORMAT');}
}

const sql=`
 create table if not exists ${S}team_identity_agreements(
  account_id uuid not null references ${S}team_accounts(id),version int not null,
  language text not null check(language in ('az','en')),hash text not null,accepted_at timestamptz not null default clock_timestamp(),
  primary key(account_id,version));
 create table if not exists ${S}team_identity_documents(
  id uuid primary key,account_id uuid not null references ${S}team_accounts(id),request_id uuid not null,
  state text not null check(state in ('pending','verified','rejected','removed')),cipher bytea,
  submitted_at timestamptz not null default clock_timestamp(),reviewed_at timestamptz,last_view_at timestamptz,
  rejection text,verified_name text,unique(account_id,request_id));
 create unique index if not exists team_identity_one_current on ${S}team_identity_documents(account_id) where state<>'removed';
 create table if not exists ${S}team_identity_reminders(
  account_id uuid not null references ${S}team_accounts(id),day date not null,created_at timestamptz default clock_timestamp(),
  primary key(account_id,day));
 alter table ${S}team_identity_agreements enable row level security;
 alter table ${S}team_identity_documents enable row level security;
 alter table ${S}team_identity_reminders enable row level security;
 revoke all on ${S}team_identity_agreements,${S}team_identity_documents,${S}team_identity_reminders from public,anon,authenticated,service_role;`;
const DOC=`${S}team_identity_documents`,ACC=`${S}team_accounts`,AGREE=`${S}team_identity_agreements`,REM=`${S}team_identity_reminders`;
const docFields='id,state,submitted_at,reviewed_at,last_view_at,rejection,verified_name';
const acceptance=(db,id)=>db.query(`select version,language,hash,accepted_at from ${AGREE} where account_id=$1 order by version desc limit 1`,[id]).then(r=>r.rows[0]??null);
const audit=(db,a,verb,target,detail={})=>db.query(`insert into ${S}team_audit_log(actor_id,actor_role,actor_login,action,target,detail) values($1,$2,$3,$4,$5,$6)`,
 [a.id??null,a.role,a.login,'identity.'+verb,target,detail]);
const account=(db,id)=>db.query(`select a.id,a.login,a.role,a.blocked,x.account_id is not null archived from ${ACC} a left join ${S}team_account_archive x on x.account_id=a.id where a.id=$1 for update of a`,[id]).then(r=>r.rows[0]);
const current=(db,id)=>db.query(`select ${docFields} from ${DOC} where account_id=$1 and state<>'removed'`,[id]).then(r=>r.rows[0]??null);
const fullName="coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),a.login)";
const language=a=>a.role==='seller'?'en':'az';
function owner(a){if(a?.role!=='owner')throw fail(403,'IDENTITY_FORBIDDEN');}
function member(a){if(!['staff','seller'].includes(a?.role)||!UUID.test(a.id))throw fail(403,'IDENTITY_FORBIDDEN');}
function key(value){if(!UUID.test(value??''))throw fail(400,'IDENTITY_REQUEST');return value;}

export function createTeamIdentity({getPool,secret}){
 const crypto=identityCipher(secret);
 const ready=async()=>{const pool=await getPool();await ensureSchema(pool,'team-identity',sql);return pool;};
 async function own(db,a){
  const agreed=await acceptance(db,a.id),latest=agreements[language(a)];
  const record=agreed&&versions[agreed.version]?.[agreed.language];
  const {rows:[status]}=await db.query(`select state,submitted_at,reviewed_at,rejection from ${DOC} where account_id=$1 and state<>'removed'`,[a.id]);
  return {document:status??null,agreement:agreed,agreementText:record&&record.hash===agreed.hash?record:null,
   latest,uploadEnabled:!!crypto,reminded:!!(await db.query(`select 1 from ${REM} where account_id=$1 and day=(now() at time zone 'Asia/Baku')::date`,[a.id])).rowCount};
 }
 return {
  ready,
  async reminder(a){
   member(a);
   const {rows:[row]}=await (await ready()).query(`select day::text from ${REM} r where account_id=$1
    and day=(now() at time zone 'Asia/Baku')::date and not exists(select 1 from ${DOC} d
    where d.account_id=r.account_id and d.state in ('pending','verified'))`,[a.id]);
   return row?.day??null;
  },
  async self(a){member(a);return own(await ready(),a);},
  async accept(a,input){
   member(a);
   const text=agreements[language(a)];
   if(input?.version!==text.version||input?.hash!==text.hash)throw fail(409,'IDENTITY_AGREEMENT_CHANGED');
   return withDatabaseTransaction(await ready(),async db=>{
    const r=await db.query(`insert into ${AGREE}(account_id,version,language,hash) values($1,$2,$3,$4) on conflict do nothing returning account_id`,
     [a.id,text.version,text.language,text.hash]);
    if(r.rowCount)await audit(db,a,'accepted',a.id,{version:text.version,language:text.language,hash:text.hash});
    return own(db,a);
   });
  },
  async upload(a,request,bytes,type){
   member(a);key(request);
   if(!crypto)throw fail(503,'IDENTITY_UNAVAILABLE');
   const pool=await ready(),accepted=await acceptance(pool,a.id);
   if(accepted?.hash!==agreements[language(a)].hash)throw fail(409,'IDENTITY_ACCEPT_FIRST');
   const image=await identityPhoto(bytes,type),id=randomUUID();
   return withDatabaseTransaction(pool,async db=>{
    const locked=await account(db,a.id);
    if(!locked||locked.archived||locked.blocked)throw fail(403,'IDENTITY_FORBIDDEN');
    if((await db.query(`select 1 from ${DOC} where account_id=$1 and request_id=$2`,[a.id,request])).rowCount)return own(db,a);
    const previous=await current(db,a.id);
    if(previous&&previous.state!=='rejected')throw fail(409,'IDENTITY_LOCKED');
    if(previous)await db.query(`update ${DOC} set state='removed' where id=$1`,[previous.id]);
    await db.query(`insert into ${DOC}(id,account_id,request_id,state,cipher) values($1,$2,$3,'pending',$4)`,[id,a.id,request,crypto.seal(image,a.id,id)]);
    await audit(db,a,'submitted',a.id,{document:id});
    return own(db,a);
   });
  },
  async list(a){
   owner(a);
   const {rows}=await (await ready()).query(`select a.id,a.role,${fullName} as name,p.avatar_version,p.avatar is not null has_avatar,
    a.blocked or x.account_id is not null inactive,
    case when d.id is not null then jsonb_build_object('id',d.id,'state',d.state,'submitted_at',d.submitted_at,'reviewed_at',d.reviewed_at,
     'last_view_at',d.last_view_at,'rejection',d.rejection,'verified_name',d.verified_name) end document,
    (select accepted_at from ${AGREE} where account_id=a.id order by version desc limit 1) accepted_at
    from ${ACC} a left join ${S}team_profiles p on p.account_id=a.id
    left join ${S}team_account_archive x on x.account_id=a.id
    left join ${DOC} d on d.account_id=a.id and d.state<>'removed'
    where (not a.blocked and x.account_id is null) or d.cipher is not null
    order by (d.state='pending') desc nulls last, name,a.id`);
   return {rows};
  },
  async review(a,input){
   owner(a);const target=key(input?.accountId),action=input?.action;
   if(!['approve','reject','request','remove','remind'].includes(action))throw fail(400,'IDENTITY_REQUEST');
   if(action==='reject'&&!reasons.has(input.reason))throw fail(400,'IDENTITY_REQUEST');
   return withDatabaseTransaction(await ready(),async db=>{
    const locked=await account(db,target);if(!locked)throw fail(404,'IDENTITY_MISSING');
    const doc=await current(db,target);
    if(action==='remind'){
     if(doc&&doc.state!=='rejected'||locked.blocked||locked.archived)throw fail(409,'IDENTITY_LOCKED');
     const {rowCount}=await db.query(`insert into ${REM}(account_id,day) values($1,(now() at time zone 'Asia/Baku')::date) on conflict do nothing`,[target]);
     if(rowCount)await audit(db,a,'reminded',target);
     return {ok:true,already:!rowCount};
    }
    if(!doc||doc.id!==key(input.documentId))throw fail(409,'IDENTITY_STALE');
    if(doc.state!==(['approve','reject'].includes(action)?'pending':'verified'))throw fail(409,'IDENTITY_STALE');
    if(action==='approve'){
     const {rows:[person]}=await db.query(`select ${fullName} name from ${ACC} a left join ${S}team_profiles p on p.account_id=a.id where a.id=$1`,[target]);
     await db.query(`update ${DOC} set state='verified',reviewed_at=clock_timestamp(),verified_name=$2 where id=$1`,[doc.id,person.name]);
    }else if(action==='reject'){
     await db.query(`update ${DOC} set state='rejected',reviewed_at=clock_timestamp(),rejection=$2,cipher=null where id=$1`,[doc.id,input.reason]);
    }else await db.query(`update ${DOC} set state='removed',reviewed_at=clock_timestamp(),cipher=null where id=$1`,[doc.id]);
    await audit(db,a,action,target,{document:doc.id,...(action==='reject'?{reason:input.reason}:{})});
    return {ok:true};
   });
  },
  async reveal(a,document){
   owner(a);key(document);if(!crypto)throw fail(503,'IDENTITY_UNAVAILABLE');
   return withDatabaseTransaction(await ready(),async db=>{
    const {rows:[row]}=await db.query(`select account_id,cipher from ${DOC} where id=$1 and state in ('pending','verified') and cipher is not null for update`,[document]);
    if(!row)throw fail(404,'IDENTITY_MISSING');
    let bytes;try{bytes=crypto.open(row.cipher,row.account_id,document);}catch{throw fail(503,'IDENTITY_UNAVAILABLE');}
    await audit(db,a,'viewed',row.account_id,{document});
    await db.query(`update ${DOC} set last_view_at=clock_timestamp() where id=$1`,[document]);
    return bytes;
   });
  }
 };
}
