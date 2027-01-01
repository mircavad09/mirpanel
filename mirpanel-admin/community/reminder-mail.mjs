// "Your subscription ends tomorrow": one letter for ordinary subscriptions and for Netflix rooms.
import {azDay,azDayIn} from '../team/spotify-wait-text.mjs';
import {mailPage} from './mail-page.mjs';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=x=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x||'');
// Mail programs do not all open webp: such a picture is replaced by the PNG of the same product, or left out.
const spare=new Set(['adobe','canva','capcut','captions','chatgpt','claude','duolingo','google-ai-ultra','google-ai','grok','netflix','prime','spotify','surfshark','tiktok','youtube','zoom']);
export function mailPicture(src,productId,origin){
 try{
  const url=new URL(String(src||''),origin+'/');
  if(src&&url.origin===new URL(origin).origin&&url.protocol==='https:'&&/\.(?:png|jpe?g|gif)$/i.test(url.pathname))return url.href;
 }catch{/* the spare picture below */}
 const name=String(productId||'').replaceAll('_','-');
 return spare.has(name)&&origin.startsWith('https:')?new URL('/assets/'+name+'.png',origin).href:null;
}
export const renewLink=(id,origin)=>new URL('/profil?tab=abuneliklerim'+(uuid(id)?'&renewSource='+encodeURIComponent(id):''),origin).href;
// `other`: another delivered order of the same customer and product that still runs, or null.
export function endsTomorrowMail({email,name,title,plan,productId,image,orderCode,boughtOn,expiresOn,id,other=null,key},origin){
 const heading=title+' abunəliyiniz sabah bitir',greeting=name?'Salam, '+name+'!':'Salam!',about='Bu xatırlatma № '+orderCode+' sifarişinizə aiddir.';
 const facts=[['Sifariş','№ '+orderCode],...(boughtOn?[['Alınıb',azDay(boughtOn)]]:[]),['Bitir',azDay(expiresOn)]],ask='Davam etmək istəyirsinizsə, bu sifarişi yeniləyin.';
 const rest=other?['Digər '+title+' sifarişiniz aktivdir','№ '+other.orderCode+(other.boughtOn?' · '+azDayIn(other.boughtOn)+' alınıb':'')+' · '+azDayIn(other.expiresOn)+' bitir']:null;
 const url=renewLink(id,origin),picture=mailPicture(image,productId,origin);
 return {user:{email},subject:heading+' · Sifariş № '+orderCode,...(key?{idempotencyKey:key}:{}),
  textBody:[heading,greeting+' '+about,[title,plan].filter(Boolean).join(' · '),facts.map(([k,v])=>k+': '+v).join('\n'),rest?.join('\n'),ask,'Yenilə: '+url,'MirPanel komandası'].filter(Boolean).join('\n\n'),
  htmlBody:mailPage(origin,`<h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;color:#15171a">${esc(heading)}</h1>
 <p style="margin:0 0 18px">${esc(greeting)}<br>${esc(about)}</p>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 14px"><tr>
 ${picture?`<td width="54" valign="middle" style="width:54px"><img src="${esc(picture)}" width="54" height="54" alt="" style="display:block;border:1px solid #e3e6ea;border-radius:12px"></td>`:''}
 <td valign="middle" style="${picture?'padding-left:12px;':''}overflow-wrap:anywhere"><strong style="font-size:17px;color:#15171a">${esc(title)}</strong>${plan?'<br><span style="color:#6b7280;font-size:14px">'+esc(plan)+'</span>':''}</td></tr></table>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 14px;border:1px solid #e3e6ea;border-radius:10px;background:#f8f9fa;border-collapse:separate">${facts.map(([k,v],i)=>{const line=i?'border-top:1px solid #e3e6ea;':'';return `<tr><td style="padding:9px 14px;${line}color:#6b7280;font-size:15px">${esc(k)}</td><td align="right" style="padding:9px 14px;${line}color:#15171a;font-size:15px;font-weight:bold">${esc(v)}</td></tr>`;}).join('')}</table>
 ${rest?`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;border-left:3px solid #2f9e68;border-radius:0 8px 8px 0;background:#f0f8f4"><tr>
 ${picture?`<td width="32" valign="middle" style="width:32px;padding:11px 0 11px 12px"><img src="${esc(picture)}" width="32" height="32" alt="" style="display:block;border:0;border-radius:8px"></td>`:''}
 <td style="padding:11px 12px"><strong style="color:#15171a;font-size:15px">${esc(rest[0])}</strong><br><span style="color:#3d4a43;font-size:14px">${esc(rest[1])}</span></td></tr></table>`:''}
 <p style="margin:0 0 18px">${esc(ask)}</p>`,{label:'Yenilə',url})};
}
export const reminderPush=({title,orderCode,boughtOn})=>({title:title+' sabah bitir',text:'Sifariş № '+orderCode+(boughtOn?' · '+azDayIn(boughtOn)+' alınıb':'')});
