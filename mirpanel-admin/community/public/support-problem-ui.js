import {prepareSupportImage,supportImageBytes} from './support-image.js?v=mobile-images-1';
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
const button=(text,fn,cls='mp-problem-button')=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
const months='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
const icon=(path,size=18)=>{const box=el('span',null,'mp-problem-icon');box.innerHTML='<svg viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';return box.firstChild;};
const icons={close:'m6 6 12 12M18 6 6 18',back:'m15 5-7 7 7 7',next:'m9 6 6 6-6 6',plus:'M12 5v14M5 12h14',box:'m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',plane:'M20.5 3.5 10.5 13.5M20.5 3.5l-6.3 17-3.7-7-7-3.7Z',done:'m5 12 4 4 10-10'};
const dayMonth=iso=>Number(iso.slice(8))+' '+months[Number(iso.slice(5,7))-1];
const endedText=o=>o.expiresOn?dayMonth(o.expiresOn)+(o.expiresOn.slice(5,7)==='04'?'də':'da')+' bitib':'';
// The short state at the right end of a row in the customer's list.
const badgeText=o=>o.state==='preparing'?'Hazırlanır':o.state==='expired'?'Bitib':o.days>0?o.days+' gün':o.days===0?'Bu gün bitir':o.expiresOn?dayMonth(o.expiresOn)+' bitir':'Aktiv';
const statusText=o=>o.state==='preparing'?'Hazırlanır':o.state==='expired'&&o.expiresOn?
 Number(o.expiresOn.slice(8))+' '+months[Number(o.expiresOn.slice(5,7))-1]+(o.expiresOn.slice(5,7)==='04'?'də':'da')+' bitib':o.expiresOn?
 (o.days>0?o.days+' gün qalıb':o.days===0?'Bu gün bitir':'Bitir: '+dayMonth(o.expiresOn)):'Təhvil verilib';
