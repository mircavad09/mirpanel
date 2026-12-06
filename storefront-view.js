(()=>{
 'use strict';
 if(window.MirpanelStorefrontView)return;
 const marker='#customer-view=',key='mirpanel.storefront-view.v1',endpoint='/api/community/storefront-view';
 const entry=location.hash.startsWith(marker);
 let saved;
 try{saved=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
 if(!entry&&!saved)return;

 const nativeFetch=window.fetch.bind(window);
 const path=location.pathname;
 const expired=()=>Response.json({error:'Müştəri sessiyası bitib. Admin panelindən yenidən açın.',code:'CUSTOMER_VIEW_EXPIRED'},{status:403});
 const denied=()=>Response.json({error:'Bu əməliyyat müştəri görünüşündə bağlıdır.'},{status:403});
 const publicReads=new Set(['/api/payments/inventory','/api/payments/methods','/api/payments/shop/terms','/api/payments/storefront','/api/community/group-availability']);
 const financial=new Set(['/api/payments/shop/checkout','/api/payments/shop/epoint','/api/payments/epoint/start']);
 const pair=/^([a-f0-9-]{36})\.([a-f0-9]{64})$/;
 let active;

 function call(context,fields,signal){
  return nativeFetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({id:context.id,key:context.key,...fields}),signal});
 }
 if(entry){
  const match=pair.exec(location.hash.slice(marker.length));
  history.replaceState(history.state,'',path+location.search);
  saved={id:match?.[1],pending:true};
  sessionStorage.setItem(key,JSON.stringify(saved));
  active=match?call({id:match[1],key:match[2]},{action:'exchange'},AbortSignal.timeout(12000))
   .then(async response=>{
    if(!response.ok)return null;
    const server=await response.json();
    if(!['preview','manage'].includes(server.mode)||!Number.isSafeInteger(server.expiresAt)||!/^[a-f0-9]{64}$/.test(server.key))return null;
    const state={...server,id:match[1]};
    sessionStorage.setItem(key,JSON.stringify(state));
    return state;
   }).catch(()=>null):Promise.resolve(null);
 }else active=Promise.resolve(saved.pending?null:saved);

 const prefix='mirpanel.storefront-tab.'+saved.id+'.';
 const storage={
  getItem:name=>sessionStorage.getItem(prefix+name),
  setItem:(name,value)=>sessionStorage.setItem(prefix+name,value),
  removeItem:name=>sessionStorage.removeItem(prefix+name)
 };
 window.MirpanelStorefrontView={storage};
 const next=new URLSearchParams(location.search).get('next');
 if(path==='/hesab'&&next&&/^\/profil(?:\?|$)/.test(next)){
  const profile=new URL(next,location.origin);
  profile.searchParams.set('customerView','1');
  location.replace(profile.href);
 }
 window.fetch=async(input,options)=>{
  const req=new Request(input,options),url=new URL(req.url);
  const {pathname:name}=url;
  if(url.origin!==location.origin)return nativeFetch(input,{...options,credentials:'omit'});
  if(req.method==='GET'&&name==='/profil'){
   url.searchParams.set('customerView','1');
   return nativeFetch(new Request(url.href,req),{credentials:'omit'});
  }
  if(!/^\/api\//.test(name))return req.method==='GET'||req.method==='HEAD'?nativeFetch(req,{credentials:'omit'}):denied();
  if(req.method==='GET'&&(publicReads.has(name)||name==='/api/payments/epoint/status'&&!url.searchParams.has('ref')))return nativeFetch(req,{credentials:'omit'});
  if(!['GET','POST'].includes(req.method))return denied();

  const context=await active;
  if(!context||Date.now()>=context.expiresAt)return expired();
  if(name==='/api/auth/sign-out'){
   const result=await call(context,{action:'end'},req.signal);
   if(result.ok){sessionStorage.setItem(key,JSON.stringify({id:context.id,pending:true}));active=Promise.resolve(null);}
   return result;
  }
  if(!/^\/api\/(community|payments)\//.test(name))return denied();
  let data;
  if(req.method==='POST'){
   if(!/^application\/json\b/i.test(req.headers.get('Content-Type')||''))return denied();
   try{data=await req.json();}catch{return denied();}
  }
  if(context.mode==='manage'&&data&&financial.has(name)){
   const prepare=await call(context,{path:'/api/manage/prepare',data:{path:name,data}},req.signal);
   if(!prepare.ok)return prepare;
   const view=await prepare.json();
   if(!req.signal.aborted&&view.confirmationId&&Number.isSafeInteger(view.cents)){
    const amount=(view.cents/100).toFixed(2).replace('.',',');
    const items=(view.items||[]).map(line=>line.title+' · '+line.plan+' × '+line.quantity).join('\n');
    if(!window.confirm('REAL ƏMƏLİYYAT\n'+view.customer+'\n'+items+'\nMəbləğ '+amount+' ₼'))return Response.json({error:'Əməliyyat təsdiqlənmədi.'},{status:409});
    data={...data,managementConfirmation:view.confirmationId};
   }else return denied();
  }
  return call(context,{path:name+url.search,data},req.signal);
 };

 document.addEventListener('click',event=>{
  const anchor=event.target.closest?.('a[href]');
  if(!anchor)return;
  const url=new URL(anchor.href,location.href);
  if(url.origin===location.origin&&url.pathname.startsWith('/api/'))event.preventDefault();
 },true);
 document.addEventListener('submit',event=>event.preventDefault(),true);
})();
