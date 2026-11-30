import {getCommunityState} from '/session-state.js?v=bounded-1';
// A UI preflight only: every mutation also enforces the rule on the server.
export async function checkoutAccess({returnTo='/sebet',preserve=()=>{}}={}){
 const state=await getCommunityState({maxAge:0});
 if(!state.ok&&state.status!==401)throw Error('Hesab məlumatı alınmadı. Yenidən cəhd edin.');
 if(!state.ok||!state.data.profile){preserve();location.assign('/hesab?next='+encodeURIComponent(returnTo));return false;}
 if(state.data.profile.emailVerified!==true){
  preserve();const {requestEmailConfirmation}=await import('./auth-forms.js?v=checkout-verified-account-1');
  await requestEmailConfirmation({checkout:true,onVerified:()=>location.assign(returnTo)});return false;
 }
 return true;
}
