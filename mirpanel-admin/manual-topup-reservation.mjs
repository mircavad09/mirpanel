import {readFile} from 'node:fs/promises';
const installed=new WeakMap();
export function ensureManualTopupReservations(pool){if(!installed.has(pool)){const task=(async()=>{const c=await pool.connect();try{await c.query(await readFile(new URL('./community/manual-topup-reservation.sql',import.meta.url),'utf8'));}catch(e){await c.query('rollback');throw e;}finally{c.release();}})();installed.set(pool,task);task.catch(()=>installed.delete(pool));}return installed.get(pool);}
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
