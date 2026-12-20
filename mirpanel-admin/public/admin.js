const $ = (id) => document.getElementById(id);

const state = {
  data: null,
  baseSha: "",
  selectedId: "",
  dirty: false,
  draftSaved: false,
  draftConflict: false,
  publishStatus: "saved",
  pendingUploads: [],
  lastPublishResult: null,
  modalAction: null,
  csrfToken: "",
  previewDigest: ""
};
let draftTimer;
const recoveredImages=new Set();
async function preserveEditor(){
  if(!state.data||!state.dirty)return;
  try{if (!window.MirpanelAdminDraft) throw Error(); await window.MirpanelAdminDraft.save({data:payloadWithoutTransientPreviews(state.data),baseSha:state.baseSha,selectedId:state.selectedId}); return true;}
  catch{toast('Lokal qaralama saxlanmadı. Redaktələri itirməmək üçün bu səhifəni bağlamayın.','bad');}
}
async function sessionRequired(){await preserveEditor();location.href='/login.html?reason=session_required';}
async function recoverEditor(){
 try{
  const draft=await window.MirpanelAdminDraft?.read(),images=await window.MirpanelAdminDraft?.readFiles()||[];
  if(!draft&&!images.length)return;
  const box=document.createElement('div');box.setAttribute('role','status');box.className='card';
  const note=document.createElement('p');note.textContent='Əvvəlki redaktə qaralaması bu brauzerdə saxlanılıb. Canlı sayta yayımlanmayıb.';box.append(note);
  const restore=document.createElement('button');restore.type='button';restore.className='btn';restore.textContent='Qaralamanı bərpa et';
  restore.onclick=()=>{if(draft){state.data=draft.data;state.baseSha=draft.baseSha;state.selectedId=draft.selectedId;state.draftConflict=draft.baseSha!==loadedSha;markDirty();renderAll();}if(images.length){box.replaceChildren(note);for(const image of images){recoveredImages.add(image.productId);const retry=document.createElement('button');retry.type='button';retry.className='btn';retry.textContent='Şəkli yenidən yüklə: '+(state.data.products.find(p=>p.id===image.productId)?.title||image.productId);retry.onclick=async()=>{state.selectedId=image.productId;renderAll();await uploadProductImage(image.file);if(!recoveredImages.has(image.productId))retry.remove();};box.append(retry);}}else box.remove();};
  const discard=document.createElement('button');discard.type='button';discard.className='btn';discard.textContent='Qaralamanı sil';discard.onclick=async()=>{await window.MirpanelAdminDraft.clear();box.remove();};
  const loadedSha=state.baseSha;box.append(restore,discard);$('commitInfo').after(box);
 }catch{toast('Lokal qaralamanı oxumaq mümkün olmadı.','bad');}
}

const productImageUpload = {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: new Set(["image/jpeg", "image/png", "image/webp"])
};
const DEFAULT_SPOTIFY_RESET_URL = "https://accounts.spotify.com/az/password-reset";

function payloadWithoutTransientPreviews(value) {
  return JSON.parse(JSON.stringify(value, (key, current) => key.startsWith("_") ? undefined : current));
}

const legacyFlows = [
  ["whatsapp", "Birbaşa WhatsApp"],
  ["name_code_4", "Ad + 4 rəqəm kod"],
  ["name_code_5", "Ad + 5 rəqəm kod"],
  ["email", "Gmail form"],
  ["spotify", "Gmail + şifrə"],
  ["out_of_stock", "Stokda yoxdur"]
];

const orderFlows = [
  ["direct_whatsapp", "Birbaşa WhatsApp"],
  ["form_then_whatsapp", "Əvvəl məlumat forması, sonra WhatsApp"],
  ["confirm_then_whatsapp", "Əvvəl təsdiqləmə modalı, sonra WhatsApp"],
  ["form_confirm_whatsapp", "Əvvəl təsdiqləmə modalı, sonra məlumat forması, sonra WhatsApp"]
];

const legacyFlowDefaults = {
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
    { key: "email", type: "email", label: "Gmail ünvanınız", placeholder: "Gmail ünvanınızı yazın", required: true, enabled: true },
    { key: "password", type: "password", label: "Spotify şifrəniz", placeholder: "Spotify şifrənizi yazın", required: true, enabled: true },
    { key: "password_confirm", type: "password", label: "Spotify şifrənizi təkrar yazın", placeholder: "Şifrənizi yenidən yazın", required: true, enabled: true }
  ]
};

function validHttpsUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

const formFieldTypes = [
  ["text", "Mətn / oyunçu ID-si"],
  ["tel", "Telefon"],
  ["email", "E-poçt"],
  ["pin", "PIN / kod"],
  ["password", "Şifrə"],
  ["textarea", "Uzun qeyd"],
  ["number", "Rəqəm"],
  ["select", "Seçim"]
];

const defaultUi = {
  brandSub: "",
  bannerText: "",
  searchTitle: "",
  searchDesc: "",
  bmTitle: "",
  bmSub: "",
  footRights: ""
};

function defaultConfirmation() {
  return {
    enabled: false,
    title: "Diqqət!",
    description: "",
    confirmText: "Oxudum və təsdiqləyirəm",
    cancelText: "Ləğv et",
    footerText: "",
    helpLink: { enabled: false, label: "", url: "" }
  };
}

function defaultWhatsApp() {
  return { extraMessage: "", includeSeller: false, includeStock: false };
}

function defaultFormField() {
  return {
    key: "custom_" + crypto.randomUUID().replaceAll("-", ""),
    type: "text",
    label: "Yeni sahə",
    placeholder: "",
    required: false,
    enabled: true
  };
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
    .replaceAll("ə", "e")
    .replaceAll("ı", "i")
    .replaceAll("ö", "o")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ç", "c")
    .replaceAll("ğ", "g")
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function uniqueProductSlug(title) {
  const base=productUrlSlug(title);let value=base,n=2;
  while(base && state.data.products.some(p=>p.seoSlug===value))value=base+'-'+n++;
  return value;
}
function productUrlSlug(value) {
  return slug(value)
    .replaceAll("_", "-")
    .replace(/-almaq$/, "")
    .replace(/(^|-)hesab0(?=-|$)/g, "$1hesab")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function publicProductTitle(value) {
  return String(value || "").replace(/\s+almaq\s*$/i, "").trim();
}

function updatePublicTitlePreview(product) {
  if (!product) return;
  $("previewTitle").textContent = publicProductTitle(product.seoH1 || product.title);
  $("previewMeta").textContent = `İctimai başlıq · ${product.id} / ${product.category}`;
}

function updateProductSeoUrlPreview(value) {
  const preview = $("productSeoUrlPreview");
  if (preview) preview.textContent = `https://mirpanel.com/mehsul/${productUrlSlug(value)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function imageUrl(path) {
  if (!path) return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="#171717"/><text x="50%" y="50%" text-anchor="middle" fill="#aaa" font-family="sans-serif" font-size="16">Şəkil əlavə edilməyib</text></svg>');
  if (/^data:/i.test(path || "")) return path;
  return /^https?:/i.test(path || "")
    ? path
    : `https://mirpanel.com/${String(path || "assets/your.png").replace(/^\/+/, "")}`;
}

function ensureConfirmation(product) {
  const source = product.orderConfirmation || product.confirmationModal || {};
  const base = defaultConfirmation();

  const confirmation = {
    ...base,
    ...source,
    helpLink: {
      ...base.helpLink,
      ...(source.helpLink || {})
    }
  };

  product.orderConfirmation = confirmation;
  product.confirmationModal = confirmation;
  return confirmation;
}

function activeFormFields(product) {
  return Array.isArray(product.formFields)
    ? product.formFields.filter((field) => field.enabled !== false)
    : [];
}

function cloneLegacyFields(flow) {
  return (legacyFlowDefaults[flow] || []).map((field) => ({ ...field }));
}

function syncLegacyFlow(product, overwriteFields = false) {
  const confirmation = ensureConfirmation(product);
  const legacyFields = cloneLegacyFields(product.flow);

  if (product.flow === "out_of_stock") {
    product.soldOut = true;
    product.orderFlow = "direct_whatsapp";
    return;
  }

  if (product.flow === "whatsapp") {
    if (overwriteFields) product.formFields = [];
    if (overwriteFields || !activeFormFields(product).length) {
      product.orderFlow = confirmation.enabled ? "confirm_then_whatsapp" : "direct_whatsapp";
    }
    return;
  }

  if (legacyFields.length && (overwriteFields || !Array.isArray(product.formFields))) {
    product.formFields = legacyFields;
  }

  if (legacyFields.length && (overwriteFields || !orderFlows.some(([value]) => value === product.orderFlow))) {
    product.orderFlow = confirmation.enabled ? "form_confirm_whatsapp" : "form_then_whatsapp";
  }
}

function syncOrderFlow(product) {
  syncLegacyFlow(product);
  const confirmation = ensureConfirmation(product);
  const hasFields = activeFormFields(product).length > 0;

  if (!orderFlows.some(([value]) => value === product.orderFlow)) {
    product.orderFlow = hasFields ? "form_then_whatsapp" : "direct_whatsapp";
  }

  if (confirmation.enabled && product.orderFlow === "direct_whatsapp") {
    product.orderFlow = "confirm_then_whatsapp";
  }
}

function ensureProduct(product) {
  product.id = slug(product.id || product.title || "product");
  product._stableId = product._stableId || product.id;
  product.order = Number.isFinite(Number(product.order)) ? Number(product.order) : 0;
  product.category = product.category || "all";
  product.image = Object.hasOwn(product, "image") ? String(product.image || "") : "";
  product.imageAlt = product.imageAlt || product.title || product.id;
  product.currency = product.currency || "₼";
  product.title = product.title || product.id;
  product.variant = product.variant || "";
  product.badge = product.badge || "";
  product.desc = product.desc || "";
  product.note = product.note || "";
  product.longDescription = product.longDescription || product.seoContent || "";
  product.usageRules = product.usageRules || "";
  product.deliveryText = product.deliveryText || "";
  product.availabilityText = product.availabilityText || "";
  product.seoSlug = product.seoSlug ? productUrlSlug(product.seoSlug) : "";
  product.seoTitle = product.seoTitle || "";
  product.seoDescription = product.seoDescription || "";
  product.seoH1 = product.seoH1 || product.title;
  product.seoPrimaryKeyword = product.seoPrimaryKeyword || String(product.seoKeywords || "").split(",")[0].trim() || `${product.title} almaq`;
  product.seoRelatedKeywords = product.seoRelatedKeywords || String(product.seoKeywords || "").split(",").slice(1).join(",").trim();
  product.seoKeywords = product.seoKeywords || "";
  product.seoContent = product.seoContent || "";
  product.seoIndex = product.seoIndex !== false;
  product.includeInSitemap = product.includeInSitemap !== false;
  product.seoOgTitle = product.seoOgTitle || "";
  product.seoOgDescription = product.seoOgDescription || "";
  product.seoOgImage = product.seoOgImage || product.image;
  product.banner = {
    enabled: product.banner?.enabled === true,
    desktopImage: product.banner?.desktopImage || product.image,
    mobileImage: product.banner?.mobileImage || "",
    title: product.banner?.title || product.title,
    description: product.banner?.description || product.desc,
    alt: product.banner?.alt || product.imageAlt || `${product.title} banneri`,
    order: Number.isFinite(Number(product.banner?.order))
      ? Math.max(1, Math.trunc(Number(product.banner.order)))
      : Math.max(1, Math.trunc(Number(product.order)) || 1)
  };
  product.flow = product.flow || "whatsapp";
  product.soldOut = Boolean(product.soldOut);
  product.active = product.active !== false;
  product.stock = product.stock === undefined || product.stock === "" ? null : product.stock;
  product.stockEnabled = Boolean(product.stockEnabled);
  product.seller = product.seller || "";
  product.bestSeller = Boolean(product.bestSeller);
  if (product.id === "spotify") {
    product.spotifyPasswordResetUrl = product.spotifyPasswordResetUrl || DEFAULT_SPOTIFY_RESET_URL;
  }
  product.formFields = Array.isArray(product.formFields) ? product.formFields : cloneLegacyFields(product.flow);
  product.formTitle = product.formTitle || "";
  product.whatsapp = { ...defaultWhatsApp(), ...(product.whatsapp || {}) };
  product.plans = Array.isArray(product.plans) ? product.plans : [];
  ensureConfirmation(product);
  syncOrderFlow(product);
  if (product.stockEnabled && product.stock !== null && Number(product.stock) > 0 && product.flow !== "out_of_stock") product.soldOut = false;
  return product;
}

function hasStockValue(product) {
  return product.stock !== null && product.stock !== "" && product.stock !== undefined && Number.isFinite(Number(product.stock));
}

function applyStockState(product) {
  if (!product.stockEnabled || !hasStockValue(product)) {
    return;
  }

  const stock = Math.max(0, Number(product.stock));
  product.stock = stock;
  product.soldOut = stock <= 0;

  if (stock > 0 && product.flow === "out_of_stock") {
    product.flow = "whatsapp";
  }
}

function syncAllProducts() {
  if (!state.data) return;
  state.data.products.forEach(ensureProduct);
  state.data.ui = { ...defaultUi, ...(state.data.ui || {}) };
}

function selectedProduct() {
  const product = state.data?.products.find((item) => item.id === state.selectedId) || null;
  return product ? ensureProduct(product) : null;
}

async function api(path, options = {}) {
  const controller = new AbortController();
  const {timeoutMs,...requestOptions}=options;
  const timer = setTimeout(() => controller.abort(), timeoutMs ?? (!options.method || options.method === "GET" ? 25000 : 120000));
  try {
  const response = await fetch(path, {
    ...requestOptions,
    signal: controller.signal,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(state.csrfToken ? { "X-CSRF-Token": state.csrfToken } : {}),
      ...(options.headers || {})
    }
  });
  if (!/application\/json\b/i.test(response.headers.get("content-type") || "")) throw new Error("Server düzgün cavab göndərmədi. Yenidən cəhd edin.");
  const payload = await response.json();
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Server məlumatı düzgün deyil. Yenidən cəhd edin.");
  if (!response.ok) {
    const error = new Error((window.MirpanelTeam&&window.MirpanelTeamI18n?.error(payload.error,response.status,payload.code))||payload.error||`Server xətası: ${response.status}`);
    error.serverMessage = payload.error;
    error.status = response.status;
    error.code = payload.code;
    error.conflicts = payload.conflicts;
    if(payload.code==='PRODUCT_URL_INVALID'&&state.data?.products.some(p=>p.id===payload.productId)){
      state.selectedId=payload.productId;showView('products');renderProductForm();const input=$(payload.field==='seoTitle'?'productSeoTitle':'productSeoSlug');window.revealProductEditorField?.(input);input.setCustomValidity(payload.error);input.reportValidity();input.focus();
    }
    throw error;
  }
  return payload;
  } catch (error) {
    if (error.name === "AbortError" || error instanceof TypeError || error instanceof SyntaxError) {
      throw new Error((window.MirpanelTeam&&window.MirpanelTeamI18n?.error(null,503))||"Admin xidməti hazırda cavab vermir. Yenidən cəhd edin; daxil etdiyiniz dəyişikliklər qorunub.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const result = String(reader.result || "");
      resolve(result.includes(",") ? result.split(",").pop() : result);
    });
    reader.addEventListener("error", () => reject(new Error("Şəkil faylı oxunmadı.")));
    reader.readAsDataURL(file);
  });
}

