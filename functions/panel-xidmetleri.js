export async function onRequest({request,env}){const u=new URL(request.url);return env.ASSETS.fetch(new Request(new URL('/panel-services.html'+u.search,u),request));}
