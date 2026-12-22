import {platformIconPaths} from '../product-platform-icons.mjs';
import {gtaPlatforms,gtaPlatform,gtaRelated} from '../product-platforms.mjs';
import {productActionsHTML,stableProductActionsHTML} from '../product-actions.mjs';
import { planMetrics, deliveryText } from './public/product-plan-utils.mjs';
import { createHash } from 'node:crypto';
import displayLabels from '../display-labels.js';
import catalogCard from '../catalog-card.js';
import homeShortcuts from '../home-shortcuts.js';
import homeSections from '../home-sections.js';
import {renderPlanRows, renderPlanSummary, renderPlanTrust,compactProductTitle,renderProductDescription} from '../product-plan-view.mjs';
import {productSeoCopy} from '../product-seo-content.mjs';
import {organizationSchema,siteIdentity,withSiteIdentity,contactPageMetadata} from '../site-identity.mjs';
import {planName} from '../product-plan-view.mjs';
const { normalizeDisplayLabel } = displayLabels;
const SITE_URL = "https://mirpanel.com";
const DELIVERY_TEXT = "7/24 anında təqdim edilir";

function renderSplashMarkup() {
  return `<div id="newSplashScreen" class="premium-splash" hidden aria-hidden="true" style="display:none">
    <div class="premium-splash-content">
      <div class="splash-logo-frame"><img src="/assets/logo.png" alt="Mirpanel Logo" class="premium-logo" width="150" height="150"></div>
      <div class="premium-brand-text">MIRPANEL</div>
      <p class="premium-sub-text">Premium Hesablar • Etibarlı Aktivləşmə</p>
    </div>
  </div>
  <div id="splashLoadStatus" role="status" hidden>
    <span>Səhifə yüklənir. Zəhmət olmasa, gözləyin.</span>
    <button type="button" hidden>Yenidən yoxla</button>
  </div>
  <script src="/splash.js?v=20260903-3"></script>`;
}

const defaultSeoAliases = {
  netflix: ["netflix-almaq", "netflix-aile-almaq"],
  prime: ["prime-video-almaq"],
  google_ai: ["gemini-pro-almaq"],
  google_ai_ultra: ["gemini-ultra-almaq"],
  grok_supergrok: ["super-grok-ai-almaq"],
  claude_ai: ["cloud-ai-max-almaq", "claude-ai-almaq"],
  canva: ["canva-pro-almaq"],
  adobecc: ["adobe-cc-almaq"]
};

const defaultSitePageSlugs = {
  haqqimizda: "haqqimizda",
  sertler: "sertler",
  elaqe: "elaqe"
};

const infoPageMetadata = {
  haqqimizda: {
    title: "Mirpanel haqqında | Premium hesablar Azərbaycan",
    description: "Mirpanel, təqdim etdiyi premium hesab xidmətləri və sifariş prosesi haqqında məlumat.",
    h1: "Mirpanel haqqında"
  },
  elaqe: contactPageMetadata,
  sertler: {
    title: "İstifadə və sifariş şərtləri | Mirpanel",
    description: "Mirpanel sifariş, istifadə və hesab təhlükəsizliyi şərtləri ilə tanış olun.",
    h1: "İstifadə və sifariş şərtləri"
  }
};

// Short customer URLs → real pages (/profil sends logged-out visitors to /hesab?next=…).
export const shortCustomerRedirects=[['/odenislerim','/profil?tab=odenislerim'],['/abuneliklerim','/profil?tab=abuneliklerim'],['/kodlarim','/profil?tab=kodlarim'],['/xerclerim','/profil?tab=xerclerim'],['/tokenlerim','/profil?tab=tokenlerim'],['/profilim','/profil?tab=profilim'],['/giris','/hesab?mode=login'],['/qeydiyyat','/hesab?mode=signup']]
  .flatMap(([from,to])=>[from+' '+to+' 301',from+'/ '+to+' 301']).concat(['/odenis/ /odenis 301','/balans/ /balans 301','/profil/ /profil 301','/sebet/ /sebet 301']);
const adminRedirects = [
  "/admin https://mirpanel-frankfurt.onrender.com/ 302",
  "/employee/login https://mirpanel-frankfurt.onrender.com/employee/login 302",
  "/employee https://mirpanel-frankfurt.onrender.com/employee 302",
  "/employee/ https://mirpanel-frankfurt.onrender.com/employee 302",
  "/admin/workforce https://mirpanel-frankfurt.onrender.com/admin/workforce 302",
  "/team https://mirpanel-frankfurt.onrender.com/team 302",
  "/team/ https://mirpanel-frankfurt.onrender.com/team 302",
  "/team/login https://mirpanel-frankfurt.onrender.com/team/login 302",
  "/admin.html https://mirpanel-frankfurt.onrender.com/ 302",
  "/admin/* https://mirpanel-frankfurt.onrender.com/:splat 302"
];

const legacyProductSlugs = {
  capcut: ["capcut-pro-almaq"],
  hbomax: ["hbo-max-almaq"],
  netflix: ["netflix-sexsi-almaq", "netflix-almaq", "netflix-aile-almaq"],
  netflix_umumi: ["netflix-umumi-almaq"],
  zoom: ["zoom-pro-almaq"],
  youtube: ["youtube-premium-almaq"],
  spotify: ["spotify-premium-almaq"],
  surfshark: ["surfshark-vpn-almaq"],
  tiktok_jeton: ["tiktok-jeton-almaq"],
  google_ai: ["google-ai-pro-v3-almaq", "gemini-pro-almaq"],
  google_ai_ultra: ["google-ai-pro-ultra-almaq", "gemini-ultra-almaq"],
  captions: ["captions-ai-almaq"],
  grok_supergrok: ["grok-ai-almaq", "super-grok-ai-almaq"],
  claude_ai: ["cloud-ai-pro-almaq", "cloud-ai-max-almaq", "claude-ai-almaq"],
  prime: ["amazon-prime-video-almaq", "prime-video-almaq"],
  duolingo: ["duolingo-super-almaq"],
  canva: ["canva-premium-almaq", "canva-pro-almaq"],
  chatgpt: ["chatgpt-plus-almaq"],
  adobecc: ["adobe-creative-cloud-almaq", "adobe-cc-almaq"],
  chatgpt_ortaq: ["chatgpt-plus-ortaq-hesab0-almaq", "chatgpt-plus-ortaq-hesab-almaq"],
  youtube_sexsi: ["youtube-eyni-hesab-almaq"]
};

