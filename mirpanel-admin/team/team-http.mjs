// Team panel HTTP layer: login/logout/me, owner-only "Komanda" API, and the central gate
// (requireRole / requireProductAccess) in front of every admin API for team sessions.
import {logFailure} from '../failure-log.mjs';
import {routeTemplate} from '../route-stats.mjs';
import crypto from 'node:crypto';
import {OWNER_NOTIFY_ID} from './team-settings.mjs';
import {isIP} from 'node:net';
import {teamRule,teamViewsFor,NETFLIX_REGISTRY_PATH,teamBodyRule,orderAllowed,filterOrders,filterStock,filterStaffStock,filterTopupFinance,pickOrder,pickDelivery,maskContacts,sellerOrder,sellerStrip,CLIENT_ROUTES,AUDIT_LABELS} from './team-access.mjs';
import {PROBLEM_REASONS,INFO_STATUS,AVATAR_MAX} from './team-v2.mjs';
import {spotifyOwnOrder} from './spotify-two-sellers.mjs';
import {closedSellerOrder,maskedSellerAccount} from './seller-order-account.mjs';
export const TEAM_COOKIE='mirpanel_team';
const SHELL_ASSETS=new Set(['/admin-live-list.js','/package-sort.js','/unified-delivery-admin.js','/order-cost-editor.js','/admin-private-support.js','/admin-community-panel.js','/admin-community-panel.css','/admin-chat-view.js','/admin-wallet-users.js','/admin-wallet-users.css','/admin-staff-support.js','/admin-user-orders.js','/admin-user-controls.js','/admin-shop.js','/admin-topup-finance.css','/admin-users.js','/admin-users.css','/mail-monitor-admin.js']);
// A sign-in ends 12 hours after the last real action and never lives longer than 30 days.
const TTL_S=12*3600,MAX_S=30*24*3600,EXTEND_STEP_S=240,OLD_COOKIE_WINDOW_S=2*3600;
const b64=v=>Buffer.from(v).toString('base64url');

