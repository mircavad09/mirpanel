// Team panel HTTP layer: login/logout/me, owner-only "Komanda" API, and the central gate
// (requireRole / requireProductAccess) in front of every admin API for team sessions.
import crypto from 'node:crypto';
import {teamRule,teamBodyRule,orderAllowed,filterOrders,filterStock,filterTopupFinance,pickOrder,pickDelivery,maskContacts,VIEWS,CLIENT_ROUTES,AUDIT_LABELS} from './team-access.mjs';
export const TEAM_COOKIE='mirpanel_team';
const SHELL_ASSETS=new Set(['/package-sort.js','/unified-delivery-admin.js','/order-cost-editor.js','/admin-private-support.js','/admin-community-panel.js','/admin-community-panel.css','/admin-chat-view.js','/admin-wallet-users.js','/admin-wallet-users.css','/admin-staff-support.js','/admin-user-orders.js','/admin-user-controls.js','/admin-shop.js','/admin-topup-finance.css','/admin-users.js','/admin-users.css','/mail-monitor-admin.js']);
const TTL_S=12*3600;
const b64=v=>Buffer.from(v).toString('base64url');

export function createTeamHttp({serve=()=>false,store,secret,secure,json,readRawBody,sameOrigin,safeEqual,getOrder,isOwnerSession,ownerMutation,rate=async()=>{},log=console.warn,now=Date.now}){
 if(!secret||secret.length<16)throw Error('TEAM_SECRET_MISSING');
 const sign=v=>crypto.createHmac('sha256',secret).update('team-session:'+v).digest('base64url');
 const csrfOf=token=>crypto.createHmac('sha256',secret).update('team-csrf:'+token).digest('hex');
 const cookies=req=>Object.fromEntries(String(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(Boolean).map(v=>{const i=v.indexOf('=');return [v.slice(0,i),v.slice(i+1)];}));
 const cookie=(value,age)=>[`${TEAM_COOKIE}=${value}`,'HttpOnly','SameSite=Lax','Path=/',`Max-Age=${age}`,secure?'Secure':''].filter(Boolean).join('; ');
 const issue=a=>{const payload=b64(JSON.stringify({id:a.id,r:a.role,v:a.version,exp:Math.floor(now()/1000)+TTL_S}));return payload+'.'+sign(payload);};
 function parse(token){
  if(typeof token!=='string'||token.length>600)return null;const [payload,mac]=token.split('.');if(!payload||!mac)return null;
  const good=sign(payload);if(good.length!==mac.length||!crypto.timingSafeEqual(Buffer.from(good),Buffer.from(mac)))return null;
  try{const p=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));if(!p||p.exp*1000<=now()||!Number.isSafeInteger(p.v))return null;return p;}catch{return null;}
 }
 // Fresh DB read each request: block / password change / product change bump the version.
 async function session(req){
  const token=cookies(req)[TEAM_COOKIE];if(!token)return null;const p=parse(token);if(!p)return {invalid:true};
  const a=await store.resolve(p.id,p.v);if(!a||a.role!==p.r)return {invalid:true};
  return {...a,token,csrfToken:csrfOf(token)};
 }
 const body=async req=>{const raw=await readRawBody(req,700000);let parsed={};try{parsed=JSON.parse(raw.toString('utf8')||'{}');}catch{throw Object.assign(Error('Sorğu düzgün deyil.'),{status:400});}
  // Downstream handlers read the stream again: replay the buffered bytes.
  req[Symbol.asyncIterator]=async function*(){if(raw.length)yield raw;};return parsed;};
 const mutationOk=(req,s)=>sameOrigin(req)&&safeEqual(req.headers['x-csrf-token'],s.csrfToken);
 const actorOf=s=>({id:s.id,login:s.login,role:s.role});

 // Buffer a JSON response, transform it, send it (seller filtering / masking).
 function rewrite(res,fn){
  const write=res.write.bind(res),end=res.end.bind(res),head=res.writeHead.bind(res);let status=200,headers={};const chunks=[];
  res.writeHead=(s,h)=>{status=s;headers=h||{};return res;};
  res.write=c=>{chunks.push(Buffer.from(c));return true;};
  res.end=c=>{if(c)chunks.push(Buffer.from(c));let out=Buffer.concat(chunks);
   if(status<400){try{out=Buffer.from(JSON.stringify(fn(JSON.parse(out.toString('utf8')))));}catch{status=502;out=Buffer.from(JSON.stringify({error:'Cavab hazırlanmadı.'}));}}
   const h={...headers};for(const k of Object.keys(h))if(k.toLowerCase()==='content-length')delete h[k];h['Content-Length']=out.length;
   head(status,h);res.write=write;return end(out);};
 }

 async function auditAfter(req,res,s,rule,input){
  let action=rule.audit;if(!action)return;
  const path=new URL(req.url,'http://x').pathname;
  let target=rule.target||input?.userId||input?.id||input?.threadId||input?.productId||null,detail={path},key=null;
  if(rule.kind==='wallet'&&input?.userId){detail.oldCents=await store.walletCents(input.userId).catch(()=>null);}
  if(rule.kind==='topups'){if(!['approve','reject'].includes(input?.action))return;action='topup.'+input.action;target=input.id;detail={decision:input.action};key=`topup:${input.action}:${input.id}`;}
  if(rule.kind==='users.moderate'){target=input?.targetId||null;action='user.'+input?.action;detail={};}
  if(rule.kind==='users.controls'){detail.fields=Object.keys(input||{}).filter(k=>k!=='userId').slice(0,20);}
  if(rule.kind==='stock.write'){detail.productId=input?.productId;detail.count=(input?.accounts||input?.messages||[]).length;key=input?.requestId?`stock:${input.requestId}`:null;}
  res.on('finish',async()=>{
   if(res.statusCode>=400)return;
   try{
    if(rule.kind==='wallet'&&input?.userId)detail.newCents=await store.walletCents(input.userId).catch(()=>null);
    await store.audit(actorOf(s),action,target,detail,key);
   }catch{log('TEAM_AUDIT_FAILED',JSON.stringify({action}));}
  });
 }


 return {
  session,cookieName:TEAM_COOKIE,
  // Team pages and /api/team/*. Returns true when handled.
  async handle(req,res,pathname){
   if(['/team-shell.js','/team-login.js','/team-admin.js','/team-admin-link.js'].includes(pathname)&&req.method==='GET')return serve(res,pathname.slice(1)),true;
   // Admin shell code files (no data) for a valid team session; the owner path is untouched.
   if(req.method==='GET'&&!req.adminSession&&SHELL_ASSETS.has(pathname)){const s=await session(req);if(s&&!s.invalid)return serve(res,pathname.slice(1)),true;}
   if(pathname==='/admin/komanda'&&req.method==='GET'){if(!await isOwnerSession(req)){res.writeHead(302,{Location:'/','Cache-Control':'no-store'});res.end();return true;}return serve(res,'team-admin.html'),true;}
   if(pathname==='/team/login'&&req.method==='GET')return serve(res,'team-login.html'),true;
   if(pathname==='/team/'&&req.method==='GET'){res.writeHead(302,{Location:'/team','Cache-Control':'no-store'});res.end();return true;}
   // Team members open the owner's admin shell; team-shell.js filters the menu and skips owner-only calls.
   if(pathname==='/team'&&req.method==='GET'){const s=await session(req);if(!s||s.invalid){res.writeHead(302,{Location:'/team/login','Cache-Control':'no-store'});res.end();return true;}return serve(res,'admin.html','<script src="/api/team/shell.js"></script><script src="/team-shell.js?v=shell-1"></script>'),true;}
   if(pathname==='/api/team/shell.js'&&req.method==='GET'){const s=await session(req);res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(s&&!s.invalid?'window.MirpanelTeam='+JSON.stringify({login:s.login,role:s.role,views:VIEWS[s.role],routes:CLIENT_ROUTES[s.role]}).replace(/</g,'\\u003c')+';':'window.MirpanelTeam=null;'),true;}
   if(pathname==='/api/team/login'&&req.method==='POST'){
    if(!sameOrigin(req))return json(res,403,{error:'Sorğunun mənbəyi etibarlı deyil.'}),true;
    await rate(req);
    const b=await body(req);
    try{const a=await store.authenticate(b.login,b.password);return json(res,200,{ok:true,role:a.role},{'Set-Cookie':cookie(issue(a),TTL_S)}),true;}
    catch(e){return json(res,e.status||503,{error:e.status?e.message:'Giriş hazırda mümkün deyil.',code:e.code}),true;}
   }
   if(pathname==='/api/team/logout'&&req.method==='POST'){return json(res,200,{ok:true},{'Set-Cookie':cookie('',0)}),true;}
   if(pathname==='/api/team/me'&&req.method==='GET'){
    const s=await session(req);if(!s||s.invalid)return json(res,401,{error:'Sessiya bitib. Yenidən daxil ol.',code:'TEAM_SESSION_REQUIRED'},s?.invalid?{'Set-Cookie':cookie('',0)}:{}),true;
    return json(res,200,{login:s.login,role:s.role,products:s.products,views:VIEWS[s.role],csrfToken:s.csrfToken}),true;
   }
   // Owner-only Komanda management.
   if(pathname==='/api/team/accounts'||pathname.startsWith('/api/team/accounts/')||pathname==='/api/team/audit'){
    if(!await isOwnerSession(req))return json(res,403,{error:'Komanda bölməsi yalnız sahibə açıqdır.'}),true;
    res.setHeader('Cache-Control','private, no-store');
    const owner={id:null,login:'owner',role:'owner'};
    try{
     if(pathname==='/api/team/audit'&&req.method==='GET'){const q=new URL(req.url,'http://x').searchParams;const out=await store.auditList({actor:q.get('actor')||null,from:q.get('from')||null,to:q.get('to')||null});return json(res,200,{...out,entries:(out.entries||[]).map(e=>({...e,actionLabel:AUDIT_LABELS[e.action]||e.action}))}),true;}
     if(pathname==='/api/team/accounts'&&req.method==='GET')return json(res,200,{accounts:await store.list()}),true;
     if(req.method!=='GET'&&!ownerMutation(req,res))return true;
     if(pathname==='/api/team/accounts'&&req.method==='POST')return json(res,201,await store.create(owner,await body(req))),true;
     const id=pathname.slice('/api/team/accounts/'.length);
     if(req.method==='PATCH')return json(res,200,await store.update(owner,id,await body(req))),true;
     if(req.method==='DELETE')return json(res,200,await store.remove(owner,id)),true;
     return json(res,405,{error:'Metod dəstəklənmir.'}),true;
    }catch(e){return json(res,e.status||503,{error:e.status?e.message:'Əməliyyat saxlanılmadı.'}),true;}
   }
   if(pathname.startsWith('/api/team/'))return json(res,404,{error:'Tapılmadı.'}),true;
   return false;
  },
  // requireRole + requireProductAccess for admin APIs. Returns {handled:true} when it answered,
  // or {session} to continue into the existing handler with a scoped admin session.
  async gate(req,res,pathname){
   if(!/^\/api\/(admin|session|logout|login|employee|upload|payments\/panel)(\/|$)/.test(pathname)&&!pathname.startsWith('/api/admin'))return null;
   const token=cookies(req)[TEAM_COOKIE];if(!token)return null;
   const s=await session(req);
   if(!s||s.invalid){json(res,401,{error:'Sessiya bitib. Yenidən daxil ol.',code:'TEAM_SESSION_REQUIRED'},{'Set-Cookie':cookie('',0)});return {handled:true};}
   const q=Object.fromEntries(new URL(req.url,'http://x').searchParams);
   const rule=teamRule(s.role,req.method,pathname,q);
   if(!rule.allow){json(res,rule.status,{error:rule.reason,code:'TEAM_FORBIDDEN'});return {handled:true};}
   if(req.method!=='GET'&&!mutationOk(req,s)){json(res,403,{error:'Təhlükəsizlik tokeni yanlışdır. Səhifəni yeniləyin.'});return {handled:true};}
   let input=null;
   if(req.method==='POST'){input=await body(req);const br=teamBodyRule(rule,input,s.products);if(!br.allow){json(res,br.status,{error:br.reason,code:'TEAM_FORBIDDEN'});return {handled:true};}}
   if(rule.order){
    let order;try{order=await getOrder(rule.order);}catch{json(res,404,{error:'Sifariş tapılmadı.'});return {handled:true};}
    if(!orderAllowed(order,s.products)){json(res,403,{error:'Bu sifariş sizə təyin edilmiş məhsula aid deyil.',code:'TEAM_FORBIDDEN'});return {handled:true};}
   }
   if(rule.filter==='orders')rewrite(res,d=>filterOrders(d,s.role==='seller'?s.products:null));
   else if(rule.filter==='orderOne')rewrite(res,d=>{const o=pickOrder(d?.order||d)||{};return s.role==='seller'?maskContacts(d?.order?{order:o}:o):(d?.order?{order:o}:o);});
   else if(rule.filter==='delivery')rewrite(res,d=>s.role==='seller'?maskContacts(pickDelivery(d)||{}):(pickDelivery(d)||{}));
   else if(rule.filter==='stock')rewrite(res,d=>filterStock(d,s.products));
   else if(rule.filter==='mask')rewrite(res,d=>maskContacts(d));
   else if(rule.filter==='topupFinance')rewrite(res,d=>filterTopupFinance(d));
   await auditAfter(req,res,s,rule,input);
   res.setHeader('Cache-Control','private, no-store');
   return {session:{role:'admin',team:{...actorOf(s),products:s.products},csrfToken:s.csrfToken,preview:null,draft:null,pendingUploads:new Map()}};
  }
 };
}
