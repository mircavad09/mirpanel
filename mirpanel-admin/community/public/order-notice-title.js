export function orderNoticeTitle({kind,partial,lines,itemIndex}){
 const item=kind==='completed'&&itemIndex!=null?lines?.find(line=>line.itemIndex===itemIndex):null;
 if(item?.title)return item.title+' hazırdır';
 return {paid:'Ödəniş qəbul edildi',preparing:'Sifariş hazırlanır',completed:'Sifariş tamamlandı',replacement:'Əvəzləmə · Yeni hesab',
  cancelled:partial?'Sifariş qismən ləğv edildi':'Sifariş ləğv edildi'}[kind];
}
export function orderNoticeQuote(event){
 return orderNoticeTitle(event)+' · №'+event.orderCode;
}
