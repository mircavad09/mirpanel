function capcutSamplePattern(create){
 const pattern=create('div',null,'capcut-pc-mosaic');pattern.setAttribute('aria-hidden','true');
 for(let i=0;i<144;i++)pattern.append(create('i'));
 return pattern;
}

function capcutDesktopScreen(scene,create){
 const screen=create('div',null,'capcut-pc');screen.dataset.scene=scene;
 const box=(text,cls)=>create('div',text,cls);
 const target=(text,cls)=>{const el=box(text,cls+' capcut-pc-target');el.append(create('span','➤','capcut-pc-cursor'));return el;};
 const sidebar=box(null,'capcut-pc-sidebar');
 sidebar.append(create('strong','CapCut'));
 if(scene!=='open')sidebar.append(box('Sign in','capcut-pc-sign'),box('Join Pro','capcut-pc-pro'));
 sidebar.append(box('Home'),box('Templates'),box('Video Studio'),box('Design Studio'),box('Library'));
 const workspace=box(null,'capcut-pc-workspace'),tiles=box(null,'capcut-pc-tiles');
 for(const label of ['EditPilot','AI image','Extend video','AI edit'])tiles.append(box(label));
 workspace.append(box('＋ Create project','capcut-pc-project'),tiles,box('AI-powered creative suite','capcut-pc-heading'),box(null,'capcut-pc-artwork'),box('Projects','capcut-pc-heading'));
 screen.append(sidebar,workspace);
 if(scene==='open'){
  const account=box(null,'capcut-pc-account');
  account.append(target('Sign Up','capcut-pc-sign'),box('Join Pro','capcut-pc-pro'));
  screen.append(account,box('Sxematik görünüş','capcut-pc-schematic'));return screen;
 }
 const windowFor=cls=>{
  const panel=box(null,'capcut-pc-window '+cls);
  panel.append(box('×','capcut-pc-titlebar'),create('strong','CapCut','capcut-pc-brand'));
  return panel;
 };
 const qr=windowFor('capcut-pc-qr-window');
 const content=box(null,'capcut-pc-qr-content'),sample=box(null,'capcut-pc-sample');
 sample.append(capcutSamplePattern(create),create('strong','Nümunə'));
 const steps=box(null,'capcut-pc-qr-steps');
 steps.append(box('Open the CapCut app on your phone'),box('Tap ♙ → ▣ Scan'));
 const illustration=box(null,'capcut-pc-qr-illustration');
 illustration.append(box('Ben'),box('▣ Scan'));steps.append(illustration);
 content.append(sample,steps);qr.append(content,box('Go back to sign in','capcut-pc-back'));
 screen.append(qr);
 if(scene==='choose'){
  const signin=windowFor('capcut-pc-login');
  signin.append(box('Sign in with TikTok','capcut-pc-method'),box('or','capcut-pc-or'),target('▣  Use QR code','capcut-pc-method'),box('Sign in with Facebook','capcut-pc-method'),box('Sign in with Google','capcut-pc-method'));
  screen.append(signin);
 }
 return screen;
}

function capcutScanPhone(create){
 const phone=create('div',null,'capcut-pc-phone');
 const profile=create('div',null,'capcut-pc-phone-profile');
 profile.append(create('strong','CapCut'),create('span','Ben','capcut-pc-ben'),create('span','▣ Scan','capcut-pc-scan'));
 const scanner=create('div',null,'capcut-pc-scanner');
 const frame=create('div',null,'capcut-pc-scan-frame');frame.append(capcutSamplePattern(create));
 scanner.append(create('strong','Scan'),frame);
 phone.append(profile,scanner);
 return phone;
}

function chatgptScreen(animation,create){
 const scene=animation.slice('chatgpt-'.length);
 const screen=create('div',null,'chatgpt-demo');
 screen.dataset.scene=scene;
 screen.lang='tr';
 const email='numune@example.com',code='000000',exampleSecret='DEMO-ONLY-NOT-A-REAL-2FA-KEY-0000';
 const make=(text,classes)=>create('div',text,classes);
 const status=make(null,'chatgpt-demo-status');
 status.append(create('span','09:41'),create('span','▮▮▮  ◒  ▰'));
 const demo=create('span','Nümayiş','chatgpt-demo-tag');
 demo.lang='az';
 screen.append(status,demo);
 const action=(label,style='')=>make(label,'chatgpt-demo-action '+style);
 const main=make(null,'chatgpt-demo-main');
 screen.append(main);
 let delay=0;
 function field(label,value,animate=false,mark=false,paste=false){
  const row=make(null,'chatgpt-demo-field'+(mark?' chatgpt-demo-mark':''));
  row.append(create('span',label));
  if(value){
   const text=create('strong',animate?null:value);
   if(animate){
    row.classList.add('chatgpt-demo-typing');
    (paste?[value]:[...value]).forEach((char,index)=>{
     const glyph=create('span',char);
     glyph.style.setProperty('--type-at',(.15+index*.058)+'s');
     text.append(glyph);
    });
    delay=paste ? .85 : .42+value.length*.058;
    row.style.setProperty('--phase',delay+'s');
   }
   row.append(text);
  }
  return row;
 }
 if(scene==='authenticator'||scene==='code'){
  const result=scene==='code';
  screen.classList.add('chatgpt-demo-twofa');screen.lang='en';
  const bar=make(null,'chatgpt-twofa-bar');
  bar.append(create('b','2Fa.Live'),create('small','Authenticator'));
  const secret=field('2FA Secret',exampleSecret,!result,false,true);
  secret.classList.add('chatgpt-twofa-secret');
  const submit=action('Submit',result?'':'chatgpt-demo-after');
  if(!result)submit.style.setProperty('--phase',delay+'s');
  const output=field('2FA Code','');
  const value=make(null,'chatgpt-twofa-output');
  if(result){
   value.append(create('span',exampleSecret+' | '),create('strong',code,'chatgpt-twofa-digits chatgpt-demo-mark'));
  }else value.append(create('span','ABC|2FA Code'));
  output.append(value);
  main.append(bar,secret,submit,output,action('Copy'));
  return screen;
 }
 if(scene==='open'){
  main.classList.add('chatgpt-demo-welcome');
  main.append(create('h3','ChatGPT'),action('Apple ile Devam Et','chatgpt-demo-primary'),action('Google ile devam et'),action('Oturum aç veya kaydol','chatgpt-demo-mark'));
  return screen;
 }
 const codeScene=scene==='verification'||scene==='return';
 const title=codeScene?'Kimlik doğrulama uygulamanı kontrol et':scene==='password'?'Parolanı gir':'Oturum aç veya kaydol';
 main.append(make('ChatGPT','chatgpt-demo-brand'),create('h3',title));
 if(codeScene)main.append(create('p','Kimlik doğrulama uygulamasından aldığın 6 haneli kodu gir.'));
 if(scene==='email')main.append(create('p','ChatGPT hesabına e-posta ile giriş yap.'));
 if(scene==='password')main.append(field('E-posta',email));
 if(scene==='email')main.append(field('E-posta',email,true));
 else if(scene==='password')main.append(field('Parola','••••••••',true));
 else main.append(field('Kod',scene==='return'?code:'',scene==='return',scene==='verification',scene==='return'));
 const next=action('Devam',scene==='verification'?'chatgpt-demo-disabled':'chatgpt-demo-primary chatgpt-demo-after');
 if(delay)next.style.setProperty('--phase',delay+'s');
 main.append(next);
 if(scene==='password')main.append(make('Parolanı mı unuttun?','chatgpt-demo-hint'));
 if(!codeScene)main.append(make('VEYA','chatgpt-demo-divider'),action('Google ile devam et'),action('Apple ile Devam Et'));
 return screen;
}
function primeScreen(animation,create){
 const screen=create('div',null,'prime-demo');screen.dataset.scene=animation;screen.lang='tr';
 const make=(text,cls)=>create('div',text,cls), sample='numune@example.com';
 const head=make('prime video','prime-demo-brand'),main=make(null,'prime-demo-content');
 const action=(text,target=false,later=false)=>make(text,'prime-demo-button'+(target?' prime-demo-target':'')+(later?' prime-demo-later':''));
 function field(label,value){
  const box=make(null,'prime-demo-field'),typed=create('span',null,'prime-demo-typing');
  [...value].forEach((char,i)=>{const glyph=create('span',char);glyph.style.setProperty('--delay',(0.25+i*.075)+'s');typed.append(glyph);});
  box.append(typed);main.append(create('strong',label,'prime-demo-label'),box);
 }
 if(animation==='prime-email'){
  const choice=(name,hint,on)=>{const row=make(null,'prime-demo-choice'+(on?' prime-demo-choice-active':'')),caption=create('span');caption.append(create('strong',name),document.createTextNode(' '+hint));row.append(create('i'),caption);return row;};
  main.append(create('h3','Hoş Geldiniz'),choice('Hesap oluşturun','Amazon hesabınız yok mu?',false),choice('Giriş yapın','Zaten müşteri misiniz?',true));
  field('Cep telefonu numarası veya e-posta girin',sample);
  main.append(action('Devam Et',true,true),make('Yardıma mı ihtiyacınız var?','prime-demo-link'));
 }else if(animation==='prime-password'){
  const identity=make(null,'prime-demo-identity');identity.append(create('span',sample),create('span','Değiştir','prime-demo-link'));
  const options=make(null,'prime-demo-options');options.append(create('span','□ Şifreyi göster'),create('span','Şifremi unuttum.','prime-demo-link'));
  main.append(create('h3','Giriş yap'),identity);
  field('Amazon şifresi','••••••••');
  main.append(options,action('Giriş yap',true,true));
 }else{
  main.append(create('h3','Bir dahaki sefere parolayı atlayın'),
   create('p','Parola kullanmaktan daha güvenli bir giriş yolu için bir geçiş anahtarı oluşturun. Telefonunuzun kilidini açmak için kullandığınız Face ID’yi, parmak izinizi veya PIN kodunu kullanın.'),
   create('p','Yüzünüzü, parmak izinizi veya PIN kodu verilerinizi saklamayız.'),
   action('Bir geçiş anahtarı ayarlayın'),action('Hayır, parola kullanmaya devam et',true));
  main.lastElementChild.classList.add('prime-demo-secondary');
 }
 screen.append(head,main);return screen;
}

function surfsharkScreen(animation,create,lineIcon){
 const screen=create('div',null,'surfshark-demo');
 screen.dataset.scene=animation;screen.lang='en';
 const box=(text,cls)=>create('div',text,cls);
 const icon=(path,cls)=>{const n=create('span',null,cls);n.innerHTML=lineIcon(path);return n;};
 const status=box(null,'surfshark-demo-status');
 status.setAttribute('aria-hidden','true');
 status.append(create('span','9:41'),icon('M2 18h2m2 0h2m2 0h2m2 0h2m2 0h2 M4 15a12 12 0 0 1 16 0m-13 3a8 8 0 0 1 10 0m-6 3h2','surfshark-demo-signal'),icon('M3 6h16v12H3zm18 4v4M6 9h10v6H6z','surfshark-demo-battery'));
 screen.append(status);
 const action=(text,cls)=>box(text,'surfshark-demo-action '+cls);
 if(animation==='surfshark-open'){
  const preview=box(null,'surfshark-demo-preview');
  preview.setAttribute('aria-hidden','true');
  const connected=box(null,'surfshark-demo-connected');
  connected.append(icon('M12 2l8 4v6c0 4-4 7-8 10-4-3-8-6-8-10V6z M8 12l3 3 5-6','surfshark-demo-shield'),
   create('strong','Connected - 13:46'),box('Your location · Masked','surfshark-demo-masked'),box('🇦🇺  Australia · Perth','surfshark-demo-location'));
  const actions=box(null,'surfshark-demo-preview-actions');
  actions.append(box('Disconnect'),box('Pause'));
  connected.append(actions,create('small','Recently used · Los Angeles'));
  preview.append(box('VPN','surfshark-demo-preview-title'),connected,box('QUICK SETTINGS','surfshark-demo-settings-title'));
  for(const [title,note] of [['Auto connect','Connects to the most recent VPN location.'],['CleanWeb','Blocks ads and trackers when VPN is connected.']]){
   const setting=box(null,'surfshark-demo-setting');setting.append(create('strong',title),create('small',note));preview.append(setting);
  }
  const caption=box(null,'surfshark-demo-caption');
  caption.append(create('strong','Surf in private'),create('p','Our VPN gives you 24/7 protection from tracking and data collecting.'));
  const dots=box('● ● ● ●','surfshark-demo-preview-dots');dots.setAttribute('aria-hidden','true');
  screen.append(box('×','surfshark-demo-circle surfshark-demo-dismiss'),preview,caption,dots,
   action('Create account','surfshark-demo-create surfshark-demo-white'),action('Log in','surfshark-demo-open surfshark-demo-cue'));
  return screen;
 }
 const header=box(null,'surfshark-demo-header');header.append(box('‹','surfshark-demo-circle'),create('strong','Log in'));
 const field=(label,value,cls)=>{
  const n=box(null,'surfshark-demo-field surfshark-demo-cue '+cls);
  n.append(create('small',label),create('span',value));return n;
 };
 const password=field('Password','••••••••','surfshark-demo-password');
 password.append(icon('M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z','surfshark-demo-eye'));
 const providers=box(null,'surfshark-demo-providers');
 const provider=(label,mark,cls='')=>{
  const row=action(label,'surfshark-demo-provider');row.prepend(create('span',mark,cls));return row;
 };
 providers.append(provider('Log in with app','S','surfshark-demo-brand'),box('Or','surfshark-demo-or'),
  provider('Continue with Google','G','surfshark-demo-google'),provider('Continue with Apple','', 'surfshark-demo-apple'));
 const apple=providers.querySelector('.surfshark-demo-apple');
 apple.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.1 12.2c0-1.7.8-3 2.4-4-1-1.5-2.5-2.2-4-2.2-1.5 0-2.3.8-3.6.8-1.2 0-2.1-.8-3.5-.8-2.4 0-4.9 2-4.9 5.7 0 3.8 2.8 8.4 4.8 8.4 1 0 1.9-.8 3.6-.8 1.7 0 2.4.8 3.6.8 1.6 0 3.3-2.5 4.2-4.9-1.7-.7-2.6-1.8-2.6-3zm-4.8-6.8c1 0 2.2-.7 2.9-1.6.6-.7 1.1-1.7 1-2.8-1 .1-2.2.7-3 1.5-.6.7-1.2 1.8-.9 2.9z"/></svg>';
 const footer=box(null,'surfshark-demo-footer');footer.append(box('New user? Create account'),box('Manual connection'));
 screen.append(header,field('Email','numune@example.com','surfshark-demo-email'),password,
  action('Next','surfshark-demo-next surfshark-demo-white surfshark-demo-cue'),
  box('Forgot password','surfshark-demo-forgot'),providers,footer);
 return screen;
}

