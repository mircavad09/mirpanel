import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteNetflixMonthlyRefund} from '../../mirpanel-admin/netflix-monthly-refund-quote.mjs';

test('3-month refund exposes the 11 AZN proposal and blocks the exact-cap conflict',()=>{
 const quote=quoteNetflixMonthlyRefund({cents:1649n,months:3,deliveredOn:'2026-12-01',today:'2026-12-19'});
 assert.equal(quote.roundedCents,1100n);
 assert.equal(quote.maximumWholeCents,1099n);
 assert.equal(quote.canApply,false);
 assert.equal(quote.cutoff,'2027-01-01T00:00:00+04:00');
});

test('6-month refund at the exact cap and expired first month cut off tomorrow',()=>{
 const quote=quoteNetflixMonthlyRefund({cents:2400n,months:6,deliveredOn:'2026-10-12',today:'2026-12-19'});
 assert.equal(quote.canApply,true);
 assert.equal(quote.roundedCents,2000n);
 assert.equal(quote.refundMonths,5);
 assert.equal(quote.cutoff,'2026-12-20T00:00:00+04:00');
});

test('known prior credit is applied once when computing the remaining amount',()=>{
 const input={cents:1650n,months:3,deliveredOn:'2026-12-01',today:'2026-12-19'};
 assert.equal(quoteNetflixMonthlyRefund({...input,alreadyRefundedCents:400n}).differenceCents,700n);
 assert.equal(quoteNetflixMonthlyRefund({...input,alreadyRefundedCents:1100n}).differenceCents,0n);
 assert.equal(quoteNetflixMonthlyRefund({...input,alreadyRefundedCents:1200n}).canApply,false);
});
