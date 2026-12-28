// Stable unit positions derived from the immutable delivery rows, in delivery order.
export function completedUnits(lines,records){
 return lines.flatMap((line,index)=>{
  const delivered=records.filter(record=>record.line_index===index)
   .flatMap(record=>Array.from({length:record.quantity},()=>record.id));
  return Array.from({length:line.quantity},(_,ordinal)=>({
   index,ordinal,deliveryId:delivered[ordinal]||null
  }));
 });
}
export const unitKey=({index,ordinal})=>index+':'+ordinal;

export function cancelledUnits(cancellation,units){
 if(cancellation?.mode!=='completed_refund')return [];
 if(Array.isArray(cancellation.units))return cancellation.units;
 return (cancellation.lines||[]).flatMap(line=>units.filter(unit=>unit.index===line.index).slice(-line.quantity));
}
// What was really returned for each unit: every confirmation splits only its own money.
export function unitRefunds(cancellation){
 const result=new Map();
 for(const event of cancellation?.events||[])for(const line of event.lines||[]){
  const units=(event.units||[]).filter(unit=>unit.index===line.index);
  if(Number.isSafeInteger(line.cents))units.forEach((unit,i)=>result.set(unitKey(unit),
   Math.floor((i+1)*line.cents/units.length)-Math.floor(i*line.cents/units.length)));
 }
 return result;
}
export function activeDeliveryRecords(lines,records,cancellation){
 if(cancellation?.mode!=='completed_refund'||!cancellation.units)return records;
 const removed=new Set(cancellation.units.map(unitKey));
 const active=new Map();
 for(const unit of completedUnits(lines,records)){
  if(unit.deliveryId&&!removed.has(unitKey(unit)))active.set(unit.deliveryId,(active.get(unit.deliveryId)||0)+1);
 }
 return records.flatMap(record=>active.has(record.id)?[{...record,quantity:active.get(record.id)}]:[]);
}
// Delivery credentials remain available only while at least one unit on that delivery is active.
export const retainedDeliverySQL=(order,delivery)=>`(
 jsonb_typeof(to_jsonb(${order})->'fulfillment_cancellation') is distinct from 'object' or (
  (to_jsonb(${order})->'fulfillment_cancellation')->>'mode'='completed_refund'
  and (to_jsonb(${order})->'fulfillment_cancellation')->>'full'='false'
  and jsonb_typeof((to_jsonb(${order})->'fulfillment_cancellation')->'units')='array'
  and (select count(*) from jsonb_array_elements(case when jsonb_typeof(to_jsonb(${order})->'fulfillment_cancellation'->'units')='array'
       then to_jsonb(${order})->'fulfillment_cancellation'->'units' else '[]'::jsonb end) unit
       where unit->>'deliveryId'=${delivery}.id::text)<${delivery}.quantity
 ))`;
