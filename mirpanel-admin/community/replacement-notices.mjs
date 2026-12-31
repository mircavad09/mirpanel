import {dateOnly} from '../baku-format.mjs';
import {readChatNotices} from './chat-notices.mjs';
const T='mirpanel_community.staff_replacements';
async function installed(pool){return !!(await pool.query('select to_regclass($1) present',[T])).rows[0].present;}
export async function replacementNotices(pool,user){
 const updates=await assignedNotices(pool,user);
 if(!user||!await installed(pool))return updates;
 const rows=(await pool.query(`select r.id,r.completed_at,r.notice_read_at,o.order_code::text from ${T} r join public.payment_orders o on o.id=r.order_id where r.user_id=$1 and r.state='completed' order by r.completed_at desc,r.id limit 50`,[user])).rows;
 const unread=Number((await pool.query(`select count(*)::int n from ${T} where user_id=$1 and state='completed' and notice_read_at is null`,[user])).rows[0].n);
 return {unread:unread+updates.unread,items:[...updates.items,...rows.map(r=>({messageId:'replacement:'+r.id,createdAt:r.completed_at,readAt:r.notice_read_at,text:'Hesabınız əvəzləndi · Sifariş № '+r.order_code+' · '+dateOnly.format(new Date(r.completed_at)),href:'/profil?tab=sifarislerim&order='+encodeURIComponent(r.order_code)}))].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,50)};
}
export async function markReplacementNotice(pool,user,id){
 if(typeof id==='string'&&id.startsWith('replacement:assigned:')){
  if(!/^replacement:assigned:[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id))throw Object.assign(Error('Bildiriş tapılmadı.'),{status:404});
  const r=await pool.query('update mirpanel_community.assigned_stock_notices set read_at=coalesce(read_at,clock_timestamp()) where event_id=$1 and user_id=$2 returning event_id',[id.slice(21),user]);
  if(!r.rowCount)throw Object.assign(Error('Bildiriş tapılmadı.'),{status:404});
  await readChatNotices(pool,user,['notice:'+id.slice(21)]);return {ok:true};
 }
 if(!/^replacement:[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id||'')||!await installed(pool))throw Object.assign(Error('Bildiriş tapılmadı.'),{status:404});
 const r=await pool.query(`update ${T} set notice_read_at=coalesce(notice_read_at,clock_timestamp()) where id=$1 and user_id=$2 and state='completed' returning id`,[id.slice(12),user]);
 if(!r.rowCount)throw Object.assign(Error('Bildiriş tapılmadı.'),{status:404});return {ok:true};
}
async function assignedNotices(pool,user){
 if(!user||!(await pool.query("select to_regclass('mirpanel_community.assigned_stock_notices') present")).rows[0].present)return {unread:0,items:[]};
 const rows=(await pool.query('select event_id,order_code,created_at,read_at from mirpanel_community.assigned_stock_notices where user_id=$1 order by created_at desc,event_id limit 50',[user])).rows;
 const unread=Number((await pool.query('select count(*) n from mirpanel_community.assigned_stock_notices where user_id=$1 and read_at is null',[user])).rows[0].n);
 return {unread,items:rows.map(r=>({messageId:'replacement:assigned:'+r.event_id,createdAt:r.created_at,readAt:r.read_at,text:'Hesab məlumatlarınız yeniləndi',href:'/profil?tab=sifarislerim&order='+encodeURIComponent(r.order_code)}))};
}