function setImageUploadStatus(text, type = "") {
  const element = $("productImageUploadStatus");
  if (!element) return;
  element.textContent = text;
  element.classList.toggle("good", type === "good");
  element.classList.toggle("bad", type === "bad");
}

async function uploadProductImage(file) {
  const product = selectedProduct();
  if (!product) return toast("Əvvəl məhsul seç.", "bad");
  if (!file) return;

  if (file.size > productImageUpload.maxSize) {
    setImageUploadStatus("Fayl ölçüsü böyükdür. Maksimum 5 MB.", "bad");
    toast("Fayl ölçüsü böyükdür.", "bad");
    return;
  }

  // The existing upload endpoint validates raster signatures. Decode SVG as an image
  // in the browser and stage a PNG through the same validated endpoint.
  if(file.type==="image/svg+xml"){
    const url=URL.createObjectURL(file);
    try{
      const image=new Image();image.src=url;await image.decode();
      const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if(!blob||blob.size>productImageUpload.maxSize)throw Error("Şəkil maksimum 5 MB ola bilər.");
      file=new File([blob],file.name.replace(/\.svg$/i,"")+".png",{type:"image/png"});
    }catch(error){setImageUploadStatus("SVG şəkli oxunmadı.", "bad");toast(error.message,"bad");return;}
    finally{URL.revokeObjectURL(url);}
    if(selectedProduct()?.id!==product.id)return;
  }
  if (!productImageUpload.allowedTypes.has(file.type)) {
    setImageUploadStatus("Bu fayl tipi dəstəklənmir. JPG, PNG, WEBP və SVG qəbul edilir.", "bad");
    toast("Bu fayl tipi dəstəklənmir.", "bad");
    return;
  }

  const previewUrl=URL.createObjectURL(file);
  $("previewImage").src = previewUrl;
  setImageUploadStatus("Şəkil yüklənir...");
  setLoading(true, "Şəkil GitHub-a yüklənir...");

  try {
    try{await window.MirpanelAdminDraft?.file(file,product.id);}catch{toast('Şəkil qaralaması lokal saxlanmadı. Yükləmə bitənədək səhifəni bağlamayın.','bad');}
    const contentBase64 = await readFileAsBase64(file);
    const payload = await api("/api/upload-product-image", {
      method: "POST",
      body: JSON.stringify({
        productId: product.id,
        fileName: file.name,
        mimeType: file.type,
        contentBase64
      })
    });

    if(payload.ok!==true||payload.staged!==true||typeof payload.path!=='string'||!payload.path)throw Error('Şəklin saxlanması təsdiqlənmədi. Yenidən cəhd edin.');
    product.image = payload.path;
    product._imagePreview = payload.previewDataUrl || "";
    try{await window.MirpanelAdminDraft?.file(file,product.id,payload.path);}catch{/* Existing retained file can still be retried after login. */}
    recoveredImages.delete(product.id);
    $("productImage").value = payload.path;
    $("previewImage").src = payload.previewDataUrl || imageUrl(payload.path);
    markDirty();
    renderProducts();
    setImageUploadStatus(`Yükləndi: ${file.name} · ${Math.ceil(file.size/1024)} KB`, "good");
    toast("Şəkil yükləndi. İndi Saxla bas.", "good");
  } catch (error) {
    $("previewImage").src = imageUrl(product.image);
    setImageUploadStatus(error.message || "Şəkil yüklənmədi.", "bad");
    if (error.status === 401 && error.code === "ADMIN_SESSION_REQUIRED") await sessionRequired();
    else toast(error.message || "Şəkil yüklənmədi.", "bad");
  } finally {
    URL.revokeObjectURL(previewUrl);
    setLoading(false);
    $("productImageFile").value = "";
  }
}

function setLoading(active, text = "Yüklənir...") {
  $("loading").classList.toggle("hidden", !active);
  $("loadingText").textContent = text;
  $("saveBtn").disabled = active || state.catalogReadOnly===true;
  $("refreshBtn").disabled = active;
}

function toast(text, type = "good") {
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = text;
  $("toasts").appendChild(item);
  setTimeout(() => item.remove(), 4200);
}

function markDirty() {
  state.dirty = true;
  state.draftSaved = false;
  state.publishStatus = "unsaved";
  state.previewDigest = "";
  renderStats();
  document.dispatchEvent(new Event("mirpanel:product-edit-change"));
  clearTimeout(draftTimer);draftTimer=setTimeout(preserveEditor,200);
}

function automaticOrderFlow(product) {
  return activeFormFields(product).length ? "form_confirm_whatsapp" : "confirm_then_whatsapp";
}

function refreshOrderFlowDisplay(product) {
  const input = $("productOrderFlow");
  if (!input || !product) return;
  const target = formTarget(product);
  input.value = target === product || !Array.isArray(target.formFields) ? automaticOrderFlow(product) : automaticOrderFlow(target);
  input.disabled = true;
}

function renderOptions(items, selected) {
  return items.map(([value, label]) => `
    <option value="${escapeHtml(value)}" ${value === selected ? "selected" : ""}>
      ${escapeHtml(label)}
    </option>
  `).join("");
}

function minimumPrice(product) {
  const prices = (product.plans || [])
    .map((plan) => Number(plan.price))
    .filter((price) => price > 0);
  return prices.length ? Math.min(...prices).toFixed(2) : "0.00";
}

async function loadState() {
  if(state.catalogLoading)return;
  state.catalogLoading=true;
  $("commitInfo").textContent="Məhsul kataloqu yoxlanılır…";
  $("saveBtn").disabled=true;
  try {
    const payload = await api("/api/admin/state");
    if (!payload.data || !Array.isArray(payload.data.products) || typeof payload.sha !== "string" || !payload.csrfToken) {
      throw new Error("Admin məlumatları tam yüklənmədi. Yenilə düyməsi ilə yenidən cəhd edin.");
    }
    state.data = payload.data;
    state.catalogReadOnly=payload.readOnly===true;
    state.baseSha = payload.sha;
    state.currentSha = payload.currentSha || payload.sha;
    state.draftRevision = payload.draftRevision || 0;
    state.draftSaved = payload.draftSaved === true;
    state.draftConflict = payload.draftConflict === true;
    state.publishStatus = state.draftSaved ? "ready" : "saved";
    state.pendingUploads = Array.isArray(payload.pendingUploads) ? payload.pendingUploads : [];
    state.csrfToken = payload.csrfToken || state.csrfToken;
    state.previewDigest = "";
    state.data.products = (state.data.products || []).map(ensureProduct);
    state.data.categories = Array.isArray(state.data.categories) ? state.data.categories : [];
    state.data.content = state.data.content || {};
    state.data.ui = { ...defaultUi, ...(state.data.ui || {}) };
    if (!state.data.products.some(product => product.id === state.selectedId)) state.selectedId = state.data.products[0]?.id || "";
    state.dirty = state.draftSaved;
    $("commitInfo").textContent = state.catalogReadOnly
      ? "Son təsdiqlənmiş kataloq göstərilir · Redaktəni yayımlamaq üçün Yenilə düyməsinə basın."
      : `Yükləndi: ${new Date(payload.loadedAt).toLocaleString("az-AZ")} / ${payload.sha.slice(0, 7)}`;
    renderAll();
    window.dispatchEvent(new Event('mirpanel:product-catalog-loaded'));
    await recoverEditor();
  } catch (error) {
    if (error.status === 401 && error.code === "ADMIN_SESSION_REQUIRED") await sessionRequired();
    else {
      $("commitInfo").textContent = error.code === "GITHUB_ACCESS_FAILED"
        ? "Giriş uğurludur · GitHub bağlantısına icazə verilmədi"
        : "Məlumatlar yüklənmədi · Yenilə düyməsi ilə təkrar cəhd edin";
      toast(error.message, "bad");
    }
  } finally {
    state.catalogLoading=false;
    $("saveBtn").disabled=!state.data||state.catalogReadOnly;
  }
}

