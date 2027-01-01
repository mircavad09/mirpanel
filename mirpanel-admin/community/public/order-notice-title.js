import {ORDER_INFO} from './order-info-words.js?v=cb-1';
const azn=cents=>(Math.abs(Number(cents))/100).toFixed(2).replace('.',',')+' ₼';
export function orderNoticeTitle({kind,partial,lines,itemIndex,cents,reason}){
 if(kind==='info')return (ORDER_INFO[reason]||ORDER_INFO.other).title;
 if(kind==='balance')return cents<0?'Balansdan '+azn(cents)+' çıxıldı':'Balansa '+azn(cents)+' əlavə edildi';
 if(kind==='refund')return 'Geri ödəniş';
 if(kind==='wait')return 'Hesabınızın vaxtı hələ bitməyib';
 const item=kind==='completed'&&itemIndex!=null?lines?.find(line=>line.itemIndex===itemIndex):null;
 if(item?.title)return item.title+' hazırdır';
 return {paid:'Ödəniş qəbul edildi',preparing:'Sifariş hazırlanır',completed:'Sifariş tamamlandı',replacement:'Əvəzləmə · Yeni hesab',
  cancelled:partial?'Sifariş qismən ləğv edildi':'Sifariş ləğv edildi'}[kind];
}
export function orderNoticeQuote(event){
 if(event.kind==='topup')return 'Balans artırma';
 if(event.kind==='balance')return orderNoticeTitle(event);
 if(event.kind==='refund')return 'Geri ödəniş · '+azn(event.cents);
 const product=event.lines?.find(line=>line.itemIndex===event.itemIndex)?.title||event.lines?.[0]?.title;
 const kind={paid:'Sifariş',completed:'Təhvil',replacement:'Əvəzləmə'}[event.kind]||orderNoticeTitle(event);
 return kind+(product?' · '+product:'')+(event.orderCode?' · №'+event.orderCode:'');
}
