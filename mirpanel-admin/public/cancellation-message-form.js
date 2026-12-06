// One presentation contract for paid-pending and completed cancellations.
export const cancellationHeading='Sifariş ləğv edilsin?';
export function cancellationMessageField(){
 const label=document.createElement('label'),input=document.createElement('textarea');
 label.className='cancellationMessageField';label.append('Ləğv səbəbi — müştəriyə göndəriləcək mesaj');
 input.name='reason';input.required=true;input.maxLength=1000;input.rows=7;input.autocomplete='off';input.spellcheck=false;
 input.addEventListener('input',()=>input.setCustomValidity(''));label.append(input);
 return {label,input};
}
