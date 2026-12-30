import {customerCopy} from './customer-copy.mjs';
import {recordedProblemProduct} from './team/order-problem-product.mjs';
const secret=/pass(word|code)?|şifrə|sifr[eə]|parol|pin|code|kod|secret|token|otp|cvv|cvc|credential/i;
const unsafe=/otp|cvv|cvc|token|kart|card|secret|credential|mirpanel/i;
const itemsOf=s=>s.cartVersion===2&&Array.isArray(s.items)?s.items:[s];
const fieldType=(kind,def)=>def&&!def.privateConfirmation&&def.enabled!==false&&typeof def.key==='string'&&
 !unsafe.test(def.key+' '+def.label)&&!/confirm|təkrar/i.test(def.key+' '+def.label)&&
 (def.type===kind||(kind==='email'?/email|e.poçt|gmail/i:/pass(word)?|şifrə|parol/i).test(def.key+' '+def.label));
// The form asks the customer for an e-mail and a password: the product works on the customer's own account.
export const asksOwnLogin=fields=>Array.isArray(fields)&&fields.some(def=>fieldType('email',def))&&fields.some(def=>fieldType('password',def));
export const ownAccountLine=item=>!!(item?.detailsCipher&&
 item.accountType!=='ready_account'&&item.deliveryType!=='ready_account'&&!item.readyStock&&!item.roomStock&&
 asksOwnLogin(item.fields));
export const hasOwnAccountInputs=order=>itemsOf(order.checkout_snapshot||{}).some(ownAccountLine);
// The callbacks must be scoped to the signed-in order owner. References are
// taken only from the saved order, never from the browser.
export async function inheritedRenewalInputs(order,{byCode,latestAccount,completedRenewalSource},security){
 const own=itemsOf(order.checkout_snapshot||{}),prior=new Map();
 if(!byCode||order.status!=='completed'||order.fulfillment_cancellation||order.fulfillment_hold)return prior;
 for(const [index,item] of own.entries()){
  if(!['existing','new-account'].includes(item?.renewalKind))continue;
  if(ownAccountLine(item))continue;
  const operator=item.renewalKind==='new-account'&&index===0?await completedRenewalSource?.(order.id):null;
  if(item.renewalKind!=='existing'&&!operator)continue;
  const seen=new Set([String(order.order_code)]);let cursor=operator||item;
  for(let hop=0;hop<12;hop++){
   const code=String(cursor.renewalOrderCode||''),i=Number(cursor.renewalSourceLine)-1;
   if(!code||seen.has(code)||!Number.isInteger(i)||i<0||Number(cursor.renewalSourceUnit??1)!==1)break;
   seen.add(code);
   const source=await byCode(code);
   if(!source||source.status!=='completed'||source.fulfillment_cancellation)break;
   const items=itemsOf(source.checkout_snapshot||{}),line=items[i];
   if(!line||(line.productId??source.product_id)!==(item.productId??order.product_id)||Number(line.quantity??source.quantity??1)!==1)break;
   if(ownAccountLine(line)){
    let update=null;const cipher=await latestAccount?.(source.id);
    if(cipher)try{update=JSON.parse(security.decryptSecret(cipher));}catch{}
    prior.set(index,{update,order:source,index:i});break;
   }
   cursor=line;
  }
 }
 return prior;
}
// Only the schema and values saved together on this order line are evidence.
export function customerOrderInputs(order,security,reveal=null,update=null,inherited=new Map()){
 const snapshot=order.checkout_snapshot||{};
 const items=snapshot.cartVersion===2&&Array.isArray(snapshot.items)?snapshot.items:[snapshot];
 const target=recordedProblemProduct(order,update?.productLineId);
 return items.map((item,index)=>{
  const source=inherited.get(index);
  if(source){
   const original=itemsOf(source.order.checkout_snapshot||{});
   const at=source.index;
   const correction=target?.index===index||!update?.productLineId&&items.length===1?update:null;
   const read=customerOrderInputs(source.order,security,reveal?{...reveal,line:reveal.line===index?at:-1}:null,source.update)[at];
   if(correction&&original.length===1){
    for(const field of read.fields)if(!field.masked&&typeof correction[field.kind]==='string'&&correction[field.kind].trim())field.value=correction[field.kind];
   }
   return {...read,index,renewed:true};
  }
  if(!item?.detailsCipher||!Array.isArray(item.fields)||!item.fields.length)return {index,fields:[],unavailable:false};
  try{
   const values=JSON.parse(security.decryptSecret(item.detailsCipher));
   if(!values||typeof values!=='object'||Array.isArray(values))throw Error('INVALID_ORDER_INPUTS');
   if(ownAccountLine(item)){
    const fields=[];
    for(const kind of ['email','password']){
     const def=item.fields.find(def=>fieldType(kind,def));
     const value=(target?target.index===index&&Number(item.quantity??order.quantity??1)===1?update?.[kind]:null:!update?.productLineId&&items.length===1?update?.[kind]:null)||values[def.key];
     if(typeof value!=='string'||!value.trim())continue;
     const field={key:def.key,kind,label:kind==='email'?'E-poçt':'Şifrə'};
     if(!reveal&&kind==='password')fields.push({...field,masked:true});
     else if(!reveal||reveal.line===index&&reveal.key===def.key)fields.push({...field,value});
    }
    return {index,ownAccount:true,fields,unavailable:false,...(order.status==='completed'&&!order.fulfillment_cancellation&&item.renewalKind==='existing'?{renewed:true}:{})};
   }
   const seen=new Set(),fields=[];
   for(const def of item.fields){
    if(!def||def.enabled===false||def.privateConfirmation||def.key==='password_confirm'||typeof def.key!=='string'||seen.has(def.key)||!Object.hasOwn(values,def.key))continue;
    const value=values[def.key];if(typeof value!=='string'||!value.trim())continue;
    seen.add(def.key);
    const label=customerCopy(typeof def.label==='string'&&def.label.trim()?def.label:def.key);
    const sensitive=!!(def.sensitive||Number(def.digits)>0||['password','pin','secret'].includes(String(def.type).toLowerCase())||secret.test(def.key+' '+label));
    const name=def.key+' '+label;
    const kind=!unsafe.test(name)&&!(/email|e-poçt/i.test(name))?(def.type==='password'||/password|şifrə|parol/i.test(name)?'password':/pin|room.code|otaq.{0,8}kod/i.test(name)?'pin':null):null;
    if(reveal){
     if(reveal.line===index&&reveal.key===def.key&&kind&&sensitive)fields.push({label,key:def.key,kind,sensitive,value});
    }else fields.push(sensitive&&!kind?{label,sensitive}:{label,sensitive,value});
   }
   return {index,fields,unavailable:false};
  }catch{return {index,fields:[],unavailable:true};}
 });
}
