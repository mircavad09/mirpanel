
import {spotifyDeliveryPrefill} from './spotify-delivery-prefill.mjs';

export const SPOTIFY_RESET='https://accounts.spotify.com/en/password-reset';
export const PASSWORD_NOTE='Daxil etdiyiniz şifrə yanlışdır. Zəhmət olmasa, aşağıdakı linkə keçid edərək şifrənizi sıfırlayın:';
export const passwordNote=link=>PASSWORD_NOTE+(link?'\n🔗 '+link:'');
export const PASSWORD_UPDATE_LABEL={az:'🔄 Müştəri şifrəni yenilədi',en:'🔄 Customer updated the password'};
export const PASSWORD_WAIT_LABEL={az:'Müştəri gözlənilir',en:'Waiting for customer'};
export const isSpotify=title=>/spotify/i.test(String(title||''));
export const isClosedPasswordOrder=o=>!!(o.completed_at||o.fulfillment_cancellation?.full||['completed','rejected','cancelled','canceled','refunded','expired','failed'].includes(o.status));
export function passwordAccount(o,security){
 const items=o.checkout_snapshot?.cartVersion===2?o.checkout_snapshot.items:null;
 if(!security||items&&items.length!==1)return null;
 try{return spotifyDeliveryPrefill(o,{productId:o.product_id,title:o.product_title,planName:o.plan_name},0,security);}catch{return null;}
}
export function securePasswordUrl(value){
 if(!/^https:\/\/[^\s<>"'\\]+$/i.test(value))return null;
 try{const u=new URL(value);return u.username||u.password?null:u.href;}catch{return null;}
}
export function passwordNoticeParts(value){
 return String(value||'').split(/(https:\/\/[^\s<>"'\\]+)/gi).flatMap((text,index)=>{
  if(!text)return [];
  const href=index%2===1?securePasswordUrl(text):null;
  return [href?{text,href}:{text}];
 });
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const wait='⏳ Sifarişiniz gözləmədədir. Şifrənizi sıfırlayıb yeni şifrəni göndərmədiyiniz müddətcə sifarişiniz gözləmədə qalacaq. Zəhmət olmasa, şifrənizi sıfırlayın — əməkdaşlarımız sizi gözləyir. 💛';
export function passwordCorrectionMail(o,origin,{note,security}={}){
 const spotify=isSpotify(o.product_title),code=o.order_code,account=passwordAccount(o,security);
 const service=spotify?'Spotify ':'',gmail=spotify?account?.email:'';
 const first=String(o.name||'').trim();
 const hello=first?'Salam, '+first+'! 👋':'Salam!';
 const header='Sifariş №: '+code+' · Məhsul: '+o.product_title+(gmail?' · Spotify Gmail-iniz: '+gmail:'');
 const wrong='Daxil etdiyiniz '+service+'şifrəsi yanlışdır.';
 const reset=passwordNoticeParts(note).find(x=>x.href)?.href||(spotify?SPOTIFY_RESET:null);
 const orderUrl=origin+'/sifarislerim?order='+encodeURIComponent(code);
 const footer='Bu e-poçtda şifrəniz göstərilmir.';
 const textBody=[hello,header,wrong,'Zəhmət olmasa, şifrənizi sıfırlayın:'+(reset?' '+reset:''),wait,'Sonra yeni şifrəni sifarişinizə yazın: '+orderUrl,footer].join('\n\n');
 const htmlBody='<!doctype html><html lang="az"><body style="margin:0;background:#fff;color:#202124;font:16px/1.5 Arial,sans-serif"><main style="max-width:560px;margin:auto;padding:24px">'
  +'<p>'+escape(hello)+'</p><p style="padding:14px;background:#f1f3f4;border-radius:10px">'+escape(header)+'</p><p>'+escape(wrong)+'</p>'
  +'<p>Zəhmət olmasa, şifrənizi sıfırlayın: '+(reset?'<a style="color:#1967d2" href="'+escape(reset)+'" target="_blank" rel="noopener noreferrer">'+escape(reset)+'</a>':'')+'</p>'
  +'<p style="padding:14px;background:#fff4bf;border-radius:10px">'+escape(wait)+'</p><p>Sonra yeni şifrəni sifarişinizə yazın:</p>'
  +'<a style="display:inline-block;background:#ffd84d;color:#181818;font-weight:bold;padding:10px 16px;border-radius:8px;text-decoration:none" href="'+escape(orderUrl)+'">Yeni şifrəni göndər →</a><p>'+escape(footer)+'</p></main></body></html>';
 return {user:{email:o.email},subject:'MirPanel · Sifariş № '+code+' — '+service+'şifrəniz yanlışdır',textBody,htmlBody};
}
