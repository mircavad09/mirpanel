import assert from 'node:assert/strict';
import {roomDateCell,roomStatusCaption,roomSheetCells,roomSheetStyleRequests,roomCalendarRequests,roomStatusStyles} from '../mirpanel-admin/community/netflix-room-sheet-style.mjs';
import {roomSheetState} from '../mirpanel-admin/community/netflix-room-sheet-sync.mjs';

const epoch=Date.UTC(1899,11,30);
for(const [iso,display] of [['2027-01-07','7 yanvar 2027'],['2027-01-12','12 yanvar 2027'],['2027-02-01','1 fevral 2027'],['2026-12-01','1 dekabr 2026'],['2028-02-29','29 fevral 2028']]){
 const cell=roomDateCell(iso);
 assert.equal(cell.userEnteredFormat.numberFormat.pattern,'d mmmm yyyy');
 assert.deepEqual(roomDateCell(iso.split('-').reverse().join('.')),cell);
 const saved=new Date(epoch+cell.userEnteredValue.numberValue*86400000);
 assert.equal(saved.toISOString().slice(0,10),iso);
 const parts=Object.fromEntries(new Intl.DateTimeFormat('az-AZ',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).formatToParts(saved).map(p=>[p.type,p.value]));
 assert.equal([parts.day,parts.month,parts.year].join(' '),display);
 assert.deepEqual(roomDateCell(cell.userEnteredValue.numberValue),cell);
}
assert.equal(roomDateCell('2027-02-30'),null);
assert.equal(roomDateCell('30.02.2027'),null);
assert.equal(roomDateCell(''),null);
for(const status of roomStatusStyles){
 assert.equal(roomStatusCaption(status.name),status.caption);
 assert.equal(roomStatusCaption(status.caption),status.caption);
 assert.equal(roomStatusCaption('✓ ✕ ◷ '+status.name),status.caption);
}
assert.equal(roomStatusCaption(''), '');
assert.equal(roomStatusCaption('Custom existing status'),'Custom existing status');

const values=['900001','1 · 0408','long.synthetic.email.address.for.wrapping@example.com',
 '=synthetic-password-literal-for-wrap-1234567890','2027-01-15','Yenilənmə gözlənilir','test-room-id'];
const cells=roomSheetCells(values);
assert.equal(cells[1].userEnteredValue.stringValue,'1 · 0408');
assert.equal(cells[3].userEnteredValue.stringValue,values[3]);
assert.equal(cells[0].userEnteredFormat.textFormat.bold,true);
assert.equal(cells[2].userEnteredFormat.wrapStrategy,'WRAP');
assert.equal(cells[3].userEnteredFormat.wrapStrategy,'WRAP');
assert.equal(cells[6].userEnteredValue.stringValue,'test-room-id');
assert.deepEqual(roomSheetCells([...values.slice(0,5),cells[5].userEnteredValue.stringValue,values[6]]),cells);

const requests=roomSheetStyleRequests(7);
assert.equal(requests.filter(r=>r.addConditionalFormatRule).length,1);
assert.ok(requests.every(r=>!r.setBasicFilter&&!r.updateSheetProperties));
const [locale,format]=roomCalendarRequests(7,'en_US');
assert.deepEqual(locale.updateSpreadsheetProperties,{properties:{locale:'az_AZ'},fields:'locale'});
assert.deepEqual(format.repeatCell.range,{sheetId:7,startRowIndex:1,startColumnIndex:4,endColumnIndex:5});
assert.equal(format.repeatCell.fields,'userEnteredFormat.numberFormat');
assert.equal(format.repeatCell.cell.userEnteredValue,undefined);
assert.equal(roomSheetState({delivery_id:null,availability:'available',group_end:'2027-01-15'})[2],'✕ Satılmayıb');
console.log('PASS: Azerbaijani display dates preserve year, status captions stay idempotent, wrapped credentials, protected ID and presentation-only updates');
