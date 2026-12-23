export function orderNoticeTitle({kind,partial,lines,itemIndex}){
 const item=kind==='completed'&&itemIndex!=null?lines?.find(line=>line.itemIndex===itemIndex):null;
 if(item?.title)return item.title+' hazırdır';
 return {paid:'Ödəniş qəbul edildi',preparing:'Sifariş hazırlanır',completed:'Sifariş tamamlandı',replacement:'Əvəzləmə · Yeni hesab',
  cancelled:partial?'Sifariş qismən ləğv edildi':'Sifariş ləğv edildi'}[kind];
}
export function orderNoticeQuote(event){
 if(event.kind==='topup')return 'Balans artırma';
 const product=event.lines?.find(line=>line.itemIndex===event.itemIndex)?.title||event.lines?.[0]?.title;
 const kind={paid:'Sifariş',completed:'Təhvil',replacement:'Əvəzləmə'}[event.kind]||orderNoticeTitle(event);
 return kind+(product?' · '+product:'')+' · №'+event.orderCode;
}
