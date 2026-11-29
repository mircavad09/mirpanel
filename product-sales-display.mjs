// Presentation only. Never changes persisted sales or the sitewide order counter.
export function productSalesText(count){
 return Number.isSafeInteger(count)&&count>100
  ?new Intl.NumberFormat('en-US').format(count).replaceAll(',',' ')+' dəfə satılıb':'';
}
export function paintProductSales(line,count){
 const label=productSalesText(count);line.textContent=label;line.hidden=!label;
}
