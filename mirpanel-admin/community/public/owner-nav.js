// The exact same menu component is used on public and authenticated pages.
if(!document.querySelector('script[data-browser-nav-loader]')){const s=document.createElement('script');s.src='/browser-nav.js?v=v3a-763838fdf4c41409';s.dataset.browserNavLoader='true';document.head.append(s);}
