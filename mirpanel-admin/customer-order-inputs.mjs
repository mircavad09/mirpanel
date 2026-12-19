import {recordedProblemProduct} from './team/order-problem-product.mjs';
const secret=/pass(word|code)?|şifrə|sifr[eə]|parol|pin|code|kod|secret|token|otp|cvv|cvc|credential/i;
const unsafe=/otp|cvv|cvc|token|kart|card|secret|credential|mirpanel/i;
const itemsOf=s=>s.cartVersion===2&&Array.isArray(s.items)?s.items:[s];
const fieldType=(kind,def)=>def&&!def.privateConfirmation&&def.enabled!==false&&typeof def.key==='string'&&
 !unsafe.test(def.key+' '+def.label)&&!/confirm|təkrar/i.test(def.key+' '+def.label)&&
 (def.type===kind||(kind==='email'?/email|e.poçt|gmail/i:/pass(word)?|şifrə|parol/i).test(def.key+' '+def.label));
export const ownAccountLine=item=>!!(item?.detailsCipher&&Array.isArray(item.fields)&&
 item.accountType!=='ready_account'&&item.deliveryType!=='ready_account'&&!item.readyStock&&!item.roomStock&&
 item.fields.some(def=>fieldType('email',def))&&item.fields.some(def=>fieldType('password',def)));
export const hasOwnAccountInputs=order=>itemsOf(order.checkout_snapshot||{}).some(ownAccountLine);
// Only the schema and values saved together on this order line are evidence.
export function customerOrderInputs(order,security,reveal=null,update=null){
 const snapshot=order.checkout_snapshot||{};
 const items=snapshot.cartVersion===2&&Array.isArray(snapshot.items)?snapshot.items:[snapshot];
 const target=recordedProblemProduct(order,update?.productLineId);
 return items.map((item,index)=>{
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
    return {index,ownAccount:true,fields,unavailable:false};
   }
   const seen=new Set(),fields=[];
   for(const def of item.fields){
    if(!def||def.enabled===false||def.privateConfirmation||def.key==='password_confirm'||typeof def.key!=='string'||seen.has(def.key)||!Object.hasOwn(values,def.key))continue;
    const value=values[def.key];if(typeof value!=='string'||!value.trim())continue;
    seen.add(def.key);
    const label=typeof def.label==='string'&&def.label.trim()?def.label:def.key;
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
