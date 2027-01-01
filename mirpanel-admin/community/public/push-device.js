// This browser's own notification state. Profilim and the chat switch both use it, so they never disagree.
const encoded=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
export const pushSupported=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
// Apple phones offer notifications only to a site opened from the home screen.
export function needsHomeScreen(){
 const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1;
 return apple&&!(navigator.standalone===true||matchMedia('(display-mode: standalone)').matches);
}
export function pushObstacle(){
 if(needsHomeScreen())return 'iPhone-da əvvəlcə saytı ana ekrana əlavə edin';
 if(!pushSupported())return 'Bu brauzer bildirişləri dəstəkləmir';
 return Notification.permission==='denied'?'Brauzer bildirişləri bağlayıb. İcazəni brauzerin ayarlarından açın':'';
}
export async function currentSubscription(){
 if(!pushSupported())return null;
 const registration=await navigator.serviceWorker.getRegistration('/');
 return await registration?.pushManager.getSubscription()||null;
}
export async function subscribeDevice(publicKey){
 const registration=await navigator.serviceWorker.register('/support-push-worker.js',{scope:'/'});await navigator.serviceWorker.ready;
 const options={userVisibleOnly:true,applicationServerKey:encoded(publicKey)};
 const old=await registration.pushManager.getSubscription();
 if(!old)return registration.pushManager.subscribe(options);
 const key=old.options?.applicationServerKey,same=!key||String(new Uint8Array(key))===String(options.applicationServerKey);
 if(same)return old;
 await old.unsubscribe();return registration.pushManager.subscribe(options);
}
export const pushChanged=source=>window.dispatchEvent(new CustomEvent('mirpanel:push-changed',{detail:{source}}));
