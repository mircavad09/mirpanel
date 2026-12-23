const S='mirpanel_community.';
export const MANUAL_STOP='MANUAL_DELIVERY_SUPERSEDED';
// Caller owns the shared fulfillment lock and the order lock for a write.
// A preview is read-only and never contacts a provider or stops a job.
export async function manualDeliverySafety(c,o,lines,done,{write=false,line,actor,requestId}={}){
 const tables=(await c.query(`select to_regclass('${S}api_dispatches') dispatches,to_regclass('${S}epinby_order_units') units,to_regclass('${S}fulfillment_holds') holds,to_regclass('${S}seller_tasks') sellers,to_regclass('${S}ready_stock_plans') stock,to_regclass('public.employee_order_assignments') employees`)).rows[0];
 let globalReason=o.fulfillment_hold==='renewal_scheduled'?'Yeniləmənin icra vaxtı hələ çatmayıb.':o.fulfillment_cancellation?'Qalan məhsullar ləğv edilib.':o.checkout_snapshot?.epointPayment?.fulfillmentHold?'Ləğv müraciətinə görə təhvil dayandırılıb.':null;
 if(!globalReason&&tables.holds&&(await c.query(`select 1 from ${S}fulfillment_holds where order_id=$1 and released_at is null`,[o.id])).rowCount)globalReason='Təhvil qəsdən dayandırılıb. Əvvəl mövcud müraciəti yoxlayın.';
 if(!globalReason&&tables.employees&&(await c.query("select 1 from public.employee_order_assignments where order_id=$1 and state not in('CANCELLED','COMPLETED')",[o.id])).rowCount)globalReason='Sifariş işçinin icrasındadır. Əvvəl işçi təyinatını yoxlayın.';
 const jobs=tables.dispatches?(await c.query(`select id,line_index,state,external_id,settings,supplier_id from ${S}api_dispatches where order_id=$1${write?' for update':''}`,[o.id])).rows:[];
 const units=tables.units&&jobs.length?(await c.query(`select u.id,u.dispatch_id,u.state,u.external_id,u.reason,to_jsonb(u)->'supplier_charge' charge,to_jsonb(u)->'execution_quote' quote from ${S}epinby_order_units u where dispatch_id=any($1::uuid[])${write?' for update of u':''}`,[jobs.map(j=>j.id)])).rows:[];
 const sellers=tables.sellers?(await c.query(`select line_index from ${S}seller_tasks where order_id=$1 and state in('claimed','needs_review')`,[o.id])).rows:[];
 const stock=tables.stock?(await c.query(`select product_id,plan_key from ${S}ready_stock_plans where product_id=any($1::text[])`,[lines.map(x=>x.productId)])).rows:[];
 const result=lines.map((x,index)=>{
  const job=jobs.find(j=>Number(j.line_index)===index),us=units.filter(u=>u.dispatch_id===job?.id),type=job?.settings?.type||x.supplier?.type;
  const service=['TOPUP','TELEGRAM_STARS'].includes(type)||x.deliveryType==='manual_service'||x.deliveryType==='service';
  const requiresStock=x.requiresStock||x.readyStock||x.roomStock||x.deliveryType==='ready_account'||x.productId==='netflix'||stock.some(s=>s.product_id===x.productId&&s.plan_key===String(x.sourcePlanKey??x.planIndex??o.checkout_snapshot?.sourcePlanKey??''));
  const remaining=Math.max(0,x.quantity-(done[index]||0));let reason=globalReason;
  if(!reason&&sellers.some(s=>Number(s.line_index)===index))reason='Məhsul satıcının icrasındadır. Əvvəl Satıcılar bölməsində yoxlayın.';
  const unsafe=us.filter(u=>u.state!=='delivered'&&!String(u.reason||'').startsWith(MANUAL_STOP)).some(u=>u.charge||['checking','succeeded'].includes(u.state)||u.external_id&&!(u.state==='failed'&&u.reason==='Təchizatçı sifarişi rədd etdi. Admin araşdırması tələb olunur.'));
  if(!reason&&job&&(unsafe||['checking','succeeded','delivered'].includes(job.state)||job.external_id&&!(job.state==='failed'&&job.settings?.failureConfirmed===true)))reason='Təchizatçı əməliyyatı başlayıb və ya nəticəsi qeyri-müəyyəndir. Əvvəl nəticəni dəqiqləşdirin; əl ilə təhvil dayandırılıb.';
  const epinby=job?.supplier_id==='e91bb000-0000-4000-8000-000000000001'||x.supplier?.provider==='epinby';
  const quotes=us.filter(u=>u.state!=='delivered').map(u=>u.quote);
  const quote=quotes.length&&quotes.every(q=>q?.azn!=null&&q.amount!=null&&q.exchangeRate&&JSON.stringify([q.amount,q.currency,q.exchangeRate,q.productId])===JSON.stringify([quotes[0]?.amount,quotes[0]?.currency,quotes[0]?.exchangeRate,quotes[0]?.productId]))?quotes[0]:null;
  return {index,remaining,requiresStock:!!requiresStock,allowed:remaining>0&&!reason,reason:remaining?reason:'Tamamlanıb',mode:service&&!requiresStock?'service':type==='VOUCHER'&&!requiresStock?'voucher':'credentials',costPolicy:epinby?{provider:'epinby',savedQuote:quote}:null,supplier:job?{state:job.state,provider:job.settings?.provider||'supplier',canRecheck:['checking','succeeded','failed'].includes(job.state)||us.some(u=>u.external_id),willStop:remaining>0&&!reason&&job.state!=='skipped'}:null};
 });
 if(write){
  const target=result.find(x=>x.index===line);if(!target?.allowed)throw Object.assign(Error(target?.reason||'Təhvil üçün məhsul qalmayıb.'),{status:409});
  const job=jobs.find(j=>Number(j.line_index)===line);
  if(job){
   if(tables.units)await c.query(`update ${S}epinby_order_units set state='failed',reason=$2,next_at='infinity' where dispatch_id=$1 and state in('queued','failed')`,[job.id,MANUAL_STOP+': Əl ilə təhvil; yeni təchizatçı alışı dayandırılıb.']);
   await c.query(`update ${S}api_dispatches set state='skipped',settings=jsonb_set(settings,'{manualDelivery}',$2::jsonb) where id=$1`,[job.id,JSON.stringify({requestId,actor,at:new Date().toISOString(),remaining:'manual'})]);
  }
 }
 return result;
}