export function createTeamHttp({serve=()=>false,store,v2=null,finance=null,sellerBalance=null,registry=null,registryRenew=null,registryHistory=null,registryDecember=null,renewalRead=null,settings=null,identity=null,supportNotice=async()=>null,wakeProblemMail=async()=>null,sellerAccountsChanged=()=>{},secret,secure,json,readRawBody,sameOrigin,safeEqual,getOrder,isOwnerSession,ownerMutation,rate=async()=>{},log=console.warn,now=Date.now}){
 if(!secret||secret.length<16)throw Error('TEAM_SECRET_MISSING');
 const sign=v=>crypto.createHmac('sha256',secret).update('team-session:'+v).digest('base64url');
 const sessionHash=root=>crypto.createHash('sha256').update('team-session:'+root).digest('hex');
 const csrfOf=token=>crypto.createHmac('sha256',secret).update('team-csrf:'+token).digest('hex');
 const cookies=req=>Object.fromEntries(String(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(Boolean).map(v=>{const i=v.indexOf('=');return [v.slice(0,i),v.slice(i+1)];}));
 const cookie=(value,age)=>[`${TEAM_COOKIE}=${value}`,'HttpOnly','SameSite=Lax','Path=/',age===null?'':`Max-Age=${age}`,secure?'Secure':''].filter(Boolean).join('; ');
 const seconds=()=>Math.floor(now()/1000),remembered=b=>b?.remember!==false;
 // t = when the sign-in began, m = "remember me", n = random. The first cookie is the identity of the sign-in and
 // an extended one carries it in s, so the CSRF token, the phone's notification binding and other tabs do not change.
 function issue(a,{root=null,started=seconds(),remember=false}={}){
  const exp=Math.min(seconds()+TTL_S,started+MAX_S),own=root?{s:root}:{n:crypto.randomBytes(9).toString('base64url')};
  const payload=b64(JSON.stringify({id:a.id,r:a.role,v:a.version,exp,t:started,m:remember?1:0,...own})),token=payload+'.'+sign(payload);
  return {root:root||token,setCookie:cookie(token,remember?Math.max(0,exp-seconds()):null)};
 }
 function parse(token){
  if(typeof token!=='string'||token.length>600)return null;const [payload,mac]=token.split('.');if(!payload||!mac)return null;
  const good=sign(payload);if(good.length!==mac.length||!crypto.timingSafeEqual(Buffer.from(good),Buffer.from(mac)))return null;
  try{const p=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));if(!p||p.exp*1000<=now()||!Number.isSafeInteger(p.v))return null;return p;}catch{return null;}
 }
 // Fresh DB read each request: block / password change / product change bump the version.
 async function session(req){
  const token=cookies(req)[TEAM_COOKIE];if(!token)return null;const p=parse(token);if(!p)return {invalid:true};
  // A cookie issued before extensions existed does not tell when it began or whether it was "remembered".
  const old=!Number.isSafeInteger(p.t),root=typeof p.s==='string'?p.s:token;
  const a=await store.resolve(p.id,p.v,sessionHash(root));if(!a||a.role!==p.r)return {invalid:true};
  return {...a,token:root,csrfToken:csrfOf(root),signIn:{old,exp:p.exp,started:old?p.exp-TTL_S:p.t,remember:!old&&p.m===1}};
 }
 const body=async req=>{const raw=await readRawBody(req,700000);let parsed={};try{parsed=JSON.parse(raw.toString('utf8')||'{}');}catch{throw Object.assign(Error('Sorğu düzgün deyil.'),{status:400});}
  // Downstream handlers read the stream again: replay the buffered bytes.
  // Replays the parsed body as it is when read: teamBodyRule may have removed fields (staff stock money keys).
  req[Symbol.asyncIterator]=async function*(){if(raw.length)yield Buffer.from(JSON.stringify(parsed));};return parsed;};
 const mutationOk=(req,s)=>sameOrigin(req)&&safeEqual(req.headers['x-csrf-token'],s.csrfToken);
 const actorOf=s=>({id:s.id,login:s.login,role:s.role});

 // Buffer a JSON response, transform it, send it (seller filtering / masking).
 function rewrite(res,fn){
  const write=res.write.bind(res),end=res.end.bind(res),head=res.writeHead.bind(res);let status=200,headers={};const chunks=[];
  res.writeHead=(s,h)=>{status=s;headers=h||{};return res;};
  res.write=c=>{chunks.push(Buffer.from(c));return true;};
  const finish=out=>{
   const h={...headers};for(const k of Object.keys(h))if(k.toLowerCase()==='content-length')delete h[k];h['Content-Length']=out.length;
   head(status,h);res.write=write;return end(out);
  };
  const failure=()=>{status=502;return finish(Buffer.from(JSON.stringify({error:'Cavab hazırlanmadı.'})));};
  const jsonEnd=value=>finish(Buffer.from(JSON.stringify(value)));
  res.end=c=>{
   if(c)chunks.push(Buffer.from(c));const out=Buffer.concat(chunks);
   if(status>=400)return finish(out);
   try{
    const value=fn(JSON.parse(out.toString('utf8')));
    if(value&&typeof value.then==='function'){void value.then(jsonEnd,failure);return res;}
    return jsonEnd(value);
   }catch{return failure();}
  };
 }

 async function auditAfter(req,res,s,rule,input){
  let action=rule.audit;if(!action)return;
  const path=new URL(req.url,'http://x').pathname;
  let target=rule.target||input?.groupId||input?.userId||input?.id||input?.threadId||input?.productId||null,detail={path},key=null;
  if(rule.kind==='wallet'&&input?.userId){detail.oldCents=await store.walletCents(input.userId).catch(()=>null);}
  if(rule.kind==='topups'){if(!['approve','reject'].includes(input?.action))return;action='topup.'+input.action;target=input.id;detail={decision:input.action};key=`topup:${input.action}:${input.id}`;}
  if(rule.kind==='users.moderate'){target=input?.targetId||null;action='user.'+input?.action;detail={};}
  if(rule.kind==='users.controls'){detail.fields=Object.keys(input||{}).filter(k=>k!=='userId').slice(0,20);}
  if(action==='support.redirect-owner'&&input?.requestId)key='support-redirect:'+input.requestId;
  if(rule.kind==='stock.write'){detail.productId=input?.productId;detail.count=(input?.accounts||input?.messages||[]).length;key=input?.requestId?`stock:${input.requestId}`:null;}
  res.on('finish',async()=>{
   if(res.statusCode>=400)return;
   if(action==='support.send'&&v2&&input?.threadId&&input?.clientId)await v2.recordAuthor(input.threadId,input.clientId,s.id).catch(()=>log('TEAM_AUTHOR_FAILED'));
   if(action==='order.delivery'&&v2&&target&&!(s.role==='seller'&&finance))await v2.resolve(actorOf(s),target).catch(()=>{});
   try{
    if(rule.kind==='wallet'&&input?.userId)detail.newCents=await store.walletCents(input.userId).catch(()=>null);
    await store.audit(actorOf(s),action,target,detail,key);
   }catch{log('TEAM_AUDIT_FAILED',JSON.stringify({action}));}
  });
 }


 return {
  session,cookieName:TEAM_COOKIE,warm:async()=>{await store.ready();await sellerBalance?.ready();await identity?.ready();},
  // Team pages and /api/team/*. Returns true when handled.
  async handle(req,res,pathname,loginInput){
   const ownerSurface=pathname.startsWith('/api/admin/team/');
   if(ownerSurface){
    if(!await isOwnerSession(req))return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
    pathname='/api/team/'+pathname.slice('/api/admin/team/'.length);
    if(/^\/api\/team\/(?:login|logout|me|shell\.js)(?:\/|$)/.test(pathname))return json(res,404,{error:'Tapılmadı.'}),true;
   }
   if(pathname==='/api/team/identity'||pathname.startsWith('/api/team/identity/')){
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    if(!identity){json(res,503,{code:'IDENTITY_UNAVAILABLE'});return true;}
    const route=pathname.slice('/api/team/identity'.length),method=req.method;
    try{
     if(ownerSurface){
      const actor={role:'owner',login:'owner'};
      if(route===''&&method==='GET'){json(res,200,await identity.list(actor));return true;}
      if(!['/review','/image'].includes(route)||method!=='POST'){json(res,405,{code:'IDENTITY_REQUEST'});return true;}
      if(!ownerMutation(req,res))return true;
      const input=await body(req);
      if(route==='/image'){
       const bytes=await identity.reveal(actor,input.documentId);
       res.writeHead(200,{'Content-Type':'image/webp','Content-Length':bytes.length,'Cross-Origin-Resource-Policy':'same-origin'});
       res.end(bytes);return true;
      }
      json(res,200,await identity.review(actor,input));return true;
     }
     if(['/review','/image'].includes(route)){json(res,403,{code:'IDENTITY_FORBIDDEN'});return true;}
     const s=await session(req);
     if(!s||s.invalid){json(res,401,{code:'IDENTITY_FORBIDDEN'});return true;}
     const actor=actorOf(s);
     if(route===''&&method==='GET'){json(res,200,await identity.self(actor));return true;}
     if(!['/accept','/upload'].includes(route)||method!=='POST'){json(res,405,{code:'IDENTITY_REQUEST'});return true;}
     if(!mutationOk(req,s)){json(res,403,{code:'IDENTITY_FORBIDDEN'});return true;}
     const result=route==='/accept'?await identity.accept(actor,await body(req)):
      await identity.upload(actor,req.headers['x-identity-request'],await readRawBody(req,8*1024*1024),req.headers['content-type']);
     json(res,200,result);return true;
    }catch(e){json(res,e.status||503,{code:/^IDENTITY_[A-Z_]+$/.test(e.code||'')?e.code:e.status===413?'IDENTITY_SIZE':'IDENTITY_UNAVAILABLE'});return true;}
   }
   // Code only (no data): the owner admin shell also loads team-v2 (Problem bildir, info-request badges, templates).
   if(['/team-shell.js','/team-login.js','/team-admin.js','/team-i18n.js','/team-v2.js','/team-v2.css','/team-chat.js','/team-chat.css','/admin-mobile-v2.js','/admin-mobile-v2.css','/team-seller-finance.js','/team-seller-finance.css','/team-seller-balance.js','/team-seller-balance.css','/netflix-registry-admin.js','/netflix-registry-admin.css','/team-settings-page.js','/team-settings-page.css','/team-identity-ui.js','/team-online-time.js'].includes(pathname)&&req.method==='GET')return serve(res,pathname.slice(1)),true;
   // Admin shell code files (no data) for a valid team session; the owner path is untouched.
   if(req.method==='GET'&&!req.adminSession&&SHELL_ASSETS.has(pathname)){const s=await session(req);if(s&&!s.invalid)return serve(res,pathname.slice(1)),true;}
   if(pathname==='/admin/komanda'&&req.method==='GET'){res.writeHead(302,{Location:await isOwnerSession(req)?'/admin.html#komanda':'/','Cache-Control':'no-store'});res.end();return true;}
   if(['/team-owner.css','/owner-team-journal.js'].includes(pathname)&&req.method==='GET')return serve(res,pathname.slice(1)),true;
   if(['/team/login','/team/login/','/team-login.html'].includes(pathname)&&['GET','HEAD'].includes(req.method)){res.writeHead(301,{Location:'/login.html','Cache-Control':'no-store'});res.end();return true;}
   if(pathname==='/team/'&&req.method==='GET'){res.writeHead(302,{Location:'/team','Cache-Control':'no-store'});res.end();return true;}
   // Team members open the owner's admin shell; team-shell.js filters the menu and skips owner-only calls.
   if(pathname==='/team'&&req.method==='GET'){const s=await session(req);if(!s||s.invalid){const thread=new URL(req.url,'http://local').searchParams.get('supportThread');const next=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(thread||'')?'?next='+encodeURIComponent('/team?supportThread='+thread):'';res.writeHead(302,{Location:'/login.html'+next,'Cache-Control':'no-store'});res.end();return true;}return serve(res,'admin.html','<script src="/api/team/shell.js"></script><script src="/team-i18n.js?v=br-1a"></script><script src="/team-shell.js?v=ms-1"></script>'),true;}
   if(pathname==='/api/team/shell.js'&&req.method==='GET'){const s=await session(req);res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});let profile=null,identityReminder=null;if(s&&!s.invalid&&v2)profile=await v2.profile(s).catch(()=>null);if(s&&!s.invalid&&identity)identityReminder=await identity.reminder(s).catch(()=>null);return res.end(s&&!s.invalid?'window.MirpanelTeam='+JSON.stringify({id:s.id,login:s.login,role:s.role,views:teamViewsFor(s),routes:CLIENT_ROUTES[s.role],lang:profile?.lang||null,profile,identityReminder,csrfToken:s.csrfToken}).replace(/</g,'\\u003c')+';':'window.MirpanelTeam=null;'),true;}
   if(pathname===NETFLIX_REGISTRY_PATH&&registry){
    res.setHeader('Cache-Control','private, no-store');
    const query=new URL(req.url,'http://x').searchParams,december=query.get('decemberFix')==='1',stockHistory=query.get('stockHistory')==='1';
    if(stockHistory||december){
     const operation=december?registryDecember:registryHistory;
     if(!ownerSurface||!operation)return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
     if(req.method!=='GET'&&req.method!=='POST')return json(res,405,{code:'TEAM_METHOD'}),true;
     if(req.method==='POST'&&!ownerMutation(req,res))return true;
     try{return json(res,200,await operation(req.method==='POST'?(await body(req)||{}):null)),true;}
     catch(e){return json(res,e.status||503,{error:e.status?e.message:'Stok tarixçəsi yoxlanılmadı.'}),true;}
    }
    if(req.method==='POST'){
     if(!ownerSurface||!registryRenew)return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
     if(!ownerMutation(req,res))return true;
     try{return json(res,200,await registryRenew(await body(req))),true;}
     catch(e){return json(res,e.status||503,{error:e.status?e.message:'Yenilənmə saxlanılmadı.'}),true;}
    }
    const s=ownerSurface?null:await session(req),owner=ownerSurface;
    if(!teamRule(owner?'owner':s?.role,req.method,pathname,{},s?.products).allow)return json(res,403,{error:'Bu bölmə sizə açıq deyil.'}),true;
    try{return json(res,200,await registry()),true;}catch{return json(res,503,{error:'Hesab reyestri hazırda əlçatan deyil.'}),true;}
   }
   if(pathname==='/api/team/login'&&req.method==='POST'){
    if(!sameOrigin(req))return json(res,403,{error:'Sorğunun mənbəyi etibarlı deyil.'}),true;
    const b=loginInput??await body(req);
    // Render's public Cloudflare edge provides the visitor header; never use caller-prepended XFF.
    const forwarded=process.env.RENDER==='true'?String(req.headers['cf-connecting-ip']||'').trim():'';
    const ip=(isIP(forwarded)?forwarded:req.socket?.remoteAddress||'unknown').replace(/^::ffff:/i,'');
    const ipKey=crypto.createHmac('sha256',secret).update('team-login:'+ip).digest('hex');
    try{const a=await store.authenticate(b.login,b.password,ipKey);
     try{await store.recordLogin?.(a.id);}catch{log('TEAM_ACTIVITY_LOGIN_FAILED');}
     // The sign-in form's language belongs to the device; the panel preference belongs to the account.
     return json(res,200,{ok:true,role:a.role},{'Set-Cookie':issue(a,{remember:remembered(b)}).setCookie}),true;}
    catch(e){
     // Keep the existing per-IP abuse guard for failed guesses, not successful logins.
     if(e.code==='INVALID_CREDENTIALS')try{await rate(req);}catch(limit){if(limit.status===429)return json(res,429,{code:'TEAM_LOCKED',retryMinutes:15,error:'Çox sayda səhv cəhd. 15 dəqiqə sonra yenidən yoxlayın və ya rəhbərə müraciət edin.'}),true;throw limit;}
     return json(res,e.status||503,{error:e.status?e.message:'Giriş hazırda mümkün deyil.',code:e.code,...(e.retryMinutes?{retryMinutes:e.retryMinutes}:{})}),true;
    }
   }
   if(pathname==='/api/team/activity'||pathname==='/api/team/activity/heartbeat'){
    res.setHeader('Cache-Control','private, no-store');
    try{
     if(pathname==='/api/team/activity'){
      if(!ownerSurface)return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
      if(req.method!=='GET')return json(res,405,{code:'TEAM_METHOD'}),true;
      return json(res,200,await store.activity()),true;
     }
     if(req.method!=='POST')return json(res,405,{code:'TEAM_METHOD'}),true;
     const s=ownerSurface?{id:'owner'}:await session(req);
     if(ownerSurface){if(!ownerMutation(req,res))return true;}
     else if(!s||s.invalid||!mutationOk(req,s))return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
     const {accountId,visibleSeconds,page,...signal}=await body(req);
     if(accountId!=null&&accountId!==s.id)return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
     if(signal.tab!==undefined)return json(res,200,await store.online(s.id,signal)),true;
     // Panels opened before the interval counter was released still send whole seconds.
     if(ownerSurface||!Number.isInteger(visibleSeconds)||visibleSeconds<0||visibleSeconds>120)return json(res,400,{code:'TEAM_ACTIVITY_INPUT'}),true;
     if(!await store.heartbeat(s.id,visibleSeconds,typeof page==='string'&&/^[a-z][a-z0-9-]{0,39}$/i.test(page)?page:''))return json(res,429,{code:'TEAM_ACTIVITY_RATE'}),true;
     return json(res,200,{ok:true}),true;
    }catch(e){return json(res,e.status||503,{code:/^TEAM_ACTIVITY_/.test(e.code||'')?e.code:'TEAM_ACTIVITY_UNAVAILABLE',...(e.rejected?{rejected:e.rejected}:{})}),true;}
   }
   // Asked for by the panel after a real action only. Writes nothing to the database; a signed-out, blocked or
   // re-keyed sign-in fails session() here, and a late answer carries the same identity, so it stays refused.
   if(pathname==='/api/team/session/extend'){
    res.setHeader('Cache-Control','private, no-store');
    if(req.method!=='POST')return json(res,405,{code:'TEAM_METHOD'}),true;
    const s=await session(req);
    if(!s||s.invalid)return json(res,401,{error:'Sessiya bitib. Yenidən daxil ol.',code:'TEAM_SESSION_REQUIRED'}),true;
    if(!mutationOk(req,s))return json(res,403,{error:'Təhlükəsizlik tokeni yanlışdır.'}),true;
    const {old,exp,started,remember}=s.signIn,gain=Math.min(seconds()+TTL_S,started+MAX_S)-exp;
    // An old cookie becomes a browser-session one, so it is replaced only when it is about to end.
    if(gain<EXTEND_STEP_S||old&&exp-seconds()>OLD_COOKIE_WINDOW_S)return json(res,200,{ok:true,extended:false}),true;
    return json(res,200,{ok:true,extended:true},{'Set-Cookie':issue(s,{root:s.token,started,remember}).setCookie}),true;
   }
   if(pathname==='/api/team/logout'&&req.method==='POST'){
    // The cookie is always removed; the sign-in is also closed on the server so no copy of it can return.
    try{const s=await session(req);if(s&&!s.invalid)await store.revoke(sessionHash(s.token));}catch{log('TEAM_LOGOUT_REVOKE_FAILED');}
    return json(res,200,{ok:true},{'Set-Cookie':cookie('',0)}),true;}
   if(settings&&pathname==='/api/team/work-status'&&req.method==='GET'){
    const s=ownerSurface?null:await session(req);res.setHeader('Cache-Control','private, no-store');
    if(!ownerSurface&&(!s||s.invalid))return json(res,401,{code:'TEAM_SESSION_REQUIRED'}),true;
    try{return json(res,200,{statuses:await settings.statuses()}),true;}catch{return json(res,503,{code:'TEAM_SETTINGS_UNAVAILABLE'}),true;}
   }
   if(settings&&pathname.startsWith('/api/team/settings')){
    const s=ownerSurface?{id:OWNER_NOTIFY_ID,role:'owner'}:await session(req),method=req.method;
    res.setHeader('Cache-Control','private, no-store');
    if(!s||s.invalid)return json(res,401,{code:'TEAM_SESSION_REQUIRED'}),true;
    const target=new URL(req.url,'http://local').searchParams.get('accountId');
    if(target!==null&&target!==s.id)return json(res,403,{code:'TEAM_SETTINGS_FORBIDDEN'}),true;
    if(ownerSurface&&pathname!=='/api/team/settings')return json(res,404,{code:'TEAM_SETTINGS_METHOD'}),true;
    if(method!=='GET'){
     if(ownerSurface){if(!ownerMutation(req,res))return true;}
     else if(!mutationOk(req,s))return json(res,403,{code:'TEAM_SETTINGS_FORBIDDEN'}),true;
    }
    try{
     if(method==='GET'&&pathname==='/api/team/settings')return json(res,200,{...await settings.get(s,target),products:s.products}),true;
     if(method!=='POST')return json(res,405,{code:'TEAM_SETTINGS_METHOD'}),true;
     const input=await body(req);
     if(input.accountId!=null&&input.accountId!==s.id)return json(res,403,{code:'TEAM_SETTINGS_FORBIDDEN'}),true;
     switch(pathname){
      case '/api/team/settings':return json(res,200,await settings.save(s,input)),true;
      case '/api/team/settings/send-verification':return json(res,200,await settings.verifySend(s,input)),true;
      case '/api/team/settings/verify':return json(res,200,await settings.verify(s,input.token)),true;
      case '/api/team/settings/test-email':return json(res,200,await settings.sendTest(s,input.accountId)),true;
      case '/api/team/settings/password':
      case '/api/team/settings/signout-others':{
       const updated=await settings.security(s,pathname.endsWith('/password')?'password':'signout',input),next=issue(updated,{started:s.signIn.started,remember:s.signIn.remember});
       return json(res,200,{ok:true,csrfToken:csrfOf(next.root)},{'Set-Cookie':next.setCookie}),true;
      }
      default:return json(res,404,{code:'TEAM_SETTINGS_METHOD'}),true;
     }
    }catch(e){return json(res,e.status||503,{code:e.status?e.code:'TEAM_SETTINGS_UNAVAILABLE'}),true;}
   }
   if(pathname==='/api/team/me'&&req.method==='GET'){
    const s=await session(req);if(!s||s.invalid)return json(res,401,{error:'Sessiya bitib. Yenidən daxil ol.',code:'TEAM_SESSION_REQUIRED'},s?.invalid?{'Set-Cookie':cookie('',0)}:{}),true;
    return json(res,200,{login:s.login,role:s.role,products:s.products,views:teamViewsFor(s),csrfToken:s.csrfToken}),true;
   }
   // Public: a team member's (or the owner's) support photo, image bytes only. ?v= changes when the photo changes.
   const publicAvatar=v2&&req.method==='GET'&&pathname.match(/^\/api\/team\/avatar\/([0-9a-f-]{36}|owner)$/i)?.[1];
   if(publicAvatar){let bytes=null;try{bytes=await v2.avatar(publicAvatar.toLowerCase());}catch{}
    if(!bytes){res.writeHead(404,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'});res.end('{"error":"Şəkil tapılmadı."}');return true;}
    const versioned=/[?&]v=\d+/.test(req.url||'');res.writeHead(200,{'Content-Type':'image/webp','Content-Length':bytes.length,'Cache-Control':versioned?'public, max-age=31536000, immutable':'public, max-age=300','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'cross-origin','Content-Security-Policy':"default-src 'none'"});res.end(bytes);return true;}
   // v2: profile, language, avatar, reply templates, quick questions, order info requests ("Problem bildir").
   if(v2&&(pathname.startsWith('/api/team/profile')||pathname.startsWith('/api/team/avatar')||pathname==='/api/team/lang'||pathname==='/api/team/presence'||pathname==='/api/team/hours'||pathname.startsWith('/api/team/templates')||pathname.startsWith('/api/team/personal-replies')||pathname.startsWith('/api/team/quick-questions')||pathname.startsWith('/api/team/info-requests')||pathname==='/api/team/chat'||pathname.startsWith('/api/team/chat/')||pathname==='/api/team/order-actors'||pathname==='/api/team/problem-feed'||pathname.startsWith('/api/team/reset-links')||/^\/api\/team\/orders\/[^/]+\/problem$/.test(pathname))){
    res.setHeader('Cache-Control','private, no-store');
    const s=ownerSurface?null:await session(req),team=s&&!s.invalid?s:null,owner=ownerSurface;
    if(!team&&!owner)return json(res,401,{error:'Sessiya bitib. Yenidən daxil ol.',code:'TEAM_SESSION_REQUIRED'}),true;
    const actor=team?actorOf(team):{id:null,login:'owner',role:'owner'};
    const mutating=req.method!=='GET';
    if(mutating){if(team&&!mutationOk(req,team))return json(res,403,{error:'Təhlükəsizlik tokeni yanlışdır. Səhifəni yeniləyin.'}),true;if(owner&&!ownerMutation(req,res))return true;}
    try{
     if(pathname==='/api/team/profile'){if(!team){if(req.method==='GET')return json(res,200,{...await v2.ownerProfile(),email:/@/.test(process.env.ADMIN_USERNAME||'')?process.env.ADMIN_USERNAME:''}),true;if(req.method==='POST')return json(res,200,await v2.saveOwnerProfile(await body(req))),true;return json(res,405,{error:'Metod dəstəklənmir.'}),true;}if(req.method==='GET')return json(res,200,await v2.profile(team)),true;if(req.method==='POST')return json(res,200,await v2.saveProfile(team,await body(req))),true;}
     if(pathname==='/api/team/lang'&&req.method==='POST'){if(!team)return json(res,403,{error:'Dil seçimi yalnız komanda hesabı üçündür.'}),true;return json(res,200,await v2.saveLang(team,(await body(req)).lang)),true;}
     if(pathname==='/api/team/avatar'&&req.method==='POST'){let raw;try{raw=await readRawBody(req,AVATAR_MAX+1);}catch(e){return json(res,413,{error:'Şəkil maksimum 2 MB ola bilər.'}),true;}return json(res,200,team?await v2.saveAvatar(team,raw):await v2.saveOwnerAvatar(raw)),true;}
     if(pathname==='/api/team/presence'&&req.method==='POST'){
      const b=await body(req);
      const presence=b?.background===true&&!b?.leave?{ok:true}:await v2.presence(team?team.id:'owner',b?.leave===true);
      if(b?.orderSounds!==true||b?.leave||team&&!teamViewsFor(team).some(([view])=>view==='paymentOrders'))return json(res,200,presence),true;
      let paidOrderIds=await v2.paidOrderNotices?.(team?.role==='seller'?(team.products||[]):null).catch(()=>null);
      if(team?.role==='seller'&&paidOrderIds?.length&&finance?.visibleOrderIds){
       const visible=await finance.visibleOrderIds(team,paidOrderIds,{permitOther:true}).catch(()=>new Set());
       paidOrderIds=paidOrderIds.filter(id=>visible.has(id));
      }
      return json(res,200,{...presence,paidOrderIds}),true;
     }
     if(pathname==='/api/team/hours'){if(req.method==='GET')return json(res,200,await v2.hours()),true;if(req.method==='POST'){if(!owner)return json(res,403,{error:'Bu bölmə yalnız sahibə açıqdır.'}),true;return json(res,200,await v2.saveHours(actor,await body(req))),true;}return json(res,405,{error:'Metod dəstəklənmir.'}),true;}
     if(pathname==='/api/team/templates'&&req.method==='GET')return json(res,200,{templates:await v2.templates()}),true;
     const personal=pathname.match(/^\/api\/team\/personal-replies(?:\/([0-9a-f-]{36}))?$/i);
     if(personal){
      // Owner and every team account (staff, seller, new ones): own list only; key from the session.
      if(req.method==='GET'&&!personal[1])return json(res,200,{replies:await v2.personalReplies(actor),editable:true,max:50,maxLength:500}),true;
      if(req.method==='POST'&&!personal[1])return json(res,201,await v2.savePersonalReply(actor,null,await body(req))),true;
      if(req.method==='PATCH'&&personal[1])return json(res,200,await v2.savePersonalReply(actor,personal[1],await body(req))),true;
      if(req.method==='DELETE'&&personal[1])return json(res,200,await v2.removePersonalReply(actor,personal[1])),true;
      return json(res,405,{error:'Metod dəstəklənmir.'}),true;}
     if(pathname==='/api/team/quick-questions'&&req.method==='GET')return json(res,200,{questions:await v2.questions()}),true;
     const crud=pathname.match(/^\/api\/team\/(templates|quick-questions)(?:\/([0-9a-f-]{36}))?$/i);
     if(crud){if(!owner)return json(res,403,{error:'Bu bölmə yalnız sahibə açıqdır.'}),true;const kind=crud[1]==='templates'?'Template':'Question';
      if(req.method==='POST'&&!crud[2])return json(res,201,await v2['save'+kind](actor,null,await body(req))),true;
      if(req.method==='PATCH'&&crud[2])return json(res,200,await v2['save'+kind](actor,crud[2],await body(req))),true;
      if(req.method==='DELETE'&&crud[2])return json(res,200,await v2['remove'+kind](actor,crud[2])),true;
      return json(res,405,{error:'Metod dəstəklənmir.'}),true;}
     // Owner settings: password-reset link per product.
     const reset=pathname.match(/^\/api\/team\/reset-links(?:\/([0-9a-f-]{36}))?$/i);
     if(reset){if(!owner)return json(res,403,{error:'Bu bölmə yalnız sahibə açıqdır.'}),true;
      if(req.method==='GET'&&!reset[1])return json(res,200,{links:await v2.resetLinks()}),true;
      if(req.method==='POST'&&!reset[1])return json(res,201,await v2.saveResetLink(actor,null,await body(req))),true;
      if(req.method==='PATCH'&&reset[1])return json(res,200,await v2.saveResetLink(actor,reset[1],await body(req))),true;
      if(req.method==='DELETE'&&reset[1])return json(res,200,await v2.removeResetLink(actor,reset[1])),true;
      return json(res,405,{error:'Metod dəstəklənmir.'}),true;}
     // "Komanda çatı": owner + staff + seller (default deny for any other role). Deactivated accounts are refused in v2.chat.
     if(pathname==='/api/team/chat'||pathname.startsWith('/api/team/chat/')){
      if(!v2.chat||team&&!['staff','seller'].includes(team.role))return json(res,403,{error:'Komanda çatı sizə açıq deyil.',code:'TEAM_FORBIDDEN'}),true;
      const who=team?actorOf(team):{id:null,login:'owner',role:'owner'};
      const query=new URL(req.url,'http://local').searchParams;
      const room=query.get('room')||'main';
      if(pathname==='/api/team/chat'&&req.method==='GET'){
       const view=await v2.chat.messages(who,room);
       const problems=room==='main'?[]:await v2.chatProblems.list(who,room,view.peers);
       return json(res,200,{...view,problems}),true;
      }
      if(pathname==='/api/team/chat'&&req.method==='POST')return json(res,201,await v2.chat.send(who,await body(req))),true;
      if(pathname==='/api/team/chat/image'&&req.method==='GET'){
       const bytes=await v2.chat.image(who,room,query.get('id'));
       res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
       res.end(bytes);return true;
      }
      if(pathname==='/api/team/chat/unread'&&req.method==='GET'){
       const chat=await v2.chat.unread(who),problems=await v2.chatProblems.unread(who);
       return json(res,200,{actor:chat.actor,channels:{...chat.channels,problems:{count:problems.unread,latest:problems.mention,author:problems.product}},unread:chat.unread+problems.unread,mention:Date.parse(problems.mention)>(Date.parse(chat.mention)||0)?problems.mention:chat.mention}),true;
      }
      if(pathname==='/api/team/chat/read'&&req.method==='POST')return json(res,200,await v2.chat.read(who,(await body(req))?.room)),true;
      if(pathname==='/api/team/chat/typing'&&req.method==='POST')return json(res,200,await v2.chat.typing(who,(await body(req))?.room)),true;
      if(pathname==='/api/team/chat/problem-choices'&&req.method==='GET')return json(res,200,{choices:await v2.chatProblems.choices(who,query.get('peer'))}),true;
      if(pathname==='/api/team/chat/problem-share'&&req.method==='POST')return json(res,200,await v2.chatProblems.share(who,await body(req))),true;
      if(pathname==='/api/team/chat/problem-action'&&req.method==='POST')return json(res,200,await v2.chatProblems.action(who,await body(req))),true;
      if(pathname==='/api/team/chat/problem-account'&&req.method==='POST'){
       res.setHeader('Cache-Control','private, no-store');
       const input=await body(req);
       return json(res,200,await v2.chatProblems.account(who,input.id,input.room,input.reveal===true)),true;
      }
      if(pathname==='/api/team/chat/problem-file'&&req.method==='GET'){
       const file=await v2.chatProblems.file(who,query.get('id'),room,query.get('file'));
       res.writeHead(200,{'Content-Type':file.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(file.bytes);return true;
      }
      if(pathname==='/api/team/chat/lang'&&req.method==='GET')return json(res,200,await v2.chat.getLang(who)),true;
      if(pathname==='/api/team/chat/lang'&&req.method==='POST')return json(res,200,await v2.chat.setLang(who,(await body(req))?.lang)),true;
      return json(res,405,{error:'Metod dəstəklənmir.'}),true;}
     // Seller sees only orders of assigned products.
     const visible=async id=>{let order;try{order=await getOrder(id);}catch{return null;}if(!order)return null;if(team?.role==='seller'&&(spotifyOwnOrder(order)?!finance?.spotifyVisible||!await finance.spotifyVisible(team,order.id):!orderAllowed(order,team.products)))return null;return order;};
     if(pathname==='/api/team/info-requests'&&req.method==='GET'){
      const ids=[...new Set(String(new URL(req.url,'http://x').searchParams.get('ids')||'').split(',').filter(Boolean))].slice(0,60);
      const allowed=[];for(const id of ids){const order=await visible(id);if(order?.id)allowed.push([id,order.id]);}
      const states=await v2.states([...new Set(allowed.map(([,id])=>id))],{reveal:team?.role!=='seller',history:!!owner});
      const requests=Object.fromEntries(allowed.filter(([,id])=>Object.hasOwn(states,id)).map(([key,id])=>[key,states[id]]));
      return json(res,200,{requests,reasons:Object.fromEntries(Object.entries(PROBLEM_REASONS).map(([k,v])=>[k,{az:v.az,en:v.en}])),statuses:INFO_STATUS}),true;
     }
     if(pathname==='/api/team/order-actors'&&req.method==='GET'){
      const ids=[...new Set(String(new URL(req.url,'http://x').searchParams.get('ids')||'').split(',').filter(Boolean))].slice(0,60);
      const allowed=[];for(const id of ids){const order=await visible(id);if(order?.id)allowed.push([id,order.id]);}
      const stored=await v2.orderActors([...new Set(allowed.map(([,id])=>id))],{includeCompleted:team?.role!=='seller'});
      return json(res,200,{actors:Object.fromEntries(allowed.filter(([,id])=>Object.hasOwn(stored,id)).map(([key,id])=>[key,stored[id]]))}),true;
     }
     if(pathname==='/api/team/problem-feed'&&req.method==='GET'){if(!owner)return json(res,403,{error:'Bu bölmə yalnız sahibə açıqdır.'}),true;return json(res,200,{items:await v2.problemFeed(new URL(req.url,'http://x').searchParams.get('after')||0)}),true;}
     const problem=pathname.match(/^\/api\/team\/orders\/([^/]+)\/problem$/)?.[1];
     const review=pathname.match(/^\/api\/team\/orders\/([^/]+)\/problem$/)?.[1];
     if(review&&req.method==='GET'){
      const order=await visible(review);if(!order)return json(res,404,{error:'Sifariş tapılmadı.'}),true;
      const q=new URL(req.url,'http://x').searchParams;
      return json(res,200,q.get('review')==='1'?{review:await v2.passwordReview(order.id,team?.role==='seller'?team.id:null)}:await v2.passwordDefaults(order,q.get('productLineId'))),true;
     }
     if(problem&&req.method==='POST'){
      const order=await visible(problem);if(!order)return json(res,team?.role==='seller'?403:404,{error:team?.role==='seller'?'Bu sifariş sizə təyin edilmiş məhsula aid deyil.':'Sifariş tapılmadı.',code:'TEAM_FORBIDDEN'}),true;
      const input=await body(req);
      if(['completed','cancelled','canceled','rejected','refunded','expired'].includes(String(order.status))&&
       !(order.status==='completed'&&actor.role==='seller'&&input?.reason==='password'))return json(res,409,{error:'Bu sifariş artıq bağlanıb.'}),true;
      const out=await v2.report(actor,order,input);
      // Customer notice: live support message with the steps and a link to the order. The bell reads the request row.
      let noticed=false;
      if(out.duplicate)return json(res,200,{ok:true,duplicate:true,status:out.status,statusLabel:out.statusLabel,reason:out.reason,customerNotified:true}),true;
      if(out.queuedMail)void Promise.resolve().then(wakeProblemMail).catch(()=>{});
      if(out.userId){noticed=true;if(out.reason!=='password'&&actor.role!=='seller'){try{await supportNotice(out.userId,out.notice+'\n\nSifarişlərimə keç → https://mirpanel.com'+out.link);}catch{log('TEAM_NOTICE_FAILED');}}}
      else log('TEAM_NOTICE_NO_CUSTOMER');
      return json(res,200,{ok:true,id:out.id,createdAt:out.createdAt,status:out.status,statusLabel:out.statusLabel,reason:out.reason,customerNotified:noticed,customerLinked:!!out.userId}),true;
     }
     return json(res,404,{error:'Tapılmadı.'}),true;
    }catch(e){if(!(e.status<500))logFailure(routeTemplate(pathname),e);return json(res,e.status||503,{error:e.status?e.message:'Əməliyyat saxlanılmadı.',code:e.code}),true;}
   }
   if(sellerBalance&&/^\/api\/team\/seller-balance(?:\/|$)/.test(pathname)){
    res.setHeader('Cache-Control','private, no-store');
    const member=ownerSurface?null:await session(req);
    if(!ownerSurface&&member?.role!=='seller')return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
    try{
     const q=new URL(req.url,'http://x').searchParams;
     const id=ownerSurface?q.get('sellerId'):member.id;
     if(req.method==='POST'&&['/api/team/seller-balance/topup','/api/team/seller-balance/debit'].includes(pathname)){
      if(!ownerSurface)return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
      if(!ownerMutation(req,res))return true;
      const debit=pathname.endsWith('/debit');
      let input;
      try{input=JSON.parse((await readRawBody(req,debit?4096:7000000)).toString('utf8'));}catch(e){return json(res,e.status===413?413:400,{error:debit?'Məbləği və səbəbi yoxlayın.':'Qəbzi və məlumatları yoxlayın.'}),true;}
      const name=(await v2?.ownerProfile().catch(()=>null))?.displayName||'Admin';
      return json(res,200,await (debit?sellerBalance.debit(id,input,name):sellerBalance.topup(id,input,name))),true;
     }
     if(req.method==='GET'&&pathname==='/api/team/seller-balance')return json(res,200,await sellerBalance.history(id,Object.fromEntries(q))),true;
     if(req.method==='GET'&&pathname==='/api/team/seller-balance/summary'){
      if(!ownerSurface)return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
      return json(res,200,await sellerBalance.ownerSummary()),true;
     }
     const receipt=pathname.match(/^\/api\/team\/seller-balance\/receipt\/(\d{1,18})$/);
     if(req.method==='GET'&&receipt){
      const bytes=await sellerBalance.receipt(receipt[1],ownerSurface?{role:'owner'}:member);
      res.setHeader('Content-Type','image/webp');res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Disposition',(q.has('download')?'attachment':'inline')+'; filename="qebz.webp"');
      res.end(bytes);return true;
     }
     return json(res,405,{code:'TEAM_METHOD'}),true;
    }catch(e){return json(res,e.status||503,{error:e.status?e.message:'Satıcı balansı hazırda əlçatan deyil.'}),true;}
   }
   if(pathname==='/api/team/order-renewals'){
    const member=await session(req);
    if(!renewalRead||!['staff','seller'].includes(member?.role)||!teamViewsFor(member).some(([id])=>id==='paymentOrders'))
     return json(res,403,{code:'TEAM_FORBIDDEN'}),true;
    if(req.method!=='GET')return json(res,405,{code:'TEAM_METHOD'}),true;
    res.setHeader('Cache-Control','private, no-store');
    const q=new URL(req.url,'http://x').searchParams;
    try{return json(res,200,await renewalRead({filter:q.get('filter'),range:q.get('range'),page:q.get('page'),countOnly:q.get('countOnly')},member.role==='seller'?member.products||[]:null)),true;}
    catch(e){logFailure(pathname,e);return json(res,503,{error:'Yenilənmələr hazırda əlçatan deyil.'}),true;}
   }
   const spotifyAction=pathname.match(/^\/api\/team\/spotify-orders\/([0-9a-f-]{36})\/(take|pass|free)$/i);
   if(finance&&spotifyAction){
    res.setHeader('Cache-Control','private, no-store');
    const s=ownerSurface?null:await session(req);
    if(req.method!=='POST')return json(res,405,{error:'Method not supported'}),true;
    if(s?.role!=='seller'||!mutationOk(req,s))return json(res,403,{error:'Access denied'}),true;
    try{await finance.spotifyAction(s,spotifyAction[1],spotifyAction[2]);return json(res,200,{ok:true}),true;}
    catch(e){return json(res,e.status||503,{error:e.status?e.message:'Order action unavailable'}),true;}
   }
   if(finance&&['/api/team/seller-finance','/api/team/seller-orders'].includes(pathname)){
    const s=ownerSurface?null:await session(req),owner=ownerSurface,actor=owner?{role:'owner'}:s;
    res.setHeader('Cache-Control','private, no-store');
    if(!['owner','seller'].includes(actor?.role))return json(res,403,{error:'Bu bölmə sizə açıq deyil.'}),true;
    if(req.method==='POST'&&(owner?!ownerMutation(req,res):!mutationOk(req,s)))return owner?true:(json(res,403,{error:'Təhlükəsizlik tokeni yanlışdır.'}),true);
    const q=new URL(req.url,'http://x').searchParams,target=q.get('accountId');
    try{
     if(pathname.endsWith('seller-orders')&&req.method==='GET')return json(res,200,await finance.orders(actor,q.get('tab')||'pending',Object.fromEntries(q))),true;
     if(pathname.endsWith('seller-finance')&&req.method==='GET')return json(res,200,await finance.view(actor,target,q.get('month'))),true;
     if(pathname.endsWith('seller-finance')&&req.method==='POST')return json(res,200,await finance.save(actor,target,await body(req))),true;
     return json(res,405,{error:'Metod dəstəklənmir.'}),true;
    }catch(e){
     if(e.code==='POOL_BUSY')return json(res,503,{error:'Yenidən yoxlanılır',code:'POOL_BUSY'}),true;
     return json(res,e.status||503,{error:e.status?e.message:'Əməliyyat hazırda alınmadı.'}),true;
    }
   }
   // Owner-only Komanda management.
   if(pathname==='/api/team/accounts'||pathname.startsWith('/api/team/accounts/')||pathname==='/api/team/audit'){
    if(!ownerSurface)return json(res,403,{error:'Komanda bölməsi yalnız sahibə açıqdır.'}),true;
    res.setHeader('Cache-Control','private, no-store');
    const owner={id:null,login:'owner',role:'owner'};
    try{
     if(pathname==='/api/team/audit'&&req.method==='GET'){const q=new URL(req.url,'http://x').searchParams;const out=await store.auditList({actor:q.get('actor')||null,from:q.get('from')||null,to:q.get('to')||null,category:q.get('category'),before:q.get('before')});return json(res,200,{...out,entries:(out.entries||[]).map(e=>({...e,actionLabel:AUDIT_LABELS[e.action]||'Panel əməliyyatı'}))}),true;}
     if(pathname==='/api/team/accounts'&&req.method==='GET'){
      const accounts=await store.list(),languages=await v2?.panelLanguages?.();
      return json(res,200,{accounts:accounts.map(a=>({...a,panelLang:languages?.[a.id]||(a.role==='seller'?'en':'az')}))}),true;
     }
     if(req.method!=='GET'&&!ownerMutation(req,res))return true;
     if(pathname==='/api/team/accounts'&&req.method==='POST'){
      const input=await body(req),account=await store.create(owner,input);
      if(input.role==='seller')void Promise.resolve().then(sellerAccountsChanged).catch(()=>log('SELLER_ACCOUNT_REFRESH_FAILED'));
      return json(res,201,account),true;
     }
     const unlock=pathname.match(/^\/api\/team\/accounts\/([0-9a-f-]{36})\/unlock$/i);
     if(unlock&&req.method==='POST')return json(res,200,await store.resetLoginLock(owner,unlock[1])),true;
     const panelLanguage=pathname.match(/^\/api\/team\/accounts\/([0-9a-f-]{36})\/panel-language$/i);
     if(panelLanguage&&req.method==='POST'&&v2)return json(res,200,await v2.saveManagedLanguage(panelLanguage[1],(await body(req)).lang)),true;
     if(pathname==='/api/team/accounts/chat-langs'&&req.method==='GET')return json(res,200,{langs:v2?.chat?await v2.chat.memberLangs():{}}),true;
     const lm=pathname.match(/^\/api\/team\/accounts\/([0-9a-f-]{36})\/chat-lang$/i);if(lm&&req.method==='POST'){if(!v2?.chat)return json(res,404,{error:'Tapılmadı.'}),true;return json(res,200,await v2.chat.setMemberLang(lm[1].toLowerCase(),(await body(req))?.lang)),true;}
     const id=pathname.slice('/api/team/accounts/'.length);
     if(req.method==='PATCH')return json(res,200,await store.update(owner,id,await body(req))),true;
     if(req.method==='DELETE'){
      const account=await store.remove(owner,id);
      void Promise.resolve().then(sellerAccountsChanged).catch(()=>log('SELLER_ACCOUNT_REFRESH_FAILED'));
      return json(res,200,account),true;
     }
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
   // Seller writes use the authoritative order and current grants under the fulfillment lock.
   const sellerDelivery=finance&&s.role==='seller'&&req.method==='POST'&&rule.kind==='orders.delivery'&&pathname.endsWith('/delivery');
   let scopedOrder;
   if(rule.order&&!sellerDelivery){
    try{scopedOrder=await getOrder(rule.order);}catch{json(res,404,{error:'Sifariş tapılmadı.'});return {handled:true};}
    if(!orderAllowed(scopedOrder,s.products)){json(res,403,{error:'Bu sifariş sizə təyin edilmiş məhsula aid deyil.',code:'TEAM_FORBIDDEN'});return {handled:true};}
   }
   if(sellerDelivery||finance&&s.role==='seller'&&req.method==='POST'&&rule.kind==='stock.write'){
    res.setHeader('Cache-Control','private, no-store');
    try{
     await auditAfter(req,res,s,rule,input);
     const value=rule.kind==='stock.write'?await finance.stock(s,input):await finance.deliver(s,rule.order,input);
     json(res,200,rule.kind==='stock.write'?value:sellerStrip(maskContacts(value)));
    }catch(e){json(res,e.status||503,{error:e.status?e.message:'Əməliyyat hazırda alınmadı.',...(e.status&&/^[A-Z_]+$/.test(e.code||'')?{code:e.code}:{})});}
    return {handled:true};
   }
   if(s.role==='seller'&&spotifyOwnOrder(scopedOrder)&&rule.filter==='mask'){
    json(res,403,{error:'Sifarişi götürüb hesab məlumatını təhvil panelindən açın.',code:'TEAM_FORBIDDEN'});
    return {handled:true};
   }
   if(s.role==='seller'&&spotifyOwnOrder(scopedOrder)&&(!finance?.spotifyVisible||!await finance.spotifyVisible(s,scopedOrder.id))){
    json(res,403,{error:'This order is not available to you',code:'TEAM_FORBIDDEN'});return {handled:true};
   }
   if(rule.filter==='orders')rewrite(res,async d=>{
    const list=filterOrders(d,s.role==='seller'?s.products:null,{staff:s.role==='staff'});
    if(s.role==='seller'){
     if(finance?.visibleOrderIds){
      const ids=await finance.visibleOrderIds(s,list.orders.map(o=>o.id));
      list.orders=list.orders.filter(o=>ids.has(o.id));
     }
     for(const o of list.orders)delete o.fieldLines;
    }
    return list;
   });
   else if(rule.filter==='orderOne')rewrite(res,d=>{const o=pickOrder(d?.order||d)||{};if(s.role==='seller'){delete o.fieldLines;const so=sellerOrder(o);return maskContacts(d?.order?{order:so}:so);}return d?.order?{order:o}:o;});
   else if(rule.filter==='delivery')rewrite(res,d=>{
    const out=pickDelivery(d)||{};
    if(s.role!=='seller')return out;
    return maskContacts({...out,lines:(out.lines||[]).map(l=>({...l,...(l.customerAccount&&(spotifyOwnOrder(scopedOrder)||closedSellerOrder(scopedOrder)||closedSellerOrder(out)||out.status!=='preparing'||!l.remaining)?{customerAccount:maskedSellerAccount()}:{})}))});
   });
   else if(rule.filter==='stock')rewrite(res,d=>filterStock(d,s.products,s.id));
   else if(rule.filter==='staffStock')rewrite(res,d=>filterStaffStock(d));
   else if(rule.filter==='mask')rewrite(res,d=>s.role==='seller'?sellerStrip(maskContacts(d)):maskContacts(d));
   else if(rule.filter==='topupFinance')rewrite(res,d=>filterTopupFinance(d));
   await auditAfter(req,res,s,rule,input);
   res.setHeader('Cache-Control','private, no-store');
   return {session:{role:'admin',team:{...actorOf(s),products:s.products,version:s.version},csrfToken:s.csrfToken,preview:null,draft:null,pendingUploads:new Map()}};
  }
 };
}
