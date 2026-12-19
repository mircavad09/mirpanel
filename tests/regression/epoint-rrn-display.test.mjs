import test from 'node:test';
import assert from 'node:assert/strict';
import {epointFailureText,epointEvidenceText} from '../../mirpanel-admin/community/public/support-orders.js';

test('staff evidence displays failure details with the RRN',()=>{
 const evidence={method:'birbank',rrn:'123456789012',transaction:'fixture-1',status:'failed',code:'123',message:'Sınaq'};
 assert.equal(epointEvidenceText(evidence),'Birbank · RRN 123456789012 · Əməliyyat fixture-1');
 assert.equal(epointFailureText(evidence),'Ödəniş alınmadı · Kod 123 · Sınaq · RRN 123456789012');
 assert.equal(epointFailureText({...evidence,status:'success'}),'');
});
