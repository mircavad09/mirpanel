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
    orderMeta: { counts: {}, statistics: null, pagination: { page: 1, pageSize: 50, total: 0, totalPages: 1 }, filters: { products: [], plans: [], methods: [] }, appliedFilters: {}, selection: { ids: [], total: 0 } },
    orderRequestSequence: 0
  };
  const $p = (id) => document.getElementById(id);
  const loadedFields = new WeakSet();
  const fieldRequests = new Map();
  const fieldCache = new Map();
  let fieldSession = 0;
  const fieldsObserver = new IntersectionObserver(entries=>{for(const {target,isIntersecting} of entries)if(isIntersecting){fieldsObserver.unobserve(target);void loadCardFields(target);}},{rootMargin:'120px 0px'});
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
  // One picture for every unit, different products first; more than three are counted.
  function artworkMarkup(order,items) {
    const pictures=order.artwork||[],units=items.flatMap((line,index)=>{
      const title=line.title||order.productTitle||'Məhsul',picture=pictures.find(x=>x.title===title)||(pictures.length===items.length?pictures[index]:null);
      return Array.from({length:Math.min(50,Math.max(1,Number(line.quantity)||1))},(_,unit)=>({title,planName:line.planName||order.planName,image:picture?.image||line.image,again:unit>0||items.findIndex(x=>(x.title||order.productTitle||'Məhsul')===title)<index}));
    }).sort((a,b)=>a.again-b.again);
    const shown=units.slice(0,3),more=units.length-shown.length;
    const fallback='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9"/></svg>';
    return `<div class="paymentOrderArtwork" data-pictures="${shown.length}" role="group" aria-label="Sifariş məhsulları">${shown.map(line=>{const label=[line.title,line.planName].filter(Boolean).join(' · '),src=pictureSource(line.image);return `<figure class="paymentOrderArtworkUnit" aria-label="${escp(label)}" title="${escp(label)}"><div class="paymentOrderArtworkFrame">${fallback}${src?`<img src="${escp(src)}" alt="" width="46" height="46" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</div></figure>`;}).join('')}${more>0?`<span class="paymentOrderArtworkMore">+${more}</span>`:''}</div>`;
  }
  const grouped=(list,keyOf)=>{const map=new Map();for(const item of list){const key=keyOf(item);if(map.has(key))map.get(key).push(item);else map.set(key,[item]);}return map;};
  // "Spotify + Netflix": a name for every unit; four and more of the same product are written once with "× 4".
  function productNames(order,items,left) {
    const titleOf=line=>line.title||order.productTitle||'Məhsul',byTitle=grouped(items,titleOf),amount=list=>list.reduce((sum,line)=>sum+Number(line.quantity||1),0);
    const names=[...byTitle].flatMap(([title,list])=>{const n=amount(list),name=`<span class="paymentOrderProductName">${escp(title)}</span>`;return n>=4?[name+` <span class="moTimes">× ${n}</span>`]:Array(n).fill(name);});
    const plans=[...grouped(items.map((line,index)=>({line,index})),({line})=>JSON.stringify([titleOf(line),line.planName||order.planName])).values()].map(group=>{
      const rest=left?group.reduce((sum,{index})=>sum+Math.max(0,Number(left[index])||0),0):0;
      return [group[0].line.planName||order.planName,amount(group.map(x=>x.line))+' ədəd',rest?'qalıb '+rest+' ədəd':''].filter(Boolean).join(' · ');
    });
    return `<div class="moNames"><b>${names.join('<i class="moPlus"> + </i>')}</b><small class="paymentOrderPackage">${plans.map(escp).join(' + ')}</small></div>`;
  }
  // Which account is which: the product, or "1-ci hesab" when the same product was bought twice.
  const accountTitle=(titles,index)=>{
    const same=titles.map((t,i)=>t===titles[index]?i:-1).filter(i=>i>=0),n=same.indexOf(index)+1;
    const number=same.length>1?n+'-'+(n%10===6||n%100===40||n%100===60||n%100===90?'cı':[3,4].includes(n%10)||n%100===0?'cü':[9].includes(n%10)||[10,30].includes(n%100)?'cu':'ci')+' hesab':'';
    return [new Set(titles).size>1?titles[index]:'',number].filter(Boolean).join(' · ');
  };
  const deliveredPanels=()=>import('/delivered-account-panel.js?v=sk-1');
  function mountDeliveredPanels(container){
    if(!container)return;
    void deliveredPanels().then(({mountDeliveredAccountPanel})=>{
      for(const host of container.querySelectorAll('[data-delivered-account-id]')){
        mountDeliveredAccountPanel(host,host.dataset.deliveredAccountId,id=>paymentApi('/api/admin/payment-orders/'+encodeURIComponent(id)+'/delivered-accounts'));
      }
    }).catch(()=>{});
  }
  const azAmount=(value,currency="AZN")=>{
    const [whole,part]=Math.abs(Number(value||0)).toFixed(2).split(".");
    return (Number(value)<0?"-":"")+whole.replace(/\B(?=(\d{3})+$)/g," ")+","+part+" "+(!currency||currency==="AZN"?"₼":currency);
  };
  const countText=value=>value==null||value===""||!Number.isFinite(Number(value))?"—":String(value).replace(/\B(?=(\d{3})+$)/g," ");
  // Year-free Baku time: "Bu gün, 21:17" or "19 dekabr, 02:03".
  const shortWhen=value=>{
    if(!value||!Number.isFinite(Date.parse(value)))return "";
    const text=dateTime(value).replace(" · ",", ");
    return bakuOrderDay(value)===bakuOrderDay(new Date())?"Bu gün, "+text.split(", ")[1]:text;
  };
  const dayWhen=value=>/^\d{4}-\d{2}-\d{2}/.test(value||"")?Number(value.slice(8,10))+" "+azMonths[Number(value.slice(5,7))-1]:"";
  // Elapsed time is painted after rendering, so a passing minute never rebuilds a card.
  function listStatus(text,count=false){const node=$p("paymentOrdersStatus");if(node){node.textContent=text;node.classList.toggle("isCount",count);}}
  function sinceText(at,kind,now=Date.now()){
    const minutes=Math.max(0,Math.floor((now-Date.parse(at))/60000)),hours=Math.floor(minutes/60),days=Math.floor(hours/24);
    if(kind==="answer"&&days>=1)return days+" gündür cavab yoxdur";
    return (days?days+" gündür":hours?hours+" saatdır":minutes+" dəqiqədir")+" gözləyir";
  }
  function paintSince(root=$p("paymentOrdersList")){
    for(const node of root?.querySelectorAll("[data-since]")||[]){
      const late=node.dataset.sinceKind==="answer"&&Date.now()-Date.parse(node.dataset.since)>=86400000;
      const text=sinceText(node.dataset.since,node.dataset.sinceKind);
      if(node.textContent!==text)node.textContent=text;
      node.classList.toggle("moLate",late);
      const pill=node.closest(".moCard")?.querySelector(".statusPill.moWaiting");
      if(pill){pill.classList.toggle("moLate",late);}
    }
  }
  setInterval(()=>{if(document.visibilityState==="visible")paintSince();},60000);

  // The order card writes "Kopyala" beside the value.
  const copyText=(attribute,value,label)=>`<button type="button" class="moCopyText" ${attribute}="${escp(value)}" aria-label="${escp(label)} kopyala"><em>Kopyala</em></button>`;

  // What really came back to the customer: only a recorded refund counts, with its own amount.
  function refundInfo(order){
    const state=order.refundState??order.cancellation?.refundStatus??null,cents=order.refundCents??order.cancellation?.refundCents;
    const paid=order.paymentConfirmed?Math.round(Number(order.amount||0)*100):0;
    const cash=value=>azAmount(value/100,order.currency);
    if(state==="wallet_refunded"&&Number.isSafeInteger(cents)&&cents>0)
      return {paid,cents,amount:cash(cents),where:"Balansa",note:cents>=paid?"balansa qaytarılıb":cash(cents)+" balansa qaytarılıb"};
    if(["manual_required","card_pending"].includes(state)&&order.paymentConfirmed)
      return {paid,cents:0,amount:"Hələ qaytarılmayıb",where:"Karta, əl ilə",note:"əl ilə qaytarılmalıdır"};
    return {paid,cents:0,amount:paid?"Qaytarılmayıb":"0,00 ₼",where:"",note:paid?"qaytarılmayıb":"ödənilməyib"};
  }
  function cancelledBy(order){
    const by=order.archiveInfo?.by;
    return by?.name||({owner:"Admin",admin:"Admin",staff:"İşçi",seller:"Satıcı",employee:"İşçi"})[by?.role]||(order.archiveInfo?.source==="admin"?"Admin":"");
  }

  function orderCard(order) {
    // Team sessions (staff/seller) never render finance; the server strips those fields too.
    const teamView=!!window.MirpanelTeam;
    const finance=order.finance||{},estimatedProfit=finance.profitKind==='estimated',displayProfit=estimatedProfit?finance.estimatedProfitCents:finance.profitCents,cash=v=>Number.isSafeInteger(v)?azAmount(v/100,order.currency):'—';
    const tab = paymentState.orderQuery.tab;
    const idLookup = paymentState.orderMeta.appliedFilters?.exactSearch===true;
    const pending = tab === "pending" && !idLookup;
    const expiring = tab === "expiring" && !idLookup;
    const deliveryQueue = pending && ["delivery","customer"].includes(paymentState.pendingStage);
    const expanded = paymentState.openOrders.get(order.id) ?? true;
    const {fields,manage}=paymentState.permissions;
    const displayStatus = order.status==='renewal_waiting'?order.status:deliveryQueue || order.deliveryPending ? "preparing" : order.status;
    const cancelled = tab==='cancelled'||idLookup&&order.rawStatus==='cancelled';
    const cancelledUnits=order.cancellation?.lines?.reduce((sum,line)=>sum+Number(line.quantity||0),0)||0;
    const items=order.items?.length?order.items:[{title:order.productTitle,planName:order.planName,quantity:order.quantity||1}];
    const units=items.reduce((sum,line)=>sum+Number(line.quantity||1),0);
    const partial=!!cancelledUnits&&!order.cancellation?.full;
    const partialLabel=partial?Math.max(0,units-cancelledUnits)+' aktiv · '+cancelledUnits+' ləğv edildi':'';
    const remaining=order.remainingDelivery;
    const fullyDelivered=displayStatus==='completed'||order.customerStatus==='completed'||remaining?.length>0&&remaining.every(n=>Number(n)===0);
    const partlyDelivered=!!remaining?.length&&!fullyDelivered&&remaining.some((n,i)=>Number(n)<Number(items[i]?.quantity||1));
    const deliveryEnabled=!order.waitingSince&&!fullyDelivered&&(order.paymentConfirmed||['approved','completed'].includes(order.status))&&!['cancelled','rejected','expired'].includes(order.status)&&!order.cancellation&&!order.externalPayment?.hold;
    const reviewing = pending && displayStatus === "reviewing" && !order.paymentConfirmed && order.paymentSource!=='epoint';
    const waiting=!!order.waitingSince&&!cancelled&&!fullyDelivered;
    const method = order.paymentSource==='wallet' ? 'MirPanel balansı' : order.paymentMethodLabel || 'Məlumat yoxdur';
    const methodCard=/[•*]{2,}\s*\d{4}\s*$/u.exec(method)?.[0]||'',methodName=method.slice(0,method.length-methodCard.length).trim()||method;
    const selected = expiring && paymentState.selectedOrderIds.has(order.id);
    const titles=[...new Set(items.map(x=>x.title||order.productTitle).filter(Boolean))].join(' + ')||'Məhsul';
    const detailId = `paymentOrderDetails-${escp(order.id)}`;
    const timeId = `paymentOrderCreatedAt-${escp(order.id)}`;
    const signature=JSON.stringify([order,tab,deliveryQueue,expanded,fields,manage,selected,idLookup,bakuOrderDay(new Date())]);
    let version=orderCardVersions.get(order.id);
    if(version?.signature!==signature){
      orderCardVersions.delete(order.id);
      orderCardVersions.set(order.id,version={signature,id:++cardVersion});
      if(orderCardVersions.size>400)orderCardVersions.delete(orderCardVersions.keys().next().value);
    }

    // Head: number, state, time and one short note.
    const refund=refundInfo(order),who=cancelled?cancelledBy(order):'';
    const status=cancelled?'Ləğv edilib':order.subscriptionEnded||expiring&&order.expiry?.code==='expired'?'Bitib':expiring?order.expiry?.label:
      waiting?'Cavab gözlənilir':order.supplierProgress?.waitingBalance?'Epinby balansı gözlənilir':order.supplierProgress?.processing?'İcra olunur':
      order.paymentSource==='epoint'&&!order.paymentConfirmed?(displayStatus==='rejected'?'Uğursuz':displayStatus==='cancelled'?'Ləğv edilib':'Gözləyir'):
      displayStatus==='cancelled'?'Ləğv edilib':partialLabel||(displayStatus==='preparing'&&deliveryQueue?'Təhvil gözləyir':statusLabel[displayStatus]);
    const statusClass=cancelled?'cancelled':order.subscriptionEnded||expiring&&order.expiry?.code==='expired'?'ended':expiring?order.expiry?.code:waiting?'preparing moWaiting':partial?'partial_cancelled':displayStatus;
    const cancelledAt=order.cancelledAt||order.archiveInfo?.at;
    const [when,whenNote]=cancelled?[shortWhen(cancelledAt)||'Vaxtı yazılmayıb',who?'Ləğv etdi: '+who:order.archiveInfo?.source==='verified-provider-status'?'Ödəniş alınmayıb':'']:
      waiting?['Sifariş: '+shortWhen(order.createdAt),`<span data-since="${escp(order.waitingSince)}" data-since-kind="answer"></span>`]:
      expiring&&order.expiresOn?[(order.expiry?.code==='expired'?'Bitdi: ':'Bitir: ')+dayWhen(order.expiresOn),'']:
      fullyDelivered&&order.completedAt?[shortWhen(order.completedAt),'']:
      [shortWhen(order.createdAt)||'Sifariş vaxtı məlum deyil',displayStatus==='preparing'&&order.createdAt?`<span data-since="${escp(order.createdAt)}" data-since-kind="delivery"></span>`:''];
    const customerName=order.customerName||(order.customerNumber?'#'+order.customerNumber:'Məlumat yoxdur');
    const customer=order.customerId?`<a class="paymentOrderCustomer" data-order-customer href="/admin.html?topupUser=${encodeURIComponent(order.customerId)}#communityUsers" target="_blank" rel="noopener" title="Müştəri profilini yeni tabda aç">${escp(customerName)}</a>`:`<b>${escp(customerName)}</b>`;

    // Money (owner only): four large figures; a cancelled order shows what came back.
    const saleKnown=!order.planStop?.stopped&&finance.saleCents!=null;
    const figure=(label,value,cls='')=>`<div${cls?` class="${cls}"`:''}><small>${escp(label)}</small><b>${escp(value)}</b></div>`;
    const walletFree=order.paymentSource==='wallet'||finance.feeState==='not_applicable';
    const moneyCol=teamView?'':`<div class="moPay">${cancelled?
      figure('Ödənilib',refund.paid?azAmount(refund.paid/100,order.currency):'Alınmayıb','isPaid')+(refund.paid?figure('Qaytarılıb',refund.amount)+(refund.where?figure('Hara',refund.where):''):''):
      figure(order.paymentConfirmed||saleKnown?'Ödənilib':'Məbləğ',saleKnown?cash(finance.saleCents):azAmount(order.amount,order.currency),'isPaid')+
      figure('Maya',cash(finance.costCents))+figure('Komissiya',walletFree?cash(0):cash(finance.feeCents))+
      figure(estimatedProfit?'Təxmini qazanc':displayProfit<0?'Zərər':'Qazanc',cash(displayProfit),displayProfit==null?'':displayProfit<0?'moLoss':'moGain')}</div>`;

    // Left side: pictures and names, under them the accounts, under them the customer.
    const single=items.length===1&&units===1,titleOf=line=>line.title||order.productTitle||'Məhsul';
    const goods=`<div class="moGoods">${artworkMarkup(order,items)}${productNames(order,items,partlyDelivered&&!cancelled?remaining:null)}</div>`;

    // Accounts: what the customer gave and what was delivered, each in its own small box.
    const hasDelivery=cancelled||fullyDelivered||partlyDelivered||order.cancellation||order.deliveryCredentialRecovery,titlesOf=items.map(titleOf);
    const accounts=fields?`<div class="moAccounts">${items.map((line,index)=>{
      const title=[hasDelivery?'Müştərinin verdiyi hesab':'',accountTitle(titlesOf,index)].filter(Boolean).join(' · ');
      return `<section class="moBox moOwn">${title?`<h4>${escp(title)}</h4>`:''}<div class="paymentOrderLineFields" data-order-line-fields="${index}"></div></section>`;}).join('')}
      ${hasDelivery?`<section class="moGiven"><h4>${cancelled?'Əvvəl verilən hesab':'Verilən hesab'}</h4><div class="deliveredAccountHost moAccount" data-delivered-account-id="${escp(order.id)}"></div></section>`:''}</div>`:'';
    const whoRow=`<span>Müştəri ${customer}</span><span>Ödəniş <b class="moMethod">${escp(methodName)}</b></span>`;

    // What must not hide in "Ətraflı": a payment error, why the delivery stands still, what the customer owes us.
    const evidence=order.epointEvidence,external=order.externalPayment;
    const failed=['failed','error','returned','canceled','cancelled'].includes(evidence?.status);
    const externalNote=external?(external.hold?'Ləğv müraciəti — təhvil dayandırılıb, geri ödəniş təsdiqlənməyib':external.issue?external.issue:external.state==='awaiting_stock'?'Ödənilib — stok və təhvil yoxlaması gözlənilir':order.paymentConfirmed?'':displayStatus==='rejected'?'Ödəniş uğursuz olub':displayStatus==='cancelled'?'Ödəniş ləğv edilib':'Gözləyir — bank nəticəsi gözlənilir'):'';
    const renewals=(order.renewals||[order.renewal]).filter(Boolean);
    const renewalState=r=>r.historicalDelivery?'Əvvəl yeni təhvil verilib — yoxlanmalıdır':r.completed||fullyDelivered?'Tamamlanıb':r.sourceMissing?'Əvvəlki abunə tapılmadı — müştəri ilə yoxlayın':r.needsReview?'Bitmə saatı dəqiqləşdirilməlidir':r.due?'İcra vaxtı çatıb':'Ödənilib — vaxtını gözləyir';
    const renewalTitle=r=>items.length>1&&r.title?r.title+': ':'';
    const alerts=[
      failed?['Ödəniş alınmadı'+(evidence.code?' · Kod '+evidence.code:'')+(evidence.message?' · '+evidence.message:''),true]:null,
      externalNote?[externalNote]:null,
      external?.providerStatus==='returned'?['Bank ödənişi qaytarılmış göstərir. Sifarişin ləğvi və qaytarılan dəqiq məbləğ ayrıca təsdiqlənir.',true]:null,
      !teamView&&!cancelled&&!order.paymentConfirmed&&!externalNote&&!failed?['Ödəniş hələ təsdiqlənməyib']:null,
      ...!cancelled&&!fullyDelivered?renewals.filter(r=>!r.completed).map(r=>[renewalTitle(r)+renewalState(r)]):[],
      ...displayStatus==='preparing'&&!waiting?[
        /^\d{4}-\d{2}-\d{2}$/.test(order.renewalSourceDate||'')?'Yenilənib — köhnə abunə '+dayWhen(order.renewalSourceDate)+' bitdi.':'',
        order.renewalQueueReason==='stock_unavailable'?'Stokda yoxdur.':'',
        order.supplierProgress?.reason||'',
        manage?(external?.hold?'':order.supplierProgress?.waitingBalance?'Avtomatik alış balans gözləyir. Başqa mənbədən təhvil üçün “Təhvil et” seçin.':order.deliveryAccess?.reason||''):''
      ].map(text=>[text]):[],
      order.planStop?.stopped?[`Plan dayandırılıb · ${Number(order.planStop.used)}/${Number(order.planStop.months)} ay`]:null
    ].filter(row=>row?.[0]);
    const alertRows=[...new Map(alerts.map(row=>[row[0],row])).values()].map(([text,late])=>`<p class="moText${late?' moLate':''}" role="status">${escp(text)}</p>`).join('');
    const lookupNote=idLookup?`<p class="moText moLookup">Bütün tarixçədə axtarış · Bölmə: ${escp(order.waitingSince&&order.historySection!=='cancelled'?'Müştəridən cavab':({all:'Ümumi',cancelled:'Ləğv edilənlər',returned:'Qaytarılmış',pending:order.paymentConfirmed&&!external?.hold?'Təhvil verilməli':'Gözləyən'})[order.historySection]||'Tarixçə')}</p>`:'';
    const notes=lookupNote+(waiting?'<div class="moRequest" data-order-request></div>':'')+alertRows+(waiting?'<p class="moNote">Müştəri cavab verəndə sifariş özü “Təhvil verilməli” siyahısına keçir.</p>':'');

    // Everything else waits, closed, under "Ətraflı"; the staff module adds who took and delivered the order.
    const reasonText=value=>value&&value!=='Səbəb yazılmayıb'?value:'';
    const cancelReason=(order.archiveInfo?.code!=='reason_not_recorded'?reasonText(order.archiveInfo?.reason):'')||reasonText(order.cancellation?.reason)||'Yazılmayıb';
    const fact=(label,value,copy='')=>value?`<div><span>${escp(label)}</span><b>${escp(value)}${copy?copyText(copy,value,label):''}</b></div>`:'';
    const step=(at,label)=>at&&shortWhen(at)?fact(label,dateTime(at).replace(' · ',', ')):'';
    const facts=[
      cancelled?step(order.createdAt,'Sifariş verilib'):`<div class="moSteps" data-order-steps>${step(order.createdAt,'Sifariş verilib')}${fullyDelivered?step(order.completedAt,'Təhvil verilib'):''}</div>`,
      cancelled?fact('Ləğv edilib',shortWhen(cancelledAt)||'Vaxtı yazılmayıb')+fact('Ləğv edən',who):'',
      cancelled||order.cancellation?fact('Ləğvin səbəbi',cancelReason):'',
      partial?fact('Vəziyyət',partialLabel):'',
      !cancelled&&order.cancellation&&!teamView?fact('Qaytarılıb',refund.cents||order.cancellation.refundStatus!=='wallet_refunded'?refund.amount:'Qaytarılmayıb')+fact('Hara',refund.where):'',
      ...single?[]:items.map((line,index)=>fact([titleOf(line),line.planName||order.planName].filter(Boolean).join(' · '),[Number(line.quantity||1)+' ədəd',!teamView&&line.unitCents!=null?azAmount(line.unitCents*Number(line.quantity||1)/100,order.currency):'',
        !cancelled&&!fullyDelivered&&Number(remaining?.[index])>0?'qalıb '+Number(remaining[index])+' ədəd':''].filter(Boolean).join(' · '))),
      order.paymentConfirmedAtBaku?fact('Ödəniş təsdiqi',String(order.paymentConfirmedAtBaku).replace(/^(\d{2})\.(\d{2})\.\d{4},? /,(_,day,month)=>Number(day)+' '+azMonths[Number(month)-1]+', ')):'',
      fact('RRN',evidence?.rrn,'data-copy-epoint-rrn'),
      fact('Əməliyyat',evidence?.transaction,'data-copy-value'),
      fact('Kart',evidence?.cardMask||methodCard),
      order.customerNumber?fact('Müştəri №','#'+order.customerNumber):'',
      ...renewals.map(r=>(r.sourceOrderCode?fact(renewalTitle(r)+'Köhnə sifariş',String(r.sourceOrderCode),'data-copy-value'):'')+fact(renewalTitle(r)+'Əvvəlki bitmə',dayWhen(r.expiresOn)||'Məlum deyil')),
      waiting?'<div class="moMore" data-order-request-more></div>':'',
      teamView||cancelled?'':
        (order.planStop?.stopped?fact('Tanınan gəlir',cash(finance.saleCents)):'')+
        (order.externalPayment?.feeBasisPoints!=null&&order.paymentConfirmed?fact('Komissiya faizi',String(order.externalPayment.feeBasisPoints/100).replace('.',',')+'%'):'')+
        (walletFree||finance.feeCents!=null?'':fact('Komissiya',finance.feeReason))+fact('Maya',finance.costReason)+(displayProfit==null?fact('Qazanc',finance.profitReason):''),
      '<div class="moMore" data-account-facts></div>'
    ].join('');
    const lines=items.map(line=>orderLineText({...line,title:line.title||order.productTitle,planName:line.planName||order.planName,quantity:line.quantity||1},line.unitCents!=null?line.unitCents*line.quantity/100:order.amount,order.currency));
    const costEvidence=!teamView&&!cancelled&&order.costEvidence?.length?`<div class="moSource"><span>Maya mənbəyi</span><ul aria-label="Alış mayası qeydləri">${order.costEvidence.flatMap(line=>line.costs.map(cost=>`<li>${escp(lines[line.lineIndex]||'Məhsul paketi')} · ${escp(supplierEvidence(cost))}</li>`)).join('')}</ul></div>`:'';

    const active=!['cancelled','rejected','expired'].includes(order.status)&&!order.cancellation?.full;
    const actions=[
      manage&&!waiting&&order.paymentConfirmed&&!fullyDelivered&&!cancelled?renewals.filter(r=>!r.completed&&!r.historicalDelivery&&r.due&&!r.needsReview).map(r=>'<button class="btn primary" type="button" data-renewal-complete="'+r.line+'">Yeniləməni tamamla'+(items.length>1?' · '+escp(r.title||items[r.line]?.title||'Paket'):'')+'</button>').join(''):'',
      manage&&!waiting&&!fullyDelivered&&!cancelled&&displayStatus!=='cancelled'&&(!order.renewal||order.items?.some(x=>!x.renewalKind))?'<button class="btn primary" type="button" data-order-delivery'+(deliveryEnabled?'':' disabled')+'>Təhvil et</button>':'',
      !teamView&&manage&&reviewing?order.workforce?.ownerRole==='employee'?`<button class="btn" type="button" data-review-employee="${escp(order.id)}">Yoxla</button>`:'<button class="btn primary" type="button" data-approve-payment>Ödənişi təsdiqlə</button>':'',
      expiring?'<button class="btn primary" type="button" data-contacted-payment>Əlaqə saxlanıldı</button>':'',
      !teamView&&manage&&!cancelled&&order.paymentConfirmed&&(fullyDelivered||finance.costCents===null)?'<button class="btn paymentOrderCostButton" type="button" data-order-procurement-cost>'+(finance.costCents==null?'Mayanı qeyd et':'Mayanı düzəlt')+'</button>':'',
      manage&&!teamView&&order.planStop?.canUndo?'<button type="button" class="btn" data-plan-stop="undo">Dayandırmanı ləğv et</button>':manage&&!teamView&&order.canStopPlan?'<button type="button" class="btn" data-plan-stop="stop">Planı dayandır</button>':'',
      manage&&fullyDelivered&&!cancelled&&window.MirpanelTeam?.role!=='seller'?'<button class="btn moGold orderStatusShareButton" type="button" data-order-status-share>Status üçün paylaş</button>':'',
      manage&&order.receiptAvailable&&!deliveryQueue?'<button class="btn" type="button" data-open-receipt>Çeki aç</button>':'',
      !teamView&&manage&&reviewing&&order.workforce?.ownerRole!=='employee'?'<button class="btn danger" type="button" data-reject-payment>Rədd et</button>':'',
      (teamView?window.MirpanelTeam?.role==='staff':manage)&&(fullyDelivered||order.deliveryCredentialRecovery||order.cancellation?.mode==='completed_refund')&&(order.paymentConfirmed||['approved','completed'].includes(order.status))&&active?'<button class="btn danger" type="button" data-completed-refund>Ləğv et</button>':
        !teamView&&manage&&deliveryQueue&&!order.deliveryCredentialRecovery&&(order.paymentSource!=='epoint'||order.paymentConfirmed)?'<button class="btn danger" type="button" data-cancel-fulfillment>Ləğv et</button>':''
    ].join('');

    return `<article class="paymentOrderAdminCard moCard moOrder${selected ? " isSelected" : ""}" data-payment-order-id="${escp(order.id)}" data-order-code="${escp(order.orderCode)}" data-order-render-version="${version.id}"${cancelled?' data-order-cancelled':''}${renewals.length?' data-renewal-order':''}>
      <div class="moHead paymentOrderCardHeader">${expiring ? `<label class="paymentOrderSelect"><input type="checkbox" data-expiring-order-select aria-label="${escp(order.orderCode)} sifarişini seç"${selected ? " checked" : ""}></label>` : ""}
        <button class="paymentOrderCardNumber" type="button" data-copy-order-id title="Nömrəni kopyala">№ ${escp(order.orderCode)}</button>
        <div class="paymentOrderCardMeta"><span class="statusPill status-${escp(statusClass)}">${escp(status||"Yoxlanılır")}</span></div>
        <div class="moWhen"><span id="${timeId}">${escp(when)}</span><small data-order-by>${whenNote.startsWith('<span')?whenNote:escp(whenNote)}</small></div>
        <button class="paymentOrderCardToggle" type="button" data-order-toggle aria-label="Sifariş № ${escp(order.orderCode)}" aria-expanded="${expanded}" aria-controls="${detailId}" aria-describedby="${timeId}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
      </div>
      <div class="paymentOrderCardDetails moDetails" id="${detailId}"${expanded?'':' hidden'}>
        ${notes?`<div class="moNotes">${notes}</div>`:''}
        <div class="moBody${moneyCol?'':' noPay'}"><div class="moMain">${goods}${accounts}<div class="moWho">${whoRow}<details class="moInfo"><summary>Ətraflı</summary><div class="moFacts">${facts}</div>${costEvidence}</details></div></div>${moneyCol}<div class="paymentOrderActions moActions">${actions}</div></div>
      </div>
      <p class="moShut">${[titles,customerName,teamView?'':azAmount(order.amount,order.currency)].filter(Boolean).map(escp).join(' · ')}</p>
    </article>`;
  }

  function paintCardFields(card, lines = []) {
    for(const host of card.querySelectorAll('[data-order-line-fields]')){
      const fields=lines.find(x=>x.index===Number(host.dataset.orderLineFields))?.fields||[];
      const filled=fields.filter(f=>typeof f.value==='string'&&f.value.trim());
      // Short names: the first e-mail is "Gmail", the first password "Şifrə"; the login comes first, then everything else.
      const mail=filled.find(f=>/gmail|e[- ]?mail|e[- ]?poçt/iu.test(f.label)),pass=filled.find(f=>f!==mail&&/password|şifrə|sifre|parol/iu.test(f.label));
      const list=[mail,pass,...filled.filter(f=>f!==mail&&f!==pass)].filter(Boolean),label=f=>f===mail?'Gmail':f===pass?'Şifrə':f.label;
      host.innerHTML=list.length?`<div class="moFields">${list.map(f=>`<div class="moField"><span data-order-field-label>${escp(label(f))}</span><span data-order-field-value data-i18n-skip>${escp(f.value)}</span></div>`).join('')}</div><button class="moCopyBox" type="button" data-copy-order-fields aria-label="Hesabı kopyala">${window.MirpanelCopy.icon}<em>Kopyala</em></button>`:'';
    }
    markFilled(card);
  }

  function markFilled(card) {
    for(const own of card.querySelectorAll('.moOwn'))own.classList.toggle('isFilled',!!own.querySelector('.moField,.moFieldNote'));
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
      const box=document.createElement('section');box.className='moFieldNote';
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
        note.textContent=order.fieldError;note.className='moFieldNote';
        retry.type='button';retry.className='btn compact';retry.dataset.retryOrderFields='';
        retry.textContent='Yenidən cəhd et';host.append(note,retry);
      }
    }
    markFilled(card);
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

  // Every number comes from the server. A count that has not arrived keeps the last correct one.
  function updateOrderCounts(counts = paymentState.orderMeta.counts) {
    const known=paymentState.orderCounts??={};
    for(const [key,value] of Object.entries(counts||{}))if(value!=null&&Number.isFinite(Number(value)))known[key]=Number(value);
    paymentState.orderMeta.counts=known;
    for (const [key, id] of Object.entries({ pending: "paymentPendingCount", delivery: "paymentDeliveryCount", waiting: "paymentWaitingCount", today: "paymentTodayCount", all: "paymentAllCount", cancelled: "paymentCancelledCount", expiring: "paymentExpiringCount" })) {
      if ($p(id)) $p(id).textContent = countText(known[key]);
    }
    if($p("paymentPendingTabCount"))$p("paymentPendingTabCount").textContent=countText(known.delivery);
    const nav = document.querySelector('.navBtn[data-view="paymentOrders"]');
    if (nav) {
      const pending = Number(known.delivery ?? 0);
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
    return azAmount(report.cost);
  }

  function reportProfitLabel(report) {
    return report.missingCostCount ? "Maya dəqiqləşdirilməlidir" : azAmount(report.profit);
  }

  const costNote=report=>report.missingCostCount?"məlum hissə":report.estimatedCostCount?"təxmini":"";

  // Six figures: profit first and large, then what it is made of.
  function reportPrimaryMarkup(report) {
    const loss=!report.missingCostCount&&Number(report.profit)<0,today=paymentState.orderQuery.tab==="today";
    const title=today&&paymentState.orderQuery.period==="today"?(loss?"Bu gün zərər":"Bu gün mənfəət"):loss?"Xalis zərər":"Xalis mənfəət";
    const cell=(name,value,{note="",cls=""}={})=>`<div class="paymentMonthlyMetric${cls?" "+cls:""}"><small>${name}</small><strong>${escp(value)}</strong>${note?`<em>${escp(note)}</em>`:""}</div>`;
    return cell(title,report.missingCostCount?reportProfitLabel(report):azAmount(Math.abs(Number(report.profit||0))),{cls:"moMain"+(loss?" moLoss":"")+(report.missingCostCount?" moUnknown":""),note:!report.missingCostCount&&report.estimatedCostCount?"təxmini":""})
      +cell("Satış",azAmount(report.revenue))+cell("Sifariş",countText(report.completedCount||0))
      +cell("Maya",reportCostLabel(report),{note:Number(report.cost)?costNote(report):""})
      +cell("Komissiya",azAmount(report.paymentFee||0))+cell("Qaytarılan",azAmount(report.refund||0));
  }

  const pictureSource=image=>{try{const u=new URL(image||'','https://mirpanel.com/');return image&&u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
  const openReportProducts=new Set();
  function reportBreakdownMarkup(report) {
    const products = report?.products || [], plans = report?.plans || [];
    const same=(a,b)=>String(a.productId??'')===String(b.productId??'')&&String(a.title)===String(b.productTitle);
    const figures=item=>`<td data-label="Sayı">${countText(item.count)}</td><td data-label="Satış">${escp(azAmount(item.revenue))}</td><td data-label="Maya">${escp(reportCostLabel(item))}</td><td data-label="Komissiya">${escp(azAmount(item.paymentFee||0))}</td><td data-label="Qaytarılan">${escp(azAmount(item.refund||0))}</td><td data-label="Mənfəət" class="${item.missingCostCount?'':Number(item.profit)<0?'moLoss':'moGain'}">${escp(reportProfitLabel(item))}</td>`;
    const brief=item=>`<small class="moBrief">${countText(item.count)} satış · ${escp(azAmount(item.revenue))}</small>`;
    const chevron='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    const rows=products.map(item=>{
      const key=JSON.stringify([item.productId??'',item.title]),own=plans.filter(plan=>same(item,plan)),open=openReportProducts.has(key),src=pictureSource(item.image);
      return `<tbody data-report-product="${escp(key)}"${open?' class="isOpen"':''}><tr class="moProduct"><th scope="row"><button type="button" data-report-toggle aria-expanded="${open}"><span class="moThumb" aria-hidden="true">${escp(String(item.title||'?').trim().charAt(0))}${src?`<img src="${escp(src)}" alt="" width="40" height="23" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</span><span><b>${escp(item.title)}</b>${brief(item)}</span></button></th>${figures(item)}<td class="moArrow" aria-hidden="true">${chevron}</td></tr>
        ${own.map(plan=>`<tr class="moPlan"${open?'':' hidden'}><th scope="row">${escp(plan.planName||'—')}${brief(plan)}</th>${figures(plan)}<td class="moArrow"></td></tr>`).join('')}</tbody>`;
    }).join('');
    // The same method may be stored with an empty card number; it is shown once, by name.
    const methods=new Map();
    for(const item of report?.paymentMethods||[]){
      const label=String(item.label||'Ödəniş üsulu').replace(/\s*[•*]+\s*0{4}\b/g,'').trim()||'Ödəniş üsulu';
      const old=methods.get(label)||{label,count:0,cents:0};
      old.count+=Number(item.count||0);old.cents+=Math.round(Number(item.revenue||0)*100);methods.set(label,old);
    }
    const list=[...methods.values()].sort((a,b)=>b.cents-a.cents),top=Math.max(1,...list.map(item=>item.cents));
    const empty='<p class="moText">Bu dövrdə tamamlanmış sifariş yoxdur.</p>';
    return `<section class="moPanel"><h3>Məhsullar</h3>${products.length?`<table class="moTable" data-mobile-table="native"><thead><tr><th scope="col">Məhsul</th><th scope="col">Sayı</th><th scope="col">Satış</th><th scope="col">Maya</th><th scope="col">Komissiya</th><th scope="col">Qaytarılan</th><th scope="col">Mənfəət</th><th aria-hidden="true"></th></tr></thead>${rows}</table>`:empty}</section>
      <section class="moPanel moMethods"><h3>Ödəniş üsulları</h3>${list.length?`<ul>${list.map(item=>`<li><span>${escp(item.label)}</span><i aria-hidden="true"><b style="width:${Math.max(0,Math.round(item.cents/top*100))}%"></b></i><small>${countText(item.count)} satış</small><strong>${escp(azAmount(item.cents/100))}</strong></li>`).join('')}</ul>`:empty}</section>`;
  }

  function archiveRange(monthStart, today=bakuOrderDay(new Date())) {
    const monthEnd = nextMonthLastDay(monthStart);
    return {dateFrom:monthStart,dateTo:monthEnd < today ? monthEnd : today};
  }
  const currentMonth=()=>bakuOrderDay(new Date()).slice(0,7)+"-01";
  const monthOfQuery=({tab,period,dateFrom,dateTo})=>tab==="all"&&period==="custom"&&dateFrom?.endsWith("-01")&&dateTo===archiveRange(dateFrom).dateTo?dateFrom:"";

  // The chosen month drives the figures, the products, the payment methods and the order list together.
  function useMonth(month){
    paymentState.financeMonth=month;
    Object.assign(paymentState.orderQuery,{period:"custom",...archiveRange(month),page:1});
  }

  function renderMonthlyReports() {
    const host=$p("paymentMonthChips");
    if(!host)return;
    const {tab}=paymentState.orderQuery;
    host.hidden=tab!=="all";
    if(tab!=="all")return;
    const now=currentMonth(),months=[];
    for(let n=2026*12+7;n<=Number(now.slice(0,4))*12+Number(now.slice(5,7))-1;n++)
      months.unshift(Math.floor(n/12)+"-"+String(n%12+1).padStart(2,"0")+"-01");
    const active=paymentState.financeMonth||(paymentState.orderQuery.period==="all"?now:"");
    const markup=months.map(month=>{
      // The year appears only for another year, so two Decembers are never confused.
      const name=monthLabel(month).split(" ")[0]+(month.slice(0,4)===now.slice(0,4)?"":" "+month.slice(0,4));
      return `<button type="button" class="moChip" data-report-month="${month}" aria-pressed="${month===active}">${name}${month===now?" · bu günədək":""}</button>`;
    }).join("");
    if(host.innerHTML!==markup){
      const left=host.scrollLeft;host.innerHTML=markup;host.scrollLeft=left;
    }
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
    Object.assign(paymentState.orderQuery, {
      search: $p("paymentOrderSearch")?.value.trim() || "", productId: $p("paymentOrderProduct")?.value || "",
      durationMonths: $p("paymentOrderPlan")?.value || "", methodId: $p("paymentOrderMethod")?.value || "",
      period: $p("paymentOrderPeriod")?.value || "all", dateFrom: $p("paymentOrderDateFrom")?.value || "",
      dateTo: $p("paymentOrderDateTo")?.value || "", sort: $p("paymentOrderSort")?.value || "newest", page: 1
    });
    if(paymentState.orderQuery.tab==="all")paymentState.financeMonth=$p("paymentMonthlyReports")?monthOfQuery(paymentState.orderQuery):"";
  }

  function renderOrderContext() {
    const tab = paymentState.orderQuery.tab;
    document.querySelectorAll("[data-renewal-stage]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.renewalStage===paymentState.renewalStage)));
    $p("paymentRenewalStages")?.toggleAttribute("hidden",tab!=="renewals");
    $p("paymentPendingStages")?.toggleAttribute("hidden",tab!=="pending");
    document.querySelectorAll("[data-payment-pending-stage]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.paymentPendingStage===paymentState.pendingStage)));
    $p("paymentMonthlyReports")?.toggleAttribute("hidden", !!paymentState.orderQuery.search || paymentState.orderMeta.appliedFilters?.exactSearch===true || !["today", "all"].includes(tab));
    const renewing=showsRenewals();
    $p("paymentFilterToggle")?.toggleAttribute("hidden",tab==="renewals");
    if(tab==="renewals")setFilterPanel(false);
    $p("paymentOrdersPager")?.toggleAttribute("hidden",renewing);
    $p("paymentOrdersList")?.toggleAttribute("hidden",renewing);
    renderExpiringViews();
    renderMonthlyReports();
    // The open section stays in sight when the row scrolls sideways.
    const tabs=document.querySelector('#paymentOrdersView .paymentOrderTabs'),open=tabs?.querySelector(`[data-payment-order-tab="${tab}"]`);
    if(open&&tabs.scrollWidth>tabs.clientWidth&&(open.offsetLeft-tabs.offsetLeft<tabs.scrollLeft||open.offsetLeft-tabs.offsetLeft+open.offsetWidth>tabs.scrollLeft+tabs.clientWidth))tabs.scrollLeft=open.offsetLeft-tabs.offsetLeft-24;
    document.querySelectorAll("[data-payment-order-tab]").forEach((button) => {
      const active = button.dataset.paymentOrderTab === tab;
      button.classList.toggle("active", active); button.setAttribute("aria-selected", String(active));
    });
    syncOrderFilterControls();
    paintFilterButton();
  }

  // One list and one pager at a time: the renewal rows replace the order list, never stack above it.
  function showsRenewals(){
    const {tab,search}=paymentState.orderQuery;
    return !search&&(tab==="renewals"||tab==="expiring"&&(window.MirpanelTeam?.role==='staff'||paymentState.expiringView!=='orders'));
  }
  function renderExpiringViews(){
    const host=$p("paymentExpiringViews");if(!host)return;
    const {tab,search}=paymentState.orderQuery;
    host.hidden=tab!=="expiring"||!!search;
    if(host.hidden)return;
    const staff=window.MirpanelTeam?.role==='staff';
    if(staff&&paymentState.expiringView==='orders')paymentState.expiringView='unrenewed';
    host.innerHTML=Object.entries({...(staff?{}:{orders:'Bitənlər'}),unrenewed:'Yenilənməyənlər',renewed:'Yenilənənlər',delivery:'Ödənilib — təhvil gözlənilir'})
      .map(([key,label])=>`<button type="button" class="moChip" data-expiring-view="${key}" aria-pressed="${key===paymentState.expiringView}">${label}</button>`).join('');
  }
  function setFilterPanel(open){
    const panel=$p("paymentFilterPanel"),button=$p("paymentFilterToggle");
    if(panel)panel.hidden=!open;
    button?.setAttribute("aria-expanded",String(open));
  }
  // The button itself tells how many filters are chosen.
  function paintFilterButton(){
    const button=$p("paymentFilterToggle");if(!button)return;
    const q=paymentState.orderQuery;
    const n=[q.productId,q.durationMonths,q.methodId,q.sort!=="newest",
      q.period!==(q.tab==="today"?"today":"all")&&!(q.tab==="all"&&paymentState.financeMonth)].filter(Boolean).length;
    button.classList.toggle("isActive",n>0);
    const badge=button.querySelector("b");badge.hidden=!n;badge.textContent=n||"";
    button.setAttribute("aria-label",n?`Filtr, ${n} seçim`:"Filtr");
  }

  function clearOrderSelection() {
    paymentState.selectedOrderIds.clear();
    renderBatchControls();
  }

  function renderBatchControls() {
    const expiring = paymentState.orderQuery.tab === "expiring" && !showsRenewals() && !paymentState.orderMeta.appliedFilters?.exactSearch;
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
    if(paymentState.orderQuery.tab==="all")paymentState.allOrderQuery={...paymentState.orderQuery,financeMonth:paymentState.financeMonth};
    if(safeTab==="all"&&paymentState.allOrderQuery){
      const {financeMonth,...query}=paymentState.allOrderQuery;
      paymentState.orderQuery=query;paymentState.financeMonth=financeMonth;
    }else paymentState.orderQuery=freshQuery(safeTab);
    if(safeTab==="expiring")paymentState.expiringView=window.MirpanelTeam?.role==='staff'?'unrenewed':'orders';
    paymentState.orderMeta.appliedFilters={};
    if($p("paymentOrderSearch"))$p("paymentOrderSearch").value=paymentState.orderQuery.search;
    if($p("paymentOrderSort"))$p("paymentOrderSort").value=paymentState.orderQuery.sort;
    setFilterPanel(false);
    clearOrderSelection();
    renderOrderContext();
    await loadOrders();
  }

  // "Ümumi" opens on the current month, where the report exists; staff keep the whole history.
  function freshQuery(tab){
    paymentState.orderQuery=emptyQuery(tab);paymentState.financeMonth="";
    if(tab==="all"&&$p("paymentMonthlyReports"))useMonth(currentMonth());
    return paymentState.orderQuery;
  }

  async function submitMobileOrderFilters(clear = false) {
    if (!clear && !validateCustomDates(true)) return;
    if (clear) {
      $p("paymentOrderFilters")?.reset();
      freshQuery(paymentState.orderQuery.tab);
      renderOrderContext();
    } else readOrderFilterControls();
    clearOrderSelection();
    validateCustomDates(false);
    setFilterPanel(false);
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
    for (const key of ["preserveFilters","listOnly","includeCustomer","page","pageSize","sort","anchorId","anchorIndex"]) query.delete(key);
    query.set("reportOnly","true");
    if(query.get("tab")!=="all")query.set("summaryOnly","true");
    else {
      for(const [name,value] of [...query])if(!value)query.delete(name);
      query.sort();
    }
    return query;
  }

  const financeReports=new Map();
  const financeRequests=new Map();
  let allFinanceView=null;

  const REPORT_WAIT=45000;
  function requestFinanceReport(query,key=query.toString()) {
    if(financeRequests.has(key))return financeRequests.get(key);
    const revision=orderRevision;
    let timer;
    const late=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Hesabat vaxtında gəlmədi.")),REPORT_WAIT);});
    const request=Promise.race([paymentApi("/api/admin/payment-orders?"+query),late]).then(result=>{
      if(!result.statistics||!result.reportScope)throw Error("Hesabat alınmadı");
      if(revision===orderRevision){
        financeReports.delete(key);
        financeReports.set(key,result);
        if(financeReports.size>24)financeReports.delete(financeReports.keys().next().value);
      }
      return result;
    }).finally(()=>{clearTimeout(timer);if(financeRequests.get(key)===request)financeRequests.delete(key);});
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
  }

  // The last answer stays on screen while a new one is read, for closed months too:
  // a refund made later must reach the month it belongs to.
  async function refreshAllFinance(view){
    try{
      await requestFinanceReport(view.query,view.key);
      if(view!==allFinanceView)return;
      paymentState.reportError=false;
    }catch(error){
      if(view!==allFinanceView)return;
      if(error.status===403){financeReports.clear();financeRequests.clear();}
      paymentState.reportError=true;
    }
    showAllFinance(view);
  }

  function renderFinanceTotals() {
    renderStatistics();
    for (const group of $p("paymentOrdersList")?.querySelectorAll("[data-finance-day]") || []) {
      group.textContent = dayFinanceLabel(group.dataset.financeDay, Number(group.dataset.visibleCount));
    }
  }

  function renderCostReview(stats,open) {
    const rows=paymentState.orderMeta.costReview||[];
    if(!rows.length&&!stats.estimatedCostCount)return "";
    const heading=stats.estimatedCostCount
      ? `Cari maya ilə təxmini hesablanıb · ${Number(stats.estimatedCostCount)} sifariş · ${azAmount(stats.estimatedCost)}`
      : "Maya məlum deyil · sifarişlər";
    return `<details class="moCostReview" data-cost-review${open?" open":""}><summary style="cursor:pointer">${heading}</summary>
      <ul>${rows.map(row=>`<li>№ ${escp(row.orderCode)} · ${escp(row.product)} · ${escp(row.plan)} · ${Number(row.quantity)} ədəd · ${
        row.cost==null?"Maya məlum deyil":azAmount(row.cost)+(row.estimated?" · Təxmini":"")}</li>`).join("")}</ul></details>`;
  }

  function renderStatistics() {
    const host = $p("paymentCurrentMonthReport"), breakdown = $p("paymentCurrentMonthBreakdown"), notes=$p("paymentReportNotes");
    if (!host) return;
    const all=paymentState.orderQuery.tab==="all";
    const clear=()=>{breakdown?.replaceChildren();notes?.replaceChildren();};
    if (!["today", "all"].includes(paymentState.orderQuery.tab)) { host.replaceChildren(); clear(); return; }
    const retry='<button type="button" class="btn compact" data-retry-finance-report>Yenidən yoxla</button>';
    const stats = paymentState.orderMeta.statistics;
    host.classList.toggle("isBusy",!stats);
    if(!stats){
      host.innerHTML=paymentState.reportError?`<div class="moReportState" role="alert">Hesabat alınmadı. ${retry}</div>`:'<div class="moReportState" role="status">Hesabat yüklənir…</div>';
      clear();return;
    }
    const reviewOpen=!!notes?.querySelector("[data-cost-review]")?.open;
    host.innerHTML = reportPrimaryMarkup({ ...stats, completedCount: stats.count });
    if(notes)notes.innerHTML=(paymentState.reportError?`<div class="moReportState" role="alert">Hesabat yenilənmədi, son nəticə göstərilir. ${retry}</div>`:"")
      +(stats.missingCostCount?`<details class="moCostReview"><summary>Maya dəqiqləşdirilməlidir · ${Number(stats.missingCostCount)} sifariş</summary>${paymentState.orderMeta.missingCosts?.length?`<ul>${paymentState.orderMeta.missingCosts.map(row=>`<li>№ ${escp(row.orderCode)} — ${escp(row.reasons.join(' ')||'Sifarişin başqa paketinin maya qeydi yoxdur.')}</li>`).join('')}</ul>`:''}</details>`:"")
      +(all?renderCostReview(stats,reviewOpen):"");
    if(breakdown){
      const markup=all?reportBreakdownMarkup(stats):"";
      if(breakdown.dataset.markup!==markup){
        breakdown.innerHTML=markup;breakdown.dataset.markup=markup;
        for(const img of breakdown.querySelectorAll('.moThumb img'))img.addEventListener('error',()=>img.remove(),{once:true});
      }
    }
  }

  function bakuOrderDay(value) {
    if (!value) return "";
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value)).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function dayFinanceLabel(day,visibleCount) {
    if (window.MirpanelTeam) return visibleCount + " sifariş";
    const stats = paymentState.orderMeta.statistics;
    const stat = stats?.days?.find(item=>String(item.date)===day);
    const count = countText(stat?.count ?? visibleCount) + " sifariş";
    if (paymentState.reportError && !stats) return count + " · Hesabat alınmadı";
    if (!stats) return count + (allFinanceView?" · Yüklənir…":"");
    if (!stat) return count;
    return count + " · satış " + azAmount(stat.revenue) + " · mənfəət " + reportProfitLabel(stat) + (stat.estimatedCostCount&&!stat.missingCostCount?" (təxmini)":"");
  }

  function completedOrderGroups() {
    const groups = new Map();
    for (const order of paymentState.orders) {
      const day = bakuOrderDay(order.completedAt);
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(order);
    }
    return [...groups].map(([day, orders]) => {
      if(paymentState.orderQuery.tab==='today'&&groups.size===1&&day===bakuOrderDay(new Date()))return `<div class="paymentOrderDayList" data-live-group="day-${escp(day)}">${orders.map(orderCard).join("")}</div>`;
      const label = fullDateLabel(day).replace(" "+bakuOrderDay(new Date()).slice(0,4),"");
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
      paintSince(list);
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
    if ($p("paymentOrdersPageInfo")) $p("paymentOrdersPageInfo").textContent = `Səhifə ${pagination.page} / ${pagination.totalPages} · ${countText(pagination.total)} sifariş`;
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
    paymentState.countsAt=0;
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
    if($p('scheduledRenewals'))$p('scheduledRenewals').hidden=!showsRenewals();
    if(showsRenewals()){
      ++paymentState.orderRequestSequence;allFinanceView=null;
      renderOrderContext();renderBatchControls();
      listStatus('');
      if(!automatic)queueMicrotask(()=>void refreshOrderCounts().catch(()=>{}));
      return renderScheduledRenewals().catch(()=>{});
    }
    // A month keeps its own dates; "bu günədək" moves with the day.
    if(paymentState.orderQuery.tab==="all"&&paymentState.financeMonth)Object.assign(paymentState.orderQuery,{period:"custom",...archiveRange(paymentState.financeMonth)});
    const status = $p("paymentOrdersStatus"); const list = $p("paymentOrdersList");
    const requestSequence = ++paymentState.orderRequestSequence;
    // A search looks through the whole history, not only the chosen month.
    const wide=paymentState.orderQuery.search&&paymentState.financeMonth&&paymentState.orderQuery.tab==="all"?{period:"all",dateFrom:"",dateTo:""}:{};
    const query = new URLSearchParams(Object.entries({...paymentState.orderQuery,...wide}).filter(([, value]) => value !== ""));
    if(paymentState.orderQuery.tab==='renewals')query.set('renewalStage',paymentState.renewalStage);
    if(paymentState.orderQuery.tab==="pending")query.set("pendingStage",paymentState.pendingStage);
    else query.set("includeCustomer","true");
    query.set("listOnly","true");
    const key = query.toString();
    const revision = orderRevision;
    const cached = orderPages.get(key);
    const pageChanged = visibleOrderPage !== key;
    const reportQuery=financeQuery(query);
    const isAll=query.get("tab")==="all",hasReport=["today","all"].includes(query.get("tab"));
    const view=hasReport&&$p("paymentMonthlyReports")&&!query.get("search")
      ? {key:reportQuery.toString()+(isAll?"":"&day="+bakuOrderDay(new Date())),query:reportQuery} : null;
    allFinanceView=view;
    paymentState.reportError=false;
    renderMonthlyReports();
    if(view){
      showAllFinance(view);
      // Asked together with the list, never after it.
      void refreshAllFinance(view);
    }else{
      paymentState.orderMeta.statistics=null;
      paymentState.orderMeta.financeFilters=null;
      paymentState.orderMeta.reportScope=null;
      renderStatistics();
    }
    const apply = (result, background) => {
      if(result.permissions?.fields)for(const order of result.orders||[]){
        if(Array.isArray(order.fieldLines))fieldCache.set(order.id,{...fieldCache.get(order.id),lines:order.fieldLines});
      }
      if(!Array.isArray(result.orders)||!result.statistics||!result.pagination)throw Error("Hesabat cavabı natamamdır. Yenidən cəhd edin.");
      if(query.get('tab')==='pending'&&background&&visibleOrderPage===key){
        const previous=new Set(paymentState.orders.map(order=>order.id));
        if(result.orders.some(order=>!previous.has(order.id)))void window.MirpanelTeamPreferences?.sound?.('order');
      }
      paymentState.orders = result.orders;
      paymentState.permissions = result.permissions || {};
      paymentState.orderMeta = { counts: {...paymentState.orderCounts,...result.counts}, statistics: null, missingCosts:result.missingCosts||[],reportScope:result.reportScope,pagination: result.pagination || {}, filters: result.filters || {}, appliedFilters: result.appliedFilters || {}, selection: result.selection || { ids: [], total: 0 } };
      if(allFinanceView&&!result.appliedFilters?.exactSearch){
        const scope=financeReports.get(allFinanceView.key);
        Object.assign(paymentState.orderMeta,{statistics:scope?.statistics||null,missingCosts:scope?.missingCosts||[],costReview:scope?.costReview||[],reportScope:scope?.reportScope,financeFilters:scope?.appliedFilters||Object.fromEntries(allFinanceView.query)});
      }
      renderOrders(background);
      visibleOrderPage = key;
      list?.setAttribute("data-order-page", key);
      if(list)list.inert=false;
      listStatus(`${result.appliedFilters?.exactSearch?'Bütün tarixçə üzrə axtarış · ':''}${countText(paymentState.orderMeta.pagination.total || 0)} nəticə`,true);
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
        listStatus("");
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
      listStatus(`${result.appliedFilters?.exactSearch?'Bütün tarixçə üzrə axtarış · ':''}${countText(paymentState.orderMeta.pagination.total || 0)} nəticə`,true);
    } catch (error) {
      if (requestSequence !== paymentState.orderRequestSequence || revision !== orderRevision) return;
      listStatus(error.message||'Sifarişlər yüklənmədi.');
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

  let renewalRange='all',renewalPage=1,renewalRequest=0,renewalKey='';
  const closedRenewals=new Set();
  const renewalCards=()=>import('/community-assets/renewal-card.js?v=sk-1');
  const renewalReadPath=()=>window.MirpanelTeam?'/api/team/order-renewals':'/api/admin/community/renewals';
  // The same card, one row of choices and one pager for the renewals tab and the "Bitənlər" sub-views.
  async function renderScheduledRenewals(){
    let host=$p('scheduledRenewals');
    if(!host){host=document.createElement('section');host.id='scheduledRenewals';host.className='moRenewals';$p('paymentOrdersList')?.before(host);}
    const tab=paymentState.orderQuery.tab;
    host.hidden=!showsRenewals();if(host.hidden)return;
    const filter=tab==='renewals'?'waiting':paymentState.expiringView;
    if(renewalKey!==tab+filter){if(renewalKey){renewalPage=1;renewalRange='all';}renewalKey=tab+filter;host.replaceChildren(Object.assign(document.createElement('p'),{className:'emptyState',textContent:'Yüklənir…'}));}
    const request=++renewalRequest,stale=()=>request!==renewalRequest||paymentState.orderQuery.tab!==tab||!showsRenewals();
    try{
      const data=await paymentApi(renewalReadPath()+'?'+new URLSearchParams({filter,range:renewalRange,page:renewalPage}));if(stale())return;
      const {renewalOrderCard,ensureRenewalCardStyle}=await renewalCards();
      if(stale())return;
      ensureRenewalCardStyle();
      const count=$p('paymentRenewalCount');if(count&&data.counts?.paid!=null)count.textContent=countText(data.counts.paid);
      const labels={all:'Hamısı',week:'Bu həftə',tomorrow:'Sabah'};
      const chips=filter==='waiting'?`<div class="moChips" role="group" aria-label="Bitmə vaxtı">${Object.entries(labels).map(([key,label])=>`<button type="button" class="moChip" data-renewal-range="${key}" aria-pressed="${key===renewalRange}">${label} · ${countText(data.counts?.[key]??0)}</button>`).join('')}</div>`:'';
      const rowKey=row=>String(row.id||row.orderId||row.orderCode||row.sourceOrderCode||'');
      const markup=chips+`<div class="renewalRows paymentOrdersAdminList">${data.rows.map(row=>renewalOrderCard(row,Date.now(),{open:!closedRenewals.has(rowKey(row)),key:rowKey(row)})).join('')||'<div class="emptyState">Bu seçimdə qeyd yoxdur.</div>'}</div>
        <nav class="paymentOrderPagination" aria-label="Yenilənmə səhifələri"><button class="btn" type="button" data-renewal-prev ${data.page<=1?'disabled':''}>Əvvəlki</button><span>Səhifə ${data.page} / ${data.pages}</span><button class="btn" type="button" data-renewal-next ${data.page>=data.pages?'disabled':''}>Növbəti</button></nav>
        ${window.MirpanelTeam?'':`<details class="moPolicies"><summary>Məhsul və paket üzrə yenilənmə qaydaları</summary>${data.policies.map((p,i)=>`<label class="renewalPolicy"><span>${escp(p.title)} — ${escp(p.plan)}</span><select data-renewal-policy="${i}">${Object.entries({new_account:'Stokdan yeni hesab təqdim et',extend_existing:'Mövcud hesabın müddətini uzat',operator:'Operator tərəfindən yenilə',disabled:'Yenilənmə bağlıdır'}).map(([v,t])=>`<option value="${v}"${v===p.method?' selected':''}>${t}</option>`).join('')}</select></label>`).join('')}</details>`}<p role="status" data-renewal-error></p>`;
      const policies=host.querySelector('.moPolicies')?.open;
      host.innerHTML=markup;
      if(policies)host.querySelector('.moPolicies').open=true;
      for(const img of host.querySelectorAll('.paymentOrderArtwork img'))img.addEventListener('error',()=>img.remove(),{once:true});
      mountDeliveredPanels(host);
      const redraw=()=>void renderScheduledRenewals();
      host.querySelectorAll('[data-renewal-toggle]').forEach(button=>button.onclick=()=>{
        const card=button.closest('.renewalCard'),open=button.getAttribute('aria-expanded')!=='true',key=card.dataset.renewalKey;
        button.setAttribute('aria-expanded',String(open));card.querySelector('.moDetails').hidden=!open;
        open?closedRenewals.delete(key):closedRenewals.add(key);
        const panel=card.querySelector('.deliveredAccountPanel');if(panel)panel.open=open;
      });
      host.querySelectorAll('[data-renewal-range]').forEach(button=>button.onclick=()=>{renewalRange=button.dataset.renewalRange;renewalPage=1;redraw();});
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
      host.querySelector('[data-renewal-prev]').onclick=()=>{renewalPage--;redraw();};host.querySelector('[data-renewal-next]').onclick=()=>{renewalPage++;redraw();};
      host.querySelectorAll('[data-renewal-policy]').forEach(select=>select.onchange=async()=>{select.disabled=true;const p=data.policies[Number(select.dataset.renewalPolicy)];try{await paymentApi('/api/admin/community/renewals',{method:'POST',body:JSON.stringify({action:'policy',productId:p.productId,planIndex:p.planIndex,method:select.value})});}catch(e){host.querySelector('[data-renewal-error]').textContent=e.message;}finally{select.disabled=false;}});
    }catch(e){if(request===renewalRequest){host.replaceChildren();const text=document.createElement('p');text.textContent=e.message||'Yenilənmələr yüklənmədi.';const retry=document.createElement('button');retry.type='button';retry.className='btn';retry.textContent='Yenidən cəhd et';retry.onclick=()=>void renderScheduledRenewals();host.append(text,retry);}}
  }

  async function loadEmails() { const result = await paymentApi("/api/admin/payment-emails"); paymentState.emails = result.emails || []; renderEmails(); }
  async function refreshOrderCounts(force=false) {
    if(window.MirpanelTeam?.role==='seller')return;
    if (orderCountRequest || (!force&&Date.now()-(paymentState.countsAt||0)<45000)) return orderCountRequest;
    const revision = orderRevision;
    void paymentApi(renewalReadPath()+'?countOnly=true').then(({counts})=>{
      const node=$p('paymentRenewalCount');if(node&&revision===orderRevision&&counts?.paid!=null)node.textContent=countText(counts.paid);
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

  async function paymentActionDialog({ title, message, confirmText = "Təsdiqlə", danger = false }) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog"); dialog.className = "paymentActionDialog";
      dialog.innerHTML = `<form method="dialog" class="paymentActionDialogCard"><div class="sectionHead"><div><h3>${escp(title)}</h3><p>${escp(message)}</p></div><button class="btn" type="button" data-payment-dialog-close aria-label="Bağla">×</button></div><div class="paymentOrderActions"><button class="btn" type="button" data-payment-dialog-close>Ləğv et</button><button class="btn ${danger ? "danger" : "primary"}" type="submit">${escp(confirmText)}</button></div></form>`;
      document.body.appendChild(dialog);
      const finish = (result) => { dialog.close(); dialog.remove(); resolve(result); };
      dialog.querySelectorAll("[data-payment-dialog-close]").forEach((button) => button.addEventListener("click", () => finish(false)));
      dialog.addEventListener("cancel", (event) => { event.preventDefault(); finish(false); }, { once: true });
      dialog.querySelector("form").addEventListener("submit", (event) => { event.preventDefault(); finish(true); });
      dialog.showModal(); dialog.querySelector('button[type="submit"]')?.focus();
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
      try{
        const {openPendingCancellation}=await import('/completed-order-refund.js?v=sx-1');
        await openPendingCancellation(id,{api:paymentApi,updated:async()=>{invalidateOrders({historicalFinance:true});toast('Ləğv qeydə alındı.');await loadOrders({automatic:true});}});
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
    renderOrderContext();list.setAttribute("aria-busy","true");listStatus("Yeniləmə əlaqələri yoxlanılır…");
    try{const data=await paymentApi("/api/admin/community/renewals/recovery");if(sequence!==paymentState.orderRequestSequence||paymentState.orderQuery.tab!=="renewals"||paymentState.renewalStage!=="review")return;
const rows=data.rows||[];list.innerHTML=`<div class="warningBox">Bu qeydlər avtomatik yeni yeniləmə sayılmır. Sübutu olmayan adi alışların təhvili və maliyyə tarixçəsi dəyişdirilməyib.</div>`+rows.map(r=>`<article class="paymentOrderAdminCard paymentRenewalRecovery"><h3><a href="/admin.html?paymentOrder=${encodeURIComponent(r.orderCode)}#paymentOrders" target="_blank" rel="noopener">№ ${escp(r.orderCode)}</a> · ${escp(r.product)}</h3><p>${escp(r.plan)}</p><p>${escp(r.reason)}</p>${r.sourceOrderCode?`<p>Əvvəlki sifariş № ${escp(r.sourceOrderCode)} · Bitmə: ${escp(r.expiresOn)}</p>`:""}${r.customerId?`<a href="/admin.html?topupUser=${encodeURIComponent(r.customerId)}#communityUsers" target="_blank" rel="noopener">Müştəri #${escp(r.customerId)}</a>`:""}</article>`).join("");
      listStatus(`${rows.length} yoxlama qeydi. Məbləğ, hesab və müddət dəyişdirilməyib.`);lastOrderMarkup=null;visibleOrderPage="";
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
          if(showsRenewals()){await refreshOrderCounts(true);}
          await loadOrders();
        }
        if (event.target.closest("[data-retry-payment-orders]")) await loadOrders();
        if (event.target.closest("[data-retry-finance-report]")) { if(allFinanceView){paymentState.reportError=false;renderFinanceTotals();await refreshAllFinance(allFinanceView);}else await loadOrders(); }
        if (event.target.closest("#paymentReviewsRefresh")) await loadEmails();
        if (event.target.closest("#paymentCostsSaveAll")) await saveCosts([...paymentState.costDirty]);
        if (event.target.closest("#paymentCostBackfillPreview")) await loadCostBackfillPreview();
        if (event.target.closest("#paymentCostBackfillApply")) await applyCostBackfill();
        const costRow = event.target.closest("[data-payment-cost-key]");
        if (costRow && event.target.closest("[data-save-payment-cost]")) await saveCosts([costRow.dataset.paymentCostKey]);
        const reportMonth=event.target.closest("[data-report-month]");
        if(reportMonth){
          if(reportMonth.getAttribute("aria-pressed")==="true"&&paymentState.financeMonth===reportMonth.dataset.reportMonth)return;
          useMonth(reportMonth.dataset.reportMonth);
          clearOrderSelection();renderOrderContext();await loadOrders();return;
        }
        const productToggle=event.target.closest("[data-report-toggle]");
        if(productToggle){
          const group=productToggle.closest("[data-report-product]"),open=productToggle.getAttribute("aria-expanded")!=="true";
          productToggle.setAttribute("aria-expanded",String(open));group.classList.toggle("isOpen",open);
          for(const row of group.querySelectorAll(".moPlan"))row.hidden=!open;
          open?openReportProducts.add(group.dataset.reportProduct):openReportProducts.delete(group.dataset.reportProduct);return;
        }
        if(event.target.closest("#paymentFilterToggle")){setFilterPanel($p("paymentFilterPanel")?.hidden!==false);return;}
        const expiringView=event.target.closest("[data-expiring-view]");
        if(expiringView){paymentState.expiringView=expiringView.dataset.expiringView;renewalPage=1;clearOrderSelection();renderOrderContext();await loadOrders();return;}
        const copyValue=event.target.closest("[data-copy-value]");
        if(copyValue){await window.MirpanelCopy.from(copyValue,copyValue.dataset.copyValue);return;}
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
        const orderToggle=event.target.closest("[data-order-toggle]");
        if(card&&orderToggle){
          const open=orderToggle.getAttribute("aria-expanded")!=="true",id=card.dataset.paymentOrderId;
          paymentState.openOrders.set(id,open);
          orderToggle.setAttribute("aria-expanded",String(open));card.querySelector('.paymentOrderCardDetails').hidden=!open;
          if(open){
            void loadCardFields(card);
            const panel=card.querySelector('.deliveredAccountPanel');if(panel)panel.open=true;
          }else{
            clearCardFields(card);
            const panel=card.querySelector('.deliveredAccountPanel');if(panel)panel.open=false;
          }return;
        }
        const rrnButton=event.target.closest('[data-copy-epoint-rrn]');
        if(rrnButton){await window.MirpanelCopy.from(rrnButton,rrnButton.dataset.copyEpointRrn);return;}
        const numberButton=event.target.closest("[data-copy-order-id]");
        if(card&&numberButton){await window.MirpanelCopy.from(numberButton,card.dataset.orderCode);return;}
        if (card && event.target.closest("[data-retry-order-fields]")) { await loadCardFields(card,{retry:true});return; }
        const copyFields=event.target.closest('[data-copy-order-fields]');
        // Only the values, one under the other: Gmail, then the password. A changed password gives the new one.
        if(card&&copyFields&&paymentState.permissions.fields){
          const values=[...copyFields.closest('[data-order-line-fields]').querySelectorAll('[data-order-field-value]')].map(value=>(value.querySelector('strong')?.textContent??value.textContent).trim()).filter(Boolean);
          if(values.length)await window.MirpanelCopy.from(copyFields,values.join('\n'));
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
          const {openCompletedRefund}=await import('/completed-order-refund.js?v=sx-1');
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
