const paths = new Set([
  '/app.js', '/payment-flow.js', '/order-confirmation.js', '/stock-display-fix.js',
  '/cms-site.js', '/page-navigation.js', '/catalog-card.js', '/catalog-card.css',
  '/customer-pricing.js'
]);
const fingerprint = /^[a-f0-9]{64}$/;
let releaseAssets;

async function digest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
}

const assetHeaders = {'Cache-Control':'no-store', 'Cloudflare-CDN-Cache-Control':'no-store'};
export async function homeVersionedAsset(url, request, readAsset) {
  if (request.method!=='GET' || !paths.has(url.pathname) || !url.searchParams.has('asset')) return null;
  const expected = url.searchParams.get('asset');
  if (!fingerprint.test(expected)) return new Response(null,{status:404,headers:assetHeaders});
  const response = await readAsset(url.pathname);
  if (!response.ok) return new Response(null,{status:404,headers:assetHeaders});
  const bytes = await response.arrayBuffer();
  if (await digest(bytes) !== expected) {
    const current=new URL(url);
    current.searchParams.delete('asset');
    return new Response(null,{status:307,headers:{...assetHeaders,Location:current.pathname+current.search}});
  }
  const headers = new Headers(response.headers);
  headers.delete('Content-Encoding');
  headers.delete('Content-Length');
  headers.set('Cache-Control','public, max-age=31536000, immutable');
  headers.set('Cloudflare-CDN-Cache-Control','public, max-age=31536000, immutable');
  return new Response(bytes,{headers});
}

export async function versionHomeAssets(html, origin, readAsset) {
  // Pages serves this function and its static assets from the same deployment.
  releaseAssets ??= Promise.all([...paths].map(async path => {
    try {
      const response = await readAsset(new Request(new URL(path, origin)));
      if (!response.ok || !/javascript|text\/css/i.test(response.headers.get('Content-Type') || '')) return [path,null];
      return [path,await digest(await response.arrayBuffer())];
    } catch {
      return [path,null];
    }
  })).then(entries => {
    if (entries.some(([,hash])=>!hash)) releaseAssets=undefined;
    return new Map(entries);
  });
  const assets=await releaseAssets;
  return html.replace(/((?:src|href)=["'])(\/?[a-z.-]+)(\?[^"']*)?(["'])/g,
    (tag,start,path,query,end)=>{
      const pathname=path.startsWith('/')?path:'/'+path;
      const hash=assets.get(pathname);
      return hash?start+pathname+(query?query+'&amp;':'?')+'asset='+hash+end:tag;
    });
}