async function saveState() {
  if (!state.data) return;
  if(state.catalogLoading||state.catalogReadOnly){toast('Kataloq hazırda yalnız oxumaq üçündür. Yeniləyib təkrar yoxlayın.','bad');return;}
  const guideError=window.adminOrderGuideError?.(state.data.products||[]);
  if(guideError){toast(guideError,'bad');return;}
  if(recoveredImages.size){toast('Qaralamadakı şəkilləri yenidən yükləyin, sonra Saxla basın.','bad');return;}
  // A deployment may preserve authentication but replace transient staged bytes.
  // Restage retained files and require a fresh preview; never publish broken paths.
  try{
    const current=await api('/api/session'),files=await window.MirpanelAdminDraft?.readFiles()||[],selected=state.selectedId;
    let restaged=false;
    for(const image of files){const product=state.data.products.find(p=>p.id===image.productId);if(!image.uploadedPath||product?.image!==image.uploadedPath||(current.pendingUploads||[]).includes(image.uploadedPath.split('?')[0]))continue;
      recoveredImages.add(image.productId);state.selectedId=image.productId;await uploadProductImage(image.file);if(recoveredImages.has(image.productId)){state.selectedId=selected;return;}restaged=true;}
    state.selectedId=selected;
    if(restaged){renderAll();toast('Server yenilənib. Şəkillər bərpa edildi; önizləməni yenidən yoxlayıb Saxla basın.','bad');return;}
  }catch(error){if(error.status===401&&error.code==='ADMIN_SESSION_REQUIRED')await sessionRequired();else toast(error.message||'Saxlama yoxlanmadı. Yenidən cəhd edin.','bad');return;}
  if (!state.dirty) {
    toast("Saxlanacaq dəyişiklik yoxdur.", "bad");
    return;
  }

  syncAllProducts();
  const slugOwners = new Set();
  const invalidSlug = state.data.products.find(p => { const invalid = !p.seoSlug || slugOwners.has(p.seoSlug); slugOwners.add(p.seoSlug); return invalid; });
  if (invalidSlug) {
    state.selectedId=invalidSlug.id;showView('products');renderProductForm();
    const input=$('productSeoSlug');window.revealProductEditorField?.(input);
    input.setCustomValidity(!invalidSlug.seoSlug?'Məhsul ünvanı boşdur.':'Bu məhsul ünvanı artıq istifadə olunur.');input.reportValidity();input.focus();return;
  }

  const spotify = state.data.products.find((product) => product.id === "spotify");
  if (spotify && !validHttpsUrl(spotify.spotifyPasswordResetUrl)) {
    toast("Spotify şifrə sıfırlama linki etibarlı https:// URL olmalıdır.", "bad");
    state.selectedId = spotify.id;
    showView("products");
    renderProductForm();
    window.revealProductEditorField?.($("spotifyPasswordResetUrl"));
    $("spotifyPasswordResetUrl").focus();
    return;
  }

  const invalidHelp = state.data.products.find((product) => {
    const help = ensureConfirmation(product).helpLink;
    return help.enabled && help.url && !help.url.startsWith("https://");
  });

  if (invalidHelp) {
    toast(`${invalidHelp.title}: kömək linki yalnız https:// ilə başlamalıdır.`, "bad");
    state.selectedId=invalidHelp.id;showView('products');renderProductForm();
    window.revealProductEditorField?.($("orderConfirmationHelpUrl"));
    $("orderConfirmationHelpUrl").focus();
    return;
  }

  const hadSavedDraft = state.draftSaved;
  state.publishStatus = "github";
  renderStats();
  setLoading(true, "Dəyişikliklər GitHub-a yazılır...");
  try {
    const payload = await api("/api/admin/save", {
      method: "POST",
      body: JSON.stringify({
        baseSha: state.baseSha,
        draftRevision: state.draftRevision || 0,
        choices: state.editorChoices,
        data: payloadWithoutTransientPreviews(state.data),
        previewDigest: state.previewDigest
      })
    });
    await acceptPublication(payload);
  } catch (error) {
    if (!error.status || error.status >= 500) {
      state.uncertainPublish = state.previewDigest;
      if (await reconcilePublication() === "confirmed") return;
    }
    state.publishStatus = "failed";
    state.dirty = true;
    state.draftSaved = hadSavedDraft;
    if (error.status === 409) state.draftConflict = true;
    renderStats();
    if (error.status === 401 && error.code === "ADMIN_SESSION_REQUIRED") await sessionRequired();
    else if (error.code === "EDITOR_FIELD_CONFLICT") window.showEditorConflicts?.(error.conflicts);
    else if (error.status === 409) toast(error.message + " Dəyişiklikləriniz qalır.", "bad");
    else toast(error.message, "bad");
  } finally {
    setLoading(false);
  }
}

async function reconcilePublication() {
  const digest = state.uncertainPublish;
  if (!digest || digest !== state.previewDigest) return "none";
  try {
    const result = await api(`/api/admin/save-status?digest=${encodeURIComponent(digest)}`);
    if (digest !== state.previewDigest) return "none";
    if (result.publication) {
      await acceptPublication(result.publication);
      return "confirmed";
    }
    if (!result.pending) { state.uncertainPublish = ""; return "none"; }
  } catch { /* Unverified: never automatically submit the write again. */ }
  return "pending";
}

async function acceptPublication(payload) {
    if(typeof payload.sha!=='string'||typeof payload.commitSha!=='string'||!payload.sha||!payload.commitSha)throw Error('Saxlama server tərəfindən təsdiqlənmədi. Yenidən cəhd edin.');
    state.uncertainPublish = "";
    state.editorChoices = {};
    if (payload.data) {
      state.data = payload.data;
      state.data.products = state.data.products.map(ensureProduct);
    }
    state.baseSha = payload.sha;
    state.currentSha = payload.sha;
    state.draftRevision = 0;
    state.previewDigest = "";
    state.dirty = false;
    state.draftSaved = false;
    state.draftConflict = false;
    state.publishStatus = "cloudflare";
    state.pendingUploads = [];
    $("commitInfo").textContent = `Commit: ${payload.commitSha.slice(0, 7)} / ${new Date(payload.committedAt).toLocaleString("az-AZ")}`;
    renderAll();
    state.lastPublishResult = payload;
    clearTimeout(draftTimer);await window.MirpanelAdminDraft?.clear().catch(()=>{});
    toast("Saxlandı · canlı yayım ayrıca yoxlanılır.");
}

function renderStats() {
  if (!state.data) return;
  $("statProducts").textContent = state.data.products.length;
  $("statActive").textContent = state.data.products.filter((p) => p.active !== false).length;
  $("statCategories").textContent = state.data.categories.length;
  $("statDirty").textContent = state.dirty ? "Var" : "Yoxdur";
  const changeStatus = $("changeStatus");
  if (changeStatus) {
    const labels = {
      saved: "Saxlanmamış dəyişiklik yoxdur",
      unsaved: "Saxlanmamış dəyişiklik",
      uploading: "Şəkil yüklənir",
      "save-ready": "Yadda saxlanmağa hazırdır",
      "upload-failed": "Şəkil yüklənmədi — köhnə banner qorunub",
      ready: state.draftConflict ? "Yayımlama dayandırılıb — GitHub məlumatı dəyişib" : "Qaralama saxlandı",
      github: "GitHub-a göndərilir",
      cloudflare: "Yayım gedir · canlı təsdiq gözlənilir",
      live: "Canlıda təsdiqləndi",
      failed: "Xəta baş verdi — dəyişiklikləriniz qorunub"
    };
    changeStatus.textContent = labels[state.publishStatus] || labels.saved;
    changeStatus.classList.toggle("dirty", ["unsaved", "uploading", "save-ready", "upload-failed", "failed"].includes(state.publishStatus));
    changeStatus.dataset.status = state.publishStatus;
  }
}

function renderFilters() {
  const current = $("categoryFilter").value || "all";
  $("categoryFilter").innerHTML = `
    <option value="all">Bütün kateqoriyalar</option>
    ${state.data.categories.map((cat) => `
      <option value="${escapeHtml(cat.key)}">${escapeHtml(cat.name)}</option>
    `).join("")}
  `;
  $("categoryFilter").value = [...$("categoryFilter").options].some((o) => o.value === current) ? current : "all";
}

