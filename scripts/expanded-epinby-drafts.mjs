import {epinbyProduct} from '../epinby-product.mjs';
// Category IDs are taken from the authenticated 2026-11-30 account catalogue,
// never inferred from a similarly named SKU. Existing entries are append-only.
export const definitions=[
 ['pubg_mobile','PUBG Mobile',[[4,32],[4,3],[3,2]],'Uyğun PUBG Mobile hesabı; paketdə kod/yükləmə növünü yoxlayın.'],
 ['free_fire','Free Fire',[[5,20],[5,21],[5,23]],'CIS, Europe və MENA ayrı regionlardır; hesab regionu seçilmiş paketlə eyni olmalıdır.'],
 ['mobile_legends','Mobile Legends',[[6,11]],'Global: ID və BR uyğun deyil. 78+8, 156+16, 234+23, 625+81, 1860+335, 3099+589, 4649+883, 7740+1548 və Weekly MY/SG/PH/ID/RU üçün uyğun deyil. İlk alış bonusu hesabın limitindən asılıdır; bonus zəmanəti verilmir.'],
 ['stumble_guys','Stumble Guys',[[143,342]],'Player ID; mobil/PC/konsol uyğunluğu təchizatçıdan dəqiqləşdirilməlidir.','Platforma uyğunluğu açıq qalır.'],
 ['arena_breakout_infinite','Arena Breakout Infinite — PC',[[13,34]],'Yalnız Arena Breakout Infinite PC; mobil versiya deyil. Player ID.'],
 ['arena_breakout','Arena Breakout — Mobile',[[14,33]],'Yalnız Arena Breakout mobil; Infinite PC deyil. User ID / Player ID.'],
 ['age_of_empires_mobile','Age of Empires Mobile',[],'Paket uyğunluğu təsdiqlənməyib.','Epinby game=23/category=47 daxilində Apex Coins və GEMS qarışığı var; SKU təsdiqi tələb olunur.'],
 ['blood_strike','Blood Strike',[[28,52],[28,225]],'Global / MENA paketləri ayrıdır. Global kateqoriyası MENA hesabları üçün deyil.'],
 ['cod_garena','Call of Duty: Mobile Garena',[[58,242]],'Yalnız Garena Singapore / Malaysia. Global Activision versiyası deyil. Player ID.'],
 ['lords_mobile','Lords Mobile',[[167,387]],'Oyundakı Player ID-ni daxil edin; seçilən nominal və pass adını yoxlayın.'],
 ['kingshot','Kingshot',[[166,386]],'Oyundakı Player ID-ni daxil edin; Gold nominalını yoxlayın.'],
 ['xbox_turkey','Xbox balans kodu — Türkiyə',[[44,191]],'Türkiyə regionlu Microsoft/Xbox hesabı üçün balans kodu; Game Pass abunəliyi deyil.'],
 ['xbox_us','Xbox balans kodu — ABŞ',[[44,215]],'ABŞ regionlu Microsoft/Xbox hesabı üçün balans kodu; Game Pass abunəliyi deyil.'],
 ['roblox_global','Roblox — Global',[[7,42]],'Yalnız Epinby Roblox Global kodları; ABŞ kateqoriyası deyil. Kodun nominalını yoxlayın.'],
 ['itunes_turkey','App Store / iTunes — Türkiyə',[[9,31]],'Türkiyə regionlu Apple hesabı üçün kod. Başqa ölkənin hesabında aktivləşdirməyin.'],
 ['itunes_us','App Store / iTunes — ABŞ',[[9,14]],'ABŞ regionlu Apple hesabı üçün kod. Başqa ölkənin hesabında aktivləşdirməyin.'],
 ['unipin_us','UniPin — ABŞ',[[43,185]],'ABŞ regionlu UniPin hesabı üçün kod; ölkə və nominalı yoxlayın.'],
 ['unipin_turkey','UniPin — Türkiyə',[[43,190]],'Türkiyə regionlu UniPin hesabı üçün kod; ölkə və nominalı yoxlayın.'],
 ['unipin_india','UniPin — Hindistan',[[43,187]],'Hindistan regionlu UniPin hesabı üçün kod; ölkə və nominalı yoxlayın.'],
 ['valorant_turkey','Valorant — Türkiyə',[[12,29]],'Türkiyə regionlu Riot/Valorant hesabı üçün kod.'],
 ['valorant_us','Valorant — ABŞ',[[12,44]],'ABŞ regionlu Riot/Valorant hesabı üçün kod.'],
 ['valorant_ru','Valorant — Rusiya',[[12,167]],'Rusiya regionlu Riot/Valorant hesabı üçün kod.'],
 ['valorant_eu','Valorant — Avropa',[[12,159]],'Avropa regionlu Riot/Valorant hesabı üçün kod.'],
 ['discord_nitro','Discord Nitro',[[20,43]],'Nitro Basic və Nitro fərqlidir. 1 ay / 1 il paket adından götürülür. Kodla aktivləşdirmə; hesab şifrəsi tələb olunmur.','Mövcud Nitro və hesab regionuna aid aktivləşdirmə istisnaları təchizatçıda açıqlanmayıb; satışdan əvvəl təsdiq tələb olunur.']
];
export function expandedDrafts(existing,manifest){
 if(manifest.complete!==true)throw Error('Complete current supplier catalogue required');
 const products=structuredClone(existing),report=[],seen=new Set(products.flatMap(p=>(p.plans||[]).map(x=>Number(x.supplier?.productId))).filter(Boolean));
 for(const [id,title,groups,rules,blocker=''] of definitions){
  const candidates=manifest.packages.filter(c=>groups.some(([g,k])=>c.gameId===g&&c.categoryId===k));
  if(groups.length&&!candidates.length)throw Error('Missing supplier region '+id);
  const owners=products.filter(p=>p.id===id||p.plans?.some(x=>candidates.some(c=>Number(x.supplier?.productId)===c.id)));
  // Explicit product identity wins over split-out SKU owners. Global `seen`
  // below prevents a future refresh from copying Prime/Pass back into UC.
  const exact=products.find(p=>p.id===id);
  if(!exact&&owners.length>1)throw Error('Ambiguous existing product '+id);
  let product=exact||owners[0];const isNew=!product;
  const plans=[];
  for(const c of candidates){
   if(seen.has(c.id))continue;
   const supplier=epinbyProduct({provider:'epinby',productId:c.id,gameId:c.gameId,categoryId:c.categoryId,type:c.type,fields:c.fields},'epinby_'+c.id);
   if(!supplier||supplier.fields.some(f=>/password|şifrə/i.test(f.label)))throw Error('Unsupported supplier contract '+c.id);
   const kind=c.type==='VOUCHER'?'voucher':'topup';
   const label=c.name+' · '+c.category+' · '+(c.type==='VOUCHER'?'Kod':'ID-yə yükləmə');
   const information=rules+' '+(blocker?blocker+' ':'')+'Təchizatçı kateqoriyası: '+c.category+'. Ödəniş təsdiqlənmədən icra edilmir. Təhvil təchizatçının nəticəsindən asılıdır; anında təhvil və əlavə zəmanət vəd edilmir.';
   plans.push({id:'epinby_'+c.id,pricingId:'epinby-draft-'+c.id,label,price:'',active:false,packageKind:kind,stockVisibility:'hide',supplier,formFields:supplier.fields,orderGuide:{information,tracks:{}}});seen.add(c.id);
  }
  if(!product){
   const first=candidates[0],game=manifest.games.find(g=>g.id===first?.gameId),image=game?.image||'';
   product={id,_stableId:id,title,order:Math.max(0,...products.map(p=>Number(p.order)||0))+1,category:'games',active:false,epinbyGroup:true,bestSeller:false,soldOut:false,stock:null,stockEnabled:false,currency:'₼',image,imageAlt:title,banner:{enabled:false,desktopImage:image,mobileImage:image,alt:title},desc:rules,longDescription:rules,usageRules:rules,note:'Qaralama: satış qiyməti təyin edilməyib. '+blocker,deliveryText:'',availabilityText:'',orderFlow:first?.type==='TOPUP'?'form_confirm_whatsapp':'confirm_then_whatsapp',formFields:[],confirmationModal:{enabled:true,title:'Məhsul və regionu yoxlayın',description:rules,confirmText:'Oxudum və təsdiqləyirəm',cancelText:'Geri',footerText:'',helpLink:{enabled:false,label:'',url:''}},orderGuide:{information:rules+' '+blocker,tracks:{}},seoSlug:id.replaceAll('_','-'),seoIndex:false,includeInSitemap:false,plans:[]};products.push(product);
  }
  product.plans=[...(product.plans||[]),...plans];
  report.push({id:product.id,title,newProduct:isNew,added:plans.length,categories:groups,blocker,price:'',active:false});
 }
 return {products,report};
}
