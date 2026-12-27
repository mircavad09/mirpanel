const paths={
 x:'M5 5l14 14M19 5L5 19',profile:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21c0-4 4-6 8-6s8 2 8 6',
 alerts:'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7ZM10 20h4',security:'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
 camera:'M4 8h3l2-3h6l2 3h3v11H4zM15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',id:'M3 5h18v14H3zM7 15c0-3 5-3 5 0M11 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM15 10h3m-3 4h3',
 check:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm-4-9 3 3 5-5',exit:'M11 4H4v16h7m-1-8h11m-4-4 4 4-4 4',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'
};
export function settingsIcon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('teamSettingsIcon');
 path.setAttribute('d',paths[name]);svg.append(path);return svg;
}
const words={
 title:['Şəxsiyyət vəsiqəsi','ID card'],none:['Əlavə edilməyib','Not added'],private:['Yalnız sahib görür','Only the owner can see it'],
 front:['Vəsiqənin ön tərəfi','Front side of the ID'],clear:['Bütün künclər görünsün, yazılar aydın oxunsun.','All corners visible, text easy to read.'],
 choose:['Şəkil seç','Choose photo'],chosen:['Şəkil seçildi','Photo selected'],change:['Dəyişmək üçün şəklə toxunun.','Tap the photo to change it.'],
 agreement:['Məxfilik razılaşması','Confidentiality agreement'],noAgreement:['Hələ qəbul edilməyib','Not accepted yet'],readAccept:['Oxu və qəbul et','Read and accept'],
 end:['Axıra qədər oxuyun','Read to the end'],accept:['Qəbul edirəm','I accept'],accepted:['Qəbul edildi','Accepted'],read:['Oxu','Read'],close:['Bağla','Close'],
 submit:['Yoxlamaya göndər','Send for review'],pending:['Yoxlanılır','In review'],verified:['Təsdiqləndi','Verified'],rejected:['Yenidən göndərin','Send again'],
 unclear:['Şəkil aydın deyil','Photo is unclear'],name:['Ad uyğun gəlmir','Name does not match'],expired:['Vəsiqənin vaxtı bitib','ID has expired'],
 reminder:['Şəxsiyyət vəsiqənizi Tənzimləmələr bölməsindən göndərin.','Submit your ID card in Settings.'],
 IDENTITY_ORIGINAL:['Şəkil 30 MB-dan kiçik olmalıdır.','Choose a photo up to 30 MB.'],
 IDENTITY_SIZE:['Hazırlanan şəkil 8 MB-dan böyükdür. Başqa şəkil seçin.','The prepared photo is over 8 MB. Choose another photo.'],
 IDENTITY_FORMAT:['Yalnız düzgün JPG, PNG və WEBP şəkilləri qəbul edilir.','Choose a valid JPG, PNG or WEBP image.'],
 IDENTITY_DIMENSIONS:['Şəklin uzun tərəfi 2000 pikseli keçməməlidir.','The longest side must be at most 2000 pixels.'],
 IDENTITY_ACCEPT_FIRST:['Əvvəl məxfilik razılaşmasını qəbul edin.','Accept the confidentiality agreement first.'],
 IDENTITY_AGREEMENT_CHANGED:['Razılaşma yenilənib. Yenidən açın.','The agreement has changed. Open it again.'],
 IDENTITY_LOCKED:['Vəsiqənin vəziyyəti dəyişib. Tənzimləmələri yenidən açın.','The ID status has changed. Reopen Settings.'],
 IDENTITY_STALE:['Sənəd artıq dəyişib. Siyahını yeniləyin.','The document has changed. Refresh the list.'],
 IDENTITY_UNAVAILABLE:['Vəsiqə xidməti hazırda əlçatan deyil.','ID card service is temporarily unavailable.']
};
const lang=en=>key=>words[key]?.[Number(en)]??words.IDENTITY_UNAVAILABLE[Number(en)];
const n=(tag,text,css)=>{const node=document.createElement(tag);if(css)node.className=css;if(text)node.textContent=text;return node;};
const btn=(text,act,primary=false)=>{const b=n('button',text,'btn'+(primary?' primary':''));b.type='button';b.onclick=act;return b;};
const announce=()=>{const p=n('p',null,'teamIdentityError');p.setAttribute('role','status');return p;};
const date=(value,en)=>{
 if(!value)return '—';
 const part=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));
 const months=(en?'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec':'yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr').split(' ');
 return Number(part.day)+' '+months[Number(part.month)-1]+', '+part.hour+':'+part.minute;
};
const text=(adj,sub)=>{const box=n('div');box.append(n('strong',adj),n('small',sub));return box;};
const chip=(value,state)=>n('span',value,'teamIdentityState is-'+state);
const issue=code=>Object.assign(Error(code),{code});
const base='/api/team/identity';

