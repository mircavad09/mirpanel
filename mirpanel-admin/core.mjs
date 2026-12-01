import vm from "node:vm";
import {epinbyProduct} from '../epinby-product.mjs';
import {randomUUID} from 'node:crypto';
import {signature,stockContract} from './employee-security.mjs';
import { normalizePlanMetadata } from './public/product-plan-utils.mjs';
import { normalizeOrderGuide } from './order-guide.mjs';

const DATA_MARKER = "const DATA";
const CONTENT_MARKER = "const ADMIN_CONTENT";
const SITE_SECTIONS_MARKER = "const SITE_SECTIONS";
const INFO_MARKER = "const INFO_TEXTS";
const UI_MARKER = "const UI";
const CMS_MARKER = "const CMS_CONTENT";

const SAFE_ICONS = new Set([
  "home", "products", "search", "info", "contact", "terms", "whatsapp",
  "sparkles", "game", "ai", "link", "image", "shield"
]);

const COMMON_TEXT_DEFAULTS = {
  available: "Mövcuddur",
  outOfStock: "Stokda yoxdur",
  selectDuration: "Müddət seçin",
  order: "Sifariş et",
  productAbout: "Məhsul haqqında",
  usageRules: "İstifadə qaydaları",
  relatedProducts: "Oxşar məhsullar",
  moreProducts: "Daha çox məhsul",
  instantDelivery: "7/24 anında təqdim edilir",
  close: "Bağla",
  confirm: "Təsdiqləyirəm",
  cancel: "Ləğv et",
  sendWhatsapp: "WhatsApp-a göndər",
  requiredField: "Bu sahə məcburidir.",
  invalidEmail: "Düzgün e-poçt ünvanı daxil edin.",
  noSearchResults: "Axtarışa uyğun məhsul tapılmadı.",
  bundleTitle: "Paket yarat",
  bundleButton: "Paket yarat"
};

function cleanText(value, fallback = "", max = 20_000) {
  return String(value ?? fallback)
    .replace(/\u0000/g, "")
    .slice(0, max);
}

function repairLegacyText(value) {
  const replacements = {
    "Д±": "ı", "Д°": "İ", "Гј": "ü", "Гњ": "Ü", "Й™": "ə",
    "ЖЏ": "Ə", "Еџ": "ş", "Ећ": "Ş", "Г§": "ç", "Г‡": "Ç",
    "Г¶": "ö", "Г–": "Ö", "Дџ": "ğ", "Дћ": "Ğ",
    "Ð”Â±": "ı", "Ð”Â°": "İ", "Ð“Ñ˜": "ü", "Ð“Ñš": "Ü",
    "Ð™â„¢": "ə", "Ð–Ð": "Ə", "Ð•ÑŸ": "ş", "Ð•Ñ›": "Ş",
    "Ð“Â§": "ç", "Ð“â€¡": "Ç", "Ð“Â¶": "ö", "Ð“â€“": "Ö"
  };
  return Object.entries(replacements).reduce(
    (text, [broken, correct]) => text.split(broken).join(correct),
    cleanText(value)
  );
}

function normalizeSlug(value, fallback = "") {
  return String(value || fallback)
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
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function safeUrl(value, { allowRelative = true } = {}) {
  const input = String(value || "").trim();
  if (!input) return "";
  if (
    allowRelative &&
    !input.includes("..") &&
    /^(?:\/(?!\/))?(?:[a-zA-Z0-9]|#)[a-zA-Z0-9/_?&=.%#-]*$/.test(input)
  ) return input;
  try {
    const parsed = new URL(input);
    return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
}

function sanitizeRichText(value) {
  let html = cleanText(value, "", 100_000);
  html = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|option|svg|math)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|option|svg|math)\b[^>]*\/?>/gi, "");

  return html.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (match, rawTag, rawAttrs) => {
    const tag = rawTag.toLowerCase();
    const allowed = new Set(["p", "br", "h2", "h3", "h4", "ul", "ol", "li", "strong", "b", "em", "i", "a"]);
    if (!allowed.has(tag)) return "";
    if (match.startsWith("</")) return `</${tag}>`;
    if (tag === "br") return "<br>";
    if (tag !== "a") return `<${tag}>`;
    const href = rawAttrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2] || "";
    const safeHref = safeUrl(href);
    return safeHref ? `<a href="${safeHref.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}">` : "<a>";
  });
}

function normalizeSeo(source = {}, fallbackSlug = "") {
  return {
    slug: normalizeSlug(source.slug, fallbackSlug),
    title: cleanText(source.title, "", 160),
    description: cleanText(source.description, "", 320),
    ogTitle: cleanText(source.ogTitle, "", 160),
    ogDescription: cleanText(source.ogDescription, "", 320),
    ogImage: safeUrl(source.ogImage),
    index: source.index !== false,
    includeInSitemap: source.includeInSitemap !== false
  };
}

function normalizeLink(item = {}, index = 0) {
  return {
    id: normalizeSlug(item.id, `link-${index + 1}`),
    label: cleanText(item.label, `Keçid ${index + 1}`, 100),
    url: safeUrl(item.url) || "/",
    order: Number.isFinite(Number(item.order)) ? Number(item.order) : index + 1,
    enabled: item.enabled !== false,
    icon: SAFE_ICONS.has(item.icon) ? item.icon : "link",
    newTab: Boolean(item.newTab),
    showHeader: item.showHeader !== false,
    showFooter: Boolean(item.showFooter)
  };
}

function normalizeInfoCard(item = {}, fallback = {}) {
  return {
    title: cleanText(item?.title, fallback.title, 200),
    text: cleanText(item?.text, fallback.text, 1000),
    linkText: cleanText(item?.linkText, fallback.linkText, 120)
  };
}

