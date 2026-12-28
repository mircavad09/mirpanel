// The published site as Cloudflare Pages serves it: real edge middleware, page functions and
// static files, with synthetic API answers. Requests to other hosts are blocked by the caller.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {onRequest} from '../../functions/_middleware.js';
import {onRequest as sertler} from '../../functions/sertler/[[path]].js';
import {onRequest as haqqimizda} from '../../functions/haqqimizda/[[path]].js';
import {onRequest as elaqe} from '../../functions/elaqe/[[path]].js';
import {onRequest as payments} from '../../functions/api/payments/[[path]].js';
import {onRequest as sebet} from '../../functions/sebet.js';
import {onRequest as balans} from '../../functions/balans.js';

const root=new URL('../../',import.meta.url),origin='https://mirpanel.com';
const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.txt':'text/plain; charset=utf-8','.xml':'application/xml'};
const pages={sertler,haqqimizda,elaqe,sebet,balans};
async function file(path){
 let name=decodeURIComponent(path).replace(/^\/+/,'')||'index.html';
 if(name==='mehsul')name='mehsul.page';
 if(/^(?:mehsul|kateqoriya)\/[a-z0-9-]+$/.test(name))name+='.page';
 if(name.includes('..'))return new Response('',{status:404});
 try{return new Response(await readFile(new URL(name,root)),{headers:{'Content-Type':types[extname(name)]||'text/html; charset=utf-8'}});}
 catch{return new Response('Not found',{status:404,headers:{'Content-Type':'text/plain'}});}
}
export const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function startSite({api=()=>null}={}){
 const seen=[];
 const answer=async request=>{
  const url=new URL(request.url);
  if(url.pathname.startsWith('/api/')){
   seen.push(url.pathname+url.search);
   if(url.pathname==='/api/payments/shop/whatsapp')return payments({request});
   return await api(url,request)||json({error:'Sınaq cavabı yoxdur.'},url.pathname.startsWith('/api/community/')?401:503);
  }
  if(url.pathname.startsWith('/community-assets/'))return file('/mirpanel-admin/community/public/'+url.pathname.split('/').pop());
  const next=async input=>{
   const target=input?new URL(input.url||input,url):url,key=target.pathname.replace(/^\/|\/$/g,'');
   if(!input&&pages[key])return pages[key]({request,next:x=>file(new URL(x.url).pathname),env:{ASSETS:{fetch:x=>file(new URL(x.url).pathname)}}});
   return file(target.pathname);
  };
  return onRequest({request,next,env:{ASSETS:{fetch:x=>file(new URL(x.url).pathname)}}});
 };
 const server=createServer(async(req,res)=>{
  try{
   const chunks=[];for await(const c of req)chunks.push(c);
   const headers=new Headers(req.headers);headers.delete('origin');headers.delete('host');
   const out=await answer(new Request(origin+req.url,{method:req.method,headers,redirect:'manual',...(chunks.length&&req.method!=='GET'?{body:Buffer.concat(chunks)}:{})}));
   const head=Object.fromEntries(out.headers);delete head['content-security-policy'];
   res.writeHead(out.status,head);res.end(Buffer.from(await out.arrayBuffer()));
  }catch(error){res.writeHead(500);res.end(String(error?.stack));}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {origin:'http://127.0.0.1:'+server.address().port,seen,close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
}
