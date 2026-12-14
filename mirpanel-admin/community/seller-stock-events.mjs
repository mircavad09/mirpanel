const subscribers=new Set();

export function subscribeSellerStock(listener){
 subscribers.add(listener);
 return ()=>subscribers.delete(listener);
}

export function sellerStockChanged(){
 for(const listener of subscribers){
  try{listener();}catch{console.warn('SELLER_STOCK_SIGNAL_FAILED');}
 }
}
