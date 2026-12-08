const key='mirpanel.bell-cart.v1';
export function cartIdentity(rows){
 return JSON.stringify(rows.map(x=>[x.productId,x.planIndex,x.lineId||x.draftId||null,x.quantity,x.tokenCount||null]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
}
export function cartReminder(rows,storage,now=Date.now()){
 if(!rows.length){try{storage.removeItem(key);}catch{}return null;}
 let saved={};try{saved=JSON.parse(storage.getItem(key)||'{}')||{};}catch{}
 let start=NaN;try{start=Number(storage.getItem('mirpanel.bell-cart-start'));}catch{}
 const fingerprint=cartIdentity(rows),at=Number.isFinite(saved.at)&&saved.at<=now?saved.at:start>0&&start<=now?start:now;
 if(saved.fingerprint===fingerprint&&saved.paid)return null;
 if(saved.fingerprint!==fingerprint||saved.at!==at)try{storage.setItem(key,JSON.stringify({fingerprint,at}));}catch{}
 const count=rows.reduce((sum,row)=>sum+row.quantity,0),days=Math.floor((now-at)/86400000);
 const elapsed=days?days+' gündür gözləyir':now-at>=3600000?Math.floor((now-at)/3600000)+' saatdır gözləyir':'Bu gün əlavə edilib';
 return {kind:'cart',text:'Səbətində '+count+' məhsul var',product:'Ödənişi tamamla · '+elapsed,href:'/sebet'};
}
export function paidCartReminder(fingerprint,rows,storage){
 // Confirmation is tied to the unchanged basket. A later edit is a new basket.
 if(!fingerprint||!rows.length||cartIdentity(rows)!==fingerprint)return false;
 try{const saved=JSON.parse(storage.getItem(key)||'{}');storage.setItem(key,JSON.stringify({fingerprint,at:saved?.at||Date.now(),paid:true}));return true;}catch{return false;}
}
