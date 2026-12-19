export function faqEditor(api,{showHours=true}={}){
 const section=document.createElement('details'),title=document.createElement('summary'),form=document.createElement('form'),status=document.createElement('p');
 title.textContent='Çat FAQ';section.className='ps-faq-editor';status.setAttribute('role','status');section.append(title,form,status);
 let doc,loading=false;
 const element=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const button=(text,fn)=>{const b=element('button',text);b.type='button';b.onclick=fn;return b;};
 const field=(text,item,key,{type='text',max}={})=>{
  const label=element('label',text),input=element(type==='textarea'?'textarea':'input');
  if(type!=='textarea')input.type=type;
  input.value=item[key]||'';input.required=true;if(max)input.maxLength=max;
  input.oninput=()=>item[key]=input.value;label.append(input);return label;
 };
 function controls(list,index){
  const move=step=>{const next=index+step;if(!list[next])return;[list[index],list[next]]=[list[next],list[index]];render();};
  const up=button('↑',()=>move(-1)),down=button('↓',()=>move(1));
  up.disabled=index===0;down.disabled=index===list.length-1;up.setAttribute('aria-label','Yuxarı');down.setAttribute('aria-label','Aşağı');
  return [up,down,button('Sil',()=>{list.splice(index,1);render();})];
 }
 function render(){
  form.replaceChildren();
  if(showHours)form.append(field('İş saatı başlanğıcı',doc,'start',{type:'time'}),field('İş saatı sonu',doc,'end',{type:'time'}));
  for(const [i,c] of doc.categories.entries()){
   const group=element('fieldset');group.append(element('legend','Kateqoriya '+(i+1)),field('Emoji və ad',c,'name',{max:100}),...controls(doc.categories,i));
   for(const [j,q] of c.questions.entries()){
    const question=element('div');question.append(field('Sual',q,'question',{max:220}),field('Cavab',q,'answer',{type:'textarea',max:3000}),...controls(c.questions,j));group.append(question);
   }
   group.append(button('Sual əlavə et',()=>{c.questions.push({question:'',answer:''});render();}));form.append(group);
  }
  const save=element('button','Saxla');save.type='submit';
  form.append(button('Kateqoriya əlavə et',()=>{doc.categories.push({name:'',questions:[]});render();}),save);
 }
 section.ontoggle=async()=>{if(!section.open||doc||loading)return;loading=true;try{doc=await api('faq');render();status.textContent='';}catch(e){status.textContent=e.message;}finally{loading=false;}};
 form.onsubmit=async e=>{e.preventDefault();const save=form.querySelector('[type=submit]');save.disabled=true;
  try{doc=await api('faq',doc);render();status.textContent='Saxlanıldı.';}catch(e){status.textContent=e.message;}finally{save.disabled=false;}
 };
 return section;
}
export function aiKnowledgeEditor(api){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const section=el('details'),form=el('form'),status=el('p');
 section.className='ps-faq-editor';form.dataset.adminPreserve='';status.setAttribute('role','status');
 section.append(el('summary','AI bilik bazası'),form,status);
 let data,busy=false;
 const button=(text,run)=>{const n=el('button',text);n.type='button';n.onclick=run;return n;};
 const field=(label,obj,key,kind='input',max=200)=>{
  const wrap=el('label',label),n=el(kind);n.maxLength=max;n.required=key!=='product';
  n.value=obj[key]||'';n.oninput=()=>obj[key]=n.value;wrap.append(n);return wrap;
 };
 function toggle(label,obj,key){
  const n=el('input'),wrap=el('label');n.type='checkbox';n.checked=obj[key];n.onchange=()=>obj[key]=n.checked;
  wrap.append(n,label);return wrap;
 }
 function paint(){
  form.replaceChildren(toggle('MirPanel AI aktivdir',data,'enabled'));
  if(!data.configured)form.append(el('p','API açarı yoxdur. Mesajlar operatora gedir.'));
  data.entries.forEach((entry,i)=>{
   const block=el('fieldset');block.append(el('legend','Sual '+(i+1)),
    field('Sual',entry,'question'),field('Cavab',entry,'answer','textarea',1500),
    field('Məhsul (istəyə görə)',entry,'product','input',80),toggle('Aktiv',entry,'active'),
    button('Sil',()=>{data.entries.splice(i,1);paint();}));form.append(block);
  });
  const save=el('button','Saxla');save.type='submit';
  const add=button('Sual əlavə et',()=>{data.entries.push({question:'',answer:'',product:null,active:true});paint();});
  add.disabled=data.entries.length>=50;form.append(add,save);
 }
 section.ontoggle=async()=>{if(!section.open||data||busy)return;busy=true;try{data=await api('ai-knowledge');paint();}catch(e){status.textContent=e.message;}finally{busy=false;}};
 form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const save=form.querySelector('[type=submit]');save.disabled=true;
  try{data=await api('ai-knowledge',{enabled:data.enabled,entries:data.entries});form.reset();paint();status.textContent='Saxlanıldı.';}catch(e){status.textContent=e.message;}finally{busy=false;save.disabled=false;}
 };
 return section;
}
