import {detectWalletDevice,walletMethodAllowed} from './wallet-device-detect.js?v=wallet-device-2';
export {detectWalletDevice};
// One rule for every payment picker (checkout, cart, top-up, "Yenidən al"): Apple Pay on iPhone/iPad,
// Google Pay on Android, neither on a computer. Card, Birbank, m10 and the balance are not device-bound.
// The options are kept for existing callers; they no longer change the result.
export async function walletDeviceSupports(method,device=globalThis){
 try{return walletMethodAllowed(method,detectWalletDevice(device?.navigator));}catch{return method!=='apple-pay'&&method!=='google-pay';}
}
