import {orderResponseTimes} from './team/order-info-state.mjs';
import {createPanelServices,ensurePanel} from './panel-services.mjs';
import {createDeployStartup,installDeployShutdown,startupUnavailable} from './deploy-startup.mjs';
import {recordWidgetIssue} from './epoint-widget-diagnostics.mjs';
import {readOrderFeeFacts} from './payment-fees.mjs';
import {reportOrderRows} from './order-report-rows.mjs';
import {adminSessionUnavailable} from './admin-session-unavailable.mjs';
import {createRuntimeCatalog,editorCatalogDisplay,gitBlob} from './runtime-catalog.mjs';
import {createCatalogStorage} from './runtime-catalog-storage.mjs';
import crypto from "node:crypto";
import {createHomeFeatured} from "./home-featured.mjs";
import {deploymentRuntime} from './deployment-runtime.mjs';
import {staffHTML,staffRequest} from './community/staff-readonly.mjs';
import {boundedReadFetch} from './bounded-read-fetch.mjs';
import {egressStats,measureSupabaseFetch} from './egress-stats.mjs';
const deployment=deploymentRuntime();
if(deployment.standby)globalThis.fetch=deployment.readOnlyFetch(globalThis.fetch);
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { extractAdminState, mergeAdminPayload, normalizeAdminPayload, patchAppSource, validateProductUrls } from "./core.mjs";
import {decodeGithubFile} from './github-file.mjs';
import {createApiIntegrations} from './api-integrations.mjs';
import {createPaymentSecurity} from './payment-security.mjs';
import {backfillEpointIdentifiers} from './epoint-identifiers-backfill.mjs';
import {captureEpointIdentifiers,ensureEpointIdentifiers} from './epoint-identifiers.mjs';
import {verifyEpointResult} from './epoint-result.mjs';
import {walletMethodAllowedForUserAgent,WALLET_DEVICE_ERROR} from './community/public/wallet-device-detect.js';
import {epointMethods,epointPurchaseMethods,startEpointCheckout,readEpointCheckout,readAppleCheckout,readEpointPayment,leaveEpointPayment,epointLimits,resolveEpointReturn} from './epoint-checkout.mjs';
import {epointWallets} from './epoint-api.mjs';
import {previewOwner,startGooglePreview,readGooglePreview,googlePreviewHTML,googlePreviewRef} from './epoint-preview.mjs';
import {acceptEpointResult,reconcileEpoint,startEpointReconciliation} from './epoint-reconcile.mjs';
import {startEpointPurchaseWorker,ensureEpointPurchases} from './epoint-purchase.mjs';
import {ensureEpointResults} from './epoint-result.mjs';
import {readCatalogCosts,readEpinbyOrderCosts} from './epinby-finance.mjs';
import {createEpinbyPackageCosts} from './epinby-package-costs.mjs';
import {startSheetCustomerIdSync} from './community/netflix-sheet-customer-id.mjs';
import {ensureSheetLease} from './community/netflix-sheet-lease.mjs';
import {adminOrderPage, buildAdminListIndexes} from './community/admin-order-page.mjs';
import {startNetflixSheetWorker} from './community/netflix-sheet-worker-start.mjs';
import { createPaymentSystem } from "./payment-api.mjs";
import { createNetflixConfirmationEndpoint } from "./netflix-confirmation-endpoint.mjs";
import { createConfirmationGate } from "./netflix-verification-policy.mjs";
import { createNetflixAccountRepository } from "./netflix-account-repository.mjs";
import { createNetflixRequestGuard } from "./netflix-request-guard.mjs";
import { createStoriesRepository } from "./stories-repository.mjs";
import { createHomepageBannersRepository } from "./homepage-banners-repository.mjs";
import { createProductSalesRepository } from './product-sales-repository.mjs';
import {completedCheckpointTotal} from './community/completed-checkpoint.mjs';
import { createEmployeeSystem } from './employee-api.mjs';
import {createTeamStore} from './team/team-store.mjs';
import {createSellerBalance} from './team/seller-balance.mjs';
import {createTeamHttp} from './team/team-http.mjs';
import {adminScheduledRenewals} from './community/scheduled-renewals.mjs';
import {createSellerFinance} from './team/seller-finance.mjs';
import {registryTable,renewRegistryManually,registryStockHistoryPreview,applyRegistryStockHistory,registryDecemberFix,applyRegistryDecemberFix} from './community/netflix-registry.mjs';
import {createTeamV2} from './team/team-v2.mjs';
import {createOrderMailTransport} from './community/order-mail-transport.mjs';
import {sellerStockChanged} from './community/seller-stock-events.mjs';
import {createTeamSettings} from './team/team-settings.mjs';
import {createTeamIdentity} from './team/team-identity.mjs';
import {createTeamNotifyWorker} from './team/team-notify-worker.mjs';
import {editorIntent,rebaseEditorContent,editorPreviewSnapshot} from './editor-rebase.mjs';
import {createAdminPush} from './admin-push.mjs';
import {createServicePayments} from './service-payments.mjs';
import {createAdminSessions,ADMIN_IDLE_MS} from './admin-sessions.mjs';
import {createOwnerCommunity} from './community/service.mjs';
import {createStorefrontView} from './storefront-view.mjs';
import {createCustomerManagement} from './customer-management.mjs';
import {createCustomerView,previewMutationBlocked} from './customer-view.mjs';
const ownerCommunity=createOwnerCommunity(process.env,{onPanelPush:(id,at)=>adminPush.wakeSupport(id,at),inventory:()=>paymentSystem.store.inventorySnapshot(),sellerSupplierStock:()=>paymentSystem.supplierStock,loadCheckoutCatalog,loadCatalog:async()=>extractAdminState((await getAppFile()).source),adminOrigin:process.env.RENDER_EXTERNAL_URL||'https://mirpanel-frankfurt.onrender.com',topupPreview:(path,mime)=>paymentSystem.store.receiptThumbnail(path,mime),shopAdmin:(pool,owner,b)=>paymentSystem.shop.admin(pool,owner,b)});
import {
  generateInfoPageFiles,
  generateProductListingPageFiles,
  generateProductPageFiles,
  generateRedirects as buildRedirects,
  generateSitemap as buildSitemap,
  generateLlmsTxt as buildLlmsTxt,
  patchHomeHeader,
  patchHomeCatalog,
  removedInfoPagePaths,
  removedProductPagePaths
} from "./product-pages.mjs";
import {publicationNews} from "./publication-news.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, "public");
loadEnv(path.join(root, ".env"));

const config = {
  deploymentStandby: deployment.standby,
  employeeEnabled: process.env.EMPLOYEE_PANEL_ENABLED === 'true',
  port: Number(process.env.PORT || 8787),
  repo: process.env.MIRPANEL_GITHUB_REPO || "mircavad09/mirpanel",
  branch: process.env.MIRPANEL_GITHUB_BRANCH || "main",
  token: process.env.MIRPANEL_GITHUB_TOKEN || "",
  username: process.env.ADMIN_USERNAME || "",
  password: process.env.ADMIN_PASSWORD || "",
  secureCookie: process.env.COOKIE_SECURE === "true",
  supabaseUrl: process.env.SUPABASE_URL || "",
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY || "",
  receiptsBucket: process.env.SUPABASE_RECEIPTS_BUCKET || "mirpanel-payment-receipts",
  storiesBucket: process.env.SUPABASE_STORIES_BUCKET || "mirpanel-stories",
  encryptionKey: process.env.PAYMENT_ENCRYPTION_KEY_B64 || "",
  tokenSecret: process.env.PAYMENT_TOKEN_SECRET_B64 || "",
  allowedOrigins: String(process.env.PAYMENT_ALLOWED_ORIGINS || "https://mirpanel.com,https://www.mirpanel.com")
    .split(",").map((item) => item.trim()).filter(Boolean),
  productCardPaymentsPaused: true,
  reservationMinutes: Math.max(1, Math.min(30, Number(process.env.PAYMENT_RESERVATION_MINUTES || 10))),
  maxReceiptBytes: Math.max(1, Math.min(5 * 1024 * 1024, Number(process.env.PAYMENT_RECEIPT_MAX_BYTES || 5 * 1024 * 1024))),
  receiptShapeEnabled: false, // Emergency upload-only policy; OCR is not a checkout gate.
  browserOrdersEnabled: process.env.BROWSER_ORDERS_ENABLED === 'true',
  receiptValidationRequested: false, // Broad schema-6 workflow superseded; not deployed.
  receiptOcrUrl: process.env.RECEIPT_OCR_URL || '',
  receiptOcrToken: process.env.RECEIPT_OCR_TOKEN || '',
  adminBaseUrl: process.env.RENDER_EXTERNAL_URL || "https://mirpanel-frankfurt.onrender.com",
  siteBaseUrl: process.env.MIRPANEL_SITE_URL || "https://mirpanel.com",
  notificationEmail: process.env.PAYMENT_NOTIFICATION_EMAIL || "",
  gmailClientId: process.env.GMAIL_CLIENT_ID || "",
  gmailClientSecret: process.env.GMAIL_CLIENT_SECRET || "",
  gmailRefreshToken: process.env.GMAIL_REFRESH_TOKEN || "",
  gmailSenderEmail: process.env.GMAIL_SENDER_EMAIL || "",
  gmailFromName: process.env.GMAIL_FROM_NAME || "Mirpanel",
  netflixVerificationEnabled: process.env.NETFLIX_VERIFICATION_ENABLED === "true"
};

const sessions = new Map();
// An expired sign-in never comes back, but its draft (megabytes of catalog) and pending pictures stayed here for ever.
const forgetExpiredSessions = () => {
  for (const [id, session] of sessions) if (session.expiresAt + sessionTtl < Date.now()) sessions.delete(id);
};
const editorWrites = new WeakSet();
const sessionTtl = ADMIN_IDLE_MS;
const maxProductImageSize = 5 * 1024 * 1024;
const productImageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const value = line.trim();
    if (!value || value.startsWith("#")) continue;
    const index = value.indexOf("=");
    if (index < 1) continue;
    const key = value.slice(0, index).trim();
    const content = value.slice(index + 1).trim().replace(/^[']|[']$/g, "").replace(/^[\"]|[\"]$/g, "");
    if (!process.env[key]) process.env[key] = content;
  }
}

function json(response, status, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    ...headers
  });
  response.end(JSON.stringify(body));
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function getCookies(request) {
  return Object.fromEntries(
    (request.headers.cookie || "")
      .split(";")
      .map((item) => item.trim().split("="))
      .filter(([key]) => key)
  );
}

function getSession(request) {
  return request.adminSession || null;
}

function sessionCookie(id, maxAge = sessionTtl / 1000) {
  return [
    `mirpanel_session=${id}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    maxAge===null?'':`Max-Age=${maxAge}`,
    config.secureCookie || config.adminBaseUrl.startsWith('https://') ? "Secure" : ""
  ].filter(Boolean).join("; ");
}

function sessionCookiePreference(sessionOnly){
  return ['mirpanel_session_only='+(sessionOnly?'1':''),'HttpOnly','SameSite=Strict','Path=/',sessionOnly?'':'Max-Age=0',
    config.secureCookie||config.adminBaseUrl.startsWith('https:')?'Secure':''].filter(Boolean).join('; ');
}

async function readRawBody(request, limit = 1_500_000) {
  let size = 0;
  const chunks = [];

  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error("Göndərilən məlumat çox böyükdür."), { status: 413 });
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}

async function readBody(request, limit = 1_500_000) {
  return JSON.parse((await readRawBody(request, limit)).toString("utf8") || "{}");
}

function safeUploadSlug(value) {
  return String(value || "product")
    .trim()
    .toLowerCase()
    .replaceAll("ə", "e")
    .replaceAll("ı", "i")
    .replaceAll("ö", "o")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ç", "c")
    .replaceAll("ğ", "g")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "product";
}

function extensionFromUpload(fileName, mimeType) {
  const rawName = String(fileName || "");
  if (!rawName || rawName.includes("..") || /[\\/]/.test(rawName)) return "";
  const fileExtension = path.extname(rawName).slice(1).toLowerCase();
  if (!["jpg", "jpeg", "png", "webp"].includes(fileExtension)) return "";

  const normalizedMime = String(mimeType || "").toLowerCase();
  if (productImageTypes.has(normalizedMime)) {
    const mimeExtension = productImageTypes.get(normalizedMime);
    const normalizedFileExtension = fileExtension === "jpeg" ? "jpg" : fileExtension;
    return normalizedFileExtension === mimeExtension ? mimeExtension : "";
  }

  return fileExtension === "jpeg" ? "jpg" : fileExtension;
}

function matchesImageSignature(buffer, extension) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (extension === "jpg") return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (extension === "png") {
    return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (extension === "webp") {
    return buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return false;
}

function gitBlobSha(buffer) {
  const content = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  return crypto
    .createHash("sha1")
    .update(Buffer.from(`blob ${content.length}\0`))
    .update(content)
    .digest("hex");
}

function validateGeneratedOutput(appSource, files) {
  new vm.Script(appSource, { filename: "app.js" });
  const residue = new RegExp([
    ["tokens", "truncated"].join(" "),
    ["Ran", "command"].join(" "),
    ["Stopped", "command"].join(" "),
    `^${["Exit", "code:"].join(" ")}`,
    `^${["Wall", "time:"].join(" ")}`,
    `^${"Out" + "put:"}`
  ].join("|"), "m");
  for (const [filePath, content] of files) {
    if (residue.test(String(content))) {
      throw new Error(`${filePath}: alət çıxışı qalığı aşkarlandı.`);
    }
    if (filePath.endsWith("/index.html")) {
      if (!/<title>[\s\S]+<\/title>/.test(content) || !/<h1\b/.test(content)) {
        throw new Error(`${filePath}: məcburi title və ya H1 yoxdur.`);
      }
    }
  }
}

function sameOrigin(request) {
  const origin = String(request.headers.origin || "");
  if (!origin) return true;
  try {
    return new URL(origin).host === String(request.headers.host || "");
  } catch {
    return false;
  }
}

let githubRetryAt=0,githubCircuitCode;
async function github(pathname, options = {}) {
  const {catalogRead,...fetchOptions}=options;
  if(Date.now()<githubRetryAt)throw Object.assign(Error('GitHub bağlantısı müvəqqəti əlçatan deyil. Admin sessiyası açıqdır.'),{status:502,code:githubCircuitCode,upstreamStatus:401});
  if (!config.token) throw new Error("MIRPANEL_GITHUB_TOKEN təyin edilməyib.");

  const response = await fetch(`https://api.github.com${pathname}`, {
    ...fetchOptions,
    cache: "no-store",
    signal: AbortSignal.timeout(!options.method || options.method === "GET" ? 15000 : 25000),
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${config.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "mirpanel-admin",
      ...(options.headers || {})
    }
  });
  if(catalogRead&&response.status===304)return {notModified:true};

  if (!/application\/json\b/i.test(response.headers.get("content-type") || "")) {
    throw Object.assign(new Error("GitHub məlumat xidməti düzgün cavab vermədi. Yenidən cəhd edin."), { status: 502 });
  }
  const payload = await response.json();

  if (!response.ok) {
    // Upstream credentials are not the browser's admin session.
    const accessError = response.status === 401 || response.status === 403;
    const error = new Error(accessError
      ? `Admin girişi uğurludur, lakin GitHub bağlantısına icazə verilmədi (GitHub ${response.status}). Render-də GitHub inteqrasiyasının giriş icazəsini yoxlayın. Sessiyanız bağlanmayıb.`
      : payload.message || `GitHub xətası: ${response.status}`);
    error.status = accessError || response.status >= 500 ? 502 : response.status;
    error.code = accessError ? "GITHUB_ACCESS_FAILED" : "GITHUB_UPSTREAM_ERROR";
    error.upstreamStatus=response.status;
    if(accessError){githubRetryAt=Date.now()+300000;githubCircuitCode=error.code;}
    throw error;
  }

  return catalogRead?{payload,etag:response.headers.get('etag')}:payload;
}

