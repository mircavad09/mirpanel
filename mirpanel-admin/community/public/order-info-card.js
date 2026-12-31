// "Şifrəniz səhvdir" and its sisters: the card the customer answers inside the chat, and the team's view of it.
// What is typed here goes only to the order's own answer address; it never becomes a chat message or a draft.
import {ORDER_INFO,ORDER_INFO_CHECKING,orderInfoReason} from './order-info-words.js?v=cb-1';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const vector=body=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+body+'</svg>';
const icons={key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',done:'<path d="M5 13l4 4L19 7"/>',
 eye:'<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'};
const words=event=>ORDER_INFO[event.reason]||ORDER_INFO[orderInfoReason(event.reason)];
export const orderInfoTitle=event=>words(event).title;
const safe=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}};
// The newest known state of one request only moves forward: an answer that is sent is never asked again.
const steps={waiting:0,sent:1,closed:2};
export const orderInfoStep=event=>steps[event.state]??0;
function field(spec){
 const label=el('label',null,'mp-info-field'),box=el('span',null,'mp-info-control'),input=el('input');
 input.name=spec.name;input.type=spec.secret?'password':spec.type||'text';input.placeholder=spec.placeholder;input.setAttribute('aria-label',spec.label);
 input.autocomplete=spec.autocomplete||'off';input.maxLength=spec.name==='note'?500:200;input.spellcheck=false;input.autocapitalize='off';box.append(input);
 if(spec.secret){
  const eye=el('button',null,'mp-info-eye');eye.type='button';eye.innerHTML=vector(icons.eye);eye.setAttribute('aria-label','Şifrəni göstər');
  eye.onclick=()=>{const hidden=input.type==='text';input.type=hidden?'password':'text';eye.setAttribute('aria-label',hidden?'Şifrəni göstər':'Şifrəni gizlət');};
  box.append(eye);
 }
 label.append(el('span',spec.label),box);return label;
}
function answerForm(event,text,send){
 const form=el('form',null,'mp-info-form'),error=el('p','','mp-info-error'),button=el('button','Göndər','mp-info-send');let sending=false;
 form.noValidate=true;form.autocomplete='off';error.setAttribute('role','alert');error.hidden=true;button.type='submit';button.disabled=!send;
 form.append(...text.fields.map(field),error,button,el('p',text.pending,'mp-info-note'));
 const say=message=>{error.textContent=message;error.hidden=!message;};
 // Holding a finger on a field is for the phone's own paste menu, not for the message menu.
 for(const type of ['contextmenu','pointerdown'])form.addEventListener(type,e=>e.stopPropagation());
 form.onsubmit=async e=>{
  e.preventDefault();if(sending||!send)return;
  const inputs=[...form.querySelectorAll('input')],values={};
  for(const input of inputs)if(input.value.trim())values[input.name]=input.value.trim();
  const empty=inputs.find(input=>!input.value.trim());
  // An account that would not open may be fixed by either of its two details.
  if(empty&&(event.reason!=='no_access'||!Object.keys(values).length)){say(event.reason==='password'?'Yeni şifrənizi yazın.':'Məlumatı yazın.');empty.focus({preventScroll:true});return;}
  sending=true;button.disabled=true;say('');
  try{await send(event,values);for(const input of inputs)input.value='';}
  catch(problem){say(problem.message||'Göndərilmədi. Yenidən cəhd edin.');}
  finally{sending=false;button.disabled=false;}
 };
 return form;
}
export function orderInfoCard(event,{admin=false,send=null}={}){
 const text=words(event),line=event.lines?.[0]||{},sent=event.state==='sent'||event.state==='closed'&&event.answered;
 const message=el('div',null,'mp-chat-order-message mp-info-message'),card=el('article',null,'mp-chat-order mp-info-card'),head=el('div',null,'mp-info-head'),icon=el('span',null,'mp-info-icon');
 message.dataset.orderChat=event.id;card.dataset.infoState=event.state;if(sent)card.dataset.infoSent='';
 if(admin)message.classList.add('is-staff');
 const name=[line.title,line.plan].filter(Boolean).join(' · '),number=event.orderCode?'№ '+event.orderCode:'';
 icon.innerHTML=vector(!admin&&sent?icons.done:event.reason==='password'?icons.key:icons.info);
 head.append(icon,el('strong',admin?'Müştəriyə göndərildi: '+text.title:sent?text.sent:text.title));card.append(head);
 if(admin){
  card.append(el('p',[name,number].filter(Boolean).join(' · '),'mp-info-product-line'));
  card.append(el('span',sent?text.received:event.state==='closed'?'Sorğu bağlanıb':text.waits,'mp-info-state'+(sent?' is-sent':event.state==='closed'?' is-closed':'')));
  if(event.state==='sent')card.append(el('p','Sifariş yenidən təhvilə qayıtdı','mp-info-note'));
  else if(event.by)card.append(el('p','Bildirdi: '+event.by,'mp-info-note'));
 }else{
  const product=el('div',null,'mp-info-product'),about=el('div');
  if(event.image){const image=el('img');image.src=event.image;image.alt='';image.loading='lazy';image.decoding='async';image.onerror=()=>image.remove();product.append(image);}
  about.append(el('strong',name||'Məhsul'));if(number)about.append(el('span','Sifariş '+number));product.append(about);card.append(product);
  if(event.state==='sent')card.append(el('p',ORDER_INFO_CHECKING,'mp-info-text'));
  else if(event.state==='closed'){if(!sent)card.append(el('p','Bu sorğu bağlanıb.','mp-info-text'));}
  else{
   if(text.text)card.append(el('p',text.text,'mp-info-text'));
   if(event.note?.length){
    const note=el('p',null,'mp-info-text mp-info-reporter');
    for(const part of event.note){const href=safe(part.href);if(href){const link=el('a',part.text);link.href=href;link.target='_blank';link.rel='noopener noreferrer';note.append(link);}else note.append(part.text||'');}
    card.append(note);
   }
   const reset=safe(event.resetLink);
   if(reset){const link=el('a','Şifrəni sıfırla','mp-info-reset');link.href=reset;link.target='_blank';link.rel='noopener noreferrer';card.append(link);}
   card.append(answerForm(event,text,send));
  }
 }
 const footer=el('small',null,'mp-info-time');
 footer.append(el('time',new Date(event.changedAt||event.at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'})));
 if(admin){const receipt=el('span','✓✓','mp-chat-order-receipt'+(event.customerRead?' is-read':''));receipt.setAttribute('aria-label',event.customerRead?'Oxundu':'Çatdırıldı');footer.append(receipt);}
 card.append(footer);message.append(card);return message;
}
