(()=>{'use strict';const version='ms-1';if(window.MirpanelDesktopHeader?.version===version){window.MirpanelDesktopHeader.refresh();return;}window.mirpanelDesktopHeader=true;const sheet=[...document.querySelectorAll('link[rel=stylesheet]')].find(n=>new URL(n.href).pathname==='/desktop-header.css')||document.createElement('link');sheet.rel='stylesheet';sheet.href='/desktop-header.css?v=ms-1&panel=1';sheet.dataset.shellPersistent='';if(!sheet.isConnected)document.head.append(sheet);const media=matchMedia('(min-width:1000px)'),wide=matchMedia('(min-width:1024px)');
 const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>',mobile=matchMedia('(max-width:767px)');let purchases,highlights,purchasesLoading,originalPlaceholder,desktopMenu,directory,menuLoading,menuAttempts=0;function loadMenu(){if(desktopMenu||menuLoading||menuAttempts>=2)return;const attempt=++menuAttempts;menuLoading=import('/desktop-category-menu.js?v=ms-1'+(attempt>1?'&retry='+attempt:'')).then(m=>{desktopMenu=m.mountDesktopMenu;directory=m.mountCategoryDirectory;menuLoading=null;update();}).catch(()=>{menuLoading=null;if(attempt<2)setTimeout(loadMenu,250);else document.querySelector('.site-header')?.setAttribute('data-desktop-menu-state','unavailable');});}
 function update(){document.querySelectorAll('.site-header-nav').forEach(n=>{if(!n.querySelector('[data-panel-services]')){const a=document.createElement('a');a.href='/panel-xidmetleri';a.dataset.panelServices='';a.textContent='Panel xidmətləri';n.append(a);}});const header=document.querySelector('.site-header'),inner=header?.querySelector('.site-header-inner'),tools=header?.querySelector('.site-header-tools'),nav=header?.querySelector('.site-header-nav'),search=header?.querySelector('.site-header-tools>.site-header-search,.site-header-inner>.site-header-search');if(!inner||!tools||!nav||!search)return;
 const input=search.querySelector('input');if(originalPlaceholder===undefined)originalPlaceholder=input?.getAttribute('placeholder')||'';
 let operator=nav.querySelector('[data-desktop-operator]');if(media.matches){if(search.parentElement!==inner)inner.insertBefore(search,tools);if(input&&input.placeholder!=='Məhsul, xidmət axtar...')input.placeholder='Məhsul, xidmət axtar...';

 }else{if(search.parentElement!==tools)tools.prepend(search);const placeholder=mobile.matches?'Məhsul axtar…':originalPlaceholder;if(input&&input.placeholder!==placeholder)input.placeholder=placeholder;operator?.remove();}
 if(desktopMenu){desktopMenu(header,nav);header.dataset.desktopMenuState='ready';const root=document.querySelector('[data-category-directory]:not([data-mounted])');if(root){root.dataset.mounted='';void directory(root);}}else{header.dataset.desktopMenuState='loading';loadMenu();}
 const profileLink=nav.querySelector('a[href="/profil"] span');if(profileLink&&profileLink.textContent!==(media.matches?'Profilim':'Profil'))profileLink.textContent=media.matches?'Profilim':'Profil';
 const controls=tools.querySelector('.account-header-controls');if(media.matches&&controls&&!controls.classList.contains('account-guest-controls')&&!controls.querySelector('.desktop-balance')){const balance=document.createElement('button');balance.type='button';balance.className='desktop-balance';balance.onclick=()=>window.MirpanelNavigation?window.MirpanelNavigation.go('/balans'):location.assign('/balans');balance.innerHTML=svg('M4 6h16v14H4z M4 6V3h13 M15 11h5v5h-5z')+'<span>—</span>';controls.prepend(balance);}
 desktopLayout(header,inner,tools,nav);
 }
 function desktopLayout(header,inner,tools,nav){
  if(wide.matches||document.getElementById('homeHero')){
   if(purchases){purchases(nav);highlights();}
   else if(!purchasesLoading)purchasesLoading=import('/desktop-purchases.js?v=ms-1')
    .then(m=>{purchases=m.mountRecentPurchases;highlights=m.mountHighlights;update();}).catch(()=>{});
  }
  if(!wide.matches){
   header.querySelector('.desktop-service-strip')?.remove();
   const cart=header.querySelector('#cartHeaderLink');if(cart&&cart.parentElement!==tools)tools.append(cart);
   header.querySelector('.desktop-add-icon')?.remove();header.querySelector('.desktop-account-name')?.remove();header.querySelector('.desktop-signup')?.remove();
   header.classList.remove('desktop-sales-layout','is-compact');header.nextElementSibling?.matches('.desktop-header-space')&&header.nextElementSibling.remove();return;
  }
  header.classList.add('desktop-sales-layout');
  const panelLink=nav.querySelector('[data-panel-services]'),category=nav.querySelector('.desktop-category-toggle');
  if(panelLink){
   if(category&&category.nextElementSibling!==panelLink)category.after(panelLink);
   if(!panelLink.querySelector('svg'))panelLink.insertAdjacentHTML('afterbegin',svg('M4 20V10h3v10z M11 20V4h3v16z M18 20v-7h3v7z'));
   if(location.pathname===panelLink.pathname)panelLink.setAttribute('aria-current','page');
   else panelLink.removeAttribute('aria-current');
  }
  if(!header.nextElementSibling?.matches('.desktop-header-space')){const space=document.createElement('div');space.className='desktop-header-space';space.setAttribute('aria-hidden','true');header.after(space);}
  header.classList.toggle('is-compact',scrollY>100);
  let strip=header.querySelector('.desktop-service-strip');
  if(!strip){
   strip=document.createElement('div');strip.className='desktop-service-strip';
   strip.innerHTML='<div class="desktop-service-inner"><div class="desktop-service-info">'+svg('M13 2 4 14h7l-1 8 10-12h-7l1-8')+'<span><b>Anında təhvil</b> · 7/24 avtomatik</span><span data-desktop-support-status><i></i><b>Canlı dəstək</b><span></span></span></div><nav aria-label="Məlumat"><a href="/haqqimizda">Haqqımızda</a><a href="/sertler">Şərtlər</a><a href="/elaqe">Əlaqə</a></nav></div>';
   header.insertBefore(strip,inner);
  }
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',hourCycle:'h23'}).format(new Date()));
  const support=strip.querySelector('[data-desktop-support-status]'),open=hour>=10;
  const label=open?' · onlayn':' · 10:00-da qayıdır';
  support.classList.toggle('online',open);if(support.lastElementChild.textContent!==label)support.lastElementChild.textContent=label;
  const controls=tools.querySelector('.account-header-controls'),cart=header.querySelector('#cartHeaderLink');
  if(controls&&cart&&cart.parentElement!==controls)controls.insertBefore(cart,controls.querySelector('.account-toggle,.account-guest-toggle'));
  const balance=controls?.querySelector('.desktop-balance');if(balance&&!balance.querySelector('.desktop-add-icon')){
   balance.insertAdjacentHTML('afterbegin','<i class="desktop-add-icon" aria-hidden="true">+</i>');
  }
  const profile=window.mirpanelAccountProfile,toggle=controls?.querySelector('.account-toggle');
  if(toggle&&profile){
   let name=toggle.querySelector('.desktop-account-name');if(!name){name=document.createElement('span');name.className='desktop-account-name';toggle.insertBefore(name,toggle.lastElementChild);}
   const display=String(profile.display_name||'Hesabım');if(name.textContent!==display)name.textContent=display;
  }
  if(controls?.querySelector('.account-guest-toggle')&&!controls.querySelector('.desktop-signup')){
   const signup=document.createElement('a');signup.className='desktop-signup';signup.href='/hesab?mode=signup';signup.textContent='Qeydiyyat';controls.append(signup);
  }
 }
 function syncBalance(){const node=document.querySelector('.desktop-balance'),c=window.mirpanelAccountProfile?.balanceCents;if(!node)return;const t=Number.isSafeInteger(c)?(wide.matches?new Intl.NumberFormat('az-AZ',{minimumFractionDigits:2,maximumFractionDigits:2}).format(c/100):(c/100).toFixed(2))+' ₼':'—';if(node.querySelector('span').textContent!==t)node.querySelector('span').textContent=t;node.title='Balansım';node.setAttribute('aria-label','Hesab balansı: '+t);}
 window.addEventListener('scroll',()=>{const header=document.querySelector('.desktop-sales-layout');if(!header)return;const compact=scrollY>100;if(compact&&!header.classList.contains('is-compact')){header.dispatchEvent(new Event('mirpanel:desktop-header-compact'));}header.classList.toggle('is-compact',compact);},{passive:true});
 window.MirpanelDesktopHeader={version,refresh:()=>{update();syncBalance();}};for(const event of ['mirpanel:route-ready','mirpanel:route-change','pageshow'])window.addEventListener(event,window.MirpanelDesktopHeader.refresh);window.addEventListener('mirpanel:account',()=>{update();syncBalance();});wide.addEventListener('change',update);setInterval(()=>{if(wide.matches&&!document.hidden)update();},60000);media.addEventListener('change',()=>{update();syncBalance();});mobile.addEventListener('change',update);new MutationObserver(()=>{update();syncBalance();}).observe(document.body,{childList:true,subtree:true});update();syncBalance();
})();
