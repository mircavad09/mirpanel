import {stableProductActionsHTML} from '../product-actions.mjs';
import {withModuleRecovery} from '../module-recovery.mjs';
import {withStorefrontHead} from '../storefront-head.mjs';
import {withSiteIdentity,withSeoEnrichment} from '../site-identity.mjs';
import {fastProductImage} from './_fast-product-images.js';
import {inventoryPrefetchScript} from '../inventory-prefetch.mjs';
const STATIC_ASSET_RE = /\.(?:mjs|js|css|png|jpe?g|webp|svg|ico|gif|avif|xml|txt|json|webmanifest|map|woff2?|ttf|eot|pdf)$/i;

const BASE_URL = "https://mirpanel.com";
const DEFAULT_IMAGE = `${BASE_URL}/assets/logo.png`;

const DEFAULT_SEO_SLUGS = {
  capcut: "capcut-pro-almaq",
  netflix: "netflix-sexsi-almaq",
  netflix_umumi: "netflix-umumi-almaq",
  spotify: "spotify-premium-almaq",
  prime: "amazon-prime-video-almaq",
  hbomax: "hbo-max-almaq",
  youtube: "youtube-premium-almaq",
  surfshark: "surfshark-vpn-almaq",
  tiktok_jeton: "tiktok-jeton-almaq",
  google_ai: "google-ai-pro-v3-almaq",
  google_ai_ultra: "google-ai-pro-ultra-almaq",
  captions: "captions-ai-almaq",
  grok_supergrok: "super-grok-ai-almaq",
  claude_ai: "cloud-ai-pro-almaq",
  zoom: "zoom-pro-almaq",
  duolingo: "duolingo-super-almaq",
  canva: "canva-premium-almaq",
  chatgpt: "chatgpt-plus-almaq",
  adobecc: "adobe-creative-cloud-almaq"
};

const SEO_ALIASES = {
  netflix: ["netflix-almaq", "netflix-aile-almaq"],
  prime: ["prime-video-almaq"],
  google_ai: ["gemini-pro-almaq"],
  google_ai_ultra: ["gemini-ultra-almaq"],
  grok_supergrok: ["grok-ai-almaq"],
  claude_ai: ["cloud-ai-max-almaq", "claude-ai-almaq"],
  canva: ["canva-pro-almaq"],
  adobecc: ["adobe-cc-almaq"]
};


function wantsMarkdown(request) {
  return (request.headers.get("Accept") || "").toLowerCase().includes("text/markdown");
}

function isStaticAsset(pathname) {
  return STATIC_ASSET_RE.test(pathname);
}

function isHtmlLikePath(pathname) {
  return pathname === "/" || pathname === "" || pathname.endsWith("/") || pathname.endsWith(".html") || !pathname.includes(".");
}

function estimateTokens(markdown) {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return String(Math.max(1, Math.ceil(words * 1.35)));
}

function absoluteUrl(path) {
  return new URL(path || "/", BASE_URL).href;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function slug(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[əƏ]/g, "e")
    .replace(/[ıİ]/g, "i")
    .replace(/[öÖ]/g, "o")
    .replace(/[üÜ]/g, "u")
    .replace(/[şŞ]/g, "s")
    .replace(/[çÇ]/g, "c")
    .replace(/[ğĞ]/g, "g")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function extractObject(source, marker) {
  const startMarker = source.indexOf(marker);
  if (startMarker < 0) return null;
  const start = source.indexOf("{", startMarker);
  if (start < 0) return null;

  let depth = 0;
  let quote = "";
  let escaped = false;

  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = "";
      continue;
    }

    if (ch === "\"" || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }

  return null;
}

function minPrice(product) {
  const prices = (product?.plans || []).map((plan) => Number(plan.price)).filter((price) => price > 0);
  return prices.length ? Math.min(...prices).toFixed(2) : "0.00";
}

function availability(product) {
  const rawStock = product?.stock ?? product?.stockCount ?? product?.stockQuantity;
  if (product?.stockEnabled === true && rawStock !== null && rawStock !== "" && rawStock !== undefined && Number(rawStock) <= 0) {
    return "https://schema.org/OutOfStock";
  }
  if (product?.soldOut || product?.flow === "out_of_stock") return "https://schema.org/OutOfStock";
  return "https://schema.org/InStock";
}

