import {randomUUID} from 'node:crypto';
import {ensureSchema} from './schema-setup.mjs';

const table='mirpanel_community.support_faq';
const defaults={start:'10:00',end:'00:00',categories:[
 ['📦 Sifariş və təhvil','Sifarişimi harada görə bilərəm?','Sifarişlərinizi https://mirpanel.com/sifarislerim səhifəsində görə bilərsiniz.'],
 ['🔑 Hesab, giriş və kod','Hesab məlumatlarım haradadır?','Sifarişlərim bölməsində müvafiq sifarişi açın.'],
 ['💳 Ödəniş və balans','Ödənişlərimi harada görə bilərəm?','Hesabınızdakı Ödənişlərim bölməsini açın.'],
 ['🛒 Məhsul və qiymət','Paketin qiymətini necə görüm?','Məhsulu açıb paketi seçin. Cari qiymət paket seçimində göstərilir.'],
 ['🔄 Yeniləmə və qaytarma','Abunəliyimi harada yeniləyə bilərəm?','Profilinizdə Abunəliklərim bölməsini açın.']
].map(([name,question,answer],index)=>({id:'category-'+index,name,questions:[{id:'question-'+index,question,answer}]}))};
const schema=`create table if not exists ${table}(id boolean primary key check(id), document jsonb not null);
revoke all on ${table} from public,anon,authenticated;`;
const invalid=()=>Object.assign(Error('FAQ məlumatlarını yoxlayın.'),{status:400});
const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
function field(value,max){
 if(typeof value!=='string'||!value.trim()||value.length>max)throw invalid();
 return value.trim();
}
function normalize(input){
 if(!time.test(input?.start)||!time.test(input?.end)||input.start===input.end||!Array.isArray(input.categories)||input.categories.length>50)throw invalid();
 const seen=new Set();
 const distinct=value=>{
  const key=typeof value==='string'&&/^[a-z0-9-]{1,64}$/i.test(value)?value:randomUUID();
  if(seen.has(key))throw invalid();
  seen.add(key);return key;
 };
 return {start:input.start,end:input.end,categories:input.categories.map(cat=>{
  if(!Array.isArray(cat?.questions)||cat.questions.length>50)throw invalid();
  return {id:distinct(cat.id),name:field(cat.name,100),questions:cat.questions.map(q=>({
   id:distinct(q?.id),question:field(q?.question,220),answer:field(q?.answer,3000)
  }))};
 })};
}
export async function supportFaq(pool,{owner=false,input}={}){
 if(input!==undefined&&!owner)throw Object.assign(Error('Bu bölmə yalnız adminə açıqdır.'),{status:403});
 await ensureSchema(pool,'support-faq-v1',schema);
 if(input!==undefined){
  const doc=normalize(input);
  await pool.query(`insert into ${table} values(true,$1) on conflict(id) do update set document=excluded.document`,[doc]);
  return doc;
 }
 const doc=(await pool.query(`select document from ${table} where id=true`)).rows[0]?.document??defaults;
 return owner?doc:{...doc,categories:doc.categories.filter(cat=>cat.questions.length)};
}
export function outsideSupportHours({start,end},at=new Date()){
 const local=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Baku'}).format(at);
 return start<end?local<start||local>=end:local>=end&&local<start;
}
export function faqEscalation(doc,choice){
 if(choice===true)return 'Operatorla danışmaq istəyirəm.';
 const question=doc.categories.flatMap(cat=>cat.questions).find(q=>q.id===choice);
 if(!question)throw invalid();
 return 'FAQ-da baxdım: «'+question.question+'» (kömək etmədi). Operatorla danışmaq istəyirəm.';
}
