// Canonical public product action markup, shared by generated and edge HTML.
export const productActionsHTML=`<button class="product-page-action is-order" id="pp-order-btn" type="button" disabled>İndi al</button><button class="product-page-action is-cart cart-add-product" id="cartAddProduct" type="button" disabled><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3h2l3 13h11l3-9H6 M10 21h.01 M18 21h.01"/></svg><span>Səbətə əlavə et</span></button>`;
export function stableProductActionsHTML(html){
 const sheets=['/cart-store.css?v=v3a-57d4e56ff83164ba','/desktop-header.css?v=v3a-57d4e56ff83164ba','/account-header.css?v=mobile-wallet-inline-3','/browser-nav.css?v=seven-chat-panel-1','/site-header-menu.css?v=v3a-57d4e56ff83164ba'];
 // Keep the persistent copies in their original cascade position.
 if(html.includes('product-page-root'))for(const href of sheets){
  const link='<link rel="stylesheet" data-shell-persistent href="'+href+'">';
  const present=/^\/(?:cart-store|desktop-header|site-header-menu)\.css\?/.test(href)?html.includes(link):html.includes('href="'+href+'"');
  if(!present)html=html.replace('</head>',link+'</head>');
 }
 return html.replace(/(<div class="product-page-actions"[^>]*>)[\s\S]*?(<\/div>)/g,(_,open,end)=>open+productActionsHTML+end)
 .replace(/product-page\.css\?v=[^"']+/g,'product-page.css?v=v3a-57d4e56ff83164ba')
 .replace(/i18n\.js\?v=[^"']+/g,'i18n.js?v=phone-20261203')
 .replace(/stock-display-fix\.js\?v=[^"']+/g,'stock-display-fix.js?v=availability-20261203')
 .replace(/product-page\.js\?v=[^"']+/g,'product-page.js?v=v3a-57d4e56ff83164ba')
 .replace(/order-confirmation\.js\?v=[^"']+/g,'order-confirmation.js?v=v3a-57d4e56ff83164ba')
 .replace(/cart-ready\.js\?v=[^"']+/g,'cart-ready.js?v=v3a-57d4e56ff83164ba');
}
