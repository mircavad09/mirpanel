// Only the existing second side banner is changed through normal admin APIs.
import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {request} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {existingAdminCredentials} from './support-authorized-access.mjs';
const host='https://mirpanel-frankfurt.onrender.com',target='9dee16d5-1997-fd66-76af-8924302d354e',out='../../outputs/product-request-20261129';fs.mkdirSync(out,{recursive:true});
const c=await request.newContext({baseURL:host});let csrf;
const api=async(path,method='GET',data)=>{const r=await c.fetch(path,{method,...(data?{data}:{}),headers:{Origin:host,...(csrf?{'X-CSRF-Token':csrf}:{})}});if(!r.ok())throw Error('ADMIN_API_'+r.status());return r.json();};
const stable=b=>({id:b.id,title:b.title,order:b.order,active:b.active,url:b.url,placement:b.placement,focus:b.focus,productId:b.productId,newTab:b.newTab,image:b.image?.split('?')[0],mobileImage:b.mobileImage?.split('?')[0]});
try{
 await api('/api/login','POST',await existingAdminCredentials());csrf=(await api('/api/session')).csrfToken;
 const before=(await api('/api/admin/homepage-banners')).banners,old=before.find(b=>b.id===target);assert(old);assert.equal(before.filter(b=>b.placement==='side'&&b.active).sort((a,b)=>a.order-b.order)[1].id,target);
 const backup=out+'/banner-before.json';if(!fs.existsSync(backup)){fs.writeFileSync(backup,JSON.stringify(before.map(stable),null,2));const original=await fetch(old.image);assert(original.ok);fs.writeFileSync(out+'/previous-right-lower-banner.png',Buffer.from(await original.arrayBuffer()));}
 const options={placement:old.placement,focus:old.focus,linkType:'custom',url:'/?productRequest=1',newTab:false,mobileImage:''};
 const file=fs.readFileSync('assets/product-request-20261129.png');
 if(old.url!=='/?productRequest=1'){
  const prepared=await api('/api/admin/homepage-banners/uploads','POST',{operationId:randomUUID(),targetId:target,imageRole:'desktop',options,fileName:'product-request-20261129.png',size:file.length});
  if(!prepared.completed){const body=new FormData();body.append('cacheControl','3600');body.append('',new File([file],'product-request-20261129.png',{type:'image/png'}));const upload=await fetch(prepared.signedUrl,{method:'PUT',headers:{'x-upsert':'true'},body,signal:AbortSignal.timeout(60000)});if(!upload.ok)throw Error('STORAGE_UPLOAD_'+upload.status);await api('/api/admin/homepage-banners/uploads/'+prepared.operationId+'/complete','POST',{options});}
 }
 const current=(await api('/api/admin/homepage-banners')).banners.find(b=>b.id===target);
 await api('/api/admin/homepage-banners/'+target,'PATCH',{order:current.order,active:current.active,version:current.version,title:'Bu məhsulu satışa çıxarın',...options});
 const after=(await api('/api/admin/homepage-banners')).banners;
 for(const b of before.filter(b=>b.id!==target))assert.deepEqual(stable(after.find(x=>x.id===b.id)),stable(b));
 const next=after.find(b=>b.id===target);assert.equal(next.url,'/?productRequest=1');assert.equal(next.title,'Bu məhsulu satışa çıxarın');const img=await fetch(next.image);assert(img.ok);assert(Buffer.from(await img.arrayBuffer()).equals(file));
 const proof={at:new Date().toISOString(),target,otherBannersUnchanged:true,imageByteMatch:true,placement:next.placement,order:next.order,url:next.url,title:next.title,realCustomerMessages:0};fs.writeFileSync(out+'/banner-release.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof,null,2));
}finally{if(csrf)await api('/api/logout','POST',{}).catch(()=>{});await c.dispose();}