async function getRepoFile(filePath, ref = config.branch) {
  const file = await github(
    `/repos/${config.repo}/contents/${filePath}?ref=${encodeURIComponent(ref)}`
  );

  return decodeGithubFile(file,{github,repo:config.repo});
}

const bundledSource=fs.readFileSync(path.join(root,'../app.js'),'utf8');
const catalogStorage=createCatalogStorage(process.env);
let catalogEtag,catalogRemoteFile;
async function fetchCurrentCatalog(){const result=await github(`/repos/${config.repo}/contents/app.js?ref=${encodeURIComponent(config.branch)}`,{catalogRead:true,headers:catalogEtag?{'If-None-Match':catalogEtag}:{}});if(result.notModified&&catalogRemoteFile)return {...catalogRemoteFile};const file=await decodeGithubFile(result.payload,{github,repo:config.repo});extractAdminState(file.source);catalogEtag=result.etag;catalogRemoteFile=file;return {...catalogRemoteFile};}
const runtimeCatalog=createRuntimeCatalog({fetchCurrent:fetchCurrentCatalog,extract:extractAdminState,bootstrap:{source:bundledSource,sha:gitBlob(bundledSource)},persistence:catalogStorage});
await runtimeCatalog.start();
async function getAppFile(options) {return runtimeCatalog.read(options);}
async function loadCheckoutCatalog(){return extractAdminState((await getAppFile({fresh:true})).source);}

async function getEditorAppFile() {
  const parent = await getBranchHead();
  return getRepoFile("app.js", parent.commitSha);
}

