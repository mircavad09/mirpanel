import {faqEditor,aiKnowledgeEditor} from './support-faq-admin.js?v=human-support-1';

const el=(tag,content)=>{const n=document.createElement(tag);if(content)n.textContent=content;return n;};
export function mountSupportAI(root,api){
 const heading=el('h2','MirPanel AI'),icon=el('img');
 icon.src='/community-assets/mirpanel-ai-logo.svg';icon.alt='';icon.width=28;icon.height=28;heading.prepend(icon);
 const mode=el('section'),modeLabel=el('span','Müştəri AI-si'),toggle=el('button','Yüklənir…'),modeStatus=el('span');
 mode.className='support-ai-mode';toggle.type='button';toggle.className='btn';toggle.disabled=true;
 toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','Müştəri AI-si');modeStatus.setAttribute('role','status');
 mode.append(modeLabel,toggle,modeStatus);
 let enabled=false;
 function paintMode(data){enabled=data.enabled===true;toggle.textContent=enabled?'Aktiv':'Deaktiv';toggle.setAttribute('aria-checked',String(enabled));toggle.disabled=false;}
 void api('ai-knowledge').then(paintMode).catch(error=>{toggle.textContent='Ayara bax';modeStatus.textContent=error.message;toggle.disabled=false;});
 toggle.onclick=async()=>{
  toggle.disabled=true;modeStatus.textContent='';
  try{paintMode(await (toggle.hasAttribute('aria-checked')?api('ai-knowledge',{customerEnabled:!enabled}):api('ai-knowledge')));}
  catch(error){modeStatus.textContent=error.message;}
  finally{toggle.disabled=false;}
 };
 const nav=el('nav');nav.setAttribute('aria-label','MirPanel AI ayarları');
 const pane=el('div');
 const knowledge=aiKnowledgeEditor(api),faq=faqEditor(api,{showHours:false});
 const panels=new Map();
 function openEditor(editor){editor.open=true;return editor;}
 function section(action,paint){
  const host=el('section'),status=el('p','Yüklənir…');
  status.setAttribute('role','status');host.append(status);
  void api(action).then(data=>{status.textContent='';paint(host,status,data);}).catch(e=>{status.textContent=e.message;});
  return host;
 }
 function form(host,status,save){
  const node=el('form'),button=el('button','Saxla');button.type='submit';button.className='btn primary';
  node.onsubmit=async e=>{e.preventDefault();button.disabled=true;try{await save(node);status.textContent='Saxlanıldı.';}catch(error){status.textContent=error.message;}finally{button.disabled=false;}};
  host.append(node);return {node,button};
 }
 const sections=[
  ['AI bilik bazası',()=>openEditor(knowledge)],['Çat FAQ',()=>openEditor(faq)],
  ['Bot cavabları',()=>section('config',(host,status,doc)=>{
   const {node,button}=form(host,status,async n=>{
    doc=await api('config',{version:doc.version,topics:doc.topics.map(x=>({id:x.id,answer:n.elements[x.id].value}))});
   });
   for(const topic of doc.topics){
    const label=el('label',topic.label),input=el('textarea');input.name=topic.id;input.value=topic.answer;input.required=true;input.maxLength=2000;
    label.append(input);node.append(label);
   }
   node.append(button);
  })],
  ['İş saatları',()=>section('ai-knowledge',(host,status,doc)=>{
   const {node,button}=form(host,status,async n=>{
    doc=await api('ai-knowledge',{...await api('ai-knowledge'),hours:{start:n.elements.start.value,end:n.elements.end.value}});
   });
   for(const [name,title] of [['start','Başlanğıc'],['end','Son']]){
    const label=el('label',title+' (Bakı vaxtı)'),input=el('input');input.type='time';input.name=name;input.value=doc.hours[name];input.required=true;
    label.append(input);node.append(label);
   }
   node.append(button);
  })],
  ['Statistika',()=>section('ai-stats',(host,_status,rows)=>{
   for(const row of rows){
    host.append(el('h3',row.period==='today'?'Bu gün':'Bu ay'));
    const list=el('dl');
    for(const [label,value] of [['AI cavabı',row.answered],['Operatora ötürülən',row.handoffs],['Uğursuz cəhd',row.failures],['Təxmini xərc',row.costUsd==null?'Tarif sazlanmayıb':row.costUsd.toFixed(4)+' USD']])
     list.append(el('dt',label),el('dd',String(value)));
    host.append(list);
   }
  })]
 ];
 function select(index){
  const [label,build]=sections[index];
  if(!panels.has(label)||label==='Statistika')panels.set(label,build());
  pane.replaceChildren(panels.get(label));
  for(const [i,b] of [...nav.children].entries())b.setAttribute('aria-pressed',String(i===index));
 }
 sections.forEach(([label],i)=>{const b=el('button',label);b.type='button';b.className='btn';b.onclick=()=>select(i);nav.append(b);});
 root.replaceChildren(heading,mode,nav,pane);root.classList.add('support-ai-admin');select(0);
}
