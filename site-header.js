(function () {
  "use strict";
  if(!window.MirpanelMarketingLoader){window.MirpanelMarketingLoader=true;import('/community-assets/marketing-preferences.js?v=consent-1').then(m=>m.initMarketingPreferences()).catch(()=>{window.MirpanelMarketingLoader=false;});}
  // Desktop header is a shell dependency, independent of account/bottom navigation.
  if(!window.MirpanelDesktopBootstrap){
    const version='v3a-efab4782db7cb3fd';let pending,attempts=0;
    const start=()=>{
      if(window.MirpanelDesktopHeader?.version===version){window.MirpanelDesktopHeader.refresh();return;}
      if(pending||attempts>=2)return;
      pending=true;const script=document.createElement('script');script.src='/desktop-header.js?v=as-2'+(attempts?'&retry='+attempts:'');attempts++;
      script.dataset.desktopHeaderLoader=version;script.dataset.shellPersistent='';
      script.onload=()=>{pending=false;};script.onerror=()=>{pending=false;script.remove();if(attempts<2)setTimeout(start,250);};document.head.append(script);
    };
    window.MirpanelDesktopBootstrap={start};for(const event of ['mirpanel:route-ready','pageshow'])window.addEventListener(event,start);start();
  }else window.MirpanelDesktopBootstrap.start();
  if(!window.mirpanelWinterLoader){
    window.mirpanelWinterLoader=true;
    const desktopWinter=matchMedia('(min-width:1000px)');let winterLoading;
    const winter=()=>{if(desktopWinter.matches&&['/','/index.html','/mehsul','/mehsul/'].includes(location.pathname)&&!winterLoading)winterLoading=import('/snow.js?v=photo-background-20261129').catch(()=>{winterLoading=null;});};
    desktopWinter.addEventListener('change',winter);window.addEventListener('mirpanel:route-ready',winter);window.addEventListener('mirpanel:route-change',winter);winter();
  }
  if(!window.MirpanelPublicGroup){
    window.MirpanelPublicGroup=true;let running=false;
    const apply=open=>{if(open)document.documentElement.dataset.publicGroupOpen='1';else delete document.documentElement.dataset.publicGroupOpen;window.dispatchEvent(new CustomEvent('mirpanel:public-group',{detail:{open}}));};
    const refresh=async()=>{if(running||document.hidden)return;running=true;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);try{const r=await fetch('/api/community/group-availability',{cache:'no-store',credentials:'omit',signal:controller.signal});const value=r.ok?await r.json():{};apply(value.open===true);}catch{apply(false);}finally{clearTimeout(timer);running=false;}};
    void refresh();setInterval(()=>void refresh(),20000);window.addEventListener('pageshow',()=>void refresh());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
  }
  if(!window.MirpanelPricing&&!document.querySelector('script[data-customer-pricing]')){const script=document.createElement('script');script.src='/customer-pricing.js?v=dp1-home-4';script.dataset.customerPricing='';script.dataset.shellPersistent='';document.head.append(script);}

  if(!document.querySelector('link[data-mobile-profile-style]')){
    const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='/mobile-profile.css?v=pf-1';sheet.media='(max-width: 767px)';sheet.dataset.mobileProfileStyle='';sheet.dataset.shellPersistent='';document.head.append(sheet);
  }
  if(!document.querySelector('script[data-customer-footer-loader]')){
    const footer=document.createElement('script');footer.src='/customer-footer.js?v=sr1-1';footer.dataset.customerFooterLoader='true';document.head.append(footer);
  }
  // Only a successful email registration/recovery leaves this tab-local marker.
  try {
    const pending = JSON.parse(sessionStorage.getItem('mirpanel:signup-confirmation'));
    if (pending?.path === location.pathname) {
      import('/community-assets/auth-forms.js?v=code-queue-20261130')
        .then(module => module.resumeSignupConfirmation())
        .catch(() => {
          const notice = document.createElement('p');
          notice.setAttribute('role', 'alert');
          notice.textContent = 'Hesabınız yaradılıb, amma təsdiq pəncərəsi yüklənmədi. ';
          const retry = document.createElement('button');
          retry.type = 'button';
          retry.textContent = 'Yenidən cəhd et';
          retry.onclick = () => location.reload();
          notice.append(retry);
          document.body.prepend(notice);
        });
    }
  } catch {}
  if(!document.querySelector('link[data-mobile-menu-style]')){const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='/site-header-menu.css?v=v3a-efab4782db7cb3fd';sheet.dataset.mobileMenuStyle='true';document.head.append(sheet);}
  if(!document.querySelector('script[data-decorations-loader]')){const s=document.createElement('script');s.src='/decorative-backgrounds.js?v=plain-header-20261103';s.dataset.decorationsLoader='true';document.head.append(s);}
  // Every "#chat" link on the site opens the existing live support window. A press before the
  // widget has loaded is remembered; "#chat" in the address works even before this file runs.
  if(!window.MirpanelChat){
    const chat=window.MirpanelChat={wanted:false,open(){const toggle=document.getElementById('aiSupportToggle');if(!toggle)chat.wanted=true;else if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();}};
    const fromAddress=()=>{if(location.hash!=='#chat')return;const clean=location.pathname+location.search;if(window.MirpanelNavigation)window.MirpanelNavigation.replaceURL(clean);else history.replaceState(history.state,'',clean);chat.open();};
    window.addEventListener('click',event=>{
      if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const link=event.target.closest?.('a[href$="#chat"]');if(!link||link.origin!==location.origin)return;
      event.preventDefault();chat.open();
    },true);
    window.addEventListener('hashchange',fromAddress);window.addEventListener('mirpanel:route-ready',fromAddress);fromAddress();
  }
  if(!document.querySelector('script[data-support-loader]')){const script=document.createElement('script');script.src='/support-widget.js?v=sr1-1';script.dataset.supportLoader='true';document.head.append(script);}
  if(!document.querySelector('script[data-browser-nav-loader]')){const script=document.createElement('script');script.src='/browser-nav.js?v=v3a-efab4782db7cb3fd';script.dataset.browserNavLoader='true';document.head.append(script);}

  function normalize(value) {
    return String(value || "").toLocaleLowerCase("az").trim();
  }

  const searchIcon = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
  function emptySearch(grid, clear) {
    const state=document.createElement('div');state.className='catalog-search-state';state.setAttribute('role','status');
    state.innerHTML=searchIcon+'<h2>Məhsul tapılmadı</h2><p>Başqa adla axtarın və ya axtarışı təmizləyin.</p>';
    const button=document.createElement('button');button.type='button';button.textContent='Axtarışı təmizlə';button.onclick=clear;state.append(button);grid.append(state);
  }
  function clearSearch(){
    document.querySelectorAll('[data-site-header-search] input[type="search"],#q').forEach(input=>{input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));});
    if(location.pathname==='/')document.querySelector('[data-home-filter=all]')?.click();
    if(location.pathname==='/mehsul'){
      if(window.MirpanelNavigation)window.MirpanelNavigation.replaceURL('/mehsul');else history.replaceState(null,'','/mehsul');
      applyListingSearch('');
    }
  }
  function applyListingSearch(query) {
    if (location.pathname !== "/mehsul") return;
    const grid=document.querySelector('.catalog-grid');if(!grid)return;
    const value = normalize(query);grid.querySelector('.catalog-search-state')?.remove();
    let count=0;
    grid.querySelectorAll('.card').forEach(card=>{
      card.hidden=Boolean(value)&&!normalize(card.textContent).includes(value);if(!card.hidden)count++;
    });
    grid.removeAttribute('aria-busy');
    if(!count)emptySearch(grid,clearSearch);
  }
  window.MirpanelCatalogSearch={apply:applyListingSearch,empty:grid=>emptySearch(grid,clearSearch)};
  const searchStyle=document.createElement('style');searchStyle.dataset.shellPersistent='';searchStyle.textContent=`
    .catalog-grid,#grid{min-height:clamp(430px,65svh,740px);align-content:start}
    .catalog-grid .card[hidden]{display:none!important}
    .catalog-search-state{grid-column:1/-1;align-self:stretch;min-height:clamp(430px,65svh,740px);box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:32px 16px;text-align:center;color:#d2d6dc;font:15px/1.5 system-ui,sans-serif}
    .catalog-search-state h2{margin:0;font-size:21px;color:#f0f2f5}.catalog-search-state p{margin:0;color:#b8bdc5}
    .catalog-search-state button{min-height:44px;padding:10px 18px;margin-top:6px;border:1px solid #a58a1f;border-radius:12px;background:#ffd400;color:#111;font-weight:700;cursor:pointer}
    .site-route-loading[data-route="/mehsul"]{max-width:1200px;min-height:clamp(520px,75svh,850px)}
    .catalog-search-wheel{width:25px;height:25px;border:2px solid #ffffff30;border-top-color:#ffd400;border-radius:50%;animation:catalog-search-spin .8s linear infinite}
    @keyframes catalog-search-spin{to{transform:rotate(1turn)}}
    @media(prefers-reduced-motion:reduce){.catalog-search-wheel{animation:none}}
  `;document.head.append(searchStyle);
  function restoreSearch(){
    if(location.pathname!=='/mehsul')return;
    const query=new URLSearchParams(location.search).get('search')||'';
    document.querySelectorAll('[data-site-header-search] input[type="search"]').forEach(input=>{input.value=query;});applyListingSearch(query);
  }
  window.addEventListener('mirpanel:route-ready',restoreSearch);
  window.addEventListener('pageshow',restoreSearch);

  function runSearch(form) {
    const input = form.querySelector('input[type="search"]');
    const query = String(input?.value || "").trim();
    if (!query && location.pathname !== "/mehsul") return;
    if (location.pathname === "/") {
      const homeSearch = document.getElementById("q");
      if (homeSearch) {
        homeSearch.value = query;
        homeSearch.dispatchEvent(new Event("input", { bubbles: true }));
        document.getElementById("products-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    if (location.pathname === "/mehsul") {
      applyListingSearch(query);
      if(window.MirpanelNavigation)window.MirpanelNavigation.replaceURL(`/mehsul?search=${encodeURIComponent(query)}`);else history.replaceState(null, "", `/mehsul?search=${encodeURIComponent(query)}`);
      return;
    }
    if(window.MirpanelNavigation)void window.MirpanelNavigation.go(`/mehsul?search=${encodeURIComponent(query)}`);else location.assign(`/mehsul?search=${encodeURIComponent(query)}`);
  }

  function initHeader(header) {
    if(header.dataset.headerMounted)return;header.dataset.headerMounted='true';
    let menuLoading,menuAttempts=0;const mountMenu=()=>{if(menuLoading||header.dataset.mobileDrawerMounted)return;menuLoading=import('/mobile-menu.mjs?v=v3a-efab4782db7cb3fd'+(menuAttempts++?'&retry='+menuAttempts:'')).then(m=>m.mountMobileMenu(header)).catch(()=>{menuLoading=null;});};
    header.querySelector('.site-header-menu-button')?.addEventListener('click',()=>{if(!header.dataset.mobileDrawerMounted)mountMenu();});mountMenu();

    header.querySelectorAll("[data-site-header-search]").forEach((form) => {
      form.addEventListener('input',()=>{
        if(location.pathname!=='/mehsul')return;
        const value=form.querySelector('input[type="search"]').value;
        document.querySelectorAll('[data-site-header-search] input[type="search"]').forEach(input=>{input.value=value;});
        const url='/mehsul'+(value?'?search='+encodeURIComponent(value):'');
        if(window.MirpanelNavigation)window.MirpanelNavigation.replaceURL(url);else history.replaceState(null,'',url);
        applyListingSearch(value);
      });
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        runSearch(form);
      });
    });


  }

  document.querySelectorAll(".site-header").forEach((header) => {
    header.querySelectorAll('.site-header-nav a[href="/netflix_tesdiq"], .site-header-drawer-nav a[href="/netflix_tesdiq"]').forEach((link) => link.remove());
    initHeader(header);
  });

  document.querySelectorAll('.site-header-nav').forEach(nav=>{if(!nav.querySelector('[data-panel-services]')){const a=document.createElement('a');a.href='/panel-xidmetleri';a.dataset.panelServices='';a.textContent='Panel xidmətləri';nav.append(a);}});
  const query = new URLSearchParams(location.search).get("search") || "";
  if (query) {
    document.querySelectorAll('[data-site-header-search] input[type="search"]').forEach((input) => { input.value = query; });
    applyListingSearch(query);
  }
})();
