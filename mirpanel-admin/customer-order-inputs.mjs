const mask='••••••••';
const secret=/pass(word|code)?|şifrə|sifr[eə]|parol|pin|code|kod|secret|token|otp|cvv|cvc|credential/i;
// Only the schema and values saved together on this order line are evidence.
export function customerOrderInputs(order,security){
 const snapshot=order.checkout_snapshot||{};
 const items=snapshot.cartVersion===2&&Array.isArray(snapshot.items)?snapshot.items:[snapshot];
 return items.map((item,index)=>{
  if(!item?.detailsCipher||!Array.isArray(item.fields)||!item.fields.length)return {index,fields:[],unavailable:false};
  try{
   const values=JSON.parse(security.decryptSecret(item.detailsCipher));
   if(!values||typeof values!=='object'||Array.isArray(values))throw Error('INVALID_ORDER_INPUTS');
   const seen=new Set(),fields=[];
   for(const def of item.fields){
    if(!def||def.enabled===false||def.privateConfirmation||def.key==='password_confirm'||typeof def.key!=='string'||seen.has(def.key)||!Object.hasOwn(values,def.key))continue;
    const value=values[def.key];if(typeof value!=='string'||!value.trim())continue;
    seen.add(def.key);
    const label=typeof def.label==='string'&&def.label.trim()?def.label:def.key;
    const sensitive=!!(def.sensitive||Number(def.digits)>0||['password','pin','secret'].includes(String(def.type).toLowerCase())||secret.test(def.key+' '+label));
    fields.push({label,sensitive,value:sensitive?mask:value});
   }
   return {index,fields,unavailable:false};
  }catch{return {index,fields:[],unavailable:true};}
 });
}
