// SR-1 (AGENTS 134): customers order, pay and receive on the site; help is the site's live support.
// Old CMS text (stored drafts, history, restored versions) may still mention the retired messenger.
// It is rewritten on every CMS read and publish, so it can never reach a page or a file again.
export const AFTER_PAYMENT='Ödənişdən sonra sifarişiniz Sifarişlərim bölməsində görünəcək.';
const NAME='(?:whats\\s*-?\\s*app|ватсап|вотсап|вацап)';
const HIT=new RegExp(NAME+'|wa\\.me/|51[\\s-]*524[\\s-]*35[\\s-]*45','i');
const re=(source,flags='giu')=>new RegExp(source,flags);
const S='[^.!?\\n<>]*';
const rules=[
 [re('(?:https?://)?(?:wa\\.me|(?:api|web|chat|www)\\.whatsapp\\.com|whatsapp\\.com)[^\\s"\'<>)]*'),'https://mirpanel.com/elaqe'],
 // Whole sentences of the retired flow.
 [re('Saytımızda qeydiyyat tələb olunmur\\.\\s*'),''],
 [re('Plan seç\\s*→'+S+NAME+S+'[.!]?'),AFTER_PAYMENT],
 [re(S+NAME+S+'(?:avtomatik açıl|yönləndiril|təqdim olunacaq|открое|перенаправ)'+S+'[.!]?'),AFTER_PAYMENT],
 [re(S+'(?:redirect|open)'+S+NAME+S+'[.!]?'),AFTER_PAYMENT],
 [re(S+NAME+' üzərindən rahat sifariş olunur'+S+'[.!]?'),AFTER_PAYMENT],
 [re(NAME+'[- ]?a göndər'),'Ödənişə keç'],
 // Fields, contacts and support mentions.
 [re(NAME+'\\s+(nömrə|number|номер)'),'telefon $1'],
 [re('(?:rəsmi\\s+)?'+NAME+'\\s+(?:dəstək\\s+)?(?:xətt|hesab|nömrə)\\p{L}*?(?:a|ə)(?=[^\\p{L}]|$)'),'canlı dəstəyə'],
 [re('(?:rəsmi\\s+)?'+NAME+'\\s+(?:dəstək\\s+)?(?:xətti|hesabı)'),'canlı dəstək'],
 [re('(?:rəsmi\\s+)?'+NAME+'\\s+(dəstə\\p{L}*)'),'canlı $1'],
 [re(NAME+'\\s+(?:üzərindən|vasitəsilə)\\s+dəstək'),'saytdakı canlı dəstək'],
 [re(NAME+'\\s+ilə\\s+(?:yaz|əlaqə)(?=[^\\p{L}]|$)'),'canlı dəstəyə yaz'],
 [re(NAME+'\\s+(?:üzərindən|ilə)'),'canlı dəstək vasitəsilə'],
 [re(NAME+"[-'’ ]?(?:ya|yə|a|ə)(?=[^\\p{L}]|$)"),'canlı dəstəyə'],
 [re(NAME+"[-'’ ]?(?:dan|dən)(?=[^\\p{L}]|$)"),'canlı dəstəkdən'],
 [re(NAME+"[-'’ ]?(?:da|də)(?=[^\\p{L}]|$)"),'canlı dəstəkdə'],
 [re(NAME+'(?:\\s*:)?\\s*(?:\\+?994|0)[\\s-]*51[\\s-]*524[\\s-]*35[\\s-]*45'),'canlı dəstək'],
 [re(NAME),'canlı dəstək'],
 [re('(?:\\+?994|0)[\\s-]*51[\\s-]*524[\\s-]*35[\\s-]*45'),'canlı dəstək']
];
export function customerCopy(value){
 const source=String(value??'');
 if(!HIT.test(source))return source;
 let text=source;
 for(const [pattern,replacement]of rules)text=text.replace(pattern,(match,...groups)=>{
  const lead=match.match(/^\s*/)[0],next=replacement.replace('$1',typeof groups[0]==='string'?groups[0]:'');
  return lead&&next?lead+next:next;
 });
 // A replacement that starts a sentence keeps its capital letter.
 return text.replace(/(^|[.!?>\n]\s*|^[\s•\-–*]+)(canlı dəst|telefon |saytdakı )/gmu,(_,before,word)=>before+word[0].toLocaleUpperCase('az')+word.slice(1));
}
// A stored banner with such a link advertises the retired messenger: only the owner still sees it.
export const retiredLink=url=>/^https:\/\/(?:wa\.me|(?:[a-z]+\.)?whatsapp\.com)(?:[/?#]|$)/i.test(String(url||''));
// Internal names stay for old orders and saved data; they are never shown.
const INTERNAL=new Set(['id','key','type','flow','orderFlow','category','seoSlug','slug','image','desktopImage','mobileImage','path','ogImage','logo','stockSignature','stockContract','stockIdentityId','pricingId']);
export function customerCopyDeep(value,key=''){
 if(typeof value==='string')return INTERNAL.has(key)?value:customerCopy(value);
 if(Array.isArray(value))return value.map(item=>customerCopyDeep(item,key));
  // The catalogue is evaluated in its own realm: compare by kind, never by prototype.
 if(value&&typeof value==='object')
  return Object.fromEntries(Object.entries(value).map(([k,item])=>[k,customerCopyDeep(item,k)]));
 return value;
}
