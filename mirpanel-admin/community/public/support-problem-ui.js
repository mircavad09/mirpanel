import {prepareSupportImage,supportImageBytes} from './support-image.js?v=mobile-images-1';
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
const button=(text,fn,cls='mp-problem-button')=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
const date=value=>value?.split('-').reverse().join('.')||'—';
function product(order){
 const row=el('div',null,'mp-problem-product'),img=el('img'),info=el('div');
 const mark=el('span',[...String(order.title||'?').trim()][0]?.toLocaleUpperCase('az')||'?','mp-problem-logo');
 img.alt='';if(order.image){try{
  const url=new URL(order.image,'https://mirpanel.com/');
  if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password){
   img.onload=()=>mark.replaceChildren(img);img.src=url.href;
  }
 }catch{}}
 info.append(el('strong',[order.title,order.plan].filter(Boolean).join(' · ')),el('small','№'+order.orderCode+' · bitir '+date(order.expiresOn)));
 row.append(mark,info);return row;
}
export async function openProblemForm({api,threadId,promptId,valid,complete}){
 if(!valid()||document.querySelector('.mp-problem-dialog[open]'))return;
 const dialog=el('dialog',null,'mp-problem-dialog'),heading=el('h2','Aktiv abunəlikləriniz'),body=el('div'),status=el('p','','mp-problem-error');
 const close=button('✕',()=>dialog.close(),'mp-problem-close');close.setAttribute('aria-label','Bağla');
 heading.id='problem-title';dialog.setAttribute('aria-labelledby',heading.id);
 status.setAttribute('role','status');dialog.append(close,heading,body,status);document.body.append(dialog);dialog.showModal();
 const urls=[];dialog.addEventListener('close',()=>{urls.forEach(URL.revokeObjectURL);dialog.remove();},{once:true});
 if(!valid()){dialog.close();return;}
 let selected,choices,files=[],busy=false,requestId=crypto.randomUUID();
 function picker(){
  heading.textContent='Aktiv abunəlikləriniz';body.replaceChildren();
  const next=button('Davam et',form);next.disabled=!selected;
  for(const order of choices){
   const choice=button('',()=>{selected=order;picker();},'mp-problem-choice');
   choice.setAttribute('aria-pressed',String(order===selected));choice.append(product(order));body.append(choice);
  }
  if(!choices.length)body.append(el('p','Aktiv sifariş tapılmadı.'));
  body.append(next);
 }
 function form(){
  if(!selected)return;heading.textContent='Problem formu';body.replaceChildren();
  const label=el('label','Problemi izah edin *'),description=el('textarea');
  description.required=true;description.maxLength=2000;description.placeholder='Məsələn: Hesaba girəndə "şifrə yanlışdır" yazır';label.append(description);
  const title=el('label','Ekran şəkilləri * (ən azı 1)'),input=el('input'),thumbs=el('div',null,'mp-problem-thumbs');
  input.type='file';input.accept='image/*';input.multiple=true;input.hidden=true;title.append(input);
  const submit=button('Göndər',async()=>{
   if(busy||!valid())return;
   if(!files.length){status.textContent='Ən azı 1 ekran şəkli əlavə edin';return;}
   if(!description.value.trim()){status.textContent='Problemi izah edin.';return;}
   busy=true;submit.disabled=true;status.textContent='Göndərilir…';
   try{
    for(const entry of files){
     if(!valid())throw Error('Yazışma dəyişib.');
     entry.uploaded??=(await api('upload',{threadId,clientId:entry.id,name:entry.file.name,mime:entry.file.type,base64:await supportImageBytes(entry.file)})).id;
    }
    if(!valid())throw Error('Yazışma dəyişib.');
    const result=await api('send',{threadId,clientId:requestId,problemReport:true,promptId,subscriptionId:selected.id,description:description.value.trim(),files:files.map(x=>x.uploaded)});
    if(valid())complete(result);dialog.close();
   }catch(error){status.textContent=error.message||'Göndərilmədi. Yenidən cəhd edin.';}finally{busy=false;submit.disabled=false;}
  });
  function paint(){thumbs.replaceChildren();for(const entry of files){
   const thumb=el('div',null,'mp-problem-thumb'),img=el('img');img.src=entry.url;img.alt='Ekran şəkli';
   const remove=button('✕',()=>{if(busy)return;files=files.filter(x=>x!==entry);requestId=crypto.randomUUID();paint();},'mp-problem-remove');remove.setAttribute('aria-label','Şəkli sil');thumb.append(img,remove);thumbs.append(thumb);
  }if(files.length<5){const add=button('+',()=>input.click(),'mp-problem-add');add.setAttribute('aria-label','Ekran şəkli əlavə et');thumbs.append(add);}}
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
      const url=URL.createObjectURL(file);urls.push(url);files.push({file,url,id:crypto.randomUUID()});requestId=crypto.randomUUID();
     }catch(error){warning=error.message;}
    }
   }finally{busy=false;submit.disabled=false;status.textContent=warning;paint();}
  };
  description.oninput=()=>{requestId=crypto.randomUUID();};body.append(product(selected),label,title,thumbs,submit,button('Geri',picker,'mp-problem-secondary'));paint();
 }
 try{status.textContent='Yüklənir…';const result=await api('thread',null,'?id='+encodeURIComponent(threadId)+'&problemPrompt='+encodeURIComponent(promptId));if(!valid()){dialog.close();return;}choices=result.orders||[];status.textContent='';picker();}
 catch(e){status.textContent=e.message||'Sifarişlər yüklənmədi.';}
}
export function problemMessage(message,{openForm,openOrder,preview}={}){
 const report=message.problemPayload;
 if(!report||message.deleted_at)return null;
 if(report.kind==='prompt')return openForm?button('Məhsulu seçin',()=>openForm(message.id)):null;
 if(report.kind!=='report')return null;
 const card=el('section',null,'mp-problem-report');
 card.append(el('strong','🛠 Problem bildirişi'),product(report),el('p',report.description));
 const images=el('div',null,'mp-problem-thumbs');for(const file of report.files||[])if(preview)images.append(preview(file));
 card.append(el('small','Ekran şəkilləri · '+(report.files?.length||0)),images);
 if(openOrder)card.append(button('Sifarişi aç → Əvəzləmə',e=>openOrder(report,e.currentTarget)));
 return card;
}
