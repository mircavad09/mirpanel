import loadHeif from './support-heic-decoder.js?v=1.23.7';

self.onmessage=async({data:buffer})=>{
 let decoder,images,lib;
 try{
  lib=await loadHeif();
  decoder=new lib.HeifDecoder();
  images=decoder.decode(new Uint8Array(buffer));
  const image=images.find(item=>item.is_primary())||images[0];
  if(!image)throw Error();
  const width=image.get_width(),height=image.get_height();
  if(width<1||height<1||width*height>60_000_000)throw Error();
  const pixels=new Uint8ClampedArray(width*height*4);
  await new Promise((resolve,reject)=>image.display({data:pixels,width,height},result=>result?resolve():reject(Error())));
  self.postMessage({width,height,pixels},[pixels.buffer]);
 }catch{self.postMessage({invalid:true});}
 finally{
  for(const image of images||[])image.free();
  if(decoder?.decoder)lib.heif_context_free(decoder.decoder);
 }
};
