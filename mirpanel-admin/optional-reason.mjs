// SX-1: the owner, staff and sellers may leave a reason empty. Blank and missing mean the same.
export const REASON_NOT_GIVEN='Səbəb yazılmayıb';
// Who cancelled, for the panel's own archive only; customers never receive it.
export const cancelledBy=(actor,team)=>team?{role:team.role==='seller'?'seller':'staff',name:team.login}:{role:String(actor||'').startsWith('seller:')?'seller':'admin'};
export function optionalReason(value,max,message='Səbəb ən çox '+max+' simvol olmalıdır.'){
 if(value==null)return '';
 if(typeof value!=='string')throw Object.assign(Error(message),{status:400});
 if(!value.trim())return '';
 if(value.length>max||value.includes('\0'))throw Object.assign(Error(message),{status:400});
 return value;
}