function bumpAssetVersions(source, version) {
  return source
    .replace(/style\.css\?v=[^"]+/g, `style.css?v=${version}`)
    .replace(/site-header\.css\?v=[^"]+/g, `site-header.css?v=${version}`)
    .replace(/app\.js\?v=[^"]+/g, `app.js?v=${version}`)
    .replace(/payment-flow\.js\?v=[^"]+/g, `payment-flow.js?v=${version}`)
    .replace(/payment-flow\.css\?v=[^"]+/g, `payment-flow.css?v=${version}`);
}

function escapeHomeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function homeProductSlug(product = {}) {
  return seoSlug(product.seoSlug || product.title || product.id)
    .replace(/-almaq$/, "")
    .replace(/(^|-)hesab0(?=-|$)/g, "$1hesab");
}

function patchHomeStructuredData(source, cms = {}, products = []) {
  const site = cms.site || {};
  const seo = cms.seo?.home || {};
  const intro = cms.homepage?.seoIntro || {};
  const brand = String(site.brandName || "Mirpanel").trim() || "Mirpanel";
  const logoPath = String(site.logo || "assets/logo.png").replace(/^\/+/, "");
  const organization = {
    "@type": "Organization",
    "@id": "https://mirpanel.com/#organization",
    name: brand,
    url: "https://mirpanel.com/",
    logo: `https://mirpanel.com/${logoPath}`
  };
  organization.contactPoint = {
    "@type": "ContactPoint",
    contactType: "customer support",
    url: "https://mirpanel.com/elaqe",
    availableLanguage: "az"
  };
  const schema = {
    "@context": "https://schema.org",
    "@graph": [organization, {
      "@type": "WebSite",
      "@id": "https://mirpanel.com/#website",
      name: brand,
      url: "https://mirpanel.com/",
      publisher: { "@id": "https://mirpanel.com/#organization" },
      inLanguage: "az"
    }]
  };
  const jsonLd = JSON.stringify(schema).replace(/</g, "\\u003c");
  let next = source.replace(
    /(<script id="mirpanel-home-schema" type="application\/ld\+json">)[\s\S]*?(<\/script>)/,
    `$1\n  ${jsonLd}\n  $2`
  );

  const title = String(seo.title || "Premium rəqəmsal məhsullar Azərbaycanda | Mirpanel").trim();
  const description = String(seo.description || "Netflix, Spotify Premium, ChatGPT Plus, CapCut Pro və digər rəqəmsal məhsulların mövcud planlarını Mirpanel-də nəzərdən keçirin.").trim();
  const ogTitle = String(seo.ogTitle || title).trim();
  const ogDescription = String(seo.ogDescription || description).trim();
  next = next
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHomeHtml(title)}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?\s*>/i, `<meta name="description" content="${escapeHomeHtml(description)}" />`)
    .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?\s*>/i, `<meta property="og:title" content="${escapeHomeHtml(ogTitle)}" />`)
    .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?\s*>/i, `<meta property="og:description" content="${escapeHomeHtml(ogDescription)}" />`);

  const targets = [
    ["netflix", "Netflix"],
    ["spotify", "Spotify Premium"],
    ["chatgpt", "ChatGPT Plus"],
    ["capcut", "CapCut Pro"],
    ["youtube", "YouTube Premium"],
    ["canva", "Canva Premium"]
  ];
  const links = targets.flatMap(([id, label]) => {
    const product = products.find((item) => item.id === id && item.active !== false);
    const slug = product && homeProductSlug(product);
    return slug ? [`<a href="/mehsul/${slug}">${escapeHomeHtml(label)}</a>`] : [];
  });
  const introTitle = String(intro.title || "Azərbaycanda premium rəqəmsal məhsullar").trim();
  const introText = String(intro.text || "Mirpanel rəqəmsal məhsulların mövcud planlarını, qiymətlərini və sifariş məlumatlarını bir yerdə nəzərdən keçirməyə imkan verir.").trim();
  const linksText = links.length
    ? `Populyar seçimlər: ${links.slice(0, -1).join(", ")}${links.length > 1 ? " və " : ""}${links.at(-1)}. `
    : "";
  const introPattern = /\s*<section class="wrap homeSeoIntro"[\s\S]*?<\/section>\s*/;
  if (intro.enabled === false) {
    next = next.replace(introPattern, "\n\n    ");
  } else {
    const introHtml = `<section class="wrap homeSeoIntro" id="homeSeoIntro" aria-labelledby="homeSeoIntroTitle">\n      <h2 id="homeSeoIntroTitle">${escapeHomeHtml(introTitle)}</h2>\n      <p id="homeSeoIntroText">${escapeHomeHtml(introText)}</p>\n      <p class="homeSeoLinks">${linksText}<a href="/mehsul">Bütün məhsullara baxın</a>.</p>\n    </section>`;
    if (introPattern.test(next)) {
      next = next.replace(introPattern, `\n\n    ${introHtml}\n\n    `);
    } else {
      next = next.replace(/\n\s*<div id="products-section">/, `\n\n    ${introHtml}\n\n    <div id="products-section">`);
    }
  }
  return next;
}

const defaultSeoSlugs = {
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

const defaultSeoAliases = {
  netflix: ["netflix-almaq", "netflix-aile-almaq"],
  prime: ["prime-video-almaq"],
  google_ai: ["gemini-pro-almaq"],
  google_ai_ultra: ["gemini-ultra-almaq"],
  grok_supergrok: ["grok-ai-almaq"],
  claude_ai: ["cloud-ai-max-almaq", "claude-ai-almaq"],
  canva: ["canva-pro-almaq"],
  adobecc: ["adobe-cc-almaq"]
};

const defaultSitePageSlugs = {
  haqqimizda: "haqqimizda",
  sertler: "sertler",
  elaqe: "elaqe"
};

const adminRedirects = [
  "/admin https://mirpanel-frankfurt.onrender.com/ 302",
  "/admin.html https://mirpanel-frankfurt.onrender.com/ 302",
  "/admin/* https://mirpanel-frankfurt.onrender.com/:splat 302"
];

const standaloneSeoRedirects = [
  "/netflix-almaq /netflix-almaq/index.html 200",
  "/netflix-almaq/ /netflix-almaq/index.html 200"
];

function seoSlug(value) {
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

function productSeoSlug(product) {
  return seoSlug(
    product.seoSlug ||
    defaultSeoSlugs[product.id] ||
    `${product.title || product.id}-almaq`
  );
}

function activeProductSlugs(products = []) {
  const slugs = new Set();

  for (const product of products) {
    if (product.active === false) continue;
    const slug = productSeoSlug(product);
    if (slug) slugs.add(slug);
    for (const alias of defaultSeoAliases[product.id] || []) {
      const aliasSlug = seoSlug(alias);
      if (aliasSlug) slugs.add(aliasSlug);
    }
  }

  return [...slugs];
}

function activeSitePageSlugs(siteSections = {}) {
  const slugs = new Set();

  for (const [key, fallbackSlug] of Object.entries(defaultSitePageSlugs)) {
    const page = siteSections?.[key] || {};
    if (page.enabled === false) continue;
    const slug = seoSlug(page.slug || fallbackSlug);
    if (slug) slugs.add(slug);
  }

  return [...slugs];
}

function generateSitemap(products = [], siteSections = {}) {
  const lastmod = new Date().toISOString().slice(0, 10);
  const sitePageUrls = activeSitePageSlugs(siteSections)
    .map((slug) => `  <url><loc>https://mirpanel.com/${slug}</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>`)
    .join("\n");
  const productUrls = activeProductSlugs(products)
    .map((slug) => `  <url><loc>https://mirpanel.com/${slug}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`)
    .join("\n");
  const urls = [sitePageUrls, productUrls].filter(Boolean).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://mirpanel.com/</loc><lastmod>${lastmod}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>
${urls}
</urlset>
`;
}

function generateRedirects(products = [], siteSections = {}) {
  const sitePageRoutes = activeSitePageSlugs(siteSections)
    .flatMap((slug) => [`/${slug} /index.html 200`, `/${slug}/ /index.html 200`]);
  const productRoutes = activeProductSlugs(products)
    .filter((slug) => slug !== "netflix-almaq")
    .map((slug) => `/${slug} /index.html 200`);

  return `${[...adminRedirects, ...standaloneSeoRedirects, ...sitePageRoutes, ...productRoutes].join("\n")}\n`;
}

async function updateRepoTextFile(filePath, content, message) {
  const current = await getRepoFile(filePath);

  if (current.source === content) {
    return "";
  }

  const result = await github(`/repos/${config.repo}/contents/${filePath}`, {
    method: "PUT",
    body: JSON.stringify({
      message,
      content: Buffer.from(content, "utf8").toString("base64"),
      sha: current.sha,
      branch: config.branch
    })
  });

  return result.commit.sha;
}

async function getBranchHead() {
  const reference = await github(
    `/repos/${config.repo}/git/ref/heads/${encodeURIComponent(config.branch)}`
  );
  const commit = await github(`/repos/${config.repo}/git/commits/${reference.object.sha}`);
  return {
    commitSha: reference.object.sha,
    treeSha: commit.tree.sha
  };
}

async function prepareEditorChange(body, current) {
  const latest = extractAdminState(current.source);
  let base = latest;
  if (body.baseSha !== current.sha) {
    const blob = await github(`/repos/${config.repo}/git/blobs/${body.baseSha}`);
    const source = Buffer.from(blob.content, "base64").toString("utf8");
    if (gitBlobSha(source) !== body.baseSha) throw Object.assign(Error("Qaralamanın ilkin versiyası oxunmadı."), {status:409});
    base = extractAdminState(source);
  }
  for (const product of body.data.products || []) {
    if (product._stableId && base.products.some(row => row.id === product._stableId) && product.id !== product._stableId)
      throw Object.assign(Error(`${product._stableId}: məhsul ID-si yaradıldıqdan sonra dəyişdirilə bilməz.`), {status:400});
  }
  const mine = editorIntent(base, body.data);
  const choices = body.choices || {};
  const {data,conflicts} = rebaseEditorContent(base,mine,latest,choices);
  if(data)validateProductUrls(data);
  const digest = editorDigest(body.baseSha,mine,choices);
  return {data,conflicts,digest,latest};
}

function editorDigest(baseSha,data,choices={}) {
  return crypto.createHash("sha256").update(JSON.stringify({baseSha,data,choices})).digest("hex");
}
const editorConflict = conflicts => ({
  code: "EDITOR_FIELD_CONFLICT",
  error: "Eyni sahə GitHub-da da dəyişib. Saxlanacaq mətni seçin.",
  conflicts
});
const validEditorPayload = body => /^[a-f0-9]{40}$/i.test(body.baseSha || "") && body.data && typeof body.data === "object";

async function createGitBlob(content) {
  const binary = Buffer.isBuffer(content);
  const blob = await github(`/repos/${config.repo}/git/blobs`, {
    method: "POST",
    body: JSON.stringify({
      content: binary ? content.toString("base64") : String(content),
      encoding: binary ? "base64" : "utf-8"
    })
  });
  return blob.sha;
}

async function commitRepoFiles({ parent, files, removedPaths, message }) {
  const blobEntries = await Promise.all(
    [...files].map(async ([filePath, content]) => ({
      path: filePath,
      mode: "100644",
      type: "blob",
      sha: await createGitBlob(content)
    }))
  );
  const removedEntries = [...new Set(removedPaths || [])].map((filePath) => ({
    path: filePath,
    mode: "100644",
    type: "blob",
    sha: null
  }));
  const tree = await github(`/repos/${config.repo}/git/trees`, {
    method: "POST",
    body: JSON.stringify({
      base_tree: parent.treeSha,
      tree: [...blobEntries, ...removedEntries]
    })
  });
  const commit = await github(`/repos/${config.repo}/git/commits`, {
    method: "POST",
    body: JSON.stringify({
      message,
      tree: tree.sha,
      parents: [parent.commitSha]
    })
  });
  try {
    await github(
      `/repos/${config.repo}/git/refs/heads/${encodeURIComponent(config.branch)}`,
      { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) }
    );
  } catch (error) {
    // The branch update may have succeeded even if its response was lost.
    const current = await getBranchHead().catch(() => null);
    if (current?.commitSha !== commit.sha) {
      if (current && current.commitSha !== parent.commitSha) {
        throw Object.assign(new Error("Yayım zamanı GitHub məlumatı dəyişdi."), { status: 409, code: "EDITOR_REF_MOVED" });
      }
      throw error;
    }
  }

  const catalogSource=files.get('app.js');if(typeof catalogSource==='string')await runtimeCatalog.accept({source:catalogSource,sha:blobEntries.find(x=>x.path==='app.js').sha});
  return {
    commitSha: commit.sha,
    blobs: new Map(blobEntries.map((entry) => [entry.path, entry.sha]))
  };
}

function requireAuth(request, response) {
  if (getSession(request)) return true;
  json(response, 401, { error: "Sessiya bitib. Yenidən daxil ol.", code: "ADMIN_SESSION_REQUIRED",
    reason: getCookies(request).mirpanel_session ? "session_not_found" : "cookie_not_received" });
  return false;
}

function requireMutationAuth(request, response) {
  const session = getSession(request);
  if (!session) {
    json(response, 401, { error: "Sessiya bitib. Yenidən daxil ol.", code: "ADMIN_SESSION_REQUIRED" });
    return null;
  }
  if (!sameOrigin(request)) {
    json(response, 403, { error: "Sorğunun mənbəyi etibarlı deyil." });
    return null;
  }
  if (!safeEqual(request.headers["x-csrf-token"], session.csrfToken)) {
    json(response, 403, { error: "Təhlükəsizlik tokeni yanlışdır. Səhifəni yeniləyin." });
    return null;
  }
  return session;
}

const homeFeatured=createHomeFeatured({read:getAppFile,head:getBranchHead,readAt:getRepoFile,commit:commitRepoFiles,extract:extractAdminState,patch:patchAppSource,patchHome:patchHomeCatalog,bump:bumpAssetVersions,listing:generateProductListingPageFiles});

async function handleApi(request, response) {
  if (await employeeSystem.handle(request,response)) return;
  const employeePath=new URL(request.url,'http://localhost').pathname;
  if (!['/api/login','/api/session','/api/session/activity','/api/product-sales','/api/stories','/api/homepage-banners'].includes(employeePath) && !employeePath.startsWith('/api/payments/') && await employeeSystem.blockAdmin(request,response)) return;
  if(employeePath==='/api/admin/panel-services'){
    if(!requireAuth(request,response))return;if(getSession(request)?.role!=='admin')return json(response,403,{error:'Admin icazəsi tələb olunur.'});if(!['GET','POST'].includes(request.method))return json(response,405,{});if(request.method==='POST'&&!requireMutationAuth(request,response))return;response.setHeader('Cache-Control','private,no-store');try{return json(response,200,await panelServices.admin(request.method==='POST'?await readBody(request,15000):null));}catch(e){return json(response,e.status||502,{error:e.status?e.message:'Təchizatçı cavab vermədi. Mövcud qeydlər qorunur.'});}
  }
  if(employeePath.startsWith('/api/payments/panel/')){
    response.setHeader('Cache-Control','private,no-store');try{const path=employeePath.slice('/api/payments/panel/'.length);if(path==='catalog'&&request.method==='GET')return json(response,200,await panelServices.directory());const {user}=await ownerCommunity.shopContext(request);if(!user)return json(response,401,{error:'Hesabınıza daxil olun.'});if(path==='orders'&&request.method==='GET')return json(response,200,{orders:await panelServices.orders(user)});if(path==='operation'&&request.method==='POST'){if(request.headers.origin!=='https://mirpanel.com'||request.headers['sec-fetch-site']==='cross-site')return json(response,403,{});return json(response,200,await panelServices.operation(user,await readBody(request,3000)));}return json(response,404,{});}catch(e){return json(response,e.status||503,{error:e.status?e.message:'Panel xidməti müvəqqəti əlçatan deyil.'});}
  }
  if (employeePath === '/api/admin/api-integrations') {
    if (!requireAuth(request,response)) return;
    if (getSession(request)?.role !== 'admin') return json(response,403,{error:'Admin icazəsi tələb olunur.'});
    if (!['GET','POST'].includes(request.method)) return json(response,405,{error:'Metod dəstəklənmir.'});
    if (request.method==='POST' && !requireMutationAuth(request,response)) return;
    response.setHeader('Cache-Control','private, no-store');
    if (!apiIntegrations) return json(response,503,{error:'İnteqrasiya xidməti hazır deyil.'});
    try {
      const params=new URL(request.url,'http://localhost').searchParams;
      const view=params.get('view');
      const input = request.method==='POST' ? await readBody(request,25000) : ['epinby-catalog','epinby-categories','pubg-uc-preview'].includes(view) ? {action:view,gameId:params.get('gameId'),categoryId:params.get('categoryId'),page:params.get('page'),gamesOnly:params.get('gamesOnly')==='true',search:params.get('search')} : undefined;
      if(request.method==='POST' && ['epinby-catalog','epinby-categories','pubg-uc-preview'].includes(input?.action)) return json(response,405,{error:'Kataloq yalnız oxumaq üçündür.'});
      if (request.method==='POST' && (!input || typeof input!=='object')) return json(response,400,{error:'Sorğu düzgün deyil.'});
      return json(response,200,await apiIntegrations.admin(input));
    } catch (error) {
      return json(response,error.status===400 ? 400 : 503,{error:error.status===400 ? 'Sazlama düzgün deyil.' : 'İnteqrasiya xidməti hazır deyil.'});
    }
  }
  const salesUrl = new URL(request.url, 'http://localhost');
  if(salesUrl.pathname==='/api/home-featured'&&['GET','OPTIONS'].includes(request.method)){
    const origin=String(request.headers.origin||''),headers={Vary:'Origin','Access-Control-Allow-Methods':'GET, OPTIONS',...(config.allowedOrigins.includes(origin)?{'Access-Control-Allow-Origin':origin}:{})};
    if(request.method==='OPTIONS'){response.writeHead(204,headers);return response.end();}
    try{return json(response,200,await homeFeatured.snapshot(),headers);}catch{return json(response,503,{error:'Vitrin seçimi yüklənmədi.'},headers);}
  }
  if(salesUrl.pathname==='/api/admin/home-featured'){
    const session=requireMutationAuth(request,response);if(!session)return;
    if(session.role!=='admin')return json(response,403,{error:'Yalnız səlahiyyətli admin üçün.'});
    if(request.method!=='POST')return json(response,405,{error:'POST tələb olunur.'});
    try{const input=await readBody(request,2000);
      if(input.operation==='move'){const result=await homeFeatured.move(input.productId,input.anchorId,input.after);for(const x of result.orders){const draft=session.draft?.data?.products?.find(p=>p.id===x.id);if(draft)draft.order=x.order;}session.preview=null;return json(response,200,result);}
      const result=await homeFeatured.save(input.productId,input.selected);
      const draft=session.draft?.data?.products?.find(p=>p.id===result.productId);if(draft)draft.bestSeller=result.selected;
      session.preview=null;return json(response,200,result);
    }catch(e){return json(response,e.status||503,{error:e.status?e.message:'Vitrin seçimi saxlanmadı. Yenidən cəhd edin.'});}
  }
  if (['/api/product-sales','/api/completed-orders'].includes(salesUrl.pathname) && ['GET','OPTIONS'].includes(request.method)) {
    const origin = String(request.headers.origin || '');
    const headers = {'Cache-Control':'no-store',Vary:'Origin','Access-Control-Allow-Methods':'GET, OPTIONS',
      ...(config.allowedOrigins.includes(origin) ? {'Access-Control-Allow-Origin':origin} : {})};
    if (request.method === 'OPTIONS') { response.writeHead(204,headers); return response.end(); }
    if (!productSales) return json(response,503,{error:'Satış statistikası xidməti hazır deyil.'},headers);
    try { return json(response,200,salesUrl.pathname==='/api/completed-orders'?{completedOrders:await completedCheckpointTotal(await ownerCommunity.integrationPool())}:salesUrl.searchParams.get('scope')==='storefront'&&!salesUrl.searchParams.has('productId')?await productSales.publicProducts():await productSales.publicProduct(salesUrl.searchParams.get('productId') || ''),headers); }
    catch(error) { return json(response,error.status || 503,{error:error.message},headers); }
  }
  if ((request.method === 'GET' || request.method === 'OPTIONS') && request.url === '/api/homepage-banners') {
    const origin = String(request.headers.origin || '');
    const headers = {'Cache-Control':'no-store, max-age=0',Vary:'Origin',
      ...(config.allowedOrigins.includes(origin) ? {'Access-Control-Allow-Origin':origin} : {}),
      'Access-Control-Allow-Methods':'GET, OPTIONS'};
    if(request.method==='OPTIONS') {response.writeHead(204,headers); return response.end();}
    if(!homepageBanners) return json(response,503,{error:'Banner xidməti hazır deyil.'},headers);
    return json(response,200,await homepageBanners.list(),headers);
  }
  if (await netflixConfirmationEndpoint(request, response)) return;
  if (await teamCustomerApi(request, response)) return;
  if (await paymentSystem.handle(request, response)) return;

  if ((request.method === "GET" || request.method === "OPTIONS") && request.url === "/api/stories") {
    const origin = String(request.headers.origin || "");
    const allowedOrigin = config.allowedOrigins.includes(origin) ? origin : "";
    const corsHeaders = {
      ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
      Vary: "Origin"
    };
    if (request.method === "OPTIONS") {
      response.writeHead(204, corsHeaders);
      return response.end();
    }
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." }, corsHeaders);
    return json(response, 200, { stories: await storiesRepository.listPublic() }, corsHeaders);
  }

  if (request.method === "POST" && request.url === "/api/login") {
    if (!sameOrigin(request)) return json(response,403,{code:"INVALID_ORIGIN"});
    const body = await readBody(request, 20_000);
    if(typeof body?.username!=="string"||typeof body?.password!=="string")return json(response,401,{code:"INVALID_CREDENTIALS"});
    const ownerName=config.username&&body.username.trim().toLowerCase()===config.username.trim().toLowerCase();
    if(!ownerName){
      const team=teamHttp();
      if(!team)return json(response,503,{code:"TEAM_UNAVAILABLE"});
      return team.handle(request,response,"/api/team/login",{login:body.username,password:body.password,lang:body.lang,remember:body.remember});
    }
    await paymentSystem.guardLogin(request);

    if (!config.username || !config.password) {
      return json(response, 500, {
        error: "Login environment variable-ları təyin edilməyib."
      });
    }

    if (
      !safeEqual(body.username, config.username) ||
      !safeEqual(body.password, config.password)
    ) {
      return json(response, 401, {
        error: "İstifadəçi adı və ya şifrə yanlışdır.", code: "INVALID_CREDENTIALS"
      });
    }

    const {id,session}=await adminSessions.create();
    sessions.set(id, {
      ...session,
      preview: null,
      draft: null,
      pendingUploads: new Map()
    });

    return json(response, 200, { ok: true, role:"admin" }, {
      "Set-Cookie": [sessionCookie(id,body.remember===false?null:undefined),sessionCookiePreference(body.remember===false)]
    });
  }

  if (request.method === "POST" && request.url === "/api/logout") {
    // Never report logout success until server-side revocation is confirmed.
    if(!requireMutationAuth(request,response))return;
    const id = getCookies(request).mirpanel_session;
    await adminPush.removeSession(id);
    await adminSessions.revoke(id);
    await customerView.revokeBinding(id).catch(()=>console.warn('CUSTOMER_VIEW_REVOKE_AUDIT_RETRY'));
    if (id) sessions.delete(id);

    return json(response, 200, { ok: true }, {
      "Set-Cookie": sessionCookie("", 0)
    });
  }

  if (!requireAuth(request, response)) return;
  if(salesUrl.pathname==='/api/admin/push'){
    if(getSession(request)?.role!=='admin')return json(response,403,{error:'Yalnız sahib-admin üçün.'});
    if(!['GET','POST'].includes(request.method))return json(response,405,{error:'Əməliyyat dəstəklənmir.'});
    if(request.method==='POST'&&!requireMutationAuth(request,response))return;
    const owner=await ownerCommunity.verifiedOwnerId();
    if(!owner)return json(response,403,{error:'Yalnız sahib-admin üçün.'});
    return adminPush.handle({request,response,scope:adminSessions.scope(getCookies(request).mirpanel_session),owner,json,body:readBody});
  }
  if(salesUrl.pathname==='/api/admin/service-payments'){
    if(getSession(request)?.role!=='admin')return json(response,403,{error:'Yalnız sahib-admin üçün.'});
    if(!['GET','POST'].includes(request.method))return json(response,405,{error:'Əməliyyat dəstəklənmir.'});
    if(request.method==='POST'&&!requireMutationAuth(request,response))return;
    return servicePayments.handle({request,response,json,body:readBody});
  }
  if(salesUrl.pathname.startsWith('/api/admin/community/')){
    if(getSession(request)?.role!=='admin')return json(response,403,{error:'Yalnız admin üçün.'});
    if(request.method!=='GET'&&!requireMutationAuth(request,response))return;
    if(salesUrl.pathname==='/api/admin/community/events'){
      const check=setInterval(async()=>{try{const active=await adminSessions.read(getCookies(request).mirpanel_session);if(!active||active.role!=='admin')response.end();}catch{response.end();}},20000);
      check.unref();response.once('close',()=>clearInterval(check));
    }
    try{return await ownerCommunity.adminHandle(request,response,{json,body:readBody});}
    catch(e){console.error('ADMIN_COMMUNITY_FAILED',/^[0-9A-Z_]{3,40}$/.test(e.code||'')?e.code:'REQUEST_FAILED');return json(response,e.status||503,{error:e.status?e.message:'İcma xidməti əlçatan deyil.'});}
  }
  if(request.method==='POST'&&request.url==='/api/session/activity'){
    if(!requireMutationAuth(request,response))return;
    return json(response,200,{ok:true,expiresAt:getSession(request).expiresAt,idleSeconds:sessionTtl/1000});
  }
  if(salesUrl.pathname==='/api/admin/users'||salesUrl.pathname.startsWith('/api/admin/users/')){
    if(getSession(request)?.role!=='admin')return json(response,403,{error:'Bu bölmə yalnız adminə açıqdır.'});
    if(request.method!=='GET')return json(response,405,{error:'Yalnız baxış üçün.'});
    const previousUrl=request.url;
    request.url=request.url.replace('/api/admin/users','/api/admin/community/users');
    try{return await ownerCommunity.adminHandle(request,response,{json,body:readBody});}
    catch(e){return json(response,e.status||503,{error:e.status?e.message:'İstifadəçi xidməti əlçatan deyil.'});}
    finally{request.url=previousUrl;}
  }
  if (request.url === '/api/admin/product-sales') {
    if (!productSales) return json(response,503,{error:'Satış statistikası xidməti hazır deyil.'});
    if (request.method === 'GET') return json(response,200,await productSales.snapshot());
    if (request.method === 'PATCH') {
      if (!requireMutationAuth(request,response)) return;
      return json(response,200,await productSales.save(await readBody(request,150000),config.username || 'admin'));
    }
  }
  if (request.url === '/api/admin/product-sales/initialize' && request.method === 'POST') {
    if (!requireMutationAuth(request,response)) return;
    if (!productSales) return json(response,503,{error:'Satış statistikası xidməti hazır deyil.'});
    const body = await readBody(request,1000);
    if (body.confirm !== true) return json(response,400,{error:'Tarixi bölgü üçün təsdiq tələb olunur.'});
    return json(response,200,await productSales.initialize(config.username || 'admin'));
  }

  if(request.url==='/api/admin/homepage-banners' && request.method==='GET') {
    if(!homepageBanners) return json(response,503,{error:'Banner xidməti hazır deyil.'});
    return json(response,200,await homepageBanners.list(true));
  }
  if(request.url==='/api/admin/homepage-banners/uploads' && request.method==='POST') {
    const session=requireMutationAuth(request,response); if(!session) return;
    if(!homepageBanners) return json(response,503,{error:'Banner xidməti hazır deyil.'});
    return json(response,200,await homepageBanners.begin(await readBody(request,20000),session.csrfToken));
  }
  const bannerUpload=request.url.match(/^\/api\/admin\/homepage-banners\/uploads\/([0-9a-f-]+)\/complete$/i);
  if(bannerUpload && request.method==='POST') {
    const session=requireMutationAuth(request,response); if(!session) return;
    if(!homepageBanners) return json(response,503,{error:'Banner xidməti hazır deyil.'});
    const body=await readBody(request,20000);
    return json(response,200,{banner:await homepageBanners.complete(bannerUpload[1],session.csrfToken,body.options)});
  }
  if(request.url==='/api/admin/homepage-banners/reorder' && request.method==='POST') {
    if(!requireMutationAuth(request,response)) return;
    if(!homepageBanners) return json(response,503,{error:'Banner xidməti hazır deyil.'});
    return json(response,200,await homepageBanners.reorder((await readBody(request,200000)).items));
  }
  const homepageBanner=request.url.match(/^\/api\/admin\/homepage-banners\/([0-9a-f-]+)$/i);
  if(homepageBanner && ['PATCH','DELETE'].includes(request.method)) {
    if(!requireMutationAuth(request,response)) return;
    if(!homepageBanners) return json(response,503,{error:'Banner xidməti hazır deyil.'});
    const body=await readBody(request,20000);
    if(request.method==='DELETE') {await homepageBanners.remove(homepageBanner[1],body.version); return json(response,200,{ok:true});}
    return json(response,200,{banner:await homepageBanners.update(homepageBanner[1],body)});
  }

  if (request.method === "GET" && request.url === "/api/admin/stories") {
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." });
    const stories = await storiesRepository.listAdmin();
    return json(response, 200, {
      stories,
      activeStories: stories.filter((story) => story.active && story.items.some((item) => item.active)).length,
      activeItems: stories.flatMap((story) => story.items).filter((item) => item.active).length,
      limits: { imageMb: 5, videoMb: 1024 }
    });
  }

  if (request.method === "POST" && request.url === "/api/admin/stories") {
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    return json(response, 201, { story: await storiesRepository.createStory(await readBody(request, 8_000_000)) });
  }

  const storyMatch = request.url.match(/^\/api\/admin\/stories\/([0-9a-f-]+)$/i);
  if (storyMatch && (request.method === "PATCH" || request.method === "DELETE")) {
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    if (request.method === "DELETE") {
      await storiesRepository.deleteStory(storyMatch[1], (await readBody(request, 20000)).version);
      return json(response, 200, { ok: true });
    }
    return json(response, 200, { story: await storiesRepository.updateStory(storyMatch[1], await readBody(request, 8_000_000)) });
  }

  const storyItemCreateMatch = request.url.match(/^\/api\/admin\/stories\/([0-9a-f-]+)\/items$/i);
  if (storyItemCreateMatch && request.method === "POST") {
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    return json(response, 201, { item: await storiesRepository.createItem(storyItemCreateMatch[1], await readBody(request, 36_000_000)) });
  }

  const storyUploadMatch = request.url.match(/^\/api\/admin\/stories\/([0-9a-f-]+)\/video-uploads$/i);
  if (storyUploadMatch && request.method === "POST") {
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    return json(response, 201, { upload: await storiesRepository.beginVideoUpload(storyUploadMatch[1], await readBody(request, 20_000)) });
  }

  const storyUploadCancelMatch = request.url.match(/^\/api\/admin\/story-video-uploads\/([0-9a-f-]+)$/i);
  const storyUploadVerifyMatch = request.url.match(/^\/api\/admin\/story-video-uploads\/([0-9a-f-]+)\/verify$/i);
  if (storyUploadVerifyMatch && request.method === "POST") {
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    return json(response, 200, await storiesRepository.verifyVideoUpload(storyUploadVerifyMatch[1]));
  }

  if (storyUploadCancelMatch && request.method === "DELETE") {
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    await storiesRepository.cancelVideoUpload(storyUploadCancelMatch[1]);
    return json(response, 200, { ok: true });
  }

  const storyItemMatch = request.url.match(/^\/api\/admin\/story-items\/([0-9a-f-]+)$/i);
  if (storyItemMatch && (request.method === "PATCH" || request.method === "DELETE")) {
    if (!storiesRepository) return json(response, 503, { error: "Stories xidməti hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    if (request.method === "DELETE") {
      await storiesRepository.deleteItem(storyItemMatch[1], (await readBody(request, 20000)).version);
      return json(response, 200, { ok: true });
    }
    return json(response, 200, { item: await storiesRepository.updateItem(storyItemMatch[1], await readBody(request, 36_000_000)) });
  }

  if (request.method === "GET" && request.url.startsWith("/api/admin/netflix-accounts")) {
    if (!netflixAccounts) return json(response, 503, { error: "Netflix hesab repository-si hazır deyil." });
    const url = new URL(request.url, "http://localhost");
    const active = url.searchParams.has("active") ? url.searchParams.get("active") === "true" : undefined;
    return json(response, 200, { items: await netflixAccounts.list({ search: url.searchParams.get("q") || "", active }) });
  }

  if (request.method === "POST" && request.url === "/api/admin/netflix-accounts") {
    if (!netflixAccounts) return json(response, 503, { error: "Netflix hesab repository-si hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    const body = await readBody(request, 20_000);
    return json(response, 200, await netflixAccounts.add(body.email));
  }

  if ((request.method === "PATCH" || request.method === "DELETE") && request.url.startsWith("/api/admin/netflix-accounts/")) {
    if (!netflixAccounts) return json(response, 503, { error: "Netflix hesab repository-si hazır deyil." });
    if (!requireMutationAuth(request, response)) return;
    const email = decodeURIComponent(request.url.slice("/api/admin/netflix-accounts/".length));
    if (request.method === "DELETE") return json(response, 200, { account: await netflixAccounts.remove(email) });
    const body = await readBody(request, 10_000);
    return json(response, 200, { account: await netflixAccounts.setActive(email, body.active === true) });
  }

  if (request.method === "GET" && request.url === "/api/session") {
    return json(response, 200, {
      ok: true,
      csrfToken: getSession(request).csrfToken,
      expiresAt: getSession(request).expiresAt,
      idleSeconds: sessionTtl/1000,
      pendingUploads:[...(getSession(request).pendingUploads?.keys()||[])]
    });
  }

  if (request.method === "GET" && request.url === "/api/admin/state") {
    const session = getSession(request);
    const {file,readOnly}=await editorCatalogDisplay(getEditorAppFile,getAppFile);
    const draft = session.draft;
    const hasDraft = Boolean(draft?.data && draft?.baseSha);

    return json(response, 200, {
      sha: hasDraft ? draft.baseSha : file.sha,
      currentSha: file.sha,
      data: hasDraft ? draft.data : extractAdminState(file.source),
      draftSaved: hasDraft,
      draftRevision: draft?.savedAt || 0,
      draftConflict: hasDraft && draft.baseSha !== file.sha,
      readOnly,
      pendingUploads: [...(session.pendingUploads?.keys() || [])],
      csrfToken: session.csrfToken,
      loadedAt: new Date().toISOString()
    });
  }

  if (request.method === "GET" && ["/api/admin/history", "/api/admin/history?latest"].includes(request.url)) {
    const latestOnly = request.url.endsWith("?latest");
    const commits = await github(
      `/repos/${config.repo}/commits?sha=${encodeURIComponent(config.branch)}&path=app.js&per_page=${latestOnly ? 1 : 20}`
    );
    if (latestOnly) {
      const commitSha = commits[0]?.sha;
      if (!commitSha) return json(response, 200, { publication: null });
      const [app, home] = await Promise.all([getRepoFile("app.js", commitSha), getRepoFile("index.html", commitSha)]);
      const version = home.source.match(/app\.js\?v=(admin-\d+)"/)?.[1] || "";
      return json(response, 200, { publication: { commitSha, sha: app.sha, version } });
    }
    return json(response, 200, {
      items: commits.map((commit) => ({
        sha: commit.sha,
        date: commit.commit?.committer?.date || "",
        message: commit.commit?.message || "",
        section: "Sayt məzmunu",
        type: "Yayım",
        deployStatus: "GitHub-a göndərilib · canlı yayım təsdiqlənməyib"
      }))
    });
  }

  if (request.method === "GET" && request.url.startsWith("/api/admin/deploy-status")) {
    const requestUrl = new URL(request.url, "http://localhost");
    const expectedSha = String(requestUrl.searchParams.get("appSha") || "");
    const expectedCommit = String(requestUrl.searchParams.get("commit") || "");
    const expectedVersion = String(requestUrl.searchParams.get("version") || "");
    const renderCommit = /^[a-f0-9]{40}$/i.test(process.env.RENDER_GIT_COMMIT || "") ? process.env.RENDER_GIT_COMMIT : "";
    const verifyRender = async () => {
      if (!renderCommit || !/^[a-f0-9]{40}$/i.test(expectedCommit)) return false;
      if (renderCommit === expectedCommit) return true;
      // An unrelated newer deploy can retain the exact content. Require both
      // the deployed bytes and Git ancestry; availability alone proves neither.
      const deployedApp = await fs.promises.readFile(path.join(root, "..", "app.js"));
      if (gitBlobSha(deployedApp) !== expectedSha) return false;
      const result = await github(`/repos/${config.repo}/compare/${expectedCommit}...${renderCommit}?per_page=1`);
      return result.status === "ahead" && result.merge_base_commit?.sha === expectedCommit;
    };
    const requestedImage = String(requestUrl.searchParams.get("imagePath") || "").trim();
    let imageUrl = "";
    try {
      const parsedImage = new URL(requestedImage || "/", "https://mirpanel.com/");
      if (parsedImage.origin === "https://mirpanel.com" && requestedImage) imageUrl = parsedImage.href;
    } catch { /* invalid image URL is reported below */ }
    const probe = async (url, kind) => {
      const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(9000) });
      const type = res.headers.get("content-type") || "";
      const value = !res.ok ? "" :
        kind === "script" && /javascript/i.test(type) ? gitBlobSha(Buffer.from(await res.arrayBuffer())) :
        kind === "html" && /text\/html/i.test(type) ? await res.text() : "";
      if (!value) await res.body?.cancel();
      return { status: res.status, type, value };
    };
    const nonce = Date.now();
    const [siteResult, homeResult, imageResult, renderResult] = await Promise.allSettled([
      probe(`https://mirpanel.com/app.js?deploy-check=${nonce}`, "script"),
      expectedVersion ? probe(`https://mirpanel.com/?deploy-check=${nonce}`, "html") : Promise.resolve(null),
      imageUrl ? probe(imageUrl, "image") : Promise.resolve(null),
      verifyRender()
    ]);
    const liveAppSha = siteResult.value?.value || "";
    const siteStatus = siteResult.value?.status || 0;
    const homeMatches = !expectedVersion || (/^admin-\d+$/.test(expectedVersion) && Boolean(homeResult.value?.value?.includes(`app.js?v=${expectedVersion}"`)));
    const imageStatus = imageResult.value?.status || 0;
    const imageType = (imageResult.value?.type || "").split(";")[0];
    const imageLive = !imageUrl || (imageStatus === 200 && /^image\/(?:jpeg|png|webp)$/i.test(imageType));
    return json(response, 200, {
      cloudflare: {
        status: siteStatus,
        live: Boolean(/^[a-f0-9]{40}$/i.test(expectedSha) && liveAppSha === expectedSha && homeMatches && imageLive),
        liveAppSha,
        bannerImage: {
          url: imageUrl,
          status: imageStatus,
          contentType: imageType,
          live: imageLive
        }
      },
      render: {
        url: "https://mirpanel-frankfurt.onrender.com/",
        commit: renderCommit,
        live: renderResult.value === true
      }
    });
  }

  if (request.method === "GET" && request.url.startsWith("/api/admin/pending-image")) {
    const session = getSession(request);
    const requestUrl = new URL(request.url, "http://localhost");
    const requestedPath = String(requestUrl.searchParams.get("path") || "")
      .replace(/^\/+/, "")
      .split("?")[0];
    const fileBuffer = session.pendingUploads?.get(requestedPath);
    if (!fileBuffer) return json(response, 404, { error: "Gözləyən şəkil tapılmadı." });
    const extension = path.extname(requestedPath).toLowerCase();
    const contentType = extension === ".png" ? "image/png" : extension === ".webp" ? "image/webp" : "image/jpeg";
    response.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": fileBuffer.length,
      "Cache-Control": "no-store"
    });
    return response.end(fileBuffer);
  }

  if (request.method === "POST" && request.url === "/api/upload-product-image") {
    const session = requireMutationAuth(request, response);
    if (!session) return;
    const body = await readBody(request, 7_500_000);
    const extension = extensionFromUpload(body.fileName, body.mimeType);
    const mimeType = String(body.mimeType || "").toLowerCase();

    if (!extension || (mimeType && !productImageTypes.has(mimeType))) {
      return json(response, 400, {
        error: "Bu fayl tipi dəstəklənmir. Yalnız JPG, PNG və WEBP qəbul edilir."
      });
    }

    const contentBase64 = String(body.contentBase64 || "").replace(/^data:[^,]+,/, "").replace(/\s/g, "");
    if (!contentBase64) {
      return json(response, 400, { error: "Şəkil faylı göndərilməyib." });
    }

    const fileBuffer = Buffer.from(contentBase64, "base64");
    if (!fileBuffer.length) {
      return json(response, 400, { error: "Şəkil faylı oxunmadı." });
    }

    if (fileBuffer.length > maxProductImageSize) {
      return json(response, 413, { error: "Fayl ölçüsü böyükdür. Maksimum 5 MB." });
    }

    if (!matchesImageSignature(fileBuffer, extension)) {
      return json(response, 400, {
        error: "Faylın məzmunu seçilmiş şəkil formatına uyğun deyil."
      });
    }

    const productId = safeUploadSlug(body.productId);
    const stamp = Date.now();
    const random = crypto.randomBytes(4).toString("hex");
    const repoPath = `uploads/products/${productId}-${stamp}-${random}.${extension}`;

    session.pendingUploads.set(repoPath, fileBuffer);

    return json(response, 200, {
      ok: true,
      path: `${repoPath}?v=${stamp}`,
      publicPath: `/${repoPath}?v=${stamp}`,
      filePath: repoPath,
      previewDataUrl: `data:${mimeType};base64,${fileBuffer.toString("base64")}`,
      staged: true,
      uploadedAt: new Date().toISOString()
    });
  }

  if (request.method === "POST" && request.url === "/api/admin/banner-draft") {
    const session = requireMutationAuth(request, response);
    if (!session) return;
    if (editorWrites.has(session)) return json(response,409,{error:"Başqa saxlama gedir. Tamamlandıqdan sonra yenidən yoxlayın."});
    editorWrites.add(session);
    try {
    const body = await readBody(request);
    const productId = String(body.productId || "").trim();
    if (!body.baseSha || !productId || !body.banner) {
      return json(response, 400, { error: "Banner, məhsul ID-si və baseSha tələb olunur." });
    }
    const parent = await getBranchHead();
    const current = await getRepoFile("app.js", parent.commitSha);
    const publishedData = extractAdminState(current.source);
    if (current.sha !== body.baseSha) return json(response, 409, { error: "Canlı məzmun başqa pəncərədə dəyişib. Qaralamanız saxlanılmadı; məlumatı müqayisə edin." });
    if ((session.draft?.savedAt || 0) !== (body.draftRevision || 0)) return json(response, 409, { error: "Qaralama başqa pəncərədə dəyişib. Yazdıqlarınızı qoruyub yeni qaralamanı ayrıca pəncərədə açın." });
    const draftBase = session.draft?.baseSha === body.baseSha
      ? session.draft.data
      : publishedData;
    const draftData = structuredClone(draftBase);
    const product = draftData.products.find((item) => item.id === productId);
    if (!product) return json(response, 404, { error: "Məhsul tapılmadı." });
    product.banner = structuredClone(body.banner);
    draftData.cms ||= {};
    if (Array.isArray(body.media)) draftData.cms.media = structuredClone(body.media);
    validateProductUrls(draftData);
    const normalized = normalizeAdminPayload(mergeAdminPayload(publishedData, draftData));
    session.draft = {
      baseSha: body.baseSha,
      data: normalized,
      savedAt: Math.max(Date.now(), (session.draft?.savedAt || 0) + 1)
    };
    session.preview = null;
    const savedProduct = normalized.products.find((item) => item.id === productId);
    return json(response, 200, {
      ok: true,
      draftSaved: true,
      productId,
      banner: savedProduct?.banner || null,
      draftConflict: current.sha !== body.baseSha,
      currentSha: current.sha,
      savedAt: new Date(session.draft.savedAt).toISOString(),
      draftRevision: session.draft.savedAt
    });
    } finally { editorWrites.delete(session); }
  }

  if (request.method === "POST" && request.url === "/api/admin/preview") {
    const session = requireMutationAuth(request, response);
    if (!session) return;
    const body = await readBody(request);
    if (!validEditorPayload(body)) {
      return json(response, 400, { error: "baseSha və data tələb olunur." });
    }
    const current = await getEditorAppFile();
    const {data:normalized,conflicts,digest} = await prepareEditorChange(body,current);
    if (conflicts.length) return json(response,409,editorConflict(conflicts));
    const previewProductPages = generateProductPageFiles(normalized.products, normalized.siteSections, normalized.cms, normalized.content);
    const previewProductListing = generateProductListingPageFiles(normalized.products, normalized.siteSections, normalized.cms, normalized.categories);
    const previewInfoPages = generateInfoPageFiles(normalized.siteSections, normalized.ui, normalized.cms);
    validateGeneratedOutput(
      patchAppSource(current.source, normalized),
      new Map([...previewProductPages, ...previewProductListing, ...previewInfoPages])
    );
    const previewCssPath = path.join(root, "..", "info-page.css");
    const previewCss = fs.existsSync(previewCssPath) ? fs.readFileSync(previewCssPath, "utf8") : "";
    const prepareInfoPreview = (pageHtml) => pageHtml
        .replace("<head>", '<head><base href="https://mirpanel.com/">')
        .replace("</head>", `<style>${previewCss.replace(/<\/style/gi, "<\\/style")}</style></head>`);
    const aboutSlug = normalized.siteSections?.haqqimizda?.slug || "haqqimizda";
    const termsSlug = normalized.siteSections?.sertler?.slug || "sertler";
    const rawAboutPreviewHtml = previewInfoPages.get(aboutSlug) || "";
    const rawTermsPreviewHtml = previewInfoPages.get(termsSlug) || "";
    const aboutPreviewHtml = rawAboutPreviewHtml ? prepareInfoPreview(rawAboutPreviewHtml) : "";
    const termsPreviewHtml = rawTermsPreviewHtml ? prepareInfoPreview(rawTermsPreviewHtml) : "";
    // Persist the actual field-by-field merge back to the editor. Keeping only
    // choices in browser memory leaves stale SEO in recovered local drafts.
    const snapshot = editorPreviewSnapshot(current.sha,normalized);
    const rebasedDigest = snapshot.previewDigest;
    session.preview = { digest:rebasedDigest, baseSha:current.sha, at:Date.now() };
    return json(response, 200, {
      ok: true,
      data:snapshot.data,
      baseSha:snapshot.baseSha,
      previewDigest:rebasedDigest,
      productCount: normalized.products.length,
      activeProductCount: normalized.products.filter((item) => item.active !== false).length,
      pageCount: previewProductPages.size + previewProductListing.size + previewInfoPages.size,
      aboutPreviewHtml,
      termsPreviewHtml,
      warnings: normalized.cms?.seo?.robotsIndexing === false
        ? ["Bütün saytın indekslənməsi söndürülüb."]
        : []
    });
  }

  if (request.method === "POST" && request.url === "/api/admin/restore-preview") {
    const session = requireMutationAuth(request, response);
    if (!session) return;
    const body = await readBody(request, 20_000);
    const targetSha = String(body.targetSha || "").trim();
    if (!/^[a-f0-9]{40}$/i.test(targetSha)) {
      return json(response, 400, { error: "Düzgün commit SHA tələb olunur." });
    }
    const [historical, current] = await Promise.all([
      getRepoFile("app.js", targetSha),
      getEditorAppFile()
    ]);
    const normalized = extractAdminState(historical.source);
    const digest = editorDigest(current.sha, normalized);
    session.preview = { digest, baseSha: current.sha, at: Date.now(), restoredFrom: targetSha };
    return json(response, 200, {
      ok: true,
      data: normalized,
      baseSha: current.sha,
      previewDigest: digest,
      restoredFrom: targetSha
    });
  }

  if (request.method === "GET" && request.url.startsWith("/api/admin/save-status?")) {
    const session = getSession(request);
    const digest = new URL(request.url, "http://localhost").searchParams.get("digest");
    const receipt = session.lastPublication;
    if (receipt?.digest === digest) return json(response, 200, { publication: receipt.result });
    return json(response, 200, { pending: editorWrites.has(session) });
  }

  if (request.method === "POST" && request.url === "/api/admin/save") {
    const session = requireMutationAuth(request, response);
    if (!session) return;
    if (editorWrites.has(session)) return json(response,409,{error:"Başqa saxlama gedir. Tamamlandıqdan sonra yenidən yoxlayın."});
    editorWrites.add(session);
    try {
    const body = await readBody(request);
    const fingerprint = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
    if (session.lastPublication?.fingerprint === fingerprint) return json(response, 200, session.lastPublication.result);
    if ((session.draft?.savedAt || 0) !== (body.draftRevision || 0)) return json(response, 409, { error: "Qaralama başqa pəncərədə dəyişib." });

    if (!validEditorPayload(body)) return json(response,400,{error:"baseSha və data tələb olunur."});
    for (let attempt = 0; attempt < 3; attempt++) {
    const parent = await getBranchHead();
    const current = await getRepoFile("app.js", parent.commitSha);
    const {data:adminData,conflicts,digest,latest:previousData} = await prepareEditorChange(body,current);
    if (conflicts.length) return json(response,409,editorConflict(conflicts));
    if (
      !body.previewDigest ||
      !session.preview ||
      session.preview.digest !== digest ||
      session.preview.baseSha !== body.baseSha
    ) {
      return json(response, 400, {
        error: "Yayımlamadan əvvəl cari dəyişiklikləri önizləyin."
      });
    }
    const patched = patchAppSource(current.source, adminData);
    const indexFile = await getRepoFile("index.html", parent.commitSha);
    const version = `admin-${Date.now()}`;
    const patchedIndex = patchHomeStructuredData(
      patchHomeCatalog(patchHomeHeader(bumpAssetVersions(indexFile.source, version), adminData.siteSections, adminData.cms),adminData.products,adminData.categories),
      adminData.cms,
      adminData.products
    );
    const productPages = generateProductPageFiles(adminData.products, adminData.siteSections, adminData.cms, adminData.content);
    const productListing = generateProductListingPageFiles(adminData.products, adminData.siteSections, adminData.cms, adminData.categories);
    const infoPages = generateInfoPageFiles(adminData.siteSections, adminData.ui, adminData.cms);
    const files = new Map([
      ["app.js", patched],
      ["index.html", patchedIndex],
      ["sitemap.xml", buildSitemap(adminData.products, adminData.siteSections, new Date(), adminData.cms, adminData.categories)],
      ["llms.txt", buildLlmsTxt(adminData.products, adminData.categories)],
      ["_redirects", buildRedirects(adminData.products, adminData.siteSections, previousData)],
      ...productPages,
      ...productListing,
      ...infoPages
    ]);
    for (const [filePath, buffer] of session.pendingUploads || []) {
      files.set(filePath, buffer);
    }
    const oldNews=await getRepoFile("publication-news.json",parent.commitSha).then(f=>JSON.parse(f.source)).catch(error=>{if(error.status===404)return [];throw error;});
    files.set("publication-news.json",JSON.stringify(publicationNews(previousData,adminData,oldNews,new Date().toISOString()),null,2)+"\n");
    validateGeneratedOutput(patched, files);
    if ((session.draft?.savedAt || 0) !== (body.draftRevision || 0)) return json(response, 409, { error: "Qaralama başqa pəncərədə dəyişib." });
    let result;
    try {
    result = await commitRepoFiles({
      parent,
      files,
      removedPaths: [
        ...removedProductPagePaths(previousData.products, adminData.products),
        ...removedInfoPagePaths(previousData.siteSections, adminData.siteSections)
      ],
      message: "Update Mirpanel content and product pages from admin panel"
    });
    } catch (error) {
      if (error.code === "EDITOR_REF_MOVED" && attempt < 2) continue;
      throw error;
    }
    const appSha = result.blobs.get("app.js");
    session.preview = null;
    session.draft = null;
    session.pendingUploads?.clear();

    const publication = {
      sha: appSha,
      data: adminData,
      version,
      commitSha: result.commitSha,
      cacheCommitSha: result.commitSha,
      sitemapCommitSha: result.commitSha,
      redirectsCommitSha: result.commitSha,
      productPagesCommitSha: result.commitSha,
      productPageCount: productPages.size,
      infoPageCount: infoPages.size,
      committedAt: new Date().toISOString()
    };
    session.lastPublication = { digest, fingerprint, result: publication };
    return json(response, 200, publication);
    }
    } finally { editorWrites.delete(session); }
  }

  return json(response, 404, { error: "Endpoint tapılmadı." });
}

const mime = {
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wav": "audio/wav", ".mp3": "audio/mpeg"
};

const panelServices=createPanelServices({pool:()=>ownerCommunity.integrationPool(),security:createPaymentSecurity(config)});
const epinbyPackageCosts=createEpinbyPackageCosts({pool:()=>ownerCommunity.integrationPool(),security:createPaymentSecurity(config)});
const paymentSystem = createPaymentSystem({
  panelServices,
  adminTopupNotifications: process.env.COMMUNITY_PUBLIC_ENABLED==='true',
  shopContext: request=>ownerCommunity.shopContext(request),
  supplierPool:()=>ownerCommunity.integrationPool(),
  accountHistory: request=>ownerCommunity.orderHistory(request),
  customerDelivery: (...args)=>ownerCommunity.adminDelivery(...args),
  customerDeliveryCheck: id=>{if(!apiIntegrations)throw Object.assign(Error('Təchizatçı yoxlaması hazır deyil.'),{status:503});return apiIntegrations.recheckOrder(id);},
  cancelFulfillment: (...args)=>ownerCommunity.cancelFulfillment(...args),
  approveCardWithReadyStock: (...args)=>ownerCommunity.approveCardWithReadyStock(...args),
  readyStockAllowed: request=>getSession(request)?.role==='admin',
  epointEvidenceAllowed:request=>{const session=getSession(request);return session?.team?session.team.role==='staff':session?.role==='admin';},
  deliveryRecoveryOwner:async req=>getSession(req)?.role==='admin'&&!getSession(req).team&&!!await ownerCommunity.verifiedOwnerId(),
  sellerProducts: request=>getSession(request)?.team?.role==='seller'?getSession(request).team.products:null,
  readyStockTeam: request=>getSession(request)?.team||null,
  netflixTable: security=>ownerCommunity.netflixTable(security),
  netflixExtend: (groupId,actor)=>ownerCommunity.netflixExtend(groupId,actor),
  readyStockOwnerAllowed: async request=>getSession(request)?.role==='admin'&&!!await ownerCommunity.verifiedOwnerId(),
  readyDeliverySnapshot: catalog=>ownerCommunity.readyDeliverySnapshot(catalog),
  readyStock: (...args)=>ownerCommunity.readyStock(...args),
  searchReadyStock: (...args)=>ownerCommunity.searchReadyStock(...args),
  replaceProblemStock: (request,security,input)=>ownerCommunity.replaceProblemStock(security,getSession(request)?.team||{role:'owner',login:'owner'},input),
  saveProductMessage: (...args)=>ownerCommunity.saveProductMessage(...args),
  saveReadyStockSales: (...args)=>ownerCommunity.saveReadyStockSales(...args),
  saveReadyStock: (...args)=>ownerCommunity.saveReadyStock(...args),
  pendingDeliveries: ids=>ownerCommunity.pendingDeliveries(ids,{allPending:true}),
  deliveryCompletions: filter=>ownerCommunity.deliveryCompletions(filter),
  orderRefunds: async ids => readOrderFeeFacts(await ownerCommunity.integrationPool(),ids),
  epinbyCatalogCosts: async catalog=>deployment.standby?readCatalogCosts(await ownerCommunity.integrationPool(),catalog):epinbyPackageCosts.read(catalog),
  epinbySavedCosts: async catalog=>deployment.standby?readCatalogCosts(await ownerCommunity.integrationPool(),catalog):epinbyPackageCosts.known(catalog),
  reportOrderRows: async filters=>reportOrderRows(await ownerCommunity.integrationPool(),filters),
  epinbyOrderCosts: async ids=>readEpinbyOrderCosts(await ownerCommunity.integrationPool(),ids),
  renewalProgress: ids=>ownerCommunity.renewalProgress(ids),
  orderResponseTimes:async ids=>orderResponseTimes(await ownerCommunity.integrationPool(),ids),
  firstPageSelector: async filters=>adminOrderPage(await ownerCommunity.integrationPool(),filters),
  pendingDeliveryProgress: (ids,options)=>ownerCommunity.pendingDeliveries(ids,{progress:true,...options}),
  orderCustomers: ids=>ownerCommunity.orderCustomers(ids),
  accountForCheckout: request=>ownerCommunity.checkoutAccount(request),
  accountReservation: (request,args)=>ownerCommunity.accountReserve(request,args),
  reservedAccountPrice: (request,id)=>ownerCommunity.reservedPrice(request,id),
  config,
  json,
  readBody,
  readRawBody,
  requireAuth,
  requireMutationAuth,
  actorName: config.username || "admin",
  loadCheckoutCatalog,
  loadCatalog: async () => extractAdminState((await getAppFile()).source)
});


// Netflix confirmation is deliberately fail-closed: no reviewed production
// profiles or account repository are wired yet, so disabled deployments never
// contact Gmail. This endpoint uses only NETFLIX_* configuration when enabled.
const netflixSupabase = config.supabaseUrl && config.supabaseSecretKey
  ? createClient(config.supabaseUrl, config.supabaseSecretKey, { auth: { persistSession: false, autoRefreshToken: false },global:{fetch:measureSupabaseFetch} })
  : null;
const netflixAccounts = netflixSupabase ? createNetflixAccountRepository(netflixSupabase) : null;
const storiesSupabase = config.supabaseUrl && config.supabaseSecretKey
  ? createClient(config.supabaseUrl, config.supabaseSecretKey, { auth: { persistSession: false, autoRefreshToken: false },global:{fetch:(input,init)=>measureSupabaseFetch(input,init,(request,options)=>boundedReadFetch(request,options,{timeoutMs:8000}))} })
  : null;
const storiesRepository = storiesSupabase ? createStoriesRepository(storiesSupabase, { bucket: config.storiesBucket }) : null;
const adminSessions=createAdminSessions({client:storiesSupabase?createClient(config.supabaseUrl,config.supabaseSecretKey,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init={})=>measureSupabaseFetch(input,{...init,signal:AbortSignal.timeout(10000)})}}):null,username:config.username,password:config.password,secret:config.tokenSecret});
const productSales = storiesSupabase ? createProductSalesRepository(storiesSupabase, {
  loadCatalog:async()=>extractAdminState((await getAppFile()).source),
  countCompletedOrders:async()=>completedCheckpointTotal(await ownerCommunity.integrationPool())
}) : null;
const homepageBanners = storiesSupabase ? createHomepageBannersRepository(storiesSupabase, {
  bucket:config.storiesBucket,loadCatalog:async()=>extractAdminState((await getAppFile()).source)
}) : null;
let bannerHealth={state:'unchecked',checkedAt:null},dependencyProbe,lastDependencyProbe=0;
async function probePublicDependencies(){
 if(dependencyProbe)return dependencyProbe;if(Date.now()-lastDependencyProbe<5000)return;
 dependencyProbe=Promise.allSettled([paymentSystem.probeInventory?.(),(async()=>{try{await homepageBanners?.list();bannerHealth={state:homepageBanners?'ok':'unavailable',checkedAt:new Date().toISOString()};}catch{bannerHealth={state:'unavailable',checkedAt:new Date().toISOString()};}})()]).finally(()=>{lastDependencyProbe=Date.now();dependencyProbe=null;});return dependencyProbe;
}
deployment.dependencies=()=>{const catalog=runtimeCatalog.status(),stock=paymentSystem.dependencyStatus?.()||{state:'unavailable'},fresh=stamp=>stamp&&Date.now()-Date.parse(stamp)<90000;return {ready:catalog.checkoutReady&&stock.state==='ok'&&fresh(stock.checkedAt)&&bannerHealth.state==='ok'&&fresh(bannerHealth.checkedAt),catalog,prices:{state:catalog.available?'display_available':'unavailable',checkoutVerified:catalog.checkoutReady},stock:{...stock,stale:!fresh(stock.checkedAt)},banners:{...bannerHealth,stale:!fresh(bannerHealth.checkedAt)}};};
const employeeSystem=createEmployeeSystem({client:storiesSupabase,config,json,readBody,
 isAdmin:request=>getSession(request)?.role==='admin',adminMutation:requireMutationAuth,sameOrigin,
 loadCatalog:async()=>extractAdminState((await getAppFile()).source),guardLogin:request=>paymentSystem.guardLogin(request),ownerCheck:()=>ownerCommunity.verifiedOwnerId()});
