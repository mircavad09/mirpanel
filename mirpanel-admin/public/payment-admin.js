(() => {
  "use strict";

  const emptyQuery = (tab = "pending") => ({
    tab,
    period: tab === "today" ? "today" : "all",
    search: "", productId: "", durationMonths: "", methodId: "", dateFrom: "", dateTo: "", sort: "newest", page: 1
  });
  const paymentState = {
    pendingStage: "delivery",renewalStage:"all",
    openOrders: new Map(), permissions: {},
    methods: [], orders: [], emails: [], selectedMethodId: "", knownPendingCount: null,
    orderActions: new Set(), methodActions: new Set(), orderQuery: emptyQuery(),
    selectedOrderIds: new Set(), batchBusy: false,
    costs: [], costDirty: new Set(), costSaving: false, costBackfillPreview: null, costBackfillBusy: false,
    orderMeta: { counts: { pending: 0, today: 0, all: 0, expiring: 0 }, statistics: null, pagination: { page: 1, pageSize: 50, total: 0, totalPages: 1 }, filters: { products: [], plans: [], methods: [] }, appliedFilters: {}, selection: { ids: [], total: 0 } },
    orderRequestSequence: 0
  };
  const $p = (id) => document.getElementById(id);
  const loadedFields = new WeakSet();
  const fieldRequests = new Map();
  const fieldCache = new Map();
  let fieldSession = 0;
  const fieldsObserver = new IntersectionObserver(entries=>{for(const {target,isIntersecting} of entries)if(isIntersecting){fieldsObserver.unobserve(target);void loadCardFields(target);}});
  const mobileOrderFilters = () => matchMedia("(max-width:650px)").matches;
  const orderPages = new Map();
  const orderRequests = new Map();
  const deliveryPreviewRequests = new Map();
  const orderCardVersions = new Map();
  let lastOrderMarkup = null, cardVersion = 0;
  let visibleOrderPage = "";
  let orderRevision = 0;
  let orderCountRequest;
  const escp = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const statusLabel = { reviewing: "Yoxlanılır", renewal_waiting: "Yenilənəcək", preparing: "Hazırlanır", completed: "Tamamlanıb", rejected: "Rədd edildi", expired: "Müddəti bitdi", cancelled:"Ləğv edildi", partial_cancelled:"Qismən ləğv edildi" };
  const methodStatusLabel = { active: "Aktiv", inactive: "Deaktiv", pending: "Gözləmədə", temporarily_busy: "Müvəqqəti rezervdədir", limit_reached: "Limit dolub", deleted: "Silinib" };

  async function paymentApi(path, options) {
    try{return await api(path, options);}
    catch(error){
      if(error.status===401)window.dispatchEvent(new Event('mirpanel:session-expired'));
      throw error;
    }
  }
  const money = (value, currency = "AZN") => `${Number(value || 0).toFixed(2)} ${currency === "AZN" ? "₼" : currency}`;
  const orderTimeFormat = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Baku", day: "numeric", month: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  const dateTime = (value) => {
    if(!value||!Number.isFinite(Date.parse(value)))return "—";
    const {day,month,hour,minute}=Object.fromEntries(orderTimeFormat.formatToParts(new Date(value)).map(({type,value})=>[type,value]));
    return day+" "+azMonths[Number(month)-1]+" · "+hour+":"+minute;
  };
  function orderTimeMarkup(value, id) {
    const clock = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2" stroke-linecap="round"/></svg>';
    const date = value ? new Date(value) : null;
    if (!date || !Number.isFinite(date.getTime())) {
      return `<span id="${id}" class="paymentOrderCreatedAt">${clock}Sifariş vaxtı məlum deyil</span>`;
    }
    return `<time id="${id}" class="paymentOrderCreatedAt" datetime="${date.toISOString()}">${clock}${dateTime(date)}</time>`;
  }
  const azMonths = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
  const monthLabel = (value) => {
    const match = /^(\d{4})-(\d{2})-01$/.exec(String(value || ""));
    if (!match) return "—";
    const month = azMonths[Number(match[2]) - 1];
    return month ? `${month.charAt(0).toLocaleUpperCase("az-AZ")}${month.slice(1)} ${match[1]}` : "—";
  };
  const fullDateLabel = (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return "Tarix yoxdur";
    return `${Number(match[3])} ${azMonths[Number(match[2]) - 1]} ${match[1]}`;
  };
  const nextMonthLastDay = (monthStart) => {
    const match = /^(\d{4})-(\d{2})-01$/.exec(String(monthStart || ""));
    if (!match) return "";
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  };
  const formatNumber = (value) => String(value || "").replace(/\D/g, "").slice(0, 19).replace(/(.{4})/g, "$1 ").trim();
  function resolvedTheme(theme, providerName, type) {
    if (theme && theme !== "auto") return theme;
    const provider = String(providerName || "").toLocaleLowerCase("az-AZ");
    if (provider.includes("leo")) return "leo";
    if (provider.includes("abb")) return "abb";
    if (/kapital|birbank/.test(provider)) return "kapital";
    if (provider.includes("m10") || type === "wallet") return "m10";
    return "neutral";
  }

  function methodCard(method) {
    const full = method.limitMode !== "unlimited" && method.occupiedToday >= method.dailyLimit;
    const limit = method.limitMode === "unlimited" ? "Limitsiz" : `${full ? "Gündəlik limit dolub" : "Gündəlik istifadə"} · ${method.occupiedToday}/${method.dailyLimit} · Təsdiqlənib: ${method.confirmedToday}`;
    const remaining = method.limitMode === "unlimited" ? "Qalan limit: limitsiz" : `Qalan limit: ${method.remaining}`;
    const reset = method.lastResetAt ? dateTime(method.lastResetAt) : "Bu gün sayğac yaradılmayıb";
    const nextReset = method.nextResetAt ? dateTime(method.nextResetAt) : "—";
    const status = method.status || (method.active ? "active" : "inactive");
    const reason = !method.hasNumber ? "Tam nömrə daxil edilməyib" : (methodStatusLabel[status] || "Deaktiv");
    const actions = `<button class="btn" type="button" data-edit-payment-method="${escp(method.id)}">Redaktə et</button><button class="btn" type="button" data-toggle-payment-method="${escp(method.id)}" data-next-active="${method.active ? "false" : "true"}">${method.active ? "Deaktiv et" : "Aktiv et"}</button><button class="btn danger" type="button" data-delete-payment-method="${escp(method.id)}">Sil</button>`;
    return `<article class="paymentMethodAdminCard${method.available ? " isAvailable" : ""}" data-payment-method-id="${escp(method.id)}">
      <div class="paymentMethodColor" style="--payment-method-color:${escp(method.color)}"></div>
      <div><strong>${escp(method.displayName)}</strong><span>${escp(method.adminMaskedNumber || method.maskedNumber)} · ${escp(method.providerName)}</span><small>${escp(limit)} · Aktiv rezerv: ${Number(method.activeReservations)} · Yoxlanılan çek: ${Number(method.reviewingReceipts)}</small><small>${escp(remaining)} · Son sıfırlanma: ${escp(reset)} · Növbəti sıfırlanma: ${escp(nextReset)}</small><small>${escp(reason)}</small></div>
      <div class="paymentMethodAdminActions"><span class="statusPill ${status === "active" ? "ok" : status === "limit_reached" ? "danger" : ""}">${escp(methodStatusLabel[status] || "Deaktiv")}</span>${actions}</div>
    </article>`;
  }

  function renderMethods() {
    const list = $p("paymentMethodsList");
    if (!list) return;
    if(!$p('paymentBackgroundsLink'))list.insertAdjacentHTML('beforebegin','<p id="paymentBackgroundsLink"><button class="btn" type="button" data-open-decorations>Bank fonları — Şəkillər və fonlar</button></p>');
    list.innerHTML = paymentState.methods.length ? paymentState.methods.map(methodCard).join("") : '<div class="emptyState">Ödəniş üsulu tapılmadı.</div>';
    if (paymentState.selectedMethodId) renderMethodEditor(paymentState.methods.find((item) => item.id === paymentState.selectedMethodId));
  }

  let bankBackgroundState={banks:{kapital:'Birbank / Kapital Bank',m10:'m10',abb:'ABB',leo:'Leobank','wallet-card':'Böyük balans kartı'},backgrounds:{},busy:new Set(),error:''};
  const decorationDescriptions={kapital:'Bütün Birbank/Kapital Bank kartları · hər iki ödəniş mərhələsi',m10:'Bütün m10 kartları · hər iki ödəniş mərhələsi',abb:'Bütün ABB kartları · hər iki ödəniş mərhələsi',leo:'Bütün Leobank kartları · hər iki ödəniş mərhələsi','wallet-card':'Balans səhifəsi · Mövcud balans kartı'};
  function renderBankBackgrounds(){
    const host=$p('paymentBankBackgrounds');if(!host)return;
    const groups=[['Bank kartı fonları',['kapital','m10','abb','leo']],['Balans səhifəsi',['wallet-card']]];
    host.innerHTML='<p>PNG, JPG, WebP · maksimum 5 MB. Dəyişiklik saxlanandan sonra avtomatik tətbiq olunur.</p>'+(bankBackgroundState.error?`<p role="alert">${escp(bankBackgroundState.error)}</p>`:'')+groups.map(([title,keys])=>'<h3>'+title+'</h3><div class="paymentBankBackgroundGrid">'+keys.map(key=>{
      const name=bankBackgroundState.banks[key],url=bankBackgroundState.backgrounds[key],busy=bankBackgroundState.busy.has(key);
      return `<article data-decoration-card="${key}"><strong>${escp(name)}</strong><p>${escp(decorationDescriptions[key])}</p>${(url||key==='wallet-card')?`<div class="decorationChecker"><img src="${escp(url||'https://mirpanel.com/assets/wallet/balance-gold.png')}" alt="${escp(name)} fon önizləməsi"></div>`:'<div class="paymentBankEmpty">Standart görünüş</div>'}<label class="btn">${busy?'Saxlanılır…':url?'Dəyiş':'Yüklə'}<input aria-label="${escp(name)} — şəkil seç" type="file" accept="image/png,image/jpeg,image/webp" data-bank-background="${key}" ${busy?'disabled':''}></label><button class="btn" type="button" data-bank-background-remove="${key}" ${!url||busy?'disabled':''}>Sil</button></article>`;
    }).join('')+'</div>').join('');
  }
  async function loadBackgrounds(){
    try{const r=await paymentApi('/api/admin/payment-backgrounds');bankBackgroundState.backgrounds=r.backgrounds;bankBackgroundState.error='';}catch(e){bankBackgroundState.error=e.message||'Fonlar yüklənmədi.';}renderBankBackgrounds();
  }
  async function changeBankBackground(key,file,remove=false){
    if(bankBackgroundState.busy.has(key))return;
    if(remove&&!await paymentActionDialog({title:'Fonu sil',message:bankBackgroundState.banks[key]+' fonu silinsin? Standart görünüş bərpa olunacaq.',confirmText:'Sil',danger:true}))return;
    if(!remove&&(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5242880)){toast('PNG, JPG və ya WebP seçin. Maksimum 5 MB.');return;}
    bankBackgroundState.busy.add(key);bankBackgroundState.error='';renderBankBackgrounds();
    try{const r=await paymentApi('/api/admin/payment-backgrounds/'+key+(remove?'/remove':''),{method:'POST',...(remove?{body:'{}'}:{body:file,headers:{'Content-Type':file.type}})});bankBackgroundState.backgrounds=r.backgrounds;toast(remove?'Fon silindi.':'Fon saxlanıldı.');try{localStorage.setItem('mirpanel.decorations.updated',String(Date.now()));}catch{}}
    catch(e){bankBackgroundState.error=e.message||'Fon saxlanmadı. Yenidən cəhd edin.';toast(bankBackgroundState.error);}
    finally{bankBackgroundState.busy.delete(key);renderBankBackgrounds();}
  }

  function renderMethodEditor(method = null) {
    const host = $p("paymentMethodEditor");
    if (!host) return;
    const isNew = !method;
    const value = method || { displayName: "", type: "bank_card", providerName: "", holderName: "", color: "#151515", icon: "card", theme: "auto", active: false, order: paymentState.methods.length + 1, dailyLimit: 5, limitMode: "limited", adminNote: "", maskedNumber: "", activeReservations: 0, reviewingReceipts: 0 };
    const previewTheme = resolvedTheme(value.theme, value.providerName, value.type);
    host.innerHTML = `<form id="paymentMethodForm" class="paymentMethodEditorCard" autocomplete="off">
      <div class="sectionHead"><div><h3>${isNew ? "Yeni ödəniş üsulu" : escp(value.displayName)}</h3><p>${isNew ? "Tam nömrə yalnız şifrələnmiş formada saxlanacaq." : `Hazırkı nömrə: ${escp(value.adminMaskedNumber || value.maskedNumber)}. Dəyişmək üçün yeni tam nömrə daxil edin.`}</p></div><button class="btn" type="button" data-close-payment-editor>Bağla</button></div>
      <fieldset class="paymentMethodFieldset"><legend>Əsas məlumatlar</legend><div class="formGrid">
        <label>Göstərilən ad<input name="displayName" required maxlength="80" value="${escp(value.displayName)}"></label>
        <label>Növ<select name="type"><option value="bank_card"${value.type === "bank_card" ? " selected" : ""}>Bank kartı</option><option value="wallet"${value.type === "wallet" ? " selected" : ""}>Elektron cüzdan</option></select></label>
        <label>Bank/xidmət adı<input name="providerName" required maxlength="80" value="${escp(value.providerName)}"></label>
        <label>Kart/cüzdan sahibi<input name="holderName" maxlength="120" value="${escp(value.holderName)}"></label>
        <label>${isNew ? "Tam nömrə" : "Yeni tam nömrə — dəyişmirsə boş saxla"}<input name="fullNumber" type="text" inputmode="numeric" autocomplete="off" ${isNew ? "required" : ""} minlength="7" maxlength="23" placeholder="4098 5844 9937 4419"><small>Nömrə saxlanıldıqdan sonra brauzerə geri qaytarılmır.</small></label>
      </div></fieldset>
      <fieldset class="paymentMethodFieldset"><legend>Kartın görünüşü</legend><div class="formGrid">
        <label>Rəng mövzusu<select name="theme"><option value="auto"${value.theme === "auto" ? " selected" : ""}>Avtomatik</option><option value="leo"${value.theme === "leo" ? " selected" : ""}>LeoBank</option><option value="abb"${value.theme === "abb" ? " selected" : ""}>ABB</option><option value="kapital"${value.theme === "kapital" ? " selected" : ""}>Kapital Bank</option><option value="m10"${value.theme === "m10" ? " selected" : ""}>M10</option><option value="neutral"${value.theme === "neutral" ? " selected" : ""}>Neytral</option></select><small>Avtomatik seçim bank adına görə müştəri kartının rəngini təyin edir.</small></label>
        <label>Rəng<input name="color" type="color" value="${escp(value.color)}"></label>
        <label>İkon<select name="icon"><option value="card"${value.icon === "card" ? " selected" : ""}>Kart</option><option value="bank"${value.icon === "bank" ? " selected" : ""}>Bank</option><option value="wallet"${value.icon === "wallet" ? " selected" : ""}>Cüzdan</option></select></label>
        <div class="paymentThemePreview theme-${escp(previewTheme)}" data-payment-theme-preview><small>Kart dizaynı</small><strong>${escp(value.providerName || "Bank adı")}</strong><span>${escp(value.maskedNumber || "•••• 0000")}</span></div>
      </div></fieldset>
      <fieldset class="paymentMethodFieldset"><legend>Limit və görünmə</legend><div class="formGrid">
        <label>Sıra<input name="order" type="number" min="1" value="${Number(value.order)}"></label>
        <label>Gündəlik limit<input name="dailyLimit" type="number" min="1" max="10000" value="${Number(value.dailyLimit)}"></label>
        <label>Limit rejimi<select name="limitMode"><option value="limited"${value.limitMode === "limited" ? " selected" : ""}>Məhdud</option><option value="unlimited"${value.limitMode === "unlimited" ? " selected" : ""}>Limitsiz</option></select></label>
        <label class="paymentActiveToggle"><input name="active" type="checkbox" role="switch" aria-describedby="paymentActiveHelp"${value.active ? " checked" : ""}><span aria-hidden="true"></span><b data-payment-active-label>${value.active ? "Aktivdir" : "Deaktivdir"}</b></label>
        <p id="paymentActiveHelp" class="wide paymentFieldHelp">Deaktiv edilən kart yeni checkout seçimindən dərhal çıxır; mövcud rezervlər və sifariş tarixçəsi qorunur.</p>
        <label class="wide">Administrator qeydi<textarea name="adminNote" maxlength="2000">${escp(value.adminNote)}</textarea></label>
      </div></fieldset>
      <div class="paymentEditorActions"><button class="btn primary" type="submit">Yadda saxla</button>${!isNew ? '<button class="btn" type="button" data-reset-payment-counter>Bugünkü sayğacı sıfırla</button><button class="btn danger" type="button" data-delete-payment-method>Kartı sil</button>' : ""}</div>
    </form>`;
  }

  async function loadMethods() {
    const [methodResult, settingsResult] = await Promise.all([paymentApi("/api/admin/payment-methods"), paymentApi("/api/admin/payment-settings")]);
    if (!Array.isArray(methodResult.methods)) throw Error("Kart istifadəsi məlumatı alınmadı. Yenidən yoxlayın.");
    paymentState.methods = methodResult.methods;
    renderMethods();
    if ($p("paymentNotificationEmail")) $p("paymentNotificationEmail").value = settingsResult.settings?.notificationEmail || "";
    if ($p("paymentReceiptRetentionDays")) $p("paymentReceiptRetentionDays").value = settingsResult.settings?.receiptRetentionDays || 90;
  }

  function orderLineText(line, amount, currency) {
    const price = Number(amount).toFixed(2).replace('.',',');
    return [line.title,line.planName,`${line.quantity} ədəd`,`${price} ${!currency||currency==='AZN'?'₼':currency}`].filter(Boolean).join(' · ');
  }
  function artworkMarkup(order) {
    const lines=order.artwork?.length?order.artwork:order.items?.length?order.items:[{title:order.productTitle,planName:order.planName,quantity:order.quantity||1}];
    const limit=4,units=[];let total=0;
    for(const line of lines){const quantity=Number.isSafeInteger(Number(line.quantity))&&Number(line.quantity)>0?Number(line.quantity):1;total+=quantity;for(let i=0;i<quantity&&units.length<limit;i++)units.push(line);}
    const fallback='<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9"/></svg>';
    return `<div class="paymentOrderArtwork" role="group" aria-label="Sifariş məhsulları">${units.map(line=>{const label=[line.title||'Məhsul',line.planName].filter(Boolean).join(' · ');let src='';try{const u=new URL(line.image||'', 'https://mirpanel.com/');if(line.image&&u.protocol==='https:'&&!u.username&&!u.password)src=u.href;}catch{}return `<figure class="paymentOrderArtworkUnit" tabindex="0" aria-label="${escp(label)}" title="${escp(label)}"><div class="paymentOrderArtworkFrame">${fallback}${src?`<img src="${escp(src)}" alt="" width="64" height="40" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</div></figure>`;}).join('')}${total>units.length?`<span class="paymentOrderArtworkMore" aria-label="Daha ${total-units.length} məhsul vahidi">+${total-units.length}</span>`:''}</div>`;
  }
  const deliveredPanels=()=>import('/delivered-account-panel.js?v=tv-1');
  function mountDeliveredPanels(container){
    if(!container)return;
    void deliveredPanels().then(({mountDeliveredAccountPanel})=>{
      for(const host of container.querySelectorAll('[data-delivered-account-id]')){
        mountDeliveredAccountPanel(host,host.dataset.deliveredAccountId,id=>paymentApi('/api/admin/payment-orders/'+encodeURIComponent(id)+'/delivered-accounts'));
      }
    }).catch(()=>{});
  }
  function orderCard(order) {
    // Team sessions (staff/seller) never render finance; the server strips those fields too.
    const teamView=!!window.MirpanelTeam;
    const finance=order.finance||{},estimatedProfit=finance.profitKind==='estimated',displayProfit=estimatedProfit?finance.estimatedProfitCents:finance.profitCents,cash=v=>Number.isSafeInteger(v)?(v/100).toFixed(2).replace('.',',')+' '+(!order.currency||order.currency==='AZN'?'₼':order.currency):'—';
    const tab = paymentState.orderQuery.tab;
    const idLookup = paymentState.orderMeta.appliedFilters?.exactSearch===true;
    const pending = tab === "pending" && !idLookup;
    const expiring = tab === "expiring" && !idLookup;
    const deliveryQueue = pending && ["delivery","customer"].includes(paymentState.pendingStage);
    const compactRenewal=tab==="renewals"&&!idLookup&&order.paymentConfirmed;
    const expanded = paymentState.openOrders.get(order.id) ?? true;
    const {fields,manage}=paymentState.permissions;
    const displayStatus = order.status==='renewal_waiting'?order.status:deliveryQueue || order.deliveryPending ? "preparing" : order.status;
    const cancelledUnits=order.cancellation?.lines?.reduce((sum,line)=>sum+Number(line.quantity||0),0)||0;
    const originalUnits=order.items?.length?order.items.reduce((sum,line)=>sum+Number(line.quantity||0),0):Number(order.quantity||1);
    const partialLabel=cancelledUnits&&!order.cancellation?.full?Math.max(0,originalUnits-cancelledUnits)+' aktiv · '+cancelledUnits+' ləğv edildi':'';
    const fullyDelivered=displayStatus==='completed'||order.customerStatus==='completed'||order.remainingDelivery?.length>0&&order.remainingDelivery.every(n=>Number(n)===0);
    const compactCompleted = displayStatus==='completed' && (idLookup || ['all','today'].includes(tab))
      && order.rawStatus!=='cancelled' && !order.cancellation?.full;
    const deliveryEnabled=!order.waitingSince&&!fullyDelivered&&(order.paymentConfirmed||['approved','completed'].includes(order.status))&&!['cancelled','rejected','expired'].includes(order.status)&&!order.cancellation&&!order.externalPayment?.hold;
    const reviewing = pending && displayStatus === "reviewing" && !order.paymentConfirmed && order.paymentSource!=='epoint';
    const lines = order.items?.length ? order.items.map(line=>orderLineText(line,line.unitCents*line.quantity/100,order.currency)) : [orderLineText({title:order.productTitle,planName:order.planName,quantity:order.quantity||1},order.amount,order.currency)];
    const customer = [order.customerName,order.customerNumber?'#'+order.customerNumber:''].filter(Boolean).join(' · ') || 'Məlumat yoxdur';
    const evidence=order.epointEvidence;
    const epointDetails=evidence?`<div><dt>Epoint</dt><dd>${['apple-pay','google-pay','birbank','card','m10'].includes(evidence.method)?escp({'apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',card:'Bank kartı',m10:'m10'}[evidence.method]):''}${evidence.rrn?' · RRN '+escp(evidence.rrn)+' <button type="button" class="btn compact" data-copy-epoint-rrn="'+escp(evidence.rrn)+'">Kopyala</button>':''}${evidence.transaction?' · Əməliyyat '+escp(evidence.transaction):''}${evidence.cardMask?' · Kart '+escp(evidence.cardMask):''}${['failed','error','returned','canceled','cancelled'].includes(evidence.status)?'<p style="color:#ff7979">Ödəniş alınmadı'+(evidence.code?' · Kod '+escp(evidence.code):'')+(evidence.message?' · '+escp(evidence.message):'')+(evidence.rrn?' · RRN '+escp(evidence.rrn):'')+'</p>':''}</dd></div>`:'';
    const method = order.paymentSource==='wallet' ? 'MirPanel balansı' : order.paymentMethodLabel || 'Məlumat yoxdur';
    const selected = expiring && paymentState.selectedOrderIds.has(order.id);
    const product = order.items?.length ? [...new Set(order.items.map(x=>x.title).filter(Boolean))].join(' + ') : order.productTitle;
    const detailId = `paymentOrderDetails-${escp(order.id)}`;
    const timeId = `paymentOrderCreatedAt-${escp(order.id)}`;
    const waitingHours=order.waitingSince?Math.max(0,Math.floor((Date.now()-Date.parse(order.waitingSince))/3600000)):null;
    const waitingLabel=waitingHours==null?'':waitingHours<24?waitingHours+' saatdır gözləyir':Math.floor(waitingHours/24)+' gündür cavab yoxdur';
    const signature=JSON.stringify([order,tab,deliveryQueue,expanded,fields,manage,selected,idLookup,waitingLabel]);
    let version=orderCardVersions.get(order.id);
    if(version?.signature!==signature){
      orderCardVersions.delete(order.id);
      orderCardVersions.set(order.id,version={signature,id:++cardVersion});
      if(orderCardVersions.size>400)orderCardVersions.delete(orderCardVersions.keys().next().value);
    }
    const costButton=!teamView&&manage&&order.paymentConfirmed&&(fullyDelivered||finance.costCents===null)?'<button class="btn paymentOrderCostButton" type="button" data-order-procurement-cost>'+(finance.costCents==null?'Mayanı qeyd et':'Mayanı düzəlt')+'</button>':'';
    const costEvidence=!teamView&&order.costEvidence?.length?`<details class="paymentOrderCostEvidence"><summary>Maya mənbəyi</summary><ul aria-label="Alış mayası qeydləri">${order.costEvidence.flatMap(line=>line.costs.map(cost=>`<li>${escp(lines[line.lineIndex]||'Məhsul paketi')} · ${escp(supplierEvidence(cost))}</li>`)).join('')}</ul></details>`:'';
    return `<article class="paymentOrderAdminCard${selected ? " isSelected" : ""}" data-payment-order-id="${escp(order.id)}" data-order-code="${escp(order.orderCode)}" data-order-render-version="${version.id}"${order.renewal||(order.renewals||[]).some(Boolean)?' data-renewal-order':''}>
      <div class="paymentOrderCardHeader">${expiring ? `<label class="paymentOrderSelect"><input type="checkbox" data-expiring-order-select aria-label="${escp(order.orderCode)} sifarişini seç"${selected ? " checked" : ""}></label>` : ""}
        <strong class="paymentOrderCardNumber">№ ${escp(order.orderCode)}</strong>
        <button class="btn compact" type="button" data-copy-order-id aria-label="${escp(order.orderCode)} sifariş nömrəsini kopyala">Kopyala</button>
        <button class="paymentOrderCardToggle" type="button" data-order-toggle aria-label="Sifariş № ${escp(order.orderCode)}" aria-expanded="${expanded}" aria-controls="${detailId}" aria-describedby="${timeId}"><span class="paymentOrderCardMeta"><span class="statusPill status-${escp(expiring ? order.expiry?.code : partialLabel?'partial_cancelled':displayStatus)}">${escp(order.subscriptionEnded ? 'Bitdi' : compactRenewal ? "Ödənilib" : expiring ? order.expiry?.label : (order.supplierProgress?.waitingBalance?"Epinby balansı gözlənilir":order.supplierProgress?.processing?"İcra olunur":order.paymentSource==='epoint'&&!order.paymentConfirmed?(displayStatus==='rejected'?'Uğursuz':displayStatus==='cancelled'?'Ləğv edildi':'Gözləyir'):(displayStatus==='cancelled'&&order.cancellation?.mode==='completed_refund'?'Ləğv edilib — MirPanel balansına qaytarılıb':(partialLabel||statusLabel[displayStatus]))) || "Yoxlanılır")}</span>${order.planStop?.stopped?'<span class="statusPill">Plan dayandırılıb · '+Number(order.planStop.used)+'/'+Number(order.planStop.months)+' ay</span>':''}${waitingLabel?'<span class="statusPill status-'+(waitingHours<24?'preparing':'rejected')+'">'+escp(waitingLabel)+'</span>':''}${orderTimeMarkup(order.createdAt,timeId)}</span><span class="paymentOrderCardPreview">${escp(product)}</span><b class="paymentOrderCardPreview">${escp(money(order.amount,order.currency))}</b><span class="paymentOrderCardArrow" aria-hidden="true">⌄</span></button>
      </div>
      ${displayStatus==='preparing'&&/^\d{4}-\d{2}-\d{2}$/.test(order.renewalSourceDate||'')?`<p class="renewalPendingBadge"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><path d="M20 7v5h-5 M4 17v-5h5 M5 8a8 8 0 0 1 13-2l2 3 M19 16a8 8 0 0 1-13 2l-2-3"/></svg> Yenilənib — köhnə abunə ${escp(order.renewalSourceDate.split('-').reverse().join('.'))}-da bitdi</p>`:''}
      <div class="paymentOrderCardDetails${compactCompleted?' isCompactCompleted':''}" id="${detailId}"${expanded?'':' hidden'}>
      ${order.paymentConfirmedAtBaku?`<p class="paymentFieldHelp">MirPanel-də ödəniş təsdiqi · ${escp(order.paymentConfirmedAtBaku)} (Bakı vaxtı)</p>`:''}
      ${order.externalPayment?.providerStatus==='returned'?'<p class="paymentFieldHelp">Provayder statusu: qaytarılmış (returned). Sifarişin ləğvi və geri qaytarılan dəqiq məbləğ ayrıca təsdiqlənir.</p>':''}
      ${displayStatus==='preparing'&&order.renewalQueueReason==='stock_unavailable'?'<p class="renewalQueueReason">Stokda yoxdur</p>':''}
      ${idLookup?`<p class="paymentFieldHelp">Bütün tarixçədə ID axtarışı · Bölmə: ${escp(order.waitingSince&&order.historySection!=='cancelled'?'Müştəridən cavab gözləyir':({all:'Ümumi sifarişlər',cancelled:'Ləğv edilənlər',returned:'Qaytarılmış',pending:order.paymentConfirmed&&!order.externalPayment?.hold?'Təhvil verilməli':'Gözləyən sifarişlər'})[order.historySection]||order.rawStatus||'Tarixçə')} · Faktiki qeyd: ${escp(statusLabel[order.status]||order.rawStatus)}</p>`:''}
      ${tab==='cancelled'||idLookup&&order.rawStatus==='cancelled'?`<dl class="paymentCancellationArchive"><div><dt>Yaranma tarixi</dt><dd>${escp(dateTime(order.createdAt))}</dd></div><div><dt>Ləğv tarixi</dt><dd>${escp(dateTime(order.cancelledAt||order.archiveInfo?.at))}</dd></div><div><dt>Ləğv səbəbi</dt><dd>${escp(order.archiveInfo?.reason||'Ləğv səbəbi qeydə alınmayıb.')}</dd></div>${order.archiveInfo?.code&&order.archiveInfo.code!=='reason_not_recorded'?`<div><dt>Səbəb / xəta kodu</dt><dd>${escp(order.archiveInfo.code)}</dd></div>`:''}<div><dt>Mənbə</dt><dd>${escp(order.archiveInfo?.source==='admin'?'Admin tərəfindən':order.archiveInfo?.source==='verified-provider-status'?'Provayderin təsdiqlənmiş nəticəsi':order.archiveInfo?.source==='system'?'Avtomatik proses':'Mənbə qeydə alınmayıb')}</dd></div><div><dt>Ödəniş</dt><dd>${order.paymentConfirmed?'Təsdiqlənib':'Ödəniş təsdiqlənməyib'}</dd></div><div><dt>Qaytarma</dt><dd>${escp(order.refundState==='wallet_refunded'?'MirPanel balansına qaytarılıb'+(Number.isSafeInteger(order.refundCents)?': '+money(order.refundCents/100,order.currency):''):['manual_required','card_pending'].includes(order.refundState)?'Əl ilə qaytarma tələb olunur — bank qaytarması təsdiqlənməyib':'Təsdiqlənmiş qaytarma məlumatı göstərilməyib')}</dd></div></dl>`:''}
