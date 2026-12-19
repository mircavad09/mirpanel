import {spawnSync} from 'node:child_process';
const checks=[
 ['--test','tests/regression/support-problem-form.test.mjs'],
 ['--test','tests/regression/support-problem-compose.test.mjs'],
 ['--test','tests/regression/admin-delivered-accounts.test.mjs'],
 ['scripts/test-admin-order-fields-api.mjs'],
 ['--test','tests/regression/customer-ai-off.test.mjs'],
 ['--test','tests/regression/customer-chat-model.test.mjs'],
 ['--test','tests/regression/customer-chat-intake.test.mjs'],
 ['--test','tests/regression/support-ai-recovery.test.mjs'],
 ['--test','tests/regression/seller-english.test.mjs'],
 ['--test','tests/regression/notification-sounds.test.mjs'],
 ['--test','tests/regression/guard-registry.test.mjs'],
 ['--test','tests/regression/order-problem-product.test.mjs'],
 ['--test','tests/regression/renewal-problem.test.mjs'],
 ['--test','tests/regression/payment-cash-summary.test.mjs'],
 ['--test','tests/regression/epoint-rrn-display.test.mjs'],
 ['--test','tests/regression/stock-editor.test.mjs'],
 ['--test','tests/regression/stock-add-partial.test.mjs'],
 ['--test','tests/regression/supabase-egress.test.mjs'],
 ['--test','tests/regression/unified-login.test.mjs'],
 ['--test','tests/regression/sold-stock-unified.test.mjs'],
 ['--test','tests/regression/replacement-propagation.test.mjs'],
 ['--test','tests/regression/replacement-stock.test.mjs'],
 ['--test','tests/regression/replacement-stock-mobile.test.mjs'],
 ['scripts/test-replacement-stock-browser.mjs'],
 ['--test','tests/regression/public-release.test.mjs'],
 ['--test','tests/regression/replacement-history.test.mjs'],
 ['--test','tests/regression/admin-mobile.test.mjs'],
 ['--test','tests/regression/admin-mobile-authenticated.test.mjs'],
 ['--test','tests/regression/admin-compact-mobile.test.mjs'],
 ['--test','tests/regression/renewal-expiry-evidence.test.mjs'],
 ['--test','tests/regression/renewed-subscription-date.test.mjs'],
 ['--test','tests/regression/renewal-a4.test.mjs'],
 ['scripts/test-deferred-renewal-cart-postgres.mjs'],
 ['scripts/test-epoint-cart-return.mjs'],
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
 ['scripts/test-scheduled-renewal-transition-postgres.mjs']
];
if(!process.env.MIRPANEL_SHOP_TEST_PORT)throw Error('Disposable loopback PostgreSQL port required (MIRPANEL_SHOP_TEST_PORT)');
let failed=0;
for(const args of checks){
 const test=spawnSync(process.execPath,args,{stdio:'inherit',timeout:110000,killSignal:'SIGKILL',
  env:{...process.env,MIRPANEL_P9_FIXTURE_EMAIL:'numune@example.com',MIRPANEL_P9_FIXTURE_PASSWORD:'Test-Pass-123'}});
 if(test.error||test.status!==0){console.error('FAIL',...args,test.error?.code||test.status);failed++;}
}
process.exitCode=failed?1:0;
