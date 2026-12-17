const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
export function mountAiKnowledge(root,api){
 const section=el('details'),summary=el('summary','AI bilik bazası'),status=el('p'),form=el('form');
 section.className='ai-knowledge';status.setAttribute('role','status');form.hidden=true;
 const enabled=el('input');enabled.type='checkbox';
 const toggle=el('label','MirPanel AI aktivdir ');toggle.append(enabled);
 const list=el('div'),add=el('button','Sual–cavab əlavə et'),save=el('button','Saxla');
 add.type='button';save.type='submit';add.className=save.className='btn';
 form.append(toggle,list,add,save);section.append(summary,status,form);root.prepend(section);
 function entry(value={}){
  const row=el('fieldset');row.dataset.id=value.id||'';row.append(el('legend','Sual–cavab'));
  for(const [key,label,length,required] of [['question','Sual',220,true],['answer','Cavab',1200,true],['product','Məhsul (məs. Netflix)',120,false]]){
   const wrap=el('label',label),input=el(key==='answer'?'textarea':'input');
   input.name=key;input.required=required;input.maxLength=length;input.value=value[key]||'';wrap.append(input);row.append(wrap);
  }
  const active=el('input'),activeLabel=el('label','Aktiv ');active.type='checkbox';active.name='active';active.checked=value.active!==false;activeLabel.append(active);
  const remove=el('button','Sil');remove.type='button';remove.className='btn';remove.onclick=()=>row.remove();
  row.append(activeLabel,remove);list.append(row);return row;
 }
 add.onclick=()=>entry().querySelector('input').focus();
 let busy=false,loaded=false;
 function show(doc){
  enabled.checked=doc.enabled;list.replaceChildren();doc.entries.forEach(entry);form.hidden=false;
  status.textContent=doc.available?'':'Serverdə AI açarı əlavə edilməyib.';
 }
 section.ontoggle=async()=>{
  if(!section.open||busy||loaded)return;busy=true;status.textContent='Yüklənir…';
  try{show(await api('ai-knowledge'));loaded=true;}catch(error){status.textContent=error.message;}finally{busy=false;}
 };
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  const entries=[...list.children].map(row=>({id:row.dataset.id,active:row.querySelector('[name=active]').checked,
   ...Object.fromEntries(['question','answer','product'].map(key=>[key,row.querySelector('[name='+key+']').value]))}));
  busy=true;save.disabled=true;
  try{const doc=await api('ai-knowledge',{enabled:enabled.checked,entries});show(doc);if(doc.available)status.textContent='Saxlanıldı.';}
  catch(error){status.textContent=error.message;}finally{busy=false;save.disabled=false;}
 };
}
