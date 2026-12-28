// One presentation contract for paid-pending and completed cancellations.
export const cancellationHeading='Sifariş ləğv edilsin?';
export const problemRefundHeading='Ödəniş geri qaytarılsın?';
export const refundMoney=cents=>(cents/100).toFixed(2).replace('.',',')+' ₼';
export const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};

export function cancellationMessageField(){
 const label=node('label','Səbəb (müştəri görəcək)','cancellationMessageField refundField'),input=node('textarea');
 input.name='reason';input.required=true;input.maxLength=1000;input.rows=3;input.autocomplete='off';input.spellcheck=false;
 input.addEventListener('input',()=>input.setCustomValidity(''));label.append(input);
 return {label,input};
}
// "2", "2,5" and "2.50" are amounts; anything else is null, never a guess.
export function amountCents(text){
 const match=/^\s*(\d{1,7})(?:[.,](\d{1,2}))?\s*$/.exec(text);
 return match?Number(match[1])*100+Number((match[2]||'').padEnd(2,'0')):null;
}
// The shared window: heading, facts, amount, reason, result sentence, two buttons.
export function refundWindow({heading,returnFocus=document.activeElement}){
 if(!document.querySelector('link[data-refund-dialog]')){
  const css=node('link');css.rel='stylesheet';css.href=new URL('./refund-dialog.css?v=pl-1',import.meta.url).href;css.dataset.refundDialog='';document.head.append(css);
 }
 const dialog=node('dialog',null,'refundDialog completedRefundDialog'),form=node('form');
 const title=node('h2',heading),subtitle=node('p','','refundSubtitle'),facts=node('dl'),list=node('div',null,'completedRefundLines');
 const amountLabel=node('label','Balansa qaytarılacaq məbləğ','refundField'),box=node('div',null,'refundAmount'),amount=node('input');
 const wrong=node('p','','refundWrong'),choices=node('div',null,'refundChoices'),{label:reasonLabel,input:reason}=cancellationMessageField();
 const result=node('p',null,'refundNote'),error=node('p','','refundError'),actions=node('div',null,'refundActions'),close=node('button','Geri'),submit=node('button','Ləğv et');
 dialog.setAttribute('aria-label',heading);
 // The panel's phone script must not stretch this compact window or add a second close button.
 dialog.dataset.mobileInline='';
form.noValidate=true;
 amount.name='amount';amount.type='text';amount.inputMode='decimal';amount.autocomplete='off';amount.maxLength=10;amount.placeholder='Hesablanır…';amount.readOnly=true;
 box.append(amount,node('span','₼'));amountLabel.append(box);
 wrong.setAttribute('role','alert');error.setAttribute('role','alert');choices.hidden=result.hidden=facts.hidden=true;
 close.type='button';submit.type='submit';submit.disabled=true;actions.append(close,submit);
 form.append(title,subtitle,facts,list,amountLabel,wrong,choices,reasonLabel,result,error,actions);dialog.append(form);
 document.body.append(dialog);dialog.showModal();reason.focus({preventScroll:true});
 const view={dialog,form,subtitle,facts,list,amountLabel,box,amount,wrong,choices,reasonLabel,reason,result,error,actions,close,submit,busy:false,alive:true,
  fact(name,value){const row=node('div');row.append(node('dt',name),node('dd',value));facts.append(row);facts.hidden=false;},
  lock(value){view.busy=value;close.disabled=value;reason.readOnly=value;},
  // The reason is checked here so that both windows say it the same way.
  ready(){
   if(reason.value.trim())return true;
   reason.setCustomValidity('Ləğv səbəbini yazın.');reason.reportValidity();return false;
  }};
 dialog.addEventListener('cancel',event=>{if(view.busy)event.preventDefault();});
 dialog.addEventListener('close',()=>{view.alive=false;dialog.remove();requestAnimationFrame(()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});},{once:true});
 close.onclick=()=>{if(!view.busy)dialog.close();};
 return view;
}
