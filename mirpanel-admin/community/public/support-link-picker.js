const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
export const foldSupportSearch=value=>String(value||'').toLowerCase().replace(/ə/g,'e').replace(/ı/g,'i').normalize('NFD').replace(/\p{M}/gu,'');
const catalogCache=new Map();
window.addEventListener('mirpanel:product-catalog-loaded',()=>catalogCache.delete('staff'));
export async function loadSupportLinks(loader,key='staff',fresh=false){
 const old=catalogCache.get(key);
 if(!fresh&&old&&Date.now()-old.at<(key==='staff'?15000:300000))return old.promise;
 const entry={at:Date.now(),promise:Promise.resolve().then(loader)};
 catalogCache.set(key,entry);try{return await entry.promise;}catch(e){if(key!=='public'&&catalogCache.get(key)===entry)catalogCache.delete(key);throw e;}
}
const paths={
 orders:'M5 8h14l1 13H4zM9 9V6a3 3 0 0 1 6 0v3',
 subscriptions:'M4 6h16v14H4zM4 10h16M8 4v4M16 4v4',
 payments:'M3 6h18v12H3zM3 10h18M7 14h4',
 balance:'M4 6h14v3M4 6v13h16V9H4m16 3h-5v4h5',
 codes:'M14 10a4 4 0 1 1 5-5 4 4 0 0 1-5 5Zm0 0L5 19H3v-3l3-3h3',
 profile:'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 20v-2a7 7 0 0 1 14 0v2',
 game:'M7 8h10a4 4 0 0 1 4 3l1 6a2 2 0 0 1-3 2l-3-3H8l-3 3a2 2 0 0 1-3-2l1-6a4 4 0 0 1 4-3ZM6 11v4M4 13h4M16 12h.01M19 14h.01',
 film:'M3 4h18v16H3zM3 9h18M7 4v5M13 4v5M19 4v5',
 music:'M8 18a2 2 0 1 1-2-2h2V5l11-2v12m0 0a2 2 0 1 1-2-2h2',
 ai:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
 office:'M8 6V3h8v3M3 7h18v14H3zM3 12h18M10 12v3h4v-3',
 design:'M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h3a5 5 0 0 0-4-10ZM7 8h.01M11 6h.01M16 7h.01',
 grid:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z'
};
function lineIcon(key){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [name,value] of Object.entries({viewBox:'0 0 24 24',width:17,height:17,fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(name,value);
 const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[key]||paths.grid);svg.append(path);return svg;
}
const bag=()=>lineIcon('orders');
const categoryIcon=item=>{
 const key=item.id;
 if(item.icon==='game'||/game|playstation|xbox/.test(key))return 'game';
 if(/film|subscriptions|video/.test(key))return 'film';
 if(key==='musiqi')return 'music';
 if(key==='dizayn'||key==='design')return 'design';
 return paths[item.icon]?item.icon:key;
};
const linkItem=(data,ref)=>[...data.products,...data.pages,...(data.categories||[])].find(item=>item.type===ref.type&&item.id===ref.id);
const disabledLabel=ref=>ref.type==='category'?'Bu kateqoriya hazırda aktiv deyil':'Bu məhsul hazırda satışda deyil';
function picture(item){
 const box=el('span',null,'sc-link-picture');
 if(item.type!=='product'){box.append(lineIcon(item.type==='page'?item.id:categoryIcon(item)));return box;}
 box.textContent=(item.title||'M')[0];
 if(item.image){const image=el('img');image.alt='';image.loading='lazy';try{image.src=new URL(item.image,location.hostname.endsWith('.onrender.com')?'https://mirpanel.com':location.origin).href;image.onerror=()=>image.remove();box.append(image);}catch{}}
 return box;
}
document.addEventListener('pointerdown',event=>{
 for(const panel of document.querySelectorAll('.sc-link-picker:not([hidden])')){
  if(!panel.contains(event.target)&&!panel.parentElement.querySelector('.sc-link-toggle').contains(event.target))panel.dispatchEvent(new Event('support-link-close'));
 }
});
export function mountSupportLinkPicker({form,tools,bar,state,load,changed,paint,error}){
 const toggle=el('button',null,'sc-tool sc-link-toggle');toggle.type='button';toggle.setAttribute('aria-label','Məhsul və səhifə linki');toggle.setAttribute('aria-expanded','false');toggle.append(bag());tools.insertBefore(toggle,tools.querySelector('input'));
 const panel=el('div',null,'sc-link-picker'),selected=el('div',null,'sc-link-selected');panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Məhsul və səhifə linki');form.append(panel);bar.before(selected);
 let data,tab=state.linkPickerTab||'products';
 const close=()=>{delete state.linkPickerOpen;panel.hidden=true;toggle.setAttribute('aria-expanded','false');};
 const render=()=>{
  selected.replaceChildren();selected.hidden=!state.links?.length;
  for(const item of state.links||[]){
   const chip=el('span',null,'sc-link-chip');chip.append(picture(item),el('span',item.title+' →'));
   const remove=el('button','×');remove.type='button';remove.setAttribute('aria-label','Linki sil');remove.onclick=()=>{state.links=state.links.filter(x=>x.id!==item.id||x.type!==item.type);changed();paint();};selected.append(chip,remove);
  }
 };
 const draw=()=>{
  panel.replaceChildren();
  const head=el('div',null,'sc-link-tabs');
  for(const [key,label] of [['products','Məhsullar'],['pages','Səhifələr']]){const b=el('button',label);b.type='button';b.setAttribute('aria-pressed',String(tab===key));b.onclick=()=>{tab=state.linkPickerTab=key;draw();};head.append(b);}
  const dismiss=el('button','×');dismiss.type='button';dismiss.setAttribute('aria-label','Bağla');dismiss.onclick=close;head.append(dismiss);panel.append(head);
  const input=el('input');input.type='search';input.placeholder='Məhsul adı yazın...';input.setAttribute('aria-label','Məhsul axtar');input.hidden=tab!=='products';input.value=tab==='products'?state.linkPickerSearch||'':'';panel.append(input);
  function option(item){
   const button=el('button');button.type='button';button.dataset.linkId=item.id;
   button.append(picture(item),el('span',item.title,'sc-link-title'));
   if(item.price!=null)button.append(el('small',item.price.toFixed(2).replace('.',',')+' ₼'));
   button.onclick=()=>{
    if(state.edit||state.problemPrompt)return;
    if(state.links?.some(x=>x.id===item.id&&x.type===item.type)){close();return;}
    if((state.links?.length||0)>=3){error('Bir mesajda ən çox 3 link göndərilə bilər.');return;}
    state.links=[...(state.links||[]),item];changed();paint();close();
   };
   return button;
  }
  if(tab==='pages'){
   for(const [title,items] of [['Müştərinin səhifələri',data.pages],['Kateqoriyalar',data.categories||[]]]){
    const group=el('section',null,'sc-link-group'),grid=el('div',null,'sc-link-grid sc-link-pages');
    group.append(el('h3',title),grid);grid.append(...items.map(option));panel.append(group);
   }
   return;
  }
  const grid=el('div',null,'sc-link-grid');panel.append(grid);
  const filter=()=>{
   const items=data.products.filter(item=>foldSupportSearch(item.title).includes(foldSupportSearch(input.value)));
   grid.replaceChildren(...(items.length?items.map(option):[el('p','Məhsul tapılmadı')]));
  };
  input.oninput=()=>{state.linkPickerSearch=input.value;filter();};filter();
 };
 const open=async()=>{state.linkPickerOpen=true;panel.hidden=false;toggle.setAttribute('aria-expanded','true');panel.textContent='Yüklənir…';
  try{data=await loadSupportLinks(load);if(!panel.hidden&&state.linkPickerOpen)draw();}catch(e){panel.textContent=e.message;}
 };
 toggle.onclick=()=>{if(panel.hidden)void open();else close();};
 if(state.linkPickerOpen)queueMicrotask(()=>void open());
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();toggle.focus();}});
 form.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)close();});
 panel.addEventListener('support-link-close',close);
 return {render};
}
export function appendSupportLinks(host,refs,{staff=false,openStaffPage,loadStaffCatalog}={}){
 if(!Array.isArray(refs)||!refs.length)return;
 const list=el('div',null,'sc-link-list');list.setAttribute('aria-live','polite');host.append(list);
 const loader=loadStaffCatalog||(async()=>{
  const r=await fetch('/api/community/support/linkcatalog',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Link məlumatı alınmadı');
  return r.json();
 });
 const catalogKey=loadStaffCatalog?'staff':'public';
 const retry=()=>{
  const button=el('button','Link açılmadı. Yenidən yoxla','sc-link-chip');
  button.type='button';button.onclick=()=>void render(true);list.replaceChildren(button);
 };
 async function render(fresh=false){
  list.textContent='Link yüklənir…';
  try{
   const data=await loadSupportLinks(loader,catalogKey,fresh);
   const chips=refs.map(ref=>{
    const item=linkItem(data,ref);
    const external=staff&&item&&ref.type!=='page';
    const clickable=item&&(!staff||external||openStaffPage);
    const chip=el(external?'a':clickable?'button':'span',null,'sc-link-chip');
    chip.append(item?picture(item):bag(),el('span',(item?.title||disabledLabel(ref))+(clickable?' →':'')));
    if(external){
     chip.href=new URL(item.href,'https://mirpanel.com').href;
     chip.target='_blank';chip.rel='noopener';
    }else if(clickable){
     chip.type='button';
     if(staff)chip.onclick=()=>openStaffPage(ref.id,chip);
     else chip.onclick=async()=>{
      if(chip.disabled)return;
      chip.disabled=true;
      try{
       const fresh=ref.type!=='page'?await loadSupportLinks(loader,'public',true):data;
       const target=linkItem(fresh,ref);
       if(!target){chip.replaceWith(el('span',disabledLabel(ref),'sc-link-chip'));return;}
       if(matchMedia('(max-width:768px)').matches)document.querySelector('#aiSupportToggle[aria-expanded=true]')?.click();
       const a=el('a');a.href=target.href;document.body.append(a);a.click();a.remove();
      }catch{retry();}finally{chip.disabled=false;}
     };
    }
    return chip;
   });
   list.replaceChildren(...chips);
  }catch{retry();}
 }
 void render();
}
