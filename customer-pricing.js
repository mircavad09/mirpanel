/* Private session prices never enter the public catalog or persistent storage. */
(()=>{'use strict';if(window.MirpanelPricing)return;
 let prices=new Map(),epoch=0,owner=null,known=false,request=null,paused=false;
 const bases=new WeakMap(),cardPrices=new WeakMap(),key=(id,index)=>JSON.stringify([id,index]);
 let transport;
 const snapshot=rows=>JSON.stringify([...rows.values()].map(x=>[x.productId,x.planIndex,x.cents,x.standardCents]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
 const value=(product,index)=>{const row=prices.get(key(product.id,index));return row?row.cents/100:undefined;};
 function attach(products){for(const p of products||[])for(const [index,plan] of (p.plans||[]).entries()){
  if(bases.has(plan))continue;const standard=Number(plan.price);bases.set(plan,standard);
  Object.defineProperty(plan,'price',{enumerable:true,configurable:true,get:()=>value(p,index)??standard});
 }return products;}
 function paint(notify=true){
  if(typeof DATA!=='undefined')attach(DATA.products);
  if(typeof renderGrid==='function'&&document.getElementById('grid'))renderGrid();
  for(const card of document.querySelectorAll('.catalog-grid [data-product-id]')){
   const exact=card.dataset.instantPlan;
   const rows=[...prices.values()].filter(x=>x.productId===card.dataset.productId&&x.standardCents>0&&(exact===undefined||String(x.planIndex)===exact));
   const minimum=rows.length?Math.min(...rows.map(x=>x.cents)):null;
   const label=card.querySelector('.homeCardPrices strong');
   if(!label)continue;
   if(!cardPrices.has(label))cardPrices.set(label,label.textContent);
   label.textContent=minimum===null?cardPrices.get(label):(minimum/100).toFixed(2)+' ₼';
  }
  if(notify)window.dispatchEvent(new Event('mirpanel:prices'));
 }
 async function refresh(){
  if(paused)return;if(request)return request;const run=epoch;
  request=(async()=>{try{
   const prefetch=window.mirpanelHomePriceRequest;
   delete window.mirpanelHomePriceRequest;
   let data;
   if(prefetch)data=await prefetch;
   else{
    transport??=import('/request-lifecycle.mjs?v=abort-compat-1');
    const {withRequestSignal}=await transport;
    data=await withRequestSignal([],document.documentElement.hasAttribute('data-home-prices-pending')?4000:12000,async signal=>{
     const r=await fetch('/api/payments/shop/prices',{credentials:'same-origin',cache:'no-store',signal});
     if(r.status===401||r.status===403)return {accountId:null,prices:[]};
     if(!r.ok)throw Error('PRICES_UNAVAILABLE');return r.json();
    });
   }
   if(run!==epoch||!Array.isArray(data?.prices))return;
   const nextOwner=data.accountId??null;
   if(known&&owner!==nextOwner){
    if(prefetch){++epoch;request=null;void refresh();return;}
    if(nextOwner!==null){if(prices.size){prices.clear();paint();}return;}
   }

   const next=new Map(data.prices.map(x=>[key(x.productId,x.planIndex),x]));
   const changed=nextOwner!==owner||snapshot(next)!==snapshot(prices);
   owner=nextOwner;known=true;prices=next;if(changed)paint();
  }catch{/* A failed refresh is not a new price. Account changes clear private values below. */}
  finally{if(run===epoch){request=null;window.dispatchEvent(new Event('mirpanel:home-prices-ready'));}}})();return request;
 }
 window.MirpanelPricing={attach,refresh,minimum:(id,fallback)=>{const rows=[...prices.values()].filter(x=>x.productId===id&&x.standardCents>0);return rows.length?Math.min(...rows.map(x=>x.cents)):fallback;},standard:plan=>bases.get(plan)??Number(plan.price)};
 window.addEventListener('mirpanel:account',e=>{
  const next=e.detail?.user_id??e.detail?.id??null;
  if(known&&next===owner)return;
  if(!known&&request&&document.documentElement.hasAttribute('data-home-prices-pending')){
   known=true;owner=next;return;
  }
  known=true;
  ++epoch;request=null;owner=next;prices.clear();paint();void refresh();
 });
 window.addEventListener('mirpanel:route-ready',()=>{paint(false);void refresh();});
 window.addEventListener('storage',e=>{if(e.key==='mirpanel.auth.signedOut'){++epoch;request=null;prices.clear();owner=null;known=true;paint();void refresh();}});
 window.addEventListener('pagehide',()=>{paused=true;++epoch;request=null;prices.clear();});
 window.addEventListener('pageshow',e=>{paused=false;if(e.persisted){++epoch;request=null;prices.clear();paint();}void refresh();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 void refresh();
})();
