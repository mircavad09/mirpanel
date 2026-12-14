const domain=/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)(?=$|[/:?#.,;!()\[\]{}])/i;
const tokens=/(^|[\s<>"'“”‘’(\[{])([^\s<>"'“”‘’]+)/gu;
function endOfLink(value){
 let end=value;
 while(end){
  const last=end.at(-1);
  if(/[.,;:!?]/.test(last)){end=end.slice(0,-1);continue;}
  const open={')':'(',']':'[','}':'{'}[last];
  if(open&&end.split(last).length>end.split(open).length){end=end.slice(0,-1);continue;}
  break;
 }
 return end;
}
// Plain text is emitted as DOM text nodes (or the existing emoji renderer).
// Neither the message nor the display form of a URL is parsed as HTML.
export function linkify(node,value,plain){
 const text=String(value??''),doc=node.ownerDocument;node.replaceChildren();
 const append=value=>{if(!value)return;if(!plain){node.append(doc.createTextNode(value));return;}const span=doc.createElement('span');plain(span,value);node.append(...span.childNodes);};
 let from=0;
 for(const match of text.matchAll(tokens)){
  const candidate=endOfLink(match[2]),explicit=/^https?:\/\//i.test(candidate),bare=domain.exec(candidate);
  if(!explicit&&(!bare||bare.index!==0||candidate.includes('@')))continue;
  const href=explicit?candidate:'https://'+candidate;
  try{
   const url=new URL(href);if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password||candidate.includes('\\'))continue;
   const start=match.index+match[1].length;
   append(text.slice(from,start));
   const a=doc.createElement('a');a.className='sc-safe-link';a.href=href;a.target='_blank';a.rel='noopener noreferrer nofollow';a.textContent=candidate;node.append(a);
   from=start+candidate.length;
  }catch{}
 }
 append(text.slice(from));return node;
}
