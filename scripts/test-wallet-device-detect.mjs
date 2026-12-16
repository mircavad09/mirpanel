// T1–T3: detectWalletDevice; T5: server guard at payment start (Epoint transport mocked, synthetic data only).
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {detectWalletDevice,walletMethodAllowedForUserAgent,WALLET_DEVICE_ERROR} from '../mirpanel-admin/community/public/wallet-device-detect.js';
import {walletDeviceSupports} from '../mirpanel-admin/community/public/wallet-device.js';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const UA={
 iphoneSafari:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
 iphoneChrome:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
 iphoneInstagram:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 662046913)',
 ipadDesktop:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
 androidChrome:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
 samsung:'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
 windowsChrome:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
 macSafari:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
 linuxFirefox:'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'
};
// T1
for(const [name,nav] of [['iPhone Safari',{userAgent:UA.iphoneSafari,platform:'iPhone',maxTouchPoints:5}],['iPhone Chrome (CriOS)',{userAgent:UA.iphoneChrome,platform:'iPhone',maxTouchPoints:5}],['iPhone Instagram WebView',{userAgent:UA.iphoneInstagram,platform:'iPhone',maxTouchPoints:5}],['iPad (MacIntel + 5 touch points)',{userAgent:UA.ipadDesktop,platform:'MacIntel',maxTouchPoints:5}]])
 eq(detectWalletDevice(nav),'ios',name);