function renderProducts() {
  const query = $("searchInput").value.trim().toLowerCase();
  const category = $("categoryFilter").value;
  const status = $("statusFilter").value;

  const products = state.data.products
    .slice()
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    .filter((product) => {
      const blob = [product.title, product.id, product.badge, product.variant].join(" ").toLowerCase();
      const visibleByStatus =
        status === "all" ||
        (status === "active" && product.active !== false) ||
        (status === "inactive" && product.active === false) ||
        (status === "soldout" && (product.soldOut || (product.stockEnabled && hasStockValue(product) && Number(product.stock) <= 0)));
      return (!query || blob.includes(query)) &&
        (category === "all" || product.category === category) &&
        visibleByStatus;
    });

  if (!products.length) {
    $("productList").innerHTML = `<div class="emptyState">Nəticə tapılmadı.</div>`;
    document.dispatchEvent(new Event("mirpanel:product-list-render"));
    return;
  }

  const list = $("productList");
  const scrollTop = list.scrollTop;
  list.innerHTML = products.map((product) => `
    <div class="productFeatureRow" data-product-row="${escapeHtml(product.id)}">
      <button type="button" class="productDragHandle" aria-label="Sıranı dəyiş: ${escapeHtml(product.title)}">⋮⋮</button>
      <button type="button" class="productItem ${product.id === state.selectedId ? "active" : ""} ${product.active === false ? "isHiddenProduct" : ""}" data-id="${escapeHtml(product.id)}">
      <img src="${escapeHtml(product._imagePreview || imageUrl(product.image))}" alt="">
      <div class="productRowInfo">
        <div class="productRowName"><strong>${escapeHtml(product.title)}</strong>${product.bestSeller ? '<span class="productFeaturedBadge">⭐ <span>Hamı alır</span></span>' : ''}</div>
        <span class="productRowMeta"><i class="productStateDot"></i>${product.active === false ? "Gizli" : escapeHtml(state.data.categories.find(c=>c.key===product.category)?.name||product.category)+" · "+product.plans.length+" paket"}</span>
      </div>
      <b class="price">${minimumPrice(product)} ${escapeHtml(product.currency)}</b><span class="productRowArrow">›</span>
    </button></div>
  `).join("");
  list.scrollTop = scrollTop;
  list.querySelectorAll(".productItem").forEach(button => {
    button.addEventListener("click", () => {
      state.selectedId = button.dataset.id;
      $("productsView").classList.add("productEditing");
      renderProducts();
      renderProductForm();
    });
  });
  list.querySelectorAll(".productDragHandle").forEach(handle=>{
    handle.addEventListener("pointerdown",beginProductDrag);
    handle.addEventListener("keydown",event=>{
      if(!["ArrowUp","ArrowDown"].includes(event.key))return;
      event.preventDefault();
      const row=handle.closest("[data-product-row]");
      const target=event.key==="ArrowUp"?row.previousElementSibling:row.nextElementSibling;
      if(target?.dataset.productRow)moveProduct(row.dataset.productRow,target.dataset.productRow,event.key==="ArrowDown");
      [...list.querySelectorAll("[data-product-row]")].find(r=>r.dataset.productRow===row.dataset.productRow)?.querySelector(".productDragHandle")?.focus();
    });
  });
  document.dispatchEvent(new Event("mirpanel:product-list-render"));
}

function moveProduct(productId,anchorId,after){
 const ordered=[...state.data.products].sort((a,b)=>(validProductOrder(a)||99999)-(validProductOrder(b)||99999));
 const product=ordered.find(p=>p.id===productId),anchor=ordered.find(p=>p.id===anchorId);
 if(!product||product===anchor||(anchorId&&!anchor))return;
 ordered.splice(ordered.indexOf(product),1);
 ordered.splice(anchor?ordered.indexOf(anchor)+(after?1:0):ordered.length,0,product);
 ordered.forEach((p,i)=>p.order=i+1);
 state.data.products=ordered;
 renderProducts();
 const selected=selectedProduct();
 if(selected)renderProductPosition(selected);
 queueProductPosition(productId,anchorId,after);
}

function beginProductDrag(event){
 if(event.button!==0)return;
 const handle=event.currentTarget,row=handle.closest("[data-product-row]"),list=$("productList"),productId=row.dataset.productRow;
 const startY=event.clientY,startX=event.clientX;
 let dragging=false,target=null,after=false;
 const timer=setTimeout(()=>{dragging=true;row.classList.add("productDragging");},event.pointerType==="touch"?250:0);
 handle.setPointerCapture(event.pointerId);
 const clearTarget=()=>{target?.classList.remove("productDropBefore","productDropAfter");target=null;};
 const move=e=>{
   if(!dragging){
    if(Math.abs(e.clientX-startX)+Math.abs(e.clientY-startY)>12){clearTimeout(timer);}
    return;
   }
   const next=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-product-row]");
   clearTarget();
   if(!next||next===row||!list.contains(next))return;
   target=next;const box=target.getBoundingClientRect();after=e.clientY>box.top+box.height/2;
   target.classList.add(after?"productDropAfter":"productDropBefore");
 };
 const finish=e=>{
   clearTimeout(timer);
   handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",finish);handle.removeEventListener("pointercancel",finish);
   row.classList.remove("productDragging");
   const anchorId=target?.dataset.productRow;
   clearTarget();
   if(e.type==="pointerup"&&dragging&&anchorId)moveProduct(productId,anchorId,after);
 };
 handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",finish);handle.addEventListener("pointercancel",finish);
}

const saleState = new Map();
const saleWrites = new Map();
let saleRead;
function renderSaleSwitch(product) {
  const select = $("productSoldOut");
  const cached = saleState.get(product.id);
  select.value = String(saleWrites.get(product.id) ?? cached ?? Boolean(product.soldOut));
  select.disabled = saleWrites.has(product.id) || cached === undefined;
  if (cached !== undefined || saleRead?.id === product.id) return;

  const read = { id: product.id };
  saleRead = read;
  api('/api/admin/payment-sale-state?productId=' + encodeURIComponent(product.id)).then(({paused}) => {
    if (saleRead !== read) return;
    saleState.set(product.id, paused);
    if (state.selectedId === product.id) renderSaleSwitch(product);
  }).catch(error => {
    if (saleRead === read && state.selectedId === product.id) toast(error.message, "bad");
  }).finally(() => {
    if (saleRead === read) saleRead = null;
  });
}

function renderProductForm() {
  const product = selectedProduct();
  $("productEmpty").classList.toggle("hidden", Boolean(product));
  $("productForm").classList.toggle("hidden", !product);
  if (!product) return;

  const confirmation = ensureConfirmation(product);
  $("previewImage").src = product._imagePreview || imageUrl(product.image);
  updatePublicTitlePreview(product);

  setValue("productActive", product.active !== false, "checked");
  renderProductPosition(product);
  setValue("productId", product.id);
  setValue("productTitle", product.title);
  setValue("productVariant", product.variant);
  $("productCategory").innerHTML = renderOptions(state.data.categories.map((c) => [c.key, c.name]), product.category);
  $("productFlow").innerHTML = renderOptions(legacyFlows, product.flow);
  $("productOrderFlow").innerHTML = renderOptions([
    ["confirm_then_whatsapp", "Şərtlər → Səbət → Ödəniş"],
    ["form_confirm_whatsapp", "Şərtlər → Müştəri məlumatları → Səbət → Ödəniş"]
  ], automaticOrderFlow(product));
  setValue("productImage", product.image);
  setImageUploadStatus("JPG, PNG, WEBP və SVG. Maksimum 5 MB.");
  setValue("productBadge", product.badge);
  setValue("productCurrency", product.currency);
  renderSaleSwitch(product);
  setValue("productStock", product.stock ?? "");
  setValue("productStockEnabled", product.stockEnabled, "checked");
  setValue("productSeller", product.seller);
  setValue("productBestSeller", product.bestSeller, "checked");
  setValue("productDesc", product.desc);
  setValue("productNote", product.note);
  setValue("productDeliveryType", product.deliveryType || 'manual');
  setValue("productDeliveryText", product.deliveryText || '');
  setValue("productCommissionFree", product.commissionFree === true, 'checked');
  setValue("productSeoSlug", product.seoSlug || "");
  updateProductSeoUrlPreview(product.seoSlug || "");
  setValue("productSeoTitle", product.seoTitle || "");
  setValue("productSeoDescription", product.seoDescription || "");
  setValue("productSeoH1", product.seoH1 || product.title);
  setValue("productSeoPrimaryKeyword", product.seoPrimaryKeyword || "");
  setValue("productSeoRelatedKeywords", product.seoRelatedKeywords || "");
  setValue(
    "productSeoKeywords",
    Array.isArray(product.seoKeywords) ? product.seoKeywords.join(", ") : (product.seoKeywords || "")
  );
  setValue("productSeoContent", product.seoContent || "");
  setValue("aboutHtml", state.data.content[product.id]?.aboutHtml || "");
  setValue("rulesHtml", state.data.content[product.id]?.rulesHtml || "");

  setValue("orderConfirmationEnabled", confirmation.enabled, "checked");
  setValue("orderConfirmationTitle", confirmation.title);
  setValue("orderConfirmationDescription", confirmation.description);
  setValue("orderConfirmationConfirmText", confirmation.confirmText);
  setValue("orderConfirmationCancelText", confirmation.cancelText);
  setValue("orderConfirmationFooterText", /WhatsApp avtomatik açılacaq/i.test(confirmation.footerText || "") ? "Təsdiqdən sonra səbətə və ödənişə keçə bilərsiniz." : confirmation.footerText);
  updateLegacyConfirmationHint(confirmation.footerText);
  setValue("orderConfirmationHelpEnabled", confirmation.helpLink.enabled, "checked");
  setValue("orderConfirmationHelpLabel", confirmation.helpLink.label);
  setValue("orderConfirmationHelpUrl", confirmation.helpLink.url);
  const spotifySettings = $("spotifyPasswordResetSettings");
  const isSpotify = product.id === "spotify";
  spotifySettings.classList.toggle("hidden", !isSpotify);
  $("spotifyPasswordResetUrl").disabled = !isSpotify;
  setValue("spotifyPasswordResetUrl", isSpotify ? (product.spotifyPasswordResetUrl || DEFAULT_SPOTIFY_RESET_URL) : "");

  setValue("whatsappIncludeSeller", product.whatsapp.includeSeller, "checked");
  setValue("whatsappIncludeStock", product.whatsapp.includeStock, "checked");
  setValue("whatsappExtraMessage", product.whatsapp.extraMessage);

  updateHelpFields();
  renderPlans(product);
  renderFormFields(product);
  document.dispatchEvent(new Event("mirpanel:product-render"));
}

function setValue(id, value, prop = "value") {
  $(id)[prop] = value;
}

function validProductOrder(product) {
  const order = Number(product?.order);
  return Number.isInteger(order) && order > 0 ? order : null;
}

function sortProductsByOrder() {
  state.data.products = state.data.products
    .map((product, index) => ({ product, index }))
    .sort((a, b) => {
      const aOrder = validProductOrder(a.product) ?? Number.MAX_SAFE_INTEGER;
      const bOrder = validProductOrder(b.product) ?? Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder || a.index - b.index;
    })
    .map(({ product }) => product);
}

function hasUniqueProductOrders() {
  const orders = state.data.products.map(validProductOrder);
  return orders.every((order) => order !== null) && new Set(orders).size === orders.length;
}

function renumberProducts(selectedProduct = null, requestedOrder = null, displacedProduct = null) {
  const total = state.data.products.length;
  const targetOrder = selectedProduct
    ? Math.min(total, Math.max(1, Number(requestedOrder) || 1))
    : null;
  const reserved = new Map();

  if (selectedProduct && targetOrder !== null) {
    reserved.set(targetOrder, selectedProduct);
  }
  if (displacedProduct && targetOrder > 1 && displacedProduct !== selectedProduct) {
    reserved.set(targetOrder - 1, displacedProduct);
  }

  const products = state.data.products
    .map((product, index) => ({
      product,
      index,
      order: validProductOrder(product) ?? Number.MAX_SAFE_INTEGER
    }))
    .filter(({ product }) => ![...reserved.values()].includes(product))
    .sort((a, b) => a.order - b.order || a.index - b.index);

  let order = 1;
  for (const { product } of products) {
    while (reserved.has(order)) order += 1;
    product.order = order;
    order += 1;
  }

  for (const [reservedOrder, product] of reserved) {
    product.order = reservedOrder;
  }

  sortProductsByOrder();
}

