import {saveCoverPreset,saveReminderChoice} from './profile-settings.mjs';
import {storefrontPurchases,purchasePrivacy,storefrontHighlights} from './storefront-purchases.mjs';
import {expenseReport} from './expense-report.mjs';
import {customerOrderSummary} from '../customer-order-eligibility.mjs';
import {orderChatHistory,claimOrderChatEvent,orderBellItems,readOrderBell} from './order-chat.mjs';
import {subscriptionBellItems,readSubscriptionBell} from './subscription-bell.mjs';
import {infoBellItems,readInfoBell} from '../team/team-v2.mjs';
import {createHash} from 'node:crypto';
import {tokenWallet,sendTokenGift} from './tokens.mjs';
import {googlePreviewHTML} from '../epoint-preview.mjs';
import {influencerCatalog} from './influencers.mjs';
import {cartPageContent,cartPageScript,cartPageStyle} from '../../cart-page.mjs';
import {withStorefrontHead} from '../../storefront-head.mjs';
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {Readable} from 'node:stream';
import {toNodeHandler,fromNodeHeaders} from 'better-auth/node';import {authFormPolicy} from './auth-form-policy.mjs';
import {requireAllowed} from './group-control.mjs';import {saveProfile,uploadProfile,saveProfileSticker} from './public-profile.mjs';
import {tagCount,notifications,markTag,tagMessage} from './bot-tags.mjs';
import {replacementNotices,markReplacementNotice} from './replacement-notices.mjs';
import {accountPanel,paymentHistory} from './account-panel.mjs';
import {CommunityLive} from './live.mjs';
import {publicGroupOpen,requirePublicGroup,GROUP_CLOSED} from './public-group.mjs';
import {designCSS,profileCSS,profileShell,profileReturn} from './public/profile-shell.js';
const dir=path.dirname(fileURLToPath(import.meta.url));const fail=(s,m)=>Object.assign(Error(m),{status:s});
export const SITE_PRESENCE_ID = '00000000-0000-0000-0000-000000000001';
export function authReturn(origin,value){const path=typeof value==='string'&&value.startsWith(origin)?value.slice(origin.length):value;if(['/?productRequest=1','/satici','/','/profil','/qrup','/mehsul','/sebet','/sifarislerim','/balans','/odenis','/balans?returnTo=%2Fodenis%3Fmode%3Dwallet','/balans?returnTo=%2Fodenis%3Fmode%3Dwallet%26token%3D1','/balans?returnTo=%2Fodenis%3Fmode%3Dwallet%26token%3D1#balansi-artir','/balans?returnTo=%2Fqrup','/balans?returnTo=%2Fmehsul%2Fmirpanel-token','/balans?returnTo=%2Fmehsul%2Fmirpanel-token#balansi-artir','/balans?returnTo=%2Fqrup&flow=gift','/balans?returnTo=%2Fqrup&flow=gift#balansi-artir'].includes(path)||/^\/profil\?tab=(?:subscriptions|abuneliklerim)&renewSource=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(path||'')||/^\/odenis\/epoint\/ugurlu\?ref=[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(path||'')||/^\/\?support=[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(path||'')||/^\/mehsul\/[a-z0-9-]+$/i.test(path||'')||/^\/profil\?tab=(?:(?:orders|sifarislerim)(?:&order=[A-Za-z0-9-]{1,40})?|(?:payments|odenislerim)(?:&topup=[a-f0-9-]{36})?|profile|profilim|codes|kodlarim|subscriptions|abuneliklerim|expenses|xerclerim|tokens|tokenlerim)$/.test(path||''))return origin+path;return origin+'/profil';}
export async function handlePublicCommunity({req,res,u,origin,runtime,json,html:sendHtml,body,catalog,inventory,overview}){
 const html=(response,markup)=>sendHtml(response,withStorefrontHead(markup));
 const route=u.pathname,{pool,repo,group,auth}=runtime,started=performance.now();
 if(!(await pool.query('select ready from public_community_release where version=1')).rows[0]?.ready)throw fail(503,'Xidmət hazırlanır.');
 const gateMs=performance.now()-started;
 if(route.startsWith('/api/auth/')){
  const allowed=['/api/auth/sign-in/social','/api/auth/callback/google','/api/auth/get-session','/api/auth/sign-out','/api/auth/sign-up/email','/api/auth/sign-in/email','/api/auth/request-password-reset','/api/auth/reset-password'];
  const codeRoute=/^\/api\/auth\/(?:confirm-email\/(?:start|status|change|send|verify)|password-code\/(?:send|verify))$/.test(route);
  if(!allowed.includes(route)&&!codeRoute&&!/^\/api\/auth\/reset-password\/[^/]+$/.test(route))throw fail(404,'Tapılmadı.');
  if(codeRoute){if(req.method!=='POST')throw fail(405,'Yalnız POST sorğusuna icazə verilir.');if(req.headers.origin&&req.headers.origin!==origin)throw fail(403,'Sorğu mənbəyinə icazə verilmir.');res.setHeader('Cache-Control','private, no-store');}
  if(req.method==='POST'){
   if(!String(req.headers['content-type']).includes('application/json'))throw fail(415,'JSON tələb olunur.');const b=await body(req);
   if(route==='/api/auth/sign-up/email'&&typeof b.email==='string')b.email=b.email.trim().toLowerCase();
   if(route==='/api/auth/sign-in/social'&&b.provider!=='google')throw fail(403,'Bu girişə icazə verilmir.');
   if(['sign-in/social','sign-up/email'].some(p=>route.endsWith(p))){b.callbackURL=authReturn(origin,b.callbackURL);b.errorCallbackURL=origin+'/hesab?next='+encodeURIComponent(b.callbackURL.slice(origin.length))+(b.callbackURL===origin+'/sebet'?'&from=cart':'');}
   if(route==='/api/auth/request-password-reset')b.redirectTo=origin+'/hesab?mode=new-password';
   const raw=Buffer.from(JSON.stringify(b)),replacement=Readable.from([raw]);replacement.socket=req.socket;replacement.httpVersionMajor=req.httpVersionMajor;replacement.method=req.method;replacement.url=req.url;replacement.headers={...req.headers,'content-length':String(raw.length)};await toNodeHandler(auth)(replacement,res);
  }else await toNodeHandler(auth)(req,res);
  if(['/api/auth/sign-up/email','/api/auth/callback/google','/api/auth/sign-out'].includes(route))void pool.query("select pg_notify('mirpanel_community_live','{}')").catch(()=>{});return true;
 }
 // Public shells contain no account data. Authenticate the data API, not the HTML shell.
 if(route==='/api/community/group-availability'&&req.method==='GET'){json(res,200,{open:await publicGroupOpen(pool)});return true;}
 if(route==='/api/community/recent-purchases'&&req.method==='GET'){
  res.setHeader('Cache-Control','no-store');
  json(res,200,{purchases:await storefrontPurchases(pool,catalog)});return true;
 }
 const groupOpen=['/qrup','/api/community/state','/api/community/messages','/api/community/events','/api/community/tag-message','/api/community/reports','/api/community/notifications'].includes(route)?await publicGroupOpen(pool):false;
 if(!groupOpen&&route==='/qrup'&&req.method==='GET'){
  html(res,`<!doctype html><html lang="az"><script src="/request-recovery.js?v=bounded-1"></script><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><title>${GROUP_CLOSED} · MirPanel</title><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/site-header.css"><body class="community-page">${fs.readFileSync(path.resolve(dir,'../../customer-header.html'),'utf8')}<main id="communityApp" class="community-shell"><section class="community-panel" data-public-group-closed><h1>${GROUP_CLOSED}</h1><p>Sualınız və sifarişinizlə bağlı şəxsi dəstəyə yaza bilərsiniz.</p><a class="button primary" href="/elaqe">Şəxsi dəstəyə yaz</a><p><a href="/">Ana səhifə</a></p></section></main><script src="/site-header.js?v=v3a-efab4782db7cb3fd" defer></script></body></html>`);return true;
 }
 if(['/api/community/messages','/api/community/events','/api/community/tag-message','/api/community/reports'].includes(route))await requirePublicGroup(pool);
 const publicShell=req.method==='GET'&&['/qrup','/hesab','/sebet','/balans','/odenis'].includes(route);
 const session=publicShell?null:await auth.api.getSession({headers:fromNodeHeaders(req.headers)}),user=session?.user||null;if(user)await requireAllowed(pool,user.id);
 const authMs=performance.now()-started-gateMs;
 res.setHeader('Server-Timing',`release;dur=${gateMs.toFixed(1)}, auth;dur=${authMs.toFixed(1)}`);
 const need=()=>{if(!user)throw fail(401,'Əvvəlcə daxil olun.');return user;};
 if(req.method==='GET'&&['/sebet','/balans','/odenis'].includes(route)){
  if(route==='/balans'&&u.searchParams.get('google-pay-preview')==='1'){html(res,googlePreviewHTML.replace('<main>','<main id="shopApp">'));return true;}
  const balance=route==='/balans',cart=route==='/sebet';
  const loading=balance?`<h1>Balansım</h1>
   <div class="shop-wallet-loading" role="status">Balans məlumatı yüklənir…</div>`:'';
  html(res,`<!doctype html><html lang="az"><script src="/request-recovery.js?v=bounded-1"></script><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>MirPanel · Səbət və balans</title><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/site-header.css">${cart?cartPageStyle:balance?'<link rel="stylesheet" href="/community-assets/shop.css?v=payment-gold-1">':'<link rel="stylesheet" href="/community-assets/shop.css?v=payment-gold-1">'}${balance?'<link rel="stylesheet" href="/customer-footer.css?v=route-recovery-1" data-shell-persistent data-customer-footer-style>':''}<body class="community-page${balance?' wallet-page-active':''}">${fs.readFileSync(path.resolve(dir,'../../customer-header.html'),'utf8')}${cart?cartPageContent+cartPageScript:`<main id="shopApp" class="shop-page${balance?' shop-wallet-page':''}">${loading}</main><script type="module" src="/community-assets/shop-ui.js?v=pf-1"></script>`}<script defer src="/page-navigation.js?v=pf-1" data-page-navigation-loader></script><script src="/site-header.js?v=v3a-efab4782db7cb3fd" defer></script></body></html>`);
  return true;
 }
 if(route==='/api/community/influencer-catalog'&&req.method==='GET'){json(res,200,await influencerCatalog(pool,u.searchParams.get('recipientId'),await catalog(),await inventory()));return true;}
 if(route==='/api/community/events'&&req.method==='GET'){runtime.live??=new CommunityLive(pool,repo,counts);await runtime.live.attach(req,res,session,u);return true;}
 if(route==='/owner-login'){res.writeHead(302,{Location:'/hesab?next='+encodeURIComponent(u.searchParams.get('next')==='/sifarislerim'?'/sifarislerim':'/profil'),'Cache-Control':'private,no-store'});res.end();return true;}
 if(['/qrup','/profil','/hesab'].includes(route)){
  if(route==='/profil'&&!user&&u.searchParams.get('customerView')!=='1'){res.writeHead(302,{Location:'/hesab?next='+encodeURIComponent(profileReturn(u.search)),'Cache-Control':'private,no-store'});res.end();return true;}
  if(route==='/profil'){
   html(res,`<!doctype html><html lang="az"><script src="/request-recovery.js?v=bounded-1"></script><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Profil · MirPanel</title><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/site-header.css"><link rel="stylesheet" href="${profileCSS}" data-shell-persistent><link rel="stylesheet" href="${designCSS}" data-account-design data-shell-persistent><link rel="stylesheet" href="/browser-orders.css?v=pf-1" data-shell-persistent><link rel="modulepreload" href="/community-assets/account-panel.js?v=pf-1"><link rel="modulepreload" href="/session-state.js?v=auth-recovery-20261107"><body class="community-page profile-screen">${fs.readFileSync(path.resolve(dir,'../../customer-header.html'),'utf8')}<main id="communityApp" class="community-shell" data-profile-entry>${profileShell(u.search)}</main><script type="module" src="/community-assets/profile-entry.js?v=pf-1"></script><script src="/site-header.js?v=v3a-efab4782db7cb3fd" defer></script></body></html>`);
   return true;
  }
  html(res,`<!doctype html><html lang="az" class="${route==='/qrup'?'community-chat-screen':''}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>MirPanel</title><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/community-assets/chat-layout.css?v=chat-compose-1"><link rel="stylesheet" href="/community-assets/auth-forms.css?v=email-confirmation-sheet-1"><link rel="stylesheet" href="/community-assets/tag-notifications.css?v=public-community-v1"><link rel="stylesheet" href="/site-header.css?v=public-community-v1"><body class="community-page">${fs.readFileSync(path.resolve(dir,'../../customer-header.html'),'utf8')}<main id="communityApp" class="community-shell"></main><script type="module" src="/community-assets/community.js?v=epoint-wallet-1"></script><script src="/site-header.js?v=v3a-efab4782db7cb3fd" defer></script></body></html>`);return true;
 }
 if(route.startsWith('/api/community/media/')&&req.method==='GET'){
  const file=route.slice('/api/community/media/'.length);if(!/^[a-f0-9-]{36}\.webp$/.test(file))throw fail(404,'Şəkil tapılmadı.');
  const row=(await pool.query('select m.bytes from profile_media m join community_profiles p on p.user_id=m.user_id where m.id=$1::uuid and ((m.kind=\'avatar\' and p.avatar_path=$2 and p.blocked=false) or (m.kind=\'cover\' and p.cover_path=$2 and m.user_id=$3))',[file.slice(0,-5),file,user?.id||null])).rows[0];if(!row)throw fail(404,'Şəkil tapılmadı.');res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff','Vary':'Cookie'});res.end(row.bytes);return true;
 }
 if(route==='/api/community/profile-avatar'&&req.method==='POST'){need();const value=await body(req);await repo.ensure(user);await saveProfileSticker(pool,user,value);json(res,200,await repo.profile(user));return true;}
 if(route==='/api/community/profile-media'&&req.method==='POST'){need();let size=0,chunks=[];for await(const c of req){size+=c.length;if(size>5242880)throw fail(413,'Şəkil maksimum 5 MB ola bilər.');chunks.push(c);}await repo.ensure(user);await uploadProfile(pool,user,u.searchParams.get('kind'),Buffer.concat(chunks));json(res,200,await repo.profile(user));return true;}
 const b=req.method==='POST'?await body(req):null;
 if(route==='/api/community/storefront-highlights'&&req.method==='GET'){
  res.setHeader('Cache-Control','private, no-store');
  json(res,200,await storefrontHighlights(pool,catalog,user?.id));return true;
 }
 if(route==='/api/community/purchase-privacy'&&['GET','POST'].includes(req.method)){
  const id=need().id;
  if(req.method==='POST'&&(typeof b?.anonymous!=='boolean'||req.headers.origin&&req.headers.origin!==origin))throw fail(400,'Seçim düzgün deyil.');
  res.setHeader('Cache-Control','private, no-store');
  json(res,200,await purchasePrivacy(pool,id,b?.anonymous));return true;
 }
 if(route==='/api/community/account-overview'&&req.method==='GET'){
  need();res.setHeader('Cache-Control','private, no-store');
  json(res,200,await overview(user));return true;
 }
 if(route==='/api/community/profile-cover'&&b){
  need();await repo.ensure(user);await saveCoverPreset(pool,user.id,b);json(res,200,await repo.profile(user));return true;
 }
 if(route==='/api/community/subscription-reminders'&&b){
  json(res,200,await saveReminderChoice(pool,need().id,b));return true;
 }
 if(route.startsWith('/api/community/profile-push/')){
  const action=route.slice('/api/community/profile-push/'.length);
  if(req.method!==(['config','check'].includes(action)?'GET':'POST'))throw fail(405,'Əməliyyata icazə yoxdur.');
  if(!runtime.orderPush)throw fail(503,'Bildiriş xidməti hazırda bağlıdır.');
  res.setHeader('Cache-Control','private, no-store');
  json(res,200,await runtime.orderPush.handle({user:need().id,session:session.session.id},action,b||{},Object.fromEntries(u.searchParams)));return true;
 }
 if(route==='/api/community/order-chat'&&req.method==='GET'){
  const page=Number(u.searchParams.get('page')||0);
  if(!Number.isSafeInteger(page)||page<0||page>500)throw fail(400,'Səhifə düzgün deyil.');
  res.setHeader('Cache-Control','private, no-store');
  json(res,200,{...await orderChatHistory(pool,need().id,{page,focus:u.searchParams.get('focus'),includeCancellations:true}),accountId:need().id});return true;
 }
 if(route==='/api/community/order-chat/shown'&&req.method==='POST'){
  if(req.headers.origin!==origin)throw fail(403,'Sorğu mənbəyinə icazə verilmir.');
  res.setHeader('Cache-Control','private, no-store');
  json(res,200,await claimOrderChatEvent(pool,need().id,b?.id));return true;
 }
 if(route==='/api/community/tokens'&&req.method==='GET'){need();json(res,200,await tokenWallet(pool,user.id,Object.fromEntries(u.searchParams)));return true;}
 if(route==='/api/community/token-gifts'&&req.method==='POST'){need();json(res,200,await sendTokenGift(repo,user,b));return true;}
 if(route==='/api/community/state'&&req.method==='GET'){
  const mode=u.searchParams.get('group'),groupRead=groupOpen&&(mode==='1'||mode==='messages');
  const lean=mode==='messages';
  const [profile,unreadTags,config,initial,count]=await Promise.all([
   user?repo.profile(user):null,user&&groupOpen?tagCount(pool,user.id):0,lean?null:repo.config(),
   groupRead?Promise.all([repo.messages(lean?{includeTiers:true}:undefined),group.settings()]):null,
   mode==='1'?counts(pool):null
  ]);
  res.setHeader('Server-Timing',`release;dur=${gateMs.toFixed(1)}, auth;dur=${authMs.toFixed(1)}, state;dur=${(performance.now()-started-gateMs-authMs).toFixed(1)}`);
  const {tiers,...messages}=initial?.[0]||{};
  json(res,200,{publicCommunity:true,groupClosed:!groupOpen,profile,unreadTags,unread:0,tiers:lean?tiers:config.tiers,googleEnabled:true,authFormPolicy,...(initial?{initialMessages:{...messages,settings:initial[1],restrictions:profile}}:{}),...(count?{counts:count}:{})});
 }
 else if(route==='/api/community/messages'&&req.method==='GET'){const [messages,settings,profile]=await Promise.all([repo.messages({before:u.searchParams.get('before'),after:u.searchParams.get('after'),known:u.searchParams.get('known')}),group.settings(),user?repo.profile(user):null]);json(res,200,{...messages,settings,restrictions:profile});}
 else if(route==='/api/community/messages'&&b){need();if(Object.keys(b).some(k=>!['body','clientId'].includes(k)))throw fail(400,'Yalnız mətn göndərmək olar.');const result=await repo.send(user,b.body,b.clientId);json(res,result.blocked?422:201,result);}
 else if(route==='/api/community/read'&&b)json(res,200,{ok:true});
 else if(route==='/api/community/counts'&&req.method==='GET')json(res,200,await counts(pool));
 else if(route==='/api/community/presence'&&b?.site===true){
  need();
  if(req.headers.origin&&req.headers.origin!==origin)throw fail(403,'Sorğu mənbəyinə icazə verilmir.');
  await pool.query(`insert into community_presence(user_id,session_id,tab_id) values($1,$2,$3)
    on conflict(session_id,tab_id) do update set last_seen=clock_timestamp()
    where community_presence.last_seen<clock_timestamp()-interval '1 minute'`,[user.id,session.session.id,SITE_PRESENCE_ID]);
  json(res,200,{ok:true});
 }
 else if(route==='/api/community/presence'&&b){need();if(!/^[a-f0-9-]{36}$/i.test(b.tabId||''))throw fail(400,'Səhifə identifikatoru düzgün deyil.');if(b.leave===true)await pool.query('delete from community_presence where user_id=$1 and session_id=$2 and tab_id=$3',[user.id,session.session.id,b.tabId]);else await pool.query('insert into community_presence(user_id,session_id,tab_id) values($1,$2,$3) on conflict(session_id,tab_id) do update set last_seen=clock_timestamp()',[user.id,session.session.id,b.tabId]);json(res,200,await counts(pool));}
 else if(route==='/api/community/notifications'&&req.method==='GET'){
  const id=need().id,empty={unread:0,items:[]};
  const [base,replacements,orders,subs,info]=await Promise.all([groupOpen?notifications(pool,id):empty,replacementNotices(pool,id),orderBellItems(pool,id).catch(()=>empty),subscriptionBellItems(pool,id).catch(()=>empty),infoBellItems(pool,id).catch(()=>empty)]);
  const created=Date.parse(session?.session?.createdAt),sessionId=session?.session?.id;
  const loginSound=typeof sessionId==='string'&&created<=Date.now()&&created>Date.now()-300000?createHash('sha256').update('notification-login:'+sessionId).digest('hex'):null;
  json(res,200,{loginSound,unread:base.unread+replacements.unread+orders.unread+subs.unread+info.unread,items:[...base.items,...replacements.items,...orders.items,...subs.items,...info.items].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,50)});
 }
 else if(route==='/api/community/notifications/read'&&b){const id=need().id,msg=typeof b.messageId==='string'?b.messageId:'';
  if(msg.startsWith('info:')){await readInfoBell(pool,id,msg);json(res,200,{ok:true});}
  else if(Array.isArray(b.orderMessageIds)||msg.startsWith('order:')||msg.startsWith('subscription:')){if(Array.isArray(b.orderMessageIds)||msg.startsWith('order:'))await readOrderBell(pool,id,b.orderMessageIds??msg);else await readSubscriptionBell(pool,id,msg);json(res,200,{ok:true});}
  else if(msg.startsWith('replacement:')){await markReplacementNotice(pool,id,msg);json(res,200,{ok:true,unread:(await replacementNotices(pool,id)).unread+await tagCount(pool,id)});}else json(res,200,await markTag(pool,id,b.messageId));}
 else if(route==='/api/community/tag-message'&&req.method==='GET')json(res,200,await tagMessage(repo,need().id,u.searchParams.get('messageId')));
 else if(route==='/api/community/moderate'&&b)json(res,200,await group.act(need(),b));
 else if(['/api/community/manage','/api/community/audit'].includes(route)&&req.method==='GET')json(res,200,await group.review(need(),{kind:u.searchParams.get('kind')||'audit',page:u.searchParams.get('page')||1}));
 else if(route==='/api/community/reports'&&b)json(res,200,await group.report(need(),b));
 else if(route==='/api/community/profile'&&b){need();await repo.ensure(user);await saveProfile(pool,user,b);json(res,200,await repo.profile(user));}
 else if(route==='/api/community/payment-history'&&req.method==='GET'){need();json(res,200,await paymentHistory(pool,user.id,u.searchParams));}
 else if(route==='/api/community/expenses'&&req.method==='GET'){need();json(res,200,await expenseReport(pool,user.id,catalog));}
 else if(route==='/api/community/account-panel'){need();if(!['GET','POST'].includes(req.method))throw fail(405,'İcazə verilmir.');json(res,200,await accountPanel(pool,user.id,catalog,b));}
 else if(route==='/api/community/profile-summary'&&req.method==='GET'){need();json(res,200,await customerOrderSummary(pool,user.id));}
 else throw fail(404,'Tapılmadı.');return true;
}
export async function counts(pool,{website=false}={}){return (await pool.query(`with members as (select id from "user" where id<>'mirpanel-system-bot-v1' and lower(split_part(email,'@',2)) !~ '(^|\\.)(test|invalid|localhost)$' and lower(split_part(email,'@',2)) not in ('example.com','example.net','example.org')) select (select count(*)::int from members) as members,(select count(distinct p.user_id)::int from community_presence p join members m on m.id=p.user_id join session s on s.id=p.session_id and s."userId"=p.user_id left join community_profiles u on u.user_id=p.user_id where ($1::boolean or p.tab_id<>$2::uuid) and p.last_seen>clock_timestamp()-case when $1 then interval '5 minutes' else interval '45 seconds' end and s."expiresAt">clock_timestamp() and (u.blocked is distinct from true or u.ban_until<=clock_timestamp())) as online`,[website,SITE_PRESENCE_ID])).rows[0];}
