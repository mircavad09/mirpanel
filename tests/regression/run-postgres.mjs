import {spawnSync} from 'node:child_process';
import {appendFileSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
// The only list of the guard tests. Without options every line runs, one after another.
// --shard=2/5 runs one of five even parts, --only=ms1 the lines whose file name contains it (several: --only=ms1,cart).
export const checks=[
 ['--test','tests/regression/panel-services.test.mjs'],
 ['scripts/test-panel-services.mjs'],
 ['--test','tests/regression/yi1-new-year.test.mjs'],
 ['--test','tests/regression/epinby-lease.test.mjs'],
 ['--test','tests/regression/support-burst.test.mjs'],
 ['--test','tests/regression/sv1-stock-signin.test.mjs'],
 ['--test','tests/regression/sv1-memory.test.mjs'],
 ['--test','tests/regression/sv1-child-queue.test.mjs'],
 ['--test','tests/regression/pf1-layout.test.mjs'],
 ['--test','tests/regression/pf1-windows.test.mjs'],
 ['--test','tests/regression/pf1-profile.test.mjs'],
 ['--test','tests/regression/pf1-password.test.mjs'],
 ['--test','tests/regression/pf1-push.test.mjs'],
 ['--test','tests/regression/pf1-reminders.test.mjs'],
 ['--test','tests/regression/pf1-order-list.test.mjs'],
 ['--test','tests/regression/pf1-orders.test.mjs'],
 ['--test','tests/regression/pf1-states.test.mjs'],
 ['--test','tests/regression/pf1-money.test.mjs'],
 ['--test','tests/regression/pf1-renewal.test.mjs'],
 ['--test','tests/regression/pf1-links.test.mjs'],
 ['--test','tests/regression/pf1-view.test.mjs'],
 ['--test','tests/regression/sx1-reason-money.test.mjs'],
 ['--test','tests/regression/sx1-reason-stock.test.mjs'],
 ['--test','tests/regression/sx1-reason-browser.test.mjs'],
 ['--test','tests/regression/staff-live-refresh.test.mjs'],
 ['--test','tests/regression/pl1-refund-amount.test.mjs'],
 ['--test','tests/regression/pl1-refund-dialog.test.mjs'],
 ['--test','tests/regression/pl1-support-problem.test.mjs'],
 ['--test','tests/regression/sr1-content.test.mjs'],
 ['--test','tests/regression/sr1-browser.test.mjs'],
 ['--test','tests/regression/sr1-order.test.mjs'],
 ['--test','tests/regression/sr1-server.test.mjs'],
 ['--test','tests/regression/dp1-home.test.mjs'],
 ['--test','tests/regression/online-time.test.mjs'],
 ['--test','tests/regression/online-time-ui.test.mjs'],
 ['--test','tests/regression/dp1-support.test.mjs'],
 ['--test','tests/regression/dp1-relay.test.mjs'],
 ['--test','tests/regression/dp1-stock-bulk.test.mjs'],
 ['--test','tests/regression/ps1-problem-choices.test.mjs'],
 ['--test','tests/regression/is-1.test.mjs'],
 ['--test','tests/regression/checkout-pressure.test.mjs'],
 ['--test','tests/regression/bt2-capacity.test.mjs'],
 ['--test','tests/regression/bt2-catalog.test.mjs'],
 ['--test','tests/regression/bt2-sheet-io.test.mjs'],
 ['--test','tests/regression/bt1-worker-pressure.test.mjs'],
 ['--test','tests/regression/bt1-order-projection.test.mjs'],
 ['--test','tests/regression/bt1-public-copy.test.mjs'],
 ['--test','tests/regression/xd-1.test.mjs'],
 ['--test','tests/regression/single-support-notification.test.mjs'],
 ['--test','tests/regression/instant-support-push.test.mjs'],
 ['--test','tests/regression/team-identity.test.mjs'],
 ['--test','tests/regression/admin-support-push.test.mjs'],
 ['--test','tests/regression/admin-support-queue.test.mjs'],
 ['--test','tests/regression/admin-support-push-ui.test.mjs'],
 ['scripts/test-admin-push.mjs'],
 ['--test','tests/regression/delivery-tv1.test.mjs'],
 ['--test','tests/regression/support-compact-sb1.test.mjs'],
 ['--test','tests/regression/netflix-sheet-retry.test.mjs'],
 ['--test','tests/regression/notice-wave-bb2.test.mjs'],
 ['--test','tests/regression/balance-chat-notices.test.mjs'],
 ['--test','tests/regression/cancel-return-stock.test.mjs'],
 ['--test','tests/regression/deploy-connections.test.mjs'],
 ['--test','tests/regression/support-product-links-y.test.mjs'],
 ['--test','tests/regression/support-link-categories.test.mjs'],
 ['--test','tests/regression/support-link-compatibility.test.mjs'],
 ['--test','tests/regression/support-header-orders-q.test.mjs'],
 ['--test','tests/regression/sf1-support.test.mjs'],
 ['--test','tests/regression/owner-team-page.test.mjs'],
 ['--test','tests/regression/owner-team-fit.test.mjs'],
 ['--test','tests/regression/support-send-reliability.test.mjs'],
 ['--test','tests/regression/support-urgent-layout.test.mjs'],
 ['--test','tests/regression/support-mobile-images.test.mjs'],
 ['--test','tests/regression/spotify-two-sellers.test.mjs'],
 ['--test','tests/regression/order-problem-presentation.test.mjs'],
 ['--test','tests/regression/order-problem-o2.test.mjs'],
 ['--test','tests/regression/support-unread-cutoff.test.mjs'],
 ['--test','tests/regression/support-profile-wallet.test.mjs'],
 ['--test','tests/regression/order-chat-items.test.mjs'],
 ['--test','tests/regression/support-viewers.test.mjs'],
 ['--test','tests/regression/bulk-replacement.test.mjs'],
 ['--test','tests/regression/chat-notices-g.test.mjs'],
 ['--test','tests/regression/team-mobile-layout.test.mjs'],
 ['--test','tests/regression/admin-products-design.test.mjs'],
 ['--test','tests/regression/seller-delivery-credit.test.mjs'],
 ['--test','tests/regression/team-task-c.test.mjs'],
 ['--test','tests/regression/support-problem-form.test.mjs'],
 ['--test','tests/regression/problem-account-modal.test.mjs'],
 ['--test','tests/regression/support-design-a.test.mjs'],
 ['--test','tests/regression/support-problem-compose.test.mjs'],
 ['--test','tests/regression/admin-delivered-accounts.test.mjs'],
 ['scripts/test-admin-order-fields-api.mjs'],
 ['--test','tests/regression/customer-ai-off.test.mjs'],
 ['--test','tests/regression/customer-support-header.test.mjs'],
 ['--test','tests/regression/customer-chat-model.test.mjs'],
 ['--test','tests/regression/customer-chat-intake.test.mjs'],
 ['--test','tests/regression/support-ai-recovery.test.mjs'],
 ['--test','tests/regression/seller-english.test.mjs'],
 ['--test','tests/regression/notification-sounds.test.mjs'],
 ['--test','tests/regression/guard-registry.test.mjs'],
 ['--test','tests/regression/ci1-shards.test.mjs'],
 ['--test','tests/regression/stock-alert-digest.test.mjs'],
 ['--test','tests/regression/desktop-sales-header.test.mjs'],
 ['--test','tests/regression/storefront-v2.test.mjs'],
 ['--test','tests/regression/storefront-story-grid.test.mjs'],
 ['--test','tests/regression/storefront-v3.test.mjs'],
 ['--test','tests/regression/storefront-as1.test.mjs'],
 ['--test','tests/regression/storefront-as2.test.mjs'],
 ['--test','tests/regression/pubg-uc-topup.test.mjs'],
 ['--test','tests/regression/storefront-cache.test.mjs'],
 ['--test','tests/regression/order-problem-product.test.mjs'],
 ['--test','tests/regression/renewal-problem.test.mjs'],
 ['--test','tests/regression/payment-cash-summary.test.mjs'],
 ['--test','tests/regression/epoint-rrn-display.test.mjs'],
 ['--test','tests/regression/stock-editor.test.mjs'],
 ['--test','tests/regression/stock-add-partial.test.mjs'],
 ['--test','tests/regression/ready-stock-hs1.test.mjs'],
 ['--test','tests/regression/supabase-egress.test.mjs'],
 ['--test','tests/regression/unified-login.test.mjs'],
 ['--test','tests/regression/hm1-staff-session.test.mjs'],
 ['--test','tests/regression/hm1-quick-replies.test.mjs'],
 ['--test','tests/regression/hm1-quick-reply-draft.test.mjs'],
 ['--test','tests/regression/payment-gold.test.mjs'],
 ['--test','tests/regression/sold-stock-unified.test.mjs'],
 ['--test','tests/regression/stock-search-chain.test.mjs'],
 ['--test','tests/regression/replacement-propagation.test.mjs'],
 ['--test','tests/regression/replacement-stock.test.mjs'],
 ['--test','tests/regression/replacement-stock-mobile.test.mjs'],
 ['scripts/test-replacement-stock-browser.mjs'],
 ['--test','tests/regression/public-release.test.mjs'],
 ['--test','tests/regression/replacement-history.test.mjs'],
 ['--test','tests/regression/admin-mobile.test.mjs'],
 ['--test','tests/regression/admin-mobile-authenticated.test.mjs'],
 ['--test','tests/regression/admin-compact-mobile.test.mjs'],
 ['--test','tests/regression/admin-user-profile-s.test.mjs'],
 ['--test','tests/regression/admin-customer-password.test.mjs'],
 ['--test','tests/regression/renewal-expiry-evidence.test.mjs'],
 ['--test','tests/regression/renewed-subscription-date.test.mjs'],
 ['--test','tests/regression/renewal-a4.test.mjs'],
 ['scripts/test-deferred-renewal-cart-postgres.mjs'],
 ['scripts/test-epoint-cart-return.mjs'],
 ['scripts/test-wallet-after-epoint-open.mjs'],
 ['--test','tests/regression/payment-late-result.test.mjs'],
 ['--test','tests/regression/payment-return-closes.test.mjs'],
 ['--test','tests/regression/ds1-notices.test.mjs'],
 ['--test','tests/regression/ds1-read.test.mjs'],
 ['--test','tests/regression/ds1-assigned.test.mjs'],
 ['--test','tests/regression/ds1-problem.test.mjs'],
 ['--test','tests/regression/ds1-profile.test.mjs'],
 ['--test','tests/regression/ds1-live.test.mjs'],
 ['--test','tests/regression/ds1-typing.test.mjs'],
 ['--test','tests/regression/ds1-modules.test.mjs'],
 ['--test','tests/regression/ms1-renewals.test.mjs'],
 ['--test','tests/regression/ms1-site.test.mjs'],
 ['--test','tests/regression/sb2-cart.test.mjs'],
 ['--test','tests/regression/cx1-mail.test.mjs'],
 ['--test','tests/regression/xo1-services.test.mjs'],
 ['--test','tests/regression/ss1-chat.test.mjs'],
 ['--test','tests/regression/ss1-seller.test.mjs'],
 ['--test','tests/regression/ss1-reminders.test.mjs'],
 ['--test','tests/regression/ms1-chat.test.mjs'],
 ['--test','tests/regression/ms1-support.test.mjs'],
 ['--test','tests/regression/ms1-orders.test.mjs'],
 ['--test','tests/regression/ms1-report.test.mjs'],
 ['--test','tests/regression/br1-report.test.mjs'],
 ['--test','tests/regression/ms1-recovery.test.mjs'],
 ['--test','tests/regression/br1-replacement.test.mjs'],
 ['--test','tests/regression/br1-window.test.mjs'],
 ['--test','tests/regression/br1-keyboard.test.mjs'],
 ['--test','tests/regression/br1-customer-time.test.mjs'],
 ['--test','tests/regression/br1-card.test.mjs'],
 ['--test','tests/regression/yd1-passwords.test.mjs'],
 ['--test','tests/regression/yd1-memory.test.mjs'],
 ['--test','tests/regression/yd2-formatters.test.mjs'],
 ['--test','tests/regression/sk1-orders.test.mjs'],
 ['--test','tests/regression/cb1-card.test.mjs'],
 ['--test','tests/regression/cb1-chat.test.mjs'],
 ['--test','tests/regression/payment-page-recovery.test.mjs'],
 ['--test','tests/regression/payment-return-ui.test.mjs'],
 ['--test','tests/regression/apple-pay-dead-button.test.mjs'],
 ['scripts/test-order-customer-response.mjs'],
 ['--test','tests/regression/customer-support-ai.test.mjs'],
 ['scripts/test-support-ai-reply.mjs'],
 ['scripts/test-support-ai-postgres.mjs'],
 ['scripts/test-support-ai-browser.mjs'],
 ['scripts/test-support-customer-workspace.mjs','--data-only'],
 ['scripts/test-netflix-registry-renewal.mjs'],
 ['scripts/test-problem-stock-postgres.mjs'],
 ['scripts/test-epoint-identifiers.mjs'],
 ['scripts/test-partialview-repair.mjs'],
 ['scripts/test-wallet-shell.mjs'],
 ['--test','tests/regression/order-plan-stop.test.mjs'],
 ['--test','tests/regression/netflix-monthly-refund-quote.test.mjs'],
 ['--test','tests/regression/netflix-room-block-details.test.mjs'],
 ['--test','tests/regression/netflix-legacy-conversion.test.mjs'],
 ['scripts/test-netflix-legacy-customer-order.mjs'],
 ['scripts/test-netflix-direct-ready-stock.mjs'],
 ['scripts/test-scheduled-renewal-transition-postgres.mjs']
];

const label=args=>args.filter(arg=>arg.endsWith('.mjs')).join(' + ');
// Seconds measured in CI. They only make the parts even: a file that is not here still gets a part.
const measured=JSON.parse(readFileSync(new URL('./durations.json',import.meta.url),'utf8'));
const seconds=(args,times)=>{const known=times[args.find(arg=>arg.endsWith('.mjs'))];return known>0?known:10;};

export function shardOf(list,index,total,times=measured){
 const parts=Array.from({length:total},()=>({sum:0,items:[]}));
 // The longest first, each to the part with the least work so far.
 const order=list.map((args,at)=>({args,at,cost:seconds(args,times)})).sort((a,b)=>b.cost-a.cost||a.at-b.at);
 for(const item of order){const part=parts.reduce((least,next)=>next.sum<least.sum?next:least);part.sum+=item.cost;part.items.push(item);}
 return parts[index-1].items.sort((a,b)=>a.at-b.at).map(item=>item.args);
}

export function selectChecks(options,list=checks,times=measured){
 let selected=list,shard;
 const seen=new Set();
 for(const option of options){
  const [,name,value]=/^--(shard|only)=(.*)$/.exec(option)||[];
  if(!name||seen.has(name))throw Error('Unknown or repeated option: '+option);
  seen.add(name);
  if(name==='shard'){
   const [,index,total]=(/^([1-9]\d?)\/([1-9]\d?)$/.exec(value)||[]).map(Number);
   if(!index||index>total)throw Error('--shard must look like 1/5: '+value);
   shard=[index,total];
  }else{
   const wanted=value.split(',').map(part=>part.trim());
   for(const part of wanted)if(!part||!list.some(args=>label(args).includes(part)))throw Error('--only found no test: '+(part||'(empty)'));
   selected=list.filter(args=>wanted.some(part=>label(args).includes(part)));
  }
 }
 if(!shard)return selected;
 const part=shardOf(selected,...shard,times);
 if(!part.length)throw Error('--shard has no test to run');
 return part;
}

export function runChecks(list,{env=process.env,write=text=>console.log(text),warn=text=>console.error(text),stdio='inherit'}={}){
 const results=[],{REGRESSION_RESULTS:file,...rest}=env;
 for(const args of list){
  const started=Date.now();
  const test=spawnSync(process.execPath,args,{stdio,timeout:110000,killSignal:'SIGKILL',
   env:{...rest,MIRPANEL_P9_FIXTURE_EMAIL:'numune@example.com',MIRPANEL_P9_FIXTURE_PASSWORD:'Test-Pass-123'}});
  const ok=!test.error&&test.status===0;
  if(!ok)warn(['FAIL',...args,test.error?.code||test.status].join(' '));
  const result={name:label(args),seconds:((Date.now()-started)/1000).toFixed(1),ok};
  results.push(result);
  // Written after every file, so a part that is stopped half-way still shows what it did.
  if(file)appendFileSync(file,[ok?'ok':'FAIL',result.seconds,result.name].join('\t')+'\n');
 }
 const failed=results.filter(result=>!result.ok),total=results.reduce((sum,result)=>sum+Number(result.seconds),0);
 write('\n'+[...results].sort((a,b)=>a.ok-b.ok||b.seconds-a.seconds).map(result=>`${result.ok?'ok  ':'FAIL'} ${result.seconds.padStart(6)} s  ${result.name}`).join('\n')
  +`\n${results.length} files, ${failed.length} failed, ${total.toFixed(0)} s`);
 return failed.length;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const selected=selectChecks(process.argv.slice(2));
 if(!process.env.MIRPANEL_SHOP_TEST_PORT)throw Error('Disposable loopback PostgreSQL port required (MIRPANEL_SHOP_TEST_PORT)');
 process.exitCode=runChecks(selected)?1:0;
}
