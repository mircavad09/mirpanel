// BR-1: when a replacement really changes something. Paid orders and admin-bound accounts share these rules.
import {checkoutFields} from './public/checkout-fields.js';
import {asksOwnLogin} from '../customer-order-inputs.mjs';
import {planKey} from '../payment-profit.mjs';

export const sameLoginMessage='Yeni məlumat köhnə ilə eynidir. Şifrəni və ya otağı dəyişin.';
export const stockLoginMessage='Bu e-poçt stoka bağlıdır və hazırda seçilə bilmir.';
export const stockRoomMessage='Bu otaq stoka bağlıdır və hazırda seçilə bilmir.';
export const fold=value=>String(value??'').trim().toLowerCase();
export const roomKey=value=>String(value??'').trim().normalize('NFC').toLowerCase();
const text=value=>String(value??'');
export const sameLogin=(a,b)=>fold(a.email)===fold(b.email)&&text(a.password)===text(b.password)&&
 roomKey(a.roomName)===roomKey(b.roomName)&&text(a.roomCode).trim()===text(b.roomCode).trim();

const ready=x=>x?.accountType==='ready_account'||x?.deliveryType==='ready_account'||!!x?.readyStock||!!x?.roomStock;
const customer=x=>x?.deliveryType==='customer_account';
// The customer gives the login of an own account: the order says so, else the product's own form does.
// The product name is never read.
export function ownAccountSale(item,product){
 if(ready(item))return false;
 if(customer(item))return true;
 if(item?.fields?.length||!product)return asksOwnLogin(item?.fields);
 const key=String(item?.sourcePlanKey??''),plan=product.plans?.find((x,i)=>String(planKey(x,i))===key);
 if(ready(product)||ready(plan))return false;
 return customer(product)||customer(plan)||asksOwnLogin(checkoutFields(product,plan||{}));
}
