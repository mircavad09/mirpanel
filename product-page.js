(function () {
  let activeRoot=null,scope=null;
  const salesDisplay=import('/product-sales-display.mjs?v=checkpoint-14390-1');
  let planScrollModule;
  function mountPackageViewport(container,signal){
    // Scrolling is independent of the price/summary enhancement imports.
    const load=attempt=>{
      if(signal.aborted||!container?.isConnected)return;
      if(!planScrollModule)planScrollModule=import('/product-plan-scroll.mjs?v=compact-product-20261129-v3'+(attempt?'&retry=1':'')).catch(error=>{planScrollModule=null;throw error;});
      void planScrollModule.then(m=>{if(!signal.aborted&&container.isConnected)m.mountPlanScroll(container,{signal});}).catch(()=>{
        if(!attempt&&!signal.aborted){const timer=setTimeout(()=>load(1),250);signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});}
      });
    };load(0);
  }
  function disposeProductPage(){
    scope?.abort();scope=null;activeRoot=null;
    window.mirpanelResetProductSelection?.();
  }
  function productIdFromElement(element) {
    const explicit = element?.dataset?.productId;
    if (explicit) return explicit;
    const onclick = element?.getAttribute?.("onclick") || "";
    return onclick.match(/openProductPage\('([^']+)'\)/)?.[1] || "";
  }

  function productPath(productId) {
    let products = [];
    try {
      if (typeof DATA !== "undefined" && Array.isArray(DATA.products)) products = DATA.products;
    } catch {}
    const product = products.find((item) => item.id === productId);
    const slug = String(product?.seoSlug || "")
      .replace(/^\/+|\/+$/g, "")
      .replace(/-almaq$/, "")
      .replace(/(^|-)hesab0(?=-|$)/g, "$1hesab");
    return slug ? `/mehsul/${slug}` : "/";
  }

  function rootRelativeImage(value) {
    const source = String(value || "").trim();
    if (!source) return "";
    if (/^https?:\/\//i.test(source)) {
      try {
        const url = new URL(source);
        if (url.hostname === location.hostname || url.hostname === "mirpanel.com") {
          return `${url.pathname}${url.search}`;
        }
      } catch {}
      return source;
    }
    return source.startsWith("/") ? source : `/${source.replace(/^\.?\//, "")}`;
  }

  function normalizeProductImages(product) {
    const mainImage = document.getElementById("pp-main-img");
    if (mainImage && product?.image) mainImage.src = rootRelativeImage(product.image);
    if (mainImage) {
      // The catalog's canonical image is also the source for the media backdrop.
      const media = mainImage.closest('.product-page-media');
      const backdrop = media?.querySelector('.product-page-media-backdrop');
      if (backdrop && product?.image) backdrop.src = rootRelativeImage(product.image);
      const showFallback = () => {
        if (!media || media.querySelector('[data-product-image-fallback]')) return;
        const fallback = document.createElement('span');
        fallback.dataset.productImageFallback = '';
        fallback.setAttribute('role','img');
        fallback.setAttribute('aria-label', product?.title || 'Məhsul şəkli');
        fallback.textContent = 'Şəkil hazırda yüklənmir';
        fallback.style.cssText = 'display:grid;place-items:center;min-height:160px;padding:16px;color:#b8b8c0;background:#111;text-align:center';
        mainImage.hidden = true;
        mainImage.style.setProperty('display','none','important');
        media.append(fallback);
      };
      const fitMedia = () => {
        if (!mainImage.naturalWidth || !mainImage.naturalHeight) return;
        mainImage.hidden = false;
        mainImage.style.removeProperty('display');
        media?.querySelector('[data-product-image-fallback]')?.remove();
        mainImage.closest('.product-page-media')?.style.setProperty('--product-image-ratio', String(mainImage.naturalWidth / mainImage.naturalHeight));
      };
      mainImage.addEventListener('error', showFallback);
      mainImage.addEventListener('load', fitMedia);
      if (mainImage.complete && !mainImage.naturalWidth) showFallback();
      fitMedia();
    }
    document.querySelectorAll(".product-page-root img").forEach((image) => {
      const source = image.getAttribute("src");
      if (source) image.setAttribute("src", rootRelativeImage(source));
    });
  }

  function convertSimilarCardsToLinks() {
    document.querySelectorAll("#pp-similar-list .pp-sim-card").forEach((card) => {
      if (card.tagName === "A") return;
      const productId = productIdFromElement(card);
      if (!productId) return;
      const link = document.createElement("a");
      for (const attribute of card.attributes) {
        if (attribute.name !== "onclick") link.setAttribute(attribute.name, attribute.value);
      }
      link.href = productPath(productId);
      link.innerHTML = card.innerHTML;
      card.replaceWith(link);
    });
  }

  function initializeSimilarScroll(list, signal) {
    if (!list || list.children.length <= 4) return;
    let frame = list.parentElement;
    if (!frame.classList.contains('product-page-similar-scroll')) {
      frame = document.createElement('div');
      frame.className = 'product-page-similar-scroll';
      const track = document.createElement('span');
      track.className = 'product-page-similar-track';
      track.setAttribute('aria-hidden', 'true');
      const thumb = document.createElement('span');
      thumb.className = 'product-page-similar-thumb';
      track.append(thumb);
      list.before(frame);
      frame.append(list, track);
    }
    const mobile = matchMedia('(max-width:767px)');
    const label = list.closest('aside')?.getAttribute('aria-label') || 'Oxşar məhsullar';
    const update = () => {
      const {clientHeight, scrollHeight, scrollTop} = list;
      const overflow = mobile.matches && scrollHeight > clientHeight;
      if (frame.hasAttribute('data-overflow') !== overflow) {
        frame.toggleAttribute('data-overflow', overflow);
        if (overflow) {
          list.tabIndex = 0;
          list.setAttribute('aria-label', label);
        } else {
          list.removeAttribute('tabindex');
          list.removeAttribute('aria-label');
        }
      }
      if (!overflow) return;
      const height = Math.min(clientHeight, Math.max(18, clientHeight ** 2 / scrollHeight));
      const progress = Math.max(0, Math.min(1, scrollTop / (scrollHeight - clientHeight)));
      frame.style.setProperty('--similar-thumb-size', height + 'px');
      frame.style.setProperty('--similar-thumb-offset', (clientHeight - height) * progress + 'px');
    };
    const observer = new ResizeObserver(update);
    observer.observe(list);
    list.addEventListener('scroll', update, {passive:true, signal});
    signal.addEventListener('abort', () => observer.disconnect(), {once:true});
    update();
  }

  function initializeContentTabs() {
    const tabs = [...document.querySelectorAll(".product-page-tab[data-product-tab]")];
    const panels = [...document.querySelectorAll(".product-page-panel[data-product-panel]")];
    const showPanel = (name) => {
      tabs.forEach((tab) => {
        const active = tab.dataset.productTab === name;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
        tab.setAttribute("tabindex", active ? "0" : "-1");
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.productPanel !== name;
      });
    };

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => showPanel(tab.dataset.productTab));
      tab.addEventListener("keydown", (event) => {
        const currentIndex = tabs.indexOf(tab);
        let nextIndex = currentIndex;
        if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
        else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = tabs.length - 1;
        else return;
        event.preventDefault();
        showPanel(tabs[nextIndex].dataset.productTab);
        tabs[nextIndex].focus();
      });
    });
    showPanel("about");

    document.querySelector(".product-page-action.is-about")?.addEventListener("click", (event) => {
      event.preventDefault();
      showPanel("about");
      document.getElementById("product-about")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  }

  function openNewNetflixPackages(product,signal){
    if(product?.id!=='netflix'||new URLSearchParams(location.search).get('choosePackage')!=='1')return;
    const dialog=document.createElement('dialog'),heading=document.createElement('h2'),hint=document.createElement('p'),close=document.createElement('button');
    dialog.className='netflix-purchase-packages';heading.id='netflixPurchaseTitle';heading.textContent='Netflix Şəxsi · Paket seç';
    dialog.setAttribute('aria-labelledby',heading.id);hint.setAttribute('role','status');dialog.append(heading,hint);
    const choices=[];
    for(const plan of product.plans||[]){
      if(plan.active===false||!Number.isFinite(Number(plan.price))||Number(plan.price)<=0)continue;
      const pick=document.createElement('button'),title=document.createElement('span'),price=document.createElement('strong');
      title.textContent=plan.label||plan.name||plan.months+' ay';price.textContent=Number(plan.price).toFixed(2).replace('.',',')+' ₼';
      pick.type='button';pick.append(title,price);dialog.append(pick);choices.push(pick);
      pick.onclick=async()=>{
        choices.forEach(b=>b.disabled=true);hint.textContent='Paket yoxlanılır…';
        try{
          const {startCartEntry}=await import('/community-assets/cart-entry.js?v=epinby-recipient-20261203');
          if(signal.aborted||!dialog.open)return;
          dialog.close();
          await startCartEntry(product,plan);
        }catch{if(dialog.open){hint.textContent='Paket açıla bilmədi. Yenidən cəhd edin.';choices.forEach(b=>b.disabled=false);}}
      };
    }
    if(!choices.length)hint.textContent='Hazırda satış üçün uyğun paket yoxdur.';
    close.textContent='Bağla';close.type='button';close.onclick=()=>dialog.close();dialog.append(close);
    const dispose=()=>{dialog.remove();signal.removeEventListener('abort',dispose);};
    dialog.addEventListener('close',dispose,{once:true});signal.addEventListener('abort',dispose,{once:true});
    document.body.append(dialog);dialog.showModal();
  }

  async function initializeProductPage() {
    const productId = document.body?.dataset?.productId;
    const root=document.querySelector('main#productPageView.product-page-root');
    if (!root||activeRoot===root||!productId||typeof window.openProductPage!=="function") return;
    if(scope)disposeProductPage();activeRoot=root;scope=new AbortController();const {signal}=scope;
    const staticSimilarMarkup = document.getElementById("pp-similar-list")?.innerHTML || "";
    const serverTitle=root.querySelector('#pp-main-title')?.textContent;
    window.openProductPage(productId);if(serverTitle)root.querySelector('#pp-main-title').textContent=serverTitle;
    const requested=new URLSearchParams(location.search).get('plan');
    if(requested!==null&&/^\d+$/.test(requested))document.querySelectorAll('#pp-plans-container .pp-plan-label')[Number(requested)]?.click();
    const similarList = document.getElementById("pp-similar-list");
    if (similarList && staticSimilarMarkup) similarList.innerHTML = staticSimilarMarkup;
    document.querySelector("[data-static-product-plans]")?.setAttribute("hidden", "");
    document.getElementById("pp-plans-container")?.removeAttribute("hidden");
    mountPackageViewport(document.getElementById('pp-plans-container'),signal);
    let product = null;
    try {
      if (typeof DATA !== "undefined" && Array.isArray(DATA.products)) {
        product = DATA.products.find((item) => item.id === productId) || null;
      }
    } catch {}
    openNewNetflixPackages(product,signal);
    document.querySelectorAll("#pp-plans-container .pp-plan-label").forEach((row, index) => {
      const plan = product?.plans?.[index] || {};
      const price = Number(plan.price) || 0;
      const regularPrice = Number(plan.regularPrice) || 0;
      if (!(regularPrice > price && price > 0)) {
        row.querySelector(".pp-old-price")?.remove();
        row.querySelector(".pp-plan-disc-badge")?.remove();
      }
    });
    normalizeProductImages(product);
    convertSimilarCardsToLinks();
    initializeSimilarScroll(similarList, signal);
    initializeContentTabs();
    if (product) {
      try {
        const [metrics,display,presentation] = await Promise.all([
          import('/mirpanel-admin/public/product-plan-utils.mjs?v=epinby-fields-20261129-v2'),
          import('/product-detail-display.mjs?v=epinby-fields-20261129-v2'),import('/product-plan-view.mjs?v=compact-product-20261129-v3')
        ]);
        if(!signal.aborted&&activeRoot===root&&root.isConnected)initializeDetailMetadata(root,product, {...metrics,...display,...presentation},signal);
      } catch { /* Keep the existing functioning page if enhancement cannot load. */ }
    }
  }

  function initializeDetailMetadata(root,product, utils,signal) {
    if (!root || root.dataset.detailEnhanced) return;
    root.dataset.detailEnhanced = 'true';
    root.classList.add('detail-v2');root.querySelector('#pp-main-title').textContent=utils.compactProductTitle(product,root.querySelector('#pp-main-title').textContent);root.querySelector('.product-page-description')?.remove();
    const text = (tag, className, value) => {
      const el = document.createElement(tag); el.className = className; el.textContent = value; return el;
    };
    const media = root.querySelector('.product-page-media');
    const left = root.querySelector('.product-detail-left') || text('div','product-detail-left','');
    if(!left.isConnected){media.before(left); left.append(media);}
    const sales = left.querySelector('.product-detail-sales') || text('p','product-detail-sales','');
    if(!sales.isConnected){sales.hidden = true; left.append(sales);}
    const trust = left.querySelector('.product-detail-trust') || text('ul','product-detail-trust','');
    trust.replaceChildren();
    const iconPaths = [
      '<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z"/><path d="m8 12 3 3 5-6"/>',
      '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
      '<path d="m13 2-9 12h7l-1 8 10-13h-7l0-7Z"/>',
      '<path d="m6 18 12-12"/><circle cx="7" cy="7" r="2"/><circle cx="17" cy="17" r="2"/>'
    ];
    const fact=(value,index)=>{
      const item=text('li','',''),icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
      icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
      icon.innerHTML=iconPaths[index];item.append(icon,text('span','',value));return item;
    };
    trust.append(fact('2024-dən fəaliyyət göstərir',0));
    const total=fact('',1);total.hidden=true;trust.append(total);
    const initialDelivery='';
    const deliveryFact=fact(initialDelivery,2);
    deliveryFact.hidden=true;
    const commission=fact('',3),commissionText=commission.querySelector('span');
    commissionText.append(text('span','trust-commission-title','Komissiyasız ödəniş'),text('small','','MirPanel əlavə komissiya tutmur'));
    trust.append(deliveryFact,commission);
    // Actions are emitted in their final position by the shared server template.
    left.append(trust);
    root.querySelector('.product-page-delivery strong').textContent = initialDelivery;
    root.querySelector('.product-page-delivery').hidden=true;
    const summary = root.querySelector('.product-detail-summary') || text('section','product-detail-summary','');
    summary.setAttribute('aria-live','polite');if(!root.querySelector('.product-detail-description'))summary.insertAdjacentHTML('afterend',utils.renderProductDescription(product));
    const container = document.getElementById('pp-plans-container');
    if(!summary.isConnected)root.querySelector('.product-page-section-title').before(summary);
    const priceText = value => utils.formatPrice(value).replace('.', ',') + ' ₼';
    const rows = [...container.querySelectorAll('.pp-plan-label')];
    const plans = product.plans || [];
    const delivery = initialDelivery;
    rows.forEach((row, index) => {
      const plan = plans[index], m = utils.detailPlanMetrics(plan);
      if(!container.hasAttribute('data-server-plans')) {
      row.hidden = plan.active === false;
      row.setAttribute('role','radio'); row.tabIndex = row.hidden ? -1 : 0;
      const duration = m.days !== null ? `${m.days} gün` : plan.durationMonths && m.months !== null ? `${m.months} ay` : '';
      const label = plan.label?.trim() || duration || (m.months === null ? 'Paket' : `${m.months} aylıq`);
      const planName = duration && label !== duration ? `${label} · ${duration}` : label;
      row.setAttribute('aria-label', planName);
      const name = row.querySelector('.pp-plan-name');
      name.textContent = planName;
      if (plan.bestValue === true) {
        name.append(' ', text('span','product-detail-best','Ən sərfəli'));
      }
      const notes = text('span','product-detail-plan-notes','');
      notes.id = `plan-details-${product.id}-${index}`;
      notes.setAttribute('role','region'); notes.setAttribute('aria-label','Paketin əlavə məlumatları');
      row.setAttribute('aria-controls',notes.id);
      if (delivery) notes.append(text('span','plan-fact plan-fact-delivery',delivery));
      const stock = text('span','plan-fact plan-fact-stock','');
      stock.dataset.planStock = '';
      stock.hidden = true;
      notes.append(stock);
      if (plan.warrantyMode==='guaranteed'&&m.warranty) notes.append(text('span','plan-fact plan-fact-warranty',m.warranty));
      if (m.rate !== null && m.days === null && m.months >= 2) {
        const rate = text('span','product-detail-rate',m.days !== null ? 'Gündə ' : 'Ayda ');
        rate.append(text('strong','',priceText(m.rate)));notes.append(rate);
      }
      row.append(notes);
      const price = row.querySelector('.pp-new-price');
      if (m.price !== null && m.price > 0) price.textContent = priceText(m.price);
      row.querySelector('.pp-plan-price-meta')?.remove();
      if (m.oldPrice !== null) {
        const old = text('div','pp-plan-price-meta','');
        old.append(text('div','pp-old-price',priceText(m.oldPrice)),text('div','pp-plan-disc-badge',`-${m.discount}%`));
        row.querySelector('.pp-plan-right').prepend(old);
      }
      }
      // Presentation only: share one wrapping metadata line with the initial HTML.
      let meta = row.querySelector('.pp-plan-meta');
      if (!meta) {
        meta = text('div','pp-plan-meta','');
        let inventory = row.querySelector('[data-inventory-plan]');
        if (!inventory) {
          inventory = text('span','inventory-plan-count','');
          inventory.dataset.inventoryPlan = ''; inventory.hidden = true;
        }
        meta.append(inventory);
        const notes = row.querySelector('.product-detail-plan-notes');
        if (notes) meta.append(notes);
        row.append(meta);
      }
      const warranty = meta.querySelector('.plan-fact-warranty');
      if (warranty && warranty.parentElement !== meta) meta.append(warranty);
      row.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); row.click(); }
        if(['ArrowDown','ArrowRight','ArrowUp','ArrowLeft'].includes(event.key)) {
          event.preventDefault();const available=rows.filter(item=>!item.hidden&&item.getAttribute('aria-disabled')!=='true'),at=available.indexOf(row);
          const next=available[(at+(event.key==='ArrowDown'||event.key==='ArrowRight'?1:-1)+available.length)%available.length];next?.click();next?.focus();
        }
      });
    });
    container.setAttribute('role','radiogroup');
    const update = () => {
      const index = rows.findIndex(row=>row.classList.contains('active') && !row.hidden);
      summary.replaceChildren();
      rows.forEach((row,i)=>{
        row.setAttribute('aria-checked',String(i===index));row.tabIndex=i===index?0:-1;
        const notes=row.querySelector('.product-detail-plan-notes');
        notes.hidden=i!==index;
        const meta=row.querySelector('.pp-plan-meta');
        if(meta)meta.hidden=i!==index;
        row.setAttribute('aria-expanded',String(i===index));
      });
      if (index < 0) {
        summary.append(text('p','','Aktiv paket yoxdur.'));
        const button=document.getElementById('pp-order-btn');button.disabled=true;button.classList.add('disabled');
        return;
      }
      const plan = plans[index], m = utils.planMetrics(plan);
      summary.append(text('p','product-detail-summary-label',`Seçilmiş paket: ${rows[index].getAttribute('aria-label')}`));
      const prices = text('div','product-detail-summary-prices','');
      if (m.price !== null) prices.append(text('strong','',priceText(m.price)));
      if (m.oldPrice !== null) prices.append(text('del','',priceText(m.oldPrice)));
      if (m.discount !== null) prices.append(text('span','product-detail-best',`-${m.discount}%`));
      const priceLine=text('div','product-detail-summary-line','');
      priceLine.append(prices);
      summary.append(priceLine);
      if (m.savings !== null) {
        const saving = text('p','product-detail-savings','');
        saving.append(text('strong','',priceText(m.savings)),document.createTextNode(' '),text('span','product-detail-savings-caption','qənaət edirsiniz'));priceLine.append(saving);
      }
      const deliveryLine=text('p','product-detail-summary-delivery',initialDelivery);deliveryLine.hidden=true;summary.append(deliveryLine);
    };
    window.addEventListener('mirpanel:prices',()=>{rows.forEach((row,i)=>{
      const m=utils.detailPlanMetrics(plans[i]),price=row.querySelector('.pp-new-price');
      if(price&&m.price!==null)price.textContent=priceText(m.price);
      const rate=row.querySelector('.product-detail-rate strong');if(rate&&m.rate!==null)rate.textContent=priceText(m.rate);
      let meta=row.querySelector('.pp-plan-price-meta');
      if(m.oldPrice===null)meta?.remove();
      else {
        if(!meta){meta=text('div','pp-plan-price-meta','');meta.append(text('div','pp-old-price',''),text('div','pp-plan-disc-badge',''));row.querySelector('.pp-plan-right').prepend(meta);}
        meta.querySelector('.pp-old-price').textContent=priceText(m.oldPrice);
        meta.querySelector('.pp-plan-disc-badge').textContent=`-${m.discount}%`;
      }
    });update();window.MirpanelInventory?.paint?.();},{signal});
    container.addEventListener('click',()=>{update();window.MirpanelInventory?.paint?.();});
    container.addEventListener('mirpanel:plan-selection-cleared', update);
    if (!rows.some(row=>row.classList.contains('active') && !row.hidden)) rows.find(row=>!row.hidden)?.click();
    update();
    window.MirpanelInventory?.paint?.();
    const number = new Intl.NumberFormat('az-AZ');
    let loading = false;
    async function refreshSales() {
      if (loading || document.hidden || signal.aborted) return;
      loading = true;
      try {
        const response = await (window.MirpanelRecovery?.read||fetch)(`https://mirpanel-frankfurt.onrender.com/api/product-sales?productId=${encodeURIComponent(product.id)}`, {cache:'no-store',priority:'low',signal});
        if (!response.ok) {sales.hidden=true;return;}
        const value = await response.json();
        if (signal.aborted||value.productId !== product.id) return;
        if(!value.initialized||!Number.isSafeInteger(value.productTotal)||value.productTotal<0||!Number.isSafeInteger(value.siteTotal)){sales.hidden=true;return;}
        const {paintDetailSales}=await salesDisplay;
        if(signal.aborted)return;
        paintDetailSales(sales,value.productTotal);
        sales.title='Satış göstəricisi qorunan tarixi başlanğıc sayı və ödənişi təsdiqlənmiş, geri qaytarılmamış məhsul vahidlərinin cəmidir.';
        if(Number.isSafeInteger(value.verifiedCompletedOrders)&&value.verifiedCompletedOrders>=0){
          total.querySelector('span').textContent=String(value.verifiedCompletedOrders).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+'+ tamamlanmış sifariş';
          total.title='Sahibin təsdiqlədiyi 14 390 başlanğıcı və nəzarət nöqtəsindən sonrakı unikal tam tamamlanmış sifarişlər.';
          total.hidden=false;
        }
      } catch { if(!signal.aborted)sales.hidden=true; /* No unknown count is rendered as zero. */ }
      finally { loading = false; }
    }
    void refreshSales();
    const timer = setInterval(refreshSales,10000);
    window.addEventListener('focus',refreshSales,{signal});
    document.addEventListener('visibilitychange',refreshSales,{signal});
    signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
  }

  window.mirpanelMountProduct=initializeProductPage;
  window.mirpanelDisposeProduct=disposeProductPage;
  if(window.mirpanelNavigationMounting)return;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeProductPage, { once: true });
  } else {
    initializeProductPage();
  }
})();
