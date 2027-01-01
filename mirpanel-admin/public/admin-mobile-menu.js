const menuIconPaths = {
  ownerTeam: "M3 20v-2a4 4 0 0 1 4-4h5a4 4 0 0 1 4 4v2 M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M18 14a4 4 0 0 1 3 4v2 M17 4a4 4 0 0 1 0 7",
  liveSupport: "M3 14v-2a9 9 0 0 1 18 0v5a4 4 0 0 1-4 4h-3 M3 12h4v6H5a2 2 0 0 1-2-2z M21 12h-4v6h2a2 2 0 0 0 2-2z",
  dashboard: "M9.5 3h5l.6 2.6 2 .9 2.3-1.2 2.3 4-2 1.7v2l2 1.7-2.3 4-2.3-1.2-2 .9-.6 2.6h-5l-.6-2.6-2-.9-2.3 1.2-2.3-4 2-1.7v-2l-2-1.7 2.3-4 2.3 1.2 2-.9z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  products: "M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10",
  communityUsers: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2 M16 5a3 3 0 0 1 0 6 M18 14a4 4 0 0 1 3 4v2",
  communityGroup: "M3 4h13v9H8l-5 4z M19 8h2v10h-3v3l-4-3h-4v-2",
  paymentOrders: "M8 4H5v17h14V4h-3 M8 3h8v4H8z M9 11h6 M9 15h6 M9 18h4",
  readyStock: "M8 3h8v7H8z M3 12h8v8H3z M13 12h8v8h-8z M12 3v3 M7 12v3 M17 12v3",
  communityShop: "M20 8V5H5a2 2 0 0 0 0 4h16v11H5a2 2 0 0 1-2-2V7 M21 12h-5a2 2 0 0 0 0 4h5 M16 14h.1",
  paymentCosts: "M3 4v16h18 M7 16v-3 M12 16V9 M17 16V5",
  sellerFinance: "M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M10 12v3h4v-3",
  paymentMethods: "M3 5h18v14H3z M3 10h18 M7 15h3",
  categories: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  orderGuide: "M12 6c-3-2-6-3-10-2v14c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2z M12 6v14",
  servicePayments: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M3 10h18 M7 15h4",
  sellers: "M5 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  apiIntegrations: "M9 3v5 M15 3v5 M7 8h10v3a5 5 0 0 1-10 0z M12 16v5 M12 21h6",
  gameProducts: "M7 7h10a4 4 0 0 1 4 3l1 7a2 2 0 0 1-3 2l-4-3H9l-4 3a2 2 0 0 1-3-2l1-7a4 4 0 0 1 4-3z M7 10v4 M5 12h4 M16 11h.1 M18 13h.1",
  orders: "M5 6h14 M5 12h14 M5 18h14 M9 4v4 M15 10v4 M10 16v4",
  netflixAccounts: "M3 5h18v14H3z M10 9l5 3-5 3z",
  homepage: "M3 11l9-8 9 8 M5 9v12h14V9 M10 21v-7h4v7",
  navigation: "M10 8l3-3a4 4 0 0 1 6 6l-3 3 M14 16l-3 3a4 4 0 0 1-6-6l3-3 M9 15l6-6",
  banners: "M3 4h18v15H3z M3 8h18 M7 12h10 M7 15h6",
  decorations: "M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M16 8h.1",
  media: "M3 3h14v14H3z M7 17v4h14V7h-4 M3 14l5-5 4 4 2-2 3 3",
  about: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 11v6 M12 7h.1",
  contact: "M3 5h18v14H3z M3 6l9 7 9-7",
  terms: "M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6 M9 16h6",
  seo: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M15 15l6 6",
  paymentReviews: "M12 3l8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z M8 12l3 3 5-6",
  history: "M3 12a9 9 0 1 1 3 7 M3 6v6h6 M12 7v5l3 2",
  workforce: "M3 7h18v13H3z M8 7V4h8v3 M3 12l9 3 9-3 M10 14h4",
  stories: "M4 3h16v18H4z M10 8l6 4-6 4z",
  settings: "M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4",
  logout: "M11 4H4v16h7 M9 12h12 M17 8l4 4-4 4",
};

