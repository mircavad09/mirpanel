export function faqEditor(api){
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
  form.replaceChildren(field('İş saatı başlanğıcı',doc,'start',{type:'time'}),field('İş saatı sonu',doc,'end',{type:'time'}));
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
