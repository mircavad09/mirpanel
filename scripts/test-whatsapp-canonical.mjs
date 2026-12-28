// SR-1 (AGENTS 134): the messenger message is retired. Stored texts and links are rewritten to the site's own flow.
import assert from 'node:assert/strict';
import * as payments from '../mirpanel-admin/payment-api.mjs';
import {AFTER_PAYMENT,customerCopy,customerCopyDeep} from '../mirpanel-admin/customer-copy.mjs';

assert.equal(payments.buildCanonicalWhatsApp,undefined,'no server code builds a messenger link');
assert.equal(customerCopy('Sifarişi təsdiqlədikdə WhatsApp avtomatik açılacaq.'),AFTER_PAYMENT);
assert.equal(customerCopy('https://wa.me/994514113545?text=salam'),'https://mirpanel.com/elaqe');
assert.equal(customerCopy('Whatsapp nömrəniz'),'Telefon nömrəniz');
const order='Sifariş nömrəsi: 10234\nMəhsul: Netflix Şəxsi\nPlan: 1 aylıq\nMəbləğ: 5.99 AZN\nÖdəniş üsulu: ABB •••• 7663';
assert.equal(customerCopy(order),order,'texts without the messenger are untouched');
assert.deepEqual(customerCopyDeep({orderFlow:'form_then_whatsapp',label:'WhatsApp nömrəsi',plans:[{price:5.99}]}),{orderFlow:'form_then_whatsapp',label:'Telefon nömrəsi',plans:[{price:5.99}]});
console.log(JSON.stringify({ok:true,messengerLinkBuilt:false,oldTextsRewritten:true,internalNamesKept:true}));
