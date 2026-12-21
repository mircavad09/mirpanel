import {createHash} from 'node:crypto';
import {receiptFromBuffer,detectReceiptType} from '../payment-security.mjs';

const maxBytes=5*1024*1024;
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export function supportFile(input){
 const base64=input?.base64;
 if(typeof base64!=='string')throw fail('Şəkil məlumatı düzgün deyil.');
 if(base64.length>Math.ceil(maxBytes/3)*4)throw fail('Şəkil çox böyükdür.',413);
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))throw fail('Şəkil məlumatı düzgün deyil.');
 const bytes=Buffer.from(base64,'base64');
 if(bytes.length>maxBytes)throw fail('Şəkil çox böyükdür.',413);
 if(bytes.toString('base64')!==base64)throw fail('Şəkil məlumatı düzgün deyil.');
 const file=detectReceiptType(bytes);
 if(!['jpeg','jpg','png','webp'].includes(file?.extension))throw fail('Yalnız şəkil göndərmək olar');
 try{
  if(file.extension==='webp'){
   if(bytes.length<20||bytes.readUInt32LE(4)+8!==bytes.length||!['VP8 ','VP8L','VP8X'].includes(bytes.toString('ascii',12,16)))throw Error();
  }else{
   receiptFromBuffer(bytes,file.mimeType,maxBytes);
   if(file.mimeType==='image/png'&&!bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')))throw Error();
   if(file.mimeType==='image/jpeg'&&(bytes.at(-2)!==255||bytes.at(-1)!==217))throw Error();
  }
 }catch{throw fail('Şəkil zədələnib və ya tam yüklənməyib.');}
 const name=String(input.name||'Şəkil').replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,160);
 return {bytes,mime:file.mimeType,name,sha:createHash('sha256').update(bytes).digest('hex')};
}
