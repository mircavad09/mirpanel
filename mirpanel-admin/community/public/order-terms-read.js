import {withRequestSignal} from '/request-lifecycle.mjs?v=abort-compat-1';
export async function readOrderTerms(productId,index,{fresh=false}={}){
 const path='/api/payments/shop/terms?'+new URLSearchParams({productId,planIndex:String(index),...(fresh?{refresh:'1'}:{})});
 for(let attempt=0;attempt<2;attempt++){
  try{return await withRequestSignal([],5500,async signal=>{
   const r=await fetch(path,{credentials:'same-origin',cache:'no-store',signal});
   if(!/^application\/json\b/i.test(r.headers.get('Content-Type')||''))throw Object.assign(Error('Şərt xidməti düzgün cavab vermədi.'),{code:'ORDER_TERMS_RESPONSE_INVALID'});
   const d=await r.json();
   if(!r.ok)throw Object.assign(Error(d.error||'Şərtlər yüklənmədi.'),{status:r.status,code:d.code,requestId:/^[a-f0-9-]{36}$/i.test(d.requestId||'')?d.requestId:undefined});
   const q=d.items?.[0];
   if(q?.productId!==productId||q.planIndex!==index||typeof q.terms!=='string'||!q.termsVersion||!Array.isArray(q.fields))throw Object.assign(Error('Şərt xidməti düzgün cavab vermədi.'),{code:'ORDER_TERMS_RESPONSE_INVALID'});
   return d;
  });}catch(error){
   if(attempt||!([500,502,503,504].includes(error.status)||['TypeError','TimeoutError'].includes(error.name)))throw error;
   await new Promise(resolve=>setTimeout(resolve,350));
  }
 }
}