function nextProductOrder() {
  return state.data.products.reduce(
    (highest, product) => Math.max(highest, validProductOrder(product) || 0),
    0
  ) + 1;
}

function bindProductField(id, update) {
  const handler = () => {
    const product = selectedProduct();
    if (!product) return;
    update(product, $(id));
    syncOrderFlow(product);
    markDirty();
    renderProducts();
  };
  $(id).addEventListener("input", handler);
  $(id).addEventListener("change", handler);
}

bindProductField("productActive", (p, e) => p.active = e.checked);
function renderProductPosition(product) {
  const host = $("productOrder");
  const products=[...state.data.products].sort((a,b)=>(validProductOrder(a)||99999)-(validProductOrder(b)||99999));
  const index=products.indexOf(product);
  host.replaceChildren();
  for(const [offset,text,label] of [[-1,"−","Sıranı azalt"],[0,String(index+1),"Cari sıra"],[1,"+","Sıranı artır"]]){
    const control=document.createElement(offset?"button":"span");
    control.textContent=text;control.setAttribute("aria-label",label);
    if(offset){control.type="button";control.disabled=!products[index+offset];control.onclick=()=>moveProduct(product.id,products[index+offset].id,offset>0);}
    host.append(control);
  }
}
let positionQueue=Promise.resolve(),positionRevision=0;
function queueProductPosition(productId,anchorId,after){
 const revision=++positionRevision;let status=$('productPositionStatus');if(!status){status=document.createElement('small');status.id='productPositionStatus';status.setAttribute('role','status');$('productOrder').after(status);}status.textContent='Saxlanılır…';
 positionQueue=positionQueue.catch(()=>{}).then(async()=>{
  try{const result=await api('/api/admin/home-featured',{method:'POST',body:JSON.stringify({operation:'move',productId,anchorId,after})});if(revision===positionRevision){for(const x of result.orders){const p=state.data.products.find(p=>p.id===x.id);if(p)p.order=x.order;}status.textContent='Saxlanıldı';document.dispatchEvent(new CustomEvent('mirpanel:product-position-saved',{detail:result.orders}));renderProducts();const selected=selectedProduct();if(selected)renderProductPosition(selected);}}
  catch(e){if(revision===positionRevision)status.textContent='Sıra saxlanmadı: '+e.message;toast('Sıra saxlanmadı. Yenidən mövqeyi seçin.','bad');}
 });
}
bindProductField("productId", (p, e) => {
  const oldId = p.id;
  const nextId = slug(e.value);
  if (!nextId) return;
  p.id = nextId;
  state.selectedId = nextId;
  state.data.content[nextId] = state.data.content[oldId] || {};
  if (oldId !== nextId) delete state.data.content[oldId];
});
bindProductField("productTitle", (p, e) => { p.title = e.value; updatePublicTitlePreview(p); });
bindProductField("productVariant", (p, e) => p.variant = e.value);
bindProductField("productCategory", (p, e) => p.category = e.value);
bindProductField("productFlow", (p, e) => {
  p.flow = e.value;
  syncLegacyFlow(p, true);
});
bindProductField("productOrderFlow", (p, e) => p.orderFlow = e.value);
bindProductField("productImage", (p, e) => { p.image = e.value; $("previewImage").src = imageUrl(p.image); });
bindProductField("productBadge", (p, e) => p.badge = e.value);
bindProductField("productCurrency", (p, e) => p.currency = e.value);
$("productSoldOut").addEventListener("change", async event => {
  const product = selectedProduct();
  if (!product || !saleState.has(product.id) || saleWrites.has(product.id)) return;
  const paused = event.target.value === "true";
  saleWrites.set(product.id, paused);
  renderSaleSwitch(product);
  try {
    const saved = await api('/api/admin/payment-sale-state', {
      method: 'POST', body: JSON.stringify({productId: product.id, paused})
    });
    saleState.set(product.id, saved.paused);
    toast("Stok vəziyyəti yeniləndi");
  } catch (error) {
    toast("Stok vəziyyəti saxlanmadı. " + error.message, "bad");
  } finally {
    saleWrites.delete(product.id);
    if (state.selectedId === product.id) renderSaleSwitch(product);
  }
});
// Numeric stock is saved by admin-stock-save-fix.js to the DB unit ledger only.
bindProductField("productStockEnabled", (p, e) => {
  p.stockEnabled = e.checked;
  applyStockState(p);
});
bindProductField("productSeller", (p, e) => p.seller = e.value);
const featuredWrites=new Set();
async function saveFeatured(id,selected){
 if(featuredWrites.has(id))return;
 const product=state.data.products.find(p=>p.id===id);if(!product)return;
 const previous=product.bestSeller===true;featuredWrites.add(id);renderProducts();if(state.selectedId===id)$('productBestSeller').disabled=true;
 try{const result=await api('/api/admin/home-featured',{method:'POST',body:JSON.stringify({productId:id,selected})});product.bestSeller=result.selected;document.dispatchEvent(new CustomEvent('mirpanel:product-feature-saved',{detail:{id,selected:result.selected}}));toast('Vitrin seçimi serverdə saxlanıldı.','good');}
 catch(e){product.bestSeller=previous;toast(e.message,'bad');}
 finally{featuredWrites.delete(id);renderProducts();if(state.selectedId===id){$('productBestSeller').checked=product.bestSeller;$('productBestSeller').disabled=false;}}
}
$('productBestSeller').addEventListener('change',e=>{const product=selectedProduct();if(product){const selected=e.target.checked;e.target.checked=product.bestSeller;saveFeatured(product.id,selected);}});
bindProductField("productDesc", (p, e) => p.desc = e.value);
bindProductField("productNote", (p, e) => p.note = e.value);
bindProductField('productDeliveryType', (p,e) => p.deliveryType=e.value);
bindProductField('productDeliveryText', (p,e) => p.deliveryText=e.value);
bindProductField('productCommissionFree', (p,e) => p.commissionFree=e.checked);
function updateProductSeoSlug(showWarning = false) {
  const product = selectedProduct();
  const input = $("productSeoSlug");
  if (!product || !input) return;
  input.setCustomValidity("");
  const original = input.value;
  const cleaned = productUrlSlug(original);
  input.value = cleaned;
  product.seoSlug = cleaned;
  updateProductSeoUrlPreview(cleaned);
  syncOrderFlow(product);
  markDirty();
  renderProducts();
  if (showWarning && original.trim() !== cleaned) {
    toast("Slug təhlükəsiz formata çevrildi. Məhsul URL-si /mehsul/ altında və -almaq olmadan yaradılır.");
  }
}
$("productSeoSlug").addEventListener("input", () => updateProductSeoSlug(false));
$("productSeoSlug").addEventListener("change", () => updateProductSeoSlug(true));
bindProductField("productSeoTitle", (p, e) => {e.setCustomValidity("");p.seoTitle=e.value;});
bindProductField("productSeoDescription", (p, e) => p.seoDescription = e.value);
bindProductField("productSeoH1", (p, e) => { p.seoH1 = e.value; updatePublicTitlePreview(p); });
bindProductField("productSeoPrimaryKeyword", (p, e) => p.seoPrimaryKeyword = e.value);
bindProductField("productSeoRelatedKeywords", (p, e) => p.seoRelatedKeywords = e.value);
bindProductField("productSeoKeywords", (p, e) => p.seoKeywords = e.value);
bindProductField("productSeoContent", (p, e) => p.seoContent = e.value);
bindProductField("aboutHtml", (p, e) => { state.data.content[p.id] ??= {}; state.data.content[p.id].aboutHtml = e.value; });
bindProductField("rulesHtml", (p, e) => { state.data.content[p.id] ??= {}; state.data.content[p.id].rulesHtml = e.value; });

$("productFlow").addEventListener("change", () => renderProductForm());

bindProductField("orderConfirmationEnabled", (p, e) => ensureConfirmation(p).enabled = e.checked);
bindProductField("orderConfirmationTitle", (p, e) => ensureConfirmation(p).title = e.value);
bindProductField("orderConfirmationDescription", (p, e) => ensureConfirmation(p).description = e.value);
bindProductField("orderConfirmationConfirmText", (p, e) => ensureConfirmation(p).confirmText = e.value);
bindProductField("orderConfirmationCancelText", (p, e) => ensureConfirmation(p).cancelText = e.value);
function updateLegacyConfirmationHint(value) {
  $("legacyConfirmationHint").hidden = true;
}
bindProductField("orderConfirmationFooterText", (p, e) => {
  ensureConfirmation(p).footerText = e.value;
  updateLegacyConfirmationHint(e.value);
});
bindProductField("orderConfirmationHelpEnabled", (p, e) => { ensureConfirmation(p).helpLink.enabled = e.checked; updateHelpFields(); });
bindProductField("orderConfirmationHelpLabel", (p, e) => ensureConfirmation(p).helpLink.label = e.value);
bindProductField("orderConfirmationHelpUrl", (p, e) => ensureConfirmation(p).helpLink.url = e.value.trim());
bindProductField("spotifyPasswordResetUrl", (p, e) => {
  if (p.id !== "spotify") return;
  p.spotifyPasswordResetUrl = e.value.trim();
  e.setCustomValidity(validHttpsUrl(e.value) ? "" : "Yalnız etibarlı https:// URL daxil edin.");
});
bindProductField("whatsappIncludeSeller", (p, e) => p.whatsapp.includeSeller = e.checked);
bindProductField("whatsappIncludeStock", (p, e) => p.whatsapp.includeStock = e.checked);
bindProductField("whatsappExtraMessage", (p, e) => p.whatsapp.extraMessage = e.value);

function updateHelpFields() {
  const enabled = $("orderConfirmationHelpEnabled").checked;
  $("orderConfirmationHelpFields").classList.toggle("hidden", !enabled);
  $("orderConfirmationHelpLabel").disabled = !enabled;
  $("orderConfirmationHelpUrl").disabled = !enabled;
}

