import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.MIRPANEL_CART_V2_TEST='1';
const {shopFixture}=await import('../../scripts/shop-test-fixture.mjs');
import {extractAdminState,normalizeAdminPayload} from '../../mirpanel-admin/core.mjs';
import {randomBytes} from 'node:crypto';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {customerOrderInputs} from '../../mirpanel-admin/customer-order-inputs.mjs';

test('SR-1.8: every order flow is paid on the site and keeps the phone answer; old saved answers stay',async()=>{
 const paymentConfig={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')},security=createPaymentSecurity(paymentConfig);
 const f=await shopFixture({paymentConfig}),{pool,shop,id,catalog}=f;
 try{
  const state=extractAdminState(readFileSync(new URL('../../app.js',import.meta.url),'utf8'));
  const source=state.products.find(p=>p.formFields?.some(field=>/telefon nömrəniz/i.test(field.label)));
  const stored={...source,formFields:[{key:'custom_old_phone',type:'tel',label:'Whatsapp nömrəniz',required:true,enabled:true,order:1}],plans:[{...source.plans[0],price:5,active:true}]};
  const flows=['direct_whatsapp','form_then_whatsapp','confirm_then_whatsapp','form_confirm_whatsapp'];
  const products=normalizeAdminPayload({...state,products:flows.map((orderFlow,i)=>({...stored,id:'sr1_'+i,seoSlug:'sr1-'+i,orderFlow}))}).products;
  catalog.products.push(...products);
  await pool.query("insert into wallet_accounts(user_id,cents) values('a',5000)");
  const owner='a'.repeat(64),req={user:'a'};
  for(const [i,product]of products.entries()){
   const item={productId:product.id,planIndex:0,quantity:1},quote=(await shop.quote(req,[item],owner)).items[0];
   assert.deepEqual(quote.fields.map(x=>[x.key,x.label,x.required]),[['custom_old_phone','Telefon nömrəniz',true]],flows[i]);
   await assert.rejects(shop.saveDraft(req,owner,{id:id(),productId:product.id,planIndex:0,values:{},termsVersion:quote.termsVersion}));
   const phone='+994 00 000 00 0'+i,draftId=id();
   await shop.saveDraft(req,owner,{id:draftId,productId:product.id,planIndex:0,values:{custom_old_phone:phone},termsVersion:quote.termsVersion});
   const paid=await shop.checkout(req,owner,{items:[{...item,draftId,termsVersion:quote.termsVersion}],mode:'wallet',consentAccepted:true,requestId:id(),expectedTotalCents:500});
   assert.doesNotMatch(JSON.stringify(paid),/whatsappUrl|wa\.me/);
   const order=(await pool.query('select * from payment_orders where id=$1',[paid.orderId])).rows[0];
   const line=order.checkout_snapshot.items[0];assert.ok(!JSON.stringify(line).includes(phone));
   assert.deepEqual(customerOrderInputs(order,security)[0].fields.map(x=>[x.label,x.value]),[['Telefon nömrəniz',phone]]);
  }
  // An answer saved before the rename: same key and value, shown under the new name.
  const old={product_id:'x',checkout_snapshot:{cartVersion:2,items:[{fields:[{key:'custom_old_phone',type:'tel',label:'Whatsapp nömrəniz'}],detailsCipher:security.encryptSecret(JSON.stringify({custom_old_phone:'+994 00 111 11 11'}))}]}},before=structuredClone(old);
  assert.deepEqual(customerOrderInputs(old,security)[0].fields.map(x=>[x.label,x.value]),[['Telefon nömrəniz','+994 00 111 11 11']]);
  assert.deepEqual(old,before);
 }finally{await f.close();}
});
