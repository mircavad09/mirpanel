// The exact same menu component is used on public and authenticated pages.
if(!document.querySelector('script[data-browser-nav-loader]')){const s=document.createElement('script');s.src='/browser-nav.js?v=v3a-efab4782db7cb3fd';s.dataset.browserNavLoader='true';document.head.append(s);}