function isUntimedPlan(plan, product) {
  return plan.packageKind==='game'||plan.packageKind!=='subscription'&&['TOPUP','VOUCHER'].includes(plan.supplier?.type||product?.supplier?.type);
}
function packageSummary(plan, row) {
  row.querySelector('[data-package-title]').textContent=plan.label || 'Paket';
  const timed=!isUntimedPlan(plan, selectedProduct());
  row.querySelector('[data-package-meta]').textContent=(timed?(plan.durationDays ? plan.durationDays+' gün' : (plan.durationMonths ?? plan.months ?? 1)+' ay')+' · ':'')+(plan.price===''?'Qiymət təyin edilməyib':(plan.price ?? 0)+' ₼')+' · '+(plan.active!==false?'Aktiv':'Passiv');
}
function renderPlans(product) {
  const opened = new Set($('plans').dataset.productId === product.id ? [...$('plans').querySelectorAll('.planRow[open]')].map(row=>row.dataset.planId) : []);
  $('plans').dataset.productId = product.id;
  $("plans").innerHTML = (product.plans || []).map((plan, index) => `
    <details class="planRow" data-package="${index}" data-plan-id="${escapeHtml(plan.id)}">
      <summary><strong data-package-title>${escapeHtml(plan.label || 'Paket '+(index+1))}</strong><span data-package-meta>${isUntimedPlan(plan,product)?'':escapeHtml(plan.durationDays ? plan.durationDays+' gün' : (plan.durationMonths ?? plan.months ?? 1)+' ay')+' · '}${plan.price===''?'Qiymət təyin edilməyib':escapeHtml(plan.price ?? 0)+' ₼'} · ${plan.active!==false?'Aktiv':'Passiv'}</span><span data-package-estimate></span></summary><div class="packageBody">
      <label>Paketin adı<input data-plan="${index}" data-field="label" value="${escapeHtml(plan.label || "")}"></label>
      <div class="planDuration" ${isUntimedPlan(plan,product)?'hidden':''}>
        <label>Paketin müddəti<input data-plan="${index}" data-duration type="number" min="1" step="1" required value="${escapeHtml(plan.durationDays ?? plan.durationMonths ?? plan.duration_months ?? plan.months ?? 1)}"></label>
        <label>Vahid<select data-duration-unit><option value="day" ${plan.durationDays ? "selected" : ""}>Gün</option><option value="month" ${plan.durationDays ? "" : "selected"}>Ay</option></select></label>
      </div>
      <label>Satış qiyməti<span class="planPrice"><input data-plan="${index}" data-field="price" type="number" min="0" step="0.01" value="${escapeHtml(plan.price ?? "")}"><span aria-hidden="true">₼</span></span></label>
      <label>Əvvəlki qiymət<span class="planPrice"><input data-plan="${index}" data-field="regularPrice" type="number" min="0" step="0.01" value="${escapeHtml(plan.regularPrice ?? "")}"><span aria-hidden="true">₼</span></span></label>
      <details class="packageExtras" ${isUntimedPlan(plan,product)&&plan.warrantyMode!=='guaranteed'?'hidden':''}><summary>Zəmanət</summary><fieldset class="planMetadata"><legend>Zəmanət ayarları</legend>
        <label>Zəmanət<select data-plan="${index}" data-planmeta="warrantyMode"><option value="inherit" ${!plan.warrantyMode || plan.warrantyMode==='inherit'?'selected':''}>Paketin adından götür</option><option value="guaranteed" ${plan.warrantyMode==='guaranteed'?'selected':''}>Zəmanət var</option><option value="none" ${plan.warrantyMode==='none'?'selected':''}>Zəmanətsiz</option></select></label>
        <label>Zəmanət müddəti<input type="number" min="1" step="1" data-plan="${index}" data-planmeta="warrantyDuration" value="${escapeHtml(plan.warrantyDuration ?? '')}"></label>
        <label>Zəmanət vahidi<select data-plan="${index}" data-planmeta="warrantyUnit"><option value="month">Ay</option><option value="day" ${plan.warrantyUnit==='day'?'selected':''}>Gün</option></select></label>
        <label>Zəmanət mətni<input type="text" maxlength="300" data-plan="${index}" data-planmeta="warrantyText" value="${escapeHtml(plan.warrantyText || '')}"></label>
      </fieldset></details>
      <div class="planControls">
        <details class="packageExtras packageStock"><summary>Stok görünüşü</summary><label>Stok mətninin görünüşü<select data-plan="${index}" data-planmeta="stockVisibility"><option value="hide">Stok mətnini gizlət</option><option value="show" ${plan.stockVisibility==='show'?'selected':''}>Real stoku göstər</option></select></label></details>
        <label class="switchLine"><input type="checkbox" data-plan="${index}" data-planmeta="active" ${plan.active!==false?'checked':''}>Aktiv paket</label>
        <label class="switchLine"><input type="checkbox" data-plan="${index}" data-planmeta="bestValue" ${plan.bestValue===true?'checked':''}>Ən sərfəli</label>
        <div class="planActions">
          <button class="iconBtn removePlan" data-plan="${index}" type="button" aria-label="Paketi sil">×</button>
        </div>
        <p class="planMetadataHint" title="Paketin öz stok mənbəyi istifadə olunur; ümumi stok paketə köçürülmür.">${Number(plan.regularPrice)>0 && Number(plan.regularPrice)<=Number(plan.price)?'Əvvəlki qiymət cari qiymətdən yüksək deyil; endirim göstərilməyəcək.':''}</p>
      </div>
    </div></div></details>
  `).join("");

  const host=$('plans');
  function movePackage(sourceId,targetId,after=false){
    if(selectedProduct()!==product)return;
    const from=product.plans.findIndex(p=>String(p.id)===sourceId),anchor=product.plans.find(p=>String(p.id)===targetId);
    if(from<0||!anchor||sourceId===targetId)return;
    const scoped=formScope==='product'?null:product.plans[Number(formScope)];
    const next=[...product.plans],item=next.splice(from,1)[0];let to=next.indexOf(anchor)+(after?1:0);next.splice(to,0,item);
    if(next.every((p,i)=>p===product.plans[i]))return;
    product.plans=next;if(scoped)formScope=String(next.indexOf(scoped));
    const nodes=new Map([...host.querySelectorAll(':scope > .planRow')].map(r=>[r.dataset.planId,r]));
    for(const [index,p]of next.entries()){const row=nodes.get(String(p.id));row.dataset.package=String(index);for(const n of row.querySelectorAll('[data-plan]'))n.dataset.plan=String(index);host.insertBefore(row,sortStatus);}
    refreshSortButtons();markDirty();renderFormFields(product);
    host.querySelector('[data-package-sort-status]').textContent=(item.label||'Paket')+' · '+(to+1)+'-ci yerə keçirildi. Qaralamanı yadda saxlayın və yayımlayın.';
  }
  function refreshSortButtons(){for(const [index,row]of [...host.querySelectorAll(':scope > .planRow')].entries()){row.querySelector('[data-package-step="-1"]').disabled=index===0;row.querySelector('[data-package-step="1"]').disabled=index===product.plans.length-1;}}
  for(const row of host.querySelectorAll(':scope > .planRow')){
    const summary=row.querySelector(':scope > summary'),handle=document.createElement('button');handle.type='button';handle.className='packageDragHandle';handle.dataset.packageHandle='';handle.title='Paketi sürükləyərək sırala';handle.setAttribute('aria-label',(product.plans[Number(row.dataset.package)].label||'Paket')+' — sürükləyərək sırala');handle.innerHTML='<svg viewBox="0 0 20 24" width="18" height="22" fill="currentColor" aria-hidden="true"><circle cx="6" cy="5" r="1.7"/><circle cx="14" cy="5" r="1.7"/><circle cx="6" cy="12" r="1.7"/><circle cx="14" cy="12" r="1.7"/><circle cx="6" cy="19" r="1.7"/><circle cx="14" cy="19" r="1.7"/></svg>';summary.prepend(handle);
    const controls=document.createElement('span');controls.className='packageSortSteps';
    for(const direction of [-1,1]){const b=document.createElement('button');b.type='button';b.className='iconBtn movePlan';b.dataset.packageStep=String(direction);b.dataset.plan=row.dataset.package;b.dataset.direction=String(direction);b.setAttribute('aria-label',direction<0?'Yuxarı':'Aşağı');b.title=direction<0?'Yuxarı':'Aşağı';b.textContent=direction<0?'↑':'↓';b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const from=product.plans.findIndex(p=>String(p.id)===row.dataset.planId),target=product.plans[from+direction];if(target)movePackage(row.dataset.planId,String(target.id),direction>0);});controls.append(b);}summary.append(controls);
  }
  const sortStatus=document.createElement('small');sortStatus.dataset.packageSortStatus='';sortStatus.className='packageSortStatus';sortStatus.setAttribute('role','status');sortStatus.setAttribute('aria-live','polite');host.append(sortStatus);
  refreshSortButtons();window.MirpanelPackageSort?.mount(host,{move:movePackage});
  window.MirpanelPackageCosts?.render(product);
  $("plans").querySelectorAll('[data-planmeta]').forEach(input => input.addEventListener('change',()=>{
    const plan=product.plans[Number(input.dataset.plan)], field=input.dataset.planmeta;
    if(!plan) return;
    if (field==='warrantyText' && /[<>]/u.test(input.value)) { input.setCustomValidity('Yalnız adi mətn yazın.'); input.reportValidity(); return; }
    input.setCustomValidity('');
    if (!input.checkValidity()) { input.reportValidity(); return; }
    if (input.type==='checkbox') {
      plan[field]=input.checked;
      if (field==='bestValue' && input.checked) product.plans.forEach((p,i)=>{if(i!==Number(input.dataset.plan)) p.bestValue=false;});
    } else if (input.type==='number') {
      if (input.value==='') delete plan[field]; else plan[field]=Number(input.value);
    } else plan[field]=input.value;
    markDirty();
    packageSummary(plan,input.closest('.planRow'));
    if (field==='bestValue') renderPlans(product);
  }));

  $("plans").querySelectorAll(".planDuration").forEach(group => {
    const amount = group.querySelector("[data-duration]");
    const unit = group.querySelector("[data-duration-unit]");
    const updateDuration = () => {
      amount.max = unit.value === "day" ? "3650" : "";
      if (!amount.reportValidity()) return;
      const plan = product.plans[Number(amount.dataset.plan)];
      const value = Number(amount.value);
      if (unit.value === "day") {
        plan.durationDays = value;
      } else {
        delete plan.durationDays;
        plan.months = value;
        plan.duration_months = value;
        plan.durationMonths = value;
      }
      markDirty();packageSummary(plan,group.closest('.planRow'));
    };
    amount.addEventListener("change", updateDuration);
    unit.addEventListener("change", updateDuration);
  });

  $("plans").querySelectorAll("[data-field]").forEach((input) => {
    input.addEventListener("input", () => {
      const plan = product.plans[Number(input.dataset.plan)];
      if (!plan) return;
      if (input.dataset.field === "label") plan[input.dataset.field] = input.value;
      else if (!input.validity.valid) return;
      else if (input.value === "") {
        if(input.dataset.field==='price'&&plan.active===false)plan.price='';
        else delete plan[input.dataset.field];
      }
      else {
        plan[input.dataset.field] = Number(input.value);
      }
      markDirty();packageSummary(plan,input.closest(".planRow"));
      renderProducts();
    });
  });
  for(const row of $('plans').querySelectorAll('.planRow'))if(opened.has(row.dataset.planId))row.open=true;

  document.querySelectorAll(".removePlan").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.plan);
      if (!confirm(`“${product.plans[index].label || "Paket"}” silinsin? Əvvəlki sifarişlərin saxlanmış paket məlumatları qorunacaq.`)) return;
      if (formScope === String(index)) formScope = "product";
      else if (Number(formScope) > index) formScope = String(Number(formScope) - 1);
      product.plans.splice(index, 1);
      markDirty();
      renderPlans(product);
      renderFormFields(product);
      renderProducts();
    });
  });
}

