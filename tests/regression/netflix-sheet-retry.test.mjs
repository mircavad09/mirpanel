// NS-1: one failing Netflix room must not hold back the others, flood the log or hide its reason.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test,{after,before,beforeEach} from 'node:test';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {bakuDate,shiftCalendarDays} from '../../mirpanel-admin/payment-order-lifecycle.mjs';
import {saveNetflixRooms} from '../../mirpanel-admin/community/netflix-room-stock.mjs';
import {syncRoomSheetBatch} from '../../mirpanel-admin/community/netflix-room-sheet-sync.mjs';
import {retrySheetRoom,sheetCustomerIdStates,startSheetCustomerIdSync} from '../../mirpanel-admin/community/netflix-sheet-customer-id.mjs';
import {protectedRoomUpsert,sheetHeaders} from '../../mirpanel-admin/community/netflix-room-sheet-client.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const EMAIL='numune@example.com',PASSWORD='Test-Pass-123',TARGET='synthetic-sheet';
const table='mirpanel_community.netflix_room_sheet_sync';
const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});
const cell=(name,pin)=>name+' · '+pin;
let f,group,ids,grid,writes,opens,openError,failOnce;
// The real matching rules over an in-memory sheet: only Google itself is replaced.
const client={async open(){
 opens++;if(openError)throw Error(openError);
 return {async upsert(values,options){
  if(failOnce){const reason=failOnce;failOnce=null;throw Error(reason);}
  const {rowIndex,values:safe}=protectedRoomUpsert(grid,values,options);
  writes.push(values[1]);
  if(rowIndex===null)grid.push(safe);else grid[rowIndex]=safe;
  return {changed:true,dateKnown:true};
 }};
}};
async function sync(cursor=null){
 const lines=[],warn=console.warn;console.warn=(...args)=>lines.push(args.join(' '));
 try{return {cursor:await syncRoomSheetBatch(f.pool,security,TARGET,client,cursor),lines};}finally{console.warn=warn;}
}
const state=async id=>(await f.pool.query(`select failures,sent,extract(epoch from retry_at-clock_timestamp())::int wait from ${table} where room_id=$1`,[id])).rows[0];
const due=id=>f.pool.query(`update ${table} set retry_at=clock_timestamp()-interval '1 second' where room_id=$1`,[id]);
const changePassword=password=>f.pool.query('update netflix_room_groups set account_cipher=$2 where id=$1',[group,security.encryptSecret(JSON.stringify({id:group,email:EMAIL,password}))]);

before(async()=>{
 f=await shopFixture();
 for(const name of ['netflix-room-stock.sql','netflix-room-sheets.sql','netflix-room-restock.sql','ready-stock-migration.sql','ready-stock-product-messages-migration.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-sheet-customer-id.sql'])
  await f.db.exec(f.db.read('mirpanel-admin/community/'+name));
 group=f.id();
 await saveNetflixRooms(f.pool,security,'synthetic-secret','synthetic-owner',{requestId:group,email:EMAIL,password:PASSWORD,endsOn:shiftCalendarDays(bakuDate(),40),
  rooms:[{name:'1',pin:'0011'},{name:'2',pin:'0022'},{name:'3',pin:'0033'}]});
 ids=Object.fromEntries((await f.pool.query('select room_name,id from netflix_room_units')).rows.map(r=>[r.room_name,r.id]));
});
after(()=>f?.close());
beforeEach(async()=>{
 await f.pool.query(`delete from ${table}`);await changePassword(PASSWORD);
 writes=[];opens=0;openError=null;failOnce=null;
 grid=[[...sheetHeaders,'Stok otağının ID-si','Netflix hesabının ID-si']];
});
const sheetRow=(member,name,pin,id='')=>[member,cell(name,pin),EMAIL,PASSWORD,'','✓ Satılıb',id,''];

