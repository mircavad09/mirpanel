const money=(n,c='AZN')=>(n/100).toFixed(2).replace('.',',')+' '+(c==='AZN'?'₼':c);
function lines(ctx,text,width){const result=[];let line='';for(const word of String(text).split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width>width&&line){result.push(line);line=word;}else line=next;}if(line)result.push(line);return result;}
function text(ctx,value,x,y,width,size,color='#fff',weight=700,max=4){
 ctx.fillStyle=color;let chunks;do{ctx.font=`${weight} ${size}px Arial, sans-serif`;chunks=lines(ctx,value,width);if(chunks.length<=max||size<=20)break;size-=2;}while(true);
 for(const line of chunks.slice(0,max)){ctx.fillText(line,x,y);y+=size*1.28;}return y;
}
function rounded(ctx,x,y,w,h,r,fill){ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function contain(ctx,image,x,y,w,h){const ratio=Math.min(w/image.width,h/image.height),iw=image.width*ratio,ih=image.height*ratio;ctx.drawImage(image,x+(w-iw)/2,y+(h-ih)/2,iw,ih);}
async function image(url){const response=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Şəkil yüklənmədi.');const blob=await response.blob(),src=URL.createObjectURL(blob);try{const img=new Image();img.src=src;await img.decode();return img;}finally{URL.revokeObjectURL(src);}}
export async function makeStatusImage(data,imageAt){
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;const ctx=canvas.getContext('2d');
 const bg=ctx.createLinearGradient(0,0,1080,1920);bg.addColorStop(0,'#1c1c18');bg.addColorStop(.55,'#090b0e');bg.addColorStop(1,'#282009');ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1920);
 ctx.strokeStyle='#d5ad32';ctx.lineWidth=3;ctx.beginPath();ctx.roundRect(44,44,992,1832,38);ctx.stroke();
 const logo=await image(imageAt('logo'));contain(ctx,logo,80,85,110,110);text(ctx,'MIRPANEL',220,158,750,54,'#ffdb42',800);
 const gold=ctx.createLinearGradient(80,0,1000,0);gold.addColorStop(0,'#fff09a');gold.addColorStop(.6,'#ffd21e');gold.addColorStop(1,'#e6a51a');
 text(ctx,data.title,80,300,920,72,gold,800,3);
 const count=data.items.length,top=490,bottom=1510,available=bottom-top;
 for(let index=0;index<count;index++){
  const item=data.items[index],height=Math.min(count===1?950:290,available/count-12),y=top+index*(height+12),single=count===1;
  rounded(ctx,78,y,924,height,24,'#202321');
  const product=await image(imageAt(index));
  if(single){contain(ctx,product,125,y+40,830,450);let ty=text(ctx,item.title,124,y+560,832,58,'#fff',800,3);ty=text(ctx,item.plan,124,ty+18,832,44,'#e6e5dc',600,3);text(ctx,`${item.quantity} ədəd`,124,ty+24,832,36,'#ffdc45',700);}
  else{const size=Math.min(180,height-26);contain(ctx,product,100,y+13,size,size);const left=120+size,width=850-size;let ty=text(ctx,item.title,left,y+Math.min(50,height*.25),width,Math.min(42,height*.22),'#fff',800,2);ty=text(ctx,item.plan,left,ty+8,width,Math.min(34,height*.18),'#ddd',600,2);if(height>110)text(ctx,`${item.quantity} ədəd`,left,ty+10,width,28,'#ffdc45');}
 }
 text(ctx,data.paid?'Satış məbləği':'Ödəniş məbləği',80,1610,920,34,'#c6c6bd',500);
 text(ctx,money(data.amountCents,data.currency),80,1715,920,90,gold,800,1);
 ctx.fillStyle='#ffcf21';ctx.fillRect(80,1770,920,2);text(ctx,'mirpanel.com',80,1840,920,46,'#fff',700);
 const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));if(!blob)throw Error('PNG hazırlana bilmədi.');return blob;
}
export async function openStatusShare({id,api,trigger}){
 const dialog=document.createElement('dialog');dialog.className='orderStatusShareDialog';dialog.setAttribute('aria-label','Status üçün paylaş');
 const heading=document.createElement('h2'),status=document.createElement('p'),preview=document.createElement('img'),actions=document.createElement('div'),download=document.createElement('a'),share=document.createElement('button'),close=document.createElement('button');
 heading.textContent='Status üçün paylaş';status.setAttribute('role','status');status.textContent='1080 × 1920 şəkil hazırlanır…';preview.alt='Məxfi məlumatları olmayan status önizləməsi';preview.hidden=true;actions.className='orderStatusShareActions';
 download.className='btn primary';download.textContent='Şəkli yüklə';download.hidden=true;download.download='mirpanel-status.png';share.type=close.type='button';share.className=close.className='btn';share.textContent='Paylaş';share.hidden=true;close.textContent='Bağla';
 close.onclick=()=>dialog.close();actions.append(download,share,close);dialog.append(heading,status,preview,actions);document.body.append(dialog);dialog.showModal();close.focus();let objectUrl;
 dialog.addEventListener('close',()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);dialog.remove();trigger?.focus();},{once:true});
 try{
  const data=await api('/api/admin/payment-orders/'+encodeURIComponent(id)+'/status-share');if(!dialog.open)return;
  if(!Array.isArray(data.items)||!data.items.length||!Number.isSafeInteger(data.amountCents))throw Error('Paylaşım üçün məhsul və məbləğ məlumatı tam deyil.');
  const blob=await makeStatusImage(data,item=>'/api/admin/payment-orders/'+encodeURIComponent(id)+'/share-image?item='+item);if(!dialog.open)return;
  objectUrl=URL.createObjectURL(blob);preview.src=download.href=objectUrl;preview.hidden=download.hidden=false;status.textContent='1080 × 1920 PNG · Müştəri və daxili maliyyə məlumatları daxil deyil.';
  const file=new File([blob],'mirpanel-status.png',{type:'image/png'});
  if(navigator.canShare?.({files:[file]})&&navigator.share){share.hidden=false;share.onclick=async()=>{try{await navigator.share({files:[file]});}catch(e){if(e.name!=='AbortError')status.textContent='Paylaşım açılmadı. Şəkli yükləyib özünüz paylaşa bilərsiniz.';}};}
 }catch{if(dialog.open)status.textContent='Şəkil hazırlana bilmədi. Məhsul şəklini və bağlantını yoxlayıb yenidən açın.';}
}
