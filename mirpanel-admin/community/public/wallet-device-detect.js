// Which device wallet to offer: 'ios' (Apple Pay), 'android' (Google Pay) or 'desktop' (neither).
// Uses only the user agent, platform and touch points: the Epoint payment runs by redirect, so
// ApplePaySession / PaymentRequest may be missing (iPhone Chrome, in-app WebViews) and must not decide.
// Shared by the browser (every payment picker) and the server guard; keep it free of DOM access.
export function detectWalletDevice(nav=globalThis.navigator){
 const ua=String(nav?.userAgent||''),platform=String(nav?.userAgentData?.platform||nav?.platform||''),touch=Number(nav?.maxTouchPoints)||0;
 if(/Android/i.test(ua)||/^Android$/i.test(platform))return 'android';
 if(/\b(iPhone|iPad|iPod)\b/i.test(ua)||/^(iPhone|iPad|iPod|iOS)/i.test(platform))return 'ios';
 // iPadOS asks for the desktop site and reports a Mac; a real Mac has no multi-touch screen.
 if(touch>1&&(/^MacIntel$/i.test(String(nav?.platform||''))||/\bMacintosh\b/i.test(ua)))return 'ios';
 return 'desktop';
}

// Server side: only the User-Agent header is available (iPadOS desktop mode looks like a Mac there).
export function walletDeviceFromUserAgent(ua){return detectWalletDevice({userAgent:String(ua||'')});}

// Apple Pay only on iOS/iPadOS, Google Pay only on Android; other methods are not device-bound.
export function walletMethodAllowed(method,device){
 if(method==='apple-pay')return device==='ios';
 if(method==='google-pay')return device==='android';
 return true;
}

// Server guard at payment start only (never on a return or callback). The header can be faked, so this
// is a convenience check, not a security boundary. iPadOS in desktop mode sends a Mac UA with no touch
// information, so a Mac UA is not refused Apple Pay here (the page itself hides it on a real Mac).
export function walletMethodAllowedForUserAgent(method,ua){
 // No header at all (internal calls, scripts): nothing to judge by, so no guard.
 if(!String(ua||'').trim())return true;
 const device=walletDeviceFromUserAgent(ua);
 if(method==='apple-pay'&&device==='desktop'&&/\bMacintosh\b/i.test(String(ua||'')))return true;
 return walletMethodAllowed(method,device);
}
export const WALLET_DEVICE_ERROR='Bu ödəniş üsulu cihazınızda mövcud deyil';