${(compactRenewal?[]:(order.renewals||[order.renewal])).filter(Boolean).map(r=>`<div class="paymentRenewalInfo"><strong>Yeniləmə · ${escp(r.title||'')}${r.title?' · ':''}${r.historicalDelivery?'Əvvəl yeni təhvil verilib — yoxlanmalıdır':r.completed||fullyDelivered?'Tamamlanıb':r.sourceMissing?'Əvvəlki abunə tapılmadı — müştəri ilə yoxlayın':r.needsReview?'Bitmə saatı dəqiqləşdirilməlidir':r.due?'İcra vaxtı çatıb':'Ödənilib — vaxtını gözləyir'}</strong><p>${escp(r.planName||'')} · Əvvəlki sifariş № ${escp(r.sourceOrderCode)} · Əvvəlki bitmə: ${escp(r.expiresOn||'Məlum deyil')}</p></div>`).join('')}<dl>${order.externalPayment?`<div><dt>Elektron ödəniş</dt><dd>${escp(order.externalPayment.hold?'Ləğv müraciəti — təhvil dayandırılıb, geri ödəniş təsdiqlənməyib':order.externalPayment.issue?order.externalPayment.issue:order.externalPayment.state==='awaiting_stock'?'Ödənilib — stok və təhvil yoxlaması gözlənilir':order.paymentConfirmed?'Ödəniş təsdiqlənib':displayStatus==='rejected'?'Ödəniş uğursuz olub':displayStatus==='cancelled'?'Ödəniş ləğv edilib':'Gözləyir — provayder nəticəsi gözlənilir')}${!window.MirpanelTeam&&order.paymentConfirmed&&order.externalPayment.feeCents!=null?` · Komissiya: ${escp(order.externalPayment.feeBasisPoints!=null?String(order.externalPayment.feeBasisPoints/100).replace('.',',')+'% · '+money(order.externalPayment.feeCents/100):order.externalPayment.feeBasis==='actual'?money(order.externalPayment.feeCents/100)+' · faktiki':'Tarif təsdiqlənməyib')}`:''}</dd></div>`:''}${order.supplierProgress?.reason?`<div><dt>Epinby</dt><dd>${escp(order.supplierProgress.reason)}</dd></div>`:""}<div><dt><span>Məhsul</span>${artworkMarkup(order)}</dt><dd><ul>${lines.map((line,index)=>`<li><strong class="paymentOrderProductName">${escp(order.items?.[index]?.title||order.productTitle)}</strong><span class="paymentOrderPackage">${escp(order.items?.[index]?.planName||order.planName)} · ${Number(order.items?.[index]?.quantity||order.quantity||1)} ədəd</span>${order.remainingDelivery?.[index]!=null?` <small>· ${Number(order.remainingDelivery[index])} ədəd qalıb</small>`:''}${fields?`<div class="paymentOrderLineFields" data-order-line-fields="${index}"></div>`:''}</li>`).join('')}</ul></dd></div>${window.MirpanelTeam?.role==='seller'?'':`<div><dt>Ödəniş üsulu</dt><dd>${escp(method)}</dd></div>${epointDetails}`}<div><dt>Müştəri</dt><dd>${order.customerId?`<a class="paymentOrderCustomer" data-order-customer href="/admin.html?topupUser=${encodeURIComponent(order.customerId)}#communityUsers" target="_blank" rel="noopener" title="Müştəri profilini yeni tabda aç">${escp(customer)}</a>`:escp(customer)}</dd></div>${order.cancellation?.reason?'<div><dt>Ləğv səbəbi</dt><dd style="white-space:pre-wrap">'+escp(order.cancellation.reason)+'</dd></div>':''}</dl>
      <section class="paymentOrderFinance"${window.MirpanelTeam?.role==='staff'?'':' aria-label="Sifariş maliyyəsi"'}>${window.MirpanelTeam?.role==='staff'?'':`<dl class="paymentOrderMoney">${(teamView?[['Ödənilən məbləğ',money(order.amount,order.currency),'sale','']]:[
       ['Ödənilən məbləğ',order.planStop?.stopped?money(order.amount,order.currency):cash(finance.saleCents),'sale',finance.saleCents==null?'Ödəniş hələ təsdiqlənməyib':''],
       ...(order.planStop?.stopped?[['Tanınan gəlir',cash(finance.saleCents),'sale','']]:[]),
       ['Alış mayası',cash(finance.costCents),'cost',finance.costReason],
       ['Komissiya',order.paymentSource==='wallet'?cash(0):finance.feeState==='not_applicable'?'Tətbiq edilmir':cash(finance.feeCents),'fee',order.paymentSource==='wallet'?'Balansla alış':finance.feeReason],
       [estimatedProfit?'Təxmini qazanc':'Xalis qazanc',cash(displayProfit),displayProfit==null?'':displayProfit<0?'loss':'gain',estimatedProfit&&displayProfit!=null?'Təhvildən sonra dəqiqləşəcək':finance.profitReason]
      ]).map(([label,value,cls,note])=>`<div class="orderMoney-${cls}"><dt>${label}</dt><dd>${escp(value)}</dd>${note?`<small>${escp(note)}</small>`:''}</div>`).join('')}</dl>`}
      ${compactCompleted?'':costButton}
      <div class="paymentOrderActions">
        ${compactCompleted?costButton:''}
        ${manage&&!window.MirpanelTeam&&order.planStop?.canUndo?'<button type="button" class="btn" data-plan-stop="undo">Dayandırmanı ləğv et</button>':manage&&!window.MirpanelTeam&&order.canStopPlan?'<button type="button" class="btn" data-plan-stop="stop">Planı dayandır</button>':''}
        ${manage&&fullyDelivered&&window.MirpanelTeam?.role!=='seller'?'<button class="btn orderStatusShareButton" type="button" data-order-status-share>Status üçün paylaş</button>':''}
        ${(teamView?window.MirpanelTeam?.role==='staff':manage)&&(fullyDelivered||order.deliveryCredentialRecovery||order.cancellation?.mode==='completed_refund')&&(order.paymentConfirmed||['approved','completed'].includes(order.status))&&!['cancelled','rejected','expired'].includes(order.status)&&!order.cancellation?.full?'<button class="btn danger" type="button" data-completed-refund>Ləğv et</button>':''}
        ${compactCompleted?'':costEvidence}
        <div class="paymentFulfillmentActions" style="display:grid;gap:8px">
        ${manage&&order.paymentConfirmed&&!fullyDelivered?(order.renewals||[order.renewal]).filter(r=>r&&!r.completed&&!r.historicalDelivery&&r.due&&!r.needsReview).map(r=>'<button class="btn primary" type="button" data-renewal-complete="'+r.line+'">Yeniləməni tamamla'+(order.items?.length>1?' · '+escp(r.title||order.items?.[r.line]?.title||'Paket'):'')+'</button>').join(''):''}
        ${manage&&!order.waitingSince&&!fullyDelivered&&(!order.renewal||order.items?.some(x=>!x.renewalKind))?'<button class="btn primary" type="button" data-order-delivery'+(deliveryEnabled?'':' disabled')+'>'+(fullyDelivered?'Tamamlanıb':'Təhvil et')+'</button>':''}

        ${manage && displayStatus==='preparing' && (order.deliveryAccess?.reason||order.externalPayment?.hold)?'<small role="status">'+escp(order.externalPayment?.hold?'Ləğv müraciətinə görə təhvil qəsdən dayandırılıb.':order.supplierProgress?.waitingBalance?'Avtomatik alış balans gözləyir. Başqa mənbədən təhvil üçün “Təhvil et” seçin.':order.deliveryAccess?.reason)+'</small>':''}
        ${!teamView&&manage && deliveryQueue && !order.deliveryCredentialRecovery && (order.paymentSource!=='epoint'||order.paymentConfirmed)?'<button class="btn danger" type="button" data-cancel-fulfillment>Ləğv et</button>':''}
        </div>
        ${!teamView&&order.cancellation?`<small>${escp(order.cancellation.refundStatus==='wallet_refunded'?'Balansa qaytarılıb: ':'Kart üzrə əl ilə qaytarılmalıdır: ')}${escp(money(order.cancellation.refundCents/100,order.currency))}</small>`:''}
        ${manage && order.receiptAvailable && !deliveryQueue ? '<button class="btn" type="button" data-open-receipt>Çeki aç</button>' : ''}
        ${!teamView&&manage && reviewing ? order.workforce?.ownerRole==='employee' ? `<button class="btn" type="button" data-review-employee="${escp(order.id)}">Yoxla</button>` : '<button class="btn primary" type="button" data-approve-payment>Ödənişi təsdiqlə</button><button class="btn danger" type="button" data-reject-payment>Rədd et</button>' : ''}
        ${expiring ? '<button class="btn primary" type="button" data-contacted-payment>Əlaqə saxlanıldı</button>' : ""}
      </div>${compactCompleted?costEvidence:''}</section>${fields?'<div class="deliveredAccountHost" data-delivered-account-id="'+escp(order.id)+'"></div>':''}</div>
    </article>`;
  }

  function paintCardFields(card, lines = []) {
    for(const host of card.querySelectorAll('[data-order-line-fields]')){
      const fields=lines.find(x=>x.index===Number(host.dataset.orderLineFields))?.fields||[];
      const filled=fields.filter(f=>typeof f.value==='string'&&f.value.trim());
      if(window.MirpanelTeam?.role==='staff'&&filled.length){
        const label=f=>/^(gmail|e[- ]?mail|e[- ]?poçt)$/iu.test(f.label)?'Gmail':f.label;
        host.innerHTML=filled.map(f=>`<div class="sellerCredentialRow"><span class="sellerCredentialLabel" data-order-field-label>${escp(label(f))}</span><span class="sellerCredentialValue" data-order-field-value data-i18n-skip>${escp(f.value)}</span><button type="button" class="btn" data-copy-team-field aria-label="${escp(label(f))} kopyala">⧉</button></div>`).join('');
        continue;
      }
      host.innerHTML=filled.length?`<button class="btn compact paymentOrderFieldsCopy" type="button" data-copy-order-fields aria-label="Müştəri məlumatlarını kopyala" title="Müştəri məlumatlarını kopyala"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button><div class="paymentOrderFieldValues">`+filled.map(f=>`<div><strong data-order-field-label>${escp(f.label)}</strong>: <span data-order-field-value>${escp(f.value)}</span></div>`).join('')+'</div>':'';
    }
  }

  function clearCardFields(card) {
    loadedFields.delete(card);
    paintCardFields(card);
  }

  function paintOrderFields(card,order) {
    const saved=fieldCache.get(order.id);
    if(!saved&&!order.fieldError)return false;
    paintCardFields(card,saved?.lines||[]);
    const historyHost=card.querySelector('[data-order-line-fields]');
    if(historyHost&&saved?.replacements?.length&&!card.querySelector('[data-delivered-account-id]')){
      const box=document.createElement('section');
      const seen=new Set();
      for(const row of saved.replacements)if(!seen.has(row.deliveryId)){
        seen.add(row.deliveryId);
        const current=document.createElement('p');current.textContent='YENİ · '+(row.newEmail||'Məlumat saxlanılmayıb');box.append(current);
      }
      for(const row of saved.replacements){
        const item=document.createElement('p'),old=document.createElement('s');
        old.textContent=row.previousEmail||'Məlumat saxlanılmayıb';item.append('Köhnə hesab · ',old);box.append(item);
      }
      historyHost.append(box);
    }
    loadedFields.add(card);
    if(order.fieldError){
      const host=card.querySelector('[data-order-line-fields]');
      if(host){
        const note=document.createElement('p'),retry=document.createElement('button');
        note.textContent=order.fieldError;
        retry.type='button';retry.className='btn compact';retry.dataset.retryOrderFields='';
        retry.textContent='Yenidən cəhd et';host.append(note,retry);
      }
    }
    return !!order.fieldError||Array.isArray(saved?.replacements);
  }

  async function loadCardFields(card,{retry=false}={}) {
    const visible=()=>paymentState.permissions.fields&&card.isConnected&&
      !card.querySelector('.paymentOrderCardDetails')?.hidden&&!card.closest('.workspace.hidden,.singlePanel.hidden');
    if(!visible()||!retry&&loadedFields.has(card))return;
    const id=card.dataset.paymentOrderId,order=paymentState.orders.find(order=>order.id===id);
    if(!order)return;
    if(!retry&&paintOrderFields(card,order))return;
    const host=card.querySelector('[data-order-line-fields]');
    if(!host)return;
    let request=fieldRequests.get(id);
    if(!request){
      const session=fieldSession,previous=fieldCache.get(id);
      request=paymentApi('/api/admin/payment-orders/'+id+'/details').then(({lines,replacements})=>{
        if(session!==fieldSession||fieldCache.get(id)!==previous)return;
        fieldCache.set(id,{lines:Array.isArray(lines)?lines:[],replacements:Array.isArray(replacements)?replacements:[]});
        for(const result of orderPages.values()){
          const cached=result.orders?.find(order=>order.id===id);
          if(cached){cached.fieldLines=lines;delete cached.fieldError;}
        }
        const current=paymentState.orders.find(order=>order.id===id);
        if(current){current.fieldLines=lines;delete current.fieldError;}
      }).finally(()=>{if(fieldRequests.get(id)===request)fieldRequests.delete(id);});
      fieldRequests.set(id,request);
    }
    if(!fieldCache.has(id))host.textContent='Sifariş sahələri yüklənir…';
    const button=host.querySelector('[data-retry-order-fields]');
    if(button)button.disabled=true;
    const session=fieldSession;
    try{
      await request;
      if(session===fieldSession&&visible()){
        const current=paymentState.orders.find(order=>order.id===id);
        if(current)paintOrderFields(card,current);
      }
    }catch(error){
      if(session===fieldSession&&visible()){
        order.fieldError=error.message||'Sifariş sahələri açıla bilmədi.';
        paintOrderFields(card,order);
      }
    }finally{if(button?.isConnected)button.disabled=false;}
  }

  function updateOrderCounts(counts = paymentState.orderMeta.counts) {
    paymentState.orderMeta.counts = counts;
    for (const [key, id] of Object.entries({ pending: "paymentPendingCount", delivery: "paymentDeliveryCount", waiting: "paymentWaitingCount", today: "paymentTodayCount", all: "paymentAllCount", cancelled: "paymentCancelledCount", expiring: "paymentExpiringCount" })) {
      if ($p(id)) $p(id).textContent = counts[key]==null?"—":String(counts[key]);
    }
    if($p("paymentPendingTabCount"))$p("paymentPendingTabCount").textContent=$p("paymentDeliveryCount")?.textContent||"—";
    const nav = document.querySelector('.navBtn[data-view="paymentOrders"]');
    if (nav) {
      const pending = Number(counts.delivery ?? 0);
      nav.dataset.pendingCount = String(pending);
      delete nav.dataset.attentionCount;
      nav.setAttribute("aria-label", pending ? `Sifarişlər, ${pending} gözləyən sifariş` : "Sifarişlər");
    }
  }

  function populateOrderFilters(filters = paymentState.orderMeta.filters) {
    const fill = (id, empty, rows, value, getValue, getLabel) => {
      const select = $p(id); if (!select) return;
      select.innerHTML = `<option value="">${escp(empty)}</option>` + (rows || []).map((item) => `<option value="${escp(getValue(item))}">${escp(getLabel(item))}</option>`).join("");
      select.value = value;
    };
    fill("paymentOrderProduct", "Bütün məhsullar", filters.products, paymentState.orderQuery.productId, (item) => item.id, (item) => item.title);
    fill("paymentOrderPlan", "Bütün müddətlər", filters.durations, paymentState.orderQuery.durationMonths, (item) => item.value, (item) => item.label);
    fill("paymentOrderMethod", "Bütün banklar", filters.methods, paymentState.orderQuery.methodId, (item) => item.id, (item) => item.label);
  }

  function reportCostLabel(report) {
    if (report.missingCostCount && !Number(report.cost)) return "Maya dəqiqləşdirilməlidir";
    return money(report.cost) + (report.missingCostCount ? " · məlum hissə" : report.estimatedCostCount ? " · təxmini" : "");
  }

  function financeResultTitle(report) {
    return Number(report.profit)<0 ? "Xalis zərər" : "Xalis mənfəət";
  }

  function reportProfitLabel(report, monthly=false) {
    return report.missingCostCount ? "Maya dəqiqləşdirilməlidir" : money(monthly && Number(report.profit)<0 ? -Number(report.profit) : report.profit) + (report.estimatedCostCount ? " · təxmini" : "");
  }

  function reportPrimaryMarkup(report, emptyText = "Bu dövr üçün tamamlanmış sifariş yoxdur.") {
    if (!report) return `<div class="emptyState">${escp(emptyText)}</div>`;
    const monthly=paymentState.orderQuery.tab==="all";
    return `<div class="paymentMonthlyMetric"><small>Tamamlanmış sifariş</small><strong>${Number(report.completedCount || 0)}</strong></div>
      <div class="paymentMonthlyMetric"><small>Ümumi satış</small><strong>${money(report.revenue)}</strong></div>
      <div class="paymentMonthlyMetric"><small>Məhsul mayası</small><strong>${reportCostLabel(report)}</strong></div><div class="paymentMonthlyMetric"><small>Ödəniş komissiyası</small><strong>${money(report.paymentFee||0)}</strong></div>
      <div class="paymentMonthlyMetric"><small>Geri qaytarılan</small><strong>${money(report.refund||0)}</strong></div>
      <div class="paymentMonthlyMetric ${Number(report.profit) < 0 ? "bad" : ""}"><small>${monthly?financeResultTitle(report):"Xalis mənfəət"}</small><strong>${reportProfitLabel(report,monthly)}</strong></div>`;
  }

  function reportBreakdownMarkup(report) {
    const products = report?.products || [];
    const plans = report?.plans || [];
    const methods = (report?.paymentMethods || []).slice(0, 12);
    const amounts=item=>`Satış ${money(item.revenue)} · Maya ${reportCostLabel(item)} · Komissiya ${money(item.paymentFee||0)} · Geri qaytarılan ${money(item.refund||0)} · ${paymentState.orderQuery.tab==="all"?financeResultTitle(item):"Xalis mənfəət"} ${reportProfitLabel(item,paymentState.orderQuery.tab==="all")}`;
    return `<div class="paymentMonthlyBreakdown"><b>Məhsullar üzrə hesabat</b>${products.length ? products.map((item) => `<span>${escp(item.title)} · ${Number(item.count)} satış · ${amounts(item)}</span>`).join("") : "<span>—</span>"}</div>
      <div class="paymentMonthlyBreakdown"><b>Planlar üzrə hesabat</b>${plans.length ? plans.map((item) => `<span>${escp(item.productTitle)} · ${escp(item.planName)} · ${Number(item.count)} satış · ${amounts(item)}</span>`).join("") : "<span>—</span>"}</div>
      <div class="paymentMonthlyBreakdown"><b>Ödəniş üsulu üzrə satış</b>${methods.length ? methods.map((item) => `<span>${escp(item.label)} · ${Number(item.count)} satış · ${money(item.revenue)}</span>`).join("") : "<span>—</span>"}</div>`;
  }

  function archiveRange(monthStart, today=bakuOrderDay(new Date())) {
    const monthEnd = nextMonthLastDay(monthStart);
    return {dateFrom:monthStart,dateTo:monthEnd < today ? monthEnd : today};
  }

  function renderMonthlyReports({prefetch=false}={}) {
    const select = $p("paymentMonthlyArchiveMonth");
    if (!select || paymentState.orderQuery.tab !== "all") return;
    const today=bakuOrderDay(new Date()), currentMonth=today.slice(0,7)+"-01";
    const months=[];
    for(let n=2026*12+7;n<=Number(today.slice(0,4))*12+Number(today.slice(5,7))-1;n++){
      months.unshift(Math.floor(n/12)+"-"+String(n%12+1).padStart(2,"0")+"-01");
    }
    const {period,dateFrom,dateTo}=paymentState.orderQuery;
    const selected=paymentState.financeMonth||((period==="custom"&&months.includes(dateFrom)&&archiveRange(dateFrom,today).dateTo===dateTo)?dateFrom:period==="all"?currentMonth:"");
    select.innerHTML='<option value="">Ay seçin</option>'+months.map(month=>
      `<option value="${month}">${monthLabel(month)}${month===currentMonth?" · Bu günədək":""}</option>`).join("");
    select.value=selected;
    if(prefetch){
      for(const month of months.slice(0,2)){
        const scope=financeQuery(new URLSearchParams({...paymentState.orderQuery,period:"custom",...archiveRange(month,today)}),month);
        if(!financeReports.has(scope.toString()))void requestFinanceReport(scope).catch(()=>{});
      }
    }
  }

  async function loadMonthlyReports() {
    const select=$p('paymentMonthlyArchiveMonth');
    try{
    const result = await paymentApi("/api/admin/payment-monthly-reports");
    if(paymentState.orderQuery.tab!=="today")return;
    const archives=result.archives||[];
    if(select){
      select.innerHTML=archives.length?archives.map(item=>`<option value="${escp(item.monthStart)}">${escp(monthLabel(item.monthStart))}</option>`).join(""):'<option value="">Bağlanmış ay yoxdur</option>';
      select.disabled=false;
    }
    }catch(error){if(select&&paymentState.orderQuery.tab==="today"){select.disabled=true;select.innerHTML='<option>Arxiv yüklənmədi</option>';}throw error;}
  }

  function syncOrderFilterControls() {
    const query = paymentState.orderQuery;
    if ($p("paymentOrderPeriod")) $p("paymentOrderPeriod").value = query.period;
    if ($p("paymentOrderDateFrom")) $p("paymentOrderDateFrom").value = query.dateFrom;
    if ($p("paymentOrderDateTo")) $p("paymentOrderDateTo").value = query.dateTo;
    document.querySelectorAll(".paymentCustomDate").forEach((item) => item.classList.toggle("isActive", query.period === "custom"));
    validateCustomDates(false);
  }

  function validateCustomDates(showMessage = true) {
    if (/^(?:\d{1,18}|MP-[A-F0-9]{6})$/i.test(($p('paymentOrderSearch')?.value||'').trim().replace(/^[№#]\s*/,''))) return true;
    const custom = ($p("paymentOrderPeriod")?.value || paymentState.orderQuery.period) === "custom";
    const from = $p("paymentOrderDateFrom")?.value || ""; const to = $p("paymentOrderDateTo")?.value || "";
    let message = "";
    if (custom && (!from || !to)) message = "Başlanğıc və son tarixini seçin.";
    else if (custom && from > to) message = "Başlanğıc tarixi son tarixdən böyük ola bilməz.";
    const error = $p("paymentOrderDateError"); if (error) error.textContent = showMessage ? message : "";
    const apply = $p("paymentOrderFiltersApply"); if (apply) apply.disabled = Boolean(message);
    return !message;
  }

  function readOrderFilterControls() {
    if(paymentState.orderQuery.tab==="all")paymentState.financeMonth="";
    Object.assign(paymentState.orderQuery, {
      search: $p("paymentOrderSearch")?.value.trim() || "", productId: $p("paymentOrderProduct")?.value || "",
      durationMonths: $p("paymentOrderPlan")?.value || "", methodId: $p("paymentOrderMethod")?.value || "",
      period: $p("paymentOrderPeriod")?.value || "all", dateFrom: $p("paymentOrderDateFrom")?.value || "",
      dateTo: $p("paymentOrderDateTo")?.value || "", sort: $p("paymentOrderSort")?.value || "newest", page: 1
    });
  }

  function renderOrderContext() {
    const tab = paymentState.orderQuery.tab;
    document.querySelectorAll("[data-renewal-stage]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.renewalStage===paymentState.renewalStage)));
    $p("paymentRenewalStages")?.toggleAttribute("hidden",tab!=="renewals");
    $p("paymentPendingStages")?.toggleAttribute("hidden",tab!=="pending");
    document.querySelectorAll("[data-payment-pending-stage]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.paymentPendingStage===paymentState.pendingStage)));
    $p("paymentMonthlyReports")?.toggleAttribute("hidden", paymentState.orderMeta.appliedFilters?.exactSearch===true || !["today", "all"].includes(tab));
    $p("paymentMonthlyArchivePanel")?.toggleAttribute("hidden", tab !== "all");
    document.querySelectorAll("[data-payment-order-tab]").forEach((button) => {
      const active = button.dataset.paymentOrderTab === tab;
      button.classList.toggle("active", active); button.setAttribute("aria-selected", String(active));
    });
    syncOrderFilterControls();
  }

  function clearOrderSelection() {
    paymentState.selectedOrderIds.clear();
    renderBatchControls();
  }

  function renderBatchControls() {
    const expiring = paymentState.orderQuery.tab === "expiring" && !paymentState.orderMeta.appliedFilters?.exactSearch;
    const panel = $p("paymentExpiringBatch");
    panel?.toggleAttribute("hidden", !expiring);
    if (!expiring) return;
    const allowed = new Set(paymentState.orderMeta.selection?.ids || []);
    for (const id of [...paymentState.selectedOrderIds]) if (!allowed.has(id)) paymentState.selectedOrderIds.delete(id);
    const count = paymentState.selectedOrderIds.size;
    const total = Number(paymentState.orderMeta.selection?.total || 0);
    if ($p("paymentSelectAllFiltered")) $p("paymentSelectAllFiltered").textContent = `Filtrdəki bütün nəticələri seç (${total})`;
    if ($p("paymentConfirmSelected")) {
      $p("paymentConfirmSelected").textContent = count ? `${count} sifarişi təsdiqlə` : "Seçilənləri təsdiqlə";
      $p("paymentConfirmSelected").disabled = !count || paymentState.batchBusy;
    }
    for (const button of [$p("paymentSelectPage"), $p("paymentSelectAllFiltered"), $p("paymentClearSelection")]) if (button) button.disabled = paymentState.batchBusy;
    document.querySelectorAll("[data-expiring-order-select]").forEach((input) => {
      const card = input.closest("[data-payment-order-id]");
      input.checked = paymentState.selectedOrderIds.has(card?.dataset.paymentOrderId || "");
      input.disabled = paymentState.batchBusy;
      card?.classList.toggle("isSelected", input.checked);
    });
  }

  async function setOrderTab(tab) {
    const safeTab = ["pending", "today", "all", "cancelled", "expiring", "renewals"].includes(tab) ? tab : "pending";
    if(paymentState.orderQuery.tab==="all")paymentState.allOrderQuery={...paymentState.orderQuery};
    paymentState.orderQuery = safeTab==="all"&&paymentState.allOrderQuery ? {...paymentState.allOrderQuery} : emptyQuery(safeTab);
    if($p('scheduledRenewals'))$p('scheduledRenewals').hidden=!['expiring','renewals'].includes(safeTab);
    clearOrderSelection();
    renderOrderContext();
    await loadOrders();
  }

  async function submitMobileOrderFilters(clear = false) {
    if (!clear && !validateCustomDates(true)) return;
    if (clear) {
      $p("paymentOrderFilters")?.reset();
      paymentState.financeMonth="";
      paymentState.orderQuery = emptyQuery(paymentState.orderQuery.tab);
      renderOrderContext();
    } else readOrderFilterControls();
    clearOrderSelection();
    validateCustomDates(false);
    await loadOrders();
  }

  // List pagination and sorting do not change the financial scope.
  function financeQuery(listQuery, selectedMonth=paymentState.financeMonth) {
    const query = new URLSearchParams(listQuery);
    if(query.get("tab")==="all"&&(selectedMonth||query.get("period")==="all")){
      const month=selectedMonth||bakuOrderDay(new Date()).slice(0,7)+"-01";
      const range=archiveRange(month);
      query.set("period","custom");
      query.set("dateFrom",range.dateFrom);
      query.set("dateTo",range.dateTo);
    }
    for (const key of ["listOnly","includeCustomer","page","pageSize","sort","anchorId","anchorIndex"]) query.delete(key);
    query.set("reportOnly","true");
    if(query.get("tab")!=="all")query.set("summaryOnly","true");
    else {
      query.delete("preserveFilters");
      for(const [name,value] of [...query])if(!value)query.delete(name);
      query.sort();
    }
    return query;
  }

  const financeReports=new Map();
  const financeRequests=new Map();
  let allFinanceView=null;

  function requestFinanceReport(query) {
    const key=query.toString();
    if(financeRequests.has(key))return financeRequests.get(key);
    const revision=orderRevision;
    const request=paymentApi("/api/admin/payment-orders?"+query).then(result=>{
      if(!result.statistics||!result.reportScope)throw Error("Hesabat alınmadı");
      if(revision===orderRevision){
        financeReports.delete(key);
        financeReports.set(key,{...result,breakdown:reportBreakdownMarkup(result.statistics)});
        if(financeReports.size>24)financeReports.delete(financeReports.keys().next().value);
      }
      return result;
    }).finally(()=>{if(financeRequests.get(key)===request)financeRequests.delete(key);});
    financeRequests.set(key,request);
    return request;
  }

  function showAllFinance(view){
    const cached=financeReports.get(view.key);
    Object.assign(paymentState.orderMeta,{
      statistics:cached?.statistics||null,missingCosts:cached?.missingCosts||[],
      costReview:cached?.costReview||[],reportScope:cached?.reportScope,financeFilters:cached?.appliedFilters||Object.fromEntries(view.query)
    });
    renderFinanceTotals();
    const host=$p("paymentCurrentMonthBreakdown");
    if(host&&host.innerHTML!==cached?.breakdown)host.innerHTML=cached?.breakdown||"";
  }

  function closedFinanceMonth(query) {
    const from=query.get("dateFrom");
    const today=bakuOrderDay(new Date());
    return from?.endsWith("-01") && from.slice(0,7)<today.slice(0,7)
      && query.get("dateTo")===archiveRange(from,today).dateTo;
  }

  async function refreshAllFinance(view,{force=false}={}){
    if(!force && closedFinanceMonth(view.query) && financeReports.has(view.key))return;
    try{
      await requestFinanceReport(view.query);
      if(view!==allFinanceView)return;
      paymentState.reportError=false;
    }catch(error){
      if(view!==allFinanceView)return;
      if(error.status===403){financeReports.clear();financeRequests.clear();}
      paymentState.reportError=true;
    }
    showAllFinance(view);
  }

  let financeBreakdown = null;

  async function loadFinanceBreakdown() {
    const state = financeBreakdown;
    const host = $p("paymentCurrentMonthBreakdown");
    if (paymentState.orderQuery.tab==="all" || !state || !host || !$p("paymentCurrentMonthDetails")?.open || state.requested) return;
    state.requested = true;
    host.textContent = "Hesabat yüklənir…";
    try {
      const query = new URLSearchParams(state.query);
      query.delete("summaryOnly");
      const result = await paymentApi("/api/admin/payment-orders?" + query);
      if (state !== financeBreakdown) return;
      if (!result.statistics || !result.reportScope) throw Error("Hesabat alınmadı");
      host.innerHTML = reportBreakdownMarkup(result.statistics);
    } catch {
      if (state !== financeBreakdown) return;
      state.requested = false;
      host.innerHTML = '<p role="alert">Hesabat alınmadı. <button type="button" class="btn compact" data-retry-finance-breakdown>Yenidən cəhd et</button></p>';
      host.querySelector("button").onclick = loadFinanceBreakdown;
    }
  }

  function renderFinanceTotals() {
    renderStatistics();
    for (const group of $p("paymentOrdersList")?.querySelectorAll("[data-finance-day]") || []) {
      group.textContent = dayFinanceLabel(group.dataset.financeDay, Number(group.dataset.visibleCount));
    }
  }

  async function loadFilteredOrderReport(query, sequence, revision, listReady) {
    const current = () => sequence === paymentState.orderRequestSequence && revision === orderRevision;
    const request = paymentApi("/api/admin/payment-orders?" + query).then(result => ({result}), error => ({error}));
    try {
      const list = await listReady;
      if (!current() || list.appliedFilters?.exactSearch) return;
      let result;
      if (query.get("durationMonths") && !list.appliedFilters?.durationMonths) {
        query.delete("durationMonths");
        result = await paymentApi("/api/admin/payment-orders?" + query);
      } else {
        const response = await request;
        if (response.error) throw response.error;
        result = response.result;
      }
      if (!current()) return;
      if (!result.statistics || !result.reportScope) throw Error("Hesabat alınmadı");
      paymentState.reportError = false;
      Object.assign(paymentState.orderMeta, {statistics:result.statistics,missingCosts:result.missingCosts,reportScope:result.reportScope});
      financeBreakdown = {query, requested:false};
      renderFinanceTotals();
      void loadFinanceBreakdown();
    } catch {
      if (!current()) return;
      paymentState.reportError = true;
      renderFinanceTotals();
    }
  }

  function renderCostReview(stats,open) {
    const rows=paymentState.orderMeta.costReview||[];
    if(!rows.length&&!stats.estimatedCostCount)return "";
    const heading=stats.estimatedCostCount
      ? `Cari maya ilə təxmini hesablanıb · ${Number(stats.estimatedCostCount)} sifariş · ${money(stats.estimatedCost)}`
      : "Maya məlum deyil · sifarişlər";
    return `<details class="warningBox" style="grid-column:1/-1" data-cost-review${open?" open":""}><summary style="cursor:pointer">${heading}</summary>
      <ul>${rows.map(row=>`<li>№ ${escp(row.orderCode)} · ${escp(row.product)} · ${escp(row.plan)} · ${Number(row.quantity)} ədəd · ${
        row.cost==null?"Maya məlum deyil":money(row.cost)+(row.estimated?" · Təxmini":"")}</li>`).join("")}</ul></details>`;
  }

  function renderStatistics() {
    const host = $p("paymentCurrentMonthReport"); const breakdown = $p("paymentCurrentMonthBreakdown");
    const label = $p("paymentCurrentMonthLabel"); const title = $p("paymentReportTitle");
    if (!host) return;
    const today = paymentState.orderQuery.tab === "today" && paymentState.orderQuery.period === "today";
    const {dateFrom,dateTo}=paymentState.orderMeta.financeFilters||paymentState.orderMeta.appliedFilters||{};
    const bakuToday=bakuOrderDay(new Date());
    const month=paymentState.orderQuery.tab==="all"&&dateFrom?.endsWith("-01")&&dateTo===archiveRange(dateFrom,bakuToday).dateTo?dateFrom:null;
    if(title)title.textContent=today?"Bu günün hesabatı":month
      ? monthLabel(month)+(month.slice(0,7)===bakuToday.slice(0,7)?" · Bu günədək":"")
      : "Filtr üzrə maliyyə hesabatı";
    if (label) label.textContent = today ? "Bakı vaxtı ilə bu gün tamamlanan sifarişlər" : "Bakı vaxtı ilə tamamlanmış sifarişlər";
    const stats = paymentState.orderMeta.statistics;
    if(!stats&&!paymentState.reportError){host.textContent="Hesabat yüklənir…";if(breakdown)breakdown.replaceChildren();return;}
    if(!stats||(paymentState.reportError&&paymentState.orderQuery.tab!=="all")){host.innerHTML='<div class="warningBox" role="alert">Hesabat alınmadı. <button type="button" class="btn compact" data-retry-finance-report>Yenidən yoxla</button></div>';if(breakdown)breakdown.innerHTML="";return;}
    if (!["today", "all"].includes(paymentState.orderQuery.tab)) { host.innerHTML = ""; if (breakdown) breakdown.innerHTML = ""; return; }
    const reviewOpen=!!host.querySelector("[data-cost-review]")?.open;
    host.innerHTML = reportPrimaryMarkup({ ...stats, completedCount: stats.count }) +
      (stats.missingCostCount ? `<div class="warningBox">Maya dəqiqləşdirilməlidir: ${Number(stats.missingCostCount)} sifariş. Göstərilən maya yalnız məlum xərclərdir; çatışmayan alış xərci sıfır sayılmır və tam xalis mənfəət hesablanmır.${paymentState.orderMeta.missingCosts?.length?`<ul>${paymentState.orderMeta.missingCosts.map(row=>`<li>№ ${escp(row.orderCode)} — ${escp(row.reasons.join(' ')||'Sifarişin başqa paketinin maya qeydi yoxdur.')}</li>`).join('')}</ul>`:''}</div>` : "") +
      (paymentState.orderQuery.tab==="all"?renderCostReview(stats,reviewOpen):
        stats.estimatedCostCount?`<p class="warningBox">Cari maya ilə təxmini hesablanıb: ${Number(stats.estimatedCostCount)} sifariş.</p>`:"");
    if(paymentState.reportError)host.insertAdjacentHTML("beforeend",'<div class="warningBox" role="alert">Hesabat yenilənmədi. Son uğurlu nəticə göstərilir. <button type="button" class="btn compact" data-retry-finance-report>Yenidən yoxla</button></div>');
    if (label && !today && dateFrom && dateTo) label.textContent = `${fullDateLabel(dateFrom)} – ${fullDateLabel(dateTo)} · Bakı vaxtı`;
    const scope=paymentState.orderMeta.reportScope;
    if(label&&scope)label.textContent+=(scope.listedCount!==scope.completedCount?` · Hesabat əhatəsi ${scope.listedCount}: ${scope.completedCount} tamamlanmış, ${scope.cancelledCount} ləğv, ${scope.pendingCount} təhvil gözləyən.`:'')+' Satış qaytarmalar çıxıldıqdan sonradır; ləğv üzrə saxlanmış komissiya xərcdə qalır.';
  }

  function bakuOrderDay(value) {
    if (!value) return "";
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value)).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function dayFinanceLabel(day,visibleCount) {
    if (window.MirpanelTeam?.role==='staff') return visibleCount + " sifariş";
    const stats = paymentState.orderMeta.statistics;
    const stat = stats?.days?.find(item=>String(item.date)===day);
    const count = (stat?.count ?? visibleCount) + " sifariş";
    if (paymentState.reportError && !stats) return count + " · Hesabat alınmadı";
    if (!stats) return count + " · Yüklənir…";
    if (!stat) return count;
    return count + " · Satış " + money(stat.revenue) + " · Maya " + reportCostLabel(stat) + " · Xalis mənfəət " + reportProfitLabel(stat);
  }

  function completedOrderGroups() {
    const groups = new Map();
    for (const order of paymentState.orders) {
      const day = bakuOrderDay(order.completedAt);
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(order);
    }
    return [...groups].map(([day, orders]) => {
      const label = fullDateLabel(day);
      return `<details class="paymentOrderDay" data-live-group="day-${escp(day)}" open><summary><strong>${escp(label)}</strong><span data-finance-day="${escp(day)}" data-visible-count="${orders.length}">${escp(paymentState.orderQuery.tab==='renewals'?orders.length+' yeniləmə':dayFinanceLabel(day,orders.length))}</span></summary><div class="paymentOrderDayList">${orders.map(orderCard).join("")}</div></details>`;
    }).join("");
  }

  function renderOrders(automatic=false) {
    const list = $p("paymentOrdersList");
    const lookup=paymentState.orderMeta.appliedFilters?.exactSearch===true;
    const empty=paymentState.orderQuery.tab==='pending'&&paymentState.pendingStage==='customer'?'Cavab gözlənilən sifariş yoxdur.':
      paymentState.orderQuery.tab==='pending'&&paymentState.pendingStage==='delivery'?'Təhvil verilməli sifariş yoxdur.':'Bu seçimə uyğun sifariş tapılmadı.';
    const markup=paymentState.orders.length ? (lookup || ['pending','expiring','cancelled','renewals'].includes(paymentState.orderQuery.tab) ? paymentState.orders.map(orderCard).join("") : completedOrderGroups()) : '<div class="emptyState">'+(lookup?'Bu ID ilə sifariş tapılmadı':empty)+'</div>';
    if(list&&(markup!==lastOrderMarkup||list.querySelector('[data-retry-payment-orders]'))){
      const previous=new Map([...list.querySelectorAll('[data-payment-order-id]')].map(card=>[card,card.dataset.orderRenderVersion]));
      if(window.AdminLive)window.AdminLive.update(list,markup,(old,fresh)=>old.hasChildNodes()&&old.dataset?.orderRenderVersion&&old.dataset.orderRenderVersion===fresh.dataset?.orderRenderVersion);
      else list.innerHTML=markup;
      for(const [card,version] of previous){
        if(!card.isConnected)fieldsObserver.unobserve(card);
        else if(card.dataset.orderRenderVersion!==version)clearCardFields(card);
      }
      lastOrderMarkup=markup;
      mountDeliveredPanels(list);
      for(const img of list.querySelectorAll('.paymentOrderArtwork img')){
        const failed=()=>img.remove();img.addEventListener('error',failed,{once:true});
        if(img.complete&&!img.naturalWidth)failed();
      }
      if(paymentState.permissions.fields)for(const card of list.querySelectorAll('[data-payment-order-id]')){
        const order=paymentState.orders.find(order=>order.id===card.dataset.paymentOrderId);
        if(!paintOrderFields(card,order)&&!card.querySelector('.paymentOrderCardDetails')?.hidden)fieldsObserver.observe(card);
      }
    }
    const pagination = paymentState.orderMeta.pagination;
    if ($p("paymentOrdersPageInfo")) $p("paymentOrdersPageInfo").textContent = `Səhifə ${pagination.page} / ${pagination.totalPages} · ${pagination.total} sifariş`;
    if ($p("paymentOrdersPrevious")) $p("paymentOrdersPrevious").disabled = pagination.page <= 1;
    if ($p("paymentOrdersNext")) $p("paymentOrdersNext").disabled = pagination.page >= pagination.totalPages;
    updateOrderCounts(); if(!automatic){if(!lookup)populateOrderFilters();renderOrderContext();} renderFinanceTotals(); renderBatchControls();
  }

  async function confirmSelectedExpiringOrders() {
    if (paymentState.batchBusy || paymentState.orderQuery.tab !== "expiring") return;
    const allowed = new Set(paymentState.orderMeta.selection?.ids || []);
    const ids = [...paymentState.selectedOrderIds].filter((id) => allowed.has(id));
    if (!ids.length) return clearOrderSelection();
    const productSelect = $p("paymentOrderProduct");
    const productLabel = paymentState.orderQuery.productId && productSelect?.selectedOptions?.[0]?.textContent
      ? productSelect.selectedOptions[0].textContent.trim() : "filtrdəki";
    const confirmed = await paymentActionDialog({
      title: "Bitən sifarişləri təsdiqlə",
      message: `${ids.length} bitən ${productLabel} sifarişini təsdiqləmək istəyirsiniz?`,
      confirmText: "Təsdiqlə"
    });
    if (!confirmed) return;
    paymentState.batchBusy = true; renderBatchControls();
    const status = $p("paymentBatchStatus");
    const completed = []; const skipped = [];
    try {
      for (let offset = 0; offset < ids.length; offset += 5) {
        const chunk = ids.slice(offset, offset + 5);
        if (status) status.textContent = `${completed.length + skipped.length}/${ids.length} yoxlanılır…`;
        const result = await paymentApi("/api/admin/payment-orders/batch-contacted", { method: "POST", body: JSON.stringify({ ids: chunk }) });
        completed.push(...(result.completed || [])); skipped.push(...(result.skipped || []));
        if (result.completed?.length) invalidateOrders();
        if (status) status.textContent = `${Math.min(ids.length, offset + chunk.length)}/${ids.length} yoxlanıldı…`;
      }
      clearOrderSelection();
      await loadOrders();
      const summary = `${completed.length} tamamlandı, ${skipped.length} tamamlanmadı.`;
      if (status) status.textContent = skipped.length ? `${summary} ${skipped.map((item) => item.orderCode || item.id).join(", ")}` : summary;
      toast(summary);
    } finally {
      paymentState.batchBusy = false; renderBatchControls();
    }
  }

  function renderEmails() {
    const list=$p("paymentEmailsList");if(list){const markup= paymentState.emails.length ? paymentState.emails.map((item) => `<article class="paymentEmailRow" data-live-key="${escp(item.id)}"><div><strong>${escp(item.status === "sent" ? "Göndərilib" : "Bildiriş gözləyir")}</strong><span>${escp(item.recipient)} · ${Number(item.attempts)} cəhd</span>${item.last_error ? `<small class="bad">${escp(item.last_error)}</small>` : ""}</div>${item.status !== "sent" ? `<button class="btn" type="button" data-retry-payment-email="${escp(item.id)}">Yenidən göndər</button>` : ""}</article>`).join("") : '<div class="emptyState">Bildiriş qeydi yoxdur.</div>';if(window.AdminLive)window.AdminLive.update(list,markup);else list.innerHTML=markup;}
  }

  function costKey(row) { return `${row.productId}:${row.planId}`; }
  function supplierEvidence(cost) {
    if(!cost||cost.azn==null)return cost?.reason||'Təchizatçı mayası təsdiqlənməyib.';
    if(cost.source==='admin_actual'){const names={epinby_manual:'Epinby-dan əl ilə alış',ready_stock:'Hazır stok',manual:'Əl ilə alış',other:'Başqa mənbə'};return 'Adminin təsdiqlədiyi faktiki maya · '+(names[cost.purchaseSource]||'Alış')+' · '+cost.amount+' '+cost.currency+' × '+cost.exchangeRate+' = '+money(cost.azn)+' · Alış: '+dateTime(cost.purchasedAt)+' · Qeyd: '+dateTime(cost.enteredAt)+' · '+cost.enteredBy;}
    const source=cost.source==='supplier_charge'?'Epinby faktiki tutulma':cost.source==='execution_quote'?'Epinby icra qiyməti (təxmini)':'Epinby kataloq qiyməti';
    return source+' · '+cost.amount+' '+cost.currency+' × '+cost.exchangeRate+
      (cost.differenceAzn&&cost.differenceAzn!=='0'?' · İcra qiymətindən fərq: '+money(cost.differenceAzn):'');
  }
  function costMetrics(row, rawCost) {
    const normalized = String(rawCost ?? "").trim().replace(",", ".");
    if (normalized === "") return { cost: null, profit: null, margin: null, invalid: false };
    if (!/^\d+(?:\.\d{1,2})?$/.test(normalized) || Number(normalized) > 9999999.99) return { invalid: true };
    const cost = Number(normalized); const sale = Number(row.salePrice);
    const profit = Number((sale - cost).toFixed(2));
    return { cost, profit, margin: sale ? Number((profit / sale * 100).toFixed(2)) : null, invalid: false };
  }
  function renderCosts() {
    const host = $p("paymentCostsList"); if (!host) return;
    const search = ($p("paymentCostSearch")?.value || "").trim().toLocaleLowerCase("az-AZ");
    const active = $p("paymentCostActive")?.value || ""; const category = $p("paymentCostCategory")?.value || "";
    const onlyMissing = Boolean($p("paymentCostMissing")?.checked);
    const rows = paymentState.costs.filter((row) => (!search || row.productTitle.toLocaleLowerCase("az-AZ").includes(search)) &&
      (!active || (active === "active") === row.productActive) && (!category || row.category === category) && (!onlyMissing || row.costAmount === null));
    const groups = new Map(); for (const row of rows) { if (!groups.has(row.productId)) groups.set(row.productId, []); groups.get(row.productId).push(row); }
    host.innerHTML = [...groups.values()].map((plans) => {
      const first = plans[0];
      return `<details class="paymentCostProduct" open><summary><strong>${escp(first.productTitle)}</strong><span class="statusPill ${first.productActive ? "ok" : ""}">${first.productActive ? "Aktiv" : "Deaktiv"}</span><small>${plans.length} plan</small></summary><div class="paymentCostPlanList">${plans.map((row) => {
        const key = costKey(row); const dirty = paymentState.costDirty.has(key); const metrics = row.costEvidence?{...row,profit:row.profit==null?null:Number(row.profit)}:costMetrics(row, row.costAmount);
        const negative = metrics.profit !== null && metrics.profit < 0;
        return `<div class="paymentCostRow${dirty ? " isDirty" : ""}${negative ? " hasLoss" : ""}" data-payment-cost-key="${escp(key)}" data-product-id="${escp(row.productId)}" data-plan-id="${escp(row.planId)}">
          <span><b>Plan</b><em>${escp(row.planName)}${row.durationMonths ? ` · ${Number(row.durationMonths)} ay` : ""}</em></span>
          <span><b>Satış qiyməti</b><em>${money(row.salePrice)}</em></span>
          ${row.costEvidence?`<span><b>Maya dəyəri</b><em>${row.costAmount===null?'Maya dəqiqləşdirilməlidir':money(row.costAmount)}</em><small>${escp(supplierEvidence(row.costEvidence))} · #${escp(row.costEvidence.productId)}</small></span>`:`<label><b>Maya dəyəri</b><input data-payment-cost-input inputmode="decimal" autocomplete="off" placeholder="Qeyd edilməyib" value="${row.costAmount === null ? "" : escp(row.costAmount)}"></label>`}
          <span><b>Bir satışdan mənfəət</b><em data-cost-profit class="${negative ? "bad" : ""}">${metrics.invalid ? "Yanlış məbləğ" : metrics.profit === null ? "Qeyd edilməyib" : money(metrics.profit)}</em></span>
          <span><b>Mənfəət faizi</b><em data-cost-margin class="${negative ? "bad" : ""}">${metrics.invalid ? "—" : metrics.margin === null ? "Qeyd edilməyib" : `${metrics.margin.toFixed(2)}%`}</em></span>
          <span><b>Son yenilənmə</b><em>${row.updatedAt ? dateTime(row.updatedAt) : "Qeyd edilməyib"}</em></span>
          ${row.costEvidence?'':`<button class="btn compact" type="button" data-save-payment-cost ${dirty ? "" : "disabled"}>Yadda saxla</button>`}
        </div>`;
      }).join("")}</div></details>`;
    }).join("") || '<div class="emptyState">Filtrə uyğun məhsul planı tapılmadı.</div>';
    const saveAll = $p("paymentCostsSaveAll"); if (saveAll) saveAll.disabled = paymentState.costSaving || paymentState.costDirty.size === 0;
    const status = $p("paymentCostsStatus"); if (status) status.textContent = paymentState.costDirty.size ? `${paymentState.costDirty.size} yadda saxlanmamış dəyişiklik var.` : `${paymentState.costs.length} plan · Bütün dəyişikliklər yadda saxlanılıb.`;
  }
  let costsFlight=null,costFollowup=null;
  async function loadCosts({automatic=false,attempt=0}={}) {
    if(costsFlight)return costsFlight;clearTimeout(costFollowup);
    const run=(async()=>{
      const status=$p('paymentCostsStatus');if(status&&!automatic)status.textContent='Maya dəyərləri yüklənir…';
      const result=await paymentApi('/api/admin/payment-costs'),prior=new Map(paymentState.costs.map(row=>[costKey(row),row]));
      paymentState.costs=(result.rows||[]).map(row=>automatic&&paymentState.costDirty.has(costKey(row))?prior.get(costKey(row))||row:row);
      if(!automatic)paymentState.costDirty.clear();
      const category=$p('paymentCostCategory');if(category&&!automatic){const selected=category.value;category.innerHTML='<option value="">Bütün kateqoriyalar</option>'+(result.categories||[]).map(item=>'<option value="'+escp(item)+'">'+escp(item)+'</option>').join('');category.value=selected;}
      renderCosts();
      const deferred=paymentState.costs.some(row=>/növbəti yoxlamada|vaxt həddi/.test(row.costEvidence?.reason||''));
      if(deferred&&attempt<12){const follow=()=>{const host=$p('paymentCostsList');if(!host?.getClientRects().length)return;if(document.activeElement?.matches('[data-payment-cost-input]')||document.querySelector('dialog[open]')){costFollowup=setTimeout(follow,1500);return;}void loadCosts({automatic:true,attempt:attempt+1}).catch(error=>{if(status)status.textContent=error.message||'Maya yenilənmədi. Yenidən cəhd edin.';});};costFollowup=setTimeout(follow,1500);}
    })();costsFlight=run;try{return await run;}finally{if(costsFlight===run)costsFlight=null;}
  }
  window.addEventListener('mirpanel:costs-saved',event=>{
    const current=new Map(paymentState.costs.map(row=>[costKey(row),row]));
    paymentState.costs=(event.detail.rows||[]).map(row=>paymentState.costDirty.has(costKey(row))?current.get(costKey(row))||row:row);
    if($p('paymentCostsList'))renderCosts();
    invalidateOrders({historicalFinance:true});try{localStorage.setItem('mirpanel.costs-saved',String(Date.now()));}catch{}
    if(!$p('paymentOrdersView')?.classList.contains('hidden'))loadOrders({automatic:true}).catch(()=>toast('Maya saxlanıldı, hesabat yenilənmədi. Yenidən cəhd edin.'));
  });
  function renderCostBackfill() {
    const host = $p("paymentCostBackfillResult"); const apply = $p("paymentCostBackfillApply");
    if (!host || !apply) return;
    const preview = paymentState.costBackfillPreview;
    apply.disabled = paymentState.costBackfillBusy || !preview || Number(preview.matchedCount || 0) === 0;
    if (paymentState.costBackfillBusy) { host.textContent = "Məlumat yoxlanılır…"; return; }
    if (!preview) { host.textContent = "Əvvəl preview yaradın. Heç bir sifariş preview və ayrıca təsdiq olmadan dəyişdirilmir."; return; }
    const unmatched = (preview.items || []).filter((item) => !item.matched);
    const matchedRows = (preview.items || []).filter((item) => item.matched).map((item) => `<tr><td>${escp(item.orderCode)}</td><td>${escp(item.productTitle)}</td><td>${escp(item.planName)}</td><td>${money(item.sale)}</td><td>${money(item.cost)}${item.estimated?" · Təxmini":""}</td><td class="${Number(item.profit) < 0 ? "bad" : ""}">${money(item.profit)}</td></tr>`).join("");
    host.innerHTML = `<div class="paymentBackfillStats"><span>Snapshot çatışmır: <strong>${Number(preview.missingCount || 0)}</strong></span><span>Maya tapıldı: <strong>${Number(preview.matchedCount || 0)}</strong></span><span>Uyğunlaşmadı: <strong>${Number(preview.unmatchedCount || 0)}</strong></span><span>Ümumi maya: <strong>${money(preview.cost || 0)}</strong></span><span>Xalis qazanc: <strong>${money(preview.profit || 0)}</strong></span></div>${unmatched.length ? `<p class="warningBox">${unmatched.length} sifarişə maya yazılmayacaq: ${unmatched.map((item) => `${escp(item.orderCode)} — ${escp(item.productTitle)} / ${escp(item.planName)}`).join("; ")}</p>` : ""}${matchedRows ? `<div class="paymentProductProfitTable"><table><thead><tr><th>Sifariş</th><th>Məhsul</th><th>Plan</th><th>Satış</th><th>Tətbiq ediləcək maya</th><th>Xalis qazanc</th></tr></thead><tbody>${matchedRows}</tbody></table></div>` : '<div class="emptyState">Bərpa edilə bilən maya tapılmadı.</div>'}`;
  }
  async function loadCostBackfillPreview() {
    if (paymentState.costBackfillBusy) return;
    paymentState.costBackfillBusy = true; renderCostBackfill();
    try {
      const result = await paymentApi("/api/admin/payment-cost-backfill-preview");
      paymentState.costBackfillPreview = result.preview || null;
    } finally { paymentState.costBackfillBusy = false; renderCostBackfill(); }
  }
  async function applyCostBackfill() {
    const preview = paymentState.costBackfillPreview;
    if (!preview || paymentState.costBackfillBusy || Number(preview.matchedCount || 0) === 0) return;
    const confirmed = await paymentActionDialog({ title: "Maya snapshot-larını yaz", message: `${Number(preview.matchedCount)} sifariş dəqiq məhsul və plan ID-si ilə uyğunlaşdırılıb. Preview dəyişməyibsə atomik tətbiq edilsin?`, confirmText: "Təsdiqlə və tətbiq et" });
    if (!confirmed) return;
    paymentState.costBackfillBusy = true; renderCostBackfill();
    try {
      const result = await paymentApi("/api/admin/payment-cost-backfill", { method: "POST", body: JSON.stringify({ expectedCount: Number(preview.matchedCount), digest: preview.digest }) });
      paymentState.costBackfillPreview = result.preview || null;
      toast(`${Number(result.result?.changed || 0)} sifarişin maya snapshot-u atomik yeniləndi.`);
      await Promise.all([loadOrders(), loadCosts()]);
    } finally { paymentState.costBackfillBusy = false; renderCostBackfill(); }
  }
  async function saveCosts(keys) {
    if (paymentState.costSaving) return;
    const selected = [...new Set(keys)].filter((key) => paymentState.costDirty.has(key));
    if (!selected.length) return toast("Yadda saxlanılacaq dəyişiklik yoxdur.");
    const items = selected.map((key) => {
      const row = paymentState.costs.find((item) => costKey(item) === key); const input = document.querySelector(`[data-payment-cost-key="${CSS.escape(key)}"] [data-payment-cost-input]`);
      const value = String(input?.value ?? row?.costAmount ?? "").trim().replace(",", ".");
      if (value && (!/^\d+(?:\.\d{1,2})?$/.test(value) || Number(value) > 9999999.99)) throw new Error("Maya dəyəri mənfi olmayan və maksimum iki onluq rəqəmli məbləğ olmalıdır.");
      return { productId: row.productId, planId: row.planId, cost: value || null, expectedUpdatedAt: row.updatedAt };
    });
    paymentState.costSaving = true; renderCosts();
    try {
      const result = await paymentApi("/api/admin/payment-costs", { method: "POST", body: JSON.stringify({ items }) });
      const unsaved=new Map(paymentState.costs.filter(row=>!selected.includes(costKey(row))&&paymentState.costDirty.has(costKey(row))).map(row=>[costKey(row),row]));
      paymentState.costs = (result.rows || paymentState.costs).map(row=>unsaved.get(costKey(row))||row); selected.forEach((key) => paymentState.costDirty.delete(key));
      window.dispatchEvent(new CustomEvent('mirpanel:costs-saved',{detail:result}));
      paymentState.costBackfillPreview = null; renderCostBackfill();
      toast('Maya saxlanıldı. '+Number(result.reconciliation?.updatedOrders||0)+' sifarişin boş mayası tamamlandı.'+(result.reconciliation?.unmatched?.length?' '+'Uyğunlaşmadı: '+result.reconciliation.unmatched.map(x=>x.orderCode+' / '+(x.planId??'ID yoxdur')).join(', '):'')); renderCosts();
    } catch (error) { toast(error.message || "Maya dəyərləri saxlanmadı."); renderCosts(); throw error; }
    finally { paymentState.costSaving = false; renderCosts(); }
  }

  async function openPlanStop(card,trigger){
    const endpoint='/api/admin/payment-orders/'+card.dataset.paymentOrderId+'/plan-stop';
    if(document.querySelector('.paymentPlanStopDialog[open]'))return;
    const undo=trigger.dataset.planStop==='undo';
    const quote=undo?null:await paymentApi(endpoint);
    const dialog=document.createElement('dialog');
    dialog.className='paymentPlanStopDialog';
    dialog.innerHTML='<form method="dialog"><h2></h2><p></p><label>Səbəb (istəyə görə)<br><textarea maxlength="500" rows="3"></textarea></label><p role="alert"></p><div><button type="button" class="btn primary" data-confirm></button> <button class="btn" value="close">Bağla</button></div></form>';
    dialog.querySelector('h2').textContent=undo?'Dayandırma ləğv edilsin?':'Plan dayandırılsın?';
    dialog.querySelector('p').textContent=undo?'Planın əvvəlki bitmə tarixi və gəlir göstəriciləri bərpa olunacaq.':
      'İstifadə edilən: '+quote.used+' ay ('+money(quote.retained,'AZN').replace('.',',')+'). Qalan '+quote.remainingMonths+' ay ('+money(quote.voided,'AZN').replace('.',',')+') qazancdan çıxılacaq. Müştəriyə geri ödəniş EDİLMƏYƏCƏK.';
    dialog.querySelector('label').hidden=undo;
    const submit=dialog.querySelector('[data-confirm]');
    submit.textContent=undo?'Dayandırmanı ləğv et':'Dayandır';
    dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus();},{once:true});
    submit.addEventListener('click',async()=>{
      if(submit.disabled)return;
      submit.disabled=true;
      try{
        await paymentApi(endpoint,{method:'POST',body:JSON.stringify({action:undo?'undo':'stop',
          reason:dialog.querySelector('textarea').value,expected:quote})});
        dialog.close();
        invalidateOrders({historicalFinance:true});
        await loadOrders({automatic:true});
        toast(undo?'Dayandırma ləğv edildi.':'Plan dayandırıldı.');
      }catch(error){dialog.querySelector('[role="alert"]').textContent=error.message;submit.disabled=false;}
    });
    document.body.append(dialog);
    dialog.showModal();
  }
  function invalidateOrders({historicalFinance=false}={}) {
    orderRevision += 1;
    orderPages.clear();
    orderRequests.clear();
    financeRequests.clear();allFinanceView=null;
    if(historicalFinance)financeReports.clear();
    orderCountRequest = undefined;
    paymentState.countsAt=0;financeBreakdown=null;
  }

  function requestOrderPage(query,key=query.toString()){
    let pending=orderRequests.get(key);
    if(!pending){
      pending=paymentApi(`/api/admin/payment-orders?${query}`).finally(()=>{
        if(orderRequests.get(key)===pending)orderRequests.delete(key);
      });
      orderRequests.set(key,pending);
    }
    return pending;
  }

  const recoveryPath='/api/admin/payment-orders/delivery-recovery';
  let recoveryReport,recoveryRequest;
  function renderDeliveryRecovery(){
    let host=$p('paymentDeliveryRecovery');
    if(window.MirpanelTeam||paymentState.orderQuery.tab!=='pending'){host?.remove();return;}
    if(!host){
      host=document.createElement('section');host.id='paymentDeliveryRecovery';host.className='paymentScheduledRenewals';host.hidden=true;
      $p('paymentOrdersList')?.before(host);
    }
    if(!recoveryReport){
      recoveryRequest??=paymentApi(recoveryPath).then(report=>{recoveryReport=report;renderDeliveryRecovery();})
        .catch(()=>{if(host.isConnected){host.hidden=false;host.textContent='Hesab məlumatlarının yoxlama hesabatı alınmadı.';}})
        .finally(()=>{recoveryRequest=null;});
      return;
    }
    const codes=recoveryReport.orderCodes;
    host.hidden=!codes.length;
    host.replaceChildren();
    const heading=document.createElement('strong');heading.textContent=codes.length+' sifarişdə hesab məlumatı oxunmur';host.append(heading);
    const list=document.createElement('ul');host.append(list);
    for(const code of codes){
      const row=document.createElement('li');row.textContent='№ '+code+' ';
      const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='Hazırlanır-a qaytar';
      button.onclick=async()=>{
        if(button.disabled||!window.confirm('№ '+code+' sifarişini Hazırlanır-a qaytarmaq istəyirsiniz?'))return;
        button.disabled=true;
        try{
          await paymentApi(recoveryPath,{method:'POST',body:JSON.stringify({orderCodes:[code],apply:true})});
          recoveryReport=null;host.hidden=true;invalidateOrders();void loadOrders();
        }catch(error){toast(error.message,'error');button.disabled=false;}
      };
      row.append(button);list.append(row);
    }
  }
  async function loadOrders({automatic=false}={}) {
    if(automatic&&window.MirpanelAdminEditorActive?.($p('paymentOrdersView')||document))return;
    if(window.MirpanelTeam?.role==='seller'){document.dispatchEvent(new Event('mirpanel:seller-order-change'));return;}
    if(!automatic||!recoveryReport)renderDeliveryRecovery();
    // Renewal sub-states remain on the server; the tab has one paid list.
    if(['expiring','renewals'].includes(paymentState.orderQuery.tab)){
      void renderScheduledRenewals().catch(()=>{});
      if(paymentState.orderQuery.tab==='renewals'){
        ++paymentState.orderRequestSequence;
        $p('paymentOrdersList')?.replaceChildren();
        if($p('paymentOrdersStatus'))$p('paymentOrdersStatus').textContent='';
        return;
      }
      if(window.MirpanelTeam?.role==='staff'){$p('paymentOrdersList')?.replaceChildren();return;}
    }
    const status = $p("paymentOrdersStatus"); const list = $p("paymentOrdersList");
    const requestSequence = ++paymentState.orderRequestSequence;
    const query = new URLSearchParams(Object.entries(paymentState.orderQuery).filter(([, value]) => value !== ""));
    if(paymentState.orderQuery.tab==='renewals')query.set('renewalStage',paymentState.renewalStage);
    if(paymentState.orderQuery.tab==="pending")query.set("pendingStage",paymentState.pendingStage);
    else query.set("includeCustomer","true");
    query.set("listOnly","true");
    const key = query.toString();
    const revision = orderRevision;
    const cached = orderPages.get(key);
    const pageChanged = visibleOrderPage !== key;
    financeBreakdown=null;
    const reportQuery=financeQuery(query);
    const orderSearch=(query.get("search")||"").toUpperCase().replace(/[^A-Z0-9-]/g,"");
    const isAll=query.get("tab")==="all";
    const view=isAll&&$p("paymentMonthlyReports")&&!orderSearch
      ? {key:reportQuery.toString(),query:reportQuery} : null;
    allFinanceView=view;
    paymentState.reportError=false;
    if(view){
      showAllFinance(view);
      const archive=$p("paymentMonthlyArchiveMonth");
      if(archive)archive.disabled=false;
      renderMonthlyReports();

    }else{
      paymentState.orderMeta.statistics=null;
      paymentState.orderMeta.financeFilters=null;
      paymentState.orderMeta.reportScope=null;
      renderStatistics();
      if(query.get("tab")==="today"&&$p("paymentMonthlyArchivePanel")?.open)void loadMonthlyReports().catch(()=>{});
    }
    const apply = (result, background) => {
      if(result.permissions?.fields)for(const order of result.orders||[]){
        if(Array.isArray(order.fieldLines))fieldCache.set(order.id,{...fieldCache.get(order.id),lines:order.fieldLines});
      }
      if(!Array.isArray(result.orders)||!result.statistics||!result.pagination)throw Error("Hesabat cavabı natamamdır. Yenidən cəhd edin.");
      if(!isAll)paymentState.reportError=false;
      if(query.get('tab')==='pending'&&background&&visibleOrderPage===key){
        const previous=new Set(paymentState.orders.map(order=>order.id));
        if(result.orders.some(order=>!previous.has(order.id)))void window.MirpanelTeamPreferences?.sound?.('order');
      }
      paymentState.orders = result.orders;
      paymentState.permissions = result.permissions || {};
      paymentState.orderMeta = { counts: result.counts || paymentState.orderMeta.counts, statistics: null, missingCosts:result.missingCosts||[],reportScope:result.reportScope,pagination: result.pagination || {}, filters: result.filters || {}, appliedFilters: result.appliedFilters || {}, selection: result.selection || { ids: [], total: 0 } };
      if(allFinanceView&&isAll&&!result.appliedFilters?.exactSearch){
        const scope=financeReports.get(allFinanceView.key);
        Object.assign(paymentState.orderMeta,{statistics:scope?.statistics||null,missingCosts:scope?.missingCosts||[],costReview:scope?.costReview||[],reportScope:scope?.reportScope,financeFilters:scope?.appliedFilters||Object.fromEntries(allFinanceView.query)});
      }
      renderOrders(background);
      visibleOrderPage = key;
      list?.setAttribute("data-order-page", key);
      if(list)list.inert=false;
      if (status) status.textContent = `${result.appliedFilters?.exactSearch?'Bütün tarixçə üzrə axtarış · ':''}${paymentState.orderMeta.pagination.total || 0} nəticə göstərilir.`;
    };
    if (pageChanged) {
      if (cached) apply(cached, false);
      else if (!list?.querySelector("[data-payment-order-id]")) {
        for(const card of list?.querySelectorAll('[data-payment-order-id]')||[])fieldsObserver.unobserve(card);
        lastOrderMarkup=null;
        const loading = document.createElement("div");
        loading.className = "emptyState";
        loading.dataset.orderListLoading = "";
        loading.setAttribute("role", "status");
        loading.textContent = "Sifarişlər yüklənir…";
        list?.replaceChildren(loading);
        list?.removeAttribute("data-order-page");
        visibleOrderPage = "";
        if (status) status.textContent = "";
      }
    }
    if (list) {
      list.setAttribute("aria-busy", "true");
      list.inert=visibleOrderPage!==key;
    }
    if(automatic)query.set('preserveFilters','true');
    const anchor=automatic&&list&&!pageChanged?(window.AdminLive?.anchor(list)||(paymentState.orders[0]?{id:paymentState.orders[0].id}:null)):null;
    if(anchor){query.set('anchorId',anchor.id);query.set('anchorIndex',String(paymentState.orders.findIndex(o=>o.id===anchor.id)));}
    try {
      const listReady = requestOrderPage(query,key);
      const result = await listReady;
      if (revision !== orderRevision) return;
      orderPages.set(key,result);
      if (orderPages.size > 16) orderPages.delete(orderPages.keys().next().value);
      if (requestSequence !== paymentState.orderRequestSequence) return;
      if(automatic&&window.MirpanelAdminEditorActive?.($p('paymentOrdersView')||document))return;
      if(result.counts)paymentState.knownPendingCount = Number(result.counts.pending || 0);
      // The chosen duration may disappear after another filter changes. The
      // server already re-ran the page without it; keep the controls in sync.
      if(!result.appliedFilters?.exactSearch)paymentState.orderQuery.durationMonths = result.appliedFilters?.durationMonths || "";
      paymentState.orderQuery.page = result.pagination?.page || paymentState.orderQuery.page;
      if (paymentState.orderQuery.page > result.pagination?.totalPages && paymentState.orderQuery.page > 1) { paymentState.orderQuery.page = result.pagination.totalPages; return loadOrders(); }
      if(view===allFinanceView&&view&&view.query.get("durationMonths")&&!result.appliedFilters?.durationMonths){
        view.query.delete("durationMonths");
        allFinanceView={key:view.query.toString(),query:view.query};
        showAllFinance(allFinanceView);
        void refreshAllFinance(allFinanceView);
      }
      apply(result,automatic);
      if(view && view===allFinanceView)void refreshAllFinance(view);
      if(query.get("tab")==="today" && $p("paymentMonthlyReports")) {
        void loadFilteredOrderReport(financeQuery(query),requestSequence,revision,listReady);
      }
      if(!automatic)queueMicrotask(()=>void refreshOrderCounts().catch(()=>{}));
      if(!automatic&&result.permissions?.manage&&result.counts?.delivery>0&&query.get("pendingStage")==="payment"){
        const warm=new URLSearchParams(Object.entries(emptyQuery()).filter(([,value])=>value!==""));
        warm.set("pendingStage","delivery");
        const warmKey=warm.toString();
        if(!orderPages.has(warmKey)&&!orderRequests.has(warmKey)){
          void requestOrderPage(warm).then(value=>{if(revision===orderRevision&&!orderPages.has(warmKey))orderPages.set(warmKey,value);}).catch(()=>{});
        }
      }
      window.AdminLive?.notice(list,automatic?result.liveWindow?.newBeforeAnchor||0:0,async()=>{paymentState.orderQuery.page=1;await loadOrders();},'Yeni sifarişlər var');
      if (status) status.textContent = `${result.appliedFilters?.exactSearch?'Bütün tarixçə üzrə axtarış · ':''}${paymentState.orderMeta.pagination.total || 0} nəticə göstərilir.`;
    } catch (error) {
      if (requestSequence !== paymentState.orderRequestSequence || revision !== orderRevision) return;
      if(!isAll){paymentState.reportError=true;renderStatistics();}
      if (status) status.textContent=error.message||'Sifarişlər yüklənmədi.';
      const retry=document.createElement("button");
      retry.className="btn";
      retry.type="button";
      retry.dataset.retryPaymentOrders="";
      retry.textContent="Yenidən cəhd et";
      list?.querySelector('[data-order-list-loading]')?.remove();
      // A transport failure is not an empty search result.
      list?.querySelector('.emptyState')?.remove();
      list?.querySelector('[data-retry-payment-orders]')?.remove();
      if(list?.inert)status?.append(" ",retry);
      else list?.prepend(retry);
    } finally { if (requestSequence === paymentState.orderRequestSequence) list?.removeAttribute("aria-busy"); }
  }

  let renewalFilter='waiting',renewalRange='all',renewalPage=1,renewalRequest=0,renewalTab;
  const renewalDate=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',day:'2-digit',month:'2-digit',year:'numeric'});
  const renewalCards=()=>import('/community-assets/renewal-card.js?v=renewal-problem-1');
  const renewalReadPath=()=>window.MirpanelTeam?'/api/team/order-renewals':'/api/admin/community/renewals';
  async function renderScheduledRenewals(){
    let host=$p('scheduledRenewals');
    if(!host){host=document.createElement('section');host.id='scheduledRenewals';host.className='paymentScheduledRenewals';$p('paymentOrdersList')?.before(host);}
    const tab=paymentState.orderQuery.tab;
    host.hidden=!['expiring','renewals'].includes(tab);if(host.hidden)return;
    if(renewalTab!==tab){renewalFilter=tab==='expiring'?'unrenewed':'waiting';renewalPage=1;renewalRange='all';renewalTab=tab;}
    const request=++renewalRequest;
    try{
      const data=await paymentApi(renewalReadPath()+'?'+new URLSearchParams({filter:renewalFilter,range:renewalRange,page:renewalPage}));if(request!==renewalRequest||paymentState.orderQuery.tab!==tab)return;
      const names=tab==='renewals'?{waiting:'Yenilənənlər'}:{unrenewed:'Yenilənməyənlər',renewed:'Yenilənənlər',delivery:'Ödənilib — təhvil gözlənilir'};
      const {renewalCard,ensureRenewalCardStyle}=await renewalCards();
      if(request!==renewalRequest||paymentState.orderQuery.tab!==tab)return;
      ensureRenewalCardStyle();
      const count=$p('paymentRenewalCount');if(count)count.textContent=String(data.counts?.paid??0);
      host.innerHTML=`<div class="renewalFilterBar">${Object.entries(names).map(([key,name])=>`<button class="btn ${key===renewalFilter?'primary':''}" data-renewal-filter="${key}">${name}</button>`).join('')}</div><div class="renewalRows">${data.rows.map(row=>renewalCard(row)).join('')||'<p>Bu seçimdə qeyd yoxdur.</p>'}</div><div class="renewalFilterBar"><button class="btn" data-renewal-prev ${data.page<=1?'disabled':''}>Əvvəlki</button><span>${data.page} / ${data.pages}</span><button class="btn" data-renewal-next ${data.page>=data.pages?'disabled':''}>Növbəti</button></div>${window.MirpanelTeam?'':`<details><summary>Məhsul və paket üzrə yenilənmə qaydaları</summary>${data.policies.map((p,i)=>`<label class="renewalPolicy"><span>${escp(p.title)} — ${escp(p.plan)}</span><select data-renewal-policy="${i}">${Object.entries({new_account:'Stokdan yeni hesab təqdim et',extend_existing:'Mövcud hesabın müddətini uzat',operator:'Operator tərəfindən yenilə',disabled:'Yenilənmə bağlıdır'}).map(([v,label])=>`<option value="${v}" ${v===p.method?'selected':''}>${label}</option>`).join('')}</select></label>`).join('')}</details>`}<p data-renewal-error role="status"></p>`;
      const rows=host.querySelectorAll('.renewalCard');
      data.rows.forEach((row,i)=>{
        if(!row.orderId||!rows[i])return;
        const panel=document.createElement('div');panel.className='deliveredAccountHost';panel.dataset.deliveredAccountId=row.orderId;rows[i].append(panel);
      });
      mountDeliveredPanels(host);
      if(renewalFilter==='waiting'){
        const labels={all:'Hamısı',week:'Bu həftə bitənlər',tomorrow:'Sabah bitənlər'};
        host.querySelector('.renewalRows').insertAdjacentHTML('beforebegin',`<div class="renewalFilterBar">${Object.entries(labels).map(([key,label])=>`<button class="btn ${key===renewalRange?'primary':''}" data-renewal-range="${key}">${label} · ${Number(data.counts?.[key]||0)}</button>`).join('')}</div>`);
        host.querySelectorAll('[data-renewal-range]').forEach(button=>button.onclick=()=>{renewalRange=button.dataset.renewalRange;renewalPage=1;void renderScheduledRenewals();});
        host.querySelectorAll('[data-renewal-cancel]').forEach(button=>button.onclick=async()=>{
          button.disabled=true;
          try{await handleOrderAction({dataset:{paymentOrderId:button.dataset.renewalCancel}},'cancel-fulfillment');}
          catch(error){host.querySelector('[data-renewal-error]').textContent=error.message;}
          finally{button.disabled=false;}
        });
        host.querySelectorAll('[data-renewal-move]').forEach(button=>button.onclick=async()=>{
          if(button.disabled)return;
          button.disabled=true;
          try{
            await paymentApi('/api/admin/community/renewals',{method:'POST',body:JSON.stringify({action:'move',id:button.dataset.renewalMove})});
            await renderScheduledRenewals();void refreshOrderCounts(true);
          }catch(e){const status=host.querySelector('[data-renewal-error]');if(status)status.textContent=e.message;button.disabled=false;}
        });
      }
      host.querySelectorAll('[data-renewal-filter]').forEach(button=>button.onclick=()=>{renewalFilter=button.dataset.renewalFilter;renewalPage=1;void renderScheduledRenewals();});
      host.querySelector('[data-renewal-prev]').onclick=()=>{renewalPage--;void renderScheduledRenewals();};host.querySelector('[data-renewal-next]').onclick=()=>{renewalPage++;void renderScheduledRenewals();};
      host.querySelectorAll('[data-renewal-policy]').forEach(select=>select.onchange=async()=>{select.disabled=true;const p=data.policies[Number(select.dataset.renewalPolicy)];try{await paymentApi('/api/admin/community/renewals',{method:'POST',body:JSON.stringify({action:'policy',productId:p.productId,planIndex:p.planIndex,method:select.value})});}catch(e){host.querySelector('[data-renewal-error]').textContent=e.message;}finally{select.disabled=false;}});
    }catch(e){if(request===renewalRequest){host.replaceChildren();const text=document.createElement('p');text.textContent=e.message||'Yenilənmələr yüklənmədi.';const retry=document.createElement('button');retry.className='btn';retry.textContent='Yenidən cəhd et';retry.onclick=()=>void renderScheduledRenewals();host.append(text,retry);}}
  }

  async function loadEmails() { const result = await paymentApi("/api/admin/payment-emails"); paymentState.emails = result.emails || []; renderEmails(); }
  async function refreshOrderCounts(force=false) {
    if(window.MirpanelTeam?.role==='seller')return;
    if (orderCountRequest || (!force&&Date.now()-(paymentState.countsAt||0)<45000)) return orderCountRequest;
    const revision = orderRevision;
    void paymentApi(renewalReadPath()+'?countOnly=true').then(({counts})=>{
      const node=$p('paymentRenewalCount');if(node&&revision===orderRevision)node.textContent=String(counts?.paid??0);
    }).catch(()=>{});
    const pending = paymentApi("/api/admin/payment-orders?tab=pending&countsOnly=true").then(result=>{
      if(revision===orderRevision){paymentState.countsAt=Date.now();updateOrderCounts(result.counts || {});}
    }).finally(()=>{if(orderCountRequest===pending)orderCountRequest=undefined;});
    return orderCountRequest=pending;
  }

  document.addEventListener('mirpanel:admin-order-change',()=>{invalidateOrders();void loadOrders({automatic:true});});

  function applyDeliveredOrder(id,result) {
    if(window.MirpanelTeam?.role==='seller'){document.dispatchEvent(new Event('mirpanel:seller-order-change'));return;}
    const order=paymentState.orders.find(o=>o.id===id);
    // Supersede late pre-delivery list responses without requesting a full list.
    invalidateOrders();paymentState.orderRequestSequence++;
    if(!order)return;
    const remaining=result.lines?.map(x=>x.remaining);
    if(remaining)order.remainingDelivery=remaining;
    const completed=result.status==='completed';
    order.deliveryPending=!completed;order.customerStatus=result.status;
    if(completed)order.status='completed';
    if(completed){
      const counts={...paymentState.orderMeta.counts};
      if(paymentState.pendingStage==='delivery'){
        counts.delivery=Math.max(0,(counts.delivery||0)-1);
        counts.pendingTotal=Math.max(0,(counts.pendingTotal??counts.pending??0)-1);
      }
      updateOrderCounts(counts);
    }
    const remove=completed&&paymentState.orderQuery.tab==='pending'&&['delivery','customer'].includes(paymentState.pendingStage);
    const card=$p('paymentOrdersList')?.querySelector('[data-payment-order-id="'+CSS.escape(id)+'"]');
    if(remove){
      void loadOrders({automatic:true});
    }else if(card){
      const template=document.createElement('template');template.innerHTML=orderCard(order);
      const fresh=template.content.firstElementChild;
      const replace=()=>{
        fieldsObserver.unobserve(card);card.replaceWith(fresh);mountDeliveredPanels(fresh);
        if(paymentState.permissions.fields)paintOrderFields(fresh,order);
      };
      if(window.AdminLive)window.AdminLive.preserve($p('paymentOrdersList'),replace);else replace();
    }
    lastOrderMarkup=null;
    // Counts-only reconciliation is independent of the committed delivery UI.
    void refreshOrderCounts(true).catch(()=>{});
  }

  async function saveMethod(form) {
    const data = Object.fromEntries(new FormData(form));
    data.active = form.elements.active.checked; data.dailyLimit = Number(data.dailyLimit); data.order = Number(data.order);
    data.fullNumber = String(data.fullNumber || "").replace(/\D/g, "");
    if (data.fullNumber && (data.fullNumber.length < (data.type === "wallet" ? 7 : 12) || data.fullNumber.length > 19)) throw new Error("Kart/cüzdan nömrəsinin uzunluğu düzgün deyil.");
    const path = paymentState.selectedMethodId ? `/api/admin/payment-methods/${paymentState.selectedMethodId}` : "/api/admin/payment-methods";
    await paymentApi(path, { method: "POST", body: JSON.stringify(data) });
    paymentState.selectedMethodId = ""; $p("paymentMethodEditor").innerHTML = ""; toast("Ödəniş üsulu təhlükəsiz saxlanıldı."); await loadMethods();
  }

  async function paymentActionDialog({ title, message, confirmText = "Təsdiqlə", danger = false, cancellationReason = false }) {
    const shared=cancellationReason?await import('/cancellation-message-form.js?v=single-message-20261206-v2'):null;
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog"); dialog.className = "paymentActionDialog";
      dialog.innerHTML = `<form method="dialog" class="paymentActionDialogCard"><div class="sectionHead"><div><h3>${escp(shared?.cancellationHeading||title)}</h3><p>${escp(message)}</p></div>${cancellationReason?'':'<button class="btn" type="button" data-payment-dialog-close aria-label="Bağla">×</button>'}</div><div class="paymentOrderActions"><button class="btn" type="button" data-payment-dialog-close>${cancellationReason?'Geri':'Ləğv et'}</button><button class="btn ${danger ? "danger" : "primary"}" type="submit">${escp(confirmText)}</button></div></form>`;
      if(shared)dialog.querySelector('.paymentOrderActions').before(shared.cancellationMessageField().label);
      document.body.appendChild(dialog);
      const finish = (result) => { dialog.close(); dialog.remove(); resolve(result); };
      dialog.querySelectorAll("[data-payment-dialog-close]").forEach((button) => button.addEventListener("click", () => finish(false)));
      dialog.addEventListener("cancel", (event) => { event.preventDefault(); finish(false); }, { once: true });
      const reason=dialog.querySelector('textarea[name="reason"]');
      reason?.addEventListener("input",()=>reason.setCustomValidity(""));
      dialog.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        if(!reason){finish(true);return;}
        const value=reason.value;
        if(!value.trim()){reason.setCustomValidity("Ləğv səbəbini yazın.");reason.reportValidity();return;}
        finish({reason:value});
      });
      dialog.showModal(); (reason||dialog.querySelector('button[type="submit"]'))?.focus();
    });
  }

  async function handleOrderAction(card, action) {
    const id = card.dataset.paymentOrderId;
    if(action==='procurement-cost'){
      return window.MirpanelProcurement.open(id,{api:paymentApi,toast,updated:loadOrders});
    }
    if(action==='cancel-fulfillment'){
      if(paymentState.orderActions.has(id))return;
      paymentState.orderActions.add(id);
      const url='/api/admin/payment-orders/'+id+'/cancel-fulfillment';
      try{
        const preview=await paymentApi(url);
        const amount=(preview.refundCents/100).toFixed(2).replace('.',',')+' ₼';
        const refund=preview.refundStatus==='wallet_refunded'?`Sifarişin seçilmiş hissəsi ləğv ediləcək və ${amount} müştərinin MirPanel balansına əlavə olunacaq. Məbləğ bank kartına qaytarılmır.`:`Əl ilə karta qaytarılacaq: ${amount}. Köçürmə avtomatik icra edilmir.`;
        const reason=await paymentActionDialog({title:'Sifariş ləğv edilsin?',message:`Sifariş №${preview.orderCode}. Ödəniş üsulu: ${preview.method}. ${(preview.lines||[]).map(x=>`${x.title||'Məhsul'} · ${x.plan||''} · ${x.quantity} ədəd`).join('; ')}. ${refund}`,confirmText:'Ləğvi təsdiqlə',danger:true,cancellationReason:true});
        if(!reason)return;
        await paymentApi(url,{method:'POST',body:JSON.stringify({previewToken:preview.previewToken,...reason})});
        invalidateOrders({historicalFinance:true});toast('Ləğv qeydə alındı.');await loadOrders({automatic:true});
      }finally{paymentState.orderActions.delete(id);}
      return;
    }
    if(action==='delivery'){
      if(window.MirpanelUnifiedDelivery)return window.MirpanelUnifiedDelivery.open(id,{api:paymentApi,apply:applyDeliveredOrder,toast,code:card.dataset.orderCode,customer:card.querySelector('.paymentOrderCustomer')?.textContent});
      if(document.querySelector('[data-payment-delivery-dialog][open]'))return;
      const url='/api/admin/payment-orders/'+id+'/delivery';
      let lines=[];
      const dlg=document.createElement('dialog'),form=document.createElement('form');
      dlg.className='paymentActionDialog paymentDeliveryDialog';dlg.dataset.paymentDeliveryDialog='';form.innerHTML='<h2>Müştəri hesabına təhvil ver</h2><p>Hazır mesajı dəyişmək üçün Hazır hesab stoku bölməsini açın.</p><label>Məhsul və paket <select name="line"></select></label><label>Say <input name="quantity" type="number" min="1" step="1" value="1" required></label><label>Hesabın e-poçtu (istəyə bağlı)<input name="email" type="email" maxlength="254" autocomplete="off"></label><label>Hesabın şifrəsi (istəyə bağlı)<input name="password" type="text" maxlength="512" autocomplete="new-password" spellcheck="false" autocapitalize="off"></label><label>Müştəriyə hazır mesaj <textarea name="message" rows="7" readonly spellcheck="false"></textarea></label><p role="alert"></p><button class="btn" type="button">Bağla</button> <button class="btn primary" type="submit">Göndər və təhvil ver</button>';
      const {line,quantity,email,password,message}=form.elements,submit=form.querySelector('[type=submit]'),close=form.querySelector('[type=button]'),error=form.querySelector('[role=alert]');
      // Per-dialog, per-line drafts: late preview replies must not erase admin input.
      const accountDrafts=new Map(),earlyDraft={},earlyEdits=new Set();let accountLine=null;
      for(const field of [email,password])field.addEventListener('input',()=>{
        if(accountLine===null){earlyDraft[field.name]=field.value;earlyEdits.add(field.name);}
        else accountDrafts.get(accountLine)[field.name]=field.value;
      });
      const fillAccount=x=>{
        let draft=accountDrafts.get(x.index);
        if(!draft){draft={email:x.customerAccount?.email||'',password:x.customerAccount?.password||''};
          if(accountLine===null)for(const name of earlyEdits)draft[name]=earlyDraft[name];
          accountDrafts.set(x.index,draft);
        }
        accountLine=x.index;email.value=draft.email;password.value=draft.password;
      };
      const room=document.createElement('fieldset');
      room.hidden=true;
      room.innerHTML='<legend>Netflix Şəxsi</legend><label>Otaq adı<input name="roomName" maxlength="400" autocomplete="off"></label><label>Otaq kodu<input name="roomCode" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off"></label>';
      message.closest('label').before(room);
      const {roomName,roomCode}=form.elements;
      const controls=[line,quantity,email,password,roomName,roomCode,message,close];
      const status=document.createElement('p'),retry=document.createElement('button');
      status.setAttribute('role','status');retry.type='button';retry.className='btn';retry.hidden=true;retry.textContent='Yenidən cəhd et';error.before(status,retry);
      const renewalNote=document.createElement('label'),renewalCheck=document.createElement('input'),renewalText=document.createElement('span');
      renewalCheck.type='checkbox';renewalNote.append(renewalCheck,renewalText);error.before(renewalNote);
      line.onchange=()=>{const x=lines.find(x=>x.index===Number(line.value));if(!x)return;quantity.max=String(x.netflixRoom?1:x.remaining);quantity.value='1';message.value=x.message||'';
        fillAccount(x);
        room.hidden=!x.netflixRoom;
        roomName.required=roomCode.required=!!x.netflixRoom;
        roomName.value=x.netflixRoom?.name||'';roomCode.value=x.netflixRoom?.code||'';submit.disabled=x.deliveryAllowed===false||!message.value;
        status.textContent=x.deliveryAllowed===false?x.deliveryReason:submit.disabled?'Bu məhsul üçün hazır mesaj yoxdur. Hazır hesab stoku bölməsində mesajı saxlayıb təhvil pəncərəsini yenidən açın.':'';
        renewalCheck.checked=false;renewalNote.hidden=!x.renewalOrderCode;renewalNote.classList.toggle('hidden',!x.renewalOrderCode);renewalCheck.required=!!x.renewalOrderCode;renewalText.textContent=x.renewalOrderCode?' №'+x.renewalOrderCode+' sifarişinin '+x.renewalSourceLine+'-ci sətrindəki '+x.renewalSourceUnit+'-ci abunəliyi həqiqətən uzatdım.':'';};
      let loading=false;
      const load=async()=>{
        if(loading)return;
        loading=true;retry.hidden=true;error.textContent='';status.textContent='Təhvil məlumatı yüklənir…';
        for(const field of [line,quantity,message,submit,renewalCheck])field.disabled=true;
        renewalNote.hidden=true;renewalNote.classList.add('hidden');
        try{
          let request=deliveryPreviewRequests.get(id);
          if(!request){
            request=paymentApi(url).finally(()=>{if(deliveryPreviewRequests.get(id)===request)deliveryPreviewRequests.delete(id);});
            deliveryPreviewRequests.set(id,request);
          }
          const state=await request;
          if(!dlg.open)return;
          lines=state.lines.filter(x=>x.remaining>0&&!x.renewalOrderCode);
          status.textContent=lines.length?'':'Təhvil üçün məhsul qalmayıb.';
          if(!lines.length)return;
          line.replaceChildren();
          for(const x of lines){const option=new Option(x.title+' · '+x.plan+' ('+x.remaining+' qalıb)'+(x.renewalOrderCode?' · Yeniləmə №'+x.renewalOrderCode:''),x.index);option.disabled=x.deliveryAllowed===false;line.add(option);}line.value=String(lines.find(x=>x.deliveryAllowed!==false)?.index??lines[0].index);
          for(const field of [line,quantity,email,password,message,renewalCheck])field.disabled=false;
          line.onchange();
        }catch(err){if(dlg.open){status.textContent='';error.textContent=err.message||'Təhvil məlumatı alınmadı.';retry.hidden=false;}}
        finally{loading=false;}
      };
      retry.onclick=()=>void load();
      let pending=null;close.onclick=()=>dlg.close();
      dlg.addEventListener('close',()=>dlg.remove(),{once:true});
      dlg.addEventListener('cancel',e=>{if(pending)e.preventDefault();});
      form.onsubmit=async e=>{
        e.preventDefault();if(submit.disabled||!message.value)return;
        if(!pending&&(email.value||password.value)&&quantity.value!=='1'){error.textContent='E-poçt və şifrəni hər vahid üçün ayrıca göndərin. Sayı 1 seçin.';return;}
        const data={line:Number(line.value),quantity:Number(quantity.value),message:message.value,...(email.value?{email:email.value}:{}),...(password.value?{password:password.value}:{}),...(!room.hidden?{roomName:roomName.value.trim(),roomCode:roomCode.value}:{}),...(renewalCheck.required?{renewalApplied:renewalCheck.checked}:{})};
        pending??={...data,requestId:crypto.randomUUID()};
        for(const field of [...controls,submit])field.disabled=true;
        submit.textContent='Göndərilir…';submit.setAttribute('aria-busy','true');
        error.textContent='';
        try{const result=await paymentApi(url,{method:'POST',body:JSON.stringify(pending)});applyDeliveredOrder(id,result);dlg.close();toast(result.status==='completed'?'Sifariş tamamlandı.':'Təhvil məlumatı müştəri hesabına əlavə edildi.');}
        catch(err){const definite=Number(err.status)>=400&&Number(err.status)<500;error.textContent=(err.message||'Təhvil təsdiqlənmədi.')+(definite?'':' Eyni əməliyyatı yenidən sınayın.');if(definite){pending=null;for(const field of controls)field.disabled=false;}submit.disabled=err.status===409;if(err.status===409)retry.hidden=false;}
        finally{submit.textContent='Göndər və təhvil ver';submit.removeAttribute('aria-busy');}
      };
      dlg.append(form);document.body.append(dlg);dlg.showModal();close.focus();void load();return;
    }
    if(action==='details'){
      const {details,items}=await paymentApi(`/api/admin/payment-orders/${id}/details`);
      const dlg=document.createElement('dialog'),form=document.createElement('form'),title=document.createElement('h3'),body=document.createElement('pre'),close=document.createElement('button');
      form.method='dialog';title.textContent='Sifariş məlumatları';body.style.whiteSpace='pre-wrap';body.textContent=items?.length?items.map(x=>x.title+' · '+x.plan+' · '+x.quantity+' ədəd\n'+Object.entries(x.details||{}).map(([k,v])=>k+': '+v).join('\n')).join('\n\n'):details?Object.entries(details).map(([k,v])=>k+': '+v).join('\n'):'Əlavə məlumat yoxdur.';close.textContent='Bağla';form.append(title,body,close);dlg.append(form);document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal();return;
    }
    if (action === "receipt") {
      const receiptWindow = window.open("about:blank", "_blank"); if (receiptWindow) receiptWindow.opener = null;
      try { const result = await paymentApi(`/api/admin/payment-orders/${id}/receipt`); if (receiptWindow) receiptWindow.location.replace(result.url); else window.location.assign(result.url); }
      catch (error) { receiptWindow?.close(); throw error; }
      return;
    }
    if (paymentState.orderActions.has(id)) return;
    if (action === "approve" && !await paymentActionDialog({ title: "Ödənişi təsdiqlə", message: "Bu sifarişin ödənişini təsdiqləmək istəyirsiniz?", confirmText: "Təsdiqlə" })) return;
    if (action === "reject" && !await paymentActionDialog({ title: "Sifarişi rədd et", message: "Bu sifarişi rədd etmək istəyirsiniz?", confirmText: "Rədd et", danger: true })) return;
    if (action === "contacted" && !await paymentActionDialog({ title: "Əlaqə saxlanıldı", message: "Müştəri ilə əlaqə saxladığınızı təsdiqləyirsiniz?", confirmText: "Təsdiqlə" })) return;
    if (paymentState.orderActions.has(id) || !card.isConnected) return;
    paymentState.orderActions.add(id); card.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    try {
      const result = await paymentApi(`/api/admin/payment-orders/${id}/${action}`, { method: "POST", body: "{}" });
      invalidateOrders();
      toast(result.idempotent ? "Bu əməliyyat artıq tətbiq edilib." : "Sifariş məlumatı yeniləndi.");
      await Promise.all([loadOrders(), loadMethods()]);
    } finally { paymentState.orderActions.delete(id); if (card.isConnected) card.querySelectorAll("button").forEach((button) => { button.disabled = false; }); }
  }

  async function loadRenewalRecovery(){
    const sequence=++paymentState.orderRequestSequence,list=$p("paymentOrdersList"),status=$p("paymentOrdersStatus");
    renderOrderContext();list.setAttribute("aria-busy","true");if(status)status.textContent="Yeniləmə əlaqələri yoxlanılır…";
    try{const data=await paymentApi("/api/admin/community/renewals/recovery");if(sequence!==paymentState.orderRequestSequence||paymentState.orderQuery.tab!=="renewals"||paymentState.renewalStage!=="review")return;
const rows=data.rows||[];list.innerHTML=`<div class="warningBox">Bu qeydlər avtomatik yeni yeniləmə sayılmır. Sübutu olmayan adi alışların təhvili və maliyyə tarixçəsi dəyişdirilməyib.</div>`+rows.map(r=>`<article class="paymentOrderAdminCard paymentRenewalRecovery"><h3><a href="/admin.html?paymentOrder=${encodeURIComponent(r.orderCode)}#paymentOrders" target="_blank" rel="noopener">№ ${escp(r.orderCode)}</a> · ${escp(r.product)}</h3><p>${escp(r.plan)}</p><p>${escp(r.reason)}</p>${r.sourceOrderCode?`<p>Əvvəlki sifariş № ${escp(r.sourceOrderCode)} · Bitmə: ${escp(r.expiresOn)}</p>`:""}${r.customerId?`<a href="/admin.html?topupUser=${encodeURIComponent(r.customerId)}#communityUsers" target="_blank" rel="noopener">Müştəri #${escp(r.customerId)}</a>`:""}</article>`).join("");
      if(status)status.textContent=`${rows.length} yoxlama qeydi. Məbləğ, hesab və müddət dəyişdirilməyib.`;lastOrderMarkup=null;visibleOrderPage="";
      paymentState.orderMeta.pagination={page:1,totalPages:1,total:rows.length};if($p("paymentOrdersPageInfo"))$p("paymentOrdersPageInfo").textContent=`${rows.length} yoxlama qeydi`;
      for(const id of ["paymentOrdersPrevious","paymentOrdersNext"])if($p(id))$p(id).disabled=true;
    }catch(e){if(sequence===paymentState.orderRequestSequence){list.textContent="Yeniləmə əlaqələrini yoxlamaq mümkün olmadı. Yenidən yoxlayın.";if(status)status.textContent=e.message;}}finally{if(sequence===paymentState.orderRequestSequence)list.removeAttribute("aria-busy");}
  }
  function bindEvents() {
    const cards=()=>document.querySelectorAll('#paymentOrdersList [data-payment-order-id]');
    const clearFields=()=>{for(const card of cards())clearCardFields(card);};
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)for(const card of cards())fieldsObserver.observe(card);
    });
    const endSession=()=>{
      renewalRequest++;const renewals=$p('scheduledRenewals');if(renewals){renewals.replaceChildren();renewals.hidden=true;}
      fieldSession++;
      invalidateOrders();
      financeReports.clear();allFinanceView=null;
      paymentState.orderMeta.statistics=null;
      $p("paymentCurrentMonthReport")?.replaceChildren();
      $p("paymentCurrentMonthBreakdown")?.replaceChildren();
      fieldCache.clear();fieldRequests.clear();orderCardVersions.clear();
      paymentState.orders=[];lastOrderMarkup=null;
      deliveryPreviewRequests.clear();
      document.querySelector('[data-payment-delivery-dialog][open]')?.close();
      paymentState.permissions={};
      clearFields();
    };
    window.addEventListener('mirpanel:session-expired',endSession);
    window.addEventListener('mirpanel:admin-logout',endSession);
    window.addEventListener('pagehide',event=>{if(!event.persisted)endSession();});
    window.addEventListener('admin-community-view',event=>{
      if(event.detail==='paymentOrders')for(const card of cards())fieldsObserver.observe(card);
    });
    document.addEventListener('change',e=>{const key=e.target.dataset.bankBackground;if(key)void changeBankBackground(key,e.target.files?.[0]);});
    document.addEventListener('click',e=>{const b=e.target.closest('[data-bank-background-remove]');if(b)void changeBankBackground(b.dataset.bankBackgroundRemove,null,true);});
    document.addEventListener("input", (event) => {
      if (event.target.closest?.("#paymentOrderFilters")) clearOrderSelection();
      if (["paymentOrderDateFrom", "paymentOrderDateTo"].includes(event.target.id)) validateCustomDates(true);
      if (event.target.matches('#paymentMethodForm input[name="fullNumber"]')) event.target.value = formatNumber(event.target.value);
      if (event.target.matches('#paymentMethodForm input[name="providerName"]')) {
        const methodForm = event.target.form;
        const preview = methodForm.querySelector("[data-payment-theme-preview]");
        const theme = resolvedTheme(methodForm.elements.theme.value, event.target.value, methodForm.elements.type.value);
        preview.className = `paymentThemePreview theme-${theme}`;
        preview.querySelector("strong").textContent = event.target.value || "Bank adı";
      }
      if (event.target.id === "paymentCostSearch") renderCosts();
      if (event.target.matches("[data-payment-cost-input]")) {
        const host = event.target.closest("[data-payment-cost-key]"); const row = paymentState.costs.find((item) => costKey(item) === host?.dataset.paymentCostKey);
        if (!row) return; row.costAmount = event.target.value; paymentState.costDirty.add(costKey(row));
        const metrics = costMetrics(row, event.target.value); const negative = metrics.profit !== null && metrics.profit < 0;
        host.classList.add("isDirty"); host.classList.toggle("hasLoss", negative);
        const profit = host.querySelector("[data-cost-profit]"); const margin = host.querySelector("[data-cost-margin]");
        if (profit) { profit.textContent = metrics.invalid ? "Yanlış məbləğ" : metrics.profit === null ? "Qeyd edilməyib" : money(metrics.profit); profit.classList.toggle("bad", negative || metrics.invalid); }
        if (margin) { margin.textContent = metrics.invalid || metrics.margin === null ? "—" : `${metrics.margin.toFixed(2)}%`; margin.classList.toggle("bad", negative); }
        host.querySelector("[data-save-payment-cost]")?.removeAttribute("disabled");
        const saveAll = $p("paymentCostsSaveAll"); if (saveAll) saveAll.disabled = false;
        if ($p("paymentCostsStatus")) $p("paymentCostsStatus").textContent = `${paymentState.costDirty.size} yadda saxlanmamış dəyişiklik var.`;
      }
    });
    document.addEventListener("change", async (event) => {
      if (event.target.matches("[data-expiring-order-select]")) {
        const id = event.target.closest("[data-payment-order-id]")?.dataset.paymentOrderId;
        if (id) event.target.checked ? paymentState.selectedOrderIds.add(id) : paymentState.selectedOrderIds.delete(id);
        renderBatchControls();
        return;
      }
      if (event.target.closest?.("#paymentOrderFilters")) clearOrderSelection();
      if (event.target.id === "paymentOrderPeriod") {
        clearOrderSelection();
        const period = event.target.value;
        document.querySelectorAll(".paymentCustomDate").forEach((item) => item.classList.toggle("isActive", period === "custom"));
        if (period !== "custom") {
          if ($p("paymentOrderDateFrom")) $p("paymentOrderDateFrom").value = "";
          if ($p("paymentOrderDateTo")) $p("paymentOrderDateTo").value = "";
          if (mobileOrderFilters()) { validateCustomDates(false); return; }
          readOrderFilterControls(); validateCustomDates(false);
          try { await loadOrders(); } catch (error) { toast(error.message || "Sifarişlər yüklənmədi."); }
        } else validateCustomDates(true);
        return;
      }
      if (event.target.closest?.("#paymentOrderFilters")) {
        if (mobileOrderFilters()) { validateCustomDates(true); return; }
        if (!validateCustomDates(true)) return;
        readOrderFilterControls();
        try { await loadOrders(); } catch (error) { toast(error.message || "Sifarişlər yüklənmədi."); }
        return;
      }
      if (event.target.id === "paymentMonthlyArchiveMonth") {
        const monthStart = event.target.value;
        if(paymentState.orderQuery.tab==="all"){
          paymentState.financeMonth=monthStart;
          const query=financeQuery(new URLSearchParams(paymentState.orderQuery));
          allFinanceView={query,key:query.toString()};
          paymentState.reportError=false;
          showAllFinance(allFinanceView);
          renderMonthlyReports();
          await refreshAllFinance(allFinanceView);
          return;
        }
        const monthEnd=nextMonthLastDay(monthStart);
        if (monthStart && monthEnd) {
          Object.assign(paymentState.orderQuery, { tab: "all", period: "custom", dateFrom: monthStart, dateTo: monthEnd, page: 1 });
          renderOrderContext(); await loadOrders();
        }
      }
      if (["paymentCostActive", "paymentCostCategory", "paymentCostMissing"].includes(event.target.id)) renderCosts();
      const methodForm = event.target.closest("#paymentMethodForm");
      if (methodForm && ["theme", "providerName", "type"].includes(event.target.name)) {
        const preview = methodForm.querySelector("[data-payment-theme-preview]");
        const theme = resolvedTheme(methodForm.elements.theme.value, methodForm.elements.providerName.value, methodForm.elements.type.value);
        preview.className = `paymentThemePreview theme-${theme}`;
        preview.querySelector("strong").textContent = methodForm.elements.providerName.value || "Bank adı";
      }
      if (methodForm && event.target.name === "active") {
        methodForm.querySelector("[data-payment-active-label]").textContent = event.target.checked ? "Aktivdir" : "Deaktivdir";
      }
    });
    document.addEventListener("click", async (event) => {
      try {
        const viewButton = event.target.closest(".navBtn[data-view]");
        if(event.target.closest('[data-open-decorations]'))document.querySelector('.navBtn[data-view="decorations"]')?.click();
        if(viewButton?.dataset.view==='decorations')await loadBackgrounds();
        if (viewButton?.dataset.view === "paymentMethods") await loadMethods();
        if (viewButton?.dataset.view === "paymentCosts") await loadCosts();
        if (viewButton?.dataset.view === "paymentOrders") {
          renderOrderContext();
          await loadOrders();
        }
        if (viewButton?.dataset.view === "paymentReviews") await loadEmails();
        if (event.target.closest("#paymentMethodAdd")) { paymentState.selectedMethodId = ""; renderMethodEditor(); }
        const edit = event.target.closest("[data-edit-payment-method]");
        if (edit) {
          paymentState.selectedMethodId = edit.dataset.editPaymentMethod;
          renderMethodEditor(paymentState.methods.find((item) => item.id === paymentState.selectedMethodId));
          requestAnimationFrame(() => {
            const editor = $p("paymentMethodEditor");
            editor?.classList.add("isFocused");
            editor?.scrollIntoView({ behavior: "smooth", block: "start" });
            editor?.querySelector('input[name="displayName"]')?.focus({ preventScroll: true });
            setTimeout(() => editor?.classList.remove("isFocused"), 1600);
          });
        }
        const toggleMethod = event.target.closest("[data-toggle-payment-method]");
        if (toggleMethod) {
          const methodId = toggleMethod.dataset.togglePaymentMethod;
          if (!methodId || paymentState.methodActions.has(methodId)) return;
          paymentState.methodActions.add(methodId); toggleMethod.disabled = true;
          try {
            await paymentApi(`/api/admin/payment-methods/${methodId}/${toggleMethod.dataset.nextActive === "true" ? "activate" : "deactivate"}`, { method: "POST", body: "{}" });
            await loadMethods();
          } finally { paymentState.methodActions.delete(methodId); if (toggleMethod.isConnected) toggleMethod.disabled = false; }
        }
        if (event.target.closest("[data-close-payment-editor]")) { paymentState.selectedMethodId = ""; $p("paymentMethodEditor").innerHTML = ""; }
        if (event.target.closest("[data-reset-payment-counter]") && paymentState.selectedMethodId && confirm("Bu kartın bugünkü təsdiq sayğacı sıfırlansın?")) { await paymentApi(`/api/admin/payment-methods/${paymentState.selectedMethodId}/reset-counter`, { method: "POST", body: "{}" }); await loadMethods(); }
        const deleteMethodButton = event.target.closest("[data-delete-payment-method]");
        if (deleteMethodButton) {
          const methodId = deleteMethodButton.dataset.deletePaymentMethod || paymentState.selectedMethodId;
          if (paymentState.methodActions.has(methodId)) return;
          const confirmed = await paymentActionDialog({
            title: "Kartı siyahıdan çıxar",
            message: "Kart yeni ödənişlər üçün bağlanacaq və siyahıdan çıxacaq. Köhnə sifariş tarixçəsi qorunacaq.",
            confirmText: "Kartı sil",
            danger: true
          });
          if (!confirmed) return;
          paymentState.methodActions.add(methodId);
          deleteMethodButton.disabled = true;
          try {
            const result = await paymentApi(`/api/admin/payment-methods/${methodId}/delete`, { method: "POST", body: "{}" });
            if (paymentState.selectedMethodId === methodId) {
              paymentState.selectedMethodId = "";
              $p("paymentMethodEditor").innerHTML = "";
            }
            await loadMethods();
            toast(result.idempotent ? "Kart artıq siyahıdan çıxarılıb." : "Kart yeni ödənişlər üçün bağlandı. Köhnə sifarişlər qorunur.");
          } finally {
            paymentState.methodActions.delete(methodId);
            if (deleteMethodButton.isConnected) deleteMethodButton.disabled = false;
          }
        }
        if (event.target.closest("#paymentOrdersRefresh")) {
          if(allFinanceView && closedFinanceMonth(allFinanceView.query))financeReports.delete(allFinanceView.key);
          await loadOrders();
        }
        if (event.target.closest("[data-retry-payment-orders]")) await loadOrders();
        if (event.target.closest("[data-retry-finance-report]")) { if(allFinanceView)await refreshAllFinance(allFinanceView,{force:true});else await loadOrders(); }
        if (event.target.closest("#paymentReviewsRefresh")) await loadEmails();
        if (event.target.closest("#paymentCostsSaveAll")) await saveCosts([...paymentState.costDirty]);
        if (event.target.closest("#paymentCostBackfillPreview")) await loadCostBackfillPreview();
        if (event.target.closest("#paymentCostBackfillApply")) await applyCostBackfill();
        const costRow = event.target.closest("[data-payment-cost-key]");
        if (costRow && event.target.closest("[data-save-payment-cost]")) await saveCosts([costRow.dataset.paymentCostKey]);
        const orderTab = event.target.closest("[data-payment-order-tab]");
        if (orderTab) await setOrderTab(orderTab.dataset.paymentOrderTab);
        const renewalStage=event.target.closest('[data-renewal-stage]');if(renewalStage){paymentState.renewalStage=renewalStage.dataset.renewalStage;paymentState.orderQuery.page=1;invalidateOrders();await loadOrders();return;}
        const stage = event.target.closest("[data-payment-pending-stage]");
        if(stage&&stage.dataset.paymentPendingStage!==paymentState.pendingStage){
          paymentState.pendingStage=stage.dataset.paymentPendingStage;
          paymentState.orderQuery.page=1;
          renderOrderContext();
          await loadOrders();
        }
        if (event.target.closest("#paymentOrdersPrevious") && paymentState.orderMeta.pagination.page > 1) { paymentState.orderQuery.page -= 1; await loadOrders(); }
        if (event.target.closest("#paymentOrdersNext") && paymentState.orderMeta.pagination.page < paymentState.orderMeta.pagination.totalPages) { paymentState.orderQuery.page += 1; await loadOrders(); }
        if (event.target.closest("#paymentOrderFiltersClear")) { if (mobileOrderFilters()) { await submitMobileOrderFilters(true); return; } $p("paymentOrderFilters")?.reset(); if ($p("paymentOrderDateError")) $p("paymentOrderDateError").textContent = ""; paymentState.financeMonth="";paymentState.orderQuery=emptyQuery(paymentState.orderQuery.tab);await setOrderTab(paymentState.orderQuery.tab); }
        if (event.target.closest("#paymentSelectPage")) { paymentState.orders.forEach((order) => paymentState.selectedOrderIds.add(order.id)); renderBatchControls(); }
        if (event.target.closest("#paymentSelectAllFiltered")) { paymentState.selectedOrderIds = new Set(paymentState.orderMeta.selection?.ids || []); renderBatchControls(); }
        if (event.target.closest("#paymentClearSelection")) clearOrderSelection();
        if (event.target.closest("#paymentConfirmSelected")) await confirmSelectedExpiringOrders();
        const card = event.target.closest("[data-payment-order-id]");
        const orderToggle=event.target.closest("[data-order-toggle]")||(event.target.closest(".paymentOrderCardNumber")&&card?.querySelector("[data-order-toggle]"));
        if(card&&orderToggle){
          const open=orderToggle.getAttribute("aria-expanded")!=="true",id=card.dataset.paymentOrderId;
          paymentState.openOrders.set(id,open);
          orderToggle.setAttribute("aria-expanded",String(open));card.querySelector('.paymentOrderCardDetails').hidden=!open;
          if(open){
            void loadCardFields(card);
            const panel=card.querySelector('.deliveredAccountPanel');if(panel&&innerWidth>768)panel.open=true;
          }else{
            clearCardFields(card);
            const panel=card.querySelector('.deliveredAccountPanel');if(panel)panel.open=false;
          }return;
        }
        const rrnButton=event.target.closest('[data-copy-epoint-rrn]');
        if(rrnButton){await navigator.clipboard.writeText(rrnButton.dataset.copyEpointRrn);toast('RRN kopyalandı.');return;}
        if (card && event.target.closest("[data-copy-order-id]")) { await navigator.clipboard.writeText(card.dataset.orderCode); toast("Sifariş ID-si kopyalandı."); }
        if (card && event.target.closest("[data-retry-order-fields]")) { await loadCardFields(card,{retry:true});return; }
        const copyFields=event.target.closest('[data-copy-order-fields]');
        const copyTeamField=event.target.closest('[data-copy-team-field]');
        if(card&&copyTeamField&&paymentState.permissions.fields){
          const value=copyTeamField.parentElement.querySelector('[data-order-field-value]');
          await navigator.clipboard.writeText(value.querySelector('strong')?.textContent??value.textContent);
          toast('Müştəri məlumatı kopyalandı.');
          return;
        }
        if(card&&copyFields&&paymentState.permissions.fields){
          const block=copyFields.closest('[data-order-line-fields]');
          const rows=[...block.querySelectorAll('[data-order-field-label]')].filter(label=>!label.parentElement.querySelector('[data-order-field-value]')?.hidden).map(label=>
            label.textContent+': '+(label.parentElement.querySelector('[data-order-field-value] strong')?.textContent??label.parentElement.querySelector('[data-order-field-value]').textContent));
          await navigator.clipboard.writeText(rows.join('\n'));
          toast('Müştəri məlumatları kopyalandı.');
          return;
        }
        if (card && event.target.closest("[data-open-receipt]")) await handleOrderAction(card, "receipt");
        if (card && event.target.closest("[data-order-details]")) await handleOrderAction(card, "details");
        if (card && event.target.closest("[data-order-delivery]")) await handleOrderAction(card, "delivery");
        if (card && event.target.closest("[data-order-procurement-cost]")) await handleOrderAction(card, "procurement-cost");
        const stopTrigger=card&&event.target.closest('[data-plan-stop]');
        if(stopTrigger){
          stopTrigger.disabled=true;
          try{await openPlanStop(card,stopTrigger);}finally{stopTrigger.disabled=false;}
          return;
        }
        if(card&&event.target.closest('[data-order-status-share]')){
          const trigger=event.target.closest('[data-order-status-share]');trigger.disabled=true;
          try{const m=await import('/order-status-share.js?v=order-card-20261203');await m.openStatusShare({id:card.dataset.paymentOrderId,api:paymentApi,trigger});}
          finally{trigger.disabled=false;}
        }
        if(card&&event.target.closest('[data-renewal-complete]')){
          const trigger=event.target.closest('[data-renewal-complete]');if(trigger.disabled)return;
          if(!confirm('Məhz mövcud hesabın / otağın faktiki uzadıldığını təsdiqləyirsiniz? Yeni hesab ayrılmayacaq.'))return;
          trigger.disabled=true;try{await paymentApi('/api/admin/payment-orders/'+card.dataset.paymentOrderId+'/delivery',{method:'POST',body:JSON.stringify({requestId:trigger.dataset.requestId||(trigger.dataset.requestId=crypto.randomUUID()),line:Number(trigger.dataset.renewalComplete||0),quantity:1,completeRenewal:true,renewalApplied:true})});invalidateOrders();await loadOrders();}finally{trigger.disabled=false;}
        }
        if (card && event.target.closest("[data-cancel-fulfillment]")) await handleOrderAction(card, "cancel-fulfillment");
        if (card && event.target.closest('[data-completed-refund]')) {
          const {openCompletedRefund}=await import('/completed-order-refund.js?v=cancel-stock-1');
          await openCompletedRefund(card.dataset.paymentOrderId,{api:paymentApi,returnFocus:event.target.closest('[data-completed-refund]'),updated:async result=>{
            invalidateOrders({historicalFinance:true});await loadOrders({automatic:true});
            const stock=result?.stockReturn;
            const labels={deleted:'silinib',replaced:'əvəzlənib',review:'problemli və ya bloklanıb',expired:'müddəti bitib',synthetic:'sınaq hesabı',paid_renewal:'ödənilmiş yeniləmə var',reserved:'başqa təyinatı var',reassigned:'başqa sifarişə bağlıdır'};
            const skipped=stock?.skipped||[];
            const summary=stock&&(stock.returned||skipped.length)?' · '+stock.returned+' hesab stoka qayıtdı'+(skipped.length?' · '+skipped.length+' qayıtmadı ('+[...new Set(skipped.map(key=>labels[key]||'satışa uyğun deyil'))].join(', ')+')':''):'';
            toast(summary?(result.full?'Sifariş ləğv edildi':'Sifariş qismən ləğv edildi')+summary:'Ləğv və MirPanel balansına qaytarma qeydə alındı.');
          }});
        }
        if (card && event.target.closest("[data-claim-payment]")) {
          if(paymentState.orderActions.has(card.dataset.paymentOrderId))return;
          paymentState.orderActions.add(card.dataset.paymentOrderId);
          try{const b=event.target.closest('[data-claim-payment]');b.dataset.key||=crypto.randomUUID();await paymentApi(`/api/admin/workforce/orders/${card.dataset.paymentOrderId}/claim`,{method:'POST',headers:{'X-Idempotency-Key':b.dataset.key},body:'{}'});await loadOrders();}finally{paymentState.orderActions.delete(card.dataset.paymentOrderId);}
        }
        if (card && event.target.closest("[data-approve-payment]")) await handleOrderAction(card, "approve");
        if (card && event.target.closest("[data-reject-payment]")) await handleOrderAction(card, "reject");
        if (card && event.target.closest("[data-contacted-payment]")) await handleOrderAction(card, "contacted");
        const retry = event.target.closest("[data-retry-payment-email]");
        if (retry) { await paymentApi(`/api/admin/payment-emails/${retry.dataset.retryPaymentEmail}/retry`, { method: "POST", body: "{}" }); toast("Bildiriş yenidən növbəyə alındı."); await loadEmails(); }
      } catch (error) { toast(error.message || "Ödəniş əməliyyatı tamamlanmadı."); }
    });
    document.addEventListener("submit", async (event) => {
      if (event.target.id === "paymentSettingsForm") { event.preventDefault(); try { await paymentApi("/api/admin/payment-settings", { method: "POST", body: JSON.stringify({ notificationEmail: $p("paymentNotificationEmail").value, receiptRetentionDays: Number($p("paymentReceiptRetentionDays").value) }) }); toast("Ödəniş parametrləri saxlanıldı."); } catch (error) { toast(error.message || "Parametrlər saxlanmadı."); } return; }
      if (event.target.id === "paymentOrderFilters") {
        event.preventDefault();
        if (mobileOrderFilters()) { await submitMobileOrderFilters(); return; }
        if (!validateCustomDates(true)) return;
        clearOrderSelection();
        readOrderFilterControls();
        await loadOrders(); return;
      }
      if (event.target.id !== "paymentMethodForm") return;
      event.preventDefault(); try { await saveMethod(event.target); } catch (error) { toast(error.message || "Ödəniş üsulu saxlanmadı."); }
    });
  }

  async function openReviewToken() {
    const token = new URLSearchParams(location.search).get("reviewToken"); if (!token) return;
    document.querySelector('.navBtn[data-view="paymentOrders"]')?.click();
    try {
      const result = await paymentApi("/api/admin/payment-review-token", { method: "POST", body: JSON.stringify({ token }) });
      if (result.order.status === "rejected") { toast("Bu sifariş rədd edilib və əsas siyahılarda göstərilmir."); return; }
      paymentState.orderQuery.search = result.order.order_code || "";
      paymentState.orderQuery.tab = ["approved", "completed"].includes(result.order.status) ? "all" : "pending";
      paymentState.pendingStage="delivery";
      paymentState.orderQuery.page = 1;
      renderOrderContext();
      await loadOrders();
      const card = document.querySelector(`[data-payment-order-id="${CSS.escape(result.order.id)}"]`); card?.classList.add("isHighlighted"); card?.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (error) { toast(error.message || "Yoxlama keçidi etibarsızdır."); }
    finally { history.replaceState({}, "", "/admin.html"); }
  }

  function bootPayments() {
    if(['#decorations','#sekiller-ve-fonlar'].includes(location.hash))void loadBackgrounds();
    bindEvents(); setTimeout(openReviewToken, 400);
    const reportLink=new URLSearchParams(location.search),reportOrder=reportLink.get('paymentOrder'),reportId=reportLink.get('orderId');
    if(/^\d{1,12}$/.test(reportOrder||'')&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reportId||''))setTimeout(async()=>{
      document.querySelector('.navBtn[data-view="paymentOrders"]')?.click();
      paymentState.orderQuery={...emptyQuery('all'),period:'all',search:reportOrder};paymentState.openOrders.set(reportId,true);renderOrderContext();
      try{await loadOrders();document.querySelector('[data-payment-order-id="'+CSS.escape(reportId)+'"]')?.scrollIntoView({block:'center'});}catch(e){toast(e.message||'Sifariş açılmadı.');}
    },400);
    document.addEventListener("toggle",event=>{
      if(!event.target.open)return;
      if(event.target.id==="paymentCurrentMonthDetails")void loadFinanceBreakdown();
      if(event.target.id==="paymentMonthlyArchivePanel"){
        if(paymentState.orderQuery.tab==="all")renderMonthlyReports({prefetch:true});
        else void loadMonthlyReports().catch(()=>{});
      }
    },true);
    const refreshCostReport=()=>{invalidateOrders({historicalFinance:true});if(!$p('paymentOrdersView')?.classList.contains('hidden'))loadOrders({automatic:true}).catch(()=>{});};
    window.addEventListener('storage',e=>{if(e.key==='mirpanel.costs-saved')refreshCostReport();});
    const refreshVisibleOrders=()=>{if(!$p('paymentOrdersView')?.classList.contains('hidden'))void loadOrders({automatic:true});};
    window.addEventListener('focus',refreshVisibleOrders);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshVisibleOrders();});
    const stockDelivered=()=>{refreshOrderCounts().catch(()=>{});if(!$p("paymentOrdersView")?.classList.contains("hidden")&&!orderRequests.size)loadOrders({automatic:true}).catch(()=>{});};
    window.addEventListener('mirpanel:ready-stock-delivered',stockDelivered);
    window.addEventListener('storage',e=>{if(e.key==='mirpanel.ready-stock-delivered')stockDelivered();});
    const timer = setInterval(() => { if (document.visibilityState !== "visible") return; if (!$p("paymentOrdersView")?.classList.contains("hidden")) { if (!orderRequests.size) loadOrders({automatic:true}).catch(() => {}); void refreshOrderCounts().catch(()=>{}); } else if (!$p("paymentReviewsView")?.classList.contains("hidden")) loadEmails().catch(() => {}); else refreshOrderCounts().catch(() => {}); }, 45_000);
    setTimeout(() => refreshOrderCounts().catch(() => {}), 1000);
    window.addEventListener("beforeunload", (event) => { clearInterval(timer); if (paymentState.costDirty.size) { event.preventDefault(); event.returnValue = ""; } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootPayments); else bootPayments();
})();
