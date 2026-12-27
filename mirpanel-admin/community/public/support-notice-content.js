export const supportNoticeIcon='/push-icon-192.png';
const graphemes=new Intl.Segmenter('az',{granularity:'grapheme'});
const contact=/[\p{L}\p{N}_.%+\-]+@[\p{L}\p{N}.\-]+|(?:\+?\d[ ().-]*){7,}\d/gu;
const clean=value=>String(value??'').replace(contact,'…')
 .replace(/[\p{Cc}\p{Cf}]/gu,c=>c==='\u200d'?c:' ').replace(/\s+/g,' ').trim();
function shorten(value,max){
 const parts=Array.from(graphemes.segment(value),part=>part.segment);
 return parts.length<=max?value:parts.slice(0,max).join('');
}
export function supportPushContent(data,hostname=''){
 const name=shorten(clean(data.name).replace(/^…$/,''),60)||'Qonaq';
 const order=/^\d{1,12}$/.test(data.order_code||'')?' · №'+data.order_code:'';
 const message=data.problem?'Problem bildirdi'+order:data.mime?.startsWith('image/')?'Şəkil göndərdi':
  data.attachment_id?'Fayl göndərdi':clean(data.body)||'Yeni mesaj';
 const apple=hostname==='web.push.apple.com'||hostname.endsWith('.push.apple.com');
 if(data.redirected)return {title:'Söhbət sizə yönləndirildi',body:name,icon:supportNoticeIcon};
 return {title:name,body:shorten(message,120),icon:apple?supportNoticeIcon:data.icon||supportNoticeIcon};
}
