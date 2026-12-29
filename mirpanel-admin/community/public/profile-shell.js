export const accountLabels={profile:'Profilim',orders:'Sifarişlərim',codes:'Kodlarım',subscriptions:'Abunəliklərim',payments:'Ödənişlərim',expenses:'Xərclərim'};
const tabIconPaths = {
 profile: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 21v-2a7 7 0 0 1 14 0v2',
 orders: 'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10 M8 5l9 4',
 codes: 'M14.5 14a5.5 5.5 0 1 0-4.7-2.6L3 18v3h4v-3h3l2.8-4.3a5.5 5.5 0 0 0 1.7.3z M16 8h.1',
 subscriptions: 'M11 21H4V5h16v6 M8 3v4 M16 3v4 M4 9h16 M22 17a5 5 0 1 1-10 0 5 5 0 0 1 10 0z M17 14.5V17l1.5 1',
 payments: 'M3 5h18v14H3z M3 10h18 M7 15h3',
 expenses: 'M3 20h18 M5 20v-7h3v7 M10.5 20V9h3v11 M16 20V4h3v16',
};
export function accountTabIcon(tab) {
 return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="'+tabIconPaths[tab]+'"></path></svg>';
}
// Old links to the removed tokens section (?tab=tokens, ?tab=tokenlerim) open Profilim.
export function accountTab(search){
 const name=new URLSearchParams(search).get('tab');
 return Object.hasOwn(accountLabels,name)?name:Object.keys(accountSlugs).find(key=>accountSlugs[key]===name)||'profile';
}
export const accountSlugs={profile:'profilim',orders:'sifarislerim',codes:'kodlarim',subscriptions:'abuneliklerim',payments:'odenislerim',expenses:'xerclerim'};
export const accountTabPath=tab=>'/profil?tab='+accountSlugs[tab];
export function profileReturn(search){
 const renewal=new URLSearchParams(search).get('renewSource');if(accountTab(search)==='subscriptions'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(renewal||''))return accountTabPath('subscriptions')+'&renewSource='+renewal;

 const topup=new URLSearchParams(search).get('topup');
 if(accountTab(search)==='payments'&&/^[a-f0-9-]{36}$/i.test(topup||''))return accountTabPath('payments')+'&topup='+topup;
 const tab=accountTab(search),code=new URLSearchParams(search).get('order');
 return tab==='orders'&&/^[A-Za-z0-9-]{1,40}$/.test(code||'')?accountTabPath(tab)+'&order='+code:accountTabPath(tab);
}
export const profileLoadingCSS='.account-tab-content{min-block-size:520px}.account-loading{box-sizing:border-box;min-block-size:430px;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;border:1px solid #24272e;border-radius:16px;background:#141519;color:#9298a3;font:400 14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}.account-loading-wheel{box-sizing:border-box;display:block;width:24px;height:24px;flex:none;border:2px solid #ffffff24;border-top-color:#ffd21f;border-radius:50%;animation:account-loading-spin .8s linear infinite}.account-loading>span:last-child{margin:0}.account-loading-compact{min-block-size:260px}.account-tab-content [data-profile-retry]{padding:24px;border:1px solid #24272e;border-radius:16px;background:#141519;text-align:center}@keyframes account-loading-spin{to{transform:rotate(1turn)}}@media(prefers-reduced-motion:reduce){.account-loading-wheel{animation:none}}';
export const profileLoader='<div class="account-loading" role="status" aria-label="Yüklənir…"><span class="account-loading-wheel" aria-hidden="true"></span><span>Yüklənir…</span></div>';
export const ordersLoader=profileLoader;
export function ensureProfileLoadingStyle(){let style=document.getElementById('profile-loading-style');if(!style){style=document.createElement('style');style.id='profile-loading-style';style.dataset.shellPersistent='';style.textContent=profileLoadingCSS;}if(style.parentNode!==document.head)document.head.append(style);}
// These three carry their real number once it is known; nothing is shown before that.
export const countedTabs=['orders','codes','subscriptions'];
export function accountMenu(active){
 const links=Object.entries(accountLabels).map(([tab,label])=>{
  const heading=tab==='orders'?'<span class="account-menu-heading">ALIŞ-VERİŞ</span>':tab==='payments'?'<span class="account-menu-heading">PUL</span>':'';
  return heading+'<a class="account-tab" data-account-tab="'+tab+'" href="'+accountTabPath(tab)+'"'+(active===tab?' aria-current="page"':'')+'>'+accountTabIcon(tab)+'<span>'+label+'</span>'+(countedTabs.includes(tab)?'<em class="account-tab-count" hidden></em>':'')+'</a>';
 }).join('');
 return links+'<hr class="account-menu-divider"><button type="button" class="account-tab account-menu-logout"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 21H4V3h5 M13 7l5 5-5 5 M8 12h13"></path></svg><span>Çıxış</span></button><span class="account-menu-status" role="status"></span>';
}
export function profileShell(search){
 const active=accountTab(search);
 const links=accountMenu(active);
 return '<style id="profile-loading-style" data-shell-persistent>'+profileLoadingCSS+'</style><div class="account-panel"><aside class="account-sidebar"><nav class="account-tabs" aria-label="Hesab bölmələri">'+links+'</nav></aside><section class="account-tab-content"><h1 class="account-loading-title">'+accountLabels[active]+'</h1>'+(active==='orders'?ordersLoader:profileLoader)+'</section></div>';
}
export const profileCSS='/community-assets/account-panel.css?v=ms-1';
export const designCSS='/community-assets/account-design.css?v=ms-1';