// Read-only deployment gate. Missing SQL never exposes a half-working employee API.
// An explicit false is the emergency off switch; v4 adds null-safe orders and atomic ownership.
if(storiesSupabase) {
 try {
  const probe=await Promise.race([storiesSupabase.rpc('employee_system_ready'),new Promise(resolve=>setTimeout(()=>resolve({error:true}),5000))]);
  config.employeeEnabled=process.env.EMPLOYEE_PANEL_ENABLED!=='false' && !probe.error && probe.data>=4;
  config.inventoryEnabled=!probe.error && probe.data>=5;
  config.receiptValidationEnabled=false; // Receipt presence does not require a migration.
 } catch {config.employeeEnabled=false;config.inventoryEnabled=false;}
}
config.employeeEnabled=employeeSystem.enabled();
const adminPush=createAdminPush({
 pool:()=>ownerCommunity.integrationPool(),workerPool:()=>ownerCommunity.workerPool(),security:createPaymentSecurity(config),
 binding:adminSessions.scope('').binding
});
const servicePayments=createServicePayments({pool:()=>ownerCommunity.integrationPool(),workerPool:()=>ownerCommunity.workerPool(),push:adminPush});
const storiesStorageOrigin = (() => {
  try {
    return config.supabaseUrl ? new URL(config.supabaseUrl).origin : "";
  } catch {
    return "";
  }
})();
const netflixRequestGuard = createNetflixRequestGuard();
const netflixGate = createConfirmationGate({
  getAccount: (email) => netflixAccounts?.get(email),
  getCandidates: async () => [],
  verify: async () => null,
  isEnabled: async () => config.netflixVerificationEnabled
});
const netflixConfirmationEndpoint = createNetflixConfirmationEndpoint({
  gate: netflixGate,
  enabled: () => config.netflixVerificationEnabled,
  rateLimit: (request) => netflixRequestGuard.allow(request.headers["cf-connecting-ip"] || request.socket?.remoteAddress || "anonymous"),
  allowedOrigins: config.allowedOrigins
});

