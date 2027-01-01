// Supplier labels are retained unchanged. Only the owner can approve a sale.
export const platforms=['TikTok','Instagram','Facebook','YouTube','Telegram','Twitter','WhatsApp','Twitch','Kick','LinkedIn','Google Maps','Digər'];
export const platformLabel=name=>name==='Twitter'?'X (Twitter)':name;
export function resolvePlatform(platform,category){
 if(/^(x|twitter|x \(twitter\))$/i.test(platform))return 'Twitter';
 const key=platforms.find(p=>p.toLowerCase()===platform.toLowerCase());
 if(platform&&platform!=='Digər')return key||platform;
 return platforms.slice(0,-1).find(p=>category.toLowerCase().includes(p.toLowerCase()))||(/\bX\b/.test(category)?'Twitter':'Digər');
}
const types=[
 [/\bstor(?:y|ies)\s+views?\b/i,'hekayə baxışları','Hekayə baxışları'],
 [/\blive\s*(?:streams?|videos?|broadcasts?)?\b/i,'canlı yayım','Canlı yayım'],
 [/\bprofile\s+(?:visits?|views?)\b/i,'profil ziyarətləri','Profil ziyarətləri'],
 [/\bfollowers?\b/i,'izləyiciləri','İzləyicilər'],
 [/\bsubscribers?\b/i,'abunəçiləri','Abunəçilər'],
 [/\bcomments?\b/i,'şərhləri','Şərhlər'],
 [/\blikes?\b/i,'bəyənmələri','Bəyənmələr'],
 [/\b(?:video\s+)?views?\b/i,'video baxışları','Baxışlar'],
 [/\bshares?\b/i,'paylaşımları','Paylaşımlar'],
 [/\b(?:saves?|bookmarks?|favorites?)\b/i,'yadda saxlamaları','Yadda saxlamalar'],
 [/\bmembers?\b/i,'üzvləri','Üzvlər'],
 [/\breactions?\b/i,'reaksiyaları','Reaksiyalar'],
 [/\b(?:audit|analysis|analytics)\b/i,'təhlili','Təhlil'],
 [/\breviews?\b/i,'rəyləri','Rəylər']
];
const features=[
 [/\bvideo views?\b/i,'Video baxışları'],
 [/\bno refill\b/i,'Bərpasız'],
 [/\b(\d+)\s*days?\s+(?:of )?refill\b/i,'$1 gün bərpa'],
 [/\brecommended\b/i,'Tövsiyə olunan'],
 [/\bcheapest(?: in the market)?\b/i,'Ekonom'],
 [/\b(?:fast(?: speed)?|high speed)\b/i,'Sürətli'],
 [/\binstant(?: start)?\b/i,'Dərhal başlayır'],
 [/\bhigh quality\b/i,'Yüksək keyfiyyət'],
 [/\bglobal\b/i,'Dünya üzrə'],
 [/\bworldwide\b/i,'Dünya üzrə'],
 [/\btargeted\b/i,'Hədəflənmiş'],
 [/\brandom\b/i,'Təsadüfi'],
 [/\borganic\b/i,'Orqanik'],
 [/\bvideo\b/i,'Video'],
 [/\bprofile\b/i,'Profil'],
 [/\bcontent\b/i,'Məzmun'],
 [/\breports?\b/i,'Hesabat'],
 [/\b(\d+)\s*days?\b/i,'$1 gün']
];
const clean=v=>String(v||'').normalize('NFKC').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu,' ').replace(/\b(?:new|updated?|best working|provider|special offer)\b/gi,' ').replace(/[\[\](){}|•·✅]+/g,' ').replace(/\s+/g,' ').trim();
function withoutBrand(text,platform){
 const labels=platform==='Twitter'?['Twitter','X']:platforms.includes(platform)?[platform]:[];
 for(const label of labels)text=text.replace(new RegExp('\\b'+label+'\\b','gi'),' ');
 return text.trim();
}
export function categoryLabel(platform,raw){
 const text=clean(raw),type=types.find(([pattern])=>pattern.test(text));
 if(type)return platformLabel(platform)+' '+type[1];
 if(/[əğıöüşç]/i.test(text)||text==='SEO')return text;
 return platformLabel(platform)+' · Digər';
}
export function translateName(raw,platform){
 let text=withoutBrand(clean(raw),platform);
 const parts=[];
 for(const [pattern,label] of [...features,...types.map(([p,,l])=>[p,l])]){
  text=text.replace(new RegExp(pattern.source,'gi'),(...args)=>{
   const translated=label.replace('$1',args[1]);if(!parts.includes(translated))parts.push(translated);
   return ' ';
  });
 }
 const unknown=text.replace(/[\s|:–—,-]+/g,'').length>0;
 const brand=platform==='Digər'?'':platformLabel(platform);
 const title=parts.length?[brand,parts.join(' · ')].filter(Boolean).join(' '):'';
 return {title,needsEdit:unknown||!title};
}
export function searchAlias(term){
 const words={izləyici:'follow',bəyənmə:'like',baxış:'view',şərh:'comment',paylaşım:'share','yadda saxla':'save',abunəçi:'subscriber',canlı:'live',hekayə:'story',ziyarət:'visit',tövsiyə:'recommended',ekonom:'cheapest',sürətli:'fast',dərhal:'instant',keyfiyyət:'quality',bərpasız:'no refill',bərpa:'refill',dünya:'global',təhlil:'audit'};
 const q=term.toLocaleLowerCase('az');
 for(const [key,value] of Object.entries(words)){
  const at=q.indexOf(key);
  if(at>=0)return q.slice(0,at)+value;
 }
 return term;
}
export function labels(s){
 const p=s.provider.presentation||{};
 const platform=resolvePlatform(s.platform,s.category);
 const category=p.customCategory?s.category:categoryLabel(platform,s.category);
 const automatic=translateName(s.provider.name,platform);
 const manual=p.publicTitle||(!p.autoTitle&&s.reviewed&&s.title!==s.provider.name?s.title:'');
 return {platform,category,title:manual||automatic.title||category,needsEdit:!manual&&automatic.needsEdit};
}
