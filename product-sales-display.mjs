// Presentation only. Never changes persisted sales or the sitewide order counter.
export function productSalesText(count){
 return Number.isSafeInteger(count)&&count>100
  ?new Intl.NumberFormat('en-US').format(count).replaceAll(',',' ')+'+ dəfə satılıb':'';
}
export function paintDetailSales(line,count){
 line.replaceChildren();line.hidden=!(Number.isSafeInteger(count)&&count>=0);if(line.hidden)return;
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('width','18');icon.setAttribute('height','18');icon.setAttribute('aria-hidden','true');icon.style.cssText='fill:none;stroke:#59dfa3;stroke-width:2;vertical-align:middle;margin-right:6px';
 icon.innerHTML='<path d="m3 17 6-6 4 4 8-10M15 5h6v6"/>';
 line.append(icon,document.createTextNode('Bu məhsul '+String(count).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+'+ dəfə uğurla satılıb'));
}
export function paintProductSales(line,count){
 const label=productSalesText(count);line.textContent=label;line.hidden=!label;
}
