// Browser hints are diagnostics only; they never determine bank/payment status.
export function widgetIssue(value){
 const err=value?.originEvent||value?.error||{},code=String(err.statusCode||err.code||err.name||'').toUpperCase();
 const text=String(err.statusMessage||err.message||value?.message||'');
 const google=/\bOR_[A-Z0-9_]{3,50}\b/.exec(text)?.[0];
 const allowed=['CANCELED','CANCELLED','ABORTERROR','DEVELOPER_ERROR','MERCHANT_ACCOUNT_ERROR','INTERNAL_ERROR','BUYER_ACCOUNT_ERROR'];
 return {code:google||allowed.find(x=>code===x)||'WIDGET_ERROR',stage:google||['DEVELOPER_ERROR','MERCHANT_ACCOUNT_ERROR'].includes(code)?'configuration':code==='CANCELED'||code==='CANCELLED'||code==='ABORTERROR'?'customer_closed':'wallet',source:'browser_hint'};
}
export const widgetIssueText='Google Pay pəncərəsi tamamlanmadı. Bank nəticəsi ayrıca yoxlanılır. Yenidən sınamaq üçün eyni ödəniş pəncərəsini açın; yeni alış yaradılmır.';
