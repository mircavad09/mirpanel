export async function onRequest(context){
 const u=new URL(context.request.url),page=await context.next(new Request(new URL('/panel-services.html',u))),header=await context.next(new Request(new URL('/customer-header.html',u)));
 if(!page.ok||!header.ok)return new Response('Bölmə müvəqqəti açıla bilmir.',{status:503});
 const html=(await page.text()).replace('<div id="header"></div>','<div id="header">'+await header.text()+'</div>');
 return new Response(html,{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'}});
}