function cmsDefaults({ brand, phone_wa, ui, siteSections } = {}) {
  const whatsappNumber = String(phone_wa || "").replace(/\D/g, "") || "994514113545";
  const searchMarkup = String(ui?.searchTitle || "");
  const searchHighlight = searchMarkup.match(/<span[^>]*>([\s\S]*?)<\/span>/i)?.[1] || "";
  const searchPrefix = searchMarkup.replace(/<span[^>]*>[\s\S]*?<\/span>/gi, "").replace(/<[^>]+>/g, "").trim();
  return {
    schemaVersion: 2,
    site: {
      brandName: cleanText(brand, "Mirpanel", 80),
      logo: "",
      brandSubtitle: cleanText(ui?.brandSub),
      whatsappNumber,
      phoneDisplay: cleanText(siteSections?.elaqe?.whatsappNumber, "051 411 35 45", 40)
    },
    homepage: {
      announcement: { enabled: Boolean(ui?.bannerText), text: cleanText(ui?.bannerText) },
      hero: { title: cleanText(ui?.heroTitle), description: cleanText(ui?.heroHint) },
      seoIntro: {
        enabled: false,
        title: "Azərbaycanda premium rəqəmsal məhsullar",
        text: "Mirpanel rəqəmsal məhsulların mövcud planlarını, qiymətlərini və sifariş məlumatlarını bir yerdə nəzərdən keçirməyə imkan verir."
      },
      search: {
        title: cleanText(searchPrefix || ui?.searchTitle),
        highlight: cleanText(searchHighlight),
        description: cleanText(ui?.searchDesc),
        placeholder: "Məhsul axtar..."
      },
      bundle: {
        enabled: true,
        title: cleanText(ui?.bmTitle, COMMON_TEXT_DEFAULTS.bundleTitle),
        description: cleanText(ui?.bmSub),
        buttonText: COMMON_TEXT_DEFAULTS.bundleButton,
        discountPercent: 0
      },
      sectionOrder: ["announcement", "hero", "search", "products", "bundle", "info"],
      sections: {
        announcement: true, hero: true, search: true, products: true,
        bundle: true, info: true, games: true, ai: true
      },
      infoCards: {
        about: { title: cleanText(siteSections?.haqqimizda?.title, "Haqqımızda"), text: cleanText(siteSections?.haqqimizda?.text), linkText: cleanText(siteSections?.haqqimizda?.linkText, "Ətraflı") },
        contact: { title: cleanText(siteSections?.elaqe?.title, "Əlaqə"), text: cleanText(siteSections?.elaqe?.text), linkText: cleanText(siteSections?.elaqe?.buttonText, "WhatsApp ilə yaz") },
        terms: { title: cleanText(siteSections?.sertler?.title, "Şərtlər"), text: cleanText(siteSections?.sertler?.text), linkText: "Ətraflı" }
      }
    },
    navigation: [
      { id: "products", label: "Məhsullar", url: "/mehsul", order: 1, enabled: true, icon: "products", newTab: false, showHeader: true, showFooter: false },
      { id: "about", label: "Haqqımızda", url: `/${normalizeSlug(siteSections?.haqqimizda?.slug, "haqqimizda")}`, order: 2, enabled: siteSections?.haqqimizda?.enabled !== false, icon: "info", newTab: false, showHeader: true, showFooter: true },
      { id: "contact", label: "Əlaqə", url: `/${normalizeSlug(siteSections?.elaqe?.slug, "elaqe")}`, order: 3, enabled: siteSections?.elaqe?.enabled !== false, icon: "contact", newTab: false, showHeader: true, showFooter: true }
    ],
    banners: [],
    supportCard: {
      desktopImage: "assets/support.png",
      mobileImage: "",
      title: "",
      workHours: "",
      alt: "Canlı Dəstək",
      url: `https://wa.me/${whatsappNumber}`,
      enabled: true
    },
    footer: {
      copyrightText: cleanText(ui?.footRights, "Bütün hüquqlar qorunur."),
      year: new Date().getUTCFullYear(),
      brandName: cleanText(brand, "Mirpanel", 80),
      phone: cleanText(siteSections?.elaqe?.whatsappNumber, "051 411 35 45", 40),
      whatsapp: whatsappNumber,
      shortText: "",
      links: []
    },
    commonTexts: { ...COMMON_TEXT_DEFAULTS },
    seo: {
      home: normalizeSeo({}, ""),
      robotsIndexing: true
    },
    orderSettings: {
      whatsappButtonText: "WhatsApp",
      defaultExtraMessage: "",
      requireConfirmation: false,
      agreementText: "İstifadə qaydalarını və şərtləri oxudum, qəbul edirəm."
    },
    media: []
  };
}

