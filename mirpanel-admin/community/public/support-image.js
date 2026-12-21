const megabyte=1024*1024;
const imageOnly='Yalnız şəkil göndərmək olar';
const unreadable='Şəkli açmaq olmadı. Başqa şəkil seçin.';
const tooLarge='Şəkil çox böyükdür. Daha kiçik şəkil seçin.';

async function typeOf(file){
 const bytes=new Uint8Array(await file.slice(0,256).arrayBuffer());
 const ascii=(offset,length)=>String.fromCharCode(...bytes.subarray(offset,offset+length));
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes[0]===137&&ascii(1,7)==='PNG\r\n\x1a\n')return 'image/png';
 if(ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP')return 'image/webp';
 if(ascii(4,4)==='ftyp'){
  const brands=[ascii(8,4)];
  const boxSize=new DataView(bytes.buffer).getUint32(0);
  for(let i=16;i+4<=Math.min(bytes.length,boxSize);i+=4)brands.push(ascii(i,4));
  if(brands.some(brand=>['heic','heix','hevc','hevx','heim','heis','hevm','hevs','heif'].includes(brand))||
    brands.includes('mif1')&&!brands.some(brand=>['avif','avis','mp41','mp42','isom','avc1'].includes(brand)))return 'image/heic';
 }
 throw Error(imageOnly);
}

async function decodeHeic(blob){
 const buffer=await blob.arrayBuffer();
 const worker=new Worker(new URL('./support-heic-worker.js?v=mobile-images-1',import.meta.url),{type:'module'});
 let timer;
 try{
  return await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error(unreadable)),25000);
   worker.onmessage=({data})=>data.pixels?resolve(data):reject(Error(unreadable));
   worker.onerror=()=>reject(Error(unreadable));
   worker.postMessage(buffer,[buffer]);
  });
 }finally{clearTimeout(timer);worker.terminate();}
}

async function bitmap(blob,mime){
 if(typeof createImageBitmap==='function'){
  try{return await createImageBitmap(blob);}catch{}
 }
 const url=URL.createObjectURL(blob);
 try{
  const image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
  return image;
 }catch{
  if(mime!=='image/heic')throw Error(unreadable);
  const {width,height,pixels}=await decodeHeic(blob);
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  canvas.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
  return canvas;
 }finally{URL.revokeObjectURL(url);}
}

export async function prepareSupportImage(file){
 if(file.size>30*megabyte)throw Error(tooLarge);
 const mime=await typeOf(file),blob=file.slice(0,file.size,mime);
 let image,timer;
 try{
  image=await Promise.race([bitmap(blob,mime),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(unreadable)),30000);})]);
 }catch{throw Error(unreadable);}
 finally{clearTimeout(timer);}
 const canvas=document.createElement('canvas');
 try{
  let scale=Math.min(1,1600/Math.max(image.width,image.height));
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw Error(unreadable);
  for(const quality of [0.84,0.70,0.55,0.45]){
   canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const result=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
   if(result?.type==='image/jpeg'&&result.size<megabyte){
    const name=(file.name||'Şəkil').replace(/\.[^.]+$/,'').slice(0,140)||'Şəkil';
    return new File([result],name+'.jpg',{type:'image/jpeg'});
   }
   scale*=0.8;
  }
  throw Error(tooLarge);
 }finally{image.close?.();canvas.width=canvas.height=1;}
}

export function supportImageBytes(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result).split(',')[1]);
  reader.onerror=()=>reject(Error(unreadable));
  reader.readAsDataURL(file);
 });
}