function agreementDialog(record,{accepted,en,onAccept}){
 const l=lang(en),dialog=n('dialog',null,'teamSettingsPage teamAgreementDialog'),head=n('header',null,'teamSettingsHeader');
 const [title,...lines]=record.text.trimEnd().split('\n'),close=btn('',()=>dialog.close());
 close.setAttribute('aria-label',l('close'));close.append(settingsIcon('x'));
 head.append(n('h2',title),close);
 const scroll=n('div',null,'teamAgreementScroll');scroll.tabIndex=0;scroll.setAttribute('aria-label',title);
 let list;
 for(const line of lines){
  if(line.startsWith('- ')){if(!list){list=n('ul');scroll.append(list);}list.append(n('li',line.slice(2)));continue;}
  list=null;
  if(line.startsWith('# '))scroll.append(n('h3',line.slice(2)));
  else if(line.startsWith('! '))scroll.append(n('p',line.slice(2),'teamAgreementWarning'));
  else scroll.append(n('p',line));
 }
 const foot=n('footer'),hint=n('small',accepted?'':l('end'));
 let busy=false;
 const confirm=btn(l(accepted?'close':'accept'),async()=>{
  if(accepted){dialog.close();return;}
  if(busy||confirm.disabled)return;
  busy=true;confirm.disabled=true;
  try{await onAccept(record);dialog.close();}catch(e){hint.textContent=l(e.code);}finally{busy=false;update();}
 },!accepted);
 const update=()=>{confirm.disabled=busy||(!accepted&&scroll.scrollTop+scroll.clientHeight<scroll.scrollHeight-2);};
 confirm.disabled=!accepted;
 foot.append(hint,confirm);dialog.append(head,scroll,foot);
 document.body.append(dialog);dialog.showModal();scroll.focus({preventScroll:true});update();
 const resize=new ResizeObserver(update);resize.observe(scroll);
 scroll.addEventListener('scroll',update,{passive:true});
 dialog.addEventListener('close',()=>{resize.disconnect();dialog.remove();},{once:true});
 return ()=>{resize.disconnect();dialog.remove();};
}

async function normalize(file){
 if(file.size>30*1024*1024)throw issue('IDENTITY_ORIGINAL');
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const chars=(a,b)=>String.fromCharCode(...bytes.slice(a,b));
 if(!(chars(0,4)==='RIFF'&&chars(8,12)==='WEBP'||[137,80,78,71,13,10,26,10].every((x,i)=>x===bytes[i])||
  bytes[0]===255&&bytes[1]===216&&bytes[2]===255))throw issue('IDENTITY_FORMAT');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const scale=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight)),canvas=n('canvas');
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  canvas.getContext('2d',{alpha:false}).drawImage(img,0,0,canvas.width,canvas.height);
  let result;
  for(const quality of [.93,.85,.75,.6]){
   result=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
   if(!result||result.size<=8*1024*1024)break;
  }
  canvas.width=canvas.height=1;
  if(!result)throw issue('IDENTITY_FORMAT');
  if(result.size>8*1024*1024)throw issue('IDENTITY_SIZE');
  return result;
 }finally{URL.revokeObjectURL(url);}
}