test('remote preview does not retain a pool slot; every write still holds the original sheet lock',async()=>{
 const before=f.pool.totalCount-f.pool.idleCount;
 let opened=false,checked=0;
 const source={
  async previewRooms(){
   assert.equal(f.pool.totalCount-f.pool.idleCount,before);
   return 'synthetic-preview';
  },
  async open(preview){
   assert.equal(preview,'synthetic-preview');opened=true;
   return {async upsert(){
    const probe=await f.pool.connect();
    try{
     const lock=await probe.query('select pg_try_advisory_xact_lock(926110213) acquired');
     assert.equal(lock.rows[0].acquired,false);
     checked++;
    }finally{probe.release();}
    return {changed:false,dateKnown:true};
   }};
  }
 };
 await syncRoomSheetBatch(f.pool,security,TARGET,source);
 assert.ok(opened);assert.equal(checked,3);
 assert.equal(f.pool.totalCount-f.pool.idleCount,before);
});

test('a duplicated room is reported by reason and count, and the other rooms are written',async()=>{
 grid.push(sheetRow('','1','0011'),sheetRow('','1','0011'));const untouched=structuredClone(grid.slice(1));
 const {lines}=await sync();
 assert.deepEqual(writes,[cell('2','0022'),cell('3','0033')],'rooms after the failing one are written in the same round');
 assert.deepEqual(grid.slice(1,3),untouched,'duplicate rows stay exactly as they were');
 assert.deepEqual(lines,['NETFLIX_ROOM_SHEET_RETRY duplicate 1']);
 const saved=await state(ids[1]);
 assert.equal(saved.sent.error,'ROOM_SHEET_DUPLICATE');
 for(const hidden of [EMAIL,PASSWORD,'0011'])assert(!JSON.stringify([lines,saved]).includes(hidden));
});

test('another customer or another room in the row, or a lost row, writes nothing to the sheet',async()=>{
 const other=crypto.randomUUID(),before=[sheetRow('7001','1','0011',other)];grid.push(...before.map(r=>[...r]));
 const {lines}=await sync();
 assert.deepEqual(grid[1],before[0]);assert.deepEqual(lines,['NETFLIX_ROOM_SHEET_RETRY identity 1']);
 const incoming=['7002',cell('1','0011'),EMAIL,PASSWORD,null,'✓ Satılıb',ids[1],group];
 assert.throws(()=>protectedRoomUpsert([grid[0],sheetRow('7001','1','0011')],incoming),/OWNER_CONFLICT/);
 assert.throws(()=>protectedRoomUpsert([grid[0]],incoming),/ROOM_SHEET_MISSING/);
});

test('the same reason is logged once a day and again when it changes',async()=>{
 grid.push(sheetRow('','1','0011'),sheetRow('','1','0011'));
 assert.equal((await sync()).lines.length,1);
 for(let i=0;i<3;i++){await due(ids[1]);assert.deepEqual((await sync()).lines,[]);}
 assert.equal((await state(ids[1])).failures,4);
 grid.splice(1,2,sheetRow('','1','0011',crypto.randomUUID()));await due(ids[1]);
 assert.deepEqual((await sync()).lines,['NETFLIX_ROOM_SHEET_RETRY identity 5']);
 await f.pool.query(`update ${table} set sent=sent||'{"loggedAt":"2026-01-01T00:00:00.000Z"}' where room_id=$1`,[ids[1]]);await due(ids[1]);
 assert.deepEqual((await sync()).lines,['NETFLIX_ROOM_SHEET_RETRY identity 6']);
});

test('a wrong header is one problem of the sheet: one line, one request a round, nothing written',async()=>{
 grid[0][0]='Başqa başlıq';openError='ROOM_SHEET_HEADERS';
 let cursor=null;const lines=[];
 for(let i=0;i<4;i++){const round=await sync(cursor);cursor=round.cursor;lines.push(...round.lines);}
 assert.deepEqual(lines,['NETFLIX_ROOM_SHEET_RETRY headers 1']);
 assert(opens<=4);assert.deepEqual(writes,[]);
 openError=null;grid[0][0]=sheetHeaders[0];
 await f.pool.query(`update ${table} set retry_at=clock_timestamp()-interval '1 second'`);
 await sync();
 assert.equal(writes.length,3,'all rooms are written once the header is right again');
 assert.equal((await f.pool.query(`select count(*)::int n from ${table} where failures>0`)).rows[0].n,0);
});