function productSlug(product) {
  return slug(product?.seoSlug || DEFAULT_SEO_SLUGS[product?.id] || product?.title || product?.id || "premium-hesab")
    .replace(/-almaq$/, "")
    .replace(/(^|-)hesab0(?=-|$)/g, "$1hesab")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function productDescription(product) {
  return String(
    product?.seoDescription ||
    product?.desc ||
    `${product?.title || "Premium hesab"} məhsulunu Azərbaycanda sərfəli qiymətə əldə et. Mirpanel ilə sürətli aktivləşdirmə və rahat sifariş.`
  );
}

function productTitle(product) {
  const name = product?.title || "Premium hesab";
  return String(product?.seoTitle || `${name} almaq | Mirpanel`);
}

function productSchema(product, route) {
  const canonical = `${BASE_URL}${route}`;
  const description = productDescription(product);
  const image = absoluteUrl(product?.image || DEFAULT_IMAGE);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product?.title || "Premium hesab",
    description,
    image,
    brand: {
      "@type": "Brand",
      name: "Mirpanel"
    },
    offers: {
      "@type": "Offer",
      price: minPrice(product),
      priceCurrency: "AZN",
      availability: availability(product),
      url: canonical
    }
  };
}

async function productSeoRoutes(request) {
  try {
    const response = await fetch(new URL("/app.js", request.url));
    if (!response.ok) return {};
    const source = await response.text();
    const block = extractObject(source, "const DATA");
    if (!block) return {};

    const data = JSON.parse(block);
    const routes = {};

    for (const product of data.products || []) {
      if (product.active === false) continue;
      const canonicalSlug = productSlug(product);
      routes[`/mehsul/${canonicalSlug}`] = product;
      const routeSlugs = [slug(product?.seoSlug), ...(SEO_ALIASES[product.id] || []).map(slug)].filter(Boolean);
      for (const item of routeSlugs) {
        routes[`/${item}`] = product;
      }
    }

    return routes;
  } catch {
    return {};
  }
}

