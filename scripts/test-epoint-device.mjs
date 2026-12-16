import assert from 'node:assert/strict';
import {walletDeviceSupports} from '../mirpanel-admin/community/public/wallet-device.js';
// Rule: iPhone/iPad in any browser or in-app browser -> Apple Pay; Android -> Google Pay; computer -> neither.
// Card, Birbank and m10 everywhere. ApplePaySession / PaymentRequest do not decide (Epoint runs by redirect).
const nav=(userAgent,maxTouchPoints=0,platform='')=>({navigator:{userAgent,maxTouchPoints,platform}});
const IPHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
const cases=[
 ['iPhone Safari',nav(IPHONE+' Version/18.0 Mobile/15E148 Safari/604.1',5,'iPhone'),'ios'],
 ['iPhone Chrome',nav(IPHONE+' CriOS/131.0 Mobile/15E148 Safari/604.1',5,'iPhone'),'ios'],
 ['iPhone Edge',nav(IPHONE+' EdgiOS/131.0 Mobile/15E148 Safari/604.1',5,'iPhone'),'ios'],
 ['iPhone Firefox',nav(IPHONE+' FxiOS/133.0 Mobile/15E148 Safari/604.1',5,'iPhone'),'ios'],
 ['iPhone Instagram',nav(IPHONE+' Mobile/22A Instagram 357.0',5,'iPhone'),'ios'],
 ['iPhone WhatsApp',nav(IPHONE+' Mobile/22A WhatsApp/2',5,'iPhone'),'ios'],
 ['iPhone Facebook',nav(IPHONE+' Mobile/22A [FBAN/FBIOS;FBAV/480.0]',5,'iPhone'),'ios'],
 ['iPad',nav('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Safari/605.1.15',5,'iPad'),'ios'],
 ['iPad desktop mode',nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',5,'MacIntel'),'ios'],
 ['Android Chrome',nav('Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile',5),'android'],
 ['Android WebView',nav('Mozilla/5.0 (Linux; Android 14; wv) Chrome/140.0 Mobile',5),'android'],
 ['Mac',nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',0,'MacIntel'),'desktop'],
 ['Windows',nav('Mozilla/5.0 (Windows NT 10.0) Chrome/140.0',0,'Win32'),'desktop'],
 ['Linux',nav('Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0',0,'Linux x86_64'),'desktop'],
 ['no navigator',{},'desktop']
];
let checks=0;
for(const [name,device,kind] of cases){
 // Same result with no wallet API, with a negative one, and with a throwing one.
 for(const extra of [{},{ApplePaySession:{canMakePayments:()=>false},PaymentRequest:undefined},{ApplePaySession:{canMakePayments:()=>{throw Error('unsupported context');}}}]){
  const d={...device,...extra};
  assert.equal(await walletDeviceSupports('apple-pay',d),kind==='ios',name+' Apple Pay');
  assert.equal(await walletDeviceSupports('google-pay',d),kind==='android',name+' Google Pay');
  for(const m of ['card','birbank','m10'])assert.equal(await walletDeviceSupports(m,d),true,name+' '+m);
  checks+=5;
 }
}
// Old call options no longer change the result.
assert.equal(await walletDeviceSupports('apple-pay',cases[8][1],{allowIPad:false}),true);
assert.equal(await walletDeviceSupports('apple-pay',cases[1][1],{checkoutSafari:true}),true);checks+=2;
console.log('PASS test-epoint-device',checks,'checks: iPhone/iPad any browser or in-app -> Apple Pay; Android -> Google Pay; computer -> neither; card/Birbank/m10 everywhere');