let formScope='product',formProductId=null,customerFieldContract;
function formTarget(product){
  return formScope==='product'?product:product.plans[Number(formScope)]||product;
}
function renderFormFields(product) {
  if(formProductId!==product.id){formProductId=product.id;formScope='product';}
  const scope=$('formFieldScope'),container=$('formFields');
  if(formScope!=='product'&&!product.plans[Number(formScope)])formScope='product';
  scope.innerHTML='<option value="product">Bütün paketlər üçün</option>'+product.plans.map((p,i)=>{
    const title=p.label||p.name||('Paket '+(i+1));
    const mode=Array.isArray(p.formFields)?'ayrıca ayar':'ümumi sahələr';
    return '<option value="'+i+'">'+escapeHtml('Seçilmiş paket üçün: '+title+' · '+mode)+'</option>';
  }).join('');
  scope.value=formScope;
  scope.onchange=()=>{formScope=scope.value;renderFormFields(product);};
  refreshOrderFlowDisplay(product);
  document.getElementById('inheritFormFields')?.remove();
  const target=formTarget(product),inherited=target!==product&&!Array.isArray(target.formFields);
  const preview='<aside class="customerFormPreview"><strong>Canlı önizləmə</strong><div data-field-preview role="status">Hazırlanır…</div></aside>';
  if(inherited){
    container.innerHTML='<div class="productInheritedFields">Bu paket ümumi sahələrdən istifadə edir. <button type="button" id="overrideFormFields" class="btn">Bu paket üçün ayrıca sahələr</button></div>'+preview;
    $('overrideFormFields').onclick=()=>{
      target.formFields=structuredClone(product.formFields||[]);
      markDirty();renderFormFields(product);
    };
    refreshCustomerFormPreview(product,target,container);
    return;
  }
  target.formFields??=[];
  if(target!==product){
    const inherit=document.createElement('button');
    inherit.id='inheritFormFields';inherit.type='button';inherit.className='btn';
    inherit.textContent='Ümumi məhsul sahələrinə qayıt';
    inherit.onclick=()=>{delete target.formFields;markDirty();renderFormFields(product);};
    $('productFieldActions').append(inherit);
  }
  const scopeNote=target===product
    ? 'Bu sahələr ayrıca ayarı olmayan paketlərə tətbiq edilir.'
    : 'Bu paketin ayrıca siyahısı ümumi sahələri əvəz edir. Boş siyahı müştəri forması açmır.';
  const orderedFields=target.formFields.map((field,index)=>({field,index}))
    .sort((a,b)=>(Number(a.field.order)||a.index+1)-(Number(b.field.order)||b.index+1))
    .map(({field})=>field);
  target.formFields=orderedFields;
  const editor=orderedFields.map((field,index)=>{
    const type=formFieldType(field),pin=type==='pin';
    const input=(key,label,attributes='',fallback='')=>`<label>${label}<input data-form-index="${index}" data-form-field="${key}" value="${escapeHtml(field[key]??fallback)}" ${attributes}></label>`;
    const toggle=(key,label,checked)=>`<label class="switchLine"><input data-form-index="${index}" data-form-field="${key}" type="checkbox" ${checked?'checked':''}><span>${label}</span></label>`;
    return `<section class="formFieldRow" aria-label="Sahə ${index+1}">
      ${input('label','Müştərinin gördüyü ad','maxlength="120"')}
      ${input('placeholder','Xanada görünən nümunə','maxlength="250"')}
      <label>Cavab növü<select data-form-index="${index}" data-form-field="type">${renderOptions(formFieldTypes,type)}</select></label>
      ${pin?input('digits','Kodun rəqəm sayı','type="number" min="1" max="10"',legacyFormDigits(field)||4):''}
      <div class="formFieldActions">
       ${toggle('enabled','Aktiv',field.enabled!==false)}${toggle('required','Məcburidir',field.required)}
       <button class="btn compact" type="button" data-field-move="-1" data-form-index="${index}" aria-label="Sahə ${index+1} yuxarı" ${index===0?'disabled':''}>↑</button>
       <button class="btn compact" type="button" data-field-move="1" data-form-index="${index}" aria-label="Sahə ${index+1} aşağı" ${index===orderedFields.length-1?'disabled':''}>↓</button>
       <button class="btn danger removeFormField" data-form-index="${index}" type="button" aria-label="Sahə ${index+1} sil">Sil</button>
      </div>
      <details class="formFieldAdvanced"><summary>Əlavə ayarlar</summary><div>
       ${input('description','İzah','maxlength="500"')}
       ${input('minLength','Minimum uzunluq','type="number" min="0" max="400"')}
       ${input('maxLength','Maksimum uzunluq','type="number" min="1" max="400"')}
       ${type==='select'?`<label class="full">Seçimlər (hər sətirdə bir seçim)<textarea data-form-index="${index}" data-form-field="options">${escapeHtml(Array.isArray(field.options)?field.options.join("\n"):'')}</textarea></label>`:''}
      </div></details>
    </section>`;
  }).join('');
  container.innerHTML='<p class="fieldHelp">'+scopeNote+'</p><label class="switchLine"><input type="checkbox" id="noCustomerFields" '+(!orderedFields.some(f=>f.enabled!==false)?'checked':'')+'>Məlumat tələb olunmur</label>'+ (editor||'<div class="emptyMini">Sahə əlavə olunmayıb.</div>')+preview;
  $('noCustomerFields').onchange=()=>{
    if($('noCustomerFields').checked && target.formFields.some(f=>f.enabled!==false) && !confirm('Bu sahələr bu seçim üçün deaktiv edilsin? Saxlanmış sahələr silinməyəcək.')) { $('noCustomerFields').checked=false;return; }
    target.formFields.forEach(field=>field.enabled=!$('noCustomerFields').checked);
    syncOrderFlow(product);markDirty();renderFormFields(product);
  };
  refreshCustomerFormPreview(product,target,container);

  const changed=()=>{
    syncOrderFlow(product);markDirty();refreshOrderFlowDisplay(product);
  };
  container.querySelectorAll('[data-form-field]').forEach(input=>{
    const key=input.dataset.formField;
    input.addEventListener(input.matches('select,[type=checkbox]')?'change':'input',()=>{
      const field=target.formFields[Number(input.dataset.formIndex)];
      if(!field)return;
      if(key==='type'){
        field.type=input.value;
        field.digits=input.value==='pin'?(legacyFormDigits(field)||4):0;
      }else if(input.type==='checkbox')field[key]=input.checked;
      else if(input.type==='number'){
        if(!input.validity.valid)return;
        field[key]=input.value===''?(key==='digits'?4:undefined):Number(input.value);
      }else if(key==='options')field.options=input.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
      else field[key]=input.value;
      changed();
      if(key==='type')renderFormFields(product);
      else refreshCustomerFormPreview(product,target,container);
    });
  });
  function reorder(){
    target.formFields.forEach((field,index)=>{field.order=index+1;});
    changed();renderFormFields(product);
  }
  container.querySelectorAll('.removeFormField').forEach(button=>{
    button.onclick=()=>{target.formFields.splice(Number(button.dataset.formIndex),1);reorder();};
  });
  container.querySelectorAll('[data-field-move]').forEach(button=>{
    button.onclick=()=>{
      const from=Number(button.dataset.formIndex),to=from+Number(button.dataset.fieldMove);
      if(to<0||to>=target.formFields.length)return;
      [target.formFields[from],target.formFields[to]]=[target.formFields[to],target.formFields[from]];
      reorder();
      container.querySelector(`[data-form-index="${to}"][data-form-field="label"]`)?.focus();
    };
  });
}

function legacyFormDigits(field){
  return Number(field.digits??(String(field.key).match(/^code_([45])$/)?.[1]||String(field.label).match(/([45]) rəqəm/i)?.[1]))||0;
}
function formFieldType(field){
  return field.type==='pin'||legacyFormDigits(field)?'pin':field.type||'text';
}
function refreshCustomerFormPreview(product,target,container){
  const preview=container.querySelector('[data-field-preview]');
  customerFieldContract??=import('/community-assets/checkout-fields.js?v=customer-form-1').catch(error=>{
    customerFieldContract=null;throw error;
  });
  void customerFieldContract.then(({checkoutFields})=>{
    if(!preview.isConnected)return;
    const fields=checkoutFields(product,target===product?undefined:target);
    const flow=$('productOrderFlow');
    if(flow)flow.value=fields.length?'form_confirm_whatsapp':'confirm_then_whatsapp';
    preview.innerHTML=fields.map(field=>{
      const label=escapeHtml(field.label)+(field.required?' *':'');
      const placeholder=escapeHtml(field.placeholder||field.label);
      const control=field.type==='select'
        ? `<select disabled><option>${placeholder}</option>${field.options.map(option=>`<option>${escapeHtml(option)}</option>`).join('')}</select>`
        : field.type==='textarea'? `<textarea disabled placeholder="${placeholder}"></textarea>`
        : `<input disabled type="${field.type}" ${field.digits?'inputmode="numeric"':''} placeholder="${placeholder}">`;
      return `<label>${label}${control}${field.description?`<small>${escapeHtml(field.description)}</small>`:''}</label>`;
    }).join('')||'Göstəriləcək aktiv sahə yoxdur.';
  }).catch(()=>{if(preview.isConnected)preview.textContent='Önizləmə yüklənmədi.';});
}

function renderCategories() {
  $("categoriesBody").innerHTML = state.data.categories.map((category, index) => `
    <tr>
      <td><input type="number" min="1" data-cat="${index}" data-cat-field="order" value="${Number(category.order) || index + 1}"></td>
      <td><input data-cat="${index}" data-cat-field="key" value="${escapeHtml(category.key)}"></td>
      <td><input data-cat="${index}" data-cat-field="name" value="${escapeHtml(category.name)}"></td>
      <td><select data-cat="${index}" data-cat-field="icon">${renderOptions(
        ["products", "sparkles", "game", "ai", "image", "shield"].map((icon) => [icon, icon]),
        category.icon || "products"
      )}</select></td>
      <td><input type="checkbox" data-cat="${index}" data-cat-field="active" ${category.active !== false ? "checked" : ""}></td>
      <td>${state.data.products.filter((p) => p.category === category.key).length}</td>
      <td><button class="btn danger deleteCat" data-cat="${index}">Sil</button></td>
    </tr>
  `).join("");

  document.querySelectorAll("[data-cat-field]").forEach((input) => {
    input.addEventListener("input", () => {
      const category = state.data.categories[Number(input.dataset.cat)];
      const oldKey = category.key;
      const field = input.dataset.catField;
      category[field] = field === "key"
        ? slug(input.value)
        : field === "order"
          ? Math.max(1, Number(input.value) || 1)
          : field === "active"
            ? input.checked
            : input.value;
      if (oldKey !== category.key) {
        state.data.products.forEach((product) => {
          if (product.category === oldKey) product.category = category.key;
        });
      }
      markDirty();
      renderFilters();
    });
  });

  document.querySelectorAll(".deleteCat").forEach((button) => {
    button.addEventListener("click", () => confirmDeleteCategory(Number(button.dataset.cat)));
  });
}