function spotifyScreen(animation,create){
 const screen=create('div',null,'spotify-demo');screen.dataset.scene=animation;screen.lang='tr';
 const box=(text,cls)=>create('div',text,cls);
 const pill=(text,cls='')=>box(text,'spotify-pill '+cls);
 const mark=(node,delayed=false)=>{
  node.classList.add('netflix-target');
  if(delayed)node.classList.add('netflix-target-later');
  return node;
 };
 const type=text=>{
  const node=create('span',null,'netflix-typing');
  for(const [i,char] of [...text].entries()){
   const glyph=create('span',char);glyph.style.setProperty('--delay',(0.12+i*.09)+'s');node.append(glyph);
  }
  return node;
 };
 const logo=()=>{
  const mark=create('span',null,'spotify-logo');
  mark.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="white"/><path d="M6 12q10-4 20 2M7 17q9-3 17 2M8 22q8-2 14 2" fill="none" stroke="#121212" stroke-width="2.5" stroke-linecap="round"/></svg>';
  return mark;
 };
 const status=box(null,'spotify-status');status.append(create('span','01:40'),create('span','▴ ▰ ▱'));screen.append(status);
 if(animation==='spotify-open'){
  const hero=box(null,'spotify-hero');hero.append(logo(),create('strong',"Milyonlarca şarkı. Spotify’da ücretsiz."));
  const actions=box(null,'spotify-welcome-actions');
  actions.append(pill('Ücretsiz kaydol','spotify-green'),mark(pill('Oturum aç','spotify-outline')));
  screen.append(hero,actions);return screen;
 }
 if(animation==='spotify-premium'){
  const drawer=box(null,'spotify-drawer'),profile=box(null,'spotify-profile');
  const name=box(null,'spotify-profile-name');name.append(create('strong','Örnek Hesap'),create('small','Profili görüntüle'));
  profile.append(box('Ö','spotify-avatar'),name,create('span','⌃'));
  const accounts=box(null,'spotify-accounts');
  for(const [initial,label] of [['M','Müzik hesabı'],['D','Demo hesap'],['+','Hesap ekle']]){
   const account=box(null,'spotify-account');account.append(box(initial,'spotify-avatar'),create('span',label));accounts.append(account);
  }
  const card=box(null,'spotify-profile-card');card.append(profile,accounts);drawer.append(card);
  const premium=box(null,'spotify-menu-row spotify-premium');
  premium.append(logo(),create('span','Premium üyeliğin'),mark(create('strong','Bireysel','spotify-badge')));drawer.append(premium);
  for(const [icon,text] of [['↗','Dinleme istatistikleri · Yeni'],['◷','Son çalınanlar'],['♧','Güncellemelerin'],['⚙','Ayarlar ve gizlilik']]){
   const row=box(null,'spotify-menu-row');row.append(create('span',icon,'spotify-menu-icon'),create('span',text));drawer.append(row);
  }
  const activity=box(null,'spotify-activity');
  for(const [initial,label] of [['Ö','Aktivite'],['+','Arkadaşlarını davet et']]){
   const action=box(null,'spotify-account');action.append(box(initial,'spotify-avatar'),create('span',label));activity.append(action);
  }
  const messages=box(null,'spotify-messages');
  messages.append(create('strong','Mesajlar ›'),create('small',"Sevdiğin içerikleri Spotify’da arkadaşlarınla paylaş."));
  const compose=box(null,'spotify-new-message');compose.append(box('✎','spotify-avatar'),create('span','Yeni mesaj'));
  drawer.append(activity,messages,compose);
  screen.append(drawer,box('Örnek hesap olarak oturum açtın','spotify-toast'));return screen;
 }
 const header=box(null,'spotify-header');
 header.append(box('‹','spotify-back'),create('strong',animation==='spotify-code'?'':'Oturum aç'));screen.append(header);
 const main=box(null,'spotify-main');
 if(animation==='spotify-code'){
  main.append(create('h3','E-posta adresine gönderdiğimiz kodu gir'),
   create('p','h****@example.com adresine gönderildi. İstenmeyen posta klasörünü kontrol etmen gerekebilir. E-posta uygulamasını aç.'));
  const code=box(null,'spotify-codes');
  for(let i=0;i<6;i++)code.append(box(null,'spotify-code-box'));
  main.append(code,pill('Oturum aç','spotify-green spotify-unavailable'),box('⟳  Kodu yeniden gönder','spotify-option'),mark(box('Parola ile oturum aç','spotify-option')));
  const keys=box(null,'spotify-keyboard spotify-numeric');
  const numbers=['1','2','3','4','5','6','7','8','9','','0','⌫'];
  const letters=['','ABC','DEF','GHI','JKL','MNO','PQRS','TUV','WXYZ'];
  for(const [index,n] of numbers.entries()){
   const key=box(n,n?'spotify-key':'');
   if(letters[index])key.append(create('small',letters[index]));
   keys.append(key);
  }
  screen.append(main,keys);return screen;
 }
 const email=animation==='spotify-email',field=box(null,'spotify-field');
 field.append(type(email?'hesab@example.com':'••••••••'));
 if(!email)field.append(create('span','◉','spotify-eye'));
 main.append(create('strong',email?'E-posta':'Parola','spotify-label'),field,mark(pill(email?'Devam et':'Oturum aç','spotify-green'),true));
 screen.append(main);
 if(email){
  main.append(box('Sosyal medya hesabınla oturum aç','spotify-social-title'));
  for(const [icon,text] of [['G','Google'],['f','Facebook'],['●','Apple']]){
   const social=pill(text+' ile devam et','spotify-outline');social.prepend(create('span',icon,'spotify-social-icon'));main.append(social);
  }
  const signup=box(null,'spotify-signup');signup.append(create('span','Bir hesabın yok mu?'),create('strong','Kaydol'));screen.append(signup);
 }else{
  const keys=box(null,'spotify-keyboard spotify-symbols');
  keys.append(box('spotify.com parolası · hesab@example.com','spotify-keyboard-label'));
  for(const char of '1234567890-/:;()₺&@"')keys.append(box(char,'spotify-key'));
  const symbols=box(null,'spotify-symbol-row');
  for(const key of ['#+=','. ',',','?','!','’','⌫'])symbols.append(box(key,'spotify-key'));
  keys.append(symbols,box('ABC','spotify-key spotify-key-mode'),box('boşluk','spotify-key spotify-space'),box('✓','spotify-key spotify-enter'),box('◎','spotify-globe'));
  screen.append(keys);
 }
 return screen;
}

