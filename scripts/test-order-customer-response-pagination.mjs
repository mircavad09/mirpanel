import assert from 'node:assert/strict';
import http from 'node:http';
import {createPaymentStore} from '../mirpanel-admin/payment-store.mjs';
const now=new Date().toISOString();
const records=Array.from({length:52},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),order_code:String(i+1),product_id:'ordinary',product_title:'Sınaq',status:'approved',payment_source:'wallet',payment_confirmed:true,created_at:now,approved_at:now,amount:5,plan_name:'1 ay',currency:'AZN',quantity:1,checkout_snapshot:{productId:'ordinary'}}));
const fixture=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://fixture'),q=u.searchParams;
 let rows=u.pathname.endsWith('/payment_orders')?records.filter(r=>!q.has('id')||q.get('id').slice(4,-1).split(',').includes(r.id)).reverse():[];
 const total=rows.length,offset=Number(q.get('offset')||0);
 rows=rows.slice(offset,offset+Number(q.get('limit')||1000));
 res.writeHead(200,{'content-type':'application/json','content-range':'0-'+Math.max(rows.length-1,0)+'/'+total});res.end(JSON.stringify(rows));
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
try{
 const store=createPaymentStore({supabaseUrl:'http://127.0.0.1:'+fixture.address().port,supabaseSecretKey:'fixture'});
 const pendingDeliveryProgress=async()=>records.map(o=>({id:o.id,remaining:[1]})),pendingDeliveries=async ids=>ids;
 const waiting=records[51].id,responded=records[0].id;
 const orderResponseTimes=async()=>new Map([[waiting,{requested_at:now}],[responded,{responded_at:'2099-01-01T00:00:00Z'}]]);
 const get=page=>store.listOrders({tab:'pending',pendingStage:'delivery',listOnly:'true',page},[],{pendingDeliveryProgress,pendingDeliveries,orderResponseTimes});
 const [first,second]=await Promise.all([get(1),get(2)]);
 assert.equal(first.pagination.total,52);assert.equal(first.orders.length,50);assert.equal(second.orders.length,2);
 assert.equal(first.orders[0].id,responded);assert.equal(second.orders.at(-1).id,waiting);
 assert.equal(new Set([...first.orders,...second.orders].map(o=>o.id)).size,52);
 console.log('PASS server ordering before pagination, 52 orders / 2 pages');
}finally{await new Promise(resolve=>fixture.close(resolve));}
