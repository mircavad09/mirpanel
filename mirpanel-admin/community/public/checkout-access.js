import {getCommunityState} from '/session-state.js?v=bounded-1';
// The header may refresh the account at the very moment of the press and replace the request in
// flight. The press is not lost: the account is simply read again (AGENTS 134).
async function currentState(){
 for(let attempt=0;;attempt++){
  try{return await getCommunityState({maxAge:0});}
  catch(error){if(error?.name!=='AbortError'||attempt>=3)throw error;}
 }
}
// A UI preflight only: every mutation also enforces the rule on the server.
export async function checkoutAccess({returnTo='/sebet',preserve=()=>{}}={}){
 const state=await currentState();
 if(!state.ok&&state.status!==401)throw Error('Hesab məlumatı alınmadı. Yenidən cəhd edin.');
 if(!state.ok||!state.data.profile){preserve();location.assign('/hesab?next='+encodeURIComponent(returnTo));return false;}
 if(state.data.profile.emailVerified!==true){
  preserve();const {requestEmailConfirmation}=await import('./auth-forms.js?v=checkout-verified-account-1');
  await requestEmailConfirmation({checkout:true,onVerified:()=>location.assign(returnTo)});return false;
 }
 return true;
}