function injectScript(html, needle, scriptTag) {
  if (html.includes(needle)) return html;
  return html.replace(/<script src="frontend-routing-detail-fix\.js[^>]*><\/script>/i, `${scriptTag}\n  $&`);
}

function withSeoScripts(html,earlyProductLinks=false) {
  html=html.replace(/(src=["'])\/?page-navigation\.js(?:\?[^"']*)?(["'])/g,'$1/page-navigation.js?v=v3a-efab4782db7cb3fd$2');
  let next = withSeoEnrichment(withSiteIdentity(withStorefrontHead(html)));
  next = storefrontViewHTML(next);
  if(!next.includes('src="/request-recovery.js'))next=next.replace(/<head\b[^>]*>/i,'$&<script src="/request-recovery.js?v=bounded-1"></script>');
  next=next.replace(/(src=["'])\/?account-header\.js(?:\?[^"']*)?(["'])/g,'$1/account-header.js?v=mobile-wallet-compact-2$2');
  next=next.replace(/(src=["'])\/?(order-confirmation|browser-nav)\.js(?:\?[^"']*)?(["'])/g,'$1/$2.js?v=cart-signup-20261107$3');
  next=next.replace(/(src=["'])\/?browser-orders\.js(?:\?[^"']*)?(["'])/g,'$1/browser-orders.js?v=netflix-legacy-1$2');
  next=next.replace(/(src=["'])\/?order-confirmation\.js(?:\?[^"']*)?(["'])/g,'$1/order-confirmation.js?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(src=["'])\/?cart-store\.js(?:\?[^"']*)?(["'])/g,'$1/cart-store.js?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(src=["'])\/?browser-nav\.js(?:\?[^"']*)?(["'])/g,'$1/browser-nav.js?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(src=["'])\/?(seo-router|frontend-routing-detail-fix)\.js(?:\?[^"']*)?(["'])/g,'$1/$2.js?v=product-transition-1$3');
  next=next.replace(/(src=["'])\/?app\.js\?v=([^"']+)(["'])/g,'$1/app.js?v=$2&route=category-storefront-1$3');
  next=next.replace(/(src=["'])\/?catalog-card\.js(?:\?[^"']*)?(["'])/g,'$1/catalog-card.js?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(src=["'])\/?catalog-listing\.js(?:\?[^"']*)?(["'])/g,'$1/catalog-listing.js?v=draft-recovery-20261210$2');
  next=next.replace(/(src=["'])\/?page-navigation\.js(?:\?[^"']*)?(["'])/g,'$1/page-navigation.js?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(src=["'])\/?stock-display-fix\.js(?:\?[^"']*)?(["'])/g,'$1/stock-display-fix.js?v=sales-threshold-20261129-v1$2');
  next=next.replace(/(src=["'])\/?payment-flow\.js(?:\?[^"']*)?(["'])/g,'$1/payment-flow.js?v=order-delivery-20261108$2');
  next=next.replace(/(src=["'])\/?home-loading\.js(?:\?[^"']*)?(["'])/g,'$1/home-loading.js?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(src=["'])\/?cms-site\.js(?:\?[^"']*)?(["'])/g,'$1/cms-site.js?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(href=["'])\/?home-loading\.css(?:\?[^"']*)?(["'])/g,'$1/home-loading.css?v=v3a-efab4782db7cb3fd$2');

  next=next.replace(/(src=["'])\/?site-header\.js(?:\?[^"']*)?(["'])/g,'$1/site-header.js?v=v3a-efab4782db7cb3fd&amp;support=chat-human-1$2');
  next=next.replace(/(src=["'])\/?splash\.js(?:\?[^"']*)?(["'])/g,'$1/splash.js?v=home-first-paint-1$2');
  next=next.replace(/(href=["'])\/?catalog-card\.css(?:\?[^"']*)?(["'])/g,'$1/catalog-card.css?v=v3a-efab4782db7cb3fd$2');
  if(!next.includes('data-page-navigation-loader'))next=next.replace(/<\/head>/i,'<script defer src="/page-navigation.js?v=v3a-efab4782db7cb3fd" data-page-navigation-loader></script></head>');
  if(earlyProductLinks)next=next.replace(/(<head\b[^>]*>)/i,`$1<script>(()=>{let pending,timer;function click(e){if(window.MirpanelNavigation||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;const a=e.target.closest?.('a[href]');if(!a||a.target&&a.target!=='_self'||a.hasAttribute('download')||a.hasAttribute('data-native-navigation'))return;const u=new URL(a.href);if(u.origin!==location.origin||!/^\\/mehsul\\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(u.pathname))return;e.preventDefault();pending=u.href;clearTimeout(timer);timer=setTimeout(()=>{if(pending)location.assign(pending);},2500);}document.addEventListener('click',click,true);window.addEventListener('mirpanel:navigation-ready',()=>{document.removeEventListener('click',click,true);clearTimeout(timer);if(pending)void window.MirpanelNavigation.go(pending);},{once:true});})();</script>`);
  next=next.replace(/(href=["'])\/?desktop-header\.css(?:\?[^"']*)?(["'])/g,'$1/desktop-header.css?v=v3a-efab4782db7cb3fd$2');
  if(!next.includes('/desktop-header.css?v=v3a-efab4782db7cb3fd'))next=next.replace(/<\/head>/i,'<link rel="stylesheet" href="/desktop-header.css?v=v3a-efab4782db7cb3fd"></head>');
  if (!next.includes("site-sections-render.js?v=20260728-info-pages-1")) {
    next = next.replace(/<script (defer )?src="\/?app\.js[^>]*><\/script>/i, (tag,defer)=>tag+'\n  <script '+(defer||'')+'src="/site-sections-render.js?v=20260728-info-pages-1"></script>');
  }
  next=next.replace(/(src=["'])\/?(home-sections|catalog-listing|customer-pricing)\.js(?:\?[^"']*)?(["'])/g,'$1/$2.js?v=instant-filter-1$3');
  next=next.replace(/(href=["'])\/?(style|catalog-card)\.css(?:\?[^"']*)?(["'])/g,'$1/$2.css?v=instant-filter-1$3');
  next=next.replace(/(src=["'])\/?home-sections\.js(?:\?[^"']*)?(["'])/g,'$1/home-sections.js?v=as-2$2');
  next=next.replace(/(href=["'])\/?home-sections\.css(?:\?[^"']*)?(["'])/g,'$1/home-sections.css?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(src=["'])\/?(catalog-listing|stock-display-fix)\.js(?:\?[^"']*)?(["'])/g,'$1/$2.js?v=selected-stock-20261202$3');
  next=next.replace(/(href=["'])\/?catalog-card\.css(?:\?[^"']*)?(["'])/g,'$1/catalog-card.css?v=v3a-efab4782db7cb3fd$2');
  next=next.replace(/(src=["'])\/?stock-display-fix\.js(?:\?[^"']*)?(["'])/g,'$1/stock-display-fix.js?v=availability-20261203$2');
  next=next.replace(/(href=["'])\/?(stock-display-fix|home-product-cards)\.css(?:\?[^"']*)?(["'])/g,'$1/$2.css?v=selected-stock-20261202$3');
  next=next.replace(/(src=["'])\/?catalog-listing\.js(?:\?[^"']*)?(["'])/g,'$1/catalog-listing.js?v=as-2$2');
  next=next.replace(/(src=["'])\/?stock-display-fix\.js(?:\?[^"']*)?(["'])/g,'$1/stock-display-fix.js?v=dp1-home$2');
  if (/class=["'][^"']*\b(?:home-page|catalog-as1)\b/.test(next)) {
    next=next.replace(/(\/(?:catalog-card|desktop-header|home-sections)\.css|\/(?:catalog-card|cms-site|site-header)\.js)\?v=[^"'&]+/g,'$1?v=as-2');
  }
  return next;
}

function injectMeta(html, route, product) {
  const title = productTitle(product);
  const description = productDescription(product);
  const canonical = `${BASE_URL}${route}`;
  const image = absoluteUrl(product?.image || DEFAULT_IMAGE);
  const schema = productSchema(product, route);

  let next = withSeoScripts(html)
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${escapeHtml(description)}" />`)
    .replace(/<meta\s+property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${escapeHtml(title)}" />`)
    .replace(/<meta\s+property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${escapeHtml(description)}" />`)
    .replace(/<meta\s+property=["']og:image["'][^>]*>/i, `<meta property="og:image" content="${image}" />`)
    .replace(/<meta\s+property=["']og:type["'][^>]*>/i, '<meta property="og:type" content="product" />');

  if (next.match(/<link\s+rel=["']canonical["'][^>]*>/i)) {
    next = next.replace(/<link\s+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${canonical}" />`);
  } else {
    next = next.replace(/<\/head>/i, `<link rel="canonical" href="${canonical}" />\n</head>`);
  }

  const extras = `
<meta property="og:url" content="${canonical}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />
<meta name="twitter:image" content="${image}" />
<script type="application/ld+json" id="mirpanel-edge-product-schema">${JSON.stringify(schema)}</script>`;

  return next.replace(/<\/head>/i, `${extras}\n</head>`);
}

function storefrontViewHTML(html){
  const script='<script charset="utf-8" src="/storefront-view.js?v=tab-1"></script>';
  html=html.replace(/(profile-entry\.js)(?:\?v=[a-z0-9.-]+)?(?=["'])/gi,'$1?v=v3a-efab4782db7cb3fd');
  html=html.replace(/(cart-ready\.js)(?:\?v=[a-z0-9.-]+)?(?=["'])/gi,'$1?v=v3a-efab4782db7cb3fd');
  html=html.replace(/(cart-store\.js)(?:\?v=[a-z0-9.-]+)?(?=["'])/gi,'$1?v=v3a-efab4782db7cb3fd');
  html=html.replace(/(shop-ui\.js)(?:\?v=[a-z0-9.-]+)?(?=["'])/gi,'$1?v=payment-return-1');
  html=html.replace(/(page-navigation\.js)(?:\?v=[a-z0-9.-]+)?(?=["'])/gi,'$1?v=v3a-efab4782db7cb3fd');
  if(html.includes(script))return html;
  return /<head(?:\s[^>]*)?>/i.test(html)?html.replace(/<head(?:\s[^>]*)?>/i,tag=>tag+script):html.replace(/<html(?:\s[^>]*)?>/i,tag=>tag+script);
}
async function storefrontShell(response){
  if(!response.ok||!/^text\/html\b/i.test(response.headers.get('Content-Type')||''))return response;
  const headers=new Headers(response.headers);
  for(const header of ['Content-Length','Content-Encoding','ETag'])headers.delete(header);
  return new Response(storefrontViewHTML(await response.text()),{status:response.status,headers});
}
import {adminUsersBoundary} from './_admin-users-boundary.js';
import {homeVersionedAsset,versionHomeAssets} from './_home-assets.js';
export async function onRequest(context) {
  const { request } = context;
  const usersBoundary=adminUsersBoundary(request);if(usersBoundary)return usersBoundary;
  const url = new URL(request.url);
  const pathname = url.pathname;
  if(request.method==='GET'&&/\.m?js$/.test(pathname)&&/^[1-9]\d?$/.test(url.searchParams.get('loadRetry')||'')){
    const response=await context.next();
    if(!response.ok||!/(?:javascript|ecmascript)/i.test(response.headers.get('Content-Type')||''))return response;
    const headers=new Headers(response.headers);headers.delete('Content-Length');headers.delete('Content-Encoding');headers.delete('ETag');headers.set('Cache-Control','no-cache, must-revalidate');
    return new Response(withModuleRecovery(await response.text(),url.href),{status:response.status,headers});
  }
  // Do not expose generated source documents as independently indexable URLs.
  if(pathname==='/index.html'||pathname==='/mehsul.page'||/^\/(?:mehsul|kateqoriya)\/[a-z0-9-]+\.page$/.test(pathname)){
    const target=new URL(url);target.pathname=pathname==='/index.html'?'/':pathname.replace(/\.page$/,'');
    return Response.redirect(target.href,301);
  }
  if(request.method==='GET'&&(['/hesab','/profil','/sebet','/balans','/odenis','/qrup'].includes(pathname)||pathname.startsWith('/odenis/epoint/')))return storefrontShell(await context.next());
  if(['/qrup','/hesab','/profil','/owner-login','/sebet','/balans','/odenis','/isci','/satici'].includes(pathname)||/^\/(?:api\/(?:auth|community)\/|community-assets\/)/.test(pathname))return context.next();
  if(url.hostname==='www.mirpanel.com'&&['GET','HEAD'].includes(request.method)&&!pathname.startsWith('/api/')){const canonical=new URL(url);canonical.hostname='mirpanel.com';return Response.redirect(canonical.href,308);}
  if(pathname.startsWith('/api/payments/')||pathname.startsWith('/odenis/epoint/'))return context.next();
  const route = pathname.replace(/\/+$/, "") || "/";


  if (isStaticAsset(pathname)) {
    const versioned=await homeVersionedAsset(url,request,path=>context.next(new Request(new URL(path,url))));
    if(versioned)return versioned;
    const response = await fastProductImage(context,url) || await context.next();
    if (!/^\/(?:request-lifecycle\.mjs|cart-ready\.js|browser-nav\.js|cart-store\.js|site-header\.js|app\.js|browser-orders\.js|delivery-message\.mjs|page-navigation\.js|stock-display-fix\.js|support-widget\.js|catalog-card\.(?:css|js)|home-loading\.(?:css|js)|cms-site\.js|stories\.js)$/.test(pathname)) return response;
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate");
    headers.set("Cloudflare-CDN-Cache-Control", "no-store");
    return new Response(response.body, { status: response.status, headers });
  }

  if(route==='/kateqoriyalar'){
    if(pathname!==route){const target=new URL(url);target.pathname=route;return Response.redirect(target.href,301);}
    const asset=new URL(url);asset.pathname='/mehsul.page';
    const response=await context.next(new Request(asset,request));if(!response.ok)return response;
    const catalog=await response.text();
    const links=catalog.match(/<nav aria-label="Məhsul kateqoriyaları"[^>]*>[\s\S]*?<\/nav>/i)?.[0]||'';
    const title='Bütün kateqoriyalar | MirPanel';
    const html=catalog
      .replace(/<title>[^<]*<\/title>/i,`<title>${title}</title>`)
      .replace(/<meta name="description"[^>]*>/i,'<meta name="description" content="MirPanel məhsul kateqoriyaları və satışda olan paketlərin başlanğıc qiymətləri.">')
      .replace(/<link rel="canonical"[^>]*>/i,'<link rel="canonical" href="https://mirpanel.com/kateqoriyalar">')
      .replace(/<meta name="robots"[^>]*>/i,'<meta name="robots" content="noindex, follow">')
      .replace(/<meta property="og:(?:title|description|url)"[^>]*>/gi,'')
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/gi,'')
      .replace(/<main\b[^>]*>[\s\S]*?<\/main>/i,`<main class="wrap category-directory" data-category-directory><h1>Bütün kateqoriyalar</h1><p data-category-status role="status">Kateqoriyalar yüklənir…</p><div class="category-directory-grid" data-category-cards></div><div hidden>${links}</div></main>`)
      .replace(/<script src="\/catalog-listing\.js[^"]*"><\/script>/i,'');
    const headers=new Headers(response.headers);
    for(const header of ['Content-Length','Content-Encoding','ETag'])headers.delete(header);
    headers.set('Content-Type','text/html; charset=utf-8');
    return new Response(withSeoScripts(html),{status:response.status,headers});
  }

  const sectionRoute = pathname.match(/^\/(mehsul|haqqimizda|sertler|elaqe)\/?$/);
  if (sectionRoute) {
    const canonicalPath = `/${sectionRoute[1]}`;
    if (pathname !== canonicalPath) {
      const destination = new URL(request.url);
      destination.pathname = canonicalPath;
      return Response.redirect(destination.href, 301);
    }
    const assetUrl = new URL(request.url);
    assetUrl.pathname = sectionRoute[1] === "mehsul" ? "/mehsul.page" : canonicalPath;
    const response = await context.next(new Request(assetUrl, request));
    if (!response.ok) return response;
    const headers = new Headers(response.headers);
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.append("Vary", "Accept");
    return new Response(withSeoScripts(await response.text(),sectionRoute[1]==='mehsul'), { status: response.status, headers });
  }

  if(/^\/mehsul\/epinby-3436\/?$/.test(pathname)){
    const destination=new URL(request.url);destination.pathname='/mehsul/pubg-mobile';return Response.redirect(destination.href,301);
  }
  const gtaAlias=pathname.match(/^\/mehsul\/(gta6|gta6-xbox)\/?$/);
  if(gtaAlias){const destination=new URL(request.url);destination.pathname='/mehsul/'+(gtaAlias[1]==='gta6'?'grand-theft-auto-6-ps5':'grand-theft-auto-6-xbox');return Response.redirect(destination.href,301);}
  const categoryRoute=pathname.match(/^\/kateqoriya\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/);
  if(categoryRoute){
    const path='/kateqoriya/'+categoryRoute[1];if(pathname!==path){const target=new URL(url);target.pathname=path;return Response.redirect(target.href,301);}
    const asset=new URL(url);asset.pathname=path+'.page';const response=await context.next(new Request(asset,request));if(!response.ok)return response;
    const headers=new Headers(response.headers);headers.set('Content-Type','text/html; charset=utf-8');return new Response(withSeoScripts(await response.text()),{status:response.status,headers});
  }
  const productRoute = pathname.match(/^\/mehsul\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/);
  if (productRoute) {
    const canonicalPath = `/mehsul/${productRoute[1]}`;
    if (pathname !== canonicalPath) {
      const destination = new URL(request.url);
      destination.pathname = canonicalPath;
      return Response.redirect(destination.href, 301);
    }

    const assetUrl = new URL(request.url);
    assetUrl.pathname = `${canonicalPath}.page`;
    const response = await context.next(new Request(assetUrl, request));
    if (!response.ok) return response;
    let html = withSeoScripts(await response.text());
    html = html.replace(/(src=["'])\/?product-page\.js(?:\?[^"']*)?(["'])/g,'$1/product-page.js?v=v3a-efab4782db7cb3fd$2');
    html = html.replace(/(href=["'])\/?product-page\.css(?:\?[^"']*)?(["'])/g,'$1/product-page.css?v=v3a-efab4782db7cb3fd$2');
    html = html.replace(/(<head\b[^>]*>)/i,'$1'+inventoryPrefetchScript);
    html=stableProductActionsHTML(html);
    // The static order button must not accept an early click before the
    // current product and the real order handler have both initialized.
    html = html.replace(/<button\b[^>]*\bid="pp-order-btn"[^>]*>/i, tag =>
      /\sdisabled(?:\s|=|>)/i.test(tag) ? tag : tag.slice(0,-1)+' disabled>');
    const orderAssets = [...html.matchAll(/<script\b[^>]*\bsrc="(\/(?:app|order-confirmation)\.js\?[^"]+)"[^>]*>/g)];
    html = html.replace(/<\/head>/i, orderAssets.map(([,src]) =>
      '<link rel="preload" as="script" href="'+src+'">').join('')+'</head>');
    const headers = new Headers(response.headers);
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.append("Vary", "Accept");
    return new Response(html, { status: response.status, headers });
  }

  const response = await context.next();
  const contentType = response.headers.get("Content-Type") || "";
  if (!contentType.includes("text/html")) return response;

  let html = await response.text();
  html = withSeoScripts(html,route==='/');
  if(route==='/'){
    html=html.replace(/(\/order-confirmation\.js\?v=)product-transition-1/g,'$1desktop-cards-1')
      .replace(/(<head\b[^>]*>)/i,'$1'+inventoryPrefetchScript+`<script>(()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000);window.mirpanelHomePriceRequest=fetch('/api/payments/shop/prices',{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(r=>r.ok?r.json():null).catch(()=>null).finally(()=>clearTimeout(timer));})();</script>`);
    html=await versionHomeAssets(html,url.origin,request=>context.next(request));
  }

  const headers = new Headers(response.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.append("Vary", "Accept");

  return new Response(html, { status: response.status, headers });
}
