import {fullStamp} from '../baku-format.mjs';
export async function epinbyProgress(db,ids,{admin=false}={}){
 if(!ids.length||!(await db.query("select to_regclass('mirpanel_community.epinby_order_units') n")).rows[0].n)return new Map();
 const {rows}=await db.query(`select d.order_id,d.state,
  exists(select 1 from mirpanel_community.epinby_order_units u where u.dispatch_id=d.id and u.external_id is not null and u.state not in ('failed','delivered')) processing,
  (select string_agg(distinct reason,' · ') from mirpanel_community.epinby_order_units u where u.dispatch_id=d.id and u.state<>'delivered') reason,
  (select min(next_at) from mirpanel_community.epinby_order_units u where u.dispatch_id=d.id and u.state in('queued','checking','succeeded')) next_at,
  (select last_checked_at from mirpanel_community.epinby_connection where id=true) checked_at
  from mirpanel_community.api_dispatches d where d.order_id=any($1::uuid[]) and d.settings->>'provider'='epinby' and d.state not in('delivered','skipped')`,[ids]);
 // Default is the private customer's projection. Only the authenticated admin
 // order path opts in to funding diagnostics; no codes or provider payloads.
 const time=v=>v&&Number.isFinite(Date.parse(v))?fullStamp.format(new Date(v)):null;
 const result=new Map();for(const r of rows){
  const prior=result.get(r.order_id),waitingBalance=r.state==='waiting_balance'||r.reason?.includes('Epinby balansı');
  const label=waitingBalance?'Təchizatçı balansı gözlənilir':r.reason?.startsWith('Təchizatçı stoku')?'Təchizatçı stoku gözlənilir':r.processing?'Təchizatçı nəticəsi yoxlanılır':r.state==='failed'?'Yoxlama tələb olunur':'Təhvil hazırlanır';
  const detail=admin?[label,r.reason,time(r.checked_at)?'Son balans yoxlaması: '+time(r.checked_at):null,time(r.next_at)?'Növbəti yoxlama: '+time(r.next_at):null].filter(Boolean).join(' · '):'Sifarişiniz hazırlanır.';
  result.set(r.order_id,{processing:!!(prior?.processing||r.processing),waitingBalance:!!(prior?.waitingBalance||waitingBalance),reason:admin?[prior?.reason,detail].filter(Boolean).join(' · '):detail});
 }return result;
}