const apiIntegrations = config.encryptionKey && config.tokenSecret && process.env.COMMUNITY_OWNER_ENABLED==='true'
  ? createApiIntegrations({
    pool:()=>ownerCommunity.integrationPool(),security:createPaymentSecurity(config),
    origins:process.env.SUPPLIER_API_ORIGINS,callbackUrl:new URL('/api/webhooks/epinby',process.env.RENDER_EXTERNAL_URL||'https://mirpanel-frankfurt.onrender.com').href,
    loadCatalog:async()=>extractAdminState((await getAppFile()).source),
    onStockChanged:sku=>paymentSystem.supplierStock?.invalidate(sku)
  }) : null;

const staffCustomerView=createCustomerView({
 staff:true,
 authorize:request=>ownerCommunity.supportPreviewActor(request).catch(e=>{if(e.status===403)return null;throw e;}),
 mutation:(request,response)=>request.headers.origin==='https://mirpanel.com'||(json(response,403,{error:'Sorğunun mənbəyi uyğun deyil.'}),false),
 sessionBinding:request=>getCookies(request)['__Secure-mirpanel_owner.session_token']||getCookies(request)['mirpanel_owner.session_token'],
 open:(actor,target)=>ownerCommunity.customerViewOpen(actor,target),
 read:(target,path)=>ownerCommunity.customerViewRead(target,path,{security:createPaymentSecurity(config),store:paymentSystem.store,staff:true}),
 store:(action,id,value)=>ownerCommunity.customerViewGrant(action,id,value),
 json
});
const customerManagement=createCustomerManagement({
 pool:()=>ownerCommunity.integrationPool(),shop:paymentSystem.shop,secret:config.tokenSecret,
 authorize:async(req,g)=>g.identity.surface==='storefront'?storefrontView.authorized(req,g):getSession(req)?.role==='admin'&&(await adminSessions.read(getCookies(req).mirpanel_session))?.role==='admin'&&await ownerCommunity.verifiedOwnerId()===g.owner,
 withCustomer:(target,fn,delegation)=>ownerCommunity.withManagedCustomer(target,fn,delegation),
 read:(target,path)=>ownerCommunity.customerViewRead(target,path,{security:createPaymentSecurity(config),store:paymentSystem.store,purchaseMethods:process.env.EPOINT_PRODUCT_PURCHASES_ENABLED==='true'?epointPurchaseMethods(process.env):{}}),
 epoint:async(pool,user,path,input,query)=>{
  if(path==='/api/payments/epoint/start')return startEpointCheckout(pool,user,input);
  if(path==='/api/payments/epoint/leave')return leaveEpointPayment(pool,user,input.ref);
  if(!query.get('ref'))return {methods:epointMethods(process.env),purchaseMethods:process.env.EPOINT_PRODUCT_PURCHASES_ENABLED==='true'?epointPurchaseMethods(process.env):{}};
  const ref=query.get('ref');await readEpointCheckout(pool,user,ref);await reconcileEpoint(pool,ref,{user}).catch(()=>{});return readEpointPayment(pool,user,ref);
 }
});
const storefrontView=createStorefrontView({
 store:(action,id,value)=>ownerCommunity.customerViewGrant(action,id,value),
 authorize:async g=>(await adminSessions.readHash(g.binding))?.role==='admin'&&await ownerCommunity.verifiedOwnerId()===g.owner,
 read:(target,path,input)=>ownerCommunity.customerViewRead(target,path,{security:createPaymentSecurity(config),store:paymentSystem.store,input,purchaseMethods:process.env.EPOINT_PRODUCT_PURCHASES_ENABLED==='true'?epointPurchaseMethods(process.env):{}}),
 manage:customerManagement,readBody,json
});
const customerView=createCustomerView({
 storefront:true,
 authorize:async request=>getSession(request)?.role==='admin'?ownerCommunity.verifiedOwnerId():null,
 mutation:requireMutationAuth,
 sessionBinding:request=>getCookies(request).mirpanel_session,
 open:(owner,target,mode)=>ownerCommunity.customerViewOpen(owner,target,mode),
 manage:customerManagement,
 read:(target,path,input)=>ownerCommunity.customerViewRead(target,path,{security:createPaymentSecurity(config),store:paymentSystem.store,input,purchaseMethods:process.env.EPOINT_PRODUCT_PURCHASES_ENABLED==='true'?epointPurchaseMethods(process.env):{}}),
 end:(owner,target,reason)=>ownerCommunity.customerViewEnd(owner,target,reason),
 store:(action,id,value)=>ownerCommunity.customerViewGrant(action,id,value),
 json
});

