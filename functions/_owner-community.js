const UPSTREAM='https://mirpanel-frankfurt.onrender.com';
const pagePaths=['/qrup','/hesab','/profil','/owner-login','/sebet','/balans','/odenis','/isci','/satici','/canli-destek','/destek-isci'];
const emojiAsset=p=>/^\/community-assets\/vendor\/emoji\/(?:data\.json|(?:DATA-LICENSE|NOTO-GRAPHICS-LICENSE|SVGMOJI-LICENSE|OFL\.txt)|svg\/[a-f0-9-]+\.svg)$/.test(p);
const teamAvatar=p=>/^\/api\/team\/avatar\/(?:[a-f0-9-]{36}|owner)$/.test(p);
const allowedPath=p=>emojiAsset(p)||teamAvatar(p)||/^\/(?:isci-baxis|api\/community\/support-view)\/[a-f0-9-]{36}$/.test(p)||pagePaths.includes(p)||/^\/api\/(?:auth|community)\/[a-z/-]+$/.test(p)||/^\/api\/auth\/reset-password\/[A-Za-z0-9_-]{1,256}$/.test(p)||/^\/api\/community\/media\/[a-f0-9-]{36}\.webp$/.test(p)||/^\/community-assets\/(?:[a-z.-]+|team-i18n\.js)$/.test(p);
const jsonUnavailable=()=>Response.json({error:'Hesab xidməti müvəqqəti açıla bilmir. Yenidən cəhd edin.',code:'COMMUNITY_UPSTREAM_RESPONSE'},{status:503,headers:{'Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'}});
// Browser navigations get a page with a retry button; only API/asset requests get JSON.
const wantsPage=(request,path)=>!path.startsWith('/api/')&&!path.startsWith('/community-assets/')&&(request.headers.get('Accept')||'').includes('text/html');
const unavailablePage=()=>new Response(`<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Bir az sonra yenidən cəhd edin | MirPanel</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#111;color:#f5f5f5;font:16px/1.5 system-ui,sans-serif}main{max-width:420px;padding:24px;text-align:center}a,button{display:inline-block;margin-top:12px;padding:11px 18px;border:0;border-radius:8px;background:#ffcf33;color:#222;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}a.alt{background:transparent;color:#f5f5f5}</style></head>
<body><main><h1>Hesab bölməsi bir anlığa əlçatan deyil</h1><p>Xidmət yenilənir. Bir neçə saniyə sonra yenidən cəhd edin. Ödənişləriniz və sifarişləriniz təhlükəsizdir.</p>
<button type="button" onclick="location.reload()">Yenidən cəhd et</button><br><a class="alt" href="/">Ana səhifəyə qayıt</a></main></body></html>`,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','Retry-After':'5','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow'}});
const RETRY_DELAYS=[300,900];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Name, status and duration only: no query string, cookies or body.
const logFailure=(path,status,reason,ms,attempts)=>console.error('COMMUNITY_UPSTREAM_RESPONSE',JSON.stringify({upstream:'render:mirpanel-frankfurt',path,status,reason,ms,attempts}));
export async function proxyCommunity({request}){
 const u=new URL(request.url);const allowed=allowedPath(u.pathname);const started=Date.now();let attempts=0,lastStatus=0,lastReason='network';
 const unavailable=()=>{logFailure(u.pathname,lastStatus,lastReason,Date.now()-started,attempts);return wantsPage(request,u.pathname)?unavailablePage():jsonUnavailable();};
 if(u.hostname!=='mirpanel.com'){if(request.method==='GET')return Response.redirect('https://mirpanel.com'+u.pathname+u.search,302);return new Response('Forbidden',{status:403});}
 if(u.pathname==='/api/community/storefront-view'&&(request.method!=='POST'||request.headers.get('Origin')!==u.origin))return new Response(null,{status:403});
 if(request.method==='POST'&&/^\/api\/community\/(?:support-workspace|support-view)\//.test(u.pathname)&&request.headers.get('Origin')!==u.origin)return Response.json({error:'Sorğunun mənbəyi uyğun deyil.'},{status:403});
 if(!allowed)return new Response('Not found',{status:404});if(emojiAsset(u.pathname)&&!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});if(!['GET','POST','HEAD','OPTIONS'].includes(request.method))return new Response('Method not allowed',{status:405});
 if(request.headers.has('Origin')&&request.headers.get('Origin')!==u.origin)return new Response('Forbidden',{status:403});
 const headers=new Headers();for(const key of ['Content-Type','Accept','User-Agent'])if(request.headers.has(key))headers.set(key,request.headers.get(key));headers.set('Origin','https://mirpanel.com');headers.set('X-Forwarded-Host','mirpanel.com');headers.set('X-Forwarded-Proto','https');
 if(u.pathname==='/api/community/order-mail-webhook'&&request.method==='POST'){
  for(const key of ['svix-id','svix-timestamp','svix-signature'])if(request.headers.has(key))headers.set(key,request.headers.get(key));
 }else{
  const cookie=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>/^(?:__Secure-|__Host-)?mirpanel_owner[._]/.test(s)||u.pathname.startsWith('/api/community/support/')&&/^__Host-mirpanel_support=[a-f0-9]{64}$/.test(s)).join('; ');if(cookie&&u.pathname!=='/api/community/storefront-view')headers.set('Cookie',cookie);
  if(u.pathname.startsWith('/api/community/support/')&&request.headers.has('CF-Connecting-IP'))headers.set('CF-Connecting-IP',request.headers.get('CF-Connecting-IP'));
 }
 const stream=['/api/community/events','/api/community/support/events','/api/community/support/staff/events'].includes(u.pathname)&&request.method==='GET',controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),30000);let streaming=false;request.signal?.addEventListener('abort',()=>controller.abort(),{once:true});
 const retryable=['GET','HEAD'].includes(request.method)&&!stream;
 try{for(;;){attempts++;let r;
  try{r=await fetch(UPSTREAM+u.pathname+u.search,{method:request.method,headers,body:request.method==='POST'?request.body:undefined,redirect:'manual',signal:controller.signal});}
  catch(e){lastStatus=0;lastReason=controller.signal.aborted?'timeout':'network';if(retryable&&!request.signal?.aborted&&attempts<=RETRY_DELAYS.length&&!controller.signal.aborted){await wait(RETRY_DELAYS[attempts-1]);continue;}throw e;}
  lastStatus=r.status;
  // Render answers its own 502/503 HTML while a deploy or cold start is in progress.
  if(retryable&&[502,503,504].includes(r.status)&&attempts<=RETRY_DELAYS.length){lastReason='status';await r.body?.cancel?.();await wait(RETRY_DELAYS[attempts-1]);continue;}
  const result=await finish(r);
  if(result)return result;
  if(retryable&&attempts<=RETRY_DELAYS.length){await wait(RETRY_DELAYS[attempts-1]);continue;}
  return unavailable();}
 }catch{clearTimeout(timeout);return unavailable();}finally{if(!streaming)clearTimeout(timeout);}
 async function finish(r){const out=new Headers(r.headers),redirect=r.status>=300&&r.status<400;
  if(redirect&&out.has('Location')){const target=new URL(out.get('Location'),UPSTREAM);if(target.origin===UPSTREAM){if(!allowedPath(target.pathname)){lastReason='redirect';return null;}out.set('Location',u.origin+target.pathname+target.search+target.hash);}}
  if(!redirect&&r.status!==204&&request.method!=='HEAD'){
   const type=(r.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase(),asset=u.pathname.startsWith('/community-assets/'),media=u.pathname.startsWith('/api/community/media/')||teamAvatar(u.pathname)&&r.ok||u.pathname==='/api/community/storefront-view'&&type==='image/webp';
   const expected=stream?(r.ok?'text/event-stream':'json'):media?'image/webp':asset?(u.pathname.endsWith('.css')?'text/css':u.pathname.endsWith('.js')?'javascript':u.pathname.endsWith('.json')?'json':emojiAsset(u.pathname)&&!u.pathname.endsWith('.svg')?'application/octet-stream':u.pathname.endsWith('.png')?'image/png':u.pathname.endsWith('.svg')?'image/svg+xml':/^\/community-assets\/avatar-(?:robot|pisik|bayqus|ayi|pinqvin)\.webp$/.test(u.pathname)?'image/webp':null):u.pathname.startsWith('/api/')?'json':'text/html';
   const matches=u.pathname==='/api/community/marketing/unsubscribe'?['text/html','text/plain'].includes(type):expected==='javascript'?/^(?:text|application)\/(?:java|ecma)script$/.test(type):expected==='json'?/^application\/(?:[\w.-]+\+)?json$/.test(type):type===expected;
   if(!matches){lastReason='content-type';return null;}
   if(expected==='text/html'&&r.status>=500){lastReason='status';return null;}
   if(r.ok&&pagePaths.includes(u.pathname)&&!/<main\b[^>]*\bid=["'](?:communityApp|shopApp)["']/i.test(await r.clone().text())){lastReason='page-shell';return null;}
  }
  if(stream){clearTimeout(timeout);streaming=true;}out.set('Cache-Control',stream?'private,no-store,no-transform':teamAvatar(u.pathname)&&r.ok&&/[?&]v=\d+/.test(u.search)?'public, max-age=31536000, immutable':'private,no-store');out.set('Vary','Cookie, Origin');out.set('X-Robots-Tag','noindex,nofollow');return new Response(r.body,{status:r.status,headers:out});}
}
