import '/team-i18n.js?v=bulk-replacement-1';
import {mountSupportDesk,supportSummaryPolling} from '/community-assets/private-support-staff.js?v=bb-1';
import {mountSupportAI} from '/community-assets/support-ai-admin.js?v=human-support-1';
if(!window.mirpanelPrivateSupportAdmin){window.mirpanelPrivateSupportAdmin=true;
 let viewCsrf='',sendCsrf='';
 const api=async(action,body,query='',{signal,keepalive=false}={})=>{const c=new AbortController(),timer=setTimeout(()=>c.abort(),action==='assist'?75000:action==='upload'?60000:12000);try{
  const options={credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([c.signal,signal]):c.signal,keepalive};if(body){
   let token=action==='view'?viewCsrf:keepalive&&action==='send'?sendCsrf:'';
   if(!token){const r=await fetch('/api/session',options);if(!r.ok)throw Object.assign(Error('Admin sessiyası bitib.'),{status:r.status});token=(await r.json()).csrfToken;if(action==='view'){viewCsrf=token;sendCsrf=token;}if(action==='send')sendCsrf=token;}
   Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':token},body:JSON.stringify(body)});
  }
  const r=await fetch((action.startsWith('wallet/')?'/api/admin/community/':'/api/admin/community/support/')+action+query,options),d=await r.json();if(!r.ok){if(r.status===401||r.status===403)sendCsrf='';throw Object.assign(Error(d.error||'Dəstək yüklənmədi.'),{status:r.status});}return d;
 }finally{clearTimeout(timer);}};
 const css=document.createElement('link');css.rel='stylesheet';css.href='/community-assets/private-support.css?v=support-q-1';css.dataset.privateSupport='';document.head.append(css);
 const bar=document.createElement('aside'),link=document.createElement('a');link.href='/admin.html#canli-destek';bar.hidden=true;(document.querySelector('.topbar')||document.body).append(bar);supportSummaryPolling({api,container:bar,link,onProblem:event=>{open();void desk?.openNewReport(event).catch(()=>{});},onThread:id=>{document.querySelector('[data-view="liveSupport"]')?.click();open();requestAnimationFrame(()=>void desk?.openThread(id).catch(()=>{}));}});
 const root=document.getElementById('liveSupportView');let desk;const open=()=>{if(!root)return;desk??=mountSupportDesk(root,{api,admin:true,mediaBase:'/api/admin/community/support/',mutateWallet:window.MirpanelTeam?undefined:(kind,input)=>api('wallet/'+kind,input)});void desk?.refresh().catch(()=>{});};window.addEventListener('admin-community-view',e=>{if(e.detail==='liveSupport')open();});if(['#liveSupport','#canli-destek'].includes(location.hash))open();
 window.addEventListener('mirpanel:problem-account-draft',({detail})=>{document.querySelector('[data-view="liveSupport"]')?.click();open();void desk?.openThread(detail.threadId,detail.text).catch(()=>{});});
 window.addEventListener('mirpanel:team-problem-draft',async event=>{
  const {threadId,text}=event.detail||{};
  if(window.MirpanelTeam?.role==='seller'||!/^[a-f0-9-]{36}$/i.test(threadId||'')||typeof text!=='string')return;
  document.querySelector('[data-view="liveSupport"]')?.click();open();
  try{await desk?.openThread(threadId);}catch{return;}
  const draft=root?.querySelector('.ps-compose textarea');
  if(!draft||draft.dataset.threadId!==threadId)return;
  draft.value=[draft.value,text].filter(Boolean).join('\n\n').slice(0,draft.maxLength);
  draft.dispatchEvent(new Event('input',{bubbles:true}));draft.focus();
 });
 const cards=document.createElement('link');cards.rel='stylesheet';cards.href='/community-assets/order-chat-cards.css?v=bb-1';cards.dataset.orderChatStyle='';document.head.append(cards);
 const aiRoot=document.getElementById('supportAIView');
 const openAI=()=>{if(aiRoot&&!window.MirpanelTeam&&!aiRoot.childElementCount)mountSupportAI(aiRoot,api);};
 window.addEventListener('admin-community-view',e=>{if(e.detail==='supportAI')openAI();});
 if(location.hash==='#mirpanel-ai')openAI();
}
