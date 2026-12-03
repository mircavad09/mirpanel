// Presentation-only links for purchased-account messages; raw delivery stays the copy source.
const candidates=/https?:\/\/[^\s<>"'`]+|(?<![\p{L}\p{N}_@/.-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}][\p{L}\p{N}-]*(?::[0-9]{1,5})?(?:[/?#][^\s<>"'`]*)?/giu;
const credentialLine=/^\s*(?:e[ -]?(?:poçt|mail)|mail|şifrə|parol|password|kod|code|alınmış kod|(?:2fa|otaq|profil)\s*(?:kodu?|açarı)|pin)\s*[:：]/iu;
function destination(candidate){
 let value=candidate;
 while(value){
  if(/[.,!?;:，。،؛؟…»”’]$/u.test(value)){value=value.slice(0,-1);continue;}
  const closing=value.at(-1),opening={')':'(',']':'[','}':'{'}[closing];
  if(opening&&value.split(closing).length>value.split(opening).length){value=value.slice(0,-1);continue;}
  break;
 }
 try{const href=/^https?:\/\//i.test(value)?value:'https://'+value,url=new URL(href);if(['http:','https:'].includes(url.protocol)&&url.hostname&&!url.username&&!url.password)return {text:value,href};}catch{}
 return null;
}
export function linkDeliveryMessage(container){
 const walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT),nodes=[];
 while(walker.nextNode())if(!walker.currentNode.parentElement?.closest('a,button,code,input,textarea'))nodes.push(walker.currentNode);
 for(const node of nodes){
  const fragment=document.createDocumentFragment(),text=node.data;
  for(const part of text.match(/[^\r\n]*(?:\r\n|\r|\n|$)/g)||[]){
   if(!part)continue;
   if(credentialLine.test(part)||/<\/?(?:script|style)\b/i.test(part)){fragment.append(part);continue;}
   let cursor=0;
   for(const match of part.matchAll(candidates)){
    const at=match.index,before=part.slice(0,at),after=part[at+match[0].length];
    // Never link an email substring or the tail of a non-http scheme.
    if(!/^https?:\/\//i.test(match[0])&&/[a-z][a-z0-9+.-]*:/i.test(before.match(/\S*$/)?.[0]||''))continue;
    if(after==='@'||/[\p{L}\p{N}_@/.-]$/u.test(before)||/(?:[a-z][a-z0-9+.-]*:)(?:\/\/)?$/i.test(before))continue;
    const target=destination(match[0]);if(!target)continue;
    fragment.append(part.slice(cursor,at));const link=document.createElement('a');
    link.href=target.href;link.textContent=target.text;link.className='delivery-message-link';link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';link.dataset.nativeNavigation='';
    link.style.cssText='color:#2583FF;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere;word-break:break-word';
    fragment.append(link);cursor=at+target.text.length;
   }
   fragment.append(part.slice(cursor));
  }
  node.replaceWith(fragment);
 }
}
