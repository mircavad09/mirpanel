// Explicit voucher fields only. Never guess a code from an account/password or
// an arbitrary delivery message. All callers must authorize the delivery first.
export function validVoucherCodes(codes){
 return Array.isArray(codes)&&codes.length>0&&codes.length<=100&&codes.every(c=>typeof c==='string'&&c.trim()&&c.length<=4096&&!/[\x00-\x1f\x7f]/.test(c))&&codes.join('\n').length<=8000;
}
export function voucherInstructions(text){
 return String(text||'').split(/\r?\n/).filter(line=>!/(?:yüklənm[əe]|yükləmə|top[ -]?up).*tamamland[ıi][\s.!✓✔✅]*$/iu.test(line)).join('\n').trim();
}
export function decodeVoucherResult(text){
 try{const v=JSON.parse(text);if(v.kind==='voucher'&&v.version===1&&validVoucherCodes(v.codes))return v.codes;}catch{}
 // Older worker persisted delivery[].join('\n'). Only the unambiguous single
 // code case can be recovered without the original array boundaries.
 return validVoucherCodes([text])?[text]:null;
}
export function voucherProjection(value,codes,instructions){
 return {kind:'voucher',codes:[...codes],instructions:voucherInstructions(instructions),text:codes.join('\n')};
}
export async function deliveryContent(db,security,row,value){
 if(value.kind==='voucher'&&validVoucherCodes(value.codes)&&!value.email&&!value.password)return voucherProjection(value,value.codes,value.instructions);
 if(value.email||value.password)return null;
 if(!db)return null;
 const present=(await db.query("select to_regclass('mirpanel_community.epinby_order_units') units,to_regclass('mirpanel_community.api_dispatches') dispatches")).rows[0];
 if(!present?.units||!present.dispatches)return null;
 const u=(await db.query(`select u.result_cipher from mirpanel_community.epinby_order_units u join mirpanel_community.api_dispatches d on d.id=u.dispatch_id
  where u.id=$1 and d.order_id=$2 and d.line_index=$3 and d.settings->>'provider'='epinby' and d.settings->>'type'='VOUCHER' and u.state in('succeeded','delivered')`,[row.id,row.order_id,row.line_index])).rows[0];
 const fallback={kind:'voucher',codes:[],text:String(value.message||''),instructions:''};
 if(!u){
  const mapping=(await db.query("select 1 from mirpanel_community.api_dispatches where order_id=$1 and line_index=$2 and settings->>'type'='VOUCHER' limit 1",[row.order_id,row.line_index])).rowCount;
  return mapping?fallback:null;
 }
 if(!u.result_cipher)return fallback;
 const codes=decodeVoucherResult(security.decryptSecret(u.result_cipher));if(!codes)return fallback;
 const joined=codes.join('\n'),text=String(value.message||'');
 // Bind old provider evidence to this exact saved delivery. Do not reinterpret
 // altered/mismatching text or silently discard its contents.
 if(text!==joined&&!text.startsWith(joined+'\n\n'))return fallback;
 return voucherProjection(value,codes,text.slice(joined.length));
}