const orderNumber=order=>order.orderCode?'№'+order.orderCode:'';
const cleanPlan=s=>String(s||'').replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]/gu,'').replace(/endirim(?:li)?/giu,'').replace(/\s{2,}/g,' ').trim();
function product(order,picker=false,selected=false){
 const row=el('div',null,'mp-problem-product'),img=el('img'),info=el('div');
 const mark=el('span',[...String(order.title||'?').trim()][0]?.toLocaleUpperCase('az')||'?','mp-problem-logo');
 img.alt='';if(order.image){try{
  const url=new URL(order.image,'https://mirpanel.com/');
  if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password){
   img.onload=()=>mark.replaceChildren(img);img.src=url.href;
  }
 }catch{}}
 if(picker){
  const ended=order.state==='expired'&&endedText(order);
  info.append(el('strong',order.title),el('small',[cleanPlan(order.plan),!selected&&ended||orderNumber(order)].filter(Boolean).join(' · ')));
  const state=el('em',selected&&order.state!=='expired'&&order.state!=='preparing'?'Aktiv':badgeText(order));state.dataset.state=order.state||'active';
  row.append(mark,info,state);return row;
 }else info.append(el('strong',[order.title,order.plan].filter(Boolean).join(' · ')),el('small',[orderNumber(order),order.state==='expired'?'Müddəti bitib':statusText(order)].filter(Boolean).join(' · ')));
 row.append(mark,info);return row;
}
export async function openProblemForm({api,threadId,promptId,valid,complete}){
 if(!valid()||document.querySelector('.mp-problem-dialog[open]'))return;
 const dialog=el('dialog',null,'mp-problem-dialog'),heading=el('h2','Hansı məhsulla bağlı kömək edək?'),body=el('div',null,'mp-problem-content'),status=el('p','','mp-problem-error'),header=el('header');
 const close=button('',()=>dialog.close(),'mp-problem-close');close.append(icon(icons.close));close.setAttribute('aria-label','Bağla');
 const back=button('',()=>{if(!busy)picker();},'mp-problem-close');back.append(icon(icons.back));back.setAttribute('aria-label','Geri');back.hidden=true;
 heading.tabIndex=-1;heading.setAttribute('autofocus','');
 heading.id='problem-title';dialog.setAttribute('aria-labelledby',heading.id);
 status.setAttribute('role','status');header.append(back,heading,close);dialog.append(header,body,status);document.body.append(dialog);dialog.showModal();heading.focus();
 const urls=[];dialog.addEventListener('close',()=>{urls.forEach(URL.revokeObjectURL);dialog.remove();},{once:true});
 if(!valid()){dialog.close();return;}
 const drafts=new Map();let selected,choices,busy=false,sent=false;
 const viewport=window.visualViewport;
 const size=()=>{
  dialog.style.setProperty('--mp-problem-view',(viewport?.height||window.innerHeight)+'px');
  // On a computer the sheet rises inside the chat window.
  const chat=window.innerWidth>850?document.querySelector('#supportWidget[data-support-open=true] #aiSupportPanel')?.getBoundingClientRect():null;
  dialog.classList.toggle('is-in-chat',!!chat?.width);
  if(chat?.width)for(const [key,value] of Object.entries({left:chat.left,width:chat.width,bottom:window.innerHeight-chat.bottom,height:chat.height}))dialog.style.setProperty('--mp-chat-'+key,value+'px');
 };
 size();viewport?.addEventListener('resize',size);window.addEventListener('resize',size);dialog.addEventListener('close',()=>{viewport?.removeEventListener('resize',size);window.removeEventListener('resize',size);},{once:true});
 function picker(){
  back.hidden=true;heading.textContent='Hansı məhsulla bağlı kömək edək?';body.replaceChildren();status.textContent='';
  for(const [title,orders] of [['Aktiv',choices.filter(x=>x.state!=='expired')],
   ['Əvvəlki alışlar',choices.filter(x=>x.state==='expired').sort((a,b)=>String(b.expiresOn||'').localeCompare(String(a.expiresOn||'')))]]){
   if(!orders.length)continue;
   const group=el('div',null,'mp-problem-group');body.append(el('p',title+' · '+orders.length,'mp-problem-section'),group);
   for(const order of orders){
    const choice=button('',()=>{selected=order;form();},'mp-problem-choice');
    const chevron=icon(icons.next,15);chevron.classList.add('mp-problem-chevron');
    choice.append(product(order,true),chevron);group.append(choice);
   }
  }
  if(!choices.length)body.append(el('p','Hələ alışınız yoxdur.','mp-problem-section'));
  body.scrollTop=0;heading.focus();
 }
 function form(){
  if(!selected)return;
  if(!drafts.has(selected.id))drafts.set(selected.id,{text:'',files:[],requestId:crypto.randomUUID()});
  const draft=drafts.get(selected.id),files=draft.files;
  back.hidden=false;heading.textContent='Nə ilə bağlı kömək edək?';body.replaceChildren();status.textContent='';
  const label=el('label','Nə baş verir?'),description=el('textarea');
  description.value=draft.text;description.required=true;description.maxLength=2000;description.placeholder='Məsələn: şifrə yanlışdır yazır';label.append(description);
  const title=el('label','Ekran şəkli','mp-problem-files'),input=el('input'),thumbs=el('div',null,'mp-problem-thumbs');
  input.type='file';input.accept='image/*';input.multiple=true;input.hidden=true;title.append(el('small','ən azı 1, ən çoxu 5'),input);
  const submit=button('',async()=>{
   if(busy||!valid())return;
   if(!files.length){status.textContent='Ən azı 1 ekran şəkli əlavə edin';return;}
   if(!description.value.trim()){status.textContent='Problemi izah edin.';return;}
   busy=true;submit.disabled=true;submit.dataset.state='sending';submit.setAttribute('aria-busy','true');status.textContent='';
   try{
    for(const entry of files){
     if(!valid())throw Error('Yazışma dəyişib.');
     entry.uploaded??=(await api('upload',{threadId,clientId:entry.id,name:entry.file.name,mime:entry.file.type,base64:await supportImageBytes(entry.file)})).id;
    }
    if(!valid())throw Error('Yazışma dəyişib.');
    const result=await api('send',{threadId,clientId:draft.requestId,problemReport:true,promptId,subscriptionId:selected.id,description:description.value.trim(),files:files.map(x=>x.uploaded)});
    if(valid())complete(result);
    // Busy stays on: the sent report cannot be sent again while "Göndərildi" is shown.
    sent=true;submit.dataset.state='sent';submit.setAttribute('aria-label','Göndərildi');setTimeout(()=>dialog.close(),900);
   }catch(error){status.textContent=error.message||'Göndərilmədi. Yenidən cəhd edin.';}finally{submit.removeAttribute('aria-busy');if(!sent){busy=false;submit.disabled=false;delete submit.dataset.state;}}
  },'mp-problem-button mp-problem-send');
  {const idle=el('span','Göndər'),done=el('span','Göndərildi');idle.append(icon(icons.plane));done.prepend(icon(icons.done));done.setAttribute('aria-hidden','true');submit.append(idle,el('i'),done);submit.setAttribute('aria-label','Göndər');}
  function paint(){thumbs.replaceChildren();for(const entry of files){
   const thumb=el('div',null,'mp-problem-thumb'),img=el('img');img.src=entry.url;img.alt='Ekran şəkli';
   const remove=button('',()=>{if(busy)return;files.splice(files.indexOf(entry),1);draft.requestId=crypto.randomUUID();paint();},'mp-problem-remove');remove.append(icon(icons.close,11));remove.setAttribute('aria-label','Şəkli sil');thumb.append(img,remove);thumbs.append(thumb);
  }if(files.length<5){const add=button('',()=>input.click(),'mp-problem-add');add.append(icon(icons.plus,20));add.setAttribute('aria-label','Ekran şəkli əlavə et');thumbs.append(add);}}
  input.onchange=async()=>{
   if(busy)return;
   const selected=[...(input.files||[])];input.value='';
   busy=true;submit.disabled=true;status.textContent=selected.length?'Şəkil hazırlanır…':'';
   let warning='';
   try{
    for(const original of selected){
     if(files.length===5){warning='Maksimum 5 ekran şəkli əlavə edin.';break;}
     try{
      const file=await prepareSupportImage(original);
      if(!dialog.open||!valid())return;
      const url=URL.createObjectURL(file);urls.push(url);files.push({file,url,id:crypto.randomUUID()});draft.requestId=crypto.randomUUID();
     }catch(error){warning=error.message;}
    }
   }finally{busy=false;submit.disabled=false;status.textContent=warning;paint();}
  };
  description.oninput=()=>{draft.text=description.value;draft.requestId=crypto.randomUUID();};
  body.append(product(selected,true,true),label,title,thumbs,submit);paint();body.scrollTop=0;heading.focus();
 }
 try{status.textContent='Yüklənir…';const result=await api('thread',null,'?id='+encodeURIComponent(threadId)+'&problemPrompt='+encodeURIComponent(promptId));if(!valid()){dialog.close();return;}choices=result.orders||[];status.textContent='';picker();}
 catch(e){status.textContent=e.message||'Sifarişlər yüklənmədi.';}
}
export function problemMessage(message,{openForm,openOrder,preview,customer=false}={}){
 const report=message.problemPayload;
 if(!report||message.deleted_at)return null;
 if(report.kind==='prompt'){
  if(!openForm)return null;
  const open=button('',()=>openForm(message.id),'mp-problem-open'+(message.formSent?'':' is-calling'));open.append(icon(icons.box,17),el('span','Məhsulu seç'),icon(icons.next,15));return open;
 }
 if(report.kind!=='report')return null;
 if(customer){
  const own=el('section',null,'mp-problem-own'),content=el('div',null,'mp-problem-own-body');own.setAttribute('aria-label','Problem bildirişi');
  const files=el('div',null,'mp-problem-thumbs');for(const file of report.files||[])if(preview)files.append(preview(file));
  const head=product(report);head.querySelector('strong').textContent=report.title;head.querySelector('small').textContent=orderNumber(report);
  if(files.childElementCount)content.append(files);content.append(el('p',report.description));own.append(head,content);return own;
 }
 const card=el('section',null,'mp-problem-report');
 const title=el('strong'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','15');svg.setAttribute('height','15');svg.setAttribute('aria-hidden','true');
 path.setAttribute('d','M14 6a4 4 0 0 0-5 5L4 16a2 2 0 0 0 3 3l5-5a4 4 0 0 0 5-5l-3 3-2-2z');
 path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.75');
 svg.append(path);title.append(svg,document.createTextNode(' Problem bildirişi'));
 card.append(title,product(report),el('p',report.description));
 const images=el('div',null,'mp-problem-thumbs');for(const file of report.files||[])if(preview)images.append(preview(file));
 card.append(el('small','Ekran şəkilləri · '+(report.files?.length||0)),images);
 if(openOrder)card.append(button(['expired','preparing'].includes(report.state)?'Sifarişi aç':'Sifarişi aç → Əvəzləmə',e=>openOrder(report,e.currentTarget)));
 return card;
}
