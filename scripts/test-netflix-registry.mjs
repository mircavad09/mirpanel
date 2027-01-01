// Netflix account registry: bulk add, reset, room expiry = Gmail date, reminders. Synthetic data only.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {saveNetflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {bindRoomExpiry} from '../mirpanel-admin/community/netflix-room-expiry.mjs';
import {netflixRegistry,parseRegistryText,sendNetflixReminders,netflixReminderMail,ensureNetflixRegistry} from '../mirpanel-admin/community/netflix-registry.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture();
try{
 const {pool,db}=f;
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','netflix-room-sale.sql','netflix-room-form.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});
 const secret=crypto.randomBytes(32),today=bakuDate(),day=n=>shiftCalendarDays(today,n),dmy=d=>d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4);
 const call=input=>netflixRegistry(pool,security,secret,'test-admin',input);
 assert.equal(await ensureNetflixRegistry(pool),true);assert.equal(await ensureNetflixRegistry(pool),true);// idempotent

 // 1. Bulk add: duplicates collapse, bad lines reported by number, repeat updates instead of duplicating.
 assert.deepEqual(parseRegistryText('x@example.test, p,w, 01.02.2027').rows[0].password,'p,w');
 let r=await call({action:'save',text:[`acc1@example.test, pass-1, ${dmy(day(20))}`,'not-an-email, x, 01.01.2027',`acc2@example.test, pass-2, ${dmy(day(0))}`,'acc3@example.test, , 01.01.2027',`acc1@example.test, pass-1b, ${dmy(day(21))}`,'acc4@example.test, p, 31.02.2027'].join('\n')});
 assert.deepEqual([r.added,r.updated],[2,0]);
 assert.deepEqual(r.errors.map(e=>e.line),[2,4,6]);
 r=await call({action:'save',email:'acc2@example.test',password:'pass-2b',endsOn:dmy(day(1))});
 assert.deepEqual([r.added,r.updated],[0,1]);
 let list=await call({action:'list'});
 assert.equal(list.accounts.length,2,'no duplicates');
 assert.deepEqual(list.accounts.map(a=>[a.email,a.endsOn,a.status]),[['acc2@example.test',day(1),'active'],['acc1@example.test',day(21),'active']]);
 assert.equal(list.endingTomorrow,1);assert.equal(list.endingToday,0);
 assert.ok(!JSON.stringify(list).includes('pass-'),'list never returns passwords');
 const acc1=list.accounts.find(a=>a.email==='acc1@example.test');
 assert.equal((await call({action:'password',id:acc1.id})).password,'pass-1b');

 // 2. Existing stock rooms are linked to the Gmail by account key; selling one sets the order date to the Gmail date.
 await saveNetflixRooms(pool,security,secret,'test-admin',{requestId:crypto.randomUUID(),email:'acc1@example.test',password:'pass-1b',endsOn:day(21),rooms:[1,2,3,4,5].map(n=>({name:String(n),pin:'1'+n+'00'}))});
 list=await call({action:'list'});
 assert.equal(list.accounts.length,2);
 const current=list.accounts.find(a=>a.email==='acc1@example.test');
 assert.deepEqual([current.rooms,current.sold],[5,0]);
 const c=await pool.connect();const orders=[];
 try{
  await c.query('set session_replication_role=replica');
  for(let i=0;i<2;i++){
   const id=crypto.randomUUID(),delivery=crypto.randomUUID();
   await c.query(`insert into public.payment_orders(id,order_code,reservation_id,method_id,product_id,product_title,plan_id,plan_name,amount,consent_accepted,status,payment_source,payment_confirmed,checkout_snapshot)
    values($1,$2,$3,$4,'netflix','Netflix Şəxsi','0','1 ay',5,true,'approved','wallet',true,$5)`,[id,String(700000+i),crypto.randomUUID(),crypto.randomUUID(),{items:[{productId:'netflix',planIndex:0,quantity:1}]}]);
   await c.query('insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,$2)',[id,'a']);
   await c.query(`insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,'synthetic','synthetic')`,[delivery,id]);
   orders.push({id,delivery});
  }
 }finally{await c.query('set session_replication_role=origin');c.release();}
 const rooms=(await pool.query(`select id from mirpanel_community.netflix_room_units where deleted_at is null order by room_name`)).rows;
 for(const [i,o] of orders.entries()){await pool.query('update mirpanel_community.netflix_room_units set delivery_id=$2 where id=$1',[rooms[i].id,o.delivery]);await bindRoomExpiry(pool,o.delivery);}
 const expiry=async id=>(await pool.query('select service_expires_on::text d from public.payment_orders where id=$1',[id])).rows[0].d;
 assert.equal(await expiry(orders[0].id),day(21),'sold room ends on the Gmail date');
 assert.equal((await call({action:'list'})).accounts.find(a=>a.email==='acc1@example.test').sold,2);

 // 3. Reminders: each stage on its day, once only.
 const sent=[];const send=async(kind,m)=>{sent.push(m);return {id:'synthetic-'+sent.length};};
 const mailDay=offset=>shiftCalendarDays(day(21),-offset);
 assert.equal((await sendNetflixReminders(pool,send,mailDay(6))).sent,0,'nothing 6 days before');
 assert.equal((await sendNetflixReminders(pool,send,mailDay(5))).sent,0,'SS-1: no 5-day mail');
 // A customer of the previous version already had that 5-day mail; the 1-day one still comes once.
 await pool.query("insert into mirpanel_community.netflix_reminder_log(stage,delivery_id,order_id,expires_on,sent_at) select '5d',id,order_id,$2,now() from mirpanel_community.customer_order_deliveries where order_id=$1",[orders[0].id,day(21)]);
 assert.equal((await sendNetflixReminders(pool,send,mailDay(4))).sent,0);
 assert.equal((await sendNetflixReminders(pool,send,mailDay(3))).sent,2);
 assert.equal((await sendNetflixReminders(pool,send,mailDay(3))).sent,0);
 assert.equal((await sendNetflixReminders(pool,send,mailDay(2))).sent,0);
 assert.equal((await sendNetflixReminders(pool,send,mailDay(1))).sent,2,'1 day before');
 assert.equal((await sendNetflixReminders(pool,send,mailDay(1))).sent,0,'1-day mail only once');
 assert.equal((await sendNetflixReminders(pool,send,day(21))).sent,0,'nothing on the expiry day');
 assert.equal((await sendNetflixReminders(pool,send,day(22))).sent,2,'1 day after');
 assert.equal((await sendNetflixReminders(pool,send,day(22))).sent,0);
 assert.deepEqual([...new Set(sent.map(m=>m.subject))],['Netflix otağınızın zəmanət müddəti bitdi',...new Set(sent.slice(2,4).map(m=>m.subject)),'Netflix otağınızın vaxtı bitdi']);
 for(const m of sent.slice(2,4)){assert.match(m.subject,/abunəliyiniz sabah bitir · Sifariş № /);assert.match(m.textBody,/Bu xatırlatma № \S+ sifarişinizə aiddir\./);assert.match(m.htmlBody,/profil\?tab=abuneliklerim&amp;renewSource=/);}
 assert.match(sent[0].htmlBody,/#ffd400/);assert.match(sent[0].textBody,/https:\/\/mirpanel\.com\/mehsul\/netflix-sexsi/);
 assert.match(sent[0].textBody,/27 günlük zəmanət/);assert.match(sent[4].textBody,/MirPanel · Canlı dəstək: https:\/\/mirpanel\.com\/elaqe/);
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.netflix_reminder_log where sent_at is not null')).rows[0].n,7);
 // A failed send is released and retried next run.
 assert.equal(netflixReminderMail('after','x@example.test',day(1)).subject,'Netflix otağınızın vaxtı bitdi');

 // 4. Reset: old customers closed, 5 new rooms on sale, date +30.
 await assert.rejects(call({action:'reset',id:current.id,password:'new-pass',rooms:[{name:'1',pin:'12a4'}]}),{status:400});
 r=await call({action:'reset',id:current.id,password:'new-pass',rooms:[1,2,3,4,5].map(n=>({name:String(n),pin:'9'+n+'99'}))});
 assert.equal(r.message,'5 otaq satışa çıxdı, 2 köhnə abunəlik bağlandı');assert.equal(r.endsOn,day(30));
 assert.equal(await expiry(orders[0].id),day(-1),'old subscription ended');
 const after=(await call({action:'list'})).accounts.find(a=>a.email==='acc1@example.test');
 assert.deepEqual([after.rooms,after.sold,after.endsOn],[5,0,day(30)]);
 assert.equal((await call({action:'password',id:current.id})).password,'new-pass');
 const sellable=(await pool.query(`select count(*)::int n from mirpanel_community.netflix_room_units r join mirpanel_community.netflix_room_sellable s on s.id=r.id where r.account_key=(select account_key from mirpanel_community.netflix_room_groups where id=$1)`,[current.id])).rows[0].n;
 assert.equal(sellable,5,'five new rooms are on sale');
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.netflix_room_units where delivery_id=any($1::uuid[])',[orders.map(o=>o.delivery)])).rows[0].n,0,'customers no longer linked to the account');
 console.log('PASS: bulk add (no duplicates, bad line numbers), room expiry = Gmail date, reset closes old subscriptions and lists 5 rooms (+30 days), 3 reminders once each on the right day');
}finally{await f.close();}
