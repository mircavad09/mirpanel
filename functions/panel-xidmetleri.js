export async function onRequest({request,env}){
 const u=new URL(request.url),[page,header]=await Promise.all([env.ASSETS.fetch(new Request(new URL('/panel-services',u))),env.ASSETS.fetch(new Request(new URL('/customer-header',u)))]);
 if(!page.ok||!header.ok)return new Response('Bölmə müvəqqəti açıla bilmir.',{status:503});
 const html=(await page.text()).replace('<div id="header"></div>','<div id="header">'+await header.text()+'</div>');
 return new Response(html,{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'}});
}
