const paths={grid:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z',game:'M7 8h10a4 4 0 0 1 4 3l1 6a2 2 0 0 1-3 2l-3-3H8l-3 3a2 2 0 0 1-3-2l1-6a4 4 0 0 1 4-3ZM6 11v4M4 13h4M16 12h.01M19 14h.01',support:'M4 13v-2a8 8 0 0 1 16 0v2M4 12H2v7h5v-7ZM20 12h2v7h-5v-7ZM20 19c0 3-3 3-6 3',chevron:'m6 9 6 6 6-6',film:'M3 4h18v16H3zM3 9h18M7 4v5M13 4v5M19 4v5',office:'M8 6V3h8v3M3 7h18v14H3zM3 12h18M10 12v3h4v-3',design:'M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h3a5 5 0 0 0-4-10ZM7 8h.01M11 6h.01M16 7h.01',ai:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z'};
const icon=kind=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.setAttribute('focusable','false');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',paths[kind]||paths.grid);s.append(p);return s;};
const categoryPage='/kateqoriyalar';
const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const kind=key=>key==='games'||key==='epinby-games'||key.includes('playstation')||key.includes('xbox')?'game':key==='subscriptions'||key==='film'?'film':key==='office'?'office':key==='design'||key==='dizayn'?'design':key==='ai'?'ai':'grid';
function categoryIcon(key){const tile=make('span','desktop-category-icon');tile.dataset.kind=kind(key);tile.append(icon(tile.dataset.kind));return tile;}
function readCategories(doc){
 const source=doc.querySelector('#catalogCartProducts');if(!source)throw Error('Kataloq məlumatı tapılmadı');
 const products=JSON.parse(source.textContent);if(!Array.isArray(products))throw Error('Kataloq məlumatı uyğun deyil');
 const visible=products.filter(p=>p.active!==false&&p.hidden!==true),membersByCategory=new Map();
 for(const p of visible){if(!p.category)continue;if(!membersByCategory.has(p.category))membersByCategory.set(p.category,[]);membersByCategory.get(p.category).push(p);}
 const seen=new Set(),categories=[];
 for(const link of doc.querySelectorAll('[data-catalog-category]')){
  const key=link.dataset.catalogCategory;if(!key||seen.has(key))continue;
  const url=new URL(link.getAttribute('href'),location.origin);
  const valid=url.pathname==='/mehsul'&&url.searchParams.get('category')===key||/^\/kateqoriya\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(url.pathname);
  if(url.origin!==location.origin||!valid)continue;
  seen.add(key);const products=membersByCategory.get(key)||[];
  categories.push({key,name:link.textContent.trim(),count:products.length,products,href:url.pathname+url.search});
 }
 return {categories,total:visible.length};
}
let cached,pending;
export async function publicCategories(){
 const embedded=document.querySelector('#catalogCartProducts');
 if(embedded)return readCategories(document);
 if(cached?.until>Date.now())return cached.data;
 if(!pending)pending=(async()=>{
  const r=await fetch('/mehsul',{credentials:'omit',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Kataloq alınmadı');
  const data=readCategories(new DOMParser().parseFromString(await r.text(),'text/html'));
  cached={data,until:Date.now()+30_000};return data;
 })().finally(()=>{pending=null;});
 return pending;
}
function groupLabel(node){
 const group=make('span','mirpanel-primary-label');
 group.append(...node.childNodes);node.append(group);
}
const mounted=new WeakSet();
export function mountDesktopMenu(header,nav){
 if(mounted.has(nav)||nav.querySelector('.desktop-category-toggle'))return;
 mounted.add(nav);header.classList.add('has-desktop-categories');
 const button=(label,kind,cls)=>{const b=make('button',cls);b.type='button';b.append(icon(kind),make('span','',label));return b;};
 const category=button('Kateqoriyalar','grid','desktop-category-toggle'),apps=button('Tətbiqlər','grid','desktop-apps-toggle'),games=make('a','desktop-games-link'),support=button('Canlı dəstək','support','desktop-support-link');
 games.href='/mehsul?category=games';games.dataset.desktopRoute='games';games.append(icon('game'),make('span','','Oyunlar'));
 for(const link of nav.querySelectorAll('[data-header-key=home],[data-header-key=products]'))groupLabel(link);
 groupLabel(category);for(const b of [category,apps]){const arrow=icon('chevron');arrow.classList.add('mirpanel-category-arrow');b.append(arrow);b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','desktopCategoryPanel');}
 const panel=make('section','desktop-category-panel');panel.id='desktopCategoryPanel';panel.setAttribute('aria-label','Məhsul kateqoriyaları');panel.hidden=true;
 const hover=matchMedia('(hover:hover) and (pointer:fine)'),desktop=matchMedia('(min-width:1000px)');
 let current,opener,pinned=false,leaveTimer,revision=0;
 const productsLink=nav.querySelector('[data-header-key=products]');
 if(productsLink)productsLink.after(category);else nav.prepend(category);
 nav.append(games,apps,support);nav.after(panel);
 function close(focus=false){
  ++revision;clearTimeout(leaveTimer);panel.hidden=true;
  for(const b of [category,apps])b.setAttribute('aria-expanded','false');
  if(focus)opener?.focus();current=null;pinned=false;
 }
 async function open(type,b,lock){
  if(!desktop.matches)return;
  clearTimeout(leaveTimer);
  if(current===type&&!panel.hidden){pinned||=lock;return;}
  const turn=++revision;current=type;opener=b;pinned=lock;panel.hidden=false;
  for(const x of [category,apps])x.setAttribute('aria-expanded',String(x===b));
  panel.replaceChildren(make('p','desktop-category-notice','Kateqoriyalar yüklənir…'));
  try{
   const data=await publicCategories();if(turn!==revision)return;
   const categories=data.categories.filter(c=>type!=='apps'||!['games','epinby-games','other'].includes(c.key));
   const grid=make('div','desktop-category-grid');
   for(const c of categories){
    const a=make('a','desktop-category-item');a.href=c.href;
    a.append(categoryIcon(c.key),make('span','desktop-category-name',c.name),make('small','',c.count));grid.append(a);
   }
   if(!categories.length)grid.append(make('p','','Bu bölmədə kateqoriya yoxdur.'));
   const footer=make('footer','desktop-category-footer'),all=make('a','','Bütün kateqoriyalar →');all.href=categoryPage;
   footer.append(make('span','',categories.length+' kateqoriya · '+(type==='apps'?categories.reduce((n,c)=>n+c.count,0):data.total)+' məhsul'),all);
   if(type==='all'&&matchMedia('(min-width:1024px)').matches){
    const shortcuts=make('div','desktop-category-shortcuts');
    for(const [label,href,kind] of [['Hazır hesablar','/mehsul?delivery=instant','grid'],['Oyunlar','/mehsul?category=games','game']]){
     const link=make('a','desktop-category-item');link.href=href;link.append(categoryIcon(kind==='game'?'games':'ready'),make('span','',label));shortcuts.append(link);
    }
    const appsLink=button('Tətbiqlər','grid','desktop-category-item');
    appsLink.onclick=()=>void open('apps',category,true).then(()=>panel.querySelector('a,button')?.focus());
    shortcuts.append(appsLink);panel.replaceChildren(shortcuts,grid,footer);
   }else panel.replaceChildren(grid,footer);
  }catch{
   if(turn!==revision)return;
   const retry=button('Yenidən cəhd et','grid','desktop-category-retry');
   retry.onclick=()=>{current=null;void open(type,b,pinned);};
   panel.replaceChildren(make('p','desktop-category-notice','Kateqoriyalar alınmadı.'),retry);
  }
 }
 function delayClose(){if(!pinned){clearTimeout(leaveTimer);leaveTimer=setTimeout(()=>close(),150);}}
 for(const [b,type] of [[category,'all'],[apps,'apps']]){
  b.onclick=()=>{if(current===type&&pinned)close();else void open(type,b,true);};
  b.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();void open(type,b,true).then(()=>panel.querySelector('a,button')?.focus());}});
 }
 category.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&hover.matches&&!pinned)void open('all',category,false);else clearTimeout(leaveTimer);});
 category.addEventListener('pointerleave',delayClose);
 panel.addEventListener('pointerenter',()=>clearTimeout(leaveTimer));
 panel.addEventListener('pointerleave',delayClose);
 panel.addEventListener('focusin',()=>{clearTimeout(leaveTimer);pinned=true;});
 panel.addEventListener('click',e=>{if(e.target.closest('a'))close();});
 document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!category.contains(e.target)&&!apps.contains(e.target))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close(panel.contains(document.activeElement)||pinned);}});
 let routeAddress=location.pathname+location.search;
 const applyRoute=()=>{
  const address=location.pathname+location.search;
  if(address!==routeAddress){routeAddress=address;close();}
  category.toggleAttribute('data-current-category',location.pathname===categoryPage||location.pathname.startsWith('/kateqoriya/'));
 };
 header.addEventListener('mirpanel:desktop-header-compact',()=>close());
 window.addEventListener('mirpanel:route-leave',()=>close());window.addEventListener('mirpanel:route-change',applyRoute);
 desktop.addEventListener('change',()=>{if(!desktop.matches)close();});
 applyRoute();
 support.onclick=()=>{close();const toggle=document.getElementById('aiSupportToggle');if(toggle?.getAttribute('aria-expanded')!=='true')toggle?.click();};
}
function productImage(product){
 if(typeof product.image!=='string'||!product.image.trim())return null;
 const url=new URL(product.image.startsWith('//')?product.image:product.image.replace(/^(?![a-z][a-z0-9+.-]*:|\/)/i,'/'),location.origin);
 if(url.protocol!=='https:'&&url.origin!==location.origin||url.username||url.password)return null;
 const image=make('img');image.src=url.href;image.alt='';image.width=image.height=32;image.loading='lazy';image.decoding='async';
 image.onerror=()=>image.remove();return image;
}
export async function mountCategoryDirectory(root){
 const status=root.querySelector('[data-category-status]'),grid=root.querySelector('[data-category-cards]');
 try{
  const {categories}=await publicCategories(),cards=new Map();
  for(const c of categories){
   const a=make('a','category-directory-card');a.href=c.href;a.dataset.categoryKey=c.key;
   const header=make('div','category-directory-heading'),pictures=make('div','category-directory-pictures'),price=make('strong','category-directory-price');
   header.append(categoryIcon(c.key),make('h2','',c.name),make('span','',c.count+' məhsul'));price.hidden=true;
   for(const p of c.products){let image;try{image=productImage(p);}catch{}if(image)pictures.append(image);if(pictures.childElementCount===4)break;}
   if(!pictures.childElementCount)pictures.hidden=true;
   a.append(header,pictures,price);grid.append(a);cards.set(c.key,price);
  }
  status.hidden=categories.length>0;
  if(!categories.length)status.textContent='Hazırda kateqoriya yoxdur.';
  const [r,{inventoryAvailability}]=await Promise.all([
   fetch('/api/payments/inventory',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)}),
   import('/inventory-availability.mjs?v=epinby-stock-20261201')
  ]);
  if(!r.ok)return;
  const {products}=await r.json();if(!Array.isArray(products))return;
  const ledger=new Map(products.map(p=>[p.productId,p]));
  for(const c of categories){
   let min=Infinity;
   for(const p of c.products){
    if(!ledger.has(p.id))continue;
    const availability=inventoryAvailability(p,ledger.get(p.id));
    p.plans?.forEach((plan,i)=>{if(availability.plans[i]?.canOrder)min=Math.min(min,Number(plan.price));});
   }
   if(Number.isFinite(min)){const node=cards.get(c.key);node.textContent=min.toFixed(2).replace('.',',')+' ₼-dan';node.hidden=false;}
  }
 }catch{
  if(!grid.childElementCount)status.textContent='Kateqoriyalar alınmadı. Səhifəni yeniləyin.';
 }
}