export function mountIdentityCard(host,{api,en,onStatus}){
 const l=lang(en),error=announce();
 let state,blob,url,request,children,working=false,alive=true,selection=0;
 const revoke=()=>{if(url)URL.revokeObjectURL(url);url=null;blob=null;};
 const apply=data=>{state=data;draw();onStatus?.(data.document?.state==='verified',l('verified'));};
 function draw(){
  if(!alive||!host.isConnected)return;
  const {document:doc,agreement,agreementText,latest,uploadEnabled,reminded}=state,phase=doc?.state??'none';
  const editable=['none','rejected'].includes(phase)&&uploadEnabled;
  const header=n('div',null,'teamIdentityHeader');header.append(text(l('title'),l('private')),chip(l(phase),phase));
  const idInput=n('input');idInput.type='file';idInput.accept='image/jpeg,image/png,image/webp';idInput.hidden=true;
  const picture=editable?btn('',()=>idInput.click()):n('div');
  picture.classList.add('teamIdentityPhoto');
  if(url){const img=n('img');img.src=url;img.alt=l('chosen');picture.append(img);}
  else if(editable){picture.append(settingsIcon('camera'),n('small',l('choose')));}
  else{picture.classList.add('is-concealed');picture.append(settingsIcon(phase==='verified'?'check':'id'));}
  const card=n('div',null,'teamIdentityFront');card.append(picture);
  if(['pending','verified'].includes(phase))card.append(text(l(phase),date(doc.reviewed_at??doc.submitted_at,en)));
  else card.append(text(blob?l('chosen'):l('front'),blob?l('change'):l('clear')));
  const agreementRow=n('div',null,'teamIdentityAgreement'+(agreement?' is-accepted':''));
  agreementRow.append(text(l('agreement'),agreement?l('accepted')+' · '+date(agreement.accepted_at,en):l('noAgreement')),
   btn(l(agreement?'read':'readAccept'),()=>{children?.();children=agreementDialog(agreementText??latest,{accepted:!!agreement,en,onAccept:async record=>{
    apply(await api(base+'/accept',{method:'POST',body:{version:record.version,hash:record.hash}}));
   }});},!agreement));
  const submit=btn(l('submit'),async()=>{
   if(working||!blob||!agreement)return;
   working=true;submit.disabled=true;error.textContent='';
   try{const result=await api(base+'/upload',{method:'POST',raw:blob,media:blob.type,identityRequest:request});revoke();apply(result);}
   catch(e){error.textContent=l(e.code);}
   finally{working=false;if(alive)draw();}
  },true);
  submit.disabled=working||!blob||!agreement;
  idInput.onchange=async()=>{
   const file=idInput.files[0],turn=++selection;if(!file||!editable||working)return;
   error.textContent='';
   try{const prepared=await normalize(file);if(!alive||turn!==selection)return;revoke();blob=prepared;url=URL.createObjectURL(blob);request=crypto.randomUUID();draw();}
   catch(e){if(alive&&turn===selection)error.textContent=l(e.code||'IDENTITY_FORMAT');}
  };
  host.replaceChildren(header,card,idInput);
  if(reminded&&editable)host.append(n('small',l('reminder'),'teamIdentityReminder'));
  if(phase==='rejected')host.append(n('p',l(doc.rejection),'teamIdentityError'));
  if(!uploadEnabled)host.append(n('small',l('IDENTITY_UNAVAILABLE')));
  host.append(agreementRow,error);
  if(editable){const actions=n('footer');actions.append(submit);host.append(actions);}
 }
 host.append(error);
 api(base).then(apply).catch(e=>{if(alive)error.textContent=l(e.code);});
 return ()=>{alive=false;children?.();revoke();host.replaceChildren();};
}

