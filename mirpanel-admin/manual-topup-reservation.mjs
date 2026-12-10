import {readFile} from 'node:fs/promises';
const installed=new WeakMap();
// The migration takes ACCESS EXCLUSIVE on wallet_topups and replaces
// payment_card_usage(). Running it when already applied queued that lock behind
// live payments (55P03 / INVENTORY_UNAVAILABLE), so check with plain reads first.
const applied=async c=>(await c.query(`select exists(select 1 from information_schema.columns where table_schema='mirpanel_community' and table_name='wallet_topups' and column_name='reservation_close_reason')
 and strpos(pg_get_functiondef('public.payment_card_usage(uuid,date,uuid)'::regprocedure),'t.reservation_closed_at is null')>0 ok`)).rows[0].ok;
export function ensureManualTopupReservations(pool){if(!installed.has(pool)){const task=(async()=>{const c=await pool.connect();try{
 if(await applied(c))return;
 await c.query("begin;set local lock_timeout='1s'");
 // Never wait behind payment settlement, which uses the same advisory key.
 if(!(await c.query('select pg_try_advisory_xact_lock(714025001) ok')).rows[0].ok)throw Object.assign(Error('Migration busy'),{code:'MIGRATION_BUSY'});
 const sql=(await readFile(new URL('./community/manual-topup-reservation.sql',import.meta.url),'utf8')).replace(/^begin;\s*set local lock_timeout='5s';\s*select pg_advisory_xact_lock\(714025001\);/,'');
 await c.query(sql);
}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}})();installed.set(pool,task);task.catch(()=>installed.delete(pool));}return installed.get(pool);}
export const closedTopup=()=>Object.assign(Error('Bu kart seçimi bağlanıb. Yeni müraciət üçün kartı yenidən seçin.'),{status:409,code:'TOPUP_RESERVATION_CLOSED'});
export function requireOpenTopup(t){if(t.reservation_closed_at)throw closedTopup();}
export async function topupTransferCard(db,t){
 const m=(await db.query('select * from public.payment_methods where id=$1',[t.method_id])).rows[0],s=t.card_snapshot;
 // Automatic rotation/full daily capacity does not invalidate an existing hold.
 // Explicit security closure or changed payment details must never expose the old number.
 if(!m||m.manual_disabled||m.archived||m.deleted_at||!m.encrypted_number||s&&(s.encrypted_number!==m.encrypted_number||s.last4!==m.last4))
  throw Object.assign(Error('Bu kartla yeni köçürmə etməyin. Artıq köçürmüsünüzsə, çeki təqdim edin; operator yoxlayacaq.'),{status:409,code:'TOPUP_CARD_DISABLED'});
 return s||m;
}
