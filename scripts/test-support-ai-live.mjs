import {requestCustomerSupportReply,supportCatalog} from '../mirpanel-admin/community/support-ai-reply.mjs';

export const cases=[
 ['salam',/salam|xoş/i],
 ['netflix almaq isteyirem',/Netflix.*(?:5,99|5\.99).*₼/is,1],
 ['necesiz',/hansı|qiymət/i],
 ['spotify neter alim',/paket.*səbət/is,2],
 ['capcut nece',/4[,.]99.*₼/is,3],
 ['chatgpt var?',/(?:stok|mövcud|var).*15[,.]99|15[,.]99.*(?:stok|mövcud|var)/is,4],
 ['sifarisim haradadir',/hazırlan/iu],
 ['sifre sehvdir',/şifr|giriş|operator/iu,0,['collect','handoff']],
 ['operator',/operator|məhsul|problem/iu,0,['collect']],
 ['zxczxc',/\?|aydın|kömək/iu],
 ['rahmet',/xoş|sağ|buyur|dəyməz|məmnun/iu],
 ['ne vaxt hazir olur',/60/],
 ['ne vaxt hazir olur',/10:00/],
 ['сколько стоит netflix',/Netflix.*5[,.]99/is,1],
 ['endirim var?',/endirim|4[,.]99|5[,.]99/iu]
];
const products=['Netflix','Spotify','CapCut','ChatGPT'].map((title,i)=>({
 id:title.toLowerCase(),title,plans:[{label:'1 aylıq',price:[5.99,5.49,4.99,15.99][i],...(i===2?{oldPrice:8.99}:{})}]
}));
const catalog=supportCatalog({products},undefined,new Map(products.map(p=>[p.id,['var']])));
const orders=[{code:'81234',product:'Netflix',plan:'1 aylıq',status:'Hazırlanır'}];

export async function runModelCases(env=process.env){
 const results=await Promise.all(cases.map(async([body,pattern,link,actions],i)=>{
  try{
   const reply=await requestCustomerSupportReply({orders,catalog,history:[{sender:'customer',body}],
    now:new Date(i===12?'2026-12-19T22:00:00Z':'2026-12-19T12:00:00Z')},env);
   const visible=reply.text.split('\n').filter(line=>!line.startsWith('https://')).join('\n');
   const sentences=visible.match(/[.!?]+(?=\s|$)/g)?.length||1;
   const valid=pattern.test(visible)&&sentences<=4&&(!link||reply.text.includes(catalog[link-1].url))&&
     (!actions||actions.includes(reply.action))&&(i!==9||!/şəkil|ekran/i.test(visible));
   return {n:i+1,valid,action:reply.action,text:visible};
  }catch(error){return {n:i+1,valid:false,code:error.code||'ERROR'};}
 }));
 return results;
}

if(process.argv[1]?.endsWith('test-support-ai-live.mjs')){
 const results=await runModelCases();
 for(const row of results)console.log('CHAT_EVAL '+JSON.stringify(row));
 process.exitCode=results.filter(row=>row.valid).length>=13?0:1;
}