export function seoSlug(value) {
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

export function productSeoSlug(product) {
  return cleanProductSlug(product?.seoSlug);
}

export function cleanProductSlug(value) {
  return seoSlug(value)
    .replace(/-almaq$/, "")
    .replace(/(^|-)hesab0(?=-|$)/g, "$1hesab")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function productCanonicalPath(slug) {
  return `/mehsul/${cleanProductSlug(slug)}`;
}

export function productPageFilePath(slug) {
  return `mehsul/${cleanProductSlug(slug)}.page`;
}

export function activeProductsWithSlugs(products = []) {
  const active = [];
  const owners = new Map();

  for (const product of products) {
    if (product?.active === false) continue;
    const slug = productSeoSlug(product);
    if (!slug) {
      throw new Error(`Aktiv məhsul üçün seoSlug boşdur: ${product?.id || product?.title || "naməlum"}`);
    }
    if (owners.has(slug)) {
      throw new Error(`Təkrarlanan seoSlug "${slug}": ${owners.get(slug)} və ${product.id}`);
    }
    owners.set(slug, product.id);
    active.push({ product, slug });
  }

  return active;
}

export function activeProductPageSlugs(products = []) {
  return activeProductsWithSlugs(products).map(({ slug }) => slug);
}

function activeSitePages(siteSections = {}) {
  const pages = [];
  const slugs = new Set();

  for (const [key, fallbackSlug] of Object.entries(defaultSitePageSlugs)) {
    const page = siteSections?.[key] || {};
    if (page.enabled === false) continue;
    const slug = seoSlug(page.slug || fallbackSlug);
    if (slug && !slugs.has(slug)) {
      slugs.add(slug);
      pages.push({ key, slug, section: page });
    }
  }

  return pages;
}

function activeSitePageSlugs(siteSections = {}) {
  return activeSitePages(siteSections).map(({ slug }) => slug);
}

export function removedProductPagePaths(previousProducts = [], nextProducts = []) {
  const previous = new Set(activeProductPageSlugs(previousProducts));
  const next = new Set(activeProductPageSlugs(nextProducts));
  return [...previous]
    .filter((slug) => !next.has(slug))
    .map((slug) => productPageFilePath(slug));
}

export function removedInfoPagePaths(previousSiteSections = {}, nextSiteSections = {}) {
  const previous = new Set(activeSitePageSlugs(previousSiteSections));
  const next = new Set(activeSitePageSlugs(nextSiteSections));
  return [...previous]
    .filter((slug) => !next.has(slug))
    .map((slug) => slug);
}

export function generateSitemap(products = [], siteSections = {}, date = new Date(), cms = {}, categories = []) {
  const urls = new Map();
  const add = (path, changefreq, priority, updatedAt) => {
    const url = `${SITE_URL}${path}`;
    const lastmod=typeof updatedAt==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(updatedAt)&&Number.isFinite(Date.parse(updatedAt))&&Date.parse(updatedAt)<=+date
      ?new Date(updatedAt).toISOString():null;
    if (!urls.has(url)) urls.set(url, { changefreq, priority,lastmod });
  };

  // Listing pages change whenever a product does: use the newest product update as their lastmod.
  const newest=list=>list.map(p=>p.seoUpdatedAt).filter(v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=+date).sort().at(-1);
  const live=products.filter(p=>p.active!==false);
  if (cms?.seo?.home?.includeInSitemap !== false && cms?.seo?.home?.index !== false) {
    add("/", "daily", "1.0", newest(live));
  }
  add("/mehsul", "daily", "0.9", newest(live));
  for (const { slug, section } of activeSitePages(siteSections)) {
    if (section.includeInSitemap !== false && section.index !== false) {
      add(`/${slug}`, "monthly", "0.7",section.updatedAt);
    }
  }
  for (const { product, slug } of activeProductsWithSlugs(products)) {
    if (product.includeInSitemap !== false && product.seoIndex !== false) {
      add(productCanonicalPath(slug), "weekly", "0.9",product.seoUpdatedAt);
    }
  }

  for(const category of categories)if(category.active!==false&&category.seoSlug&&products.some(p=>p.active!==false&&p.category===category.key))add('/kateqoriya/'+category.seoSlug,'weekly','0.7',newest(live.filter(p=>p.category===category.key)));
  const entries = [...urls].map(([url, meta]) =>
    `  <url><loc>${escapeXml(url)}</loc>${meta.lastmod?`<lastmod>${meta.lastmod}</lastmod>`:''}<changefreq>${meta.changefreq}</changefreq><priority>${meta.priority}</priority></url>`
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>
`;
}

export function generateRedirects(products = [], siteSections = {}, previous = {}) {
  const lines = [...adminRedirects];
  const primaryById = new Map(
    activeProductsWithSlugs(products).map(({ product, slug }) => [product.id, slug])
  );

  lines.push("/mehsul /mehsul.page 200", "/sifarislerim/ /sifarislerim 301", "/mehsul/ /mehsul 301");
  lines.push(...shortCustomerRedirects);
  // Retired supplier cards may now be packages under a single game product.
  for(const retired of products.filter(p=>p.active===false&&/^epinby_\d+$/.test(p.id||''))){
    const matches=products.filter(p=>p.active!==false).flatMap(p=>(p.plans||[]).map((plan,index)=>({p,plan,index})).filter(x=>x.plan.active!==false&&x.plan.id===retired.id));
    const oldSlug=productSeoSlug(retired);
    if(matches.length!==1||!oldSlug)continue;
    const {p,index}=matches[0],target=productCanonicalPath(productSeoSlug(p))+'?plan='+index;
    lines.push(`/mehsul/${oldSlug} ${target} 301`,`/mehsul/${oldSlug}/ ${target} 301`);
  }

  for (const [productId, aliases] of Object.entries(defaultSeoAliases)) {
    const primary = primaryById.get(productId);
    if (!primary) continue;
    for (const aliasValue of aliases) {
      const alias = seoSlug(aliasValue);
      if (!alias) continue;
      const target = productCanonicalPath(primary);
      lines.push(`/${alias} ${target} 301`, `/${alias}/ ${target} 301`);
    }
  }

  for (const [productId, aliases] of Object.entries(legacyProductSlugs)) {
    const primary = primaryById.get(productId);
    if (!primary) continue;
    const target = productCanonicalPath(primary);
    for (const aliasValue of aliases) {
      const alias = seoSlug(aliasValue);
      if (alias) lines.push(`/${alias} ${target} 301`, `/${alias}/ ${target} 301`);
    }
  }

  // Keep observed GTA URLs after subsequent admin publishes, not just the
  // single commit where the canonical changed.
  for(const [id,oldSlug]of [['gta6_ps5','gta6'],['gta6_xbox','gta6-xbox']]){
    const primary=primaryById.get(id);
    if(primary&&primary!==oldSlug&&!new Set(primaryById.values()).has(oldSlug))lines.push(`/mehsul/${oldSlug} ${productCanonicalPath(primary)} 301`,`/mehsul/${oldSlug}/ ${productCanonicalPath(primary)} 301`);
  }
  const previousProducts = activeProductsWithSlugs(previous.products || []);
  for (const { product, slug: oldSlug } of previousProducts) {
    const newSlug = primaryById.get(product.id);
    if (newSlug && oldSlug !== newSlug) {
      const target = productCanonicalPath(newSlug);
      lines.push(`/mehsul/${oldSlug} ${target} 301`, `/mehsul/${oldSlug}/ ${target} 301`);
    }
  }
  const nextSiteByKey = new Map(activeSitePages(siteSections).map((page) => [page.key, page.slug]));
  for (const page of activeSitePages(previous.siteSections || {})) {
    const newSlug = nextSiteByKey.get(page.key);
    if (newSlug && page.slug !== newSlug) {
      lines.push(`/${page.slug} /${newSlug} 301`, `/${page.slug}/ /${newSlug} 301`);
    }
  }

  return `${[...new Set(lines)].join("\n")}\n`;
}

export function generateProductPageFiles(products = [], siteSections = {}, cms = {}, content = {}) {
  const active = activeProductsWithSlugs(products);
  const files = new Map();

  for (const { product, slug } of active) {
    files.set(productPageFilePath(slug), generateProductPageHtml(product, slug, active, siteSections, cms, content[product.id] || {}));
  }

  return files;
}

export function generateInfoPageFiles(siteSections = {}, ui = {}, cms = {}) {
  const files = new Map();

  for (const page of activeSitePages(siteSections)) {
    const effectivePage = page.key === "elaqe"
      ? {
          ...page,
          section: {
            ...page.section,
            whatsappNumber: cms.site?.phoneDisplay || cms.site?.whatsappNumber || page.section.whatsappNumber
          }
        }
      : page;
    files.set(page.slug, generateInfoPageHtml(effectivePage, siteSections, ui, cms));
  }

  return files;
}

function renderCatalogCards(active) {
  return active.map(({ product, slug }, index) => {
    const prices = (Array.isArray(product.plans) ? product.plans : [])
      .map((plan) => Number(plan.price))
      .filter((price) => Number.isFinite(price) && price > 0);
    const shownPrice = product.id === "tiktok_jeton"
      ? `10.00 ${cleanText(product.currency)}`
      : prices.length ? `${Math.min(...prices).toFixed(2)} ${cleanText(product.currency)}` : "—";
    return catalogCard.render({...product,image:rootRelativeUrl(product.image)},index,productCanonicalPath(slug),publicProductTitle(product.title),product.id==='tiktok_jeton'?10:prices.length?Math.min(...prices):null,shownPrice);
  }).join("");
}

export function patchHomeCatalog(source,products,categories=[]) {
  const active=activeProductsWithSlugs(products);
  const best=active.filter(({product})=>product.bestSeller===true);
  const quick=homeShortcuts.select(active,({product})=>product);
  const shortcuts=quick.map(({product,slug})=>{
    const item=homeShortcuts.presentation(product),title=escapeHtml(item.title),image=escapeHtml(item.logo);
    return `<a class="home-quick-link" data-quick-product="${escapeAttribute(product.id)}" data-quick-brand="${item.brand}" href="${productCanonicalPath(slug)}"><span class="home-quick-logo" aria-hidden="true"><img src="${image}" loading="lazy" decoding="async" alt="" role="presentation"></span><span class="home-quick-label">${title}</span></a>`;
  }).join('');
  return source
    .replace(/(<nav class="home-quick-links" id="homeQuickLinks" aria-label="Tez keçidlər")(?: hidden)?>([\s\S]*?)<\/nav>/,(_,tag)=>tag+(quick.length?'':' hidden')+'>'
      + shortcuts+'</nav>')
    .replace(/(<div class="grid" id="grid" aria-live="polite")[^>]*>[\s\S]*?(?=<\/div>\s*<\/main>)/,(_,tag)=>tag+' aria-busy="true" data-home-static="1">'+homeSections.render(active.map(item=>item.product),categories,(product)=>renderCatalogCards(active.filter(item=>item.product.id===product.id)))
      + '<div class="home-catalog-status" data-home-catalog-status><span role="status">Məhsullar yüklənir…</span><button type="button" hidden>Yenidən cəhd et</button></div>');
}

export function catalogCategoryLinks(products=[],categoryConfig=[]){
  const config=new Map(categoryConfig.map(category=>[category.key,category]));
  const labels={film:'Film və serial',video:'Video və VPN',meeting:'Onlayn görüş',musiqi:'Musiqi',ai:'Süni intellekt',dizayn:'Dizayn','epinby-games':'Oyun məhsulları','sosial-media':'Sosial media'};
  const keys=new Set([
    ...products.filter(product=>product.active!==false&&product.hidden!==true).map(product=>product.category),
    ...categoryConfig.filter(category=>category.active!==false&&category.seoSlug).map(category=>category.key)
  ]);
  return [...keys].filter(key=>key&&config.get(key)?.active!==false).map(key=>{
    const category=config.get(key);
    return {key,name:category?.name||labels[key]||key,icon:category?.icon,
      href:category?.seoSlug?'/kateqoriya/'+category.seoSlug:'/mehsul?category='+encodeURIComponent(key)};
  });
}

export function generateProductListingPageFiles(products = [], siteSections = {}, cms = {}, categoryConfig = []) {
  const active = activeProductsWithSlugs(products);
  const canonical = `${SITE_URL}/mehsul`;
  let cards = renderCatalogCards(active);
  const entries=catalogCategoryLinks(products,categoryConfig);
  for(const {key} of entries){
    const first=active.find(({product})=>product.category===key)?.product;if(!first)continue;
    cards=cards.replace(`data-product-id="${escapeAttribute(first.id)}"`,`id="category-${seoSlug(key)}" data-product-id="${escapeAttribute(first.id)}"`);
  }
  const categoryLinks='<nav aria-label="Məhsul kateqoriyaları" style="display:flex;flex-wrap:wrap;gap:8px;margin:16px 0">'+entries.map(({key,name,href})=>`<a href="${escapeAttribute(href)}" data-catalog-category="${escapeAttribute(key)}" style="padding:8px">${escapeHtml(name)}</a>`).join('')+'</nav>';
  const structuredData = safeJson({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: "Premium rəqəmsal məhsullar | Mirpanel",
        url: canonical,
        mainEntity: {
          "@type": "ItemList",
          itemListElement: active.map(({ product, slug }, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: publicProductTitle(product.title),
            url: `${SITE_URL}${productCanonicalPath(slug)}`
          }))
        }
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana səhifə", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: "Məhsullar", item: canonical }
        ]
      }
    ]
  });
  const html = `<!DOCTYPE html>
<html lang="az"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"><title>Premium rəqəmsal məhsullar | Mirpanel</title><meta name="description" content="Mirpanel-də bütün aktiv premium rəqəmsal məhsulların planlarını və cari qiymətlərini bir siyahıda nəzərdən keçirin."><meta name="robots" content="index, follow"><link rel="canonical" href="${canonical}"><meta property="og:type" content="website"><meta property="og:title" content="Premium rəqəmsal məhsullar | Mirpanel"><meta property="og:description" content="Mirpanel-də bütün aktiv premium rəqəmsal məhsulların planlarını və cari qiymətlərini bir siyahıda nəzərdən keçirin."><meta property="og:url" content="${canonical}"><meta property="og:image" content="${SITE_URL}/assets/logo.png"><link rel="stylesheet" href="/style.css?v=20260805-shared-header-1"><link rel="stylesheet" href="/product-page.css?v=v3a-4029d0fb12ef3313"><link rel="stylesheet" href="/site-header.css?v=20260902-controls-removed-1"><link rel="stylesheet" href="/splash.css?v=20260903-1"><link rel="icon" href="/assets/logo.png"><script type="application/ld+json">${structuredData}</script></head>
<body class="product-page-document">${renderSplashMarkup()}${renderSharedHeader(siteSections, "products")}<main class="wrap" role="main"><nav class="product-page-breadcrumb" aria-label="Breadcrumb"><a href="/">Ana səhifə</a><span aria-hidden="true">›</span><span aria-current="page">Məhsullar</span></nav><h1>Premium rəqəmsal məhsullar</h1><div class="grid" aria-live="polite">${cards}</div></main><footer class="product-page-footer">${renderCmsFooter(cms)}</footer><script src="/site-header.js?v=v3a-4029d0fb12ef3313"></script></body></html>`;
  const files = new Map([["mehsul.page", applyCmsBrandAndNav(html.replace('</h1>','</h1>'+categoryLinks).replace('class="grid"','class="grid catalog-grid"').replace('</head>','<link rel="stylesheet" href="/catalog-card.css?v=v3a-4029d0fb12ef3313"></head>').replace('</body>', '<script type="application/json" id="catalogCartProducts">'+safeJson(active.map(({product})=>product))+'</script><script src="/catalog-card.js?v=v3a-4029d0fb12ef3313"></script><script src="/catalog-listing.js?v=selected-stock-20261202"></script><script src="/display-labels.js?v=20261021"></script></body>'), cms, "products")]]);
  for(const category of categoryConfig.filter(c=>c.active!==false&&c.seoSlug)) {
    const members=active.filter(({product})=>product.category===category.key);
    const url=SITE_URL+'/kateqoriya/'+category.seoSlug,title=category.seoTitle||category.name+' | MirPanel',description=category.seoDescription||category.name+' kateqoriyasının yayımlanmış məhsulları.';
    const schema={'@context':'https://schema.org','@graph':[{'@type':'CollectionPage',name:category.name,url,description,mainEntity:{'@type':'ItemList',itemListElement:members.map(({product,slug},i)=>({'@type':'ListItem',position:i+1,name:product.title,url:SITE_URL+productCanonicalPath(slug)}))}},{'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Ana səhifə',item:SITE_URL+'/'},{'@type':'ListItem',position:2,name:category.name,item:url}]}]};
    const document=`<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeAttribute(description)}"><meta name="robots" content="${members.length?'index':'noindex'}, follow"><link rel="canonical" href="${url}"><meta property="og:title" content="${escapeAttribute(title)}"><meta property="og:description" content="${escapeAttribute(description)}"><meta property="og:url" content="${url}"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/site-header.css"><link rel="stylesheet" href="/product-page.css?v=v3a-4029d0fb12ef3313"><link rel="stylesheet" href="/catalog-card.css?v=v3a-4029d0fb12ef3313"><script type="application/ld+json">${safeJson(schema)}</script></head><body class="product-page-document">${renderSharedHeader(siteSections,'products')}<main class="wrap"><nav aria-label="Breadcrumb"><a href="/mehsul">Məhsullar</a> › ${escapeHtml(category.name)}</nav><h1>${escapeHtml(category.name)}</h1><p>${escapeHtml(description)}</p>${members.length?'<div class="grid catalog-grid">'+renderCatalogCards(members)+'</div>':'<p>Hazırda yayımlanmış məhsul yoxdur.</p>'}</main><footer class="product-page-footer">${renderCmsFooter(cms)}</footer><script src="/site-header.js?v=v3a-4029d0fb12ef3313"></script></body></html>`;
    files.set('kateqoriya/'+category.seoSlug+'.page',document);
  }
  return files;
}

export function generateProductPageHtml(product, slug, activeProducts, siteSections = {}, cms = {}, content = {}) {
  if(product.id==='mirpanel-token')return `<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Mirpanel Token</title><meta name="description" content="Mirpanel Token alın. 1 token = 0,02 ₼. 50–5000 token arasında istənilən tam sayı seçin."><link rel="canonical" href="https://mirpanel.com/mehsul/mirpanel-token"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/site-header.css"><link rel="stylesheet" href="/community-assets/token.css?v=token-cart-1"></head><body>${renderSharedHeader(siteSections,'products')}<main class="token-page" id="tokenApp"><div class="token-cover"><img src="/assets/tokens/mirpanel-token.webp" alt="Mirpanel Token — qızılı M hərfli jeton" width="1400" height="788"></div><section class="token-purchase"><h1>Mirpanel Token</h1><div id="tokenPurchase"></div></section></main><footer class="product-page-footer token-footer">${renderCmsFooter(cms)}</footer><script type="module" src="/community-assets/token-ui.js?v=token-cart-1"></script><script defer src="/cart-store.js?v=v3a-4029d0fb12ef3313"></script><script src="/site-header.js?v=v3a-4029d0fb12ef3313" defer></script></body></html>`;

  const canonical = `${SITE_URL}${productCanonicalPath(slug)}`;
  const title = cleanText(product.seoTitle) || `${cleanText(product.title)} | Mirpanel`;
  const displayTitle = publicProductTitle(product.title);
  const h1 = publicProductTitle(product.seoH1 || product.title);
  const description =
    cleanText(product.seoDescription) ||
    cleanText(product.desc) ||
    `${cleanText(product.title)} üçün mövcud planları və qiymətləri Mirpanel-də yoxlayın.`;
  const imageUrl = absoluteUrl(product.image);
  const socialTitle = cleanText(product.seoOgTitle) || cleanText(product.title);
  const socialDescription = cleanText(product.seoOgDescription) || cleanText(product.desc) || description;
  const socialImageUrl = versionedSocialImageUrl(product.seoOgImage || product.image);
  const socialImageType = imageMimeType(product.seoOgImage || product.image);
  const socialImageAlt = cleanText(product.imageAlt) || cleanText(product.title);
  const imageSrc = rootRelativeUrl(product.image);
  const availability = productAvailability(product);
  const currencyCode = schemaCurrency(product.currency);
  const sellerName = cleanText(cms.site?.brandName) || "Mirpanel";
  const offers = productOffers(product, canonical, availability, currencyCode, sellerName);
  const similar = similarProducts(product, activeProducts);
  const usageText =
    cleanText(product.confirmationModal?.description) ||
    cleanText(product.orderConfirmation?.description) ||
    cleanText(product.note);
  const aboutText = cleanText(product.seoContent) || cleanText(product.desc);
  const selectedPlan = Math.max(0, (product.plans || []).findIndex(plan => plan.active !== false));
  const planMarkup = renderPlanRows(product, selectedPlan);
  const similarMarkup = renderSimilar(product.id === 'capcut' ? similar.slice(0,8) : similar, product.id === 'capcut');
  const structuredData = safeJson({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${canonical}#product`,
        url: canonical,
        name: displayTitle,
        description,
        image: [imageUrl],
        sku: String(product.id || ""),
        offers
      },
      organizationSchema(),
      {
        "@type": "BreadcrumbList",
        "@id": `${canonical}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Ana səhifə",
            item: `${SITE_URL}/`
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Məhsullar",
            item: `${SITE_URL}/mehsul`
          },
          {
            "@type": "ListItem",
            position: 3,
            name: displayTitle,
            item: canonical
          }
        ]
      }
    ]
  });

  const html = `<!DOCTYPE html>
<html lang="az">
<head>
  <meta charset="UTF-8">
  <base href="/">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeAttribute(description)}">
  <meta name="robots" content="${product.seoIndex===false?'noindex, follow':'index, follow, max-image-preview:large'}">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="product">
  <meta property="og:title" content="${escapeAttribute(socialTitle)}">
  <meta property="og:description" content="${escapeAttribute(socialDescription)}">
  <meta property="og:image" content="${escapeAttribute(socialImageUrl)}">
  <meta property="og:image:secure_url" content="${escapeAttribute(socialImageUrl)}">
  <meta property="og:image:type" content="${socialImageType}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escapeAttribute(socialImageAlt)}">
  <meta property="og:url" content="${canonical}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeAttribute(socialTitle)}">
  <meta name="twitter:description" content="${escapeAttribute(socialDescription)}">
  <meta name="twitter:image" content="${escapeAttribute(socialImageUrl)}">
  <meta name="twitter:image:alt" content="${escapeAttribute(socialImageAlt)}">
  <meta name="theme-color" content="#070707">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Poppins:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css?v=20260804-mobile-nav-2">
  <link rel="stylesheet" href="/premium-compact-glow.css?v=20260804-mobile-layout-1">
  <link rel="stylesheet" href="/stock-display-fix.css?v=selected-stock-20261202">
  <link rel="stylesheet" href="/mobile-detail-unified.css?v=20260705-premium-layout-1">
  <link rel="stylesheet" href="/product-page.css?v=v3a-4029d0fb12ef3313">
  <link rel="stylesheet" href="/payment-flow.css?v=checkout-cancel-proxy-20261026-1">
  <link rel="stylesheet" href="/site-header.css?v=20260902-controls-removed-1">
  <link rel="stylesheet" href="/splash.css?v=20260903-1">
  <link rel="icon" href="/assets/logo.png">
  <script type="application/ld+json">${structuredData}</script>
</head>
<body class="product-page-document" data-product-id="${escapeAttribute(product.id)}" data-product-slug="${escapeAttribute(slug)}">
  ${renderSplashMarkup()}
  ${renderSharedHeader(siteSections, "products")}

  <main id="productPageView" class="product-page-root detail-v2${product.epinbyGroup?' epinby-game-page':''}" data-plan-shell="stable">
    <nav class="product-page-breadcrumb" aria-label="Breadcrumb">
      <a href="/">Ana səhifə</a><span aria-hidden="true">›</span>
      <a href="/mehsul">Məhsullar</a><span aria-hidden="true">›</span>
      <span aria-current="page">${escapeHtml(displayTitle)}</span>
    </nav>
    <div class="product-page-layout">
      <article class="product-page-card">
        <div class="product-page-card-grid">
          <div class="product-page-media">
            <img class="product-page-media-backdrop" src="${escapeAttribute(imageSrc)}" alt="" aria-hidden="true" decoding="async">
            <img id="pp-main-img" src="${escapeAttribute(imageSrc)}" alt="${escapeAttribute(product.imageAlt||displayTitle+' — MirPanel məhsul şəkli')}" width="1200" height="1200" fetchpriority="high" decoding="async">
          </div>

          <div class="product-page-info">
            <div class="product-detail-heading">
              <h1 id="pp-main-title" class="product-page-title">${escapeHtml(compactProductTitle(product,h1))}</h1>
              <span class="product-page-status" hidden></span>
            </div>
            ${renderPlatformSelector(product,activeProducts)}
            <div class="product-page-delivery" hidden>
              <strong>${escapeHtml(deliveryText(product))}</strong>
            </div>

            <h2 class="product-page-section-title">${product.epinbyGroup?'Paket seçin':'Müddət seçin'}</h2>
            <div id="pp-plans-container" class="pp-plans-container" role="radiogroup" data-server-plans>${planMarkup}</div>
          </div>
        </div>

        <div class="product-page-actions">
          ${productActionsHTML}
        </div>
      </article>

      <aside class="product-page-similar" aria-label="Oxşar məhsullar">
        <h2 class="product-page-similar-heading">Oxşar məhsullar</h2>
        <div id="pp-similar-list" class="product-page-similar-list">${similarMarkup}</div>
        <a class="product-page-similar-more" href="/mehsul">Daha çox məhsul</a>
      </aside>
    </div>

    <section class="product-page-content" id="product-about">
      <div class="product-page-tabs" role="tablist" aria-label="Məhsul məlumatı">
        <button id="product-tab-about" class="product-page-tab is-active" type="button" role="tab" aria-selected="true" aria-controls="product-panel-about" tabindex="0" data-product-tab="about">Məhsul haqqında</button>
        <button id="product-tab-rules" class="product-page-tab" type="button" role="tab" aria-selected="false" aria-controls="product-panel-rules" tabindex="-1" data-product-tab="rules">İstifadə qaydaları</button>
      </div>
      <div class="product-page-content-card">
        <article id="product-panel-about" class="product-page-panel" role="tabpanel" aria-labelledby="product-tab-about" tabindex="0" data-product-panel="about">
          <h2>${escapeHtml(displayTitle)} haqqında</h2>
          ${product.desc && product.desc !== aboutText ? `<p>${escapeHtml(product.desc)}</p>` : ""}
          <p>${escapeHtml(aboutText || `${product.title} üçün mövcud planları və qiymətləri bu səhifədə görə bilərsiniz.`)}</p>
          ${renderPurchaseGuidance(product)}
        </article>
        <article id="product-panel-rules" class="product-page-panel" role="tabpanel" aria-labelledby="product-tab-rules" tabindex="0" data-product-panel="rules" hidden>
          <h2>İstifadə qaydaları</h2>
          <p>${escapeHtml(usageText || product.note || product.desc || "")}</p>
        </article>
      </div>
    </section>

    ${renderProductFaq(product)}

    <section class="pp-bottom-section" hidden aria-hidden="true">
      <div id="pp-tabs-container"></div>
      <div id="pp-content-box"></div>
    </section>
  </main>

  <footer class="product-page-footer">©️ 2026 Mirpanel • Bütün hüquqlar qorunur</footer>

  <div class="modal" id="modal" aria-hidden="true">
    <div class="modalCard" role="dialog" aria-modal="true" style="max-width:500px">
      <button class="close" id="closeModal" type="button">Bağla ✕</button>
      <div class="mTop">
        <img src="${escapeAttribute(imageSrc)}" alt="${escapeAttribute(displayTitle)}" id="mImg" class="mImg">
        <div class="mTxt">
          <div class="mTitle" id="mTitle">${escapeHtml(displayTitle)}</div>
          <div class="mDesc" id="mDesc">${escapeHtml(product.desc || "")}</div>
        </div>
      </div>
      <div id="mInfoBox" class="mInfoBox"></div>
      <div class="mPlansTitle">Plan seçin</div>
      <div class="mPlans" id="mPlans"></div>
      <div class="mForm" id="mForm" style="margin-top:25px"></div>
      <div class="mBottom">
        <div class="mInfo" id="mInfo"></div>
        <div class="mSmall">Sifariş məlumatlarını yoxlayın və saytda ödənişə davam edin.</div>
      </div>
    </div>
  </div>

  <script src="/display-labels.js?v=20261021"></script>
  <script src="/app.js?v=image-alt-20261117-${createHash('sha256').update(JSON.stringify(activeProducts)).digest('hex').slice(0,16)}"></script>
  <script src="/payment-flow.js?v=order-delivery-20261108"></script>
  <script src="/order-confirmation.js?v=v3a-4029d0fb12ef3313"></script>
  <script src="/stock-display-fix.js?v=availability-20261203"></script>
  <script src="/product-page.js?v=v3a-4029d0fb12ef3313"></script>
  <script src="/site-header.js?v=v3a-4029d0fb12ef3313"></script>
</body>
</html>
`.replace(/[ \t]+$/gm, "");
  // Emit the final structure before any client script or inventory reply runs.
  const initial = html.replace(/(<div class="product-page-media">[\s\S]*?<\/div>)/, `<div class="product-detail-left">$1<p class="product-detail-sales" hidden></p><ul class="product-detail-trust">${renderPlanTrust(product)}</ul></div>`)
    .replace('<h2 class="product-page-section-title">', `<section class="product-detail-summary" aria-live="polite">${renderPlanSummary(product,selectedPlan)}</section>${renderProductDescription(product)}<h2 class="product-page-section-title">`)
    .replace(/(\s*<\/div>\s*<\/div>)\s*(<div class="product-page-actions">[\s\S]*?<\/div>)/, '$2$1');
  return stableProductActionsHTML(applyCmsToProductHtml(initial, product, cms, content));
}

function generateInfoPageHtml(page, siteSections, ui, cms = {}) {
  const fallbackMetadata = infoPageMetadata[page.key];
  const metadata = page.key === "sertler" ? {
    title: plainMetadataText(page.section.seoTitle) || fallbackMetadata.title,
    description: plainMetadataText(page.section.seoDescription) || fallbackMetadata.description,
    h1: cleanText(page.section.title) || fallbackMetadata.h1
  } : fallbackMetadata;
  const canonical = `${SITE_URL}/${page.slug}`;
  const content = renderInfoPageContent(page.key, page.section, siteSections, ui);
  const structuredData = safeJson({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Ana səhifə",
        item: `${SITE_URL}/`
      },
      {
        "@type": "ListItem",
        position: 2,
        name: metadata.h1,
        item: canonical
      }
    ]
  });

  const html = `<!DOCTYPE html>
<html lang="az">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>${escapeHtml(metadata.title)}</title>
  <meta name="description" content="${escapeAttribute(metadata.description)}">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escapeAttribute(metadata.title)}">
  <meta property="og:description" content="${escapeAttribute(metadata.description)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:image" content="${SITE_URL}/assets/logo.png">
  <meta name="theme-color" content="#070707">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Poppins:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css?v=20260804-mobile-nav-2">
  <link rel="stylesheet" href="/product-page.css?v=v3a-4029d0fb12ef3313">
  <link rel="stylesheet" href="/site-header.css?v=20260902-controls-removed-1">
  <link rel="stylesheet" href="/splash.css?v=20260903-1">
  <link rel="stylesheet" href="/info-page.css?v=${page.key === "haqqimizda" ? "20260731-about-2" : page.key === "sertler" ? "20260731-terms-2" : "20260728-1"}">
  <link rel="icon" href="/assets/logo.png">
  <script type="application/ld+json">${structuredData}</script>
</head>
<body class="product-page-document info-page-document${page.key === "haqqimizda" ? " info-page-document--about" : page.key === "sertler" ? " info-page-document--terms" : ""}">
   ${renderSplashMarkup()}
   ${renderSharedHeader(siteSections, page.key)}

  <main class="info-page-root">
    <nav class="info-page-breadcrumb" aria-label="Səhifə yolu">
      <a href="/">Ana səhifə</a><span aria-hidden="true">/</span><span>${escapeHtml(metadata.h1)}</span>
    </nav>
    <article class="info-page-card${page.key === "haqqimizda" ? " info-page-card--about" : page.key === "sertler" ? " info-page-card--terms" : ""}">
      <p class="info-page-kicker">${escapeHtml(page.key === "haqqimizda" ? (cleanText(page.section.kicker) || "Haqqımızda") : page.key === "sertler" ? "Şərtlər" : "MIRPANEL")}</p>
      <h1>${escapeHtml(metadata.h1)}</h1>
      ${content}
    </article>
  </main>

  <footer class="product-page-footer">${escapeHtml(fixMojibake(ui.footRights) || "©️ 2026 Mirpanel • Bütün hüquqlar qorunur")}</footer>
  <script src="/site-header.js?v=v3a-4029d0fb12ef3313"></script>
</body>
</html>
`.replace(/[ \t]+$/gm, "");
  return applyCmsToInfoHtml(html, page, cms, ui);
}

function safeRichTextUrl(value) {
  const source = String(value || "").trim();
  if (/^(?:\/(?!\/)|#)/.test(source)) return source;
  try {
    const parsed = new URL(source);
    return /^(?:https?:)$/.test(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
}

function richTextHtmlToMarkdown(value) {
  return String(value || "")
    .replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => `[${label}](${href})`)
    .replace(/<(?:strong|b)>/gi, "**").replace(/<\/(?:strong|b)>/gi, "**")
    .replace(/<(?:em|i)>/gi, "*").replace(/<\/(?:em|i)>/gi, "*")
    .replace(/<h[1-4][^>]*>/gi, "\n## ").replace(/<\/h[1-4]>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ").replace(/<\/li>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n")
    .replace(/<(?:p|ul|ol)[^>]*>/gi, "\n")
    .replace(/<\/(?:ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
}

function renderRichInline(value) {
  const links = [];
  let source = String(value || "").replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const safeHref = safeRichTextUrl(href);
    if (!safeHref) return label;
    const token = `RICH_LINK_${links.length}_TOKEN`;
    links.push(`<a href="${escapeAttribute(safeHref)}">${escapeHtml(label)}</a>`);
    return token;
  });
  source = escapeHtml(source)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  links.forEach((link, index) => { source = source.replace(`RICH_LINK_${index}_TOKEN`, link); });
  return source;
}

function renderSafeRichText(value) {
  const source = richTextHtmlToMarkdown(value).replace(/\r/g, "").trim();
  if (!source) return "";
  const output = [];
  let paragraph = [];
  let list = [];
  const flushParagraph = () => {
    const text = paragraph.join(" ").trim();
    if (text) output.push(`<p>${renderRichInline(text)}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) output.push(`<ul>${list.map((item) => `<li>${renderRichInline(item)}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const rawLine of source.split("\n")) {
    const line = rawLine.trim();
    if (!line) { flushParagraph(); flushList(); continue; }
    const heading = line.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      flushParagraph(); flushList();
      const text = heading[1].trim();
      if (text) output.push(`<h2>${renderRichInline(text)}</h2>`);
      continue;
    }
    const listItem = line.match(/^(?:[-*+]\s+|\d+[.)]\s+)(.+)$/);
    if (listItem) { flushParagraph(); list.push(listItem[1].trim()); continue; }
    flushList();
    paragraph.push(line);
  }
  flushParagraph(); flushList();
  return output.join("");
}

