// Sweep every literal admin API path in the server sources through the team policy.
// Anything not on the explicit allow-list must be 403 for staff and seller.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {teamRule} from '../mirpanel-admin/team/team-access.mjs';
const dir=new URL('../mirpanel-admin/',import.meta.url);
const files=['server.mjs','payment-api.mjs','community/service.mjs','employee-api.mjs','shop-http.mjs'];
const paths=new Set();
for(const f of files){const s=fs.readFileSync(new URL(f,dir),'utf8');for(const m of s.matchAll(/['"`](\/api\/admin\/[A-Za-z0-9/_.-]*)/g))paths.add(m[1].replace(/\/$/,''));
 // community adminHandle sub-paths
 if(f==='community/service.mjs')for(const m of s.matchAll(/part===['"](\/[a-z0-9/_-]+)['"]/g))paths.add('/api/admin/community'+m[1]);}
const ID='00000000-0000-4000-8000-000000000000';
paths.add(`/api/admin/payment-orders/${ID}`);for(const a of ['approve','reject','contacted','receipt','details','delivery','delivery-recheck','procurement-cost','cancel-fulfillment','completed-refund','status-share','share-image','document'])paths.add(`/api/admin/payment-orders/${ID}/${a}`);
for(const a of ['summary','count','list','thread','config','orders','file','send','read','claim','transfer','close','upload','events'])paths.add('/api/admin/community/support/'+a);
const out={staff:[],seller:[]};
for(const role of ['staff','seller'])for(const p of [...paths].sort())for(const method of ['GET','POST','PATCH','DELETE']){const r=teamRule(role,method,p,{});if(r.allow)out[role].push(method+' '+p.replace(ID,':id'));}
const expected={
 staff:['GET /api/admin/community/support/avatar','GET /api/admin/community/support/config','GET /api/admin/community/support/count','GET /api/admin/community/support/events','GET /api/admin/community/support/file','GET /api/admin/community/support/list','GET /api/admin/community/support/orders','GET /api/admin/community/support/summary','GET /api/admin/community/support/thread','GET /api/admin/community/shop','GET /api/admin/community/user-controls','GET /api/admin/community/user-statistics','GET /api/admin/community/wallet','GET /api/admin/payment-orders','GET /api/admin/payment-orders/:id','GET /api/admin/payment-orders/:id/details','GET /api/admin/payment-orders/:id/receipt','GET /api/admin/users','POST /api/admin/community/moderate','POST /api/admin/community/reset-user-password','POST /api/admin/community/shop','POST /api/admin/community/support/claim','POST /api/admin/community/support/close','POST /api/admin/community/support/config','POST /api/admin/community/support/read','POST /api/admin/community/support/send','POST /api/admin/community/support/transfer','POST /api/admin/community/support/upload','POST /api/admin/community/user-controls','POST /api/admin/community/wallet/credit','POST /api/admin/community/wallet/debit','POST /api/admin/payment-orders/:id/approve','POST /api/admin/payment-orders/:id/contacted','POST /api/admin/payment-orders/:id/delivery','POST /api/admin/payment-orders/:id/delivery-recheck','POST /api/admin/payment-orders/:id/reject'],
 seller:['GET /api/admin/payment-orders','GET /api/admin/payment-orders/:id','GET /api/admin/payment-orders/:id/delivery','GET /api/admin/payment-orders/:id/delivery-recheck','GET /api/admin/payment-orders/:id/details','GET /api/admin/payment-ready-stock','POST /api/admin/payment-orders/:id/delivery','POST /api/admin/payment-orders/:id/delivery-recheck','POST /api/admin/payment-ready-stock']
};
for(const role of ['staff','seller']){const extra=out[role].filter(x=>!expected[role].includes(x));assert.deepEqual(extra,[],role+' has routes outside the allow-list');}
console.log(`PASS: ${paths.size} admin paths swept; staff ${out.staff.length} allowed, seller ${out.seller.length} allowed, all others 403`);
console.log(JSON.stringify(out,null,1));
