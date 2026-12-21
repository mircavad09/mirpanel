export async function staffSupportSettings(panel,call,userId,valid){
 const el=(t,text)=>{const n=document.createElement(t);if(text)n.textContent=text;return n;};
 try{
  const role=await call('/staff-role?userId='+encodeURIComponent(userId));
  if(!valid()||role.enabled!==true)return;
  const controls=el('section'),status=el('p');status.setAttribute('role','status');controls.append(status);
  const choices=[['users','İstifadəçilər'],['orders','Sifarişlər'],['support','Canlı dəstək'],['topups','Balans müraciətləri'],['preview','İstifadəçinin gözündən bax']];
  const scope=el('fieldset');scope.append(el('legend','Dəstək işçisi'));
  const flag=el('input');flag.type='checkbox';flag.checked=!!role.workspace;
  const enable=el('label');enable.append(flag,document.createTextNode(' Dəstək işçisi rolu'));scope.append(enable);
  const workspace={};for(const [key,label] of choices){
   const row=el('label'),control=el('input');control.type='checkbox';control.checked=role.workspace?.[key]===true;workspace[key]=control;
   row.style.display='block';row.append(control,document.createTextNode(' '+label));scope.append(row);
  }
  controls.append(scope);
  const checks={};for(const [key,label] of [['enabled','İşçi hesabının panelə girişi'],['support','Müştəri dəstəyi'],['replacement','Hesab əvəzləmə'],['credentials','Məhsul hesabı məlumatlarına baxış']]){
   const row=el('label'),box=el('input');box.type='checkbox';box.checked=role[key]===true;checks[key]=box;row.style.display='block';row.append(box,document.createTextNode(' '+label));controls.append(row);
  }
  flag.onchange=()=>{for(const key of ['support','replacement','credentials'])checks[key].closest('label').hidden=flag.checked;for(const control of Object.values(workspace))control.disabled=!flag.checked;};
  flag.onchange();
  const save=el('button','İşçi icazələrini saxla');save.type='button';save.onclick=async()=>{save.disabled=true;try{const saved=await call('/staff-role',{userId,...Object.fromEntries(Object.entries(checks).map(([k,v])=>[k,v.checked])),workspace:flag.checked?Object.fromEntries(Object.entries(workspace).map(([k,v])=>[k,v.checked])):null});if(!valid())return;if(saved.enabled===false){controls.remove();return;}status.textContent='İşçi icazələri saxlanıldı.';}catch(e){status.textContent=e.message;}finally{save.disabled=false;}};
  const entry=el('a','Dəstək işçisi girişi');entry.href='https://mirpanel.com/destek-isci';entry.target='_blank';entry.rel='noopener';controls.append(save,entry);status.textContent='İcazələr müstəqildir. Əvəzləmə balansı və zəmanəti dəyişmir.';
  panel.append(controls);
 }catch(e){
  if(valid()){const error=el('p',e.message);error.setAttribute('role','alert');panel.append(error);}
 }
}
export function mountSupportInvite(call){
 // Owner-only: team members (staff / seller) never get the invite form.
 if(window.MirpanelTeam)return document.createComment('owner-only');
 const make=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const panel=make('details');panel.append(make('summary','Dəstək işçisi dəvət et'));
 const form=make('form'),email=make('input'),emailLabel=make('label','İşçinin e-poçtu');
 email.type='email';email.required=true;email.maxLength=254;emailLabel.append(email);form.append(emailLabel);
 const permissions={};for(const [name,label] of [['users','İstifadəçilər'],['orders','Sifarişlər'],['support','Canlı dəstək'],['topups','Balans müraciətləri'],['preview','İstifadəçinin gözündən bax']]){
  const row=make('label'),box=make('input');box.type='checkbox';row.style.display='block';permissions[name]=box;
  row.append(box,document.createTextNode(' '+label));form.append(row);
 }
 const submit=make('button','Dəvət linki yarat'),result=make('p');result.setAttribute('role','status');form.append(submit,result);
 form.onsubmit=async event=>{
  event.preventDefault();submit.disabled=true;result.textContent='';
  try{
   const {url}=await call('/support-invite',{email:email.value,permissions:Object.fromEntries(Object.entries(permissions).map(([key,box])=>[key,box.checked]))});
   const link=make('input');link.readOnly=true;link.value=url;link.setAttribute('aria-label','Dəvət linki');link.onclick=()=>link.select();
   result.append(make('span','Bu linki dəvət edilən işçiyə göndərin. Link 7 gün qüvvədədir.'),link);
  }catch(error){result.textContent=error.message;}finally{submit.disabled=false;}
 };
 panel.append(form);return panel;
}
