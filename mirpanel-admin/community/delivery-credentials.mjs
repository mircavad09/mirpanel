import {validVoucherCodes} from './voucher-content.mjs';
import {projectRoomCredentials} from './netflix-room-password.mjs';

export const deliveryPreparingMessage='Hesabınız hazırlanır. Hazır olan kimi burada görünəcək və e-poçtla bildiriş gələcək.';
export const liveDeliverySQL=(alias='d')=>`left(coalesce(${alias}.actor,''),20)<>'credentials-invalid:'`;
export const invalidDeliveryPrefix='credentials-invalid:';
const text=value=>typeof value==='string'&&!!value.trim();
export function usableDelivery(value,{room=false,requiresAccount=false,legacyMessage=false}={}){
 if(!value||value.room_access_ended)return false;
 if(room)return text(value.email)&&text(value.password);
 if(text(value.email)&&text(value.password))return true;
 if(!room&&!requiresAccount&&(value.kind==='service'||validVoucherCodes(value.codes)))return true;
 return (legacyMessage||requiresAccount)&&text(value.message);
}

export function readUsableDelivery(security,row,options,replacement=null){
 if(!row||row.room_access_ended||row.actor?.startsWith(invalidDeliveryPrefix))return null;
 try{
  const original=JSON.parse(security.decryptSecret(row.message_cipher));
  if(original.id!==row.id||original.order!==row.order_id||original.line!==row.line_index)return null;
  const value=projectRoomCredentials(security,row,original);
  if(replacement)Object.assign(value,replacement.credentials,{message:replacement.message});
  return usableDelivery(value,options)?value:null;
 }catch{return null;}
}

export function deliveryCredentialError(orderCode){
 console.warn('DELIVERY_CREDENTIAL_MISSING '+String(orderCode??'').replace(/[^\w-]/g,''));
 return Object.assign(Error(deliveryPreparingMessage),{status:409,code:'DELIVERY_CREDENTIAL_MISSING'});
}