function addMenuIcon(link, name) {
  const path = menuIconPaths[name];
  if (!path) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("adminMenuIcon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const shape = document.createElementNS(svg.namespaceURI, "path");
  shape.setAttribute("d", path);
  svg.append(shape);

  const label = document.createElement("span");
  label.className = "adminMenuLabel";
  label.textContent = link.textContent.trim();
  link.replaceChildren(svg, label);
}

document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.getElementById("adminSidebar");
  if (!sidebar) return;
  const nav = sidebar.querySelector(".nav");
  const toggle = document.querySelector(".mobileMenuToggle");
  const close = sidebar.querySelector(".mobileMenuClose");
  const header = toggle.closest("header");
  const team = window.MirpanelTeam;
  const desktop = matchMedia("(min-width:1024px)");
  const seller = team?.role === "seller";
  const lang = () => seller ? "en" : team ? window.MirpanelTeamI18n?.lang() || "az" : "az";
  const tr = (az, en) => lang() === "az" ? az : en;
  const i18n = window.MirpanelTeamI18n;
  const make = (tag, css, text = "") => {
    const node = document.createElement(tag); node.className = css;
    if (text) node.textContent = text;
    return node;
  };
  const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const button = (css, text, action) => {
    const node = make("button", css, text); node.type = "button"; node.onclick = action; return node;
  };
  document.documentElement.classList.add("mpDrawerShell");
  const linkedIcons = { "/admin/workforce": "workforce", "/admin/isci-stok-maas": "workforce", "/admin/users": "communityUsers" };
  for (const link of nav.querySelectorAll(".navBtn")) addMenuIcon(link, link.dataset.view || linkedIcons[link.getAttribute("href")]);
  const logout = sidebar.querySelector(".logout");
  addMenuIcon(logout, "logout");
  const footer = make("div", "mpDrawerFoot");
  const footerLabel = make("span", "");
  footer.append(footerLabel, logout); sidebar.append(footer);
  for (const group of nav.querySelectorAll(".navGroup")) {
    const title = group.querySelector(".navGroupTitle");
    if (!title || group.hasAttribute("data-primary-navigation")) continue;
    const details = make("details", "mpDrawerGroup"), summary = make("summary", "mpDrawerGroupTitle");
    summary.append(...title.childNodes); title.replaceWith(summary);
    group.before(details); details.append(summary, group);
  }
  const bar = make("div", "mpMenuBrand"), mark = make("b", "", "Mir"), subtitle = make("small", "");
  mark.append(make("i", "", "Panel")); bar.append(mark, subtitle);
  bar.dataset.teamNoTranslate = ""; toggle.after(bar);
  header.querySelector(".mobileTitle")?.parentElement.classList.add("mpOldHeading");
  toggle.replaceChildren(make("span", "", "☰"));
  toggle.firstChild.setAttribute("aria-hidden", "true");
  const profile = make("div", "mpDrawerProfile"), avatar = make("div", "mpDrawerAvatar");
  const bio = make("div", "mpDrawerBio"), name = make("b", ""), sub = make("small", ""), presence = make("small", "mpDrawerStatus");
  name.dataset.teamNoTranslate = ""; sub.dataset.teamNoTranslate = "";
  bio.append(name, sub); if (team) bio.append(presence);
  profile.append(avatar, bio, close); sidebar.prepend(profile);
  const oldBrand = sidebar.querySelector(".sidebarBrand");
  if (oldBrand) oldBrand.hidden = true;
  let own = window.MirpanelMenuProfile || team?.profile, products = [], open = false;
  function renderIdentity() {
    const display = own?.displayName || team?.login || "MirPanel";
    const role = seller ? "Seller" : team ? tr("İşçi","Staff") : "Admin";
    write(name, display); write(subtitle, display + " · " + role);
    write(sub, [role, ...products].join(" · "));
    if (team) {
      const status = window.MirpanelTeamPreferences?.value?.status || "online";
      presence.dataset.state = status;
      write(presence, "● " + ({online:tr("Onlayn","Online"),busy:tr("Məşğul","Busy"),offline:tr("Oflayn","Offline")}[status] || "—"));
    }
    const src = own?.hasAvatar && own?.key ? "/api/team/avatar/" + encodeURIComponent(own.key) + "?v=" + encodeURIComponent(own.avatarVersion) : "";
    if (src && avatar.dataset.src !== src) {
      const img = make("img", ""); img.src = src; img.alt = "";
      img.onerror = () => write(avatar, own?.initials || display.slice(0, 2));
      avatar.replaceChildren(img); avatar.dataset.src = src;
    } else if (!src) { delete avatar.dataset.src; write(avatar, own?.initials || display.slice(0, 2)); }
    toggle.setAttribute("aria-label", tr("Menyu","Menu"));
    close.setAttribute("aria-label", tr("Menyunu bağla","Close menu"));
    write(footerLabel, tr("MirPanel komandası","MirPanel team"));
    write(logout.querySelector(".adminMenuLabel"), tr("Çıxış","Sign out"));
  }
  document.addEventListener("mirpanel:menu-profile", e => { own = e.detail; renderIdentity(); });
  document.addEventListener("mirpanel:team-preferences", renderIdentity);
  document.addEventListener("mirpanel:team-language", renderIdentity);
  renderIdentity();

  function setOpen(next) {
    open = next && !desktop.matches;
    sidebar.classList.toggle("mobileMenuOpen", open);
    sidebar.inert = !open && !desktop.matches;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) {
      const active = nav.querySelector(".active")?.closest("details"); if (active) active.open = true;
      window.dispatchEvent(new Event("mirpanel:drawer-open"));
    }
  }

  function closeMenu() {
    setOpen(false);
    toggle.focus();
  }

  const orderLink = nav.querySelector('[data-view="paymentOrders"]');
  const count = orderLink && make("b", "mpDrawerCount");
  if (count) { count.hidden = true; orderLink.append(count); }
  const paintCount = n => { if (count) { count.hidden = !(Number(n) > 0); write(count, Number(n) > 99 ? "99+" : String(n || 0)); } };
  const staffCount = document.getElementById("paymentPendingTabCount");
  if (!seller && staffCount) {
    const draw = () => paintCount(staffCount.textContent);
    draw();
    new MutationObserver(draw).observe(staffCount, {childList:true,characterData:true,subtree:true});
  }
  const read = async path => {
    const r = await fetch(path, {cache:"no-store"});
    if (!r.ok) throw Error(tr("Məlumat yüklənmədi.","Could not load data."));
    return r.json();
  };
  if (seller) {
    const value = make("b", "", "—"), drawerValue = make("b", "", "—");
    const wallet = make("div", "mpDrawerWallet"), label = make("div", "");
    const paint = cents => {
      if (cents == null || !Number.isFinite(Number(cents))) return;
      const usd = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(cents)/100);
      write(value, usd); write(drawerValue, usd);
    };
    let history;
    const openHistory = async () => {
      if (open) closeMenu();
      try {
        const module = await (history ??= import("/team-seller-balance.js?v=team-drawer-1").catch(error => {history = null; throw error;}));
        if (!document.querySelector(".sellerBalanceDialog[open]")) module.mountSellerBalance(null,{historyOnly:true,onBalance:paint,request:read});
      } catch { pill.title = "Could not load balance history."; }
    };
    const pill = button("mpBalancePill", "Balance", openHistory);
    pill.append(value); pill.dataset.teamNoTranslate = "";
    bar.after(pill);
    label.append(make("span", "", "My balance"), drawerValue);
    wallet.append(label,button("mpBalanceHistory","📜 History",openHistory));
    wallet.dataset.teamNoTranslate = ""; profile.after(wallet);
    let refreshing;
    const refresh = () => refreshing ??= Promise.allSettled([
      read("/api/team/seller-balance").then(d => paint(d.balance)),
      read("/api/team/seller-orders?tab=pending").then(d => {
        paintCount(d.counts?.pending);
        products = (d.options?.products || []).map(p => i18n?.display(p.title,"en") || p.title);
        renderIdentity();
      })
    ]).finally(() => { refreshing = null; });
    void refresh();
    window.addEventListener("mirpanel:drawer-open", refresh);
    window.addEventListener("mirpanel:seller-balance-change",event=>{
      paint(event.detail);
      void Promise.resolve(refreshing).then(refresh);
    });
  }
  if (seller) {
    const englishMenu = () => {
      for (const label of nav.querySelectorAll(".adminMenuLabel,.mpDrawerGroupTitle")) {
        write(label, label.closest(".teamSettingsNav") ? "Settings" : label.closest(".teamChatNav") ? "Team chat" : i18n?.phrase(label.textContent,"en") || label.textContent);
        label.dataset.teamNoTranslate = "";
      }
    };
    englishMenu();
    new MutationObserver(englishMenu).observe(nav,{childList:true,subtree:true,characterData:true});
  }
  toggle.addEventListener("click", () => {
    if (open) closeMenu();
    else {
      setOpen(true);
      close.focus();
    }
  });
  close.addEventListener("click", closeMenu);
  nav.addEventListener("click", event => {
    if (open && event.target.closest(".navBtn")) closeMenu();
  });
  document.addEventListener("keydown", event => {
    if (open && event.key === "Escape") closeMenu();
  });
  desktop.addEventListener("change", () => setOpen(false));
  setOpen(false);
});
