import {validVoucherCodes} from './voucher-content.mjs';
import {projectRoomCredentials} from './netflix-room-password.mjs';

export const deliveryPreparingMessage='Hesabınız hazırlanır. Hazır olan kimi burada görünəcək və e-poçtla bildiriş gələcək.';
export const liveDeliverySQL=(alias='d')=>`left(coalesce(${alias}.actor,''),20)<>'credentials-invalid:'`;
export const invalidDeliveryPrefix='credentials-invalid:';
const text=value=>typeof value==='string'&&!!value.trim();
const email=value=>text(value)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const credentialLine=/(?:^|\n)\s*(?:[^\p{L}\p{N}\n]*)(?:e[- ]?poçt|e-?mail|gmail)\s*[:：=]\s*(\S+)[ \t]*(?:\n|$)/iu;
const passwordLine=/(?:^|\n)\s*(?:[^\p{L}\p{N}\n]*)(?:şifrə(?:si)?|password|parol[ae]?)\s*[:：=]\s*([^\n]+)/iu;
export function usableDelivery(value,{room=false,requiresAccount=false,legacyMessage=false}={}){
 if(!value)return false;
 if(email(value.email)&&text(value.password))return !room||text(value.roomName)&&/^\d{4}$/.test(value.roomCode);
 if(!room&&!requiresAccount&&(value.kind==='service'||validVoucherCodes(value.codes)))return true;
 if(legacyMessage&&email(credentialLine.exec(value.message||'')?.[1])&&text(passwordLine.exec(value.message||'')?.[1]))return !room;
 // Older products may deliver a textual code or service receipt without
 // a separate schema. Do not treat generic stock instructions as credentials.
 return !room&&!requiresAccount&&legacyMessage&&text(value.message)&&
  /(?:^|\n)\s*(?:kod|code|pin|voucher|redeem)\s*[:：=]\s*\S+/iu.test(value.message);
}

export function readUsableDelivery(security,row,options){
 if(!row||row.room_access_ended)return null;
 try{
  const original=JSON.parse(security.decryptSecret(row.message_cipher));
  if(original.id!==row.id||original.order!==row.order_id||original.line!==row.line_index)return null;
  const value=projectRoomCredentials(security,row,original);
  return usableDelivery(value,options)?value:null;
 }catch{return null;}
}

export function deliveryCredentialError(orderCode){
 console.warn('DELIVERY_CREDENTIAL_MISSING '+String(orderCode??'').replace(/[^\w-]/g,''));
 return Object.assign(Error(deliveryPreparingMessage),{status:409,code:'DELIVERY_CREDENTIAL_MISSING'});
}
