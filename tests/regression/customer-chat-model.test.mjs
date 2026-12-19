import test from 'node:test';
import assert from 'node:assert/strict';
import {setAnthropicFetch} from '../../mirpanel-admin/community/anthropic.mjs';
import {requestCustomerSupportReply} from '../../mirpanel-admin/community/support-ai-reply.mjs';

test('a catalog question reaches Claude without forwarding private chat text',async()=>{
 let sent;
 setAnthropicFetch(async (_url,request)=>{
  sent=JSON.parse(request.body);
  return {ok:true,json:async()=>({content:[{type:'text',text:JSON.stringify({action:'answer',text:'CapCut paketinin qiyməti 4,99 ₼.',product:1})}]})};
 });
 try{
  const result=await requestCustomerSupportReply({
   orders:[],catalog:[{name:'CapCut',url:'https://mirpanel.com/mehsul/capcut',plans:[{name:'1 ay',price:4.99}]}],
   history:[{sender:'customer',body:'capcut nece? fixture@example.test Private-Pass-123'}]
  },{ANTHROPIC_API_KEY_CUSTOMER:'synthetic-key'});
  assert.equal(sent.model,'claude-haiku-5-5');
  assert.match(sent.messages[0].content,/capcut nece/i);
  assert.doesNotMatch(sent.messages[0].content,/example\.test|Private-Pass-123/);
  assert.match(result.text,/4,99 ₼/);
 }finally{setAnthropicFetch(null);}
});
import {runModelCases} from '../../scripts/test-support-ai-live.mjs';

test('all fifteen scenarios exercise the provider adapter with isolated responses',async()=>{
 const replies=[
  ['answer','Salam, necə kömək edə bilərəm?'],
  ['answer','Netflix paketi 5,99 ₼. Məhsulu açıb paketi seçin.',1],
  ['answer','Hansı məhsulun qiymətini soruşursunuz?'],
  ['answer','Spotify paketini seçin, səbətə əlavə edin və ödəyin.',2],
  ['answer','CapCut paketi 4,99 ₼.',3],
  ['answer','ChatGPT stokda var. Paket 15,99 ₼.',4],
  ['answer','Netflix sifarişiniz hazırlanır.'],
  ['collect','Giriş problemi üçün məhsulu və ya sifariş nömrəsini qısaca yazın.'],
  ['collect','Operatora qoşulmaq üçün problemi qısaca yazın.'],
  ['answer','Nə ilə kömək etməyimi istəyirsiniz?'],
  ['answer','Dəyməz, xoş günlər!'],
  ['answer','Təhvil adətən 0–60 dəqiqə çəkir.'],
  ['answer','İş saatları 10:00-dan başlayır.'],
  ['answer','Netflix paketi 5,99 ₼.',1],
  ['answer','CapCut endirimdədir, qiyməti 4,99 ₼.',3],
 ];
 const expected=['salam','netflix almaq isteyirem','necesiz','spotify neter alim','capcut nece','chatgpt var?','sifarisim haradadir','sifre sehvdir','operator','','rahmet','ne vaxt hazir olur','ne vaxt hazir olur','сколько стоит netflix','endirim var?'];
 let calls=0;
 setAnthropicFetch(async(_url,request)=>{
  const prompt=JSON.parse(JSON.parse(request.body).messages[0].content);
  const index=calls++;
  assert.equal(prompt.conversation.at(-1).text,expected[index]);
  assert.equal(prompt.offHours,index===12);
  const [action,text,product=0]=replies[index];
  return Response.json({content:[{type:'text',text:JSON.stringify({action,text,product,summary:''})}]});
 });
 try{
  const results=await runModelCases({ANTHROPIC_API_KEY_CUSTOMER:'synthetic-key'});
  assert.equal(calls,15);
  assert.deepEqual(results.filter(row=>!row.valid),[]);
 }finally{setAnthropicFetch(null);}
});
