const paths={grid:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z',game:'M7 8h10a4 4 0 0 1 4 3l1 6a2 2 0 0 1-3 2l-3-3H8l-3 3a2 2 0 0 1-3-2l1-6a4 4 0 0 1 4-3ZM6 11v4M4 13h4M16 12h.01M19 14h.01',support:'M4 13v-2a8 8 0 0 1 16 0v2M4 12H2v7h5v-7ZM20 12h2v7h-5v-7ZM20 19c0 3-3 3-6 3',chevron:'m6 9 6 6 6-6',film:'M3 4h18v16H3zM3 9h18M7 4v5M13 4v5M19 4v5',office:'M8 6V3h8v3M3 7h18v14H3zM3 12h18M10 12v3h4v-3',design:'M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h3a5 5 0 0 0-4-10ZM7 8h.01M11 6h.01M16 7h.01',ai:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z'};
const icon=kind=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.setAttribute('focusable','false');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',paths[kind]||paths.grid);s.append(p);return s;};
let cached,pending;
export async function publicCategories(){
 if(cached)return cached;if(pending)return pending;
 pending=(async()=>{let doc=document;
 if(!doc.querySelector('#catalogCartProducts')){const r=await fetch('/mehsul',{credentials:'omit',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Kataloq alınmadı');doc=new DOMParser().parseFromString(await r.text(),'text/html');}
 const source=doc.querySelector('#catalogCartProducts');if(!source)throw Error('Kataloq məlumatı tapılmadı');const products=JSON.parse(source.textContent);if(!Array.isArray(products))throw Error('Kataloq məlumatı uyğun deyil');
 const visible=products.filter(p=>p.active!==false&&p.hidden!==true),counts=new Map();for(const p of visible)if(p.category)counts.set(p.category,(counts.get(p.category)||0)+1);
 const seen=new Set(),categories=[];for(const link of doc.querySelectorAll('[data-catalog-category]')){const key=link.dataset.catalogCategory;if(!key||seen.has(key)||!counts.has(key))continue;const url=new URL(link.getAttribute('href'),location.origin);if(url.origin!==location.origin||url.pathname!=='/mehsul'||url.searchParams.get('category')!==key)continue;seen.add(key);categories.push({key,name:link.textContent.trim(),count:counts.get(key),href:url.pathname+url.search});}
 cached={categories,total:visible.length};return cached;})();try{return await pending;}finally{pending=null;}
}
const mounted=new WeakMap();
export function mountDesktopMenu(header,nav){
 if(mounted.has(nav)||nav.querySelector('.desktop-category-toggle'))return;mounted.set(nav,true);header.classList.add('has-desktop-categories');
 const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 const button=(label,kind,cls)=>{const b=make('button',cls);b.type='button';b.append(icon(kind),make('span','',label));return b;};
 const category=button('Kateqoriyalar','grid','desktop-category-toggle'),apps=button('Apps','grid','desktop-apps-toggle'),games=make('a','desktop-games-link'),support=button('Canlı dəstək','support','desktop-support-link');games.href='/mehsul?category=games';games.dataset.desktopRoute='games';games.append(icon('game'),make('span','','Oyunlar'));apps.append(icon('chevron'));category.append(icon('chevron'));
 for(const b of [category,apps]){b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','desktopCategoryPanel');}
 const panel=make('section','desktop-category-panel');panel.id='desktopCategoryPanel';panel.setAttribute('aria-label','Məhsul kateqoriyaları');panel.hidden=true;let current,opener;
 nav.prepend(category);nav.append(games,apps,support);header.querySelector('.site-header-inner').append(panel);
 function close(focus=false){panel.hidden=true;for(const b of [category,apps])b.setAttribute('aria-expanded','false');if(focus)opener?.focus();current=null;}
 function kind(key){return key==='games'||key==='epinby-games'?'game':key==='subscriptions'?'film':key==='office'?'office':key==='design'?'design':key==='ai'?'ai':'grid';}
 async function open(type,b){b.focus({preventScroll:true});if(current===type&&!panel.hidden){close();return;}current=type;opener=b;panel.hidden=false;for(const x of [category,apps])x.setAttribute('aria-expanded',String(x===b));panel.replaceChildren(make('p','desktop-category-notice','Kateqoriyalar yüklənir…'));
 try{const data=await publicCategories();if(panel.hidden||current!==type)return;const categories=data.categories.filter(c=>type!=='apps'||!['games','epinby-games','other'].includes(c.key));const grid=make('div','desktop-category-grid');for(const c of categories){const a=make('a','desktop-category-item');a.href=c.href;a.tabIndex=0;a.append(icon(kind(c.key)),make('span','',c.name),make('small','',String(c.count)));grid.append(a);}const footer=make('footer','desktop-category-footer'),all=make('a','','Bütün kateqoriyalar →');all.href='/mehsul';all.tabIndex=0;footer.append(make('span','',categories.length+' kateqoriya · '+(type==='apps'?categories.reduce((n,c)=>n+c.count,0):data.total)+' məhsul'),all);panel.replaceChildren(grid,footer);if(!categories.length)grid.append(make('p','','Bu bölmədə kateqoriya yoxdur.'));}
 catch{if(panel.hidden||current!==type)return;const retry=button('Yenidən cəhd et','grid','desktop-category-retry');retry.onclick=()=>{b.focus({preventScroll:true});current=null;void open(type,b);};panel.replaceChildren(make('p','desktop-category-notice','Kateqoriyalar alınmadı.'),retry);}}
 category.onclick=()=>void open('all',category);apps.onclick=()=>void open('apps',apps);
 for(const b of [category,apps])b.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();void open(b===category?'all':'apps',b).then(()=>panel.querySelector('a,button')?.focus());}});
 panel.addEventListener('click',e=>{if(e.target.closest('a'))close();});document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!category.contains(e.target)&&!apps.contains(e.target))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close(true);}});header.addEventListener('focusout',()=>setTimeout(()=>{if(!panel.hidden&&!panel.contains(document.activeElement)&&document.activeElement!==category&&document.activeElement!==apps)close();},0));
 window.addEventListener('mirpanel:route-leave',()=>close());window.addEventListener('mirpanel:route-change',()=>close());matchMedia('(min-width:1000px)').addEventListener('change',()=>close());
 window.dispatchEvent(new Event('mirpanel:route-change'));
 support.onclick=()=>{close();const toggle=document.getElementById('aiSupportToggle');if(toggle?.getAttribute('aria-expanded')!=='true')toggle?.click();};
}