// Team panels v2 data (profiles, templates, quick questions, order info requests). New tables only.
const teamV2=createTeamV2(()=>ownerCommunity.integrationPool(),{security:createPaymentSecurity(config),loadCatalog:async()=>extractAdminState((await getAppFile()).source)});
const teamSellerFinance=createSellerFinance({getPool:()=>ownerCommunity.integrationPool(),
 loadCatalog:async()=>extractAdminState((await getAppFile()).source),
 security:createPaymentSecurity(config),secret:config.tokenSecret,onDelivered:()=>{sellerStockChanged();return ownerCommunity.wakeOrderMail();}});
// Customer side of "Problem bildir" and the support widget quick questions.
async function teamCustomerApi(request,response){
  const u=new URL(request.url,'http://local'),p=u.pathname;
  const send=(status,data)=>{response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(data));return true;};
  const crossSite=request.headers['sec-fetch-site']==='cross-site';
  try{
    if(p==='/api/payments/support/quick-questions'&&request.method==='GET'){const q=await teamV2.questions();return send(200,{questions:q.map(x=>({id:x.id,az:x.az,en:x.en,kind:x.kind}))});}
    const update=p.match(/^\/api\/payments\/my-orders\/([0-9a-f-]{36})\/info-request$/);
    if(p!=='/api/payments/my-orders/info-requests'&&!update)return false;
    if(crossSite)return send(403,{error:'Sorğunun mənbəyi icazəli deyil.'});
    const who=await ownerCommunity.orderHistory(request).catch(()=>null);if(!who?.userId)return send(401,{error:'Hesabınıza daxil olun.'});
    if(p==='/api/payments/my-orders/info-requests'&&request.method==='GET')return send(200,{requests:await teamV2.customerRequests(who.userId)});
    if(update&&request.method==='POST'){
      if(!/application\/json/i.test(request.headers['content-type']||''))return send(415,{error:'Sorğu düzgün deyil.'});
      let b={};try{b=JSON.parse((await readRawBody(request,20000)).toString('utf8')||'{}');}catch{return send(400,{error:'Sorğu düzgün deyil.'});}
      return send(200,await teamV2.customerUpdate(who.userId,update[1],b));
    }
    return send(405,{error:'Metod dəstəklənmir.'});
  }catch(e){return send(e.status||503,{error:e.status?e.message:'Hazırda mümkün olmadı.'});}
}

// Team (staff / seller) panels. Created lazily: owner admin keeps working if the secret is missing.
let teamHttpInstance;
function teamHttp(){
 if(teamHttpInstance!==undefined)return teamHttpInstance;
 const secret=process.env.TEAM_SESSION_SECRET||config.tokenSecret;
 try{teamHttpInstance=createTeamHttp({renewalRead:async (input,products)=>adminScheduledRenewals(await ownerCommunity.integrationPool(),extractAdminState((await getAppFile()).source),input,null,{products,privateRead:true}),serve:serveFile,store:createTeamStore(()=>ownerCommunity.integrationPool()),sellerAccountsChanged:()=>ownerCommunity.sellerAccountsChanged(),v2:teamV2,finance:teamSellerFinance,sellerBalance:createSellerBalance({getPool:()=>ownerCommunity.integrationPool(),enqueueTopUp:input=>ownerCommunity.sendSellerBalanceTopUp(input)}),settings:teamSettings,identity:createTeamIdentity({getPool:()=>ownerCommunity.integrationPool(),secret:config.encryptionKey}),registryDecember:async input=>{const pool=await ownerCommunity.integrationPool(),security=createPaymentSecurity(config);return input===null?registryDecemberFix(pool,security):applyRegistryDecemberFix(pool,security,input);},registryHistory:async input=>{const pool=await ownerCommunity.integrationPool(),security=createPaymentSecurity(config);return input?applyRegistryStockHistory(pool,security,input):registryStockHistoryPreview(pool,security);},registryRenew:async input=>renewRegistryManually(await ownerCommunity.integrationPool(),input),registry:async()=>registryTable(await ownerCommunity.integrationPool(),createPaymentSecurity(config)),wakeProblemMail:()=>ownerCommunity.wakeOrderMail(),secret,secure:config.secureCookie||config.adminBaseUrl.startsWith('https://'),json,readRawBody,sameOrigin,safeEqual,getOrder:id=>paymentSystem.store.getOrder(id),isOwnerSession:async req=>getSession(req)?.role==='admin'&&!getSession(req).team&&!!await ownerCommunity.verifiedOwnerId(),ownerMutation:(req,res)=>!!requireMutationAuth(req,res),rate:req=>paymentSystem.guardLogin(req)});}
 catch{console.warn('TEAM_PANEL_DISABLED');teamHttpInstance=null;}
 return teamHttpInstance;
}

