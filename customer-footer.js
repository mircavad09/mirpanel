(()=>{
 if(!document.querySelector('.site-header')||document.querySelector('#customerFooter'))return;
 if(!document.querySelector('[data-customer-footer-style]')){
  const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='/customer-footer.css?v=footer-icons-20261129';sheet.dataset.shellPersistent='';sheet.dataset.customerFooterStyle='';document.head.append(sheet);
 }else document.querySelector('[data-customer-footer-style]').href='/customer-footer.css?v=footer-icons-20261129';
 const footer=document.createElement('footer');footer.id='customerFooter';footer.dataset.shellPersistent='';
 const paths={headset:'M4 14v-3a8 8 0 0 1 16 0v3M4 12H2v7h5v-7H4Zm16 0h2v7h-5v-7h3Zm0 7c0 3-3 3-6 3',clock:'M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',message:'M4 4h16v12H9l-5 4V4Z',phone:'M7 3H3c0 10 8 18 18 18v-4l-5-2-2 2-7-7 2-2-2-5Z',shield:'m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4Zm-4 10 3 3 5-6',chart:'M4 3v18h17M8 16v-4m5 4V8m5 8V5',bolt:'m13 2-9 12h7l-1 8 10-13h-8l1-7Z',percent:'m5 19 14-14M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-3a8 8 0 0 1 16 0v3',key:'M14 10a5 5 0 1 0-4 4l4 4h3v3h4v-4l-7-7Z',megaphone:'m3 9 17-5v16L3 15V9Zm4 7 2 6h4l-2-5',box:'m12 3 9 5v9l-9 5-9-5V8l9-5Zm-9 5 9 5 9-5M12 13v9',spark:'m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z',compare:'M8 3v18M16 3v18M3 7h10m-3-3 3 3-3 3M11 17h10m-3-3 3 3-3 3',tag:'M3 3h8l10 10-8 8L3 11V3Zm4 4h.01',system:'M8 8h8v8H8V8ZM8 2v6m8-6v6M8 16v6m8-6v6M2 8h6m8 0h6M2 16h6m8 0h6',wallet:'M3 6h17v15H3V6Zm0 0V3h14v3m-1 7h4v4h-4v-4'};
 const icon=name=>`<svg class="customer-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
 const line=(name,label)=>icon(name)+`<span>${label}</span>`;
 footer.innerHTML=`
 <div class="customer-footer-inner">
  <section class="customer-footer-support" aria-labelledby="footerSupportTitle">
   <div><h2 id="footerSupportTitle">${line('headset','Sualınız var? Operatora yazın.')}</h2><p>${icon('clock')}<span>Hər gün 11:00–01:00 · Bakı vaxtı. Sifarişlə bağlı müraciətdə sifariş nömrəsini göstərin.</span></p></div>
   <button class="customer-footer-cta" type="button" data-footer-support aria-haspopup="dialog">${line('message','Operatora yaz')}</button>
   <a href="/elaqe">${line('phone','Əlaqə səhifəsi')}</a>
  </section>
  <ul class="customer-footer-facts">
   <li><strong>${line('shield','2024-dən fəaliyyət göstərir')}</strong></li>
   <li id="footerCompleted" hidden></li>
   <li><strong>${line('bolt','Anında avtomatik təhvil')}</strong><small>Yalnız bu imkanın göstərildiyi məhsullarda</small></li>
   <li><strong>${line('percent','Komissiyasız ödəniş')}</strong><small>MirPanel əlavə komissiya tutmur</small></li>
  </ul>
  <div class="customer-footer-columns">
   <section><h2><a href="/">MirPanel.com</a></h2><p>Azərbaycanda rəqəmsal hesablar, abunəliklər, proqram lisenziyaları və oyun paketləri bir yerdə.</p></section>
   <section><h2>Kəşf et</h2><ul>
    <li><a href="/mehsul">${line('user','Hesablar və abunəliklər')}</a></li>
    <li><a href="/mehsul?search=Adobe">${line('key','Proqram lisenziyaları')}</a></li>
    <li><a href="/mehsul?search=TikTok">${line('megaphone','Marketinq həlləri')}</a></li>
    <li><a href="/mehsul">${line('box','Rəqəmsal məhsullar və alətlər')}</a></li>
    <li><a href="/elaqe#elaqe-destek">${line('spark','AI promptları')}</a><a class="customer-footer-request" href="/elaqe#elaqe-destek">${line('message','Operatora sorğu')}</a></li>
    <li><a href="/elaqe#elaqe-destek">${line('compare','Hansını almalı? Müqayisələr')}</a></li>
   </ul></section>
   <section><h2>Üstünlüklərimiz</h2><ul><li>${line('bolt','Sürətli təhvil')}</li><li>${line('shield','Etibarlı xidmət')}</li><li>${line('headset','Canlı dəstək')}</li><li>${line('tag','Sərfəli qiymətlər')}</li><li>${line('system','Avtomatlaşdırılmış sistem')}</li><li><a href="/qrup">${line('message','Qrup/Söhbət')}</a></li></ul></section>
   <section><h2>Əlaqə</h2><p><a href="tel:+994515243545">${line('phone','+994 51 524 35 45')}</a></p><p>${line('clock','Hər gün 11:00–01:00 · Bakı vaxtı')}</p><p class="customer-footer-methods-label">Ödəniş imkanları</p>
    <ul class="customer-footer-methods" aria-label="Ödəniş imkanları"><li>${line('wallet','MirPanel balansı')}</li><li data-transfer hidden>${line('phone','Bank köçürməsi')}</li></ul>
    <small>Mövcud üsullar ödəniş seçimində göstərilir. Apple Pay və Google Pay uyğun cihaz və brauzer tələb edir.</small>
   </section>
  </div>
  <div class="customer-footer-end"><span>© ${new Date().getFullYear()} MirPanel · Bütün hüquqlar qorunur</span><a href="/sertler">${line('shield','Şərtlər')}</a><a href="/sertler#sertler-10">${line('shield','Məxfilik')}</a></div>
 </div>`;
 const balance=document.querySelector('#shopApp.shop-wallet-page');
 if(balance)(balance.closest('#sitePageContent')||balance).after(footer);
 else document.body.append(footer);
 document.body.classList.add('has-customer-footer');
 footer.querySelector('[data-footer-support]').addEventListener('click',()=>{const toggle=document.getElementById('aiSupportToggle');if(toggle){if(toggle.getAttribute('aria-expanded')!=='true')toggle.click();}else location.assign('/elaqe#elaqe-destek');});
 fetch('/api/payments/storefront',{credentials:'omit',signal:AbortSignal.timeout(10000)}).then(r=>r.ok?r.json():null).then(data=>{footer.querySelector('[data-transfer]').hidden=!Array.isArray(data?.banks)||!data.banks.length;}).catch(()=>{});
 fetch('/api/payments/epoint/status',{credentials:'omit',signal:AbortSignal.timeout(10000)}).then(r=>r.ok?r.json():null).then(data=>{
  for(const [method,label]of Object.entries({card:'Visa / Mastercard','apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',m10:'m10'}))if(data?.methods?.[method]===true){const li=document.createElement('li');li.innerHTML=line('wallet',label);footer.querySelector('.customer-footer-methods').append(li);}
 }).catch(()=>{});
 let countBusy=false;async function refreshCompleted(){if(countBusy||document.hidden)return;countBusy=true;try{const r=await fetch('https://mirpanel-frankfurt.onrender.com/api/completed-orders',{signal:AbortSignal.timeout(10000),cache:'no-store'});if(!r.ok)return;const data=await r.json();if(!Number.isSafeInteger(data.completedOrders)||data.completedOrders<0)return;const item=footer.querySelector('#footerCompleted');item.innerHTML=`<strong>${line('chart',String(data.completedOrders).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+'+ tamamlanmış sifariş')}</strong>`;item.hidden=false;}catch{}finally{countBusy=false;}}
 void refreshCompleted();setInterval(refreshCompleted,30000);window.addEventListener('focus',refreshCompleted);
})();