function renderSettings() {
  const ui = state.data.ui || {};
  setValue("settingBrand", state.data.brand || "Mirpanel");
  setValue("settingPhone", state.data.phone_wa || "https://wa.me/994515243545");
  setValue("settingBrandSub", ui.brandSub || "");
  setValue("settingBannerText", ui.bannerText || "");
  setValue("settingSearchTitle", ui.searchTitle || "");
  setValue("settingSearchDesc", ui.searchDesc || "");
  setValue("settingCampaignTitle", ui.bmTitle || "");
  setValue("settingCampaignText", ui.bmSub || "");
  setValue("settingFootRights", ui.footRights || "");
}

function bindSetting(id, key, target = "ui") {
  $(id).addEventListener("input", () => {
    if (target === "root") state.data[key] = $(id).value;
    else {
      state.data.ui ??= {};
      state.data.ui[key] = $(id).value;
    }
    markDirty();
  });
}

bindSetting("settingBrand", "brand", "root");
bindSetting("settingPhone", "phone_wa", "root");
bindSetting("settingBrandSub", "brandSub");
bindSetting("settingBannerText", "bannerText");
bindSetting("settingSearchTitle", "searchTitle");
bindSetting("settingSearchDesc", "searchDesc");
bindSetting("settingCampaignTitle", "bmTitle");
bindSetting("settingCampaignText", "bmSub");
bindSetting("settingFootRights", "footRights");

function renderAll() {
  renderStats();
  renderFilters();
  renderProducts();
  renderProductForm();
  renderCategories();
  renderSettings();
}

function showView(view) {
  ["products", "categories", "settings", "apiIntegrations", "panelServices", "sellers", "liveSupport"].forEach((name) => {
    $(`${name}View`).classList.toggle("hidden", name !== view);
  });
  document.querySelectorAll(".navBtn[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  $("crumb").textContent = { products: "Məhsullar", categories: "Kateqoriyalar", settings: "Ayarlar", apiIntegrations: "API inteqrasiyaları", panelServices:"Panel xidmətləri", sellers: "Satıcılar",liveSupport:'Canlı dəstək' }[view];
}

function openModal(title, body, confirmText, action) {
  $("modalTitle").textContent = title;
  $("modalBody").innerHTML = body;
  $("modalConfirm").textContent = confirmText;
  $("modalConfirm").classList.remove("hidden");
  $("modalConfirm").disabled = false;
  $("modalCancel").textContent = "Ləğv et";
  state.modalAction = action;
  $("modal").classList.remove("hidden");
}

function closeModal() {
  $("modal").classList.add("hidden");
  state.modalAction = null;
}

function confirmDeleteCategory(index) {
  const category = state.data.categories[index];
  openModal("Kateqoriyanı sil", `<p>${escapeHtml(category.name)} silinsin?</p>`, "Sil", () => {
    state.data.products.forEach((product) => {
      if (product.category === category.key) product.category = "all";
    });
    state.data.categories.splice(index, 1);
    markDirty();
    renderAll();
    closeModal();
  });
}

$("addProductBtn").addEventListener("click", () => {
  openModal("Yeni məhsul", `
    <div class="modalGrid">
      <label>Ad<input id="newProductTitle"></label>
      <label>ID<input id="newProductId"></label>
      <label>Səhifə ünvanı<input id="newProductSlug" placeholder="mehsul-adi"></label>
      <label>Şəkil seç<input id="newProductImage" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label>
    </div>
  `, "Əlavə et", async () => {
    const title = $("newProductTitle").value.trim();
    const id = slug($("newProductId").value || title);
    if (!title || !id) return toast("Ad və ID tələb olunur.", "bad");
    if (state.data.products.some((product) => product.id === id)) return toast("Bu ID artıq var.", "bad");
    const proposedSlug=productUrlSlug($("newProductSlug").value||uniqueProductSlug(title));
    if (!proposedSlug || state.data.products.some(p=>p.seoSlug===proposedSlug)) { $('newProductSlug').setCustomValidity('Boş və ya təkrar məhsul ünvanı.');$('newProductSlug').reportValidity();return; }
    const imageFile = $("newProductImage").files[0];
    state.data.products.push(ensureProduct({
      active: false,
      id,
      order: nextProductOrder(),
      category: "all",
      image: "",
      currency: "₼",
      title,
      badge: "Premium",
      seoSlug: productUrlSlug($("newProductSlug").value || uniqueProductSlug(title)),
      seoTitle: title + " | MirPanel",
      seoDescription: title + " üçün paketləri, mövcud qiyməti və təhvil şərtlərini MirPanel-də yoxlayın.",
      seoH1: title,
      seoPrimaryKeyword: `${title} almaq`,
      seoRelatedKeywords: "",
      seoKeywords: "",
      seoContent: "",
      plans: []
    }));
    if (!hasUniqueProductOrders()) renumberProducts();
    state.data.content[id] = { aboutHtml: "", rulesHtml: "" };
    state.selectedId = id;
    markDirty();
    $("productsView").classList.add("productEditing");
    renderAll();
    closeModal();
    if (imageFile) await uploadProductImage(imageFile);
  });
  const titleInput = $("newProductTitle"), idInput = $("newProductId");
  const slugInput=$('newProductSlug');let customSlug=false;
  slugInput.addEventListener('input',()=>{slugInput.setCustomValidity('');customSlug=slugInput.value.trim()!=='';});
  titleInput.addEventListener('input',()=>{if(!customSlug)slugInput.value=uniqueProductSlug(titleInput.value);});
  let customId = false;
  idInput.addEventListener("input", () => { customId = idInput.value.trim() !== ""; });
  titleInput.addEventListener("input", () => {
    if (customId) return;
    const base = slug(titleInput.value);
    let candidate = base, suffix = 2;
    while (base && state.data.products.some(p => p.id === candidate)) candidate = base + "_" + suffix++;
    idInput.value = candidate;
  });
});

$("deleteProductBtn").addEventListener("click", () => {
  const product = selectedProduct();
  if (!product) return;
  openModal("Məhsulu sil", `<p>${escapeHtml(product.title)} silinsin?</p>`, "Sil", () => {
    const deletedOrder = validProductOrder(product);
    state.data.products = state.data.products.filter((item) => item.id !== product.id);
    if (deletedOrder !== null) {
      state.data.products.forEach((item) => {
        const order = validProductOrder(item);
        if (order !== null && order > deletedOrder) item.order = order - 1;
      });
    }
    if (!hasUniqueProductOrders()) renumberProducts();
    delete state.data.content[product.id];
    state.selectedId = state.data.products[0]?.id || "";
    markDirty();
    renderAll();
    closeModal();
  });
});

$("addCategoryBtn").addEventListener("click", () => {
  openModal("Yeni kateqoriya", `
    <div class="modalGrid">
      <label>Ad<input id="newCategoryName"></label>
      <label>Key<input id="newCategoryKey"></label>
    </div>
  `, "Əlavə et", () => {
    const name = $("newCategoryName").value.trim();
    const key = slug($("newCategoryKey").value || name);
    if (!name || !key) return toast("Ad və key tələb olunur.", "bad");
    if (state.data.categories.some((category) => category.key === key)) return toast("Bu key artıq var.", "bad");
    state.data.categories.push({
      key,
      name,
      order: state.data.categories.length + 1,
      active: true,
      icon: "products"
    });
    markDirty();
    renderAll();
    closeModal();
  });
});

let lastPlanAddition = 0;
$("addPlanBtn").addEventListener("click", () => {
  if (Date.now() - lastPlanAddition < 500) return;
  const product = selectedProduct();
  if (!product) return;
  lastPlanAddition = Date.now();
  product.plans.push({ id: crypto.randomUUID(), pricingId: crypto.randomUUID(), label: "", ...(product.plans.some(p=>p.packageKind==='game')?{packageKind:'game',active:false,price:''}:{months:1,price:0}) });
  markDirty();
  renderPlans(product);
  $("plans").querySelector('.planRow:last-of-type').open = true;
  renderFormFields(product);
  renderProducts();
});

$("addFormFieldBtn").addEventListener("click", () => {
  const product = selectedProduct();
  if (!product) return;
  const target=formTarget(product);
  target.formFields??=structuredClone(product.formFields||[]);
  target.formFields.forEach((field,index)=>{field.order=index+1;});
  target.formFields.push({...defaultFormField(),order:target.formFields.length+1});
  syncOrderFlow(product);
  refreshOrderFlowDisplay(product);
  markDirty();
  renderFormFields(product);
});

$("productImagePickBtn").addEventListener("click", () => $("productImageFile").click());
$("productImageFile").addEventListener("change", () => {
  const file = $("productImageFile").files?.[0];
  uploadProductImage(file);
});

$("previewOrderConfirmationBtn").addEventListener("click", () => {
  const product = selectedProduct();
  if (!product) return;
  const c = ensureConfirmation(product);
  const helpUrl = c.helpLink.url.trim();
  const showHelp = c.helpLink.enabled && helpUrl.startsWith("https://") && c.helpLink.label.trim();
  openModal(c.title || "Sifariş təsdiqi", `
    <div class="confirmationPreview">
      <p>${escapeHtml(c.description)}</p>
      ${showHelp ? `<a href="${escapeHtml(helpUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.helpLink.label)}</a>` : ""}
      <div class="confirmationPreviewActions">
        <button class="btn" type="button" disabled>${escapeHtml(c.cancelText)}</button>
        <button class="btn primary" type="button" disabled>${escapeHtml(c.confirmText)}</button>
      </div>
      <small>${escapeHtml(c.footerText)}</small>
    </div>
  `, "Bağla", closeModal);
});

$("refreshBtn").addEventListener("click", () => {
  if (state.dirty && !state.draftSaved && !confirm("Yadda saxlanmamış dəyişikliklər silinəcək. Davam et?")) return;
  loadState();
});
$("saveBtn").addEventListener("click", () => showView("publish"));
$("searchInput").addEventListener("input", renderProducts);
$("categoryFilter").addEventListener("change", renderProducts);
$("statusFilter").addEventListener("change", renderProducts);
$("modalClose").addEventListener("click", closeModal);
$("modalCancel").addEventListener("click", closeModal);
$("modalConfirm").addEventListener("click", () => state.modalAction?.());
$("modal").addEventListener("click", (event) => { if (event.target === $("modal")) closeModal(); });
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeModal(); });
document.querySelectorAll(".navBtn[data-view]").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.view));
});
$("logoutBtn").addEventListener("click", async () => {
  try{await api("/api/logout", { method: "POST" });window.dispatchEvent(new Event("mirpanel:admin-logout"));await window.stopAdminTopupNotifications?.().catch(()=>{});clearTimeout(draftTimer);await window.MirpanelAdminDraft?.clear();location.href = "/login.html";}
  catch(error){toast(error.message||'Çıxış təsdiqlənmədi. Yenidən cəhd edin.','bad');}
});
window.addEventListener('mirpanel:session-expired',()=>{void preserveEditor();toast('Sessiya bitib. Redaktə qaralaması qorunur; saxlamaq üçün yenidən daxil olun.','bad');});
window.addEventListener('pagehide',()=>{void preserveEditor();});

// Team sessions (staff/seller) use this shell without the owner catalogue state.
if(!window.MirpanelTeam)loadState();