export function mountIdentityReview(host,{api,onCount}){
 const l=lang(false),status=announce();
 let alive=true,url,timer,selection=0,abort,opened,clearButton;
 const clear=()=>{
  selection++;clearTimeout(timer);abort?.abort();abort=null;
  if(url)URL.revokeObjectURL(url);url=null;
  host.querySelector('.teamIdentityReveal')?.remove();
  if(clearButton){clearButton.textContent='Göstər';clearButton.disabled=false;}
  clearButton=null;
 };
 const visibility=()=>{if(document.hidden)clear();};
 document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',clear);
 async function refresh(){
  const {rows}=await api(base);if(!alive)return;
  onCount?.(rows.filter(x=>x.document?.state==='pending').length);
  clear();host.replaceChildren(status);
  if(!rows.length)host.append(n('p','Vəsiqə siyahısı boşdur.'));
  for(const row of rows){
   const doc=row.document,phase=doc?.state??'none',entry=n('details',null,'teamSettingsCard teamIdentityMember'),line=n('summary');
   const avatar=n('span',row.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join(''),'teamIdentityAvatar');
   if(row.has_avatar){const img=n('img');img.alt='';img.src='/api/admin/team/avatar/'+row.id+'?v='+row.avatar_version;avatar.replaceChildren(img);}
   line.append(avatar,text(row.name,(row.role==='seller'?'Satıcı':'İşçi')+(row.inactive?' · Aktiv deyil':'')),chip(l(phase),phase));
   entry.append(line);entry.open=opened===row.id;
   const info=n('div',null,'teamIdentityReviewInfo'),placeholder=n('div',null,'teamIdentityPhoto is-concealed');
   placeholder.append(settingsIcon(phase==='verified'?'check':'id'));
   const meta=n('div',null,'teamIdentityMeta');
   const actions=n('footer');
   const act=async(action,reason)=>{
    status.textContent='';actions.inert=true;
    try{
     const response=await api(base+'/review',{method:'POST',body:{action,reason,accountId:row.id,documentId:doc?.id}});
     status.textContent=action==='remind'?(response.already?'Bu gün artıq xatırladılıb.':'Xatırlatma göndərildi.'):'Vəsiqənin vəziyyəti yeniləndi.';
     await refresh();
    }catch(e){if(alive)status.textContent=l(e.code);}
    finally{actions.inert=false;}
   };
   if(doc){
    meta.append(text('Göndərildi',date(doc.submitted_at)),text('Razılaşma',row.accepted_at?'Qəbul edildi · '+date(row.accepted_at):l('noAgreement')),
     text('Son baxış',date(doc.last_view_at)));
    if(doc.verified_name&&doc.verified_name!==row.name)meta.append(text('Təsdiq vaxtı ad',doc.verified_name));
    if(doc.rejection)meta.append(text('Rədd səbəbi',l(doc.rejection)));
    info.append(placeholder,meta);entry.append(info);
   }
   if(['pending','verified'].includes(phase)){
    const show=btn('Göstər',async()=>{
     if(clearButton===show&&url){clear();return;}
     clear();clearButton=show;show.disabled=true;
     const turn=selection,controller=new AbortController();abort=controller;
     try{
      const blob=await api(base+'/image',{method:'POST',body:{documentId:doc.id},image:true,signal:controller.signal});
      if(!alive||turn!==selection)return;
      if(!entry.open||document.hidden){clear();return;}
      url=URL.createObjectURL(blob);const img=n('img',null,'teamIdentityReveal');img.alt='Vəsiqənin ön tərəfi';img.src=url;placeholder.append(img);
      show.textContent='Gizlət';show.disabled=false;timer=setTimeout(clear,30000);
      meta.querySelectorAll('small')[2].textContent=date(new Date());
     }catch(e){if(turn===selection&&alive){status.textContent=l(e.code);clear();}}
    });
    actions.append(show);
    if(phase==='pending'){
     const why=n('select');why.setAttribute('aria-label','Rədd səbəbi');
     for(const reason of ['unclear','name','expired'])why.append(new Option(l(reason),reason));
     actions.append(why,btn('Rədd et',()=>void act('reject',why.value)),btn('Təsdiqlə',()=>void act('approve'),true));
    }else actions.append(btn('Yenidən istə',()=>void act('request')),btn('Sil',()=>{if(window.confirm('Yalnız şəkil silinəcək. Razılaşma və tarixçə qalacaq. Davam edilsin?'))void act('remove');}));
   }else if(!row.inactive)actions.append(btn('Xatırlat',()=>void act('remind')));
   entry.append(actions);host.append(entry);
   line.onclick=()=>{clear();if(entry.open){opened=null;return;}for(const d of host.querySelectorAll('details'))if(d!==entry)d.open=false;opened=row.id;};
  }
 }
 refresh().catch(e=>{if(alive){status.textContent=l(e.code);host.replaceChildren(status);}});
 return ()=>{alive=false;clear();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',clear);host.replaceChildren();};
}
