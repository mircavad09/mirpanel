import http from 'node:http';import https from 'node:https';import {Readable}from'node:stream';import {pipeline}from'node:stream/promises';
const hop=new Set(['host','connection','keep-alive','transfer-encoding','upgrade','proxy-authorization','proxy-authenticate','te','trailer']);
const panelPage=/^\/(?:admin(?:\.html)?|login(?:\.html)?|team(?:\/(?:login|settings))?|isci|satici|canli-destek)\/?$/;
const safeSegment=/^(?:api|admin|team|community|support|personal-replies|quick-replies|webhooks?|callback|epinby|events|login|logout|session|upload|profile|[a-f0-9-]{36})$/i;
function sendWrite(url,{method,headers,signal},incoming){
 return new Promise((resolve,reject)=>{
  const transport=url.protocol==='https:'?https:http;
  const outgoing=transport.request(url,{method,headers:Object.fromEntries(headers),signal},reply=>{
   const responseHeaders=new Headers();
   for(const [name,value] of Object.entries(reply.headers)){
    for(const entry of Array.isArray(value)?value:[value])if(entry!==undefined)responseHeaders.append(name,entry);
   }
   const body=Readable.toWeb(reply);
   resolve({status:reply.statusCode,headers:responseHeaders,body,raw:true});
  });
  outgoing.once('error',reject);
  // Node's HTTP transport frames the original bytes and never automatically retries a write.
  pipeline(incoming,outgoing).catch(reject);
 });
}
export function createDeploymentRelay({target,send,report=console.error}){
 const upstream=new URL(target);
 if(upstream.username||upstream.password||upstream.pathname!=='/'||upstream.search||upstream.hash)throw Error('INVALID_RELAY_TARGET');
 return http.createServer(async(req,res)=>{
  if(!req.url.startsWith('/')||req.url.startsWith('//')){res.writeHead(400);return res.end();}
  if(req.url==='/__deployment/health'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({ok:true,role:'relay',workers:false,target:upstream.hostname}));}
  if(req.headers['x-mirpanel-relay-hop']){res.writeHead(508);return res.end();}
  const url=new URL(req.url,upstream);
  if(url.origin!==upstream.origin){res.writeHead(400);return res.end();}
  const read=['GET','HEAD'].includes(req.method);
  if(read&&panelPage.test(url.pathname)){res.writeHead(307,{Location:url.href,'Cache-Control':'no-store'});return res.end();}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  req.once('aborted',()=>controller.abort());res.once('close',()=>{if(!res.writableFinished)controller.abort();});
  try{
   const headers=new Headers();for(const [name,value]of Object.entries(req.headers))if(!hop.has(name)&&value!==undefined)headers.set(name,Array.isArray(value)?value.join(', '):value);
   const oldOrigin='https://'+req.headers.host;
   if(headers.get('origin')===oldOrigin)headers.set('origin',upstream.origin);
   if(headers.get('referer')?.startsWith(oldOrigin+'/'))headers.set('referer',upstream.origin+headers.get('referer').slice(oldOrigin.length));
   headers.set('x-mirpanel-relay-hop','1');
   const options={method:req.method,headers,redirect:'manual',signal:controller.signal};
   const r=send?await send(url,{...options,...(!read?{body:Readable.toWeb(req),duplex:'half'}:{})}):read?await fetch(url,options):await sendWrite(url,options,req);
   clearTimeout(timer);for(const [name,value]of r.headers)if(!hop.has(name)&&name!=='set-cookie'&&(r.raw||name!=='content-encoding'&&name!=='content-length'))res.setHeader(name,value);
   const cookies=r.headers.getSetCookie?.()??(r.headers.has('set-cookie')?[r.headers.get('set-cookie')]:[]);if(cookies.length)res.setHeader('set-cookie',cookies);
   res.setHeader('X-Mirpanel-Region','frankfurt-via-legacy');res.statusCode=r.status;
   if(req.method==='HEAD'||!r.body)return res.end();await pipeline(Readable.fromWeb(r.body),res);
  }catch(error){
   const code=error?.cause?.code||error?.code||error?.name;
   const path=url.pathname.split('/').map(segment=>safeSegment.test(segment)?segment:segment?':segment':'').join('/');
   report('DEPLOYMENT_RELAY_FAILED',req.method,path,typeof code==='string'&&/^(?:[A-Z][A-Z0-9_]{1,63}|AbortError|TypeError)$/.test(code)?code:'RELAY_ERROR');
   if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store','Retry-After':'5'});res.end(JSON.stringify({error:'Xidmətə bağlantı alınmadı. Yenidən cəhd edin.',code:'REGION_UPSTREAM_UNAVAILABLE'}));}else res.destroy();}
  finally{clearTimeout(timer);}
 });
}
