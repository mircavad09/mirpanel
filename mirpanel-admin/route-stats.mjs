// Which addresses load the database: one line a minute with fixed address templates and numbers only.
// A part of the address is written only when it is one of the server's own words below; anything else (an id,
// a name, an e-mail, a code) becomes ":x". Query strings never reach this file.
const WORDS=new Set(`accept access-history account-archive account-control account-overview account-panel accounts acknowledge action activity admin adopt ai-knowledge ai-
stats allocation api api-integrations apple-checkout approve assist assist-context audit auth availability avatar backgrounds balance balans ban
banner-draft batch-contacted bind bot-ask bot-data bot-delete bot-reference bulk bulk-delete bulk-delete-item callback cancel cancel-fulfillment
canli-destek capabilities capcut cart-select catalog categories chat chat-langs check checkout claim claims close close-topup-reservation codes
collect community complete completed-orders completed-refund config confirm confirmation contacted context count counts credentials credit customer
customer-view dashboard debit decline delete deliver deliver-unit delivered-accounts delivery delivery-recheck delivery-recovery deploy-status destek-
isci details diagnostics disable discard draft drafts edit egress-stats email employee employee-stock empty end epinby epinby-account epinby-catalog
epinby-categories epinby-package-cost epinby-read epinby-save epoint events evidence exchange existing-quote expenses expire expiry extend faq fault
file free games generate-user-password get-session gift-status google google-pay-preview group-availability handoff health healthz heartbeat hesab
hide history home-featured homepage-banners hours identity image import influencer influencer-catalog influencer-gifts influencer-preview influencer-
view info-requests initialize inspect instruction-image intake internal inventory invite isci isci-stok-maas komanda lang leave linkcatalog list load
login logout mail-monitor manage manual-stock mark marketing me media message messages method methods moderate move mute my-orders netflix netflix-
accounts netflix-extend netflix-registry netflix-table note notifications open operation options order order-actors order-chat order-mail-webhook
order-renewals orders owner owner-login panel panel-services pass password payment payment-abandon payment-backgrounds payment-bank-backgrounds
payment-cost-backfill payment-cost-backfill-preview payment-costs payment-emails payment-history payment-inventory payment-methods payment-monthly-
reports payment-orders payment-ready-stock payment-review-token payment-sale-state payment-selection payment-settings payment-stock-report payments
pending-image permission permission-all permissions personal-replies pin ping plan player-name policy preferences prepare presence present preview
prices problem problem-account problem-account-works problem-action problem-choices problem-delete problem-feed problem-file problem-image problem-
products problem-save problem-share problems procurement-cost product product-orders product-request product-sales products profil profile profile-
avatar profile-cover profile-media profile-push profile-summary pubg-uc-preview public-group purchase-privacy push qrup quick-questions quote react
read ready ready-message recall receipt receipt-probe receipts recent-purchases record recovery redirect-owner register reject release relink remind
remove renewal renewals reorder repair replace reply reports request-password-reset reservations reserve reset reset-links reset-password reset-user-
password resolve-report resolved restore-preview result resume resume-ai retry return return-ai review rotate route sales satici save save-status
search sebet seller seller-balance seller-finance seller-orders sellers send send-verification service-payments session settings shell shop shown sign-in sign-out
sign-up signout-others social source-catalog spotify-orders staff staff-policy staff-role start state status status-share stock stock-add stop
storefront storefront-highlights storefront-view stories story-items story-video-uploads submit subscription-reminders subscriptions summary support
support-invite support-push support-view support-workspace sync tag-message take targets team template templates terms test test-email thread token-
gifts token-status tokens topup topup-count topup-drafts topups typing unban undo unit unit-disable units unmute unpin unread unsubscribe upload
upload-product-image uploads user-controls user-replacements user-statistics users v1 verify view wallet webhooks widget-issue work-status workforce
workspace-orders`.split(/\s+/));
const LIMIT=300,TOP=6;
export function routeTemplate(path){
 const parts=String(path).split('?')[0].split('/').slice(1);
 if(parts[0]!=='api'&&parts[0]!=='internal')return '(page)';
 return '/'+parts.slice(0,7).map(part=>WORDS.has(part)?part:':x').join('/');
}
let routes=new Map(),failed=new Map();
function entry(name){
 let row=routes.get(name);
 if(!row){if(routes.size>=LIMIT)name='(other)';row=routes.get(name);if(!row)routes.set(name,row={count:0,waited:0,longest:0,busy:0});}
 return row;
}
export const countRoute=name=>{entry(name).count++;};
export function countWait(name,ms,busy=false){const row=entry(name);row.waited+=ms;row.longest=Math.max(row.longest,ms);if(busy)row.busy++;}
// Answers of 500 and above, by address template and status: a failing request must name its address.
export function countFailure(path,status){
 const key=routeTemplate(path)+' '+Number(status);if(failed.has(key)||failed.size<LIMIT)failed.set(key,(failed.get(key)||0)+1);
}
// Reading the summary starts the next minute.
export function routeSummary(){
 const rows=[...routes],failures=[...failed].sort((a,b)=>b[1]-a[1]).slice(0,TOP);routes=new Map();failed=new Map();
 const waited=rows.filter(([,r])=>r.longest>=50||r.busy).sort((a,b)=>b[1].waited-a[1].waited).slice(0,TOP);
 return {most:rows.filter(([,r])=>r.count).sort((a,b)=>b[1].count-a[1].count).slice(0,TOP).map(([name,r])=>[name,r.count]),
  waited:waited.map(([name,r])=>[name,Math.round(r.waited),Math.round(r.longest),r.busy]),...(failures.length?{failed:failures}:{})};
}
