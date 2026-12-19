import {supportDate,supportMoney,epointEvidenceText,copyEpointRrn} from './support-orders.js?v=rrn-copy-1';

const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
export function supportProfilePanel(layout,api){
 const host=el('aside',null,'ps-profile-panel');host.hidden=true;
 host.setAttribute('aria-label','Müştəri profili');layout.append(host);
 let opened=false,epoch=0,current,restore;
 const close=({focus=true}={})=>{
  epoch++;opened=false;current=null;host.hidden=true;host.replaceChildren();layout.classList.remove('has-support-profile');
  if(focus&&restore?.isConnected)restore.focus({preventScroll:true});
 };
 const escape=e=>{if(e.key==='Escape'&&opened&&!document.querySelector('dialog[open]')){e.preventDefault();close();}};
 document.addEventListener('keydown',escape);
 const link=(text,id,manageBalance=false)=>{const a=el('a',text);a.href='/admin.html?'+new URLSearchParams({topupUser:id,...(manageBalance?{manageBalance:'1'}:{})})+'#communityUsers';a.target='_blank';a.rel='noopener';return a;};
 const cents=n=>n==null?'—':supportMoney(Number(n)/100);
 async function show(id,trigger){
  if(!id){close({focus:false});return;}
  if(opened&&id===current&&!trigger)return;
  if(trigger)restore=trigger;
  opened=true;current=id;const turn=++epoch;
  const head=el('header'),title=el('h3','Müştəri profili'),x=el('button','×');
  x.type='button';x.setAttribute('aria-label','Müştəri profilini bağla');x.onclick=()=>close();
  head.append(title,x);const body=el('div','Müştəri profili yüklənir…','ps-profile-body');
  body.setAttribute('aria-live','polite');host.replaceChildren(head,body);host.hidden=false;layout.classList.add('has-support-profile');if(trigger)x.focus({preventScroll:true});
  try{
   const p=await api('profile',null,'?'+new URLSearchParams({id}));if(turn!==epoch)return;
   const identity=el('section',null,'ps-profile-identity'),avatar=el('span',String(p.name||'M').trim().split(/\s+/).slice(0,2).map(s=>s[0]).join(''));
   if(/^\/(?:api\/admin\/community\/support\/avatar\?id=[a-f0-9-]{36}|community-assets\/avatar-[a-z]+\.webp)$/i.test(p.avatarUrl||'')){
    const img=el('img');img.src=p.avatarUrl;img.alt='';img.onerror=()=>img.remove();avatar.append(img);
   }
   const bio=el('div');bio.append(el('strong',p.name),el('small',p.memberNumber?'Üzv #'+p.memberNumber:'Üzv nömrəsi yoxdur'),
    el('small','Son aktivlik: '+supportDate(p.lastSeen)));identity.append(avatar,bio);
   const stats=el('dl',null,'ps-profile-stats'),facts=el('dl',null,'ps-profile-facts');
   const fact=(host,label,value)=>{const row=el('div');row.append(el('dt',label),el('dd',value));host.append(row);};
   for(const [k,v] of [['Balans',cents(p.balanceCents)],['Ümumi xərcləyib',cents(p.spentCents)],['Sifariş sayı',p.orderCount]])fact(stats,k,v);
   for(const [k,v] of [['E-poçt',p.email],['Telefon',p.phone],['Qeydiyyat tarixi',supportDate(p.registeredAt)],
    ['Xüsusi qiymət',p.specialPrices?.map(r=>r.product+' · '+cents(r.cents)).join(' / ')||'Təyin edilməyib'],
    ['Referal sayı',p.referralCount??'Hesablanmır']])if(v)fact(facts,k,v);
   const history=el('section'),orders=el('section'),foot=el('footer');history.append(el('h4','Balans tarixçəsi'));orders.append(el('h4','Sifarişlər'));
   const row=(title,detail,amount)=>{const x=el('div',null,'ps-profile-row');x.append(el('strong',title),el('small',detail));if(amount)x.append(el('span',amount));return x;};
   for(const h of p.history||[]){
    const entry=row(h.title,[h.method,h.orderCode?'№ '+h.orderCode:null,h.rrn?'RRN '+h.rrn:null,h.transaction?'Əməliyyat '+h.transaction:null,supportDate(h.at)].filter(Boolean).join(' · '),cents(h.cents));
    if(h.rrn)entry.append(copyEpointRrn(h.rrn));
    history.append(entry);
   }
   if(!p.history?.length)history.append(el('p','Balans əməliyyatı yoxdur.'));
   for(const o of p.orders||[]){
    const entry=row('№ '+o.code+' · '+o.title,(o.presentation?.label||'Vəziyyət məlum deyil')+' · '+supportDate(o.at)+(o.epointEvidence?' · '+epointEvidenceText(o.epointEvidence):''));
    if(o.epointEvidence?.rrn)entry.append(copyEpointRrn(o.epointEvidence.rrn));
    orders.append(entry);
   }
   if(!p.orders?.length)orders.append(el('p','Bu müştərinin hələ sifarişi yoxdur.'));
   foot.append(link('Balansı idarə et',p.id,true),link('Tam profil ↗',p.id));
   body.replaceChildren(identity,stats,facts,history,orders,foot);body.scrollTop=0;
  }catch(e){
   if(turn!==epoch)return;
   const retry=el('button','Yenidən cəhd et');retry.type='button';retry.onclick=()=>void show(id,retry);
   body.replaceChildren(el('p',e.status===403?'Bu profilə baxmaq icazəniz yoxdur.':'Müştəri profili yüklənmədi.'),retry);
  }
 }
 return {show,close,
  suspend(){if(!opened)return;epoch++;current=null;host.hidden=true;host.replaceChildren();layout.classList.remove('has-support-profile');},
  switchTo:id=>{if(opened)void show(id);},
  destroy(){close({focus:false});document.removeEventListener('keydown',escape);host.remove();}
 };
}
