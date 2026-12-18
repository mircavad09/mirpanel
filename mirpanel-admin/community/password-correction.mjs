
import {spotifyDeliveryPrefill} from './spotify-delivery-prefill.mjs';

export const SPOTIFY_RESET='https://accounts.spotify.com/en/password-reset';
export const PASSWORD_NOTE='Daxil etdiyiniz şifrə yanlışdır. Zəhmət olmasa, aşağıdakı linkə keçid edərək şifrənizi sıfırlayın:';
export const passwordNote=link=>PASSWORD_NOTE+(link?'\n🔗 '+link:'');
export const PASSWORD_UPDATE_LABEL={az:'🔄 Müştəri şifrəni yenilədi',en:'🔄 Customer updated the password'};
export const PASSWORD_WAIT_LABEL={az:'Müştəridən geri dönüş gözlənilir',en:'Waiting for customer'};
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
function spotifyMail(o,origin,gmail){
 const code=o.order_code,orderUrl=(securePasswordUrl(origin)?.replace(/\/$/,'')||'https://mirpanel.com')+'/sifarislerim?order='+encodeURIComponent(code);
 const title='⚠️ Spotify şifrəniz yanlışdır';
 const name=String(o.name||'').trim();
 const intro=(name?'Salam, '+name+'!':'Salam!')+' Sifarişinizi aktiv edə bilmədik, çünki göndərdiyiniz Spotify şifrəsi düz deyil. Narahat olmayın — 2 dəqiqəlik işdir.';
 const rows=[['Sifariş','№ '+code],['Məhsul',[o.product_title,o.plan_name].filter(Boolean).join(' · ')],['Spotify hesabınız',gmail||'—']];
 const steps=[
  ['Spotify şifrənizi sıfırlayın','Aşağıdakı mavi düyməyə basın, Spotify sizə e-poçtla link göndərəcək.'],
  ['Yeni şifrə təyin edin','Spotify-dan gələn linkdə yeni şifrəni yazın.'],
  ['Yeni şifrəni bizə göndərin','Sarı düyməyə basın, sifarişinizdə yeni şifrəni yazıb "Göndər" basın.']
 ];
 const actions=[
  ['🔑 1. Spotify şifrəsini sıfırla',SPOTIFY_RESET,'#1755a6','#ffffff'],
  ['✓ 3. Yeni şifrəni göndər',orderUrl,'#ffda51','#211706']
 ];
 const pending='⏳ Yeni şifrəni göndərənə qədər sifarişiniz gözləmədə qalır. Göndərən kimi əməkdaşlarımız aktiv edəcək. 💛';
 const footer='Təhlükəsizlik üçün bu e-poçtda şifrəniz göstərilmir.';
 const textBody=[title,intro,rows.map(([label,value])=>label+' · '+value).join('\n'),
  steps.map(([label,value],index)=>(index+1)+'. '+label+'\n'+value).join('\n\n'),
  actions.map(([label,href])=>label+'\n'+href).join('\n\n'),pending,footer].join('\n\n');
 const htmlBody='<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
  +'<body style="margin:0;background-color:#edf0f4;color:#202124;font:16px/1.5 Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" style="background-color:#edf0f4"><tr><td align="center" style="padding:16px 10px">'
  +'<table role="presentation" width="100%" cellspacing="0" style="max-width:560px;background-color:#ffffff;color:#202124;border-radius:14px"><tr><td style="padding:20px">'
  +'<h1 style="font-size:23px;line-height:1.25;margin:0 0 12px;color:#8e2532">'+escape(title)+'</h1><p style="margin:0 0 16px">'+escape(intro)+'</p>'
  +'<table width="100%" cellspacing="0" style="background-color:#f1f3f6;color:#202124;overflow-wrap:anywhere">'+rows.map(([label,value])=>'<tr><th scope="row" style="text-align:left;padding:7px 10px">'+escape(label)+'</th><td style="padding:7px 10px">'+escape(value)+'</td></tr>').join('')+'</table>'
  +'<table role="presentation" width="100%" cellspacing="0" style="margin:12px 0">'+steps.map(([label,value],index)=>'<tr><td style="padding:8px 10px 8px 0;vertical-align:top"><span style="display:inline-block;background-color:#ffda51;color:#211706;border-radius:50%;width:26px;line-height:26px;text-align:center;font-weight:bold">'+(index+1)+'</span></td><td style="padding:8px 0"><strong>'+escape(label)+'</strong><br>'+escape(value)+'</td></tr>').join('')+'</table>'
  +'<table role="presentation" width="100%" cellspacing="0">'+actions.map(([label,href,background,color])=>'<tr><td style="padding:0 0 8px"><a target="_blank" rel="noopener noreferrer" style="display:block;background-color:'+background+';color:'+color+';font-weight:bold;padding:11px 12px;border-radius:8px;text-align:center;text-decoration:none" href="'+escape(href)+'">'+escape(label)+'</a></td></tr>').join('')+'</table>'
  +'<p style="padding:12px;background-color:#fff4bf;color:#392a06;border-radius:8px">'+escape(pending)+'</p><p style="margin:0;font-size:13px;color:#525965">'+escape(footer)+'</p></td></tr></table></td></tr></table></body></html>';
 return {user:{email:o.email},subject:'MirPanel · Sifariş № '+code+' — Spotify şifrəniz yanlışdır',textBody,htmlBody};
}
export function passwordCorrectionMail(o,origin,{note,security}={}){
 if(isSpotify(o.product_title))return spotifyMail(o,origin,passwordAccount(o,security)?.email);
 const code=o.order_code;
 const first=String(o.name||'').trim();
 const hello=first?'Salam, '+first+'! 👋':'Salam!';
 const header='Sifariş №: '+code+' · Məhsul: '+o.product_title;
 const product=String(o.product_title||'').trim();
 const service=product?product+' ':'';
 const wrong=service?'Daxil etdiyiniz '+service+'şifrəsi yanlışdır.':'Daxil etdiyiniz şifrə yanlışdır.';
 const reset=passwordNoticeParts(note).find(x=>x.href)?.href;
 const orderUrl=origin+'/sifarislerim?order='+encodeURIComponent(code);
 const footer='Bu e-poçtda şifrəniz göstərilmir.';
 const textBody=[hello,header,wrong,'Zəhmət olmasa, şifrənizi sıfırlayın:'+(reset?' '+reset:''),wait,'Sonra yeni şifrəni sifarişinizə yazın: '+orderUrl,footer].join('\n\n');
 const htmlBody='<!doctype html><html lang="az"><body style="margin:0;background:#fff;color:#202124;font:16px/1.5 Arial,sans-serif"><main style="max-width:560px;margin:auto;padding:24px">'
  +'<p>'+escape(hello)+'</p><p style="padding:14px;background:#f1f3f4;border-radius:10px">'+escape(header)+'</p><p>'+escape(wrong)+'</p>'
  +'<p>Zəhmət olmasa, şifrənizi sıfırlayın: '+(reset?'<a style="color:#1967d2" href="'+escape(reset)+'" target="_blank" rel="noopener noreferrer">'+escape(reset)+'</a>':'')+'</p>'
  +'<p style="padding:14px;background:#fff4bf;border-radius:10px">'+escape(wait)+'</p><p>Sonra yeni şifrəni sifarişinizə yazın:</p>'
  +'<a style="display:inline-block;background:#ffd84d;color:#181818;font-weight:bold;padding:10px 16px;border-radius:8px;text-decoration:none" href="'+escape(orderUrl)+'">Yeni şifrəni göndər →</a><p>'+escape(footer)+'</p></main></body></html>';
 return {user:{email:o.email},subject:'MirPanel · Sifariş № '+code+' — şifrəniz yanlışdır',textBody,htmlBody};
}