function normalizeCms(source = {}, legacy = {}) {
  source = source || {};
  const defaults = cmsDefaults(legacy);
  const site = source.site || {};
  const homepage = source.homepage || {};
  const footer = source.footer || {};
  const bundle = homepage.bundle || {};
  const search = homepage.search || {};
  const hero = homepage.hero || {};
  const seoIntro = homepage.seoIntro || {};
  const announcement = homepage.announcement || {};
  const supportCard = source.supportCard || {};
  const allowedSections = defaults.homepage.sectionOrder;
  const sectionOrder = Array.isArray(homepage.sectionOrder)
    ? [...new Set(homepage.sectionOrder.filter((key) => allowedSections.includes(key)))]
    : [...allowedSections];
  for (const key of allowedSections) if (!sectionOrder.includes(key)) sectionOrder.push(key);
  const sourceNavigation = Array.isArray(source.navigation) ? source.navigation : defaults.navigation;
  const legacyFooterLinks = Array.isArray(footer.links) ? footer.links : [];
  const navigation = sourceNavigation.map((item, index) => {
    const footerMatch = legacyFooterLinks.find((candidate) =>
      (candidate.id && candidate.id === item.id) || safeUrl(candidate.url) === safeUrl(item.url)
    );
    return normalizeLink({
      ...item,
      showHeader: item.showHeader ?? true,
      showFooter: item.showFooter ?? Boolean(footerMatch)
    }, index);
  });
  for (const item of legacyFooterLinks) {
    if (navigation.some((candidate) => candidate.id === normalizeSlug(item.id) || candidate.url === safeUrl(item.url))) continue;
    navigation.push(normalizeLink({ ...item, showHeader: false, showFooter: true }, navigation.length));
  }
  navigation.sort((left, right) => left.order - right.order);
  const footerLinks = navigation
    .filter((item) => item.showFooter)
    .map(({ showHeader, showFooter, ...item }) => item);

  return {
    schemaVersion: 2,
    site: {
      brandName: cleanText(site.brandName, defaults.site.brandName, 80),
      logo: safeUrl(site.logo),
      brandSubtitle: cleanText(site.brandSubtitle, defaults.site.brandSubtitle, 200),
      whatsappNumber: String(site.whatsappNumber || defaults.site.whatsappNumber).replace(/\D/g, "").slice(0, 20),
      phoneDisplay: cleanText(site.phoneDisplay, defaults.site.phoneDisplay, 40)
    },
    homepage: {
      announcement: { enabled: announcement.enabled ?? defaults.homepage.announcement.enabled, text: cleanText(announcement.text, defaults.homepage.announcement.text, 500) },
      hero: { title: cleanText(hero.title, defaults.homepage.hero.title, 300), description: cleanText(hero.description, defaults.homepage.hero.description, 1000) },
      seoIntro: {
        enabled: seoIntro.enabled ?? defaults.homepage.seoIntro.enabled,
        title: cleanText(seoIntro.title, defaults.homepage.seoIntro.title, 200),
        text: cleanText(seoIntro.text, defaults.homepage.seoIntro.text, 1200)
      },
      search: { title: cleanText(search.title, defaults.homepage.search.title, 300), highlight: cleanText(search.highlight, defaults.homepage.search.highlight, 300), description: cleanText(search.description, defaults.homepage.search.description, 1000), placeholder: cleanText(search.placeholder, defaults.homepage.search.placeholder, 120) },
      bundle: { enabled: bundle.enabled ?? defaults.homepage.bundle.enabled, title: cleanText(bundle.title, defaults.homepage.bundle.title, 200), description: cleanText(bundle.description, defaults.homepage.bundle.description, 1000), buttonText: cleanText(bundle.buttonText, defaults.homepage.bundle.buttonText, 100), discountPercent: Math.min(100, Math.max(0, Number(bundle.discountPercent) || 0)) },
      sectionOrder,
      sections: Object.fromEntries(Object.keys(defaults.homepage.sections).map((key) => [key, homepage.sections?.[key] ?? defaults.homepage.sections[key]])),
      infoCards: {
        about: normalizeInfoCard(homepage.infoCards?.about, defaults.homepage.infoCards.about),
        contact: normalizeInfoCard(homepage.infoCards?.contact, defaults.homepage.infoCards.contact),
        terms: normalizeInfoCard(homepage.infoCards?.terms, defaults.homepage.infoCards.terms)
      }
    },
    navigation,
    banners: (Array.isArray(source.banners) ? source.banners : [])
      .map((banner, index) => ({
        id: normalizeSlug(banner.id, `banner-${index + 1}`),
        title: cleanText(banner.title, "", 200),
        description: cleanText(banner.description, "", 1000),
        alt: cleanText(banner.alt, "", 250),
        url: safeUrl(banner.url),
        order: Number.isFinite(Number(banner.order)) ? Math.max(1, Math.trunc(Number(banner.order))) : index + 1,
        enabled: banner.enabled !== false,
        startAt: cleanText(banner.startAt, "", 40),
        endAt: cleanText(banner.endAt, "", 40),
        desktopImage: safeUrl(banner.desktopImage),
        mobileImage: safeUrl(banner.mobileImage),
        _sourceIndex: index
      }))
      .sort((left, right) => left.order - right.order || left._sourceIndex - right._sourceIndex)
      .map((banner, index) => {
        const { _sourceIndex, ...normalizedBanner } = banner;
        return { ...normalizedBanner, order: index + 1 };
      }),
    supportCard: {
      desktopImage: safeUrl(supportCard.desktopImage || defaults.supportCard.desktopImage),
      mobileImage: safeUrl(supportCard.mobileImage),
      title: cleanText(supportCard.title, defaults.supportCard.title, 200),
      workHours: cleanText(supportCard.workHours, defaults.supportCard.workHours, 200),
      alt: cleanText(supportCard.alt, defaults.supportCard.alt, 250),
      url: safeUrl(supportCard.url || defaults.supportCard.url),
      enabled: supportCard.enabled !== false
    },
    footer: {
      copyrightText: cleanText(footer.copyrightText, defaults.footer.copyrightText, 300),
      year: Math.min(2200, Math.max(2000, Number(footer.year) || defaults.footer.year)),
      brandName: cleanText(footer.brandName, defaults.footer.brandName, 80),
      phone: cleanText(footer.phone, defaults.footer.phone, 40),
      whatsapp: String(footer.whatsapp || defaults.footer.whatsapp).replace(/\D/g, "").slice(0, 20),
      shortText: cleanText(footer.shortText, "", 500),
      links: footerLinks
    },
    commonTexts: Object.fromEntries(Object.entries(COMMON_TEXT_DEFAULTS).map(([key, value]) => [key, cleanText(source.commonTexts?.[key], value, 500) || value])),
    seo: {
      home: normalizeSeo(source.seo?.home, ""),
      robotsIndexing: source.seo?.robotsIndexing !== false
    },
    orderSettings: {
      whatsappButtonText: cleanText(source.orderSettings?.whatsappButtonText, defaults.orderSettings.whatsappButtonText, 100),
      defaultExtraMessage: cleanText(source.orderSettings?.defaultExtraMessage, "", 2000),
      requireConfirmation: Boolean(source.orderSettings?.requireConfirmation),
      agreementText: cleanText(source.orderSettings?.agreementText, defaults.orderSettings.agreementText, 500) || defaults.orderSettings.agreementText
    },
    media: (Array.isArray(source.media) ? source.media : []).map((item) => ({
      path: safeUrl(item.path),
      name: cleanText(item.name, "", 180),
      alt: cleanText(item.alt, "", 250),
      size: Math.max(0, Number(item.size) || 0),
      type: cleanText(item.type, "", 50),
      width: Math.max(0, Math.trunc(Number(item.width) || 0)),
      height: Math.max(0, Math.trunc(Number(item.height) || 0)),
      uploadedAt: cleanText(item.uploadedAt, "", 40)
    })).filter((item) => item.path)
  };
}

const UI_DEFAULTS = {
  brandSub: "",
  bannerText: "",
  heroTitle: "",
  heroHint: "",
  searchTitle: "",
  searchDesc: "",
  bmTitle: "",
  bmSub: "",
  footRights: ""
};

const SITE_SECTION_DEFAULTS = {
  haqqimizda: {
    enabled: true,
    kicker: "Haqqımızda",
    title: "Haqqımızda",
    text: "Mirpanel premium hesabların sürətli və etibarlı aktivləşdirilməsi üçün xidmət göstərir. Məhsullar WhatsApp üzərindən rahat sifariş olunur və dəstək komandası müştərilərə kömək edir.",
    linkText: "",
    order: 1
  },
  sertler: {
    enabled: true,
    title: "Şərtlər",
    text: "",
    items: [
      "Sifarişdən əvvəl məhsul məlumatlarını diqqətlə oxuyun.",
      "Rəqəmsal məhsullarda aktivləşdirmə qaydası məhsula görə dəyişə bilər.",
      "Yanlış daxil edilən məlumatlara görə gecikmə yarana bilər.",
      "Dəstək WhatsApp üzərindən göstərilir."
    ],
    order: 2
  },
  elaqe: {
    enabled: true,
    title: "Əlaqə",
    whatsappNumber: "051 411 35 45",
    buttonText: "WhatsApp ilə yaz",
    text: "",
    order: 3
  }
};

function normalizeLines(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value || "")
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeSiteSections(source = {}) {
  const next = {};

  for (const [key, fallback] of Object.entries(SITE_SECTION_DEFAULTS)) {
    const item = source[key] || {};
    next[key] = {
      ...fallback,
      ...item,
      enabled: item.enabled ?? fallback.enabled,
      slug: normalizeSlug(item.slug, key),
      title: repairLegacyText(item.title ?? fallback.title),
      text: repairLegacyText(item.text ?? fallback.text ?? ""),
      subtitle: repairLegacyText(item.subtitle || "").slice(0, 1000),
      body: sanitizeRichText(repairLegacyText(item.body ?? item.text ?? fallback.text ?? "")),
      blocks: (Array.isArray(item.blocks) ? item.blocks : []).map((block, index) => ({
        title: cleanText(block.title, "", 250),
        text: sanitizeRichText(block.text || ""),
        image: safeUrl(block.image),
        order: Number.isFinite(Number(block.order)) ? Number(block.order) : index + 1
      })),
      seoTitle: cleanText(item.seoTitle || "", "", 160),
      seoDescription: cleanText(item.seoDescription || "", "", 320),
      ogTitle: cleanText(item.ogTitle || "", "", 160),
      ogDescription: cleanText(item.ogDescription || "", "", 320),
      ogImage: safeUrl(item.ogImage),
      index: item.index !== false,
      includeInSitemap: item.includeInSitemap !== false,
      order: Number.isFinite(Number(item.order)) ? Number(item.order) : fallback.order,
      buttonText: cleanText(item.buttonText || "", fallback.buttonText || "", 120),
      buttonUrl: safeUrl(item.buttonUrl || fallback.buttonUrl || "")
    };

    if (key === "haqqimizda") {
      next[key].linkText = String(item.linkText ?? fallback.linkText ?? "");
      next[key].kicker = cleanText(item.kicker || "", "Haqqımızda", 80);
      next[key].homeButtonText = cleanText(item.homeButtonText || "", "Ana səhifə", 120);
      next[key].homeButtonUrl = safeUrl(item.homeButtonUrl || "/");
      next[key].productsButtonText = cleanText(item.productsButtonText || "", "Məhsullara bax", 120);
      next[key].productsButtonUrl = safeUrl(item.productsButtonUrl || "/mehsul");
      next[key].contactLinkText = cleanText(item.contactLinkText || "", "Əlaqə səhifəsinə keçin", 160);
      next[key].contactLinkUrl = safeUrl(item.contactLinkUrl || "/elaqe");
    }

    if (key === "sertler") {
      next[key].items = normalizeLines(item.items ?? fallback.items);
    }

    if (key === "elaqe") {
      next[key].whatsappNumber = String(item.whatsappNumber ?? fallback.whatsappNumber);
      next[key].whatsappMessage = cleanText(item.whatsappMessage || "", "", 2000);
      next[key].workHours = cleanText(item.workHours || "", "", 1000);
    }
  }

  return next;
}

