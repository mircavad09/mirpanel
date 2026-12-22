const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
export const foldSupportSearch=value=>String(value||'').toLowerCase().replace(/ə/g,'e').replace(/ı/g,'i').normalize('NFD').replace(/\p{M}/gu,'');
const catalogCache=new Map();
window.addEventListener('mirpanel:product-catalog-loaded',()=>catalogCache.delete('staff'));
export async function loadSupportLinks(loader,key='staff',fresh=false){
 const old=catalogCache.get(key);
 if(!fresh&&old&&Date.now()-old.at<300000)return old.promise;
 const entry={at:Date.now(),promise:Promise.resolve().then(loader)};
 catalogCache.set(key,entry);try{return await entry.promise;}catch(e){if(catalogCache.get(key)===entry)catalogCache.delete(key);throw e;}
}
const bag=()=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width','17');s.setAttribute('height','17');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.7');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d','M5 8h14l1 13H4zM9 9V6a3 3 0 0 1 6 0v3');s.append(p);return s;};
function picture(item){
 const box=el('span',null,'sc-link-picture');
 if(item.type==='page'){box.append(bag());return box;}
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
  const grid=el('div',null,'sc-link-grid '+(tab==='pages'?'sc-link-pages':''));panel.append(grid);
  const filter=()=>{grid.replaceChildren();const items=(data?.[tab]||[]).filter(item=>foldSupportSearch(item.title).includes(foldSupportSearch(input.value)));
   for(const item of items){const b=el('button');b.type='button';b.append(picture(item),el('span',item.title));if(item.price!=null)b.append(el('small',item.price.toFixed(2).replace('.',',')+' ₼'));b.onclick=()=>{if(state.edit||state.problemPrompt)return;if(state.links?.some(x=>x.id===item.id&&x.type===item.type)){close();return;}if((state.links?.length||0)>=3){error('Bir mesajda ən çox 3 link göndərilə bilər.');return;}state.links=[...(state.links||[]),item];changed();paint();close();};grid.append(b);}
   if(!items.length)grid.append(el('p','Məhsul tapılmadı'));
  };input.oninput=()=>{state.linkPickerSearch=input.value;filter();};filter();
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
export function appendSupportLinks(host,refs,{staff=false}={}){
 if(!Array.isArray(refs)||!refs.length)return;
 const list=el('div',null,'sc-link-list');host.append(list);
 const loader=async()=>{const r=await fetch('/api/community/support/linkcatalog',{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error('Link məlumatı alınmadı');return r.json();};
 void loadSupportLinks(loader,'public').then(data=>{
  for(const ref of refs){const item=[...data.products,...data.pages].find(x=>x.type===ref.type&&x.id===ref.id);
   const chip=el(staff?'span':'button',null,'sc-link-chip');if(!staff)chip.type='button';chip.append(item?picture(item):bag(),el('span',(item?.title||'Bu məhsul hazırda satışda deyil')+(item?' →':'')));
   if(!staff)chip.onclick=async()=>{try{const fresh=ref.type==='product'?await loadSupportLinks(loader,'public',true):data;const target=[...fresh.products,...fresh.pages].find(x=>x.type===ref.type&&x.id===ref.id);if(!target){chip.textContent='Bu məhsul hazırda satışda deyil';return;}if(matchMedia('(max-width:768px)').matches)document.querySelector('#aiSupportToggle[aria-expanded=true]')?.click();const a=el('a');a.href=target.href;document.body.append(a);a.click();a.remove();}catch{chip.textContent='Link məlumatı alınmadı';}};
   list.append(chip);
  }
 }).catch(()=>{list.textContent='Link məlumatı alınmadı';});
}
