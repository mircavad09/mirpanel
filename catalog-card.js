/* Shared presentation only: price/availability decisions stay with the caller. */
(function(root){'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function paintSalesRank(cards,scores){
  const best=new Set([...new Set([...cards].filter(card=>card.hasAttribute('data-cart-available')).map(card=>card.dataset.productId))]
   .filter(id=>scores.get(id)>0).sort((a,b)=>scores.get(b)-scores.get(a)||a.localeCompare(b)).slice(0,3));
  for(const card of cards)card.toggleAttribute('data-sales-top',best.has(card.dataset.productId));
 }
 const imageAlt=(product,title)=>String(product.imageAlt||'').trim()||String(title||product.seoH1||product.title||'').trim()||'Məhsul';
 function render(p,index,url,title,price,shownPrice,stock='',home=true){
  const exact=new URL(url,'https://mirpanel.com').searchParams.get('plan');
  if(root.MirpanelPricing){root.MirpanelPricing.attach([p]);const values=(p.plans||[]).filter(plan=>root.MirpanelPricing.standard(plan)>0).map(plan=>Number(plan.price));if(values.length){price=Math.min(...values);shownPrice=price.toFixed(2)+' '+(p.currency||'₼');}}
  if(exact!==null&&/^\d+$/.test(exact)&&p.plans?.[Number(exact)]){const selected=p.plans[Number(exact)];price=Number(selected.price);shownPrice=price.toFixed(2)+' '+(p.currency||'₼');title+=' — '+(String(selected.label||selected.name||'').trim()||(selected.durationDays?selected.durationDays+' gün':selected.months?selected.months+' ay':'Paket'));}
  const plan=exact!==null?p.plans?.[Number(exact)]:(p.plans||[]).find(v=>Number(v.price)===price),cents=Math.round(price*100),old=Math.round(Number(plan?.regularPrice)*100),discount=Number.isSafeInteger(cents)&&cents>0&&Number.isSafeInteger(old)&&old>cents;
  const canBuy=Number.isFinite(price)&&price>0, action=canBuy?"Sifariş et":"Məhsula bax";
  const href=esc(url),id=esc(p.id),best=p.bestSeller===true;
  return `<article class="card homeProductCard${p.epinbyGroup?' epinby-game-card':''}" data-product-id="${id}" aria-labelledby="home-card-${id}" style="animation-delay:${Math.min(index*.03,.25)}s"><div class="imgWrap">${home?`<a class="homeCardImageLink" tabindex="-1" href="${href}" aria-labelledby="home-card-${id}"></a>`: ''}<img class="img" src="${esc(p.image)}" alt="${esc(imageAlt(p,title))}" loading="lazy" decoding="async">${discount?`<span class="homeCardDiscount">-${Math.round((old-cents)/old*100)}%</span>`:''}<div class="homeCardLabels"${best?'':' data-sales-only'}><span>Ən çox satılan</span></div><span class="homeCardSoldOut">Tükənib</span></div><div class="pad homeCardBody"><h3 class="title" id="home-card-${id}" title="${esc(title)}">${home?`<a href="${href}">${esc(title)}</a>`:esc(title)}</h3><div class="homeCardPrices"><strong>${esc(shownPrice)}</strong>${discount?`<del>${(old/100).toFixed(2)} ${esc(p.currency||'₼')}</del>`:''}</div><p class="homeCardSales" data-home-sales-id="${id}" hidden></p><a class="homeCardOrder" href="${esc(url)}" aria-label="${action} — ${esc(title)}" title="${action}"><span aria-hidden="true">→</span></a>${home&&canBuy?`<button type="button" class="homeCardAdd" aria-label="Səbətə əlavə et — ${esc(title)}"><span aria-hidden="true">+</span><span class="homeCardBuyText" aria-hidden="true">İndi al</span></button>`: ''}</div></article>`;
 }
 if(typeof module==='object'&&module.exports)module.exports={render,imageAlt,paintSalesRank};else{root.MirpanelCatalogCard={render,imageAlt,paintSalesRank};if(!document.querySelector('link[href*="catalog-card.css"]')){const css=document.createElement('link');css.rel='stylesheet';css.href='/catalog-card.css?v=as-2';document.head.append(css);}}
})(globalThis);