function findObjectBlock(source, marker) {
  const markerStart = source.indexOf(marker);
  if (markerStart < 0) throw new Error(`${marker} tapılmadı.`);

  const start = source.indexOf("{", markerStart);
  if (start < 0) throw new Error(`${marker} bloku tapılmadı.`);

  let depth = 0;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (lineComment) {
      if (char === "\n") lineComment = false;
      continue;
    }

    if (blockComment) {
      if (char === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }

    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }

    if (char === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }

    if (char === "{") depth += 1;

    if (char === "}") {
      depth -= 1;

      if (depth === 0) {
        let end = index + 1;

        while (source[end] && /[\s;]/.test(source[end])) {
          end += 1;
        }

        return {
          markerStart,
          start,
          end,
          text: source.slice(start, index + 1)
        };
      }
    }
  }

  throw new Error(`${marker} bloku bağlanmayıb.`);
}

function evaluateObject(source, marker, fallback) {
  try {
    const { text } = findObjectBlock(source, marker);

    return vm.runInNewContext(
      `(${text})`,
      Object.create(null),
      { timeout: 1000 }
    );
  } catch (error) {
    if (arguments.length >= 3) return fallback;
    throw error;
  }
}

function replaceObjectDeclaration(source, marker, object, beforeMarker = "") {
  const formatted = `${marker} = ${JSON.stringify(object, null, 2)};\n\n`;

  if (source.includes(marker)) {
    const block = findObjectBlock(source, marker);

    return (
      source.slice(0, block.markerStart) +
      formatted +
      source.slice(block.end)
    );
  }

  const insertAt = beforeMarker ? source.indexOf(beforeMarker) : -1;

  if (insertAt < 0) {
    return `${formatted}${source}`;
  }

  return source.slice(0, insertAt) + formatted + source.slice(insertAt);
}

function normalizeDeliveryType(value) {
  if (!['manual','automatic','ready_account'].includes(value)) throw new Error('Çatdırılma tipi etibarsızdır.');
  return value;
}
function normalizePlan(plan = {}, index = 0) {
  const orderGuide=normalizeOrderGuide(plan.orderGuide);
  const supplier=plan.supplier&&epinbyProduct(plan.supplier,plan.id||'invalid');
  if(plan.supplier&&!supplier)throw new Error('Epinby paketinin əlaqəsi düzgün deyil.');
  return {
    stockSignature:signature(plan),
    stockContract:stockContract(plan),
    ...(orderGuide?{orderGuide}:{}),
    ...(supplier?{supplier,image:safeUrl(plan.image),formFields:supplier.fields.map(normalizeFormField)}:
      Array.isArray(plan.formFields)?{formFields:plan.formFields.slice(0,10).map(normalizeFormField)}:{}),
    ...normalizePlanMetadata(plan),
    // Freeze legacy cost/order keys once, before the editor can reorder plans.
    id: String(plan.id ?? index),
    // Adding a stable editor/cost ID must not change an existing fulfillment SKU.
    ...((Object.hasOwn(plan,'stockIdentityId')||plan.id==null)?{stockIdentityId:plan.stockIdentityId??null}:{}),
    ...(plan.pricingId ? {pricingId:String(plan.pricingId)} : {}),
    ...(plan.label ? { label: String(plan.label) } : {}),
    ...(plan.packageKind==='game'?{}:{months: Number(plan.months) || 1}),
    price: plan.price === '' && plan.active === false ? '' : Number(plan.price) || 0,
    ...(Number(plan.regularPrice) > 0 ? { regularPrice: Number(plan.regularPrice) } : {})
  };
}

const ORDER_FLOWS = new Set([
  "direct_whatsapp",
  "form_then_whatsapp",
  "confirm_then_whatsapp",
  "form_confirm_whatsapp"
]);

const FIELD_TYPES = new Set([
  "text",
  "tel",
  "email",
  "password",
  "pin",
  "textarea",
  "number",
  "select"
]);

function normalizeStock(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  const stock = Number(value);
  return Number.isFinite(stock) ? Math.max(0, stock) : null;
}