test('errors that need a person wait up to 6 hours, temporary ones up to 1 hour',async()=>{
 grid.push(sheetRow('','1','0011'),sheetRow('','1','0011'));await sync();
 await f.pool.query(`update ${table} set failures=30 where room_id=$1`,[ids[1]]);await due(ids[1]);await sync();
 let wait=(await state(ids[1])).wait;assert(wait>21000&&wait<=21600,String(wait));
 grid.splice(1,2);failOnce='ROOM_SHEET_REQUEST';await due(ids[1]);await sync();
 wait=(await state(ids[1])).wait;assert(wait>3500&&wait<=3600,String(wait));
});

test('"check again" and a change of the room end the long wait',async()=>{
 grid.push(sheetRow('','1','0011'),sheetRow('','1','0011'));await sync();
 await f.pool.query(`update ${table} set failures=30 where room_id=$1`,[ids[1]]);await due(ids[1]);await sync();
 grid.splice(1,1);writes=[];
 await sync();assert.deepEqual(writes,[],'waits while nothing has changed');
 await retrySheetRoom(f.pool,ids[1]);
 assert(!Number.isNaN(new Date((await sheetCustomerIdStates(f.pool)).entries.find(e=>e.roomId===ids[1])?.nextAt??Date.now()).getTime()));
 // The round is already past this room; the request is still taken first.
 const cursor=(await f.pool.query('select group_id,room_key,id from netflix_room_units where id=$1',[ids[3]])).rows.map(r=>[r.group_id,r.room_key,r.id])[0];
 await sync(cursor);assert.deepEqual(writes,[cell('1','0011')]);
 assert.equal((await state(ids[1])).failures,0);

 grid.splice(1,grid.length,sheetRow('','1','0011'),sheetRow('','1','0011'));
 await f.pool.query(`delete from ${table}`);await sync();
 await f.pool.query(`update ${table} set failures=30 where room_id=$1`,[ids[1]]);await due(ids[1]);await sync();
 grid.splice(1,1);writes=[];await changePassword('Test-Pass-456');await sync();
 assert(writes.includes(cell('1','0011')),'new account data is tried at once');
});

test('"check again" starts a round at once instead of waiting for the next five minutes',async()=>{
 const stop=new AbortController(),real=globalThis.fetch,warn=console.warn;let google=0;
 console.warn=()=>{};globalThis.fetch=async()=>{google++;return Response.json({},{status:403});};
 const until=async check=>{for(let i=0;i<60&&!check();i++)await new Promise(r=>setTimeout(r,100));assert(check());};
 try{
  const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
  startSheetCustomerIdSync(f.pool,security,{NETFLIX_ROOM_SHEET_ID:'synthetic-spreadsheet-id',NETFLIX_ROOM_SHEET_OWNER_EMAIL:'sahib@example.com',
   NETFLIX_ROOM_SHEET_SERVICE_ACCOUNT:JSON.stringify({client_email:'synthetic@test.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'})})},{signal:stop.signal});
  await until(()=>google===1);
  const failed=async()=>(await f.pool.query(`select room_id id from ${table} where failures>0`)).rows[0]?.id;
  let id;for(let i=0;i<30&&!(id=await failed());i++)await new Promise(r=>setTimeout(r,100));
  await new Promise(r=>setTimeout(r,300));assert.equal(google,1);
  await retrySheetRoom(f.pool,id);await until(()=>google===2);
  await new Promise(r=>setTimeout(r,300));
 }finally{stop.abort();globalThis.fetch=real;console.warn=warn;}
});