function renderAboutRichText(value) {
  return renderSafeRichText(value).replace(/<h2>([\s\S]*?)<\/h2>/g, "<p><strong>$1</strong></p>");
}

function termsAnchorId(value) {
  return `sertler-${String(value || "").replace(/\.+$/, "").replace(/\./g, "-")}`;
}

export function renderTermsMarkdown(value) {
  const source = richTextHtmlToMarkdown(value).replace(/\r/g, "").trim();
  if (!source) return "";

  const output = [];
  const toc = [];
  let paragraph = [];
  let list = [];
  const flushParagraph = () => {
    const text = paragraph.join(" ").trim();
    if (text) output.push(`<p>${renderRichInline(text)}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) output.push(`<ul>${list.map((item) => `<li>${renderRichInline(item)}</li>`).join("")}</ul>`);
    list = [];
  };

  for (const rawLine of source.split("\n")) {
    const line = rawLine.trim();
    if (!line) { flushParagraph(); flushList(); continue; }
    if (/^#\s+MIRPANEL\.COM\s+[–-]\s+İSTİFADƏÇİ QAYDALARI VƏ ŞƏRTLƏRİ\s*$/i.test(line)) {
      flushParagraph(); flushList();
      continue;
    }
    const mainHeading = line.match(/^#\s+(\d+)\.\s+(.+)$/);
    if (mainHeading) {
      flushParagraph(); flushList();
      const id = termsAnchorId(mainHeading[1]);
      const headingText = `${mainHeading[1]}. ${mainHeading[2].trim()}`;
      toc.push({ id, text: headingText });
      output.push(`<h2 id="${id}">${renderRichInline(headingText)}</h2>`);
      continue;
    }
    const subHeading = line.match(/^##\s+(\d+\.\d+)\.?\s+(.+)$/);
    if (subHeading) {
      flushParagraph(); flushList();
      const headingText = `${subHeading[1]}. ${subHeading[2].trim()}`;
      output.push(`<h3 id="${termsAnchorId(subHeading[1])}">${renderRichInline(headingText)}</h3>`);
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      flushParagraph(); flushList();
      const text = heading[1].trim();
      if (text) output.push(`<h2 class="terms-warning-heading">${renderRichInline(text)}</h2>`);
      continue;
    }
    const listItem = line.match(/^(?:[-*+]\s+)(.+)$/);
    if (listItem) { flushParagraph(); list.push(listItem[1].trim()); continue; }
    flushList();
    paragraph.push(line);
  }
  flushParagraph(); flushList();

  const tocHtml = toc.length
    ? `<nav class="terms-toc" aria-label="Mündəricat"><details open><summary>Mündəricat</summary><ol>${toc.map((item) => `<li><a href="#${item.id}">${renderRichInline(item.text)}</a></li>`).join("")}</ol></details></nav>`
    : "";
  return `${tocHtml}<div class="info-page-copy terms-page-copy" id="terms-top">${output.join("")}</div><a class="terms-back-top" href="#terms-top">Yuxarı qayıt</a>`;
}

function renderInfoPageContent(key, section, siteSections, ui) {
  if (key === "haqqimizda") {
    const body = fixMojibake(section.body || section.text);
    const paragraphs = (Array.isArray(section.blocks) ? section.blocks : [])
      .slice()
      .sort((a, b) => Number(a.order) - Number(b.order))
      .map((block) => renderAboutRichText(fixMojibake(block.text)))
      .filter(Boolean)
      .join("");
    return `<div class="info-page-copy about-page-copy">${paragraphs || renderAboutRichText(body)}</div>`;
  }

  if (key === "elaqe") {
    const number = fixMojibake(section.whatsappNumber);
    const contactText = fixMojibake(section.body || section.text);
    const supportText = fixMojibake(section.workHours);
    const whatsappHref = whatsappHrefFromNumber(number);
    return `<div class="info-page-copy">
        ${contactText ? `<p>${escapeHtml(contactText)}</p>` : ""}
        ${supportText ? `<p>${escapeHtml(supportText)}</p>` : ""}
        ${number ? `<p class="info-page-contact"><strong>WhatsApp:</strong> <a href="${escapeAttribute(whatsappHref)}">${escapeHtml(number)}</a></p>` : ""}
      </div>
      <div class="info-page-actions">
        <a href="/">Ana səhifə</a>
        ${number ? `<a class="is-primary" href="${escapeAttribute(whatsappHref)}">${escapeHtml(fixMojibake(section.buttonText) || "WhatsApp ilə yaz")}</a>` : ""}
      </div>`;
  }

  if (key === "sertler" && cleanText(section.body)) {
    return renderTermsMarkdown(fixMojibake(section.body));
  }

  const items = (Array.isArray(section.items) ? section.items : [])
    .map(fixMojibake)
    .filter(Boolean);
  const groups = [
    ["Ümumi qaydalar", items[0] ? [items[0]] : []],
    ["Sifariş prosesi", [fixMojibake(ui.bannerText), fixMojibake(ui.heroHint)].filter(Boolean)],
    ["Hesabdan istifadə", items[1] ? [items[1]] : []],
    ["Müştərinin məsuliyyəti", items[2] ? [items[2]] : []],
    ["Dəstək və əlaqə", items[3] ? [items[3]] : []]
  ].filter(([, paragraphs]) => paragraphs.length);
  return `<div class="info-page-sections">${groups.map(([heading, paragraphs]) =>
    `<section><h2>${escapeHtml(heading)}</h2>${paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join("")}</section>`
  ).join("")}</div>
    <div class="info-page-actions">
      <a href="/">Ana səhifə</a>
      <a href="/mehsul">Məhsullara bax</a>
      ${siteSections?.elaqe?.enabled === false ? "" : `<a class="is-primary" href="/${seoSlug(siteSections?.elaqe?.slug || defaultSitePageSlugs.elaqe)}">Əlaqə</a>`}
    </div>`;
}

function cmsIcon(name) {
  const icons = {
    home: `<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10.5V20h13v-9.5"/>`,
    products: `<path d="m4 7 8-4 8 4-8 4-8-4Z"/><path d="m4 7 8 4 8-4v10l-8 4-8-4V7Z"/>`,
    search: `<circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/>`,
    info: `<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>`,
    contact: `<path d="M6.5 3.5h3l1.5 4-2 1.5a15 15 0 0 0 6 6l1.5-2 4 1.5v3a3 3 0 0 1-3 3C9.8 20.5 3.5 14.2 3.5 6.5a3 3 0 0 1 3-3Z"/>`,
    terms: `<path d="M7 3.5h10a2 2 0 0 1 2 2v15l-7-3-7 3v-15a2 2 0 0 1 2-2Z"/>`,
    whatsapp: `<path d="M20 11.5a8 8 0 0 1-12 7L4 20l1.5-4A8 8 0 1 1 20 11.5Z"/>`,
    image: `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/>`,
    shield: `<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z"/>`,
    link: `<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1-1"/>`
  };
  return icons[name] || icons.link;
}

function renderCmsNav(cms = {}, currentKey = null) {
  const items = Array.isArray(cms.navigation) ? cms.navigation : [];
  return items
    .filter((item) => item.enabled !== false && item.showHeader !== false && cleanText(item.label) && cleanText(item.url))
    .sort((a, b) => Number(a.order) - Number(b.order))
    .map((item) => {
      const url = canonicalSiteUrl(item.url);
      const external = /^https?:\/\//i.test(url);
      const newTab = item.newTab === true;
      const currentUrl = currentKey === "home"
        ? "/"
        : currentKey === "products"
          ? "/mehsul"
          : currentKey
            ? `/${defaultSitePageSlugs[currentKey] || currentKey}`
            : "";
      const isCurrent = Boolean(currentUrl) && url === currentUrl;
      const headerKey = url === "/" ? "home" : url === "/mehsul" ? "products" : url === "/haqqimizda" ? "about" : url === "/sertler" ? "terms" : url === "/elaqe" ? "contact" : "";
      return `<a href="${escapeAttribute(url)}"${headerKey ? ` data-header-key="${headerKey}"` : ""}${isCurrent ? ` aria-current="page"` : ""}${newTab ? ` target="_blank" rel="noopener noreferrer"` : ""}><svg aria-hidden="true" viewBox="0 0 24 24">${cmsIcon(item.icon)}</svg><span>${escapeHtml(item.label)}</span></a>`;
    })
    .join("");
}

function renderCmsFooter(cms = {}, ui = {}) {
  const footer = cms.footer || {};
  const year = Number(footer.year) || new Date().getUTCFullYear();
  const brand = cleanText(footer.brandName || cms.site?.brandName) || "Mirpanel";
  const rights = cleanText(footer.copyrightText) || fixMojibake(ui.footRights) || "Bütün hüquqlar qorunur";
  const unifiedLinks = Array.isArray(cms.navigation) && cms.navigation.some((item) => item.showFooter !== undefined)
    ? cms.navigation.filter((item) => item.showFooter === true)
    : (Array.isArray(footer.links) ? footer.links : []);
  const links = unifiedLinks
    .filter((item) => item.enabled !== false && item.label && item.url)
    .sort((a, b) => Number(a.order) - Number(b.order))
    .map((item) => `<a href="${escapeAttribute(canonicalSiteUrl(item.url))}"${item.newTab ? ` target="_blank" rel="noopener noreferrer"` : ""}>${escapeHtml(item.label)}</a>`)
    .join(" · ");
  return `<span>© ${year} ${escapeHtml(brand)} · ${escapeHtml(rights)}${links ? ` · ${links}` : ""}</span><p>MirPanel — Azərbaycanda rəqəmsal hesablar, abunəliklər və oyun paketləri. <a href="tel:${siteIdentity.phone}">${siteIdentity.displayPhone}</a> · ${siteIdentity.hours}. <a href="${siteIdentity.whatsapp}">WhatsApp dəstəyi</a> · <a href="/sertler">Xidmət şərtləri</a>.</p>`;
}

function applyCmsBrandAndNav(html, cms, currentKey = null) {
  const brand = cleanText(cms.site?.brandName) || "Mirpanel";
  const logo = rootRelativeUrl(cms.site?.logo || "assets/logo.png");
  const navigation = renderCmsNav(cms, currentKey);
  let next = html
    .replace(/(<a class="product-page-brand"[^>]*>[\s\S]*?<img )src="[^"]*" alt="[^"]*"/, `$1src="${escapeAttribute(logo)}" alt="${escapeAttribute(brand)}"`)
    .replace(/<span>MIRPANEL<\/span>/, `<span>${escapeHtml(brand.toUpperCase())}</span>`);
  if (navigation) {
    next = next.replace(/(<nav class="product-page-nav[^"]*"[^>]*>)[\s\S]*?(<\/nav>)/g, `$1${navigation}$2`);
  }
  return withSiteIdentity(next);
}

function applyCmsToProductHtml(html, product, cms = {}, content = {}) {
  const texts = cms.commonTexts || {};
  const brand = cleanText(cms.site?.brandName) || "Mirpanel";
  const availability = productAvailability(product);
  const availabilityText = cleanText(product.availabilityText) ||
    (availability.inStock===true ? cleanText(texts.available) : availability.inStock===false ? cleanText(texts.outOfStock):'') ||
    availability.label;
  const about = cleanText(content.aboutHtml || product.longDescription || product.seoContent || product.desc);
  const rules = cleanText(content.rulesHtml || product.usageRules || product.note || product.desc);
  let next = applyCmsBrandAndNav(html, cms, "products")
    .replace(/<meta name="robots" content="index, follow">/, `<meta name="robots" content="${product.seoIndex === false ? "noindex, follow" : "index, follow"}">`)
    .replace(/"brand":\{"@type":"Brand","name":"Mirpanel"\}/, `"brand":{"@type":"Brand","name":${safeJson(brand)}}`)
    .replace(/(<img id="pp-main-img"[^>]* alt=")[^"]*(")/, `$1${escapeAttribute(product.imageAlt || product.title)}$2`)
    .replace(/(<span class="product-page-availability-badge[^"]*">)[\s\S]*?(<\/span>)/, `$1${escapeHtml(availabilityText)}$2`)
    .replace(/(<span class="product-page-status[^"]*">)[\s\S]*?(<\/span>)/, `$1${escapeHtml(availabilityText)}$2`)
    .replace(/(<div class="product-page-delivery"(?: hidden)?>\s*<strong>)[\s\S]*?(<\/strong>)/, `$1${escapeHtml(deliveryText(product))}$2`)
    .replace(/(<h2 class="product-page-section-title">)[\s\S]*?(<\/h2>)/, `$1${escapeHtml(product.epinbyGroup?'Paket seçin':texts.selectDuration || "Müddət seçin")}$2`)
    .replace(/(<a class="product-page-action is-about"[^>]*>)[\s\S]*?(<\/a>)/, `$1${escapeHtml(texts.productAbout || "Məhsul haqqında")}$2`)
    .replace(/(<button class="product-page-action is-order"[^>]*>)[\s\S]*?(<\/button>)/, '$1İndi al$2')
    .replace(/(<h2 class="product-page-similar-heading">)[\s\S]*?(<\/h2>)/, `$1${escapeHtml(texts.relatedProducts || "Oxşar məhsullar")}$2`)
    .replace(/(<a class="product-page-similar-more"[^>]*>)[\s\S]*?(<\/a>)/, `$1${escapeHtml(texts.moreProducts || "Daha çox məhsul")}$2`)
    .replace(/<footer class="product-page-footer">[\s\S]*?<\/footer>/, `<footer class="product-page-footer">${renderCmsFooter(cms)}</footer>`);
  if (about) {
    next = next.replace(/(<article\b(?=[^>]*class="product-page-panel")(?=[^>]*data-product-panel="about")[^>]*>)[\s\S]*?(<\/article>)/, `$1<h2>${escapeHtml(publicProductTitle(product.title))} ${escapeHtml(texts.productAbout || "haqqında")}</h2>${about}${renderPurchaseGuidance(product)}$2`);
  }
  if (rules) {
    next = next.replace(/(<article\b(?=[^>]*class="product-page-panel")(?=[^>]*data-product-panel="rules")[^>]*>)[\s\S]*?(<\/article>)/, `$1<h2>${escapeHtml(texts.usageRules || "İstifadə qaydaları")}</h2>${rules}$2`);
  }
  return next;
}

function applyCmsToInfoHtml(html, page, cms = {}, ui = {}) {
  const section = page.section || {};
  const fallback = infoPageMetadata[page.key];
  const title = plainMetadataText(section.seoTitle) || fallback.title;
  const description = plainMetadataText(section.seoDescription) || fallback.description;
  const h1 = cleanText(section.title) || fallback.h1;
  const buttonText = cleanText(section.buttonText);
  const buttonUrl = pageLinkUrl(section.buttonUrl);
  const blocks = (Array.isArray(section.blocks) ? section.blocks : [])
    .sort((a, b) => Number(a.order) - Number(b.order))
    .map((block) => `<section><h2>${escapeHtml(block.title)}</h2>${block.image ? `<img src="${escapeAttribute(rootRelativeUrl(block.image))}" alt="${escapeAttribute(block.title)}">` : ""}<div>${cleanText(block.text)}</div></section>`)
    .join("");
  let next = applyCmsBrandAndNav(html, cms, page.key)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escapeAttribute(description)}">`)
    .replace(/<meta name="robots" content="index, follow">/, `<meta name="robots" content="${section.index === false ? "noindex, follow" : "index, follow"}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${escapeAttribute(plainMetadataText(section.ogTitle) || title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${escapeAttribute(plainMetadataText(section.ogDescription) || description)}">`)
    .replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${escapeAttribute(absoluteUrl(section.ogImage || cms.seo?.home?.ogImage || "assets/logo.png"))}">`)
    .replace(/(<article class="info-page-card(?: info-page-card--(?:about|terms))?">[\s\S]*?<h1>)[\s\S]*?(<\/h1>)/, `$1${escapeHtml(h1)}$2`)
    .replace(/<footer class="product-page-footer">[\s\S]*?<\/footer>/, `<footer class="product-page-footer">${renderCmsFooter(cms, ui)}</footer>`);
  if (buttonText && buttonUrl) {
    next = next.replace(/(<div class="info-page-actions">[\s\S]*?)(<\/div>)/, `$1<a class="is-primary" href="${escapeAttribute(buttonUrl)}">${escapeHtml(buttonText)}</a>$2`);
  }
  if (page.key !== "haqqimizda" && blocks) next = next.replace(/(<\/article>\s*<\/main>)/, `<div class="info-page-sections">${blocks}</div>$1`);
  return withSiteIdentity(next);
}

function renderSiteNav(siteSections = {}, currentKey = null) {
  const links = [
    ["home", "/", "Ana səhifə", `<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10.5V20h13v-9.5"/><path d="M9.5 20v-6h5v6"/>`],
    ["products", "/mehsul", "Məhsullar", `<path d="m4 7 8-4 8 4-8 4-8-4Z"/><path d="m4 7 8 4 8-4v10l-8 4-8-4V7Z"/><path d="M12 11v10"/>`]
  ];
  const labels = { haqqimizda: "Haqqımızda", sertler: "Şərtlər", elaqe: "Əlaqə" };
  const icons = {
    haqqimizda: `<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.5h.01"/>`,
    sertler: `<path d="M7 3.5h10a2 2 0 0 1 2 2v15l-7-3-7 3v-15a2 2 0 0 1 2-2Z"/><path d="M9 8h6M9 12h6"/>`,
    elaqe: `<path d="M6.5 3.5h3l1.5 4-2 1.5a15 15 0 0 0 6 6l1.5-2 4 1.5v3a3 3 0 0 1-3 3C9.8 20.5 3.5 14.2 3.5 6.5a3 3 0 0 1 3-3Z"/>`
  };

  for (const { key, slug } of activeSitePages(siteSections)) {
    links.push([key, `/${slug}`, labels[key], icons[key]]);
  }

  return links.map(([key, href, label, icon]) =>
    `<a href="${href}" data-header-key="${key === "haqqimizda" ? "about" : key === "sertler" ? "terms" : key === "elaqe" ? "contact" : key}"${currentKey && key === currentKey ? ` aria-current="page"` : ""}><svg aria-hidden="true" viewBox="0 0 24 24">${icon}</svg><span>${label}</span></a>`
  ).join("");
}

export function generateNetflixConfirmationPageFiles(siteSections = {}, cms = {}) {
  const canonical = `${SITE_URL}/netflix_tesdiq`;
  const html = `<!DOCTYPE html>
<html lang="az">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>Netflix Təsdiqi | Mirpanel</title>
  <meta name="robots" content="noindex, nofollow, noarchive">
  <link rel="canonical" href="${canonical}">
  <meta name="theme-color" content="#070707">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Poppins:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css?v=20260804-mobile-nav-2">
  <link rel="stylesheet" href="/product-page.css?v=v3a-4029d0fb12ef3313">
  <link rel="stylesheet" href="/site-header.css?v=20260902-controls-removed-1">
  <link rel="stylesheet" href="/splash.css?v=20260903-1">
  <link rel="stylesheet" href="/netflix-confirmation.css?v=20260901-1">
  <link rel="icon" href="/assets/logo.png">
</head>
<body class="product-page-document netflix-confirmation-document">
  ${renderSplashMarkup()}
  ${renderSharedHeader(siteSections, "netflix_confirmation")}
  <main class="netflix-confirmation-root" role="main">
    <section class="netflix-confirmation-card" aria-labelledby="netflixConfirmationTitle">
      <h1 id="netflixConfirmationTitle">Netflix Təsdiqi</h1>
      <p>Sizə verilmiş Gmail ünvanını daxil edin.</p>
      <form id="netflixConfirmationForm" novalidate>
        <input id="netflixConfirmationEmail" name="email" type="email" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Gmail ünvanı" placeholder="Gmail ünvanı" required>
        <button type="submit">Təsdiqi al</button>
      </form>
      <p id="netflixConfirmationStatus" class="netflix-confirmation-status" role="status" aria-live="polite" hidden></p>
    </section>
  </main>
  <script src="/site-header.js?v=v3a-4029d0fb12ef3313"></script>
  <script src="/netflix-confirmation.js?v=20260901-1"></script>
</body>
</html>`;
  return new Map([["netflix_tesdiq/index.html", applyCmsBrandAndNav(html, cms, "netflix_confirmation")]]);
}

function renderSharedHeader(siteSections = {}, currentKey = null) {
  const navigation = renderSiteNav(siteSections, currentKey);
  return `<header class="product-page-header site-header" id="mainHeader">
    <div class="product-page-header-inner site-header-inner">
      <a class="product-page-brand site-header-brand" href="/" aria-label="Mirpanel ana səhifə">
        <img src="/assets/logo.png" alt="Mirpanel">
        <span>MIRPANEL</span>
      </a>
      <nav class="product-page-nav site-header-nav" aria-label="Əsas menyu">${navigation}</nav>
      <div class="site-header-tools">
        <form class="site-header-search" role="search" data-site-header-search>
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
          <input type="search" name="search" autocomplete="off" placeholder="Məhsul axtar..." aria-label="Məhsul axtar">
        </form>
        <button class="site-header-menu-button" type="button" aria-label="Menyunu aç" aria-expanded="false">
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </div>
    </div>
    <div class="site-header-overlay" aria-hidden="true"></div>
    <aside class="site-header-drawer" aria-hidden="true" aria-label="Mobil menyu">
      <div class="site-header-drawer-top"><strong>Menyu</strong><button type="button" class="site-header-menu-close" aria-label="Menyunu bağla">×</button></div>
      <form class="site-header-search site-header-search-mobile" role="search" data-site-header-search>
        <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input type="search" name="search" autocomplete="off" placeholder="Məhsul axtar..." aria-label="Məhsul axtar">
      </form>
      <nav class="product-page-nav site-header-drawer-nav" aria-label="Mobil əsas menyu">${navigation}</nav>
    </aside>
  </header>`;
}

export function patchHomeHeader(source, siteSections = {}, cms = {}) {
  const header = applyCmsBrandAndNav(renderSharedHeader(siteSections, "home"), cms, "home");
  let next = String(source || "").replace(/<header class="(?:top|product-page-header site-header)" id="mainHeader">[\s\S]*?<\/header>/, header);
  if (!next.includes("site-header.css")) {
    next = next.replace(/(<link rel="stylesheet" href="[^"]*style\.css[^>]*>)/, `$1\n  <link rel="stylesheet" href="/site-header.css?v=20260902-controls-removed-1">`);
  }
  if (!next.includes("site-header.js")) {
    next = next.replace(/<\/body>/, `  <script src="/site-header.js?v=v3a-4029d0fb12ef3313"></script>\n</body>`);
  }
  next = next
    .replace(/site-header\.css\?v=[^"']+/g, "site-header.css?v=20260902-controls-removed-1")
    .replace(/site-header\.js\?v=[^"']+/g, "site-header.js?v=v3a-4029d0fb12ef3313")
    .replace(/order-confirmation\.js\?v=[^"']+/g, "order-confirmation.js?v=v3a-4029d0fb12ef3313");
  next = next.replace(/stock-display-fix\.js\?v=[^"']+/g, "stock-display-fix.js?v=availability-20261203");
  return next;
}

function whatsappHrefFromNumber(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `994${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

function fixMojibake(value) {
  const replacements = {
    "Д±": "ı",
    "Д°": "İ",
    "Гј": "ü",
    "Гњ": "Ü",
    "Й™": "ə",
    "ЖЏ": "Ə",
    "Еџ": "ş",
    "Ећ": "Ş",
    "Г§": "ç",
    "Г‡": "Ç",
    "Г¶": "ö",
    "Г–": "Ö",
    "Дџ": "ğ",
    "Дћ": "Ğ"
  };
  return Object.entries(replacements).reduce(
    (text, [broken, correct]) => text.split(broken).join(correct),
    cleanText(value)
  );
}

function renderPlatformSelector(product,entries){
  if(!gtaPlatform(product.id))return '';
  const icons={ps5:platformIconPaths.playstation,xbox:platformIconPaths.xbox};
  const choices=gtaPlatforms.map(platform=>{
    const target=entries.find(({product:p})=>p.id===platform.id);if(!target)return '';
    const label=`<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="${icons[platform.icon]}"/></svg><span>${platform.label}</span>`;
    return platform.id===product.id?`<button type="button" class="product-platform-choice is-current" data-platform-id="${platform.id}" aria-pressed="true" aria-current="page">${label}</button>`:`<a class="product-platform-choice" data-platform-id="${platform.id}" href="${escapeAttribute(productCanonicalPath(target.slug))}" data-native-navigation>${label}</a>`;
  }).join('');
  return `<section class="product-platform-selector" aria-label="Platforma"><h2>Platforma</h2><nav aria-label="GTA 6 platforması">${choices}</nav></section>`;
}

function similarProducts(product, activeProducts) {
  const platformRelated=gtaRelated(product,activeProducts);if(platformRelated)return platformRelated;
  const sameCategory = activeProducts.filter(
    ({ product: item }) => item.id !== product.id && item.category === product.category
  );
  const others = activeProducts.filter(
    ({ product: item }) =>
      item.id !== product.id &&
      item.category !== product.category &&
      !sameCategory.some(({ product: same }) => same.id === item.id)
  );
  return [...sameCategory, ...others].slice(0, 10);
}

function renderSimilar(similar, compact = false) {
  return similar.map(({ product, slug }) => {
    const price = minimumPrice(product);
    const priceText = price > 0
      ? `${price.toFixed(2)} ${cleanText(product.currency)}`
      : "Stokda yoxdur";
    const title = publicProductTitle(product.title);
    const metrics = compact ? planMetrics((product.plans || []).find(plan => Number(plan.price) === price) || {}) : null;
    return `<a class="product-page-similar-card" href="${escapeAttribute(productCanonicalPath(slug))}" aria-label="${escapeAttribute(`${title} — ${priceText}`)}" title="${escapeAttribute(title)}">
      <img src="${escapeAttribute(rootRelativeUrl(product.image))}" class="product-page-similar-image" alt="${escapeAttribute(product.imageAlt || product.title)}" width="320" height="320" loading="lazy" decoding="async">${compact && metrics.discount > 0 ? `\n      <span class="capcut-similar-discount">-${metrics.discount}%</span>` : ''}
      <div class="product-page-similar-title" title="${escapeAttribute(title)}">${escapeHtml(title)}</div>
      ${product.category ? `<div class="product-page-similar-category">${escapeHtml(product.category)}</div>` : ""}
      <div class="product-page-similar-price">${escapeHtml(priceText)}</div>
    </a>`;
  }).join("");
}

function productOffers(product, canonical, availability, priceCurrency, sellerName) {
  return (product.plans || [])
    .filter(plan=>plan.active!==false&&Number.isFinite(Number(plan.price))&&Number(plan.price)>0)
    .map((plan,index) => ({
      "@type": "Offer",
      "@id": canonical+'#offer-'+encodeURIComponent(plan.id??index),
      name:planName(plan),
      url: canonical,
      price: Number(plan.price).toFixed(2),
      priceCurrency,
      availability: availability.schema,
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization","@id":SITE_URL+"/#organization", name: "MirPanel", url: SITE_URL }
    }));
}

function renderProductFaq(product) {
  const title = cleanText(product.title);
  const copy=productSeoCopy(product);
  const plans = (product.plans || [])
    .filter((plan) => plan.active!==false&&Number(plan.price)>0)
    .map((plan) => `${planName(plan)} — ${Number(plan.price).toFixed(2)} ${cleanText(product.currency) || "AZN"}`);
  const planText = plans.length ? plans.join(", ") : "Hazırda sifariş üçün açıq plan yoxdur.";
  return `<section class="product-page-faq" aria-labelledby="product-faq-title">
    <h2 id="product-faq-title">Tez-tez verilən suallar</h2>
    <details><summary>Azərbaycanda ${escapeHtml(copy.name)} necə alınır?</summary><p>${escapeHtml(copy.intro)} MirPanel-də bu səhifədən paketi seçin, AZN qiymətini və sifariş şərtlərini yoxlayın. ${escapeHtml(copy.usage)}</p></details>
    <details><summary>${escapeHtml(title)} üçün hansı planlar mövcuddur?</summary><p>${escapeHtml(planText)}</p></details>
    <details><summary>${escapeHtml(copy.question)}</summary><p>${escapeHtml(copy.answer)}</p></details>
    <details><summary>${escapeHtml(title)} sifarişi necə verilir?</summary><p>Paketi seçib “İndi al” düyməsinə toxunun. Sifariş formasındakı məlumatları və yekun qiyməti yoxlayın, sonra mövcud ödəniş üsulu ilə davam edin. Qiymət və stok ödənişdən əvvəl serverdə yoxlanılır.</p></details>
    <details><summary>Təhvil məlumatları və dəstək haradadır?</summary><p>Ödəniş və təhvil ayrı mərhələlərdir. Sifarişin vəziyyətini, təhvil verilmiş məlumatları və mövcud təlimatı <a href="/profil?tab=sifarislerim">Sifarişlərim</a> bölməsindən açın. Bu səhifədə “İstifadə qaydaları”nı oxuyun. Problem varsa sifariş nömrəsi ilə <a href="/elaqe">dəstəyə yazın</a>; açıq mesajda şifrənizi paylaşmayın.</p></details>
  </section>`;
}

function renderPurchaseGuidance(product){
 const copy=productSeoCopy(product);
 const plans=(product.plans||[]).filter(p=>p.active!==false&&Number(p.price)>0);
 const warranties=product.id==='netflix'?[['Netflix Şəxsi','Zəmanət: minimum 27 gün (hesablar 27–30 gün işləyir)']]:plans.map(p=>[planName(p),planMetrics(p).warranty]).filter(([,w])=>w);
  const fields=[...new Set([...(product.formFields||[]),...plans.flatMap(p=>p.supplier?.fields||p.formFields||[])].filter(f=>f.enabled!==false&&f.active!==false).map(f=>cleanText(f.label)).filter(Boolean))];
 return `<h3>Giriş və təhvil qaydası</h3><p>${escapeHtml(copy.usage)}</p>
 <p>${fields.length?'Sifariş formasındakı məlumat sahələri: '+escapeHtml(fields.join(', '))+'.':'Əlavə məlumat tələb olunarsa seçilən paketin sifariş formasında göstərilir.'} Şəxsi giriş məlumatlarını yalnız sifariş formasında daxil edin, açıq qrup söhbətində paylaşmayın.</p>
 <p>Ödənişin təsdiqi ilə təhvilin tamamlanması ayrı mərhələlərdir. Təqdimatın vəziyyətini <a href="/profil?tab=sifarislerim">Sifarişlərim</a> bölməsindən izləyin. Məhsula aid Təlimat təhvil məlumatları ilə birlikdə açılır.</p>
 <h3>Paket zəmanəti və istifadə şərtləri</h3>
 ${warranties.length?`<ul>${warranties.map(([p,w])=>`<li>${escapeHtml(p)}: ${escapeHtml(w)}</li>`).join('')}</ul>`:'<p>Bu məhsulun paketlərində ayrıca zəmanət müddəti göstərilməyib. Ödənişdən əvvəl operatorla dəqiqləşdirin; əlavə zəmanət vədi verilmir.</p>'}
 <p>Ümumi <a href="/sertler">sifariş və istifadə şərtlərini</a> oxuyun. Sualınız varsa <a href="/elaqe">MirPanel ilə əlaqə saxlayın</a>. MirPanel bu xidmətlərin rəsmi saytı deyil; rəsmi tərəfdaşlıq iddiası edilmir.</p>
 <h3>Alış addımları</h3><ol><li>Bu səhifədə ${plans.some(p=>planMetrics(p).months)?'paket və müddəti':'paketi'} seçin.</li><li>“İndi al” düyməsi ilə tələb olunan məlumatları və hesab uyğunluğunu yoxlayın.</li><li>Yekun AZN qiymətini təsdiqləyərək saytda ödənişi tamamlayın.</li><li>Təhvil vəziyyətini və giriş təlimatını Sifarişlərimdən açın.</li></ol>
 <p><a href="/mehsul#category-${seoSlug(product.category)}">Bu kateqoriyadakı məhsullara baxın</a> · <a href="/mehsul">Bütün məhsullar</a>.</p>`;
}

function productAvailability(product) {
  const rawStock = product.stock ?? product.stockCount ?? product.stockQuantity;
  const hasPurchasablePlan = (product.plans || []).some((plan) => plan.active!==false&&Number(plan.price) > 0);
  const exhausted =
    (product.stockEnabled === true &&
      rawStock !== null &&
      rawStock !== "" &&
      rawStock !== undefined &&
      Number(rawStock) <= 0) ||
    product.soldOut === true ||
    product.flow === "out_of_stock" ||
    !hasPurchasablePlan;
  return exhausted
    ? { inStock: false, label: "Stokda yoxdur", schema: "https://schema.org/OutOfStock" }
    : { inStock: null, label: "Stok yoxlanılır", schema: undefined };
}

function minimumPrice(product) {
  const values = (product.plans || [])
    .filter(plan=>plan.active!==false)
    .map((plan) => Number(plan.price))
    .filter((price) => Number.isFinite(price) && price > 0);
  return values.length ? Math.min(...values) : 0;
}

function schemaCurrency(value) {
  const currency = cleanText(value).toUpperCase();
  if (currency === "₼" || currency === "AZN") return "AZN";
  if (currency === "$" || currency === "USD") return "USD";
  if (currency === "€" || currency === "EUR") return "EUR";
  return currency || "AZN";
}

function rootRelativeUrl(value) {
  const source = cleanText(value).replace(/^https?:\/\/mirpanel\.com/i, "");
  if(/^https:\/\//i.test(source)){try{const url=new URL(source);if(!url.username&&!url.password)return url.href;}catch{}}
  return source.startsWith("/") ? source : `/${source}`;
}

function pageLinkUrl(value) {
  const source = cleanText(value);
  if (!source) return "";
  return /^https?:\/\//i.test(source) ? source : canonicalSiteUrl(rootRelativeUrl(source));
}

function canonicalSiteUrl(value) {
  const source = cleanText(value);
  if (source === "/" + "#products-section") return "/mehsul";
  if (/^\/(?:mehsul|haqqimizda|sertler|elaqe)\/$/.test(source)) return source.slice(0, -1);
  return source;
}

function absoluteUrl(value) {
  try {
    return new URL(rootRelativeUrl(value), SITE_URL).href;
  } catch {
    return `${SITE_URL}/assets/logo.png`;
  }
}

function versionedSocialImageUrl(value) {
  const source = cleanText(value) || "assets/logo.png";
  const url = new URL(absoluteUrl(source));
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  url.searchParams.set("social", (hash >>> 0).toString(36));
  return url.href;
}

function imageMimeType(value) {
  const pathname = cleanText(value).split(/[?#]/, 1)[0].toLowerCase();
  if (/\.jpe?g$/.test(pathname)) return "image/jpeg";
  if (/\.webp$/.test(pathname)) return "image/webp";
  return "image/png";
}

function cleanText(value) {
  return String(value ?? "").trim();
}

function publicProductTitle(value) {
  return normalizeDisplayLabel(cleanText(value).replace(/\s+almaq\s*$/i, "").trim());
}

function plainMetadataText(value) {
  return fixMojibake(value)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~|`)/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  })[character]);
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

function escapeXml(value) {
  return escapeHtml(value);
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

// /llms.txt: short factual summary for AI answer engines, regenerated on publish so prices stay current.
export function generateLlmsTxt(products = [], categories = []) {
  const names = new Map((categories || []).map(c => [c.key, cleanText(c.name)]));
  const fmt = n => n.toFixed(2).replace(/\.00$/, "");
  const groups = new Map();
  for (const { product, slug } of activeProductsWithSlugs(products)) {
    if (product.seoIndex === false || product.id === "mirpanel-token") continue;
    const prices = (product.plans || []).filter(p => p.active !== false && Number(p.price) > 0).map(p => Number(p.price));
    if (!prices.length) continue;
    const min = Math.min(...prices), max = Math.max(...prices);
    const out = product.soldOut === true || product.flow === "out_of_stock";
    const line = `- [${publicProductTitle(product.title)}](${SITE_URL}${productCanonicalPath(slug)}): ${min === max ? fmt(min) : fmt(min) + "–" + fmt(max)} AZN${out ? " (hazırda stokda yoxdur / currently out of stock)" : ""}`;
    const key = product.category || "other";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  }
  const sections = [...groups].map(([key, lines]) => `### ${names.get(key) || key}\n${lines.join("\n")}`).join("\n\n");
  return `# MirPanel

> MirPanel (mirpanel.com) — Azərbaycanda rəqəmsal abunəliklər, oyun balans kodları və süni intellekt xidmətləri satan onlayn mağaza. Qiymətlər Azərbaycan manatı (AZN) ilə göstərilir.
> MirPanel is an online store in Azerbaijan selling digital subscriptions, game top-up codes and AI service plans. Prices are in Azerbaijani manat (AZN).

MirPanel bu xidmətlərin rəsmi saytı və ya rəsmi tərəfdaşı deyil. / MirPanel is not the official site or an official partner of these services.

## Ödəniş / Payment
- Bank kartı (Visa / Mastercard) ilə onlayn ödəniş / Online payment by bank card (Visa / Mastercard)
- MirPanel balansı (hesabda əvvəlcədən artırılır) / MirPanel account balance (topped up in advance)

## Təhvil / Delivery
- Hazır stoku olan məhsullar ödənişdən sonra avtomatik təhvil verilir; digərləri operator tərəfindən iş saatlarında hazırlanır. Müddət məhsuldan asılıdır və sifarişin vəziyyəti "Sifarişlərim" bölməsində izlənilir.
- Products with ready stock are delivered automatically after payment; others are prepared by an operator during working hours. Timing depends on the product; order status is shown under "Sifarişlərim" (My orders).

## Dəstək / Support
- WhatsApp: ${"+994 51 524 35 45"} (${"https://wa.me/994515243545"})
- İş saatları / Hours: hər gün 11:00–01:00, Bakı vaxtı / daily 11:00–01:00 Baku time
- Dil / Language: Azərbaycan dili

## Məhsullar və qiymət aralıqları / Products and price ranges (AZN)
${sections}

## Əsas səhifələr / Key pages
- [Ana səhifə / Home](${SITE_URL}/)
- [Bütün məhsullar / All products](${SITE_URL}/mehsul)
- [Haqqımızda / About](${SITE_URL}/haqqimizda)
- [Şərtlər / Terms](${SITE_URL}/sertler)
- [Əlaqə / Contact](${SITE_URL}/elaqe)
- [Sitemap](${SITE_URL}/sitemap.xml)
`;
}
