import {publicCancellationReason,reasonOmitted} from './order-cancellation-info.mjs';
const spotify=o=>(o.checkout_snapshot?.items||[{productId:o.product_id}]).some(l=>l.productId==='spotify');
export const spotifyPasswordSteps=['Spotify şifrənizi sıfırlayın.','Yeni şifrə ilə Spotify-a daxil olub yoxlayın.','Düzgün məlumatlarla yenidən sifariş verin.'];
// Explicit admin classification only. Never infer a reason from legacy prose.
export function cancellationPresentationInput(input,o){
 const shortReason=typeof input?.shortReason==='string'?input.shortReason.trim():'';
 const nextSteps=typeof input?.nextSteps==='string'?input.nextSteps.trim():'';
 const reasonType=input?.reasonType||'general';
 if(shortReason.length>160||nextSteps.length>1000||!['general','spotify_password_wrong'].includes(reasonType)||reasonType==='spotify_password_wrong'&&!spotify(o))throw Object.assign(Error('Qısa səbəb və növbəti addımlar düzgün deyil.'),{status:400});
 return {shortReason,reasonType,nextSteps};
}
export function customerCancellationPresentation(o){
 const f=o.fulfillment_cancellation;if(!f)return null;
 const shortReason=publicCancellationReason(f.shortReason),nextSteps=publicCancellationReason(f.nextSteps);
 return {shortReason,reasonType:f.reasonType==='spotify_password_wrong'&&spotify(o)?'spotify_password_wrong':'general',steps:f.reasonType==='spotify_password_wrong'&&spotify(o)?spotifyPasswordSteps:nextSteps?nextSteps.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):[]};
}
// Deliberately omit free-form explanations from notification/email snippets.
export function cancellationNoticeReason(o){return reasonOmitted(o.fulfillment_cancellation)?'Təfərrüatlar sifarişinizdədir.':customerCancellationPresentation(o)?.shortReason?.replace(/(giriş kodu|PIN|OTP|CVV)\s*[:=]\s*\S+/gi,'$1: [gizlədilib]')||'Səbəb və növbəti addımlar sifarişin təfərrüatlarında göstərilir.';}