function normalizeSeoSlug(value) {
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
    .replace(/^-+|-+$/g, "")
    .replace(/-almaq$/, "")
    .replace(/(^|-)hesab0(?=-|$)/g, "$1hesab")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const LEGACY_FLOW_FIELDS = {
  name_code_4: [
    { key: "name", type: "text", label: "Ad", placeholder: "Adınızı yazın", required: true, enabled: true },
    { key: "code_4", type: "text", label: "4 rəqəmli kod / PIN", placeholder: "4 rəqəmli kod yazın", required: true, enabled: true }
  ],
  name_code_5: [
    { key: "name", type: "text", label: "Ad", placeholder: "Adınızı yazın", required: true, enabled: true },
    { key: "code_5", type: "text", label: "5 rəqəmli kod / PIN", placeholder: "5 rəqəmli kod yazın", required: true, enabled: true }
  ],
  email: [
    { key: "email", type: "email", label: "Email / Gmail", placeholder: "Gmail ünvanınızı yazın", required: true, enabled: true }
  ],
  spotify: [
    { key: "email", type: "email", label: "Email / Gmail", placeholder: "Gmail ünvanınızı yazın", required: true, enabled: true },
    { key: "password", type: "password", label: "Şifrə", placeholder: "Şifrənizi yazın", required: true, enabled: true }
  ]
};

function defaultFieldsForFlow(flow) {
  return (LEGACY_FLOW_FIELDS[flow] || []).map((field) => ({ ...field }));
}

function orderFlowFromProduct(product = {}) {
  const source = String(product.orderFlow || "").trim();

  const fields = Array.isArray(product.formFields)
    ? product.formFields.filter((field) => field?.enabled !== false)
    : defaultFieldsForFlow(product.flow);

  const modalSource =
    product.confirmationModal ||
    product.orderConfirmation ||
    {};

  const hasModal = modalSource.enabled === true;

  if (ORDER_FLOWS.has(source)) {
    if (hasModal && source === "direct_whatsapp") return "confirm_then_whatsapp";
    return source;
  }

  if (hasModal && fields.length) return "form_confirm_whatsapp";
  if (hasModal) return "confirm_then_whatsapp";
  if (fields.length) return "form_then_whatsapp";

  return "direct_whatsapp";
}

function normalizeFormField(field = {}, index = 0) {
  const key = typeof field.key === "string" && field.key.trim() ? field.key : `custom_${index + 1}`;

  const normalized = {
    key,
    type: FIELD_TYPES.has(field.type) ? field.type : "text",
    label: String(field.label || field.key || `Sahə ${index + 1}`),
    placeholder: String(field.placeholder || ""),
    description: cleanText(field.description || "", "", 500),
    ...(field.digits != null && Number.isFinite(Number(field.digits)) ? { digits: Math.max(0, Math.min(10, Math.trunc(Number(field.digits)))) } : {}),
    ...(field.privateConfirmation === true ? { privateConfirmation: true } : {}),
    required: Boolean(field.required),
    enabled: field.enabled !== false
  };
  if (Number.isFinite(Number(field.minLength)) && Number(field.minLength) > 0) normalized.minLength = Math.trunc(Number(field.minLength));
  if (Number.isFinite(Number(field.maxLength)) && Number(field.maxLength) > 0) normalized.maxLength = Math.trunc(Number(field.maxLength));
  if (Number.isFinite(Number(field.min))) normalized.min = Number(field.min);
  if (Number.isFinite(Number(field.max))) normalized.max = Number(field.max);
  if (Number.isFinite(Number(field.step)) && Number(field.step) > 0) normalized.step = Number(field.step);
  if (field.defaultValue !== undefined) normalized.defaultValue = cleanText(field.defaultValue, "", 250);
  if (field.readOnly === true) normalized.readOnly = true;
  if (Number.isFinite(Number(field.order)) && Number(field.order) > 0) normalized.order = Math.trunc(Number(field.order));
  if (normalized.type === "select") normalized.options = Array.isArray(field.options)
    ? field.options.map((option) => cleanText(option, "", 120)).filter(Boolean).slice(0, 50)
    : String(field.options || "").split(/\r?\n|,/).map((option) => cleanText(option, "", 120)).filter(Boolean).slice(0, 50);
  return normalized;
}

function normalizeFormFields(product = {}) {
  const source = Array.isArray(product.formFields)
    ? product.formFields
    : defaultFieldsForFlow(product.flow);

  return source.map(normalizeFormField);
}

function normalizeWhatsApp(source = {}) {
  return {
    extraMessage: String(source.extraMessage || ""),
    includeSeller: source.includeSeller !== false,
    includeStock: Boolean(source.includeStock)
  };
}

function defaultOrderConfirmation() {
  return {
    enabled: false,
    title: "Diqqət!",
    description: "",
    confirmText: "Oxudum və təsdiqləyirəm",
    cancelText: "Ləğv et",
    footerText: "",
    helpLink: {
      enabled: false,
      label: "",
      url: ""
    }
  };
}

function normalizeOrderConfirmation(source = {}, id = "") {
  const fallback = defaultOrderConfirmation();
  const helpSource = source.helpLink || {};
  const helpUrl = String(helpSource.url || "").trim();

  if (helpUrl && !helpUrl.startsWith("https://")) {
    throw new Error(`${id}: kömək linki yalnız https:// ilə başlamalıdır.`);
  }

  return {
    enabled: source.enabled ?? fallback.enabled,
    title: String(source.title ?? fallback.title),
    description: String(source.description ?? fallback.description),
    confirmText: String(source.confirmText ?? fallback.confirmText),
    cancelText: String(source.cancelText ?? fallback.cancelText),
    footerText: String(source.footerText ?? fallback.footerText),
    helpLink: {
      enabled: Boolean(helpSource.enabled),
      label: String(helpSource.label || ""),
      url: helpUrl
    }
  };
}

function normalizeProduct(product = {}, index = 0) {
  const id = String(product.id || "").trim();

  if (!id) {
    throw new Error("Boş məhsul ID-si var.");
  }

  const confirmationModal = normalizeOrderConfirmation(
    product.confirmationModal || product.orderConfirmation,
    id
  );
  const stock = normalizeStock(product.stock);
  const formFields = epinbyProduct(product.supplier,id)?.fields.map(normalizeFormField)||normalizeFormFields(product);
  const soldOut =
    (/^epinby_\d+$/.test(id)&&!epinbyProduct(product.supplier,id)) || Boolean(product.soldOut) ||
    product.flow === "out_of_stock" ||
    (Boolean(product.stockEnabled) && stock !== null && stock <= 0);
  const productTitle = String(product.title || id);
  const productImage = Object.hasOwn(product,"image") ? String(product.image || "") : "";
  const productOrder = Number.isFinite(Number(product.order)) ? Number(product.order) : index + 1;
  const banner = product.banner || {};
  const spotifyPasswordResetUrl = String(product.spotifyPasswordResetUrl || "").trim();

  if (id === "spotify" && spotifyPasswordResetUrl) {
    try {
      const parsedSpotifyResetUrl = new URL(spotifyPasswordResetUrl);
      if (parsedSpotifyResetUrl.protocol !== "https:" || !parsedSpotifyResetUrl.hostname) throw new Error("unsafe");
    } catch {
      throw new Error(`${id}: Spotify şifrə sıfırlama linki etibarlı https:// URL olmalıdır.`);
    }
  }
  if ((product.plans || []).filter(plan=>plan.bestValue === true).length > 1) {
    throw new Error('Bir məhsulda yalnız bir Ən sərfəli override seçilə bilər.');
  }

  return {
    id,
    _stableId: String(product._stableId || id),
    ...(epinbyProduct(product.supplier,id)?{supplier:epinbyProduct(product.supplier,id)}:{}),
    ...(product.epinbyGroup===true?{epinbyGroup:true}:{}),
    order: productOrder,
    category: String(product.category || "all"),
    image: productImage,
    currency: String(product.currency || "₼"),
    title: productTitle,
    variant: String(product.variant || ""),
    badge: String(product.badge || ""),
    imageAlt: cleanText(product.imageAlt, product.title || id, 250),
    desc: String(product.desc || ""),
    note: String(product.note || ""),
    longDescription: sanitizeRichText(product.longDescription || product.seoContent || ""),
    usageRules: sanitizeRichText(product.usageRules || ""),
    deliveryText: cleanText(product.deliveryText || "", "", 1000),
    ...(product.deliveryType != null ? {deliveryType: normalizeDeliveryType(product.deliveryType)} : {}),
    ...(product.commissionFree != null ? {commissionFree: product.commissionFree === true} : {}),
    availabilityText: cleanText(product.availabilityText || "", "", 250),
    seoSlug: normalizeSeoSlug(product.seoSlug),
    seoTitle: String(product.seoTitle || ""),
    seoDescription: String(product.seoDescription || ""),
    seoH1: cleanText(product.seoH1 || productTitle, productTitle, 200),
    seoPrimaryKeyword: cleanText(
      product.seoPrimaryKeyword || String(product.seoKeywords || "").split(",")[0] || `${productTitle} almaq`,
      `${productTitle} almaq`,
      160
    ),
    seoRelatedKeywords: cleanText(
      product.seoRelatedKeywords || String(product.seoKeywords || "").split(",").slice(1).join(","),
      "",
      1000
    ),
    seoKeywords: Array.isArray(product.seoKeywords)
      ? product.seoKeywords.map((keyword) => String(keyword).trim()).filter(Boolean).join(", ")
      : String(product.seoKeywords || ""),
    seoContent: String(product.seoContent || ""),
    seoUpdatedAt: /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(String(product.seoUpdatedAt||''))&&Number.isFinite(Date.parse(product.seoUpdatedAt))
      ?new Date(product.seoUpdatedAt).toISOString():null,
    seoIndex: product.seoIndex !== false,
    includeInSitemap: product.includeInSitemap !== false,
    seoOgTitle: cleanText(product.seoOgTitle || "", "", 160),
    seoOgDescription: cleanText(product.seoOgDescription || "", "", 320),
    seoOgImage: safeUrl(product.seoOgImage || productImage),
    banner: {
      enabled: banner.enabled === true,
      desktopImage: safeUrl(Object.hasOwn(banner, "desktopImage") ? banner.desktopImage : productImage),
      mobileImage: safeUrl(banner.mobileImage),
      title: cleanText(banner.title || productTitle, "", 200),
      description: cleanText(banner.description || product.desc || "", "", 1000),
      alt: cleanText(banner.alt || product.imageAlt || `${productTitle} banneri`, "", 250),
      order: Number.isFinite(Number(banner.order))
        ? Math.max(1, Math.trunc(Number(banner.order)))
        : Math.max(1, Math.trunc(productOrder))
    },
    flow: String(product.flow || "whatsapp"),
    soldOut,
    active: product.active !== false,
    stock,
    stockEnabled: Boolean(product.stockEnabled),
    seller: String(product.seller || ""),
    bestSeller: Boolean(product.bestSeller),
    ...(id === "spotify" ? {
      spotifyPasswordResetUrl: spotifyPasswordResetUrl || "https://accounts.spotify.com/az/password-reset"
    } : {}),
    orderFlow: orderFlowFromProduct({
      ...product,
      id,
      formFields
    }),
    formFields,
    formTitle: cleanText(product.formTitle || "", "", 200),
    formDescription: cleanText(product.formDescription || "", "", 500),
    ...(product.orderGuide?{orderGuide:normalizeOrderGuide(product.orderGuide,{product:true})}:{}),
    confirmationModal,
    whatsapp: normalizeWhatsApp(product.whatsapp),
    plans: Array.isArray(product.plans) ? product.plans.map(normalizePlan) : [],
    orderConfirmation: confirmationModal
  };
}

const BLOCKED_MERGE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function isMergeObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function mergeAdminPayload(base = {}, patch = {}) {
  const merge = (current, incoming) => {
    if (incoming === undefined) return structuredClone(current);
    if (Array.isArray(incoming)) return structuredClone(incoming);
    if (!isMergeObject(incoming)) return incoming;

    const result = isMergeObject(current) ? structuredClone(current) : {};
    for (const [key, value] of Object.entries(incoming)) {
      if (BLOCKED_MERGE_KEYS.has(key) || value === undefined) continue;
      result[key] = merge(result[key], value);
    }
    return result;
  };

  return merge(base, patch);
}

export function normalizeAdminPayload(payload = {}) {
  const sourceCategories = Array.isArray(payload.categories)
    ? payload.categories.map((category, index) => ({
        key: String(category.key || "").trim(),
        name: String(category.name || category.label || "").trim(),
        order: Number.isFinite(Number(category.order)) ? Number(category.order) : index + 1,
        active: category.active !== false,
        ...(category.seoSlug?{seoSlug:normalizeSeoSlug(category.seoSlug)}:{}),
        ...(category.seoTitle?{seoTitle:cleanText(category.seoTitle,"",200)}:{}),
        ...(category.seoDescription?{seoDescription:cleanText(category.seoDescription,"",500)}:{}),
        icon: SAFE_ICONS.has(category.icon) ? category.icon : "products"
      }))
    : [];

  const rawProducts = Array.isArray(payload.products) ? payload.products : [];
  const products = rawProducts.length
    ? payload.products.map(normalizeProduct)
    : [];
  const activeSupplierIds=new Set();
  for(const p of products){
    const ids=p.plans.map(plan=>plan.id);
    if(new Set(ids).size!==ids.length)throw new Error('Paket identifikatorları təkrarlana bilməz.');
  }
  for(const p of products.filter(p=>p.active!==false))for(const item of [p.supplier,...p.plans.map(plan=>plan.supplier)].filter(Boolean)){
    if(activeSupplierIds.has(item.productId))throw new Error('Eyni Epinby paketi bir dəfədən çox bağlana bilməz.');
    activeSupplierIds.add(item.productId);
  }
  const legacyBanners = Array.isArray(payload.cms?.banners) ? payload.cms.banners : [];
  const rawProductById = new Map(rawProducts.map((product) => [String(product.id || ""), product]));

  for (const product of products) {
    const rawProduct = rawProductById.get(product.id);
    if (rawProduct?.banner) continue;
    const legacy = legacyBanners.find((banner) => {
      const legacyId = String(banner.id || "").replaceAll("-", "_");
      const legacyUrl = String(banner.url || "").replace(/^https?:\/\/[^/]+/i, "");
      return legacyId === product.id || (product.seoSlug && legacyUrl.includes(`/${product.seoSlug}/`));
    });
    if (!legacy) continue;
    product.banner = {
      ...product.banner,
      enabled: legacy.enabled === true,
      desktopImage: safeUrl(legacy.desktopImage || product.image),
      mobileImage: safeUrl(legacy.mobileImage),
      title: cleanText(legacy.title || product.title, "", 200),
      description: cleanText(legacy.description || product.desc, "", 1000),
      alt: cleanText(legacy.alt || product.imageAlt || `${product.title} banneri`, "", 250),
      order: Math.max(1, Math.trunc(Number(product.order)) || 1)
    };
  }

  products
    .map((product, index) => ({ product, index }))
    .sort((left, right) =>
      Number(left.product.banner.order) - Number(right.product.banner.order) ||
      Number(left.product.order) - Number(right.product.order) ||
      left.index - right.index
    )
    .forEach(({ product }, index) => { product.banner.order = index + 1; });

  const categories = sourceCategories.length
    ? sourceCategories
    : [...new Set(products.map((product) => product.category))]
        .filter(Boolean)
        .map((key) => ({ key, name: key }));

  const ids = new Set();
  const slugs = new Set();
  const categoryKeys = new Set(categories.map((category) => category.key));
  if (categoryKeys.size !== categories.length || categories.some((category) => !category.key)) {
    throw new Error("Kateqoriya açarları boş və ya təkrarlanan ola bilməz.");
  }

  for (const product of products) {
    if (ids.has(product.id)) {
      throw new Error(`Təkrar məhsul ID-si: ${product.id}`);
    }

    ids.add(product.id);
    if (product.seoSlug) {
      if (slugs.has(product.seoSlug)) throw new Error(`Təkrar SEO slug: ${product.seoSlug}`);
      slugs.add(product.seoSlug);
    }
    if (product.category !== "all" && !categoryKeys.has(product.category)) {
      throw new Error(`${product.id}: mövcud olmayan kateqoriya "${product.category}".`);
    }
  }
  const siteSections = normalizeSiteSections(payload.siteSections);
  for (const section of Object.values(siteSections)) {
    if (section.enabled === false || !section.slug) continue;
    if (slugs.has(section.slug)) throw new Error(`Səhifə və məhsul slug toqquşması: ${section.slug}`);
    slugs.add(section.slug);
  }

  const content = {};

  for (const product of products) {
    const source = payload.content?.[product.id] || {};
    const aboutHtml = sanitizeRichText(source.aboutHtml || "");
    const rulesHtml = sanitizeRichText(source.rulesHtml || "");

    if (aboutHtml || rulesHtml) {
      content[product.id] = {
        aboutHtml,
        rulesHtml
      };
    }
  }

  return {
    brand: String(payload.brand || "Mirpanel"),
    phone_wa: String(payload.phone_wa || "https://wa.me/994514113545"),
    categories,
    products,
    content,
    siteSections,
    cms: normalizeCms({ ...(payload.cms || {}), banners: [] }, {
      brand: payload.brand,
      phone_wa: payload.phone_wa,
      ui: payload.ui,
      siteSections: payload.siteSections
    }),
    ui: Object.fromEntries(
      Object.keys(UI_DEFAULTS).map((key) => [
        key,
        String(payload.ui?.[key] ?? UI_DEFAULTS[key])
      ])
    )
  };
}

function extractPhone(source) {
  return (
    source.match(/const\s+PHONE_WA\s*=\s*["']([^"']+)["']\s*;/)?.[1] ||
    "https://wa.me/994514113545"
  );
}

export function extractAdminState(source) {
  const data = evaluateObject(source, DATA_MARKER);
  const overrides = evaluateObject(source, CONTENT_MARKER, {});
  const infoTexts = evaluateObject(source, INFO_MARKER, {});
  const ui = evaluateObject(source, UI_MARKER, {});
  const siteSections = evaluateObject(source, SITE_SECTIONS_MARKER, SITE_SECTION_DEFAULTS);
  const cms = evaluateObject(source, CMS_MARKER, null);
  const products = Array.isArray(data.products) ? data.products : [];
  const content = {};

  for (const product of products) {
    content[product.id] = {
      aboutHtml: String(
        overrides[product.id]?.aboutHtml ||
        infoTexts[product.id]?.htmlContent ||
        ""
      ),
      rulesHtml: String(overrides[product.id]?.rulesHtml || "")
    };
  }

  return normalizeAdminPayload({
    brand: data.brand,
    phone_wa: extractPhone(source),
    categories: data.categories,
    products,
    content,
    siteSections,
    ui,
    cms
  });
}

function patchRuntimeHooks(source) {
  let next = source;

  if (!next.includes("function renderSiteSectionsFromAdmin()")) {
    const helper = `function escapeSectionHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function whatsappHrefFromSectionNumber(number) {
  const digits = String(number || "").replace(/\\D/g, "");
  if (!digits) return PHONE_WA;
  const normalized = digits.startsWith("0") ? \`994\${digits.slice(1)}\` : digits;
  return \`https://wa.me/\${normalized}\`;
}

function renderSiteSectionsFromAdmin() {
  const container = document.getElementById("siteInfoSections") || document.querySelector(".infoSections");
  if (!container) return;

  const sections = SITE_SECTIONS || {};
  const visible = Object.entries(sections)
    .filter(([, section]) => section?.enabled !== false)
    .sort((a, b) => (Number(a[1]?.order) || 0) - (Number(b[1]?.order) || 0));

  container.innerHTML = visible.map(([key, section]) => {
    const title = escapeSectionHtml(section.title || "");
    const text = escapeSectionHtml(section.text || "").replace(/\\n/g, "<br>");

    if (key === "sertler") {
      const items = Array.isArray(section.items) ? section.items : [];
      const list = items.map((item) => \`<li>\${escapeSectionHtml(item)}</li>\`).join("");
      return \`<article class="siteInfoCard" id="sertler"><h2>\${title}</h2>\${text ? \`<p>\${text}</p>\` : ""}\${list ? \`<ul>\${list}</ul>\` : ""}</article>\`;
    }

    if (key === "elaqe") {
      const number = escapeSectionHtml(section.whatsappNumber || "");
      const buttonText = escapeSectionHtml(section.buttonText || "WhatsApp ilə yaz");
      const href = whatsappHrefFromSectionNumber(section.whatsappNumber);
      return \`<article class="siteInfoCard siteInfoContact" id="elaqe"><h2>\${title}</h2>\${text ? \`<p>\${text}</p>\` : ""}<p>WhatsApp: <strong>\${number}</strong></p><a class="siteInfoWaBtn" href="\${href}" target="_blank" rel="noopener noreferrer">\${buttonText}</a></article>\`;
    }

    const linkText = escapeSectionHtml(section.linkText || "");
    return \`<article class="siteInfoCard" id="haqqimizda"><h2>\${title}</h2>\${text ? \`<p>\${text}</p>\` : ""}\${linkText ? \`<p class="siteInfoLinkText">\${linkText}</p>\` : ""}</article>\`;
  }).join("");

  ["haqqimizda", "sertler", "elaqe"].forEach((id) => {
    const isVisible = visible.some(([key]) => key === id);
    document.querySelectorAll(\`[data-section-nav="\${id}"]\`).forEach((link) => {
      link.style.display = isVisible ? "" : "none";
    });
  });
}

`;

    if (next.includes("function applyAdminHomepageSettings()")) {
      next = next.replace("function applyAdminHomepageSettings() {", `${helper}function applyAdminHomepageSettings() {`);
    } else {
      next = next.replace("function setupUI() {", `${helper}function setupUI() {`);
    }
  }

  if (!next.includes("renderSiteSectionsFromAdmin();")) {
    next = next.replace(
      "  applyAdminHomepageSettings();",
      "  applyAdminHomepageSettings();\n  renderSiteSectionsFromAdmin();"
    );
  }

  if (!next.includes("function applyAdminHomepageSettings()")) {
    next = next.replace(
      "function setupUI() {",
      `function applyAdminHomepageSettings() {
  const setHtml = (selector, value) => {
    const element = document.querySelector(selector);
    if (element && value) element.innerHTML = value;
  };

  setHtml(".brandSub", UI.brandSub);
  setHtml(".banner-text", UI.bannerText);
  setHtml(".sp-title", UI.searchTitle);
  setHtml(".sp-desc", UI.searchDesc);
  setHtml(".footer .tiny", UI.footRights);

  document
    .querySelectorAll('a[href^="https://wa.me/"]')
    .forEach((link) => {
      link.href = PHONE_WA;
    });
}

function setupUI() {
  applyAdminHomepageSettings();`
    );
  }

  if (!next.includes("ADMIN_CONTENT[p.id]?.aboutHtml ||")) {
    next = next.replace(
      "cBox.innerHTML = (info && info.htmlContent) ? info.htmlContent : `<p>${p.desc}</p><p>${p.note}</p>`;",
      "cBox.innerHTML = ADMIN_CONTENT[p.id]?.aboutHtml || ((info && info.htmlContent) ? info.htmlContent : `<p>${p.desc}</p><p>${p.note}</p>`);"
    );
  }

  if (!next.includes("if (ADMIN_CONTENT[p.id]?.rulesHtml)")) {
    next = next.replace(
      '      if (p.id === "google_ai" || p.id === "google_ai_ultra") {',
      `      if (ADMIN_CONTENT[p.id]?.rulesHtml) {
        cBox.innerHTML = ADMIN_CONTENT[p.id].rulesHtml;
      }
      else if (p.id === "google_ai" || p.id === "google_ai_ultra") {`
    );
  }

  if (!next.includes("const adminContent = ADMIN_CONTENT[p.id] || {};")) {
    next = next.replace(
      `    if (tabName === "tab-about") {
      const info = INFO_TEXTS[p.id];
      cBox.innerHTML = (info && info.htmlContent) ? info.htmlContent : \`<p>\${p.desc}</p><p>Sifariş etmək üçün WhatsApp-a yönləndiriləcəksiniz.</p>\`;
    } 
    else if (tabName === "tab-rules") {`,
      `    const adminContent = ADMIN_CONTENT[p.id] || {};

    if (tabName === "tab-about") {
      const info = INFO_TEXTS[p.id];
      cBox.innerHTML = adminContent.aboutHtml || ((info && info.htmlContent) ? info.htmlContent : \`<p>\${p.desc}</p><p>Sifariş etmək üçün WhatsApp-a yönləndiriləcəksiniz.</p>\`);
    } 
    else if (tabName === "tab-rules") {`
    );

    next = next.replace(
      '      if (p.id === "netflix" || p.id === "hbomax") {',
      `      if (adminContent.rulesHtml) {
        cBox.innerHTML = adminContent.rulesHtml;
      }
      else if (p.id === "netflix" || p.id === "hbomax") {`
    );
  }

  if (!next.includes("let list = DATA.products.filter((p) => p.active !== false).filter((p) => {")) {
    next = next.replace(
      "let list = DATA.products.filter((p) => {",
      "let list = DATA.products.filter((p) => p.active !== false).filter((p) => {"
    );
  }

  return next;
}

export function patchAppSource(source, payload) {
  const admin = normalizeAdminPayload(payload);
  const previous=extractAdminState(source);
  for(const product of admin.products){
    const old=previous.products.find(p=>p.id===product.id);
    // lastmod is a content change timestamp, never the deployment/build date.
    const publicContent=p=>JSON.stringify(Object.fromEntries(Object.entries(p||{}).filter(([key])=>
      ['title','desc','longDescription','image','imageAlt','plans','note','active','soldOut'].includes(key)||
      key.startsWith('seo')&&key!=='seoUpdatedAt')));
    if(!old||publicContent(old)!==publicContent(product))product.seoUpdatedAt=new Date().toISOString();
    for(const [index,plan]of product.plans.entries()){
      // Trust existing stable IDs, never the position/name or an incoming hash,
      // when keeping stock identity through an administrative presentation edit.
      const matches=(old?.plans||[]).filter(p=>p.id===plan.id||p.pricingId&&p.pricingId===plan.pricingId);
      if(matches.length>1)throw new Error('Paketin stok əlaqəsi qeyri-müəyyəndir.');
      const priorStock=matches[0];
      if(priorStock&&stockContract(priorStock)===stockContract(plan)){
        plan.stockSignature=signature(priorStock);plan.stockContract=stockContract(plan);
      }else if(priorStock){
        plan.stockSignature=signature({...plan,stockSignature:signature(priorStock),stockContract:stockContract(priorStock)});plan.stockContract=stockContract(plan);
      }else{
        const {stockSignature:ignored,stockContract:ignoredContract,...fresh}=plan;
        plan.stockSignature=signature(fresh);plan.stockContract=stockContract(plan);
      }
      if(plan.pricingId)continue;
      const prior=priorStock||old?.plans[index];
      const identity=p=>JSON.stringify([p.label??p.name??'',p.months,p.durationDays,p.durationMonths,p.duration_months,p.id]);
      if(prior&&identity(prior)===identity(plan)){if(prior.pricingId)plan.pricingId=prior.pricingId;}
      else plan.pricingId=randomUUID();
    }
  }

  const data = {
    brand: admin.brand,
    categories: admin.categories,
    products: admin.products
  };

  let next = source.replace(
    /const\s+PHONE_WA\s*=\s*["'][^"']+["']\s*;/,
    `const PHONE_WA = ${JSON.stringify(admin.phone_wa)};`
  );

  next = replaceObjectDeclaration(next, DATA_MARKER, data);

  next = replaceObjectDeclaration(next, UI_MARKER, {
    ...evaluateObject(next, UI_MARKER, {}),
    ...admin.ui
  });

  next = replaceObjectDeclaration(next, SITE_SECTIONS_MARKER, admin.siteSections, CONTENT_MARKER);

  next = replaceObjectDeclaration(next, CONTENT_MARKER, admin.content, INFO_MARKER);

  next = replaceObjectDeclaration(next, CMS_MARKER, admin.cms, SITE_SECTIONS_MARKER);

  return patchRuntimeHooks(next);
}

// Validate submitted URL fields without making legacy drafts unreadable.
export function validateProductUrls(data) {
 const categorySlugs=new Set();
 for(const c of data.categories||[])if(c.seoSlug){if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.seoSlug)||categorySlugs.has(c.seoSlug))throw Object.assign(Error('Kateqoriya ünvanı etibarsızdır və ya təkrarlanır: '+c.key),{status:400});categorySlugs.add(c.seoSlug);}
 const owners=new Map();
 for(const p of data.products||[]) {
  const value=String(p.seoSlug||'');
  let message=!value?'Məhsul ünvanı boşdur.':(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)||normalizeSeoSlug(value)!==value)?'Yalnız kiçik latın hərfləri, rəqəm və tire istifadə edin.':owners.has(value)?'Bu ünvan artıq '+owners.get(value)+' məhsuluna aiddir.':'';
  if(message)throw Object.assign(Error(p.id+': SEO ünvanı — '+message),{status:400,code:'PRODUCT_URL_INVALID',productId:p.id,field:'seoSlug'});
  if(p.active!==false&&!String(p.seoTitle||'').trim())throw Object.assign(Error(p.id+': SEO başlığı boşdur.'),{status:400,code:'PRODUCT_URL_INVALID',productId:p.id,field:'seoTitle'});
  owners.set(value,p.id);
 }
}