function serveFile(response, name, extraHead = '') {
  const file = path.join(publicDir, name);

  if (!file.startsWith(publicDir) || !fs.existsSync(file)) {
    return json(response, 404, { error: "Fayl tapılmadı." });
  }

  response.writeHead(200, {
    "Content-Type": mime[path.extname(file)] || "application/octet-stream",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Content-Security-Policy": `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:${name==='admin.html'&&storiesStorageOrigin ? ` ${storiesStorageOrigin}` : ''}; media-src 'self' blob: https:; connect-src 'self'${storiesStorageOrigin ? ` ${storiesStorageOrigin}` : ""}; frame-src 'self'${name==='admin.html'&&storiesStorageOrigin ? ` ${storiesStorageOrigin}` : ''}; frame-ancestors '${name==='panel-services-admin.html'?'self':'none'}'; base-uri 'none'; form-action 'self'`
  });

  if(['admin.html','admin-users.html','workforce-admin.html'].includes(name)){
    const notification = name === 'admin.html' ? '' : '<script defer src="/admin-topup-notification.js?v=xo-1" data-auto-start></script><script type="module" src="/admin-private-support.js?v=ss-1"></script>';
    // extraHead is only passed for team sessions: they also skip the owner-only panel services frame.
    const page=extraHead?fs.readFileSync(file,'utf8').replace(/<iframe title="Panel xidmətləri[^>]*><\/iframe>/,'').replace('href="/admin.webmanifest"','href="/team.webmanifest"'):fs.readFileSync(file,'utf8');
    return response.end(page.replace('<head>',()=>'<head>'+extraHead).replace('</head>','<script src="/admin-live-list.js?v=sk-1"></script><script src="/admin-draft.js?v=idle-20261027-1"></script><script defer src="/admin-session.js?v=order-fields-batch-1"></script>'+notification+'</head>'));
  }
  if (name === "manual-stock-admin.html") {
    return response.end(fs.readFileSync(file, "utf8").replace("</body>", '<script src="/admin-topup-notification.js?v=xo-1" data-auto-start></script></body>'));
  }
  fs.createReadStream(file).pipe(response);
}

import {runForRoute} from './database-pool.mjs';
import {routeSummary,countFailure} from './route-stats.mjs';
import {memoryLine,memoryHighLine} from './memory-stats.mjs';
let panelRequests=0;
const panelStats=setInterval(()=>{console.info('DATABASE_PANEL_REQUESTS',panelRequests);panelRequests=0;forgetExpiredSessions();console.info('DATABASE_ROUTES',JSON.stringify(routeSummary()));console.info('SERVER_MEMORY',memoryLine());const high=memoryHighLine();if(high)console.warn('SERVER_MEMORY_HIGH',high);},60000);
panelStats.unref();
const server = http.createServer((request,response)=>runForRoute(request.url.split('?')[0],async()=>{
  response.once('finish',()=>{if(response.statusCode>=500)countFailure(request.url,response.statusCode);});
  try {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    const pathname = requestUrl.pathname;
    if(/^\/api\/(?:team|admin|employee|community\/(?:staff|support-workspace))(?:\/|$)/.test(pathname))panelRequests++;
    if(pathname==='/internal/egress-stats'){
      response.setHeader('Cache-Control','private, no-store');
      if(request.method!=='GET')return json(response,405,{error:'GET tələb olunur.'});
      if(request.headers['sec-fetch-site']==='cross-site')return json(response,403,{error:'İcazə yoxdur.'});
      const adminId=getCookies(request).mirpanel_session;
      const owner=adminId?await adminSessions.read(adminId):null;
      if(owner?.role!=='admin'||owner.team)return json(response,403,{error:'İcazə yoxdur.'});
      return json(response,200,egressStats());
    }
    if(pathname==='/healthz'&&['GET','HEAD'].includes(request.method)){
      const ready=startup.ready();
      response.setHeader('Cache-Control','no-store');
      return json(response,ready?200:503,{ready});
    }
    const unavailable=deployment.workers&&startupUnavailable(pathname,startup.ready());
    if(unavailable){
      response.setHeader('Retry-After','30');
      response.setHeader('Cache-Control','no-store');
      return json(response,503,unavailable);
    }
    if(await storefrontView(request,response,pathname))return;
    if(previewMutationBlocked(request))return json(response,403,{error:'Admin önbaxışı real əməliyyat yarada bilməz.',code:'PREVIEW_WRITE_BLOCKED'});
    if(pathname==='/__deployment/readiness'&&request.method==='GET'&&!deployment.standby){await Promise.allSettled([runtimeCatalog.refresh(),probePublicDependencies()]);const dependencies=deployment.dependencies();return json(response,dependencies.ready?200:503,{ready:dependencies.ready,dependencies});}
    if(deployment.guard(request,response))return;
    const staffRestrictedPath=/^\/(?:admin(?:[./]|$)|api\/(?:admin|employee)\/|employee(?:\/|$))/.test(pathname)||pathname.startsWith('/api/')&&!['GET','HEAD','OPTIONS'].includes(request.method)&&!pathname.startsWith('/api/auth/')&&!pathname.startsWith('/api/community/staff/')&&!pathname.startsWith('/api/community/support/')&&!pathname.startsWith('/api/community/support-workspace/')&&!pathname.startsWith('/api/community/support-view/');
    if(staffRestrictedPath&&/(?:__Secure-)?mirpanel_owner\.session_token=/.test(request.headers.cookie||'')){
      try{if(await ownerCommunity.staffRestricted(request))return json(response,403,{error:'İşçi hesabı yalnız istifadəçi, balans və sifariş məlumatlarını oxuya bilər.'});}
      catch{return json(response,503,{error:'İşçi icazəsi hazırda yoxlanılmır.'});}
    }
    if(pathname==='/destek-isci'&&request.method==='GET'){
      const html=await fs.promises.readFile(new URL('./community/support-workspace.html',import.meta.url));
      response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','X-Robots-Tag':'noindex,nofollow','Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
      return response.end(html);
    }
    if(pathname.startsWith('/api/community/support-workspace/')){
      response.setHeader('Cache-Control','private,no-store');
      try{return json(response,200,await ownerCommunity.supportWorkspace(request,pathname.slice('/api/community/support-workspace'.length),requestUrl.searchParams));}
      catch(e){return json(response,e.status||503,{error:e.status?e.message:'Dəstək paneli müvəqqəti əlçatan deyil.'});}
    }
    if(pathname==='/isci'||pathname==='/profil'&&requestUrl.searchParams.get('tab')==='isci'){
      if(request.method!=='GET')return json(response,405,{error:'Yalnız oxuma üçün.'});
      response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','X-Robots-Tag':'noindex,nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});return response.end(staffHTML);
    }
    if(pathname.startsWith('/api/community/staff/')){
      try{return json(response,200,await staffRequest(ownerCommunity,request,requestUrl));}
      catch(e){return json(response,e.status||503,{error:e.status?e.message:'İstifadəçi məlumatı hazırda alınmır.'});}
    }
    if(deployment.standby&&pathname==='/__deployment/probe'){
      const {readOnlyDeploymentProbe}=await import('./deployment-probe.mjs');
      return json(response,200,await readOnlyDeploymentProbe(process.env,()=>getAppFile()));
    }
    if(/^\/api\/payments\/epoint\/google-pay-preview(?:\/(?:start|status))?$/.test(pathname)||(['/api/payments/epoint/start','/api/payments/epoint/status'].includes(pathname)&&requestUrl.searchParams.get('preview')==='google')){
      try{
        const start=pathname.endsWith('/start');
        if(request.method!==(start?'POST':'GET'))return json(response,405,{error:'Sorğu üsulu düzgün deyil.'});
        if(start&&(request.headers.origin!=='https://mirpanel.com'||request.headers['sec-fetch-site']==='cross-site'))return json(response,403,{error:'Sorğu mənbəyi icazəli deyil.'});
        const user=await previewOwner(ownerCommunity,request);
        if(pathname.endsWith('/status')&&requestUrl.searchParams.get('screen')!=='1'){
          const ref=requestUrl.searchParams.get('ref');
          if(!ref)return json(response,200,{accountId:user,requestId:googlePreviewRef(user),enabled:false,methods:{'google-pay':true}});
          if(!/^[0-9a-f-]{36}$/.test(ref))return json(response,400,{error:'Sorğu nömrəsi düzgün deyil.'});
          const {pool}=await ownerCommunity.shopContext({headers:{}});
          return json(response,200,await readGooglePreview(pool,user,ref));
        }
        if(!start){response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','X-Robots-Tag':'noindex,nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-src https://epoint.az; frame-ancestors 'none'; base-uri 'none'"});return response.end(googlePreviewHTML);}
        if(String(request.headers['content-type']).split(';')[0]!=='application/json')return json(response,415,{error:'JSON tələb olunur.'});
        let body;try{body=JSON.parse((await readRawBody(request,1024)).toString('utf8'));}catch{return json(response,400,{error:'Sorğu düzgün deyil.'});}
        const {pool}=await ownerCommunity.shopContext({headers:{}});
        return json(response,200,await startGooglePreview(pool,user,body));
      }catch(e){return json(response,e.status||503,{error:e.status?e.message:'Yoxlama hazırda açılmır.'});}
    }
    if(['/api/payments/epoint/widget-issue','/api/payments/epoint/leave','/api/payments/epoint/start','/api/payments/epoint/status','/api/payments/epoint/apple-checkout','/api/payments/epoint/checkout','/api/payments/epoint/return'].includes(pathname)){
      const start=pathname.endsWith('/start'),leave=pathname.endsWith('/leave'),issue=pathname.endsWith('/widget-issue'),method=start||leave||issue?'POST':'GET';
      if(request.method!==method)return json(response,405,{error:method+' tələb olunur.'},{Allow:method});
      if((start||leave||issue)&&(request.headers.origin!=='https://mirpanel.com'||request.headers['sec-fetch-site']==='cross-site'))return json(response,403,{error:'Sorğunun mənbəyi icazəli deyil.'});
      const ref=requestUrl.searchParams.get('ref');
      const methods=epointMethods(process.env);
      if(!start&&!ref&&pathname.endsWith('/status')){
        let walletError=false;
        if(methods.m10||methods.birbank){
          try{const wallets=await epointWallets();methods.m10=methods.m10&&!!wallets.m10;methods.birbank=methods.birbank&&!!wallets.birbank;}
          catch{methods.m10=false;methods.birbank=false;walletError=true;}
        }
        return json(response,200,{enabled:methods.card,methods,purchaseMethods:process.env.EPOINT_PRODUCT_PURCHASES_ENABLED==='true'?{...epointPurchaseMethods(process.env),m10:methods.m10,birbank:methods.birbank}:{},walletError,limits:epointLimits});
      }
      if(start&&!Object.values(methods).some(Boolean))return json(response,503,{error:'Epoint ilə balans artırma aktiv deyil.'});
      try{
        const user=await ownerCommunity.checkoutAccount(request,{verified:start});
        if(!user)return json(response,401,{error:'Hesabınıza daxil olun.'});
        const {pool}=await ownerCommunity.shopContext({headers:{}});
        if(issue){if(String(request.headers['content-type']).split(';')[0]!=='application/json')return json(response,415,{error:'JSON tələb olunur.'});let body;try{body=JSON.parse((await readRawBody(request,1024)).toString('utf8'));}catch{return json(response,400,{error:'Sorğu düzgün deyil.'});}return json(response,200,await recordWidgetIssue(pool,user,body));}
        if(leave){if(String(request.headers['content-type']).split(';')[0]!=='application/json')return json(response,415,{error:'JSON tələb olunur.'});let body;try{body=JSON.parse((await readRawBody(request,1024)).toString('utf8'));}catch{return json(response,400,{error:'Sorğu düzgün deyil.'});}return json(response,200,await leaveEpointPayment(pool,user,body.ref));}
        if(pathname.endsWith('/return'))return json(response,200,await resolveEpointReturn(pool,user));
        if(!start){
          // Read ownership before initiating any provider lookup.
          const reader=pathname.endsWith('/apple-checkout')?readAppleCheckout:pathname.endsWith('/checkout')?readEpointPayment:readEpointCheckout;
          const current=await reader(pool,user,ref);
          if(current.status!=='success')await reconcileEpoint(pool,ref,{user}).catch(()=>{});
          return json(response,200,await reader(pool,user,ref));
        }
        if(String(request.headers['content-type']).split(';')[0]!=='application/json')return json(response,415,{error:'JSON tələb olunur.'});
        const raw=await readRawBody(request,1024);
        let body;try{body=JSON.parse(raw.toString('utf8'));}catch{return json(response,400,{error:'Ödəniş sorğusu düzgün deyil.'});}
        if(!walletMethodAllowedForUserAgent(body?.method,request.headers['user-agent']))return json(response,400,{error:WALLET_DEVICE_ERROR});
        return json(response,200,await startEpointCheckout(pool,user,body));
      }catch(error){
        const status=Number.isInteger(error.status)&&error.status>=400&&error.status<=599?error.status:503;
        return json(response,status,{error:error.status?error.message:'Epoint hazırda cavab vermir. Ödənişin vəziyyətini yoxlayın.',...(['CHECKOUT_LOGIN_REQUIRED','CHECKOUT_EMAIL_UNVERIFIED'].includes(error.code)?{code:error.code}:{})});
      }
    }
    if(pathname==='/api/payments/epoint/result'){
      let verifiedResult;
      if(request.method!=='POST')return json(response,405,{error:'POST tələb olunur.'},{Allow:'POST'});
      try{
        const result=verifyEpointResult(await readRawBody(request,65536),request.headers['content-type'],process.env.EPOINT_PRIVATE_KEY?.trim());
        verifiedResult={ref:result.id,transaction:result.transaction,providerStatus:result.status,...(result.status==='success'?{}:result.diagnostics)};
        const {pool}=await ownerCommunity.shopContext({headers:{}});
        try{await acceptEpointResult(pool,result);}catch(error){
          if(['failed','error','returned'].includes(result.status))await captureEpointIdentifiers(pool,result.id,result.evidence);
          throw error;
        }
        await captureEpointIdentifiers(pool,result.id,result.evidence);
        console.info('EPOINT_RESULT',JSON.stringify({...verifiedResult,signatureVerified:true,httpStatus:200}));
        return json(response,200,{ok:true});
      }catch(error){
        const status=Number.isInteger(error.status)&&error.status>=400&&error.status<=599?error.status:503;
        console.warn('EPOINT_RESULT',JSON.stringify({...verifiedResult,signatureVerified:!!verifiedResult,httpStatus:status}));
        return json(response,status,{error:status===503?'Epoint nəticəsi hazırda emal olunmur.':error.message},status===503?{'Retry-After':'60'}:{});
      }
    }
    if(pathname==='/api/webhooks/epinby'){
      if(request.method!=='POST')return json(response,405,{error:'POST tələb olunur.'});
      if(!apiIntegrations)return json(response,503,{error:'Xidmət hazır deyil.'});
      try{return json(response,200,await apiIntegrations.epinbyOrders.webhook(await readRawBody(request,262144),request.headers));}
      catch(error){return json(response,error.status||503,{error:error.status?error.message:'Bildiriş saxlanılmadı.'});}
    }
    const teamPanelPrefix='/api/team/panel/';
    const teamPanel=pathname.startsWith(teamPanelPrefix);
    const teamRoute=pathname==='/team'||pathname.startsWith('/team/')||pathname.startsWith('/api/team/');
    if(teamRoute)request.headers.cookie=String(request.headers.cookie||'').split(';').filter(part=>!part.trim().startsWith('mirpanel_session=')).join(';');
    if(await ownerCommunity.handle(request,response))return;
    const adminId=teamRoute?null:getCookies(request).mirpanel_session;
    if(adminId){
      const valid=await adminSessions.read(adminId);
      if(valid){
        const local=sessions.get(adminId)||{preview:null,draft:null,pendingUploads:new Map()};
        Object.assign(local,valid);sessions.set(adminId,local);request.adminSession=local;
        // Background reads never renew idle expiry. Mutations need same-origin CSRF.
        const userNavigation=request.method==='GET'&&['/admin.html','/admin/users','/admin/workforce','/admin/api-integrations','/admin'].includes(pathname)&&request.headers['sec-fetch-user']==='?1'&&request.headers['sec-fetch-mode']==='navigate'&&['same-origin','none'].includes(request.headers['sec-fetch-site']);
        if(userNavigation||!['GET','HEAD','OPTIONS'].includes(request.method)&&sameOrigin(request)&&safeEqual(request.headers['x-csrf-token'],local.csrfToken)){
          const renewed=await adminSessions.touch(adminId);
          if(!renewed){request.adminSession=null;sessions.delete(adminId);}
          else {Object.assign(local,renewed);if(getCookies(request).mirpanel_session_only!=='1')response.setHeader('Set-Cookie',sessionCookie(adminId));}
        }
      }else sessions.delete(adminId);
    }
    if(pathname==='/api/admin/community/generate-user-password'||teamPanel&&'/api/'+pathname.slice(teamPanelPrefix.length)==='/api/admin/community/generate-user-password'){
      response.setHeader('Cache-Control','private, no-store');
      if(teamPanel||getSession(request)?.role!=='admin')return json(response,403,{error:'Yalnız sahib üçün.'});
    }
    const team=teamHttp();
    if(pathname==='/api/team/support-push'||pathname==='/api/team/logout'&&request.method==='POST'){
      const member=await team?.session(request);
      const sessionToken=member?.csrfToken;
      if(pathname==='/api/team/support-push'){
        if(member?.role!=='staff')return json(response,member?.role?403:401,{error:'Canlı dəstək icazəsi tələb olunur.'});
        if(!['GET','POST'].includes(request.method))return json(response,405,{error:'Əməliyyat dəstəklənmir.'});
        if(request.method==='POST'&&(!sameOrigin(request)||!safeEqual(request.headers['x-csrf-token'],sessionToken)))return json(response,403,{error:'Təhlükəsizlik tokeni düzgün deyil.'});
        const owner=await ownerCommunity.verifiedOwnerId();
        if(!owner)return json(response,403,{error:'Bildiriş açıq deyil.'});
        try{return await adminPush.handle({request,response,scope:adminSessions.scope(member.token),owner,team:member,json,body:readBody});}
        catch(error){return json(response,error.status||503,{error:error.status===400?error.message:'Bildiriş xidməti hazır deyil. Yenidən cəhd edin.'});}
      }
      if(member?.role==='staff'){
        if(!sameOrigin(request)||!safeEqual(request.headers['x-csrf-token'],sessionToken))return json(response,403,{error:'Təhlükəsizlik tokeni düzgün deyil.'});
        await adminPush.removeSession(member.token);
      }
    }
    if(teamPanel){
      if(!team)return json(response,503,{error:'Komanda xidməti hazır deyil.'});
      const scopedPath='/api/'+pathname.slice(teamPanelPrefix.length);
      request.url=scopedPath+requestUrl.search;
      const gated=await team.gate(request,response,scopedPath);
      if(gated?.handled)return;
      if(!gated?.session)return json(response,401,{error:'Komanda sessiyası tələb olunur.'});
      request.adminSession=gated.session;
      return handleApi(request,response);
    }
    if(team&&await team.handle(request,response,pathname))return;

    if(await staffCustomerView(request,response))return;
    if(await customerView(request,response))return;
    // The isolated customer preview runs on the admin origin too. Serve the
    // same checked-in presentation assets, without starting the customer shell.
    if(['/cart-ready.js','/request-lifecycle.mjs','/request-recovery.js','/browser-orders.js','/browser-orders.css','/order-card-presentation.mjs','/account-kit.mjs','/account-design.css','/delivery-message.mjs','/checkout-sounds.js','/notification-sounds.js','/sounds/admin-mesaj.mp3','/sounds/musteri-mesaj.mp3','/sounds/yeni-sifaris.mp3','/top-notifications.js','/top-notifications.css','/zoom-guide.mjs','/zoom-guide.css'].includes(pathname)){
      const file=path.join(root,'..',pathname.slice(1));
      response.writeHead(200,{'Content-Type':pathname.endsWith('.mp3')?'audio/mpeg':pathname.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':pathname.endsWith('.mp3')?'public, max-age=86400':'no-cache','X-Content-Type-Options':'nosniff'});
      response.end(fs.readFileSync(file));return;
    }
    if(pathname==='/metal-button.css'){response.writeHead(200,{'Content-Type':'text/css; charset=utf-8','Cache-Control':'no-cache'});return response.end(fs.readFileSync(path.join(root,'../metal-button.css')));}
    if(['/admin.webmanifest','/team.webmanifest','/panel-login.webmanifest'].includes(pathname))return serveFile(response,pathname.slice(1));
    if(pathname==='/admin-push-worker.js')return serveFile(response,'admin-push-worker.js');
    if(pathname==='/admin-phone-push.css')return serveFile(response,'admin-phone-push.css');
    if(/^\/push-icon(?:-180|-192|-512)?\.png$/.test(pathname)){
      response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public,max-age=86400'});
      return response.end(fs.readFileSync(path.join(root,'public',pathname==='/push-icon.png'?'push-icon-192.png':pathname.slice(1))));
    }
    if (pathname.startsWith("/api/")) {
      return await handleApi(request, response);
    }

    if (pathname === "/" || pathname === "/login.html") {
      if(requestUrl.searchParams.get('app')==='1'&&!requestUrl.searchParams.has('next')){
        const member=await team?.session(request);
        const target=getSession(request)?.role==='admin'?'/admin.html':member?.role?'/team':null;
        if(target){response.writeHead(302,{Location:target,'Cache-Control':'no-store'});return response.end();}
      }
      return serveFile(response, "login.html");
    }
    if (pathname === '/admin/api-integrations') {
      if (!getSession(request)) {
        response.writeHead(302,{Location:'/login.html','Cache-Control':'no-store'});
        return response.end();
      }
      if (getSession(request)?.role!=='admin') return json(response,403,{error:'Admin icazəsi tələb olunur.'});
      response.writeHead(302,{Location:'/admin.html#apiIntegrations','Cache-Control':'no-store'});
      return response.end();
    }
    if (pathname === "/admin" || pathname === "/admin.html") {
      if (!getSession(request)) {
        const next = requestUrl.search ? `&next=${encodeURIComponent(`/admin.html${requestUrl.search}`)}` : "";
        response.writeHead(302, { Location: `/login.html?reason=session_required${next}`, "Cache-Control": "no-store" });
        return response.end();
      }
      if (pathname === "/admin") {
        response.writeHead(302, { Location: `/admin.html${requestUrl.search}`, "Cache-Control": "no-store" });
        return response.end();
      }
      return serveFile(response, "admin.html");
    }
    if(['/employee/stock','/employee/stock/login'].includes(pathname)){
      if(pathname==='/employee/stock/login')return serveFile(response,'manual-stock-login.html');
      if(!await employeeSystem.session(request)){response.writeHead(302,{Location:'/employee/stock/login','Cache-Control':'no-store'});return response.end();}
      return serveFile(response,'manual-stock.html');
    }
    if(pathname==='/admin/employee-stock'){
      if(await employeeSystem.blockAdmin(request,response))return;
      if(!requireAuth(request,response))return;
      if(getSession(request)?.role!=='admin'||!await ownerCommunity.verifiedOwnerId())return json(response,403,{error:'Yalnız sahib-admin üçün.'});
      return serveFile(response,'manual-stock-admin.html');
    }
    if(['/manual-stock.js','/manual-stock.css','/manual-stock-login.js'].includes(pathname))return serveFile(response,pathname.slice(1));
    if (['/employee','/employee/','/employee/login'].includes(pathname)) {
      if(pathname==='/employee/login') return serveFile(response,'employee-login.html');
      const employeeSession=await employeeSystem.session(request);if(!employeeSession){response.writeHead(302,{Location:'/employee/login','Cache-Control':'no-store'});return response.end();}
      if(employeeSession.account.manual_only){response.writeHead(302,{Location:'/employee/stock','Cache-Control':'no-store'});return response.end();}
      if(!employeeSystem.enabled()) return json(response,503,{error:'İşçi paneli hələ aktiv deyil.'});
      return serveFile(response,'employee.html');
    }
    if(pathname==='/admin/workforce'){
      response.writeHead(302,{Location:'/admin/isci-stok-maas'+requestUrl.search,'Cache-Control':'no-store'});
      return response.end();
    }
    if(pathname==='/admin/isci-stok-maas'){
      if(await employeeSystem.blockAdmin(request,response))return;
      if(!getSession(request)){
        response.writeHead(302,{Location:'/login.html?next='+encodeURIComponent('/admin/isci-stok-maas'+requestUrl.search),'Cache-Control':'no-store'});
        return response.end();
      }
      if(!requireAuth(request,response))return;
      return serveFile(response,'workforce-admin.html');
    }
    if(['/employee.js','/employee.css','/employee-login.js','/receipt-analysis-view.js'].includes(pathname))return serveFile(response,pathname.slice(1));
    if(pathname.startsWith('/admin')&&await employeeSystem.blockAdmin(request,response))return;
    if(pathname==='/package-sort.js'){if(!requireAuth(request,response))return;return serveFile(response,'package-sort.js');}
    if(['/panel-services-admin.html','/panel-services-admin.js','/unified-delivery-admin.js','/order-cost-editor.js'].includes(pathname)){
      if(!requireAuth(request,response))return;if(getSession(request)?.role!=='admin')return json(response,403,{error:'Yalnız admin üçün.'});return serveFile(response,pathname.slice(1));
    }
    if(['/mail-monitor-admin.js','/admin-private-support.js','/influencer-live-admin.js','/influencer-preview-interactive.js','/influencer-preview-interactive.css','/influencer-preview.js','/influencer-preview.css','/admin-community-panel.js','/admin-community-panel.css','/admin-chat-view.js','/admin-wallet-users.js','/admin-staff-support.js','/admin-user-orders.js','/admin-wallet-users.css','/admin-user-controls.js','/admin-shop.js','/admin-topup-finance.css'].includes(pathname)){
      if(!requireAuth(request,response))return;
      if(getSession(request)?.role!=='admin')return json(response,403,{error:'Yalnız admin üçün.'});
      return serveFile(response,pathname.slice(1));
    }
    if(['/admin/users','/admin-users.js','/admin-users.css'].includes(pathname)){
      const session=getSession(request);
      if(!session){if(pathname==='/admin/users'){response.writeHead(302,{Location:'/login.html?reason=session_required','Cache-Control':'no-store'});return response.end();}return json(response,401,{error:'Admin sessiyası tələb olunur.'});}
      if(session.role!=='admin')return json(response,403,{error:'Bu bölmə yalnız adminə açıqdır.'});
      if(pathname==='/admin/users'){response.writeHead(302,{Location:'/admin.html#communityUsers','Cache-Control':'no-store'});return response.end();}
      return serveFile(response,pathname==='/admin/users'?'admin-users.html':pathname.slice(1));
    }

    if (pathname === "/admin/review") {
      const token = String(requestUrl.searchParams.get("token") || "");
      const destination = getSession(request)
        ? `/admin.html?reviewToken=${encodeURIComponent(token)}`
        : `/login.html?next=${encodeURIComponent(`/admin.html?reviewToken=${token}`)}`;
      response.writeHead(302, { Location: destination, "Cache-Control": "no-store" });
      return response.end();
    }

    // SEO files belong to the public site (Cloudflare Pages). The admin origin is never indexed.
    if (["/robots.txt", "/sitemap.xml", "/llms.txt"].includes(pathname)) {
      if (pathname === "/robots.txt") {
        response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" });
        return response.end("User-agent: *\nDisallow: /\n\nSitemap: https://mirpanel.com/sitemap.xml\n");
      }
      response.writeHead(301, { Location: "https://mirpanel.com" + pathname, "Cache-Control": "public, max-age=3600" });
      return response.end();
    }
    if (["/admin-confirmation-editor.css", "/admin-confirmation-editor.js", "/sellers-admin.css", "/sellers-admin.js", "/package-cost-admin.js", "/api-integrations.js", "/admin-live-list.js", "/admin-session.js", "/admin-draft.js", "/admin.css", "/admin-mobile-menu.css", "/admin-mobile-menu.js", "/admin.js", "/admin-order-guide.js", "/product-sales-admin.js", "/product-plan-utils.mjs", "/login.js", "/panel-login.css", "/panel-login-language.js", "/mirpanel-ai-logo.svg", "/owner-panel-language.js", "/admin-stock-save-fix.js", "/cms-admin.js", "/service-payments.js", "/service-payments.css", "/homepage-banners-admin.js", "/payment-admin.js", "/delivered-account-panel.js", "/delivered-account-panel.css", "/employee-review-admin.js", "/stories-admin.js", "/admin-mobile-menu.js", "/ready-stock-admin.js", "/netflix-account-restock.js", "/netflix-stock-paste.js", "/netflix-registry-admin.js", "/netflix-sheet-import-admin.js", "/admin-dashboard.js", "/ready-stock-browser.js", "/problem-stock-admin.js", "/problem-stock-modal.css", "/ready-stock-admin.css", "/admin-topup-notification.js", "/10-mirpanel-imzasi.wav"].includes(pathname)) {
      return serveFile(response, pathname.slice(1));
    }

    if(pathname==='/package-profit-preview.js')return serveFile(response,'package-profit-preview.js');
    if(pathname==='/order-status-share.js')return serveFile(response,'order-status-share.js');
    if(pathname==='/completed-order-refund.js')return serveFile(response,'completed-order-refund.js');
    if(pathname==='/cancellation-message-form.js')return serveFile(response,'cancellation-message-form.js');
    if(pathname==='/refund-dialog.css')return serveFile(response,'refund-dialog.css');
    return json(response, 404, { error: "Səhifə tapılmadı." });
  } catch (error) {
    if(adminSessionUnavailable(request,response,error))return;
    console.error(error);
    // An answer that has already started is only closed: a second one would stop the process.
    if(response.headersSent)return response.end();
    return json(response, error.status || 500, {
      error: error.message || "Server xətası.",
      ...(error.code==='PRODUCT_URL_INVALID'?{code:error.code,field:error.field,productId:error.productId}:{}),
      ...(error.code === "GITHUB_ACCESS_FAILED" || error.code === "GITHUB_UPSTREAM_ERROR" ? { code: error.code } : {})
    });
  }
}));

const teamSettings=createTeamSettings({getPool:()=>ownerCommunity.integrationPool(),enqueueTest:(id,ref)=>ownerCommunity.queueSellerTest(id,ref),send:createOrderMailTransport(process.env,null),origin:config.adminBaseUrl});
const teamNotify=createTeamNotifyWorker({settings:teamSettings,finance:teamSellerFinance,
 dedicatedSellerNotices:process.env.ORDER_MAIL_PROVIDER==='resend',
 queueStockDigest:(id,items,sampledAt)=>ownerCommunity.queueStockDigest(id,items,sampledAt),
 readRegistry:()=>registryAccountsForNotifications(),
 readStock:async()=>ownerCommunity.readyStock(extractAdminState((await getAppFile()).source),[],null,{summary:true,titles:true})});
async function registryAccountsForNotifications(){
 const {registryAccounts}=await import('./community/netflix-registry.mjs');
 return registryAccounts(await ownerCommunity.integrationPool(),createPaymentSecurity(config));
}
const ownerEnabled=process.env.COMMUNITY_OWNER_ENABLED==='true',publicEnabled=process.env.COMMUNITY_PUBLIC_ENABLED==='true';
const worker=(name,start,stop)=>({name,start,stop});
const startup=createDeployStartup({
 async prepare(){
  if(deployment.workers&&ownerEnabled){
   await ownerCommunity.prepare();
   const pool=await ownerCommunity.integrationPool();
   await teamHttp()?.warm();
   await teamV2.ready();
   if(publicEnabled&&process.env.ORDER_MAIL_PROVIDER==='resend')await teamSettings.pool();
   if(publicEnabled)await ensurePanel(pool);
   if(publicEnabled&&process.env.NETFLIX_ROOM_SHEET_ID)await ensureSheetLease(pool);
   if(publicEnabled){
    await adminPush.prepare(pool);
    if(process.env.EPOINT_PRIVATE_KEY?.trim()){
     await ensureEpointPurchases(pool);
     await ensureEpointResults(pool);
    }
    await ensureEpointIdentifiers(pool);
   }
  }
 },
 workers:deployment.workers?[
  worker('catalog-probes',()=>{void probePublicDependencies();const timer=setInterval(()=>void probePublicDependencies(),30000);timer.unref();return ()=>clearInterval(timer);}),
  worker('payment-mail',()=>paymentSystem.start(),()=>paymentSystem.stop?.()),
  ...(ownerEnabled?[worker('admin-list-indexes',async signal=>buildAdminListIndexes(await ownerCommunity.integrationPool(),signal)),
   worker('panel',()=>panelServices.start(),()=>panelServices.stop()),
   worker('integrations',()=>apiIntegrations?.start(),()=>apiIntegrations?.stop?.())]:[]),
  ...(ownerEnabled&&publicEnabled?[
   worker('spotify-claim-expiry',()=>{let busy=false;const tick=async()=>{if(busy)return;busy=true;try{await teamSellerFinance.expireSpotify();}catch{console.warn('SPOTIFY_CLAIM_EXPIRY_FAILED');}finally{busy=false;}};const timer=setInterval(()=>void tick(),60000);timer.unref();return ()=>clearInterval(timer);}),
   worker('epoint-reconcile',()=>startEpointReconciliation(()=>ownerCommunity.integrationPool())),
   worker('epoint-purchases',()=>startEpointPurchaseWorker(()=>ownerCommunity.integrationPool(),config)),
   worker('admin-push',()=>adminPush.start(),()=>adminPush.stop()),
   worker('service-payments',()=>servicePayments.start(),()=>servicePayments.stop()),
   worker('community-mail-and-queues',signal=>ownerCommunity.startWelcomeDelivery(signal),()=>ownerCommunity.stop()),
   ...(process.env.ORDER_MAIL_PROVIDER==='resend'?[worker('team-mail',()=>teamNotify.start(),()=>teamNotify.stop())]:[]),
   ...(process.env.NETFLIX_ROOM_SHEET_ID?[worker('netflix-sheet',signal=>startNetflixSheetWorker(
    ()=>ownerCommunity.workerPool(),pool=>startSheetCustomerIdSync(pool,createPaymentSecurity(config),process.env,{signal}),{signal}))]:[])
  ]:[]),
  ...(homepageBanners?[worker('banner-bootstrap',()=>homepageBanners.list(true))]:[])
 ]:[]
});
const shutdown=installDeployShutdown(server,startup,()=>ownerCommunity.close(),{closeStreams:()=>{employeeSystem.closeStreams();return ownerCommunity.closeStreams();}});
process.once('SIGTERM',shutdown);
process.once('SIGINT',shutdown);
server.listen(config.port, () => {
  if(!deployment.workers)console.log('DEPLOYMENT_STANDBY_READ_ONLY');
  void startup.start().then(()=>{if(startup.ready()){
   console.log(`Mirpanel admin: http://localhost:${config.port}`);
   if(deployment.workers&&ownerEnabled&&publicEnabled&&process.env.RENDER==='true'&&process.env.EPOINT_PRIVATE_KEY?.trim()){
    const run=async()=>{try{const ready=await fetch('http://127.0.0.1:'+config.port+'/healthz');if(!ready.ok)return;const result=await backfillEpointIdentifiers(await ownerCommunity.workerPool());if(result)console.info('EPOINT_BACKFILL_COMPLETE',JSON.stringify({total:result.total,found:result.found,missing:result.missing}));}catch{console.warn('EPOINT_BACKFILL_FAILED');}};
    const timer=setTimeout(()=>void run(),30000);timer.unref();
   }
  }});
});

