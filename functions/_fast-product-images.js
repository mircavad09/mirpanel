// Negotiated delivery variants: keep catalog URLs and source files unchanged.
const names=new Set([
 'adobe_express-1793128277159-ed1498a1.png',
 'adobecc-1792450954538-64c5979f.png',
 'canva-1792448677882-81e67e07.png',
 'capcut-1792446915889-2c0554fd.png',
 'captions-1792448708784-7d662bbc.png',
 'chatgpt_ortaq-1793127941676-a7cb0a6a.png',
 'chatgpt-1792447571091-e78cfb71.png',
 'claude_ai-1792448422631-a0521937.png',
 'duolingo-1792448623830-b79e0ac4.png',
 'elevenlabs_creator-1793128505997-2ea31cf7.png',
 'google_ai_ultra-1793128040365-716704a3.png',
 'google_ai-1792447643071-a8ab5d26.png',
 'grok_supergrok-1792448632619-5d302a16.png',
 'hbomax-1792448430771-91c8a1ec.png',
 'linkedin_career-1793128270752-744fc34c.png',
 'netflix_sexsi-1792448690453-b2c32429.png',
 'netflix_umumi-1792446909068-646ca735.png',
 'netflix-1792446904161-56cd3ef4.png',
 'notion_plus-1793128335750-5e44b2d1.png',
 'picsart_premium-1793128536130-84c3b402.png',
 'prime-1792446922093-1fb61bd1.png',
 'spotify-1792446476574-ac5a1948.png',
 'surfshark-1792448333121-dcfb98b1.png',
 'tiktok_jeton-1792448326473-7df012e5.png',
 'youtube_sexsi-1792448126347-307ca913.png',
 'youtube-1792448135653-d84f34dc.png',
 'zoom-1793128113656-08a17411.png',
 'adobecc-1796818885941-46068045.png',
 'capcut-1796817273870-083186ec.png',
 'chatgpt-1796818618395-213a674c.png',
 'chatgpt_ortaq-1796818625088-f0bb3e65.png',
 'claude_ai-1796818855645-de41b904.png',
 'discord_nitro-1796254064032-c2fec580.png',
 'epinby_3436-1794438474049-f9e16779.png',
 'free_fire-1795992271632-2e66b545.png',
 'gta6_ps5-1796157608396-28a51f50.png',
 'gta6_xbox-1796157617562-932ef837.png',
 'hbomax-1796817306722-e9842824.png',
 'itunes_turkey-1796243321453-bb473f37.png',
 'itunes_us-1796243325768-5c523a2f.png',
 'mobile_legends-1796336618321-9876e731.png',
 'netflix-1796817318758-5d213768.png',
 'netflix_umumi-1796818862792-32874cf9.png',
 'playstation-gbp.png',
 'playstation-tl.png',
 'playstation-usd.png',
 'prime-1796817265412-0ec2900c.png',
 'pubg_mobile-1796166913695-287ba1b4.png',
 'pubg_mobile_elite_pass-1796166905145-d6be9fc2.png',
 'pubg_mobile_prime-1796166895953-409199f5.png',
 'roblox_global-1796327107300-9657b098.png',
 'spotify-1796818597320-8b3d8e90.png',
 'surfshark-1796818899891-49adec98.png',
 'telegram_premium-1796306152920-cda7fe43.png',
 'valorant_eu-1796305427447-23250c10.png',
 'valorant_ru-1796305671370-827a132e.png',
 'valorant_turkey-1796305651720-b63ac93b.png',
 'valorant_us-1796305663652-b50af18c.png',
 'xbox_turkey-1796033024475-e75c94cc.png',
 'xbox_us-1796033033981-d1f0601c.png',
 'youtube-1796818642585-24326914.png',
 'youtube_sexsi-1796818650215-c64ddab6.png',
 'zoom-1796817248213-89c269e6.png'
]);
export async function fastProductImage(context,url){
 const prefix='/uploads/products/';
 if(!url.pathname.startsWith(prefix)||!names.has(url.pathname.slice(prefix.length)))return null;
 const {request}=context;
 if(!['GET','HEAD'].includes(request.method)||request.headers.has('Range'))return null;
 const acceptsWebp=(request.headers.get('Accept')||'').split(',').some(part=>{
  const [type,...params]=part.trim().toLowerCase().split(';');return type.trim()==='image/webp'&&!params.some(p=>/^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(p));
 });
 let response;
 if(acceptsWebp){
  const variant=new URL(url);variant.pathname=variant.pathname.replace(/\.png$/,'.perf.webp');
  response=await context.next(new Request(variant,request));
  if(![200,304].includes(response.status))response=null;
 }
 response??=await context.next();
 const headers=new Headers(response.headers);headers.append('Vary','Accept');
 return new Response(response.body,{status:response.status,headers});
}