// No ApplePaySession at all (iPhone Chrome / WebView / redirect flow): Apple Pay is still offered.
eq(await walletDeviceSupports('apple-pay',{navigator:{userAgent:UA.iphoneChrome,platform:'iPhone',maxTouchPoints:5}}),true,'no ApplePaySession needed');
eq(await walletDeviceSupports('google-pay',{navigator:{userAgent:UA.iphoneSafari,platform:'iPhone',maxTouchPoints:5}}),false);
console.log('PASS T1 ios');
// T2
eq(detectWalletDevice({userAgent:UA.androidChrome,platform:'Linux armv81',maxTouchPoints:5,userAgentData:{platform:'Android'}}),'android');
eq(detectWalletDevice({userAgent:UA.samsung,platform:'Linux armv8l',maxTouchPoints:5}),'android');
eq(await walletDeviceSupports('google-pay',{navigator:{userAgent:UA.samsung,maxTouchPoints:5}}),true);
eq(await walletDeviceSupports('apple-pay',{navigator:{userAgent:UA.androidChrome,maxTouchPoints:5}}),false);
console.log('PASS T2 android');
// T3
for(const nav of [{userAgent:UA.windowsChrome,platform:'Win32',maxTouchPoints:0,userAgentData:{platform:'Windows'}},{userAgent:UA.macSafari,platform:'MacIntel',maxTouchPoints:0},{userAgent:UA.linuxFirefox,platform:'Linux x86_64',maxTouchPoints:0}]){
 eq(detectWalletDevice(nav),'desktop',nav.platform);
 for(const m of ['apple-pay','google-pay'])eq(await walletDeviceSupports(m,{navigator:nav}),false,m+' on '+nav.platform);
 for(const m of ['card','birbank','m10'])eq(await walletDeviceSupports(m,{navigator:nav}),true,m+' unchanged');
}
console.log('PASS T3 desktop');
// T5 guard rules
eq(walletMethodAllowedForUserAgent('apple-pay',UA.windowsChrome),false);
eq(walletMethodAllowedForUserAgent('google-pay',UA.iphoneSafari),false);
eq(walletMethodAllowedForUserAgent('apple-pay',UA.iphoneChrome),true);
eq(walletMethodAllowedForUserAgent('google-pay',UA.samsung),true);
eq(walletMethodAllowedForUserAgent('card',UA.windowsChrome),true);
eq(walletMethodAllowedForUserAgent('apple-pay',UA.ipadDesktop),true,'iPad desktop mode is not refused');
// T5 through the shop (product checkout / cart / "Yenidən al" use startProductPayment and checkout).
const {shopFixture}=await import('./shop-test-fixture.mjs');const {createShop}=await import('../mirpanel-admin/shop.mjs');
process.env.MIRPANEL_CART_V2_TEST='1';
Object.assign(process.env,{EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic-direct-public',EPOINT_PRIVATE_KEY:'synthetic-private',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_GOOGLE_PAY_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true',EPOINT_M10_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'});
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id}=f,owner='a'.repeat(64);
try{
 const {ensureEpointPurchases}=await import('../mirpanel-admin/epoint-purchase.mjs');const {saveReadyStock}=await import('../mirpanel-admin/community/ready-stock.mjs');const {createPaymentSecurity}=await import('../mirpanel-admin/payment-security.mjs');const {signature}=await import('../mirpanel-admin/employee-security.mjs');
 await ensureEpointPurchases(pool);await pool.query(f.db.read('mirpanel-admin/community/payment-history-number-migration.sql'));await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
 await saveReadyStock(pool,createPaymentSecurity(config),config.tokenSecret,f.catalog,'synthetic',{productId:'ordinary',index:0,planSignature:signature(f.catalog.products[0].plans[0]),requestId:id(),autoWallet:true,messages:Array.from({length:6},(_,i)=>'Synthetic isolated account '+i)});
 let calls=0;const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:async (url,init)=>{if(!url.endsWith('token/payment'))return Response.json({});calls++;const p=JSON.parse(Buffer.from(new URLSearchParams(init.body).get('data'),'base64').toString());
  return Response.json({status:'success',payment:{merchant_order_id:p.order_id,total:Number(p.amount),transaction:'synthetic_tx_'+calls,widget_url:'https://epoint.az/synthetic-widget'}});}});
 const req=ua=>({user:'a',headers:{'user-agent':ua}});
 const quote=await shop.quote({user:'a'},[{productId:'ordinary',planIndex:0,quantity:1}],owner);
 const item={productId:'ordinary',planIndex:0,quantity:1,termsVersion:quote.items[0].termsVersion};
 const body=method=>({items:[item],epointMethod:method,requestId:id(),expectedTotalCents:500,consentAccepted:true});
 for(const [ua,method] of [[UA.windowsChrome,'apple-pay'],[UA.windowsChrome,'google-pay'],[UA.androidChrome,'apple-pay'],[UA.iphoneSafari,'google-pay']]){
  await assert.rejects(shop.startProductPayment(req(ua),owner,body(method)),e=>e.status===400&&e.message===WALLET_DEVICE_ERROR);checks++;
  await assert.rejects(shop.checkout(req(ua),owner,{...body(method),mode:'epoint'}),e=>e.status===400&&e.message===WALLET_DEVICE_ERROR);checks++;
 }
 eq(calls,0,'refused before Epoint is called');
 eq(Number((await pool.query('select count(*) n from epoint_purchases')).rows[0]?.n??0),0);
 const ios=await shop.startProductPayment(req(UA.iphoneChrome),owner,body('apple-pay'));assert.ok(ios.id,JSON.stringify(ios));checks++;eq(calls,1,'iOS + Apple Pay reaches the (mocked) Epoint call');
 const before=calls;
 await pool.query("update mirpanel_community.epoint_purchases set state=state where false").catch(()=>{});
 await pool.query("insert into wallet_accounts(user_id,cents) values('b',0) on conflict do nothing").catch(()=>{});
 const android=await shop.startProductPayment({user:'b',headers:{'user-agent':UA.samsung}},owner,body('google-pay'));assert.ok(android.id,JSON.stringify(android));checks++;eq(calls,2,'Android + Google Pay reaches the (mocked) Epoint call');
 console.log('PASS T5 server guard (epoint mock calls '+before+')');
}finally{await f.close?.();}
console.log('test-wallet-device-detect PASS',checks);
