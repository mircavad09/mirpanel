import fs from 'node:fs';
import assert from 'node:assert/strict';
import {supportAdminFixture} from './support-admin-fixture.mjs';
const f=await supportAdminFixture();let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 const order=await f.pool.query('select * from public.payment_orders where id=$1',[f.orders.a]);
 const first=await f.detail('owner',f.ids.a,f.orders.a);
 eq(first.customer.name,'Sınaq Alıcısı');eq(first.customer.avatarUrl,'/community-assets/avatar-pisik.webp');eq(first.items[0].image,'/assets/logo.png');
 const id=f.id(),bytes=fs.readFileSync('mirpanel-admin/community/public/avatar-pisik.webp');
 await f.pool.query("insert into profile_media(id,user_id,kind,bytes) values($1,'a','avatar',$2)",[id,bytes]);
 await f.pool.query("update community_profiles set avatar_path=$1 where user_id='a'",[id+'.webp']);
 const uploaded=await f.detail('owner',f.ids.a,f.orders.a);
 eq(uploaded.customer.avatarUrl,'data:image/webp;base64,'+bytes.toString('base64'));
 await f.pool.query("update community_profiles set avatar_path=null where user_id='a'");
 eq((await f.detail('owner',f.ids.a,f.orders.a)).customer.avatarUrl,null);
 await f.pool.query("update community_profiles set avatar_path=$1,blocked=true where user_id='a'",[id+'.webp']);
 eq((await f.detail('owner',f.ids.a,f.orders.a)).customer.avatarUrl,null);
 eq((await f.pool.query('select * from public.payment_orders where id=$1',[f.orders.a])).rows,order.rows);
 await assert.rejects(f.detail('owner',f.ids.b,f.orders.a),e=>e.status===404);checks++;
 await assert.rejects(f.detail('staff',f.ids.a,f.orders.a),e=>[403,404].includes(e.status));checks++;
 console.log(JSON.stringify({checks,readOnlyOrder:true,authorizedAvatar:true,productionWrites:0}));
}finally{await f.close();}
