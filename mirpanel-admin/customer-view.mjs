import crypto from 'node:crypto';
const fail=(status,message)=>Object.assign(Error(message),{status});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const CUSTOMER_VIEW_TTL=30*60*1000;
export function previewMutationBlocked(req){const p=new URL(req.url,'http://admin.invalid').pathname;const isolated=/\bmirpanel_preview=1(?:;|$)/.test(req.headers.cookie||'')&&/^\/api\/(payments|community)(\/|$)/.test(p);return isolated||!!(req.headers['x-mirpanel-preview']||/\/admin\/customer-view\/[a-f0-9-]{36}/.test(req.headers.referer||''))&&!['GET','HEAD','OPTIONS'].includes(req.method)&&!/^\/api\/admin\/customer-view\/[a-f0-9-]{36}$/.test(p);}
export function createCustomerView({authorize,mutation,sessionBinding,open,read,manage,end=async()=>{},store,json,now=Date.now,staff=false,storefront=false}){
 const grants=new Map();
 const hash=value=>value?crypto.createHash('sha256').update(value).digest('hex'):null;
 const list=async binding=>store?await store('list',binding):[...grants].filter(([,g])=>g.binding===binding);
 const revoke=async(id,g,reason)=>{const cached=grants.get(id);const result=store?await store('remove',id,{reason}):null;grants.delete(id);clearTimeout(cached?.timer);if(!store||result===true)await end(g.owner,g.userId,reason);};
 const handle=async function(req,res){
  const u=new URL(req.url,'http://admin.invalid'),p=u.pathname;
  const start=p===(staff?'/api/community/support-view/start':'/api/admin/community/customer-view');
  const match=(staff?/^\/(api\/community\/support-view|isci-baxis)\/([a-f0-9-]{36})$/:/^\/(api\/admin\/customer-view|admin\/customer-view)\/([a-f0-9-]{36})$/).exec(p);
  if(!start&&!match)return false;
  try{
   const owner=await authorize(req);
   if(!owner){if(staff)throw Object.assign(fail(403,'Önbaxış icazəsi bağlıdır.'),{code:'CUSTOMER_VIEW_EXPIRED'});const binding=hash(sessionBinding(req));for(const [id,g]of await list(binding))await revoke(id,g,'admin-revoked');throw Object.assign(fail(403,'Yalnız sahib-admin üçün icazə verilir.'),match?{code:'CUSTOMER_VIEW_EXPIRED'}:{});}
   const binding=hash(sessionBinding(req));
   if(!binding)throw fail(401,'Admin sessiyası bitib.');
   for(const [id,g]of await list(binding))if(g.expires<=now())await revoke(id,g,'expired');
   if(start){
    if(req.method!=='POST')throw fail(405,'İcazə verilmir.');
    if(!mutation(req,res))return true;
    let body='',size=0;for await(const b of req){size+=b.length;if(size>2048)throw fail(413,'Sorğu çox böyükdür.');body+=b;}
    let value;try{value=JSON.parse(body);}catch{throw fail(400,'Sorğu düzgün deyil.');}
    if(typeof value.userId!=='string'||value.userId.length>200)throw fail(400,'Müştəri düzgün deyil.');
    const mode=value.mode??'preview';if(staff&&mode!=='preview')throw fail(403,'Dəstək önbaxışı yalnız oxuma üçündür.');if(!['preview','manage'].includes(mode)||mode==='manage'&&value.confirmReal!==true)throw fail(400,'Real idarəetmə rejimini ayrıca təsdiqləyin.');if(mode==='manage'&&!manage)throw fail(503,'Real idarəetmə hazır deyil.');const identity={...await open(owner,value.userId,mode),mode},id=crypto.randomUUID(),expires=now()+CUSTOMER_VIEW_TTL;
    const handoff=storefront&&value.surface==='storefront'?crypto.randomBytes(32).toString('hex'):null;
    if(handoff)Object.assign(identity,{surface:'storefront',handoffHash:hash(handoff),handoffExpires:now()+90000});
    for(const [key,g]of await list(binding))if(!handoff&&g.identity.surface!=='storefront')await revoke(key,g,'replaced');
    if(grants.size>=500||handoff&&(await list(binding)).length>=12)throw fail(429,'Çox sayda baxış açılıb.');
    const grant={binding,owner,userId:value.userId,identity,expires};if(store)await store('save',id,grant);grants.set(id,grant);grant.timer=setTimeout(()=>void revoke(id,grant,'expired').catch(()=>{}),CUSTOMER_VIEW_TTL);grant.timer.unref?.();
    if(handoff){json(res,200,{url:'https://mirpanel.com/#customer-view='+id+'.'+handoff,expiresAt:new Date(expires).toISOString()});return true;}
    json(res,200,{url:(staff?'/isci-baxis/':'/admin/customer-view/')+id,expiresAt:new Date(expires).toISOString()});return true;
   }
   const g=store?await store('load',match[2]):grants.get(match[2]);
   if(!g||g.identity.surface==='storefront'||g.expires<=now()||g.binding!==binding||g.owner!==owner)throw Object.assign(fail(403,'Baxış icazəsi bitib. Admin panelindən yenidən açın.'),{code:'CUSTOMER_VIEW_EXPIRED'});
   if(match[1].startsWith('api/')){
    const target=u.searchParams.get('path');
    if(!target?.startsWith('/api/'))throw fail(403,'Bu keçid baxış üçün açıq deyil.');
    if(target==='/api/preview/session'&&req.method==='GET'){if(g.identity.mode==='manage')await manage(req,g,match[2],'/api/manage/session');json(res,200,{expiresAt:g.expires,serverNow:now(),mode:g.identity.mode||'preview'});return true;}
    if(target==='/api/preview/end'&&req.method==='POST'){if(!mutation(req,res))return true;await revoke(match[2],g,'closed');json(res,200,{ok:true});return true;}
    let input;if(req.method==='POST'){
     if(staff)throw fail(403,'Dəstək önbaxışı yalnız oxuma üçündür.');
     if(!mutation(req,res))return true;
     if(g.identity.mode!=='manage'&&!['/api/payments/shop/renewal','/api/payments/shop/quote','/api/payments/shop/draft','/api/preview/confirm'].includes(target))throw fail(403,'Önbaxış real əməliyyatı qəbul etmir.');
     let body='',size=0;for await(const b of req){size+=b.length;if(size>40000)throw fail(413,'Sorğu çox böyükdür.');body+=b;}try{input=JSON.parse(body);}catch{throw fail(400,'Sorğu düzgün deyil.');}
    }else if(req.method!=='GET')throw fail(403,'Önbaxış real əməliyyatı qəbul etmir.');
    const result=!staff&&g.identity.mode==='manage'?await manage(req,g,match[2],target,input):await read(g.userId,target,input);
    if(result?.media){res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'});res.end(result.media);}
    else json(res,200,result);return true;
   }
   if(req.method!=='GET')throw fail(403,'Önbaxış real əməliyyatı qəbul etmir.');
   // HttpOnly path-scoped markers also block a direct request which omits the
   // JavaScript preview header. The storefront is a different origin.
   if(!staff)res.setHeader('Set-Cookie',['/api/payments','/api/community'].map(path=>`mirpanel_preview=1; HttpOnly; SameSite=Strict; Path=${path}; Max-Age=${Math.max(0,Math.ceil((g.expires-now())/1000))}${req.headers['x-forwarded-proto']==='https'||req.socket?.encrypted?'; Secure':''}`));
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex,nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https:; frame-src https:; object-src 'none'; base-uri 'none'; form-action 'none'"});
res.end(`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">${staff?'<meta name="customer-view-staff" content="1">':''}<meta name="customer-view-expires" content="${g.expires}"><meta name="customer-view-now" content="${now()}"><meta name="customer-view-mode" content="${staff?'preview':g.identity.mode||'preview'}"><title>Müştəri görünüşü · MirPanel</title><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/community-assets/account-panel.css?v=profile-menu-2"><link rel="stylesheet" href="/community-assets/profile.css?v=compact-profile-editor-1"><link rel="stylesheet" href="/browser-orders.css?v=renewal-exact-20261207-v2"><link rel="stylesheet" href="/community-assets/customer-view.css?v=management-20261207"><body class="community-page profile-screen customer-view"><header class="customer-view-banner"><strong>${esc(g.identity.name)} · #${esc(g.identity.memberNumber||g.userId)} ${!staff&&g.identity.mode==='manage'?'adından idarə edirsiniz — REAL ƏMƏLİYYAT':'istifadəçisinin gözündən baxırsınız'}</strong><span>${!staff&&g.identity.mode==='manage'?'Səlahiyyətli admin nümayəndəliyi':staff?'Dəstək önbaxışı · Real əməliyyat aparılmır':'Sınaq önbaxışı · Real əməliyyat aparılmır'} <b data-preview-time>30:00</b></span><a href="${staff?'/isci-baxis/':'/admin/customer-view/'}${match[2]}?page=products" data-view-products>Məhsullar</a><a data-preview-exit href="${staff?'/destek-isci':'/admin.html#communityUsers'}">Panelə qayıt</a></header><main id="communityApp" class="community-shell"></main><script type="module" src="/community-assets/${!staff&&g.identity.mode==='manage'?'customer-manage.js?v=management-20261207':'customer-view.js?v=support-workspace-management-1'}"></script></body></html>`);return true;
  }catch(e){json(res,e.status||503,{error:e.status?e.message:'Baxış açıla bilmədi. Yenidən cəhd edin.',...(e.code?{code:e.code}:{})});return true;}
 };
 handle.revokeBinding=async(binding,reason='admin-logout')=>{for(const [id,g]of await list(hash(binding)))await revoke(id,g,reason);};
 return handle;
}
