(function () {
  let source = typeof CMS_CONTENT === "object" && CMS_CONTENT ? CMS_CONTENT : {};
  let site = source.site || {};
  let home = source.homepage || {};
  let common = source.commonTexts || {};
  // Do not revive a deleted static banner while the first CMS read is pending.
  let liveBanners = [];let initialBannersResolved=false;
  let bannersManaged = false;
  let bannerRevision = '';
  let bannerPollTimer;
  let bannerPollBusy = false;

  function text(selector, value) {
    if (value === undefined || value === null || value === "") return;
    document.querySelectorAll(selector).forEach((element) => {
      element.textContent = String(value);
    });
  }

  function safeImage(value) {
    const path = String(value || "").trim();
    if (!path || path.includes("..") || /^(?:javascript|data):/i.test(path)) return "";
    return path;
  }

  function safeHref(value) {
    const url = String(value || "").trim();
    if (/^\/(?!\/)/.test(url) || /^https?:\/\//i.test(url) || /^#/.test(url)) return url;
    return "/";
  }

  function optionalHref(value) {
    const url = String(value || "").trim();
    if (!url) return "";
    return /^\/(?!\/)/.test(url) || /^https?:\/\//i.test(url) || /^#/.test(url) ? url : "";
  }

  function imageWithFallback(image, fallbacks) {
    const queue = [...new Set((Array.isArray(fallbacks) ? fallbacks : [fallbacks]).map(safeImage).filter(Boolean))];
    image.addEventListener("error", () => {
      const fallback = queue.shift();
      if (!fallback) {
        image.hidden = true;
        return;
      }
      image.src = fallback;
    }, { once: false });
  }

  function productSlug(product) {
    return String(product?.seoSlug || `${product?.id || "mehsul"}-almaq`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .replace(/-almaq$/, "")
      .replace(/(^|-)hesab0(?=-|$)/g, "$1hesab")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function iconSvg(name) {
    const icons = {
      home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10.5V20h13v-9.5"/>',
      products: '<path d="m4 7 8-4 8 4-8 4-8-4Z"/><path d="m4 7 8 4 8-4v10l-8 4-8-4V7Z"/>',
      info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
      contact: '<path d="M6.5 3.5h3l1.5 4-2 1.5a15 15 0 0 0 6 6l1.5-2 4 1.5v3a3 3 0 0 1-3 3C9.8 20.5 3.5 14.2 3.5 6.5a3 3 0 0 1 3-3Z"/>',
      terms: '<path d="M7 3.5h10a2 2 0 0 1 2 2v15l-7-3-7 3v-15a2 2 0 0 1 2-2Z"/>',
      link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1-1"/>'
    };
    return icons[name] || icons.link;
  }

  function applyBrand() {
    const brand = /^mirpanel$/i.test(site.brandName||'')?'MirPanel':site.brandName || (typeof DATA === "object" ? DATA.brand : "") || "Mirpanel";
    const logo = safeImage(site.logo);
    if (typeof DATA === "object") DATA.brand = brand;
    text(".brandName", brand);
    text(".premium-brand-text", brand.toUpperCase());
    text(".premium-sub-text", site.brandSubtitle || UI?.brandSub);
    if (logo) {
      document.querySelectorAll(".logo, .premium-logo").forEach((image) => {
        image.src = logo;
        image.alt = brand;
      });
    }
  }

  function applyContact() {
    const digits = String(site.whatsappNumber || "").replace(/\D/g, "");
    if (!digits) return;
    const href = `https://wa.me/${digits}`;
    try { PHONE_WA = href; } catch {}
    document.querySelectorAll('a[href*="wa.me"]').forEach((anchor) => {
      anchor.href = href;
    });
    const display = site.phoneDisplay || digits;
    document.querySelectorAll("#elaqe strong").forEach((element) => {
      element.textContent = display;
    });
  }

  function applyHomepage() {
    const announcement = home.announcement || {};
    const bannerWrap = document.querySelector(".banner-wrap");
    if (bannerWrap) bannerWrap.hidden = announcement.enabled === false;
    text(".banner-text", announcement.text || UI?.bannerText);
    const searchTitle = document.querySelector(".sp-title");
    if (searchTitle && home.search?.title) {
      searchTitle.textContent = home.search.title;
      if (home.search.highlight) {
        searchTitle.append(" ");
        const highlight = document.createElement("span");
        highlight.className = "highlight";
        highlight.textContent = home.search.highlight;
        searchTitle.appendChild(highlight);
      }
    }
    text(".sp-desc", home.search?.description || UI?.searchDesc);
    const seoIntro = home.seoIntro || {};
    const seoIntroSection = document.getElementById("homeSeoIntro");
    if (seoIntroSection) seoIntroSection.hidden = seoIntro.enabled === false;
    text("#homeSeoIntroTitle", seoIntro.title);
    text("#homeSeoIntroText", seoIntro.text);
    const search = document.getElementById("q");
    if (search && home.search?.placeholder) search.placeholder = home.search.placeholder;
    const cards = home.infoCards || {};
    [
      ["haqqimizda", cards.about],
      ["elaqe", cards.contact],
      ["sertler", cards.terms]
    ].forEach(([id, card]) => {
      if (!card) return;
      text(`#${id} h2`, card.title);
      text(`#${id} > p:not(.siteInfoLinkText):not(.info-page-contact)`, card.text);
      text(`#${id} .siteInfoLinkText, #${id} .siteInfoWaBtn`, card.linkText);
    });

    const sections = home.sections || {};
    const visibility = {
      hero: "#hero-section",
      products: "#products-section",
      info: ".infoSections",
      games: "#gameBtnOpen"
    };
    Object.entries(visibility).forEach(([key, selector]) => {
      if (sections[key] === undefined) return;
      document.querySelectorAll(selector).forEach((element) => {
        element.hidden = sections[key] === false;
      });
    });
  }

  function applyNavigation() {
    const items = Array.isArray(source.navigation)
      ? source.navigation.filter((item) => item.enabled !== false && item.showHeader !== false && item.label && item.url)
        .sort((a, b) => Number(a.order) - Number(b.order))
      : [];
    if (!items.length) return;
    const desktop = document.querySelector(".desktopNav");
    if (desktop) {
      desktop.replaceChildren(...items.map((item) => {
        const link = document.createElement("a");
        link.className = "desktopNavLink";
        link.href = safeHref(item.url);
        link.textContent = item.label;
        if (item.newTab) {
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
        return link;
      }));
    }
    const sideList = document.querySelector(".side-menu ul");
    if (sideList) {
      sideList.replaceChildren(...items.map((item) => {
        const row = document.createElement("li");
        const link = document.createElement("a");
        link.className = "sm-link";
        link.href = safeHref(item.url);
        link.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24">${iconSvg(item.icon)}</svg><span></span>`;
        link.querySelector("span").textContent = item.label;
        if (item.newTab) {
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
        row.appendChild(link);
        return row;
      }));
    }
  }

  function activeBanners() {
    const legacyBanners = Array.isArray(source.banners) ? source.banners : [];
    const products = typeof DATA === "object" && Array.isArray(DATA.products) ? DATA.products : [];
    return products
      .filter((product) => product.active !== false)
      .map((product, index) => {
        const slug = productSlug(product);
        const legacy = legacyBanners.find((banner) => {
          const legacyId = String(banner.id || "").replaceAll("-", "_");
          const legacyUrl = String(banner.url || "").replace(/^https?:\/\/[^/]+/i, "");
          return legacyId === product.id || legacyUrl.includes(`/${slug}/`) || legacyUrl.includes(`/mehsul/${slug}`);
        }) || {};
        const configured = product.banner || {};
        const hasConfiguredBanner = Object.keys(configured).length > 0;
        const banner = hasConfiguredBanner ? configured : legacy;
        return {
          product,
          enabled: banner.enabled === true,
          desktopImage: safeImage(banner.desktopImage) || safeImage(product.image),
          mobileImage: safeImage(banner.mobileImage),
          title: banner.title || product.title || "",
          description: banner.description || product.desc || "",
          alt: banner.alt || product.imageAlt || `${product.title || "Məhsul"} banneri`,
          url: `/mehsul/${slug}`,
          order: hasConfiguredBanner && Number.isFinite(Number(banner.order))
            ? Number(banner.order)
            : Number(product.order) || index + 1
        };
      })
      .filter((banner) => banner.enabled && banner.desktopImage)
      .sort((a, b) => Number(a.order) - Number(b.order) || Number(a.product.order) - Number(b.product.order));
  }

  const homepageSideMedia=matchMedia('(min-width:1024px)');
  homepageSideMedia.addEventListener('change',applyBanners);
  function applyBanners() {
    if(!initialBannersResolved)return;const all = liveBanners === null ? activeBanners() : liveBanners;
    const newHome=document.querySelector('#homeHero .home-support-tile');
    const banners = newHome ? all : all.filter(banner=>banner.placement!=='side');
    const sides = !newHome&&homepageSideMedia.matches?all.filter(banner=>banner.placement==='side').slice(0,2):[];
    const slider = document.getElementById("heroSlider");
    if (!slider) return;
    slider.closest('.home-banner-layout')?.classList.remove('media-pending');slider.querySelector('.media-skeleton')?.remove();const activeId=slider.querySelector('.slide.active')?.dataset.bannerId;
    const activeIndex=Math.max(0,banners.findIndex(b=>b.id===activeId));
    const layout=slider.closest('.home-banner-layout'), sideHost=document.getElementById('homeSideBanners');
    slider.querySelectorAll(".slide, .slider-dots, .slider-arrow").forEach((element) => element.remove());
    slider.hidden = banners.length === 0;
    layout.hidden = banners.length+sides.length === 0&&!layout.querySelector('.home-support-tile');
    layout.classList.toggle('has-side-banners',sides.length>0);
    layout.classList.toggle('no-main-banner',!banners.length);
    if(sideHost) {
      sideHost.replaceChildren(); sideHost.hidden=!sides.length;
      sideHost.dataset.count=String(sides.length);
      sides.forEach(banner=>sideHost.appendChild(bannerPanel(banner,false,false)));
    }
    if (!banners.length) { window.initSlider?.(); return; }
    banners.forEach((banner, index) => {
      const link=bannerPanel(banner,true,index===activeIndex);
      slider.appendChild(link);
    });
    if (typeof window.initSlider === "function") window.initSlider();
  }

  function bannerPanel(banner, main, active) {
      const href = optionalHref(banner.url);
      const productRequest=!!href&&new URL(href,location.href).origin===location.origin&&new URL(href,location.href).searchParams.get('productRequest')==='1';
      const link = document.createElement(href ? "a" : "div");
      link.className = main ? `slide${active ? " active" : ""}` : 'home-side-banner';
      link.dataset.bannerId=banner.id || '';
      link.draggable=false;
      if(banner.productId)link.dataset.productId=banner.productId;
      link.style.setProperty('--banner-focus',['left','right'].includes(banner.focus)?banner.focus:'center');
      if (href) {
        link.href = href;
        if(productRequest){link.classList.add('product-request-banner');link.dataset.nativeNavigation='';}
        let start=null,dragged=false,lastClick=-Infinity;
        link.addEventListener('pointerdown',event=>{start={x:event.clientX,y:event.clientY};dragged=false;},{passive:true});
        link.addEventListener('pointermove',event=>{if(start && Math.hypot(event.clientX-start.x,event.clientY-start.y)>10)dragged=true;},{passive:true});
        link.addEventListener('pointercancel',()=>{dragged=true;start=null;},{passive:true});
        link.addEventListener('click',event=>{
          if((event.detail!==0 && dragged) || !productRequest&&performance.now()-lastClick<600){event.preventDefault();return;}
          lastClick=performance.now();
          if(productRequest){event.preventDefault();void import('/product-request.js?v=v3a-efab4782db7cb3fd').then(m=>m.openProductRequest(link));}
        });
        link.addEventListener('keydown',event=>{if(event.key===' '){event.preventDefault();if(!event.repeat)link.click();}});
      }
      if (href && (banner.newTab || new URL(href,location.href).origin!==location.origin)) {link.target='_blank';link.rel='noopener noreferrer';}
      const title=productRequest?'Bu məhsulu satışa çıxarın':String(banner.alt || banner.title || '').trim();
      const generic=!title || /^mirpanel(?: ana səhifə)? banneri$/i.test(title);
      const productTitle=String(banner.productTitle || banner.product?.title || '').trim();
      // An image-only link needs its destination described, not a repeated CMS placeholder.
      // A stale CMS title (e.g. "YouTube Premium banneri" on a PlayStation link) must not describe another product.
      const mismatch=productTitle&&!generic&&!title.toLocaleLowerCase('az').includes(productTitle.split(/[\s—–-]+/)[0].toLocaleLowerCase('az'));
      const alternative=productTitle && (generic||mismatch) ? `${productTitle} — paketlərə baxın`
        : /^(?:canlı dəstək|operator)$/i.test(title) ? `${title} — operatorla əlaqə`
        : !generic ? title : href ? 'MirPanel təklifinə baxın' : '';
      if(alternative)link.setAttribute('aria-label',alternative);
      const picture = document.createElement("picture");
      const desktopImage = safeImage(banner.desktopImage);
      const mobileImage = safeImage(banner.mobileImage);
      if (mobileImage) {
        const mobile = document.createElement("source");
        mobile.media = "(max-width: 767px)";
        if(main && !active) mobile.dataset.srcset=mobileImage; else mobile.srcset=mobileImage;
        picture.appendChild(mobile);
      }
      const image = document.createElement("img");
      image.draggable=false;
      if(!main || active) image.src = desktopImage;
      else image.dataset.src = desktopImage;
      image.alt = alternative;
      image.className = "full-slide-img";
      if(main&&document.body.classList.contains('home-page')){
        image.addEventListener('load',()=>{
          const ratio=image.naturalWidth/image.naturalHeight;
          image.dataset.bannerFit=Math.abs(ratio/2.4-1)<.05?'cover':'contain';
        });
      }
      if(productRequest){link.addEventListener('focus',()=>{link.style.outline='3px solid #ffd000';link.style.outlineOffset='3px';});link.addEventListener('blur',()=>{link.style.outline='';link.style.outlineOffset='';});}
      image.loading = main && active ? "eager" : "lazy";
      image.decoding = "async";
      image.width = 1600;
      image.height = 670;
      if (main && active) image.fetchPriority = "high";
      image.addEventListener('error',()=>{image.hidden=true;link.classList.add('banner-image-error');},{once:true});
      picture.appendChild(image);
      link.appendChild(picture);
      return link;
  }

  if(new URLSearchParams(location.search).get('productRequest')==='1')void import('/product-request.js?v=v3a-efab4782db7cb3fd').then(m=>m.openProductRequest());
  window.addEventListener('mirpanel:route-ready',event=>{if(event.detail?.path==='/'&&new URLSearchParams(location.search).get('productRequest')==='1')void import('/product-request.js?v=v3a-efab4782db7cb3fd').then(m=>m.openProductRequest());});

  function showBannerFailure(){
    const layout=document.getElementById('homeHero');if(!layout||layout.querySelector('[data-media-retry]'))return;
    const status=document.createElement('p'),button=document.createElement('button');status.className='home-media-retry';status.dataset.mediaRetry='';status.setAttribute('role','status');status.append('Bannerlər yüklənmədi. ');button.type='button';button.textContent='Yenidən cəhd et';button.onclick=()=>void pollHomepageBanners();status.append(button);layout.append(status);
  }
  function receiveBanners(payload){
    document.querySelector('#homeHero [data-media-retry]')?.remove();
      if(payload.managed===false && !bannersManaged) {
        if(bannerRevision!=='legacy') {initialBannersResolved=true;liveBanners=null;bannerRevision='legacy';applyBanners();}
        return;
      }
      if(payload.managed!==true || !Array.isArray(payload.banners)) return;
      const revision=JSON.stringify(payload.banners);
      if(revision===bannerRevision) return;
      const next=payload.banners.filter(b=>b.active===true && safeImage(b.image)).map(b=>({desktopImage:b.image,mobileImage:b.mobileImage,title:b.title,alt:b.title,url:b.url,productId:b.productId,productTitle:b.productTitle,newTab:b.newTab,order:b.order,id:b.id,placement:b.placement==='side'?'side':'main',focus:b.focus})).sort((a,b)=>a.order-b.order || String(a.id).localeCompare(String(b.id)));
      // Render metadata immediately; an image must not gate the whole panel.
      initialBannersResolved=true;liveBanners=next; bannersManaged=true; bannerRevision=revision; applyBanners();
  }
  async function pollHomepageBanners() {
    clearTimeout(bannerPollTimer);
    if(window.MirpanelNavigation&&location.pathname!=='/')return;
    if(document.hidden || bannerPollBusy || !document.getElementById('heroSlider')) return;
    bannerPollBusy=true;
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),10000);
    try {
      const base=window.MIRPANEL_ADMIN_BASE || 'https://mirpanel-frankfurt.onrender.com';
      const early=window.mirpanelHomeMedia;const response=early?null:await fetch(`${base}/api/homepage-banners`,{cache:'no-cache',signal:controller.signal});
      if(response&&!response.ok) return;
      const payload=early?await early.request('banners'):await response.json();
      receiveBanners(payload);
    } catch {showBannerFailure(); /* Never collapse pending geometry on a failed read. */ }
    finally {
      clearTimeout(timeout); bannerPollBusy=false;
      if(!document.hidden&&(!window.MirpanelNavigation||location.pathname==='/')) bannerPollTimer=setTimeout(pollHomepageBanners,60000);
    }
  }

  function applySecondaryProductBanner() {
    const host = document.getElementById("homeSecondaryProductBanner");
    if (!host) return;
    const products = typeof DATA === "object" && Array.isArray(DATA.products) ? DATA.products : [];
    const product = products.find((item) => item.id === "youtube" && item.active !== false)
      || products.find((item) => item.id === "youtube_sexsi" && item.active !== false);
    host.replaceChildren();
    host.hidden = !product;
    if (!product) return;
    host.href = `/mehsul/${productSlug(product)}`;
    host.setAttribute("aria-label", product.banner?.alt || "YouTube Premium banneri");
    const image = document.createElement("img");
    image.src = safeImage(product.banner?.desktopImage) || safeImage(product.image) || "assets/youtube.png";
    image.alt = product.banner?.alt || "YouTube Premium banneri";
    image.loading = "lazy";
    image.decoding = "async";
    image.width = 3200;
    image.height = 1340;
    imageWithFallback(image, [product.image, "assets/youtube.png", "assets/logo.png"]);
    host.appendChild(image);
  }

  function applySupportCard() {
    const host = document.getElementById("homeSupportCard");
    if (!host) return;
    const card = source.supportCard || {};
    const desktopImage = safeImage(card.desktopImage) || "assets/support.png";
    const mobileImage = safeImage(card.mobileImage);
    host.hidden = card.enabled === false;
    host.replaceChildren();
    if (card.enabled === false) return;

    const href = optionalHref(card.url);
    const container = document.createElement(href ? "a" : "div");
    container.className = "side-box support-box-img";
    if (href) container.href = href;
    if (card.alt || card.title) container.setAttribute("aria-label", card.alt || card.title);

    const picture = document.createElement("picture");
    if (mobileImage) {
      const mobile = document.createElement("source");
      mobile.media = "(max-width: 760px)";
      mobile.srcset = mobileImage;
      picture.appendChild(mobile);
    }
    const image = document.createElement("img");
    image.src = desktopImage;
    image.alt = card.alt || card.title || "Canlı Dəstək";
    image.loading = "lazy";
    image.decoding = "async";
    image.width = 1600;
    image.height = 670;
    imageWithFallback(image, ["assets/support.png", "assets/logo.png"]);
    picture.appendChild(image);
    container.appendChild(picture);

    if (card.title || card.workHours) {
      const content = document.createElement("span");
      content.className = "support-card-content";
      if (card.title) {
        const title = document.createElement("strong");
        title.textContent = card.title;
        content.appendChild(title);
      }
      if (card.workHours) {
        const hours = document.createElement("span");
        hours.textContent = card.workHours;
        content.appendChild(hours);
      }
      container.appendChild(content);
    }
    host.appendChild(container);
  }

  function applyCommonTexts() {
    const mapping = {
      stokVar: common.available,
      stokOut: common.outOfStock,
      orderBtn: 'İndi al',
      productAbout: common.productAbout,
      sendWa: common.sendWhatsapp,
      reqEmail: common.invalidEmail
    };
    if (typeof UI === "object") {
      Object.entries(mapping).forEach(([key, next]) => {
        if (next) UI[key] = next;
      });
    }
  }

  function applyFooter() {
    const footer = source.footer || {};
    const year = Number(footer.year) || new Date().getFullYear();
    const brand = footer.brandName || site.brandName || "Mirpanel";
    const rights = footer.copyrightText || UI?.footRights || "Bütün hüquqlar qorunur";
    const footerLines = document.querySelectorAll(".footer .tiny");
    if (footerLines[0]) {
      footerLines[0].removeAttribute("data-i18n");
      footerLines[0].textContent = `© ${year} ${brand} · ${rights}`;
    }
    if (footerLines[1]) {
      footerLines[1].removeAttribute("data-i18n");
      footerLines[1].textContent = `WhatsApp: ${site.phoneDisplay || footer.phone || site.whatsappNumber || footer.whatsapp || ""}`;
    }
    const footerElement = document.querySelector(".footer .wrap");
    const hasUnifiedLinks = Array.isArray(source.navigation) && source.navigation.some((item) => item.showFooter !== undefined);
    const links = hasUnifiedLinks
      ? source.navigation.filter((item) => item.enabled !== false && item.showFooter === true && item.label && item.url)
        .sort((a, b) => Number(a.order) - Number(b.order))
      : Array.isArray(footer.links)
        ? footer.links.filter((item) => item.enabled !== false && item.label && item.url)
        .sort((a, b) => Number(a.order) - Number(b.order))
      : [];
    if (footerElement && links.length) {
      let navigation = footerElement.querySelector(".cms-footer-links");
      if (!navigation) {
        navigation = document.createElement("nav");
        navigation.className = "cms-footer-links";
        footerElement.appendChild(navigation);
      }
      navigation.replaceChildren(...links.map((item) => {
        const link = document.createElement("a");
        link.href = safeHref(item.url);
        link.textContent = item.label;
        if (item.newTab) {
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
        return link;
      }));
    }
  }

  function applySeo() {
    const seo = source.seo?.home || {};
    const fixedTitle=document.querySelector('title[data-home-brand]')?.textContent;
    const fixedDescription=document.querySelector('meta[name="description"][data-home-brand]')?.content;
    if (fixedTitle||seo.title) document.title = fixedTitle||seo.title;
    const setMeta = (selector, attribute, value) => {
      if (!value) return;
      const element = document.querySelector(selector);
      if (element) element.setAttribute(attribute, value);
    };
    setMeta('meta[name="description"]', "content", fixedDescription||seo.description);
    setMeta('meta[name="robots"]', "content", seo.index === false ? "noindex, follow" : "index, follow");
    setMeta('meta[property="og:title"]', "content", fixedTitle||seo.ogTitle || seo.title);
    setMeta('meta[property="og:description"]', "content", fixedDescription||seo.ogDescription || seo.description);
    if (seo.ogImage) {
      const image = safeImage(seo.ogImage);
      const absolute = image.startsWith("http") ? image : new URL(image, location.origin).href;
      setMeta('meta[property="og:image"]', "content", absolute);
    }
  }

  function applyContent(){
    if(typeof CMS_CONTENT!=='object'||!CMS_CONTENT)return;
    source=CMS_CONTENT;site=source.site||{};home=source.homepage||{};common=source.commonTexts||{};
    applyBrand();applyContact();applyHomepage();applyNavigation();applySecondaryProductBanner();applySupportCard();applyCommonTexts();applyFooter();applySeo();
  }
  applyContent();window.addEventListener('mirpanel:catalog-runtime-ready',()=>{applyContent();applyBanners();});

  const cachedBanners=window.mirpanelHomeMedia?.cached('banners');
  if(cachedBanners?.managed===true&&Array.isArray(cachedBanners.banners)){liveBanners=cachedBanners.banners.filter(b=>b.active===true&&safeImage(b.image)).map(b=>({desktopImage:b.image,mobileImage:b.mobileImage,title:b.title,alt:b.title,url:b.url,productId:b.productId,productTitle:b.productTitle,newTab:b.newTab,order:b.order,id:b.id,placement:b.placement==='side'?'side':'main',focus:b.focus}));initialBannersResolved=true;bannerRevision=JSON.stringify(cachedBanners.banners);}
  applyBanners();
  window.mirpanelHomeMedia?.subscribe('banners',receiveBanners);
  void pollHomepageBanners();
  window.addEventListener('mirpanel:route-leave',()=>clearTimeout(bannerPollTimer));
  window.addEventListener('mirpanel:route-ready',e=>{if(e.detail.path==='/')void pollHomepageBanners();});
  document.addEventListener('visibilitychange',()=>{
    clearTimeout(bannerPollTimer);
    if(!document.hidden) void pollHomepageBanners();
  });
  window.addEventListener('DOMContentLoaded',applyContent);
})();