function netflixScreen(animation,create){
 const screen=create('div',null,'netflix-demo');screen.dataset.scene=animation;
 const icon=path=>{const n=create('span',null,'netflix-icon');n.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';return n;};
 const brand=create('strong','NETFLIX','netflix-brand'),head=create('div',null,'netflix-top');
 if(animation!=='netflix-open')head.append(icon('m14 5-7 7 7 7'));
 head.append(brand);screen.append(head);
 const box=(text,cls='')=>create('div',text,'netflix-box '+cls);
 const target=(node,delayed=false)=>{node.classList.add('netflix-target');if(delayed)node.classList.add('netflix-target-later');return node;};
 const typing=(text)=>{const n=create('span',null,'netflix-typing');[...text].forEach((letter,i)=>{const char=create('span',letter);char.style.setProperty('--delay',(0.12+i*0.09)+'s');n.append(char);});return n;};
 const help=()=>{const h=create('div','Get Help','netflix-help');h.append(icon(animation==='netflix-help'?'m6 15 6-6 6 6':'m6 9 6 6 6-6'));return h;};
 if(animation==='netflix-open'){
  const sign=target(box('Sign In','netflix-top-sign'));head.append(sign);
  const posters=create('div',null,'netflix-posters');
  for(const [title,style] of [['THRILLER','red'],['STORIES','blue'],['DRAMA','gold'],['ADVENTURE','green'],['MYSTERY','purple'],['CINEMA','red']]){
   const poster=create('div',null,'netflix-poster '+style);
   poster.append(icon('M4 21V8l8-5 8 5v13M8 21v-6h8v6M9 8h6'),create('strong',title));posters.append(poster);
  }
  const hero=create('div',null,'netflix-hero');hero.append(posters,create('h3','Films, series and more. Just a few taps away.'));
  screen.append(hero,create('div','●  ○','netflix-carousel'),box('Create your Netflix account and discover more.','netflix-promo'));return screen;
 }
 const main=create('div',null,'netflix-main');
 const heading=animation==='netflix-email'?'Enter your info to sign in':animation==='netflix-password'?'Enter your password':'Enter the code we sent to your email';
 main.append(create('h3',heading));
 if(animation==='netflix-email'){
  const email=box(null,'netflix-entry netflix-entry-typing');email.classList.add('netflix-writing');email.append(create('small','Email or mobile number'),typing('hesab@example.com'));
  main.append(email,target(box('Continue','netflix-red'),true),help(),create('small',"This page is protected by Google reCAPTCHA to ensure you’re not a bot.",'netflix-muted'));
 }else{
  const email=box(null,'netflix-account');email.append(create('span','hesab@example.com'),create('span','Change'));main.append(email);
  if(animation==='netflix-password'){
   const password=box(null,'netflix-entry netflix-entry-typing');password.classList.add('netflix-writing');password.append(create('small','Password'),typing('********'),icon('M7 10h10v10H7zM9 10V7a3 3 0 0 1 6 0v3'));
   main.append(password,target(box('Sign In','netflix-red'),true),create('div','or','netflix-or'),box('Use Sign-in Code','netflix-code-button'),help(),create('small',"This page is protected by Google reCAPTCHA to ensure you’re not a bot.",'netflix-muted'));
  }else{
   const codes=create('div',null,'netflix-codes');for(let i=0;i<4;i++)codes.append(box(''));
   main.append(codes,create('p','This code will expire in 15 minutes.','netflix-muted'),create('p',"Didn’t get a code? Resend code.",'netflix-muted'));
   const h=help();main.append(animation==='netflix-code'?target(h):h);
   if(animation==='netflix-help'){
    const menu=create('div',null,'netflix-help-menu');
    menu.append(create('div',"I can’t access this email right now"),target(create('div','Use password instead')),create('div','Learn more about sign-in'));main.append(menu);
   }
  }
 }
 screen.append(main);return screen;
}
(()=>{'use strict';const presentationModule=import('/order-card-presentation.mjs?v=renewal-delivery-1'),kitModule=import('/account-kit.mjs?v=pf-1');void kitModule.catch(()=>{});window.mountBrowserOrders=(options={})=>{const root=document.getElementById('browserOrders');if(!root)return;const life=new AbortController(),on=(t,n,f)=>t.addEventListener(n,f,{signal:life.signal});
 void import('/community-assets/order-document.js?v=1').then(m=>{if(!life.signal.aborted)m.mountOrderDocuments(root,{signal:life.signal});}).catch(()=>{});
 const error=document.getElementById('browserOrdersError'),more=document.getElementById('browserOrdersMore'),dialog=document.getElementById('browserReceipt'),content=document.getElementById('browserReceiptContent');
 let cursor=null,loading=false,loaded=false,generation=0,timer,focused=false,pageFingerprint=null,hasAppended=false,initialRequest=options.initialRequest,kit,orderPresentation;const seen=new Set(),requests=new Set();
 const ui=options.ui||{},credentials=ui.credentials??=new Map(),expandedOrders=ui.expanded??=new Set();
 // A search belongs to one visit: coming back shows the whole list again.
 if(ui.narrowed){ui.narrowed=false;ui.pageData=null;}
 if(ui.pageData)options.initial=ui.pageData;
 const params=new URLSearchParams(location.search),target=params.get('order');
 const guideLine=/^\d+$/.test(params.get('guide')||'')?Number(params.get('guide')):null;let focusedGuide=false;
 const orderMarkup=new WeakMap();
 let accountId=options.initial?.accountId||null;
 const notices=import('/top-notifications.js?v=1').catch(()=>null);
 const guideDialog=document.createElement('dialog'),guideItems=new WeakMap();
 guideDialog.className='browser-order-guide';guideDialog.setAttribute('aria-labelledby','browserOrderGuideTitle');
 let guideTurn=0;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const lineIcon=path=>'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
 const filterState={status:'all',q:''},narrowed=()=>filterState.status!=='all'||!!filterState.q;
 let counts=null,stale=false,tools=null,chipRow=null,searchTimer;
 function clear(){generation++;guideTurn++;clearTimeout(searchTimer);for(const c of requests)c.abort();requests.clear();cursor=null;loading=false;loaded=false;hasAppended=false;pageFingerprint=null;seen.clear();focused=false;counts=null;tools?.remove();tools=chipRow=null;if(guideDialog.open)guideDialog.close();guideDialog.remove();root.replaceChildren();content.replaceChildren();if(dialog.open)dialog.close();more.hidden=true;error.hidden=true;root.setAttribute('aria-busy','false');}
 function gate(){credentials.clear();expandedOrders.clear();ui.pageData=null;delete ui.ordersInitialized;delete ui.latestKnown;delete ui.knownOrderIds;clear();options.onData?.(null);root.classList.remove('browser-orders-list');root.innerHTML='<div class="mpa-c mpa-emp browser-orders-message"><p>Sifarişlərinizi görmək üçün hesabınıza daxil olun.</p><p>Hesabınız yoxdur? Qeydiyyatdan keçin.</p><div class="mpa-ac orders-login-actions"><a class="mpa-b y" href="/owner-login?next=%2Fsifarislerim">Daxil ol</a><a class="mpa-b" href="/hesab?mode=signup&amp;next=%2Fsifarislerim">Qeydiyyatdan keç</a></div></div>';}
 async function api(path){if(options.api)return options.api(path);const c=new AbortController();requests.add(c);try{const r=await (window.MirpanelRecovery?.read||fetch)('/api/payments/'+path,{cache:'no-store',credentials:'same-origin',signal:c.signal,headers:{Accept:'application/json'}});if(r.status===401&&!life.signal.aborted)options.onUnauthorized?.();const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Server cavab vermədi.'),{status:r.status,code:d.code});return d;}finally{requests.delete(c);}}
 const cents=value=>value==null||!Number.isFinite(Number(value))?null:Math.round(Number(value)*100);
 const money=value=>kit.money(value),icon=(...args)=>kit.icon(...args);
 const date=value=>kit.when(value)||'Tarix məlum deyil';
 const calendar=/^\d{4}-\d{2}-\d{2}$/,realDay=value=>calendar.test(value||'')&&Number.isFinite(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
 const bakuDay=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Baku'});
 // Days carry no year, except when the same day name would point at a different year.
 const dayName=value=>kit.dayName(value);
 function expiryBar(value){
  if(!realDay(value))return '';
  const ended=value<=bakuDay.format(new Date());
  return '<div class="mpa-ex browser-order-expiry"'+(ended?' data-expired':'')+'>'+icon('clock',15)+'<span>'+esc(ended?'Müddəti bitib':dayName(value)+' tarixində bitir')+'</span></div>';
 }
 function netflixHistory(o){
  if(!realDay(o.netflixTermEnd))return '';
  return '<div class="mpa-ex browser-order-term">'+icon('clock',15)+'<span>'+esc(o.subscriptionEnded?'Müddəti bitib · '+dayName(o.netflixTermEnd):dayName(o.netflixTermEnd)+' tarixində bitir')+'</span></div>'+
   (o.netflixRefundCents>0?'<p class="mpa-m">Balansa qaytarılıb: '+esc(money(o.netflixRefundCents))+'</p>':'');
 }
 function warrantyLabel(until){
  const expired=bakuDay.format(new Date())>until;
  return {expired,text:expired?'Zəmanət müddəti bitib · '+dayName(until):'Zəmanət '+dayName(until)+' tarixinədək qüvvədədir'};
 }
 function warrantyRows(warranties){
  return (warranties||[]).filter(row=>realDay(row.until)).map(row=>{
   const {text,expired}=warrantyLabel(row.until),quantity=warranties.length>1?' · '+row.quantity+' ədəd':'';
   return '<div class="mpa-ex browser-order-warranty" data-warranty-until="'+esc(row.until)+'"'+(expired?' data-expired':'')+'>'+icon('ok',15)+'<span data-warranty-label>'+esc(text)+'</span>'+esc(quantity)+'</div>';
  }).join('');
 }
 let warrantyUpdate;
 function refreshWarrantyLabels(){
  if(!kit)return;clearTimeout(warrantyUpdate);
  const offset=4*3600000,now=Date.now(),day=86400000;
  for(const row of root.querySelectorAll('[data-warranty-until]')){
   const {text,expired}=warrantyLabel(row.dataset.warrantyUntil);
   row.toggleAttribute('data-expired',expired);
   row.querySelector('[data-warranty-label]').textContent=text;
  }
  warrantyUpdate=setTimeout(refreshWarrantyLabels,day-((now+offset)%day));
 }
 life.signal.addEventListener('abort',()=>clearTimeout(warrantyUpdate),{once:true});
 on(window,'pageshow',refreshWarrantyLabels);
 on(document,'visibilitychange',()=>{if(!document.hidden)refreshWarrantyLabels();});
 const selectedProducts=new Map(),orderData=new WeakMap();
 const productImages=items=>items.map((item,line)=>({...item,line})).filter((item,i,all)=>all.findIndex(x=>(x.productId||x.title)===(item.productId||item.title))===i);
 function photos(o,items){
  const images=productImages(items);if(images.length<2)return kit.picture(images[0]?.image,images[0]?.imageFallback);
  const selected=Math.min(selectedProducts.get(o.id)||0,images.length-1);
  // Show the selected product in front and the next product behind it.
  const back=(selected+1)%images.length;
  return '<span class="browser-order-image-stack" role="group" aria-label="Sifarişdəki məhsullar">'+[selected,back].map((index,position)=>'<button type="button" class="browser-order-image-choice '+(position?'is-back':'is-front')+'" data-order-image="'+index+'" aria-label="'+esc(images[index].title)+' seç" aria-pressed="'+String(!position)+'">'+kit.picture(images[index].image,images[index].imageFallback)+'</button>').join('')+(images.length>2?'<button type="button" class="browser-order-image-more" data-order-image="'+back+'" aria-label="Digər məhsulu göstər">+'+(images.length-2)+'</button>':'')+'</span>';
 }
 function orderItems(o){return o.items?.length?o.items:[{title:o.product,planName:o.plan,quantity:o.quantity||1,unitCents:o.amount==null?null:Math.round(Number(o.amount)*100)/(o.quantity||1),image:o.image,imageFallback:o.imageFallback,warranties:o.warranties,oldUnitCents:o.oldUnitCents,durationMonths:o.durationMonths,expiresOn:o.expiresOn,player:o.player}];}
 function orderTitle(o,items){
  const names=[...new Set(items.map(item=>item.title).filter(Boolean))];
  return names.length>2?names[0]+' +'+(names.length-1):names.join(' + ')||o.product||'Sifariş';
 }
 function playerInfo(player){
  if(typeof player?.id!=='string'||!player.id)return '';
  const name=player.verified===true&&typeof player.name==='string'&&player.name?'<div><dt>Oyunçu adı</dt><dd>'+esc(player.name)+'</dd></div>':'<div class="browser-order-player-unverified mpa-m">Oyunçu adı yoxlanıla bilmədi</div>';
  return '<div class="mpa-box browser-order-player"><dl>'+name+'<div><dt>Oyunçu ID-si</dt><dd data-player-id>'+esc(player.id)+'</dd><button type="button" class="mpa-cp" data-copy-player-id aria-label="Oyunçu ID-sini kopyala">'+icon('copy',17)+'</button></div></dl><span class="mpa-green" role="status" data-player-copy-status></span></div>';
 }
 function reasonLinks(value){
  const text=String(value||''),pattern=/\[?(https?:\/\/[^\s<>\[\]]+)\]?/giu;let html='',offset=0;
  for(const match of text.matchAll(pattern)){
   html+=esc(text.slice(offset,match.index));let url=match[1],tail='';
   while(/[.,!?;]$/.test(url)){tail=url.slice(-1)+tail;url=url.slice(0,-1);}
   try{const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)throw Error();
    html+='<a class="browser-order-reason-link" href="'+esc(parsed.href)+'" target="_blank" rel="noopener noreferrer">'+esc(url)+'</a>'+esc(tail);
   }catch{html+=esc(match[0]);}
   offset=match.index+match[0].length;
  }return html+esc(text.slice(offset));
 }
 const partialRefund=o=>o.cancellation?.mode==='completed_refund'&&o.cancellation.full===false;
 const walletRefund=o=>o.refund?.state==='wallet_refunded'&&o.refund.destination==='mirpanel'&&Number.isSafeInteger(o.refund.cents)&&o.refund.cents>0?money(o.refund.cents):null;
 // The notice reads "Sifarişiniz ləğv edildi. " + this text; a reasonless one says only what is proven.
 function cancelNotice(o){
  const r=o.refund;if(o.cancellation?.reasonOmitted!==true)return {shortReason:o.cancellation?.noticeReason,refund:r};
  return {shortReason:r?.state==='wallet_refunded'&&r.cents>0?money(r.cents)+' balansınıza qaytarıldı.':r?.message||o.cancellation.noticeReason};
 }
 function cancellationInfo(o,items){
  if(!o.cancellation&&!['cancelled','rejected','expired'].includes(o.status))return '';
  const full=o.cancellation?.full===true||['cancelled','rejected','expired'].includes(o.status);
  const reason=o.cancellationInfo?.reason||o.cancellation?.reason,short=o.cancellation?.shortReason;
  const omitted=o.cancellation?.reasonOmitted===true,back=walletRefund(o);
  const at=o.cancellation?.at||o.cancellationInfo?.at,when=at?'<p class="mpa-m browser-order-cancellation-date">'+esc(date(at))+'</p>':'';
  const cancelledTotal=o.cancellation?.lines?.reduce((sum,line)=>sum+Number(line.quantity||0),0)||0;
  if(partialRefund(o)){
   const quantity=items.reduce((sum,line)=>sum+Number(line.quantity||0),0);
   const recorded=o.cancellation.refundStatus==='wallet_refunded'&&Number.isSafeInteger(o.cancellation.refundCents)&&o.cancellation.refundCents>0?money(o.cancellation.refundCents):null;
   const returned=omitted?back:back||recorded;
   // Nobody wrote a reason: no empty "Səbəb" row, only what happened and the proven refund.
   return '<section class="mpa-box r browser-partial-notice" data-cancellation-reason tabindex="-1"><strong>'+(omitted?'Sifarişinizin bir hissəsi ləğv edildi.':quantity+' ədəddən '+cancelledTotal+'-i ləğv edildi')+'</strong>'+
    (omitted?'<p class="mpa-m">'+quantity+' ədəddən '+cancelledTotal+'-i</p>':short||reason?'<p>Səbəb: '+reasonLinks(short||reason)+'</p>':'')+
    (returned?'<p class="mpa-green browser-order-refund">'+esc(returned)+' balansınıza qaytarıldı.</p>':'')+when+'</section>';
  }
  const expired=o.cancellationInfo?.code==='provider_link_expired',delivered=o.cancellation?.mode==='completed_refund'||(o.deliveries||[]).length>0||items.some(x=>x.deliveredQuantity>0);
  const title=expired?'Ödəniş keçidinin müddəti bitib.':full&&o.paymentConfirmed===false?'Ödəniş cəhdi ləğv edilib.':full?(omitted?'Sifarişiniz ləğv edildi.':delivered?'Bu sifariş ləğv edilib.':'Bu sifariş ləğv edilib, məhsul təhvil verilməyib.'):
   omitted?'Sifarişinizin bir hissəsi ləğv edildi.':cancelledTotal?'Sifarişin '+cancelledTotal+' ədədi ləğv edildi.':'Bu məhsulun təhvil verilməyən hissəsi ləğv edildi.';
  const detail=short&&reason&&short!==reason?'<details class="mpa-fold browser-cancel-detail"><summary>Ətraflı</summary><div class="mpa-fold-body browser-order-cancellation-reason"><p>'+reasonLinks(reason)+'</p></div></details>':'';
  return '<section class="mpa-box r browser-order-cancellation-info" data-cancellation-reason tabindex="-1"><strong>'+esc(title)+'</strong>'+
   (!omitted&&(short||reason)?'<p class="browser-order-cancellation-reason">Səbəb: '+reasonLinks(short||reason)+'</p>':'')+
   (o.cancellation?.steps?.length?'<div class="browser-cancel-next"><h4>Nə etməlisiniz?</h4><ol class="browser-cancel-steps">'+o.cancellation.steps.map(s=>'<li>'+reasonLinks(s)+'</li>').join('')+'</ol></div>':'')+
   (o.paymentConfirmed===false?'<p class="mpa-m">'+(expired?'MirPanel-də uğurlu ödəniş qeydə alınmayıb. Bu, kartdan pul çıxılmadığı demək deyil.':'Ödəniş təsdiqlənməyib.')+'</p>':'')+
   (back?'<p class="mpa-green browser-order-refund">'+esc(back)+' balansınıza qaytarıldı.</p>':o.refund?.message?'<p class="mpa-m browser-order-refund">'+esc(o.refund.message)+'</p>':'')+detail+when+'</section>';
 }
 const viewOnly=!!options.api;
 const supportButton=o=>'<button type="button" class="mpa-b" data-order-support="'+esc(o.orderCode)+'"'+(viewOnly?' data-view-disabled':'')+'>'+icon('head',16)+'Operatora yaz</button>';
 function summaryBadge(o,items){
  const {state,label}=orderPresentation(o,items),topup=items.length>0&&items.every(item=>item.productId==='pubg_mobile_uc_topup');
  if(state==='completed'||state==='subscription_ended')return {state:'completed',tone:'g',text:'Tamamlanıb'};
  if(['cancelled','canceled','rejected'].includes(state))return {state,tone:'r',text:'Ləğv edilib'};
  if(['failed','expired','returned','refunded','abandoned'].includes(state))return {state,tone:'r',text:label};
  if(state==='partial')return {state,tone:'y',text:o.cancellation?.full===false||o.cancellation?.lines?.length?'Qismən ləğv edilib':label};
  if(state==='preparing')return {state,tone:'y',text:topup?'Yüklənir':(o.deliveries||[]).length?'Qismən təhvil verilib':'Hazırlanır'};
  return {state,tone:'y',text:state==='held'?'Təhvil dayandırılıb':label};
 }
 function card(o,items){
  const presentation=orderPresentation(o,items),badge=summaryBadge(o,items),partial=partialRefund(o),single=items.length===1;
  const fullyCancelled=o.cancellation?.full===true||['cancelled','rejected','expired'].includes(o.status);
  const rows=fullyCancelled&&!(o.deliveries||[]).length?items.length>1?'<ul class="mpa-m browser-order-cancelled-list">'+items.map(x=>'<li>'+esc(x.title+' · '+x.planName)+' · '+esc(x.quantity)+' ədəd</li>').join('')+'</ul>':single&&items[0].planName?'<p class="mpa-m">'+esc(items[0].planName)+' · '+esc(items[0].quantity)+' × '+esc(money(items[0].unitCents==null?null:Math.round(items[0].unitCents)))+'</p>'+playerInfo(items[0].player):'':items.map((x,i)=>{
   const pubgUc=x.productId==='pubg_mobile_uc_topup',qty=Number(x.quantity),unit=x.unitCents==null?null:Math.round(Number(x.unitCents));
   const discounted=unit!==null&&Number.isSafeInteger(x.oldUnitCents)&&x.oldUnitCents>unit;
   const duration=Number(x.durationMonths);
   const extraDuration=Number.isInteger(duration)&&duration>0&&!new RegExp('(?:^|\\D)'+duration+'\\s*ay','iu').test(x.planName||'')?' · '+duration+' ay':'';
   const lineDeliveries=(['preparing','completed'].includes(o.status)?o.deliveries||[]:[]).filter(d=>d.line===i);
   const cancelledLine=o.cancellation?.lines?.find(line=>line.index===i),cancelled=cancelledLine?.quantity||0;
   const renderDeliveryCard=(d,ordinal)=>'<article class="browser-order-delivery" data-delivery="'+esc(d.id)+'" data-replaced-at="'+esc(d.replacedAt||'')+'" data-title="'+esc((partial?'Otaq '+(ordinal+1)+' · '+x.title:x.title+' · '+x.planName)+(d.quantity>1&&!partial?' · '+d.quantity+' ədəd':''))+'">'+(partial?'<small class="mpa-tag g browser-partial-active">Aktiv</small>':'')+(d.replacedAt?'<p class="mpa-m browser-order-replacement">Hesabınız əvəzləndi · '+esc(date(d.replacedAt))+'</p>':'')+'<div data-delivery-body><span class="mpa-wait mpa-crb-wait" aria-hidden="true"></span></div><span class="mpa-m" role="status" data-delivery-status></span></article>';
   const delivered=partial?(o.cancellation.units||[]).filter(u=>u.index===i).sort((a,b)=>a.ordinal-b.ordinal).map((u,_,units)=>{
    if(!u.cancelled){const d=lineDeliveries.find(r=>r.id===u.deliveryId);return d?renderDeliveryCard(d,u.ordinal):'';}
    const position=units.filter(y=>y.cancelled&&y.ordinal<u.ordinal).length;
    const unitCents=Number.isSafeInteger(u.cents)?u.cents:Number.isSafeInteger(cancelledLine?.cents)&&cancelled?Math.floor((position+1)*cancelledLine.cents/cancelled)-Math.floor(position*cancelledLine.cents/cancelled):null;
    return '<article class="mpa-box r browser-order-delivery browser-partial-disabled"><div class="mpa-line"><del>'+esc('Otaq '+(u.ordinal+1)+' · '+x.title)+'</del><small class="mpa-tag r">Ləğv edildi</small></div><p class="mpa-m">Bu ədəd ləğv edildi, giriş məlumatı bağlandı.</p>'+
     (unitCents>0&&o.cancellation.refundStatus==='wallet_refunded'?'<p class="mpa-green">'+esc(money(unitCents))+' balansınıza qaytarıldı.</p>':'')+'</article>';
   }).join(''):lineDeliveries.map(renderDeliveryCard).join('');
   const activeQty=Math.max(0,qty-cancelled),count=lineDeliveries.reduce((n,d)=>n+d.quantity,0),remaining=Math.max(0,qty-count-cancelled);
   const state=x.fulfillmentStatus||(count>=qty?'completed':count>0?'partial':cancelled&&!remaining?'cancelled':o.status);
   const progress=partial?'<p class="mpa-m browser-order-line-progress"><span class="mpa-green">'+activeQty+' aktiv</span>'+(cancelled?' · '+cancelled+' ləğv edildi':'')+'</p>':
    cancelled&&count===activeQty&&activeQty>0?'<p class="mpa-m browser-order-line-progress">Tamamlanıb '+count+'/'+activeQty+' · '+cancelled+' ləğv edildi</p>':
    count&&count<qty?'<p class="mpa-yellow browser-order-line-progress" data-line-status="'+esc(state)+'">Qismən təhvil verildi · '+count+'/'+qty+(remaining?' · '+remaining+' ədəd hazırlanır':'')+'</p>':
    pubgUc&&o.status==='preparing'&&!count?'<p class="mpa-yellow browser-order-line-progress">Yüklənir</p>':'';
   const cancelledNote=!partial&&cancelled&&!(fullyCancelled&&single)?'<p class="mpa-red browser-order-cancelled-unit">'+(cancelled>1?esc(cancelled)+' ədəd · ':'')+'Ləğv edildi'+(o.cancellation?.refundStatus==='wallet_refunded'&&cancelledLine.cents>0?' · '+esc(money(cancelledLine.cents))+' balansa qaytarıldı':'')+'</p>':'';
   const emptyMessage=presentation.state==='preparing'&&o.statusMessage==='Hesabınız hazırlanır. Hazır olan kimi burada görünəcək və e-poçtla bildiriş gələcək.'?esc(o.statusMessage):presentation.state==='completed'||presentation.state==='subscription_ended'?'Bu sifariş tamamlanıb. Təhvil məlumatı ayrıca saxlanmayıb.':presentation.simple?'Təhvil məlumatı hazır olduqda burada görünəcək.':(o.payment?.preventRepeat||['failed','cancelled','returned','abandoned'].includes(o.payment?.state))?esc(o.payment.label):cancelled&&!remaining?'':'Təhvil məlumatı hazır olduqda burada görünəcək.';
   const expiry=o.planStoppedExpiresOn?'<div class="mpa-ex">'+icon('clock',15)+'<span>Plan dayandırılıb — bitmə: '+esc(dayName(o.planStoppedExpiresOn))+'</span></div>':
    expiryBar(x.expiresOn)||(o.subscriptionEnded&&!o.netflixTermEnd&&single?'<div class="mpa-ex browser-order-expiry" data-expired>'+icon('clock',15)+'<span>Müddəti bitib</span></div>':'');
   return '<section class="browser-order-line" data-order-line="'+i+'"><div class="mpa-pack browser-order-item-info"><div>'+(single?'':'<h2>'+esc(x.title)+'</h2>')+'<div class="browser-order-line-meta">'+(x.planName||extraDuration?'<span>'+esc((x.planName||'')+extraDuration)+'</span> · ':'')+'<strong class="mpa-yellow browser-order-unit">'+esc(qty)+(money(unit)==='—'?' ədəd':' × '+esc(money(unit)))+'</strong>'+
    (discounted?' <del>'+esc(money(x.oldUnitCents))+'</del> <span class="mpa-green browser-order-saving">'+esc(money((x.oldUnitCents-unit)*qty))+' qənaət</span>':'')+'</div>'+(single?netflixHistory(o):'')+expiry+warrantyRows(x.warranties)+progress+'</div>'+
    (pubgUc?'':'<button type="button" data-order-info="'+i+'" aria-haspopup="dialog" class="mpa-b y order-guide-button">'+icon('doc',16)+'Təlimat</button>')+'</div>'+
    (pubgUc&&count>=qty?'':playerInfo(x.player))+cancelledNote+
    (o.status!=='renewal_waiting'&&x.openRenewalOrderCode?'<a class="mpa-link" data-native-navigation href="'+esc((window.MirpanelPreview?location.pathname:'/profil')+'?tab=sifarislerim&order='+encodeURIComponent(x.openRenewalOrderCode))+'">Yeniləmə sifarişinə bax</a>':'')+
    '<section class="mpa-box browser-order-submitted" data-customer-inputs hidden></section>'+
    '<div class="browser-order-instructions'+(delivered?' browser-order-accounts':'')+'"'+(delivered||emptyMessage?'':' hidden')+'>'+(delivered?'<h3 class="mpa-ah browser-order-delivery-heading">'+icon('box',17)+'<span>Alınmış hesablar</span></h3>'+delivered:emptyMessage?'<p class="mpa-m">'+emptyMessage+'</p>':'')+'</div></section>';
  }).join('');
  const amount=cents(o.amount),discount=items.reduce((sum,x)=>{const unit=x.unitCents==null?null:Math.round(Number(x.unitCents));return sum+(unit!==null&&Number.isSafeInteger(x.oldUnitCents)&&x.oldUnitCents>unit?(x.oldUnitCents-unit)*Number(x.quantity):0);},0);
  const remainingAmount=partial&&amount!==null&&Number.isSafeInteger(o.cancellation.refundCents)?Math.max(0,amount-o.cancellation.refundCents):null;
  const shownTotal=remainingAmount??amount,struck=remainingAmount===null?null:amount;
  const total=esc(money(shownTotal))+(struck===null?'':' <del class="mpa-m browser-partial-old">'+esc(money(struck))+'</del>');
  const totals='<div class="mpa-tot">'+(o.payment?.confirmedAtBaku?'<div class="mpa-line"><span class="mpa-m">MirPanel-də ödəniş təsdiqi</span><span class="mpa-m">'+esc(o.payment.confirmedAtBaku)+'</span></div>':'')+
   (discount>0&&!fullyCancelled?'<div class="mpa-line browser-order-discount"><span class="mpa-m">Endirim</span><b class="mpa-green">−'+esc(money(discount))+'</b></div>':'')+
   '<div class="mpa-line browser-order-total"><span>Cəmi</span><span>'+(struck!==null?'<del class="mpa-m browser-partial-old">'+esc(money(struck))+'</del> ':discount>0&&!fullyCancelled&&shownTotal!==null?'<del class="mpa-m">'+esc(money(shownTotal+discount))+'</del> ':'')+'<b class="big browser-order-price">'+esc(money(shownTotal))+'</b></span></div></div>';
  const actions='<div class="mpa-ac wide mpa-spread browser-order-footer">'+supportButton(o)+(o.receiptAvailable?'<button type="button" class="mpa-b" data-receipt="'+esc(o.id)+'">'+icon('doc',16)+'Qəbzə bax</button>':'')+
   (o.documentAvailable?'<a data-native-navigation class="mpa-b order-document-download" href="/api/payments/my-orders/'+encodeURIComponent(o.id)+'/document.pdf" download="MirPanel-sifaris-'+String(o.orderCode).replace(/[^a-zA-Z0-9-]/g,'')+'.pdf">'+icon('dl',16)+'Sənəd (PDF)</a>':'')+'</div>';
  const accepted=o.documentAvailable?'<div data-order-document><details class="mpa-fold order-document-accepted"><summary>Sifarişdən əvvəl qəbul etdiklərim</summary><div class="mpa-fold-body order-document-content" aria-live="polite"></div></details></div>':'';
  return '<details class="mpa-c mpa-o browser-order" data-order-id="'+esc(o.id)+'" data-order-code="'+esc(o.orderCode)+'"><summary class="mpa-oh browser-order-header">'+photos(o,items)+'<span class="mpa-x browser-order-heading"><b>'+esc(orderTitle(o,items))+'</b><span class="mpa-m">№ '+esc(o.orderCode)+' · <time>'+esc(date(o.createdAt))+'</time>'+(o.deliveries?.some(d=>d.replacedAt)?' <span class="mpa-swap browser-replacement-chip">'+icon('swap',13)+'Əvəzləmə</span>':'')+'</span>'+(o.waitText&&badge.state==='preparing'?'<br><span class="mpa-m mpa-yellow browser-order-wait">'+esc(o.waitText)+'</span>':'')+'</span><span class="mpa-tag '+badge.tone+' browser-order-status" data-status="'+esc(badge.state)+'">'+esc(badge.text)+'</span><span class="mpa-pr browser-order-price">'+total+'</span><span class="mpa-arr browser-order-arrow">'+icon('dn',18)+'</span></summary><div class="mpa-ob browser-order-items">'+
   (single?'':netflixHistory(o))+cancellationInfo(o,items)+(o.status==='renewal_waiting'?'<div class="mpa-box browser-renewal-waiting" role="status">Yeniləmə ödənişi qəbul edilib. Mövcud abunəliyiniz bitəndə icraya yönləndiriləcək</div>':'')+
   (rows?'<div class="mpa-lines">'+rows+'</div>':'')+totals+actions+accepted+'</div></details>';
 }

 const newestFirst=(a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0)||String(b.orderCode).localeCompare(String(a.orderCode),'en',{numeric:true});
 const latestOrder=d=>[...(d?.orders||[])].sort(newestFirst)[0];
 const filters=[['all','Hamısı'],['completed','Tamamlanıb'],['cancelled','Ləğv edilib']];
 // The search and the filters stay above the list; typing never rebuilds the field.
 function paintTools(){
  if(!loaded||!counts&&!seen.size&&!narrowed()){tools?.remove();tools=chipRow=null;return;}
  if(!tools){
   tools=kit.node('section',{class:'mpa-c mpa-p browser-order-tools'},kit.searchField('Məhsul adı və ya sifariş nömrəsi',filterState.q,value=>{
    clearTimeout(searchTimer);searchTimer=setTimeout(()=>choose({q:value.trim().slice(0,80)}),300);
   }));
   root.before(tools);
  }
  const row=kit.chips(filters.map(([value,label])=>[value,label,counts?.[value]??null]),filterState.status,status=>choose({status}),'Sifariş vəziyyəti');
  const had=chipRow?.contains(document.activeElement);
  if(chipRow)chipRow.replaceWith(row);else tools.append(row);
  chipRow=row;if(had)row.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 }
 function choose(next){
  if(life.signal.aborted||!Object.entries(next).some(([key,value])=>filterState[key]!==value))return;
  Object.assign(filterState,next);ui.narrowed=narrowed();
  generation++;loading=false;cursor=null;hasAppended=false;pageFingerprint=null;paintTools();void load();
 }
 // A server from before this release ignores the filter; its page is narrowed here instead.
 const plain=value=>String(value??'').toLocaleLowerCase('az');
 const localMatch=o=>(filterState.status==='all'||(summaryBadge(o,orderItems(o)).tone==='g')===(filterState.status==='completed')&&(filterState.status==='completed'||summaryBadge(o,orderItems(o)).tone==='r'))&&(!filterState.q||plain([o.product,...orderItems(o).map(x=>x.title),o.orderCode].join(' ')).includes(plain(filterState.q)));
 function paint(d,append=false,{live=false}={}){
  // Old in-memory page snapshots may predate the server-side paid-only list.
  d={...d,orders:d.orders.filter(o=>o.paymentConfirmed!==false&&(!o.paymentState||o.paymentState==='paid'))};
  hasAppended=append||d.retainedPages===true;
  if(!append)pageFingerprint=JSON.stringify(d.orders);
  d={...d,orders:[...d.orders].sort(newestFirst)};
  if(d.counts){counts=d.counts;stale=false;}else if(live)stale=true;
  const cards=[...root.querySelectorAll('[data-order-id]')];
  const expanded=new Set(cards.length?cards.filter(x=>x.open).map(x=>x.dataset.orderId):expandedOrders);
  const newest=latestOrder(d),previous=ui.latestKnown,known=ui.knownOrderIds??=new Set();
  const first=!ui.ordersInitialized;
  const arrived=!append&&newest&&!known.has(newest.id)&&(!previous||newest.id!==previous.id&&newestFirst(newest,previous)<0);
  if(first||arrived){
   expanded.clear();
   const requested=first&&target?d.orders.find(o=>String(o.orderCode)===target):null;
   if(requested||newest)expanded.add((requested||newest).id);
  }
  if(!append){ui.ordersInitialized=true;if(newest&&(!previous||newestFirst(newest,previous)<0))ui.latestKnown={id:newest.id,createdAt:newest.createdAt,orderCode:newest.orderCode};}
  for(const order of d.orders)known.add(order.id);
  expandedOrders.clear();for(const id of [...expanded].slice(0,1))expandedOrders.add(id);
  if(!append){
   const ids=new Set(d.orders.map(o=>o.id));
   for(const node of [...root.children])if(!node.dataset.orderId||!ids.has(node.dataset.orderId))node.remove();
   seen.clear();
  }
  for(const [id,data] of Object.entries(d.deliveryDetails||{}))if(typeof data?.text==='string')credentials.set(id,data);
  const ordered=[];
  for(const o of d.orders){
   if(seen.has(o.id))continue;seen.add(o.id);const items=orderItems(o),markup=card(o,items);
   let node=[...root.children].find(n=>n.dataset.orderId===o.id);
   if(!node||orderMarkup.get(node)!==markup){
    const template=document.createElement('template');template.innerHTML=markup;
    const next=template.content.firstElementChild;
    if(node)node.replaceWith(next);else root.append(next);
    node=next;orderMarkup.set(node,markup);
   }
   ordered.push(node);
   guideItems.set(node,items);orderData.set(node,{o,items});
   node.open=expandedOrders.has(o.id);
   if(!focused&&target===String(o.orderCode)){
    focused=true;node.scrollIntoView({block:'nearest'});
    if(params.get('accepted')==='1'){node.open=true;expandedOrders.add(o.id);requestAnimationFrame(()=>{const section=node.querySelector('.order-document-accepted');if(section?.isConnected){section.open=true;section.scrollIntoView({block:'nearest'});}});}
    if(params.get('reason')==='1')requestAnimationFrame(()=>{const block=node.querySelector('[data-cancellation-reason]');if(block?.isConnected){block.scrollIntoView({block:'center'});block.focus({preventScroll:true});}});
   }
   if(node.open)showAccounts(node);
   if(!focusedGuide&&target===String(o.orderCode)&&guideLine!==null){
    const trigger=node.querySelector('[data-order-info="'+guideLine+'"]');
    if(trigger){focusedGuide=true;queueMicrotask(()=>{if(node.isConnected&&!life.signal.aborted)trigger.click();});}
   }
   const noticeState=orderPresentation(o,items).state;void notices.then(m=>m?.observeOrder(o.id,{state:noticeState,paid:o.paymentConfirmed===true,orderCode:o.orderCode,...cancelNotice(o)},{live:live&&!o.archivedCompletion})).catch(()=>{});
  }
  if(!append)for(let i=0;i<ordered.length;i++)if(root.children[i]!==ordered[i])root.insertBefore(ordered[i],root.children[i]||null);
  ui.pageData=append?{...ui.pageData,orders:[...(ui.pageData?.orders||[]),...d.orders],nextCursor:d.nextCursor,retainedPages:true}:d;
  loaded=true;root.classList.add('browser-orders-list');
  if(!seen.size&&!root.querySelector('[data-topup-id]'))root.innerHTML=narrowed()?'<div class="mpa-c mpa-emp browser-orders-message"><p>Belə sifariş tapılmadı.</p></div>':
   '<div class="mpa-c mpa-emp browser-orders-message"><p>Hələ sifarişiniz yoxdur.</p><a class="mpa-b y" href="/mehsul">Məhsullara bax</a></div>';
  cursor=d.nextCursor;more.hidden=!cursor;paintTools();refreshWarrantyLabels();
  if(!narrowed()){window.dispatchEvent(new CustomEvent('mirpanel:orders-loaded',{detail:{empty:!seen.size&&!root.querySelector('[data-topup-id]')}}));options.onData?.(ui.pageData);}
  else window.dispatchEvent(new CustomEvent('mirpanel:orders-loaded',{detail:{empty:false}}));
 }
 function listPath(append,live){
  if(append&&cursor)return 'my-orders?cursor='+encodeURIComponent(cursor);
  const query=new URLSearchParams();
  if(narrowed()){query.set('status',filterState.status);if(filterState.q)query.set('q',filterState.q);}
  if(!live||!counts||stale)query.set('counts','1');
  if(!narrowed()&&target)query.set('order',target);
  return 'my-orders'+(query.size?'?'+query:'');
 }
 async function load(append=false,live=false){if(loading||!orderPresentation)return;const run=generation;loading=true;root.setAttribute('aria-busy','true');more.disabled=true;error.hidden=true;if(!loaded&&!root.childElementCount)root.innerHTML='<div class="mpa-c mpa-emp" role="status">Yüklənir…</div>';
  try{const started=!append&&!narrowed()?initialRequest:null;initialRequest=null;const d=await(started||api(listPath(append,live)));if(run!==generation||life.signal.aborted)return;options.validate?.(d);
   if(accountId&&d.accountId&&accountId!==d.accountId){gate();return;}
   if(d.accountId)accountId=d.accountId;
   if(live&&(dialog.open||guideDialog.open))return;
   if(!root.closest('.account-panel')){const keep=new URLSearchParams(location.search);keep.delete('tab');const to='/profil?tab=sifarislerim'+(keep.size?'&'+keep:'');if(window.MirpanelNavigation)void window.MirpanelNavigation.go(to);else location.replace(to);return;}
   if(narrowed()&&!append&&!d.filter)d.orders=d.orders.filter(localMatch);
   if(live&&hasAppended&&(!latestOrder(d)||ui.pageData?.orders?.some(order=>order.id===latestOrder(d).id))){
    // Preserve loaded history pages, but never freeze a visible paid order's
    // newly delivered units just because no whole order completed yet.
    const retained=new Map((ui.pageData?.orders||[]).map(order=>[order.id,order])),state=order=>JSON.stringify([order.status,order.fulfillmentStatus,order.deliveries,order.payment,order.cancellation,order.refund]);
    let progressChanged=false;
    for(const order of d.orders){const old=retained.get(order.id);if(!old)continue;
     if(state(old)!==state(order)){retained.set(order.id,order);progressChanged=true;}
    }
    if(progressChanged){paint({...ui.pageData,orders:[...retained.values()],deliveryDetails:{...ui.pageData.deliveryDetails,...d.deliveryDetails}},false,{live});return;}
    for(const [id,data] of Object.entries(d.deliveryDetails||{}))if(typeof data?.text==='string')credentials.set(id,data);
    ui.pageData.deliveryDetails={...ui.pageData.deliveryDetails,...d.deliveryDetails};
    root.querySelectorAll('[data-order-id][open]').forEach(showAccounts);
    return;
   }
   if(append||!loaded||JSON.stringify(d.orders)!==pageFingerprint)paint(d,append,{live});
   else{
    if(d.counts){counts=d.counts;stale=false;paintTools();}
    for(const [id,data] of Object.entries(d.deliveryDetails||{}))if(typeof data?.text==='string')credentials.set(id,data);
    root.querySelectorAll('[data-order-id][open]').forEach(showAccounts);
    ui.pageData={...ui.pageData,deliveryDetails:d.deliveryDetails};
    if(!narrowed())options.onData?.(d);
   }
   if(live)for(const box of root.querySelectorAll('[data-order-id][open] [data-delivery]')){
    if(credentials.has(box.dataset.delivery)&&!d.deliveryDetails?.[box.dataset.delivery])void loadDelivery(box,true);
   }
  }catch(e){if(run!==generation)return;if(e.status===401||e.status===403){if(e.status===401&&options.onUnauthorized)options.onUnauthorized();else gate();return;}
   if(live&&loaded)return;
   const retry=document.createElement('button');retry.type='button';retry.className='mpa-b';retry.textContent='Yenidən cəhd et';on(retry,'click',()=>load(append));
   if(!loaded){const box=document.createElement('div');box.className='mpa-c mpa-emp browser-orders-message';const text=document.createElement('p');text.textContent='Sifarişləri yükləmək mümkün olmadı.';box.append(text,retry);root.replaceChildren(box);}
   else{error.replaceChildren(document.createTextNode('Sifarişləri yükləmək mümkün olmadı. '),retry);error.hidden=false;}
  }finally{if(run===generation){loading=false;more.disabled=false;root.setAttribute('aria-busy','false');}}
 }
 on(more,'click',()=>load(!!cursor));
 const deliveryData=new WeakMap(),deliveryLoads=new WeakMap(),copyTimers=new WeakMap();
 const inputTurns=new WeakMap();
 async function loadCustomerInputs(order){
  if(document.hidden||window.MirpanelPreview||window.MirpanelStorefrontView||document.querySelector('meta[name="customer-view-mode"]'))return;
  const boxes=[...order.querySelectorAll('[data-customer-inputs]')];
  if(!boxes.length||inputTurns.has(order))return;
  const turn={},run=generation;inputTurns.set(order,turn);
  const active=()=>run===generation&&!life.signal.aborted&&order.open&&order.isConnected&&inputTurns.get(order)===turn;
  try{
   const data=await api('my-orders/'+encodeURIComponent(order.dataset.orderId)+'/inputs');
   if(!active())return;
   if(data.orderId!==order.dataset.orderId||!accountId||data.accountId!==accountId)return void gate();
   for(const line of data.lines||[]){
    if(!Number.isInteger(line.index)||line.index<0)continue;
    const box=order.querySelector('[data-order-line="'+line.index+'"] [data-customer-inputs]');if(!box||box.hasAttribute('data-spotify-correction')||box.closest('[data-order-line]')?.querySelector('[data-delivery-credentials-authoritative]')||!line.fields?.length)continue;
    const heading=document.createElement('h3');heading.textContent=line.renewed?'Hesab məlumatlarınız':'Sizin göndərdiyiniz';
    const list=document.createElement('dl');
    const orderStatus=order.querySelector('.browser-order-status')?.dataset.status==='completed'?'completed':data.accountStatus;
    for(const field of line.fields){
     if(typeof field.label!=='string'||!(line.ownAccount&&field.masked||typeof field.value==='string'&&field.value))continue;
     const row=document.createElement('div'),label=document.createElement('dt'),value=document.createElement('dd');
     label.textContent=field.label;
    value.textContent=field.masked?'●●●●●●●●':field.value;
     if(line.ownAccount){
      const display=document.createTextNode(value.textContent);value.replaceChildren(display);
      const readSecret=async()=>{
       const result=await api('my-orders/'+encodeURIComponent(order.dataset.orderId)+'/inputs?'+new URLSearchParams({line:line.index,field:field.key}));
       if(!active()||result.accountId!==accountId||result.orderId!==order.dataset.orderId)return null;
       return result.lines?.find(x=>x.index===line.index)?.fields?.find(x=>x.key===field.key)?.value;
      };
      if(field.masked){
       const reveal=document.createElement('button');reveal.type='button';reveal.textContent='Göstər';
       reveal.onclick=async()=>{
        if(reveal.textContent==='Gizlət'){display.data='●●●●●●●●';reveal.textContent='Göstər';return;}
        reveal.disabled=true;
        try{const text=await readSecret();if(text&&active()){display.data=text;reveal.textContent='Gizlət';}}
        catch{if(active())display.data='Şifrə açıla bilmədi.';}
        finally{reveal.disabled=false;}
       };
       value.append(' ',reveal);
      }
      const copy=document.createElement('button');copy.type='button';copy.textContent='Kopyala';
      copy.onclick=async()=>{
       copy.disabled=true;
       try{await kit.copyText(field.masked?readSecret().then(text=>{if(!text)throw Error();return text;}):field.value);if(active())copy.textContent='Kopyalandı';}
       catch{if(active())copy.textContent='Yenidən cəhd et';}
       finally{copy.disabled=false;}
      };
      value.append(' ',copy);
     }
     row.append(label,value);list.append(row);
    }
    if(list.childElementCount){
     box.replaceChildren(heading,list);box.hidden=false;
     if(line.ownAccount&&['renewal_waiting','preparing'].includes(orderStatus)){
      const status=document.createElement('p');status.className='mpa-m';if(orderStatus==='preparing')status.dataset.submittedPreparing='';
      const day=typeof data.lastPaidOn==='string'?kit.dayText(data.lastPaidOn):null;
      status.textContent=orderStatus==='preparing'?'Sifarişiniz hazırlanır.':day?
       'Yeniləmə ödənişi qəbul edilib. Mövcud abunəliyiniz '+day+' bitəndə aktivləşdiriləcək.':
       'Yeniləmə ödənişi qəbul edilib. Mövcud abunəliyiniz bitəndə aktivləşdiriləcək.';
      box.append(status);
     }
    }
   }
  }catch(e){
   if(!active())return;
   if(e.status===401)return void gate();
   inputTurns.delete(order);
   // An unavailable field view must not interrupt the separate fulfillment UI.
  }
 }
 function clearCustomerInputs(order){
  inputTurns.delete(order);
  for(const box of order.querySelectorAll('[data-customer-inputs]')){box.hidden=true;box.removeAttribute('data-spotify-correction');box.replaceChildren();}
 }
 function showAccounts(order){
  void loadCustomerInputs(order);
  if(document.hidden)return;
  for(const box of order.querySelectorAll('[data-delivery]')){
   const saved=credentials.get(box.dataset.delivery),replacedAt=box.dataset.replacedAt;
   const stale=replacedAt&&(!saved?.replacement||Date.parse(saved.replacement.at)!==Date.parse(replacedAt));
   if(stale){credentials.delete(box.dataset.delivery);void loadDelivery(box);}
   else if(saved&&deliveryData.get(box)!==saved)renderDelivery(box,saved);
   else if(!saved)void loadDelivery(box);
  }
 }
 on(document,'mirpanel:order-inputs-changed',event=>{
  const order=root.querySelector('[data-order-id="'+CSS.escape(event.detail)+'"]');if(!order?.open)return;
  clearCustomerInputs(order);void loadCustomerInputs(order);
 });
 root.addEventListener('toggle',e=>{
  if(!e.target.matches?.('[data-order-id]')||!e.target.isConnected)return;
  if(e.target.open){for(const other of root.querySelectorAll('[data-order-id][open]'))if(other!==e.target)other.open=false;expandedOrders.clear();expandedOrders.add(e.target.dataset.orderId);showAccounts(e.target);}
  else{expandedOrders.delete(e.target.dataset.orderId);clearCustomerInputs(e.target);clearDeliveryView(e.target);}
 },{capture:true,signal:life.signal});
 function clearDeliveryView(order){
  for(const box of order.querySelectorAll('[data-delivery]')){deliveryData.delete(box);box.querySelector('[data-delivery-body]').replaceChildren();}
 }
 function renderDelivery(box,d){
  const status=box.querySelector('[data-delivery-status]'),done=()=>{status.replaceChildren();box.classList.remove('browser-delivery-pending');box.removeAttribute('aria-busy');};
  if(JSON.stringify(deliveryData.get(box))===JSON.stringify(d)){done();return;}
  const fields=kit.deliveryFields(d),own=fields.some(field=>field.key==='email'||field.key==='password');
  box.toggleAttribute('data-delivery-credentials-authoritative',!d.netflixRoom&&own);
  if(box.hasAttribute('data-delivery-credentials-authoritative')){
   const submitted=box.closest('[data-order-line]')?.querySelector('[data-customer-inputs]');
   if(submitted){submitted.hidden=true;submitted.replaceChildren();}
  }
  if(d.replacement)box.querySelector('.browser-order-replacement')?.remove();
  const voucher=d.kind==='voucher'||fields.some(field=>field.key==='code');box.classList.toggle('browser-voucher-delivery',voucher);
  const heading=box.closest('.browser-order-instructions')?.querySelector('h3 span');if(heading)heading.textContent=voucher?'Alınmış kodlar':'Alınmış hesablar';
  box.querySelector('[data-delivery-body]').replaceChildren(kit.credentialFrame({title:box.dataset.title,delivery:d,
   guide:()=>kit.node('a',{href:'#teslim-telimat','data-delivery-guide':'','data-native-navigation':'','aria-haspopup':'dialog'})}));
  deliveryData.set(box,d);done();
 }
 async function loadDelivery(box,refresh=false){
  if(deliveryLoads.has(box)||!refresh&&deliveryData.has(box))return;
  const token={},status=box.querySelector('[data-delivery-status]'),body=box.querySelector('[data-delivery-body]'),run=generation;
  deliveryLoads.set(box,token);
  if(!deliveryData.has(box)){box.classList.add('browser-delivery-pending');box.setAttribute('aria-busy','true');status.textContent='Yüklənir…';if(!body.childElementCount)body.innerHTML='<span class="mpa-wait mpa-crb-wait" aria-hidden="true"></span>';}
  const valid=()=>run===generation&&!life.signal.aborted&&deliveryLoads.get(box)===token&&box.isConnected;
  const settle=()=>{box.classList.remove('browser-delivery-pending');box.removeAttribute('aria-busy');body.querySelector('.mpa-crb-wait')?.remove();};
  try{
   const d=await api('my-orders/codes/'+encodeURIComponent(box.dataset.delivery));
   if(!valid())return;
   if(typeof d.text!=='string')throw Error();
   credentials.set(box.dataset.delivery,d);
   if(ui.pageData)(ui.pageData.deliveryDetails??={})[box.dataset.delivery]=d;
   if(box.closest('[data-order-id]')?.open&&!document.hidden)renderDelivery(box,d);
  }catch(e){
   if(!valid())return;
   if(e.status===401||e.status===403&&!viewOnly){gate();return;}
   settle();
   if(e.code==='DELIVERY_CREDENTIAL_MISSING'||e.status===403){status.textContent=e.message;return;}
   status.innerHTML='Təhvil məlumatı alınmadı. <button type="button" class="mpa-link" data-retry-delivery>Yenidən cəhd et</button>';
  }finally{if(deliveryLoads.get(box)===token)deliveryLoads.delete(box);}
 }
 function renderInformation(text){
  const content=document.createElement('div');
  content.className='browser-guide-information';
  let block=null;
  for(const raw of text.split(/\r?\n/)){
   const line=raw.trim();
   if(!line){block=null;continue;}
   const heading=line.match(/^#{1,6}\s+(.+)$/);
   if(heading){
    const title=document.createElement('h3');title.textContent=heading[1];content.append(title);block=null;continue;
   }
   const bullet=line.match(/^([-*•]|\d+[.)])\s+(.+)$/);
   const tag=bullet?(/^\d/.test(bullet[1])?'ol':'ul'):'p';
   if(block?.localName!==tag){
    block=document.createElement(tag);
    if(tag==='p')block.className='browser-guide-text';
    if(tag==='ol')block.start=parseInt(bullet[1],10);
    content.append(block);
   }
   if(bullet){
    const item=document.createElement('li');item.textContent=bullet[2];block.append(item);
   }else block.append((block.textContent?'\n':'')+line);
  }
  return content;
 }
 function netflixTvScreen(mode,create){
  const node=(text,cls)=>create('div',text,cls),sample='hesab@example.com';
  const scene=node(null,'netflix-tv-scene');scene.dataset.scene=mode;scene.lang='en';scene.setAttribute('inert','');
  const key=(text,cls='')=>create('span',text,'netflix-tv-key '+cls);
  const focus=(n,delay=280)=>{n.classList.add('netflix-tv-focus');n.style.setProperty('--tv-delay',delay+'ms');return n;};
  const row=(cls,...children)=>{const n=node(null,cls);n.append(...children);return n;};
  const typed=text=>row('netflix-tv-typed',...[...text].map((char,i)=>{const n=create('span',char);n.style.setProperty('--letter-delay',100+65*i+'ms');return n;}));
  if(mode==='sign-in'){
   scene.append(row('netflix-tv-start',create('u','Privacy'),row('netflix-tv-start-buttons',focus(key('Sign in','netflix-tv-red')),key('Get Started','netflix-tv-light'))));return scene;
  }
  if(mode==='link'){
   const mail=node(null,'netflix-tv-mail');mail.innerHTML=lineIcon('M2 5h20v14H2z M2 5l10 8 10-8');mail.setAttribute('aria-hidden','true');
   const note=create('p');note.append("Simply tap the one-time link we'll send to ",create('strong',sample),' to',create('br'),'sign in to this TV.');
   scene.append(row('netflix-tv-link',mail,create('h3','Sign in without a password'),note,row('netflix-tv-link-buttons',key('Send Sign-In Link'),focus(key('Use Password Instead')))));return scene;
  }
  const remote=mode==='remote',password=mode==='password';
  scene.append(node('NETFLIX','netflix-tv-brand'),row('netflix-tv-heading',create('h3','Choose how to sign in'),row('netflix-tv-methods',key('Use Phone',remote?'selected':''),remote?focus(key('Use Remote')):key('Use Remote','selected'))));
  const support=row('netflix-tv-support',node("Don't have an account?"),key('Sign Up Now'),node('Need help signing in?'),node('Visit https://help.netflix.com/contactus'));
  scene.append(support);
  if(remote){
   const qr=node(null,'netflix-tv-qr');qr.setAttribute('aria-label','Nümayiş üçün işləməyən QR nümunəsi');
   const first=row('netflix-tv-qr-col',row('netflix-tv-qr-copy',key('1'),node("Use your phone or tablet's camera and point to this code, or go to netflix.com/tv2")),qr);
   const second=row('netflix-tv-qr-col',row('netflix-tv-qr-copy',key('2'),node('Confirm this code on your phone or tablet')),node('0000-0000','netflix-tv-code'));
   scene.append(row('netflix-tv-pair',first,second));return scene;
  }
  const rows=[
   ['1','2','3','4','5','6','7','8','9','0'],
   [...'qwertyuiop'],
   [...'asdfghjkl-'],
   ['↑',...'zxcvbnm',password?"'":'_'],
   ...(password?[]:[['@hotmail.com','@gmail.com','@yahoo.com']]),
   password?['!#$','àáâ','␣','⌫']:['!#$','@','.','.com','⌫']
  ];
  const keyboard=row('netflix-tv-keyboard',...rows.map((letters,i)=>row('netflix-tv-key-row netflix-tv-row-'+i,...letters.map(t=>key(t)))));
  const actions=row('netflix-tv-actions',key(password?'Previous':'Back'),focus(key('Next'),password?740:1330));
  const extra=row('netflix-tv-extra',key('Forgot password?'),password?key('Hide Password'):row('netflix-tv-remember',key('✓'),create('span','Remember Email')));
  const controls=row('netflix-tv-controls',node(password?'Enter your password':'Enter your email address'),keyboard,actions,extra);
  const fields=row('netflix-tv-fields',...(password?[node(sample),row('netflix-tv-field',typed('••••••••'))]:[row('netflix-tv-field',typed(sample))]));
  if(password)fields.lastChild.prepend(create('span','Password (4-60 characters)','netflix-tv-placeholder'));
  scene.append(row('netflix-tv-entry',controls,fields));return scene;
 }
 function netflixDesktopScreen(mode,create){
  const scene=create('div',null,'netflix-desktop-scene');
  scene.dataset.scene=mode;scene.lang='en';scene.setAttribute('inert','');
  const span=(text,cls)=>create('span',text,cls);
  const target=(node,delay=0)=>{node.classList.add('netflix-desktop-target');node.style.setProperty('--click-delay',delay+'ms');return node;};
  const typed=text=>{const row=span(null,'netflix-desktop-typed');for(const [i,char] of [...text].entries()){const letter=span(char);letter.style.setProperty('--letter-delay',100+55*i+'ms');row.append(letter);}return row;};
  const sample='hesab@example.com';
  const help=open=>{
   const h=create('div',null,'netflix-desktop-help');
   const title=span('Get Help','netflix-desktop-help-label');title.dataset.open=String(open);
   h.append(mode==='code'?target(title):title);
   if(open){
    const list=create('ul');
    for(const [i,label] of ["I can't access this email right now",'Use password instead','Learn more about sign-in'].entries()){
     const li=create('li'),option=span(label);li.append(i===1?target(option):option);list.append(li);
    }
    h.append(list);
   }
   return h;
  };
  if(mode==='home'){
   const picture=create('img');picture.src='https://mirpanel.com/assets/netflix-guide-home.png';picture.alt='Netflix ana səhifəsi';picture.referrerPolicy='no-referrer';
   scene.append(picture,target(span('Sign In','netflix-desktop-home-signin')));
   return scene;
  }
  scene.append(create('header','NETFLIX','netflix-desktop-brand'));
  const main=create('div',null,'netflix-desktop-main');
  const button=(label,secondary=false)=>create('div',label,'netflix-desktop-button'+(secondary?' secondary':''));
  const account=()=>{const n=create('div',null,'netflix-desktop-account');n.append(span(sample),create('u','Change'));return n;};
  const notice=()=>create('p',"This page is protected by Google reCAPTCHA to ensure you're not a bot.",'netflix-desktop-notice');
  if(mode==='email'){
   const field=create('div',null,'netflix-desktop-field');field.append(span('Email or mobile number'),typed(sample));
   main.append(create('h3','Enter your info to sign in'),create('p','Or get started with a new account.','netflix-desktop-subtitle'),field,target(button('Continue'),1220),help(false),notice());
  }else if(mode==='code'||mode==='help'){
   const boxes=create('div',null,'netflix-desktop-code-boxes');for(let i=0;i<4;i++)boxes.append(span());
   const expiry=create('p','This code will expire in 15 minutes.','netflix-desktop-expiry');
   expiry.append(create('br'),"Didn't get a code? ",create('u','Resend code.'));
   main.append(create('h3','Enter the code we sent to your email'),account(),boxes,expiry,help(mode==='help'));
  }else{
   const field=create('div',null,'netflix-desktop-field');field.append(span('Password'),typed('••••••••'));
   main.append(create('h3','Enter your password'),account(),field,target(button('Sign In'),780),span('or','netflix-desktop-or'),button('Use Sign-in Code',true),help(false),notice());
  }
  scene.append(main);return scene;
 }
 function capcutScreen(mode,create){
  const screen=create('div',null,'capcut-demo capcut-demo-'+mode);
  screen.dataset.animation=mode;
  const icons={
   logo:'M4 5h16L4 19h16L4 5m0 4 16 6M20 9 4 15',
   user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
   video:'M3 6h18v12H3z M10 9l5 3-5 3z',
   photo:'M3 4h18v16H3z M4 17l5-6 4 4 3-3 5 5',
   mail:'M3 5h18v14H3z M3 6l9 7 9-7',
   back:'m14 5-7 7 7 7',
   search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
   edit:'m4 16 11-11 4 4L8 20H4v-4Zm9-9 4 4',
   share:'M13 4l8 7-8 7v-4c-5 0-8 2-10 5 0-7 3-11 10-11V4Z',
   lock:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5z',
   box:'M3 8l4-5h10l4 5v13H3V8Zm0 0h18m-12 5h6'
  };
  const icon=name=>{const n=create('span',null,'capcut-demo-icon');n.innerHTML=lineIcon(icons[name]);return n;};
  const label=(text,cls)=>create('span',text,cls);
  const row=(text,name,cls)=>{const n=create('div',null,cls);if(name)n.append(icon(name));n.append(label(text));return n;};
  const mark=(node,target)=>{node.dataset.capcutTarget=target;return node;};
  const type=(text,stars=false)=>{
   const out=create('span',null,'capcut-demo-typing');out.setAttribute('aria-label',stars?'Nümunə şifrə':text);
   [...text].forEach((char,i)=>{const n=label(char);n.setAttribute('aria-hidden','true');n.style.setProperty('--type-delay',(i*55+160)+'ms');out.append(n);});return out;
  };
  const brand=()=>row('CapCut','logo','capcut-demo-brand');
  if(mode==='ben'){
   const header=create('div',null,'capcut-demo-top');header.append(brand(),icon('search'));
   const hero=create('div',null,'capcut-demo-hero');hero.append(label('Video düzenleme'),create('strong','Başlayın'));
   const tools=create('div',null,'capcut-demo-tools');tools.append(row('Yeni video','video'),row('Fotoğraf düzenle','photo'));
   const nav=create('div',null,'capcut-demo-nav');nav.append(row('Düzenle','video'),row('Şablonlar','photo'),mark(row('Ben','user'),'ben'));
   screen.append(header,hero,tools,nav);
  }else if(mode==='sign-in'){
   screen.append(row('Oturum aç','back','capcut-demo-heading'),brand());
   const options=create('ol',null,'capcut-demo-options');
   for(const [i,name] of ["TikTok ile giriş yap","Google ile oturum aç","E-postayla giriş yapın","Facebook ile giriş yap","Apple ile oturum açın"].entries()){
    const li=create('li',null,'capcut-demo-option');
    if(i===2){li.append(icon('mail'));mark(li,'email-option');}
    li.append(label(name));options.append(li);
   }
   screen.append(options);
  }else if(mode==='email'||mode==='password'){
   screen.append(row('Oturum aç','back','capcut-demo-heading'),brand());
   const fields=create('div',null,'capcut-demo-fields');
   const email=create('div',null,'capcut-demo-field'),pass=create('div',null,'capcut-demo-field');
   email.append(label('E-posta'),mode==='email'?type('numune@example.com'):label('numune@example.com'));
   pass.append(label('Şifre'),mode==='password'?type('********',true):label('Şifreyi girin','capcut-demo-muted'));
   mark(mode==='email'?email:pass,mode);
   const next=create('div','Devam','capcut-demo-next');
   if(mode==='password')mark(next,'continue');
   fields.append(email,pass,next);screen.append(fields);
  }else{
   screen.append(icon('back'));
   const profile=create('div',null,'capcut-demo-profile');
   const avatar=label(null,'capcut-demo-avatar');avatar.append(icon('user'));
   const identity=create('div'),name=create('div',null,'capcut-demo-profile-name');
   name.append(create('strong','numune042'),mark(label('Pro','capcut-demo-pro'),'pro'));
   identity.append(name,label('ID: 10420001','capcut-demo-muted'));profile.append(avatar,identity);
   const stats=create('div',null,'capcut-demo-stats');
   for(const text of ['Takip edilenler','Takipçiler']){
    const stat=create('div');stat.append(create('strong','0'),label(text));stats.append(stat);
   }
   const actions=create('div',null,'capcut-demo-profile-actions'),share=create('span',null,'capcut-demo-option');
   share.append(icon('share'));actions.append(create('div','Profili düzenle','capcut-demo-option'),share);
   const profileTabs=create('div',null,'capcut-demo-profile-tabs'),favorites=label('Favoriler');
   favorites.append(icon('lock'));profileTabs.append(favorites,label('Beğenilen içerik'));
   screen.append(profile,stats,row('Biyografi ekle','edit','capcut-demo-bio'),actions,profileTabs,row('Henüz favori yok.','box','capcut-demo-empty'));
  }
  return screen;
 }
 function openGuide(trigger,accounts){
  const line=trigger.closest('.browser-order-line'),order=trigger.closest('[data-order-id]'),index=Number(line.querySelector('[data-order-info]').dataset.orderInfo),item=guideItems.get(order)?.[index];
  if(!item||guideDialog.open)return;
  const create=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
  const button=(label,action)=>{const b=create('button',label);b.type='button';b.onclick=action;return b;};
  const wrap=create('div',null,'browser-guide-frame'),header=create('header',null,'browser-guide-header'),title=create('h2',item.title);title.id='browserOrderGuideTitle';
  const identity=create('div');identity.append(title,create('p',item.planName));
  const close=button('×',()=>guideDialog.close());close.setAttribute('aria-label','Təlimatı bağla');
  const head=create('div',null,'browser-guide-identity');head.append(identity,close);
  const tabs=create('div',null,'browser-guide-tabs'),body=create('div',null,'browser-guide-body'),footer=create('footer');
  const deliveryStatus=accounts.querySelector('[data-delivery]')?null:accounts.querySelector('p')?.textContent;
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Təlimat bölmələri');
  footer.append(button('Bağla',()=>guideDialog.close()));
  let data=null,failed=false,active='steps',track='',step=0,autoplay=false,advanceTimer,phoneTouchStart,phoneTouchEnd,phoneTouchCancel,zoomRenderer,zoomPaused=false;
  const phoneShell=create('div',null,'browser-guide-handset'),phoneScreen=create('div',null,'browser-guide-handset-screen');
  phoneShell.append(phoneScreen);
  const capcutStage=create('div',null,'capcut-pc-stage'),scanSlot=create('div',null,'capcut-pc-scan-slot');
  const laptop=create('div',null,'netflix-laptop'),laptopScreen=create('div',null,'netflix-laptop-screen'),deck=create('div',null,'netflix-laptop-deck'),keys=create('div',null,'netflix-laptop-keyboard');
  for(let i=0;i<48;i++)keys.append(create('i'));
  deck.setAttribute('aria-hidden','true');deck.append(keys,create('div',null,'netflix-laptop-touchpad'));laptop.append(laptopScreen,deck);
  const tv=create('div',null,'netflix-tv'),tvScreen=create('div',null,'netflix-tv-screen'),remote=create('div',null,'netflix-tv-remote');
  remote.setAttribute('aria-hidden','true');remote.append(create('i'),create('b'),create('i'),create('i'));
  tv.append(tvScreen,create('div',null,'netflix-tv-feet'),remote);
  const info=button('Məlumat',()=>select('info')),how=button('Təlimat',()=>select('steps'));tabs.append(how,info);
  function select(mode){autoplay=false;active=mode;wrap.scrollTop=body.scrollTop=0;draw();}
  function draw(){
   clearTimeout(advanceTimer);
   if(data&&active==='steps'&&!Object.values(data.tracks||{}).some(steps=>Array.isArray(steps)&&steps.length))active='info';
   info.setAttribute('aria-pressed',String(active==='info'));how.setAttribute('aria-pressed',String(active==='steps'));
   if(failed){body.replaceChildren(create('p','Təlimat alınmadı.'),button('Yenidən cəhd et',loadGuide));return;}
   if(!data){const loading=create('p','Məlumat hazırlanır…');loading.setAttribute('role','status');body.replaceChildren(loading);return;}
   if(active==='info'){
    phoneScreen.replaceChildren();body.replaceChildren();
    if(data.information)body.append(create('div','İstifadə etməzdən əvvəl oxuyun','browser-guide-note'));
    body.append(data.information?renderInformation(data.information):create('p','Bu məhsul üçün məlumat əlavə edilməyib.','browser-guide-text'));return;
   }
   const tracks=Object.entries({general:'Ümumi addımlar',phone:data.tracks?.desktop?'Telefonla giriş':'Telefonda giriş',desktop:'Kompüterlə giriş',tv:'Televizorda giriş',desktopQr:'Kompüterdə QR ilə giriş'}).filter(([key])=>data.tracks?.[key]?.length);
   if(!tracks.length){body.replaceChildren(create('p','Bu paket üçün şəkilli təlimat əlavə edilməyib.'));return;}
   if(!tracks.some(([key])=>key===track))track=tracks[0][0];
   const choices=create('div',null,'browser-guide-choices');
   for(const [key,label] of tracks){
    const animation=data.tracks[key].find(step=>step.animation)?.animation;
    const title=key!=='phone'||!animation||animation.startsWith('netflix-')?label:
     /^(spotify|prime|chatgpt|surfshark|zoom)-/.test(animation)?'Telefonla giriş':'CapCut-a daxil ol';
    const b=button(title,()=>{autoplay=false;track=key;step=0;draw();});
    b.setAttribute('aria-pressed',String(track===key));choices.append(b);
   }
   const steps=data.tracks[track],current=steps[step],layout=create('div',null,'browser-guide-step');
   const capcutDesktop=track==='desktop'&&current.animation?.startsWith('capcut-desktop-');
   const desktop=capcutDesktop||track==='desktop'&&current.animation?.startsWith('netflix-desktop-');
   const television=track==='tv'&&current.animation?.startsWith('netflix-tv-');
   const compact=television||desktop||track==='phone'&&steps.some(item=>item.animation);
   if(compact)layout.classList.add('browser-guide-compact');
   const netflix=track==='phone'&&current.animation?.startsWith('netflix-');
   const spotify=track==='phone'&&current.animation?.startsWith('spotify-');
   const prime=track==='phone'&&current.animation?.startsWith('prime-');
   const chatgpt=track==='phone'&&current.animation?.startsWith('chatgpt-');
   const surfshark=track==='phone'&&current.animation?.startsWith('surfshark-');
   const zoom=track==='phone'&&current.animation?.startsWith('zoom-');
   const simulated=netflix||spotify||prime||chatgpt||surfshark||zoom;
   if(zoom)layout.classList.add('zoom-guide');
   if(surfshark)layout.classList.add('surfshark-guide');
   if(simulated||desktop||television)layout.classList.add('netflix-guide');
   const visual=create('div',null,'browser-guide-visual');
   const handset=simulated||track==='phone'&&['ben','sign-in','email','password','pro'].includes(current.animation)&&/^\/uploads\/guides\/capcut-mobile\/[1-5]\.png$/.test(current.image?.replace(/^https:\/\/mirpanel\.com(?=\/)/,'')||'');
   const steadyLayout=television&&body.contains(tv)?tv.closest('.browser-guide-step'):desktop&&body.contains(laptop)?laptop.closest('.browser-guide-step'):handset&&body.contains(phoneShell)?phoneShell.closest('.browser-guide-step'):null;
   if(television){
    layout.classList.add('netflix-desktop-guide','netflix-tv-guide');
    tvScreen.replaceChildren(netflixTvScreen(current.animation.slice('netflix-tv-'.length),create));
    if(!steadyLayout)visual.append(tv);
   }else if(desktop){
    layout.classList.add('netflix-desktop-guide');
    if(capcutDesktop){
     const scene=current.animation.slice('capcut-desktop-'.length);
     capcutStage.dataset.scene=scene;
     laptopScreen.replaceChildren(capcutDesktopScreen(scene,create));
     scanSlot.replaceChildren(...(scene==='scan'?[capcutScanPhone(create)]:[]));
     if(!steadyLayout){capcutStage.append(laptop,scanSlot);visual.append(capcutStage);}
    }else{
     laptopScreen.replaceChildren(netflixDesktopScreen(current.animation.slice('netflix-desktop-'.length),create));
     if(!steadyLayout)visual.append(laptop);
    }
   }else if(handset){
    visual.classList.add('browser-guide-visual-handset');
    phoneScreen.replaceChildren(zoom?zoomRenderer(current.animation):surfshark?surfsharkScreen(current.animation,create,lineIcon):chatgpt?chatgptScreen(current.animation,create):prime?primeScreen(current.animation,create):spotify?spotifyScreen(current.animation,create):netflix?netflixScreen(current.animation,create):capcutScreen(current.animation,create));
    phoneShell.classList.toggle('zoom-handset',zoom);
    if(zoom)phoneScreen.firstElementChild.dataset.paused=String(zoomPaused);
    phoneShell.classList.toggle('netflix-handset',simulated);
    phoneShell.classList.toggle('spotify-handset',spotify);
    phoneShell.classList.toggle('prime-handset',prime);
    phoneShell.classList.toggle('chatgpt-handset',chatgpt);
    phoneShell.classList.toggle('surfshark-handset',surfshark);
    if(!steadyLayout)visual.append(phoneShell);
   }else
   try{
    const u=new URL(current.image,location.origin);
    if((u.protocol==='https:'||u.origin===location.origin)&&!u.username&&!u.password){
     const img=create('img');img.src=u.href;img.alt='Addım '+(step+1);img.referrerPolicy='no-referrer';
     const frame=create('div',null,'browser-guide-phone');
     frame.append(img);
     if(['ben','sign-in','email','password','pro'].includes(current.animation)){
      frame.dataset.animation=current.animation;
      const highlight=create('span',null,'browser-guide-highlight');
      highlight.setAttribute('aria-hidden','true');frame.append(highlight);
      if(current.animation==='email'||current.animation==='password'){
       const typing=create('span',current.animation==='email'?'numune@example.com':'********','browser-guide-typing');
       typing.setAttribute('aria-hidden','true');frame.append(typing);
      }
      if(current.animation==='password')frame.append(create('span',null,'browser-guide-continue'));
     }
     img.addEventListener('error',()=>visual.replaceChildren(create('span','Şəkil açıla bilmədi.')),{once:true});
     visual.append(frame);
    }
   }catch{}
   const details=create('div');
   const description=create('p',current.description,'browser-guide-text'+(handset?' capcut-demo-description':''));description.setAttribute('aria-live','polite');
   if(compact){
    const number=create('strong',String(step+1),'browser-guide-step-number');
    number.setAttribute('aria-label','Addım '+(step+1)+' / '+steps.length);
    description.prepend(number);
   }else details.append(create('strong','Addım '+(step+1)+' / '+steps.length,'browser-guide-note'));
   const nav=create('div',null,'browser-guide-controls');
   const go=(index,focus)=>{
    if(index<0||index>=steps.length)return;
    autoplay=false;step=index;draw();
    if(focus)body.querySelector('.browser-guide-controls button'+focus+':not(:disabled),.browser-guide-controls button:not(:disabled)')?.focus({preventScroll:true});
   };
   const back=button('‹ Əvvəlki',()=>go(step-1,':first-child')),next=button('Növbəti ›',()=>go(step+1,':last-child'));
   if(zoom){back.textContent='‹ Əvvəlki';next.textContent='Növbəti ›';back.setAttribute('aria-label','Əvvəlki');next.setAttribute('aria-label','Növbəti');}
   else if(surfshark){back.textContent='Geri';next.textContent='Növbəti';}
   else if(compact){
    for(const [arrow,icon,label] of [[back,'‹','Əvvəlki'],[next,'›','Növbəti']]){
     const glyph=create('span',handset?null:icon);
     if(handset)glyph.innerHTML=lineIcon(arrow===back?'m15 5-7 7 7 7':'m9 5 7 7-7 7');
     glyph.setAttribute('aria-hidden','true');
     arrow.replaceChildren(glyph);arrow.setAttribute('aria-label',label);
    }
   }
   back.disabled=step===0;next.disabled=step===steps.length-1;
   nav.append(back,next);details.append(description,nav);
   if(zoom){
    details.append(create('span','Addım '+(step+1)+' / '+steps.length,'zoom-step-count'));
    if(current.animation==='zoom-webmail'){
     const link=create('a','Webmail-i aç','zoom-webmail');link.href='https://tinyhost.shop';link.target='_blank';link.rel='noopener noreferrer';details.append(link);
    }
    const tools=create('div',null,'zoom-tools');
    const replay=button('Təkrar göstər',()=>{const fresh=zoomRenderer(current.animation);fresh.dataset.paused=String(zoomPaused);phoneScreen.replaceChildren(fresh);});
    const pause=button(zoomPaused?'Animasiyanı davam etdir':'Animasiyanı dayandır',()=>{zoomPaused=!zoomPaused;phoneScreen.firstElementChild.dataset.paused=String(zoomPaused);pause.textContent=zoomPaused?'Animasiyanı davam etdir':'Animasiyanı dayandır';pause.setAttribute('aria-pressed',String(zoomPaused));});
    pause.setAttribute('aria-pressed',String(zoomPaused));tools.append(replay,pause);details.append(tools,create('small','Nümunə ekranlar · Bu bələdçi hesabınıza daxil olmur və poçtunuzu oxumur.','netflix-guide-note'));
   }
   if(steps.length>1&&!surfshark&&!zoom){
    const dots=create('div',null,'browser-guide-dots');dots.setAttribute('role','group');dots.setAttribute('aria-label','Təlimat addımları');
    steps.forEach((_,index)=>{
     const dot=button('',()=>{go(index);body.querySelector('.browser-guide-dots [aria-current="step"]')?.focus({preventScroll:true});});
     dot.setAttribute('aria-label','Addım '+(index+1));
     if(index===step)dot.setAttribute('aria-current','step');
     dots.append(dot);
    });
    const play=button(autoplay?'Dayandır':'Avtomatik göstər',()=>{
     autoplay=!autoplay;
     if(autoplay&&step===steps.length-1)step=0;
     draw();body.querySelector('.browser-guide-play')?.focus({preventScroll:true});
    });
    play.className='browser-guide-play';
    if(simulated)details.append(create('small',prime?'Nümunə ekran · Məlumatı yalnız rəsmi Prime Video tətbiqində daxil edin.':chatgpt&&['chatgpt-authenticator','chatgpt-code'].includes(current.animation)?'Bu, işləməyən nümunədir. Həqiqi 2FA açarını paylaşmayın; onu etibar etdiyiniz doğrulama tətbiqində saxlayın.':'Düymələrin dili və görünüşü cihazınıza görə fərqlənə bilər.','netflix-guide-note'));
    if(compact){
     const icon=create('span',autoplay?'Ⅱ':'▶');icon.setAttribute('aria-hidden','true');play.prepend(icon);
     next.before(dots);details.append(play);
    }else details.append(dots,play);
    let touch;
    const swipeStart=e=>{touch=e.touches.length===1?{clientX:e.touches[0].clientX,clientY:e.touches[0].clientY}:null;};
    if(simulated){
     if(phoneTouchStart)phoneShell.removeEventListener('touchstart',phoneTouchStart);
     phoneTouchStart=swipeStart;phoneShell.addEventListener('touchstart',phoneTouchStart,{passive:true});
    }
    else layout.addEventListener('touchstart',swipeStart,{passive:true});
    if(simulated){
     if(phoneTouchCancel)phoneShell.removeEventListener('touchcancel',phoneTouchCancel);
     phoneTouchCancel=()=>{touch=null;};phoneShell.addEventListener('touchcancel',phoneTouchCancel);
    }else layout.addEventListener('touchcancel',()=>{touch=null;});
    const swipeEnd=e=>{
     if(!touch||!e.changedTouches.length)return;
     const {clientX,clientY}=e.changedTouches[0],dx=clientX-touch.clientX,dy=clientY-touch.clientY;
     touch=null;
     if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.3)go(step+(dx<0?1:-1));
    };
    if(simulated){
     if(phoneTouchEnd)phoneShell.removeEventListener('touchend',phoneTouchEnd);
     phoneTouchEnd=swipeEnd;phoneShell.addEventListener('touchend',phoneTouchEnd,{passive:true});
    }
    else layout.addEventListener('touchend',swipeEnd,{passive:true});
   }
   if(steadyLayout){steadyLayout.lastElementChild.replaceWith(details);
    steadyLayout.dispatchEvent(new CustomEvent('guide-step-changed'));
   }
   else{
    layout.append(visual,details);body.replaceChildren(choices,layout);
    if(handset&&deliveryStatus)body.append(create('p',deliveryStatus,'browser-guide-delivery-status browser-guide-handset-status'));
   }
   if(autoplay&&step<steps.length-1)advanceTimer=setTimeout(()=>{
    if(!guideDialog.open||!guideDialog.isConnected)return;
    step++;autoplay=step<steps.length-1;draw();
    },simulated||desktop||television?5000:4200);
  }
  async function loadGuide(){
   const turn=++guideTurn;failed=false;draw();
   try{const result=await api('my-orders/'+encodeURIComponent(order.dataset.orderId)+'/guide/'+index);
    if(Object.values(result.tracks||{}).some(steps=>steps.some(s=>s.animation?.startsWith('zoom-')))){
     const [module]=await Promise.all([import('/zoom-guide.mjs?v=zoom-phone-1'),new Promise((resolve,reject)=>{
      let link=document.querySelector('link[data-zoom-guide-style]');if(link?.sheet){resolve();return;}
      if(!link){link=document.createElement('link');link.rel='stylesheet';link.href='/zoom-guide.css?v=zoom-phone-1';link.dataset.zoomGuideStyle='';document.head.append(link);}
      const timer=setTimeout(()=>{link.remove();reject(new Error('Guide style timeout'));},10000);
      link.addEventListener('load',()=>{clearTimeout(timer);resolve();},{once:true});link.addEventListener('error',()=>{clearTimeout(timer);link.remove();reject(new Error('Guide style unavailable'));},{once:true});
     })]);zoomRenderer=module.zoomScreen;
    }
    if(turn===guideTurn&&guideDialog.open){data=result;draw();}}
   catch(e){if(turn!==guideTurn||!guideDialog.open)return;if(e.status===401||e.status===403){gate();return;}failed=true;draw();}
  }
  header.append(head,tabs);
  if(deliveryStatus)header.append(create('p',deliveryStatus,'browser-guide-delivery-status'));
  wrap.append(header,body,footer);guideDialog.replaceChildren(wrap);root.after(guideDialog);
  guideDialog.addEventListener('close',()=>{autoplay=false;phoneScreen.replaceChildren();clearTimeout(advanceTimer);guideTurn++;guideDialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});},{once:true});
  guideDialog.showModal();void loadGuide();
 }
 on(root,'click',e=>{
  const image=e.target.closest('[data-order-image]');
  if(image){
   e.preventDefault();e.stopPropagation();
   const order=image.closest('[data-order-id]'),data=orderData.get(order);if(!data)return;
   const index=Number(image.dataset.orderImage),images=productImages(data.items);if(!images[index])return;
   selectedProducts.set(data.o.id,index);
   const stack=order.querySelector('.browser-order-image-stack'),template=document.createElement('template');template.innerHTML=photos(data.o,data.items);
   stack.replaceWith(template.content.firstElementChild);
   order.querySelector('[data-order-image="'+index+'"]')?.focus({preventScroll:true});
   order.querySelectorAll('[data-order-line]').forEach(line=>line.classList.toggle('is-selected-product',Number(line.dataset.orderLine)===images[index].line));
   orderMarkup.set(order,card(data.o,data.items));return;
  }
  const deliveryGuide=e.target.closest('[data-delivery-guide]');
  if(deliveryGuide){
   e.preventDefault();
   return openGuide(deliveryGuide,deliveryGuide.closest('.browser-order-instructions'));
  }
  const info=e.target.closest('[data-order-info]');
  if(info)return openGuide(info,info.closest('.browser-order-line').querySelector('.browser-order-instructions'));
  const support=e.target.closest('[data-order-support]');
  if(support)return kit.openSupport('Sifariş № '+support.dataset.orderSupport+': ');
  const playerCopy=e.target.closest('[data-copy-player-id]');
  if(playerCopy){const box=playerCopy.closest('.browser-order-player'),status=box.querySelector('[data-player-copy-status]');void kit.copyText(box.querySelector('[data-player-id]').textContent).then(()=>{if(life.signal.aborted)return;status.textContent='Kopyalandı';clearTimeout(copyTimers.get(box));copyTimers.set(box,setTimeout(()=>{status.textContent='';},1800));}).catch(()=>{if(!life.signal.aborted)status.textContent='Kopyalanmadı. Yenidən cəhd edin.';});return;}
  const retry=e.target.closest('[data-retry-delivery]');if(retry)void loadDelivery(retry.closest('[data-delivery]'),true);
 });
 root.addEventListener('click',async e=>{const b=e.target.closest('[data-receipt]');if(!b||b.disabled)return;const run=generation;b.disabled=true;try{const d=await api('my-orders/'+encodeURIComponent(b.dataset.receipt)+'/receipt');if(run!==generation)return;const u=new URL(d.url);if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co'))throw Error();content.replaceChildren();const view=document.createElement(d.mime==='application/pdf'?'iframe':'img');view.src=u.href;view.referrerPolicy='no-referrer';if(view.tagName==='IMG')view.alt='Sifarişin ödəniş çeki';else{view.title='Ödəniş çeki PDF';view.setAttribute('sandbox','allow-same-origin');}content.append(view);dialog.showModal();}catch(e){if(run!==generation)return;if(e.status===401||e.status===403)return void gate();error.textContent=e.status===410?'Çek artıq mövcud deyil':'Çeki açmaq mümkün olmadı. Yenidən cəhd edin.';error.hidden=false;}finally{b.disabled=false;}},{signal:life.signal});
 document.getElementById('browserReceiptClose').onclick=()=>dialog.close();dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});dialog.addEventListener('close',()=>content.replaceChildren());
 on(root,'keydown',e=>{
  const image=e.target.closest('[data-order-image]');if(!image||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();const order=image.closest('[data-order-id]'),data=orderData.get(order),images=productImages(data?.items||[]);if(!images.length)return;
  const current=selectedProducts.get(order.dataset.orderId)||0;
  const next=e.key==='Home'?0:e.key==='End'?images.length-1:(current+(e.key==='ArrowRight'?1:-1)+images.length)%images.length;
  image.dataset.orderImage=String(next);image.click();
 });
 on(window,'focus',()=>{if(loaded&&!document.hidden)void load(false,true);});
 const start=()=>{clearInterval(timer);timer=setInterval(()=>{if(loaded&&!document.hidden&&!dialog.open&&!guideDialog.open)load(false,true);},15000);};
 on(window,'mirpanel:account',e=>{const uid=e.detail?.user_id||e.detail?.id;if(!uid||accountId&&uid!==accountId)gate();else if(!loaded)load();});
 on(window,'storage',e=>{if(e.key==='mirpanel.auth.signedOut')gate();});
 // Keep revealed data in this verified document until sign-out or account change.
 on(document,'visibilitychange',()=>{
  if(!document.hidden){
   root.querySelectorAll('[data-order-id][open]').forEach(showAccounts);
   if(loaded&&!guideDialog.open)void load(false,true);
  }else{root.querySelectorAll('[data-order-id]').forEach(order=>{clearCustomerInputs(order);clearDeliveryView(order);});content.replaceChildren();if(dialog.open)dialog.close();}
 });
 const dispose=()=>{clearInterval(timer);clear();life.abort();};
 on(window,'pagehide',e=>{root.querySelectorAll('[data-order-id]').forEach(clearCustomerInputs);if(e.persisted)clearInterval(timer);else dispose();});
 on(window,'pageshow',e=>{if(e.persisted){start();void load(false,true);}});
 Promise.all([presentationModule,kitModule]).then(([presentation,parts])=>{
  if(life.signal.aborted)return;
  ({orderPresentation}=presentation);kit=parts;kit.ensureDesign('/account-design.css?v=ms-1');kit.watchPictures(root,life.signal);root.classList.add('mpa');
  start();if(options.initial)paint(options.initial);load(false,!!options.initial);
 }).catch(()=>{if(!life.signal.aborted){error.textContent='Sifarişlər yüklənmədi. Səhifəni yeniləyin.';error.hidden=false;}});
// Info requests (Problem bildir) also show on /hesab → Sifarişlərim, not only on /sifarislerim.
 if(!document.querySelector('meta[name="customer-view-mode"]')&&!window.mirpanelOrderInfoRequest&&!document.querySelector('script[data-order-info-request]')){const sc=document.createElement('script');sc.src='/order-info-request.js?v=cb-1';sc.defer=true;sc.dataset.orderInfoRequest='';document.head.append(sc);}
window.mirpanelPageDispose=dispose;return dispose;
 };if(!window.mirpanelNavigationMounting&&!window.mirpanelAccountMounting)window.mountBrowserOrders();
})();
