const zone={timeZone:'Asia/Baku'};
const days=new Intl.DateTimeFormat('en-CA',{...zone,year:'numeric',month:'2-digit',day:'2-digit'});
export const ownerDay=value=>days.format(new Date(value));
export function groupOwnerEvents(entries){
 const groups=[];
 for(const row of entries){const day=ownerDay(row.created_at),prev=groups.at(-1);
  if(['support.send','support.claim','support.close','support.transfer'].includes(row.action)&&row.thread&&prev?.action===row.action&&prev.actor_login===row.actor_login&&prev.thread===row.thread&&prev.day===day){prev.count++;prev.first=row.created_at;}
  else groups.push({...row,day,count:1,first:row.created_at});
 }
 return groups;
}
export function ownerIcon(name){
 const paths={key:'M21 3l-6 6m2-2 3 3m-6 0a5 5 0 1 1-2-2L21 3',log:'M3 12a9 9 0 1 1 3 7M3 5v7h7m2-5v6l4 2',lock:'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',unlock:'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7-3',trash:'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5',chat:'M4 5h16v12H9l-5 4z',order:'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4m-8 4v10',balance:'M4 8h16v12H4zM4 8V5h13m-2 8h5'};
 const n=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(n.namespaceURI,'path');
 n.setAttribute('viewBox','0 0 24 24');n.setAttribute('aria-hidden','true');p.setAttribute('d',paths[name]||paths.log);n.append(p);return n;
}
