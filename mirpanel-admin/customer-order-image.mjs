import {safeOrderImage} from './order-artwork.mjs';

// Keep the historical and current URLs separate: only the browser can tell
// whether the historical asset actually loads for this customer.
export function customerOrderImage(saved,catalog){
 const historical=safeOrderImage(saved),current=safeOrderImage(catalog);
 return {image:historical||current,imageFallback:historical&&current!==historical?current:''};
}
