// Team panel dictionary. Urdu and Hindi use English where a translation is unavailable.
// The customer site and the owner admin are not translated.
(()=>{
 const D={
  // Support chat v3 (composer, reply, quick replies) and the sidebar settings item
  'settings.nav':['Tənzimləmələr','Settings'],
  'chat.emoji':['Emoji','Emoji'],
  'chat.attach':['Fayl əlavə et','Attach file'],
  'chat.templates':['Hazır mesajlar','Quick replies'],
  'chat.quickNew':['+ Yeni','+ New'],
  'chat.assistantName':['MirPanel köməkçisi','MirPanel assistant'],
  'chat.templateSearch':['Axtar…','Search…'],
  'chat.templateNone':['Hazır mesaj tapılmadı','No quick replies found'],
  'chat.replyTo':['Cavab','Reply to'],
  'chat.reply':['Cavab ver','Reply'],
  'chat.customer':['Müştəri','Customer'],
  'chat.staff':['Əməkdaş','Agent'],
  'chat.order':['Sifariş bildirişi','Order notice'],
  // Support v4: personal quick replies, list search, tabs, list time stamps
  'chat.personalAdd':['+ Əlavə et','+ Add'],
  'chat.personalEdit':['Redaktə et','Edit'],
  'chat.personalDelete':['Sil','Delete'],
  'chat.personalSave':['Saxla','Save'],
  'chat.personalCancel':['Ləğv et','Cancel'],
  'chat.personalPlaceholder':['Şəxsi hazır cavab (maks. 500 simvol)','Personal quick reply (max 500 characters)'],
  'support.search':['Ad, e-poçt və ya sifariş nömrəsi','Name, e-mail or order number'],
  'support.searchNone':['Axtarışa uyğun yazışma tapılmadı.','No conversations match the search.'],
  'support.tabAll':['Hamısı','All'],
  'support.tabUnread':['Oxunmamışlar','Unread'],
  'support.tabNew':['Yeni müştərilər','New customers'],
  'support.tabOrdered':['Sifariş edənlər','Customers with orders'],
  'time.yesterday':['Dünən','Yesterday'],
  'time.daysAgo':['{n} gün əvvəl','{n} days ago'],
  'time.weekAgo':['1 həftə əvvəl','1 week ago'],
  // Support v5: images, list ticks, customer presence
  'presence.online':['Onlayn','Online'],
  'presence.lastSeen':['Son görülmə','Last seen'],
  'chat.read':['Oxundu','Read'],
  'tchat.nav':['Komanda çatı','Team chat'],'tchat.title':['Komanda çatı','Team chat'],'tchat.lang':['Mənim dilim','My language'],'tchat.placeholder':['Komandaya yazın…','Write to the team…'],'tchat.send':['Göndər','Send'],'tchat.today':['Bu gün','Today'],'tchat.yesterday':['Dünən','Yesterday'],'tchat.pick':['Çat dilinizi seçin (sonra yalnız sahib dəyişə bilər)','Choose your chat language (later only the owner can change it)'],'tchat.failed':['tərcümə alınmadı','translation failed'],'tchat.empty':['Hələ mesaj yoxdur. İlk mesajı siz yazın.','No messages yet. Write the first one.'],'tchat.close':['Bağla','Close'],'tchat.error':['Mesaj göndərilmədi.','Message not sent.'],'tchat.you':['Siz','You'],'reason.noAccess':['Hesaba giriş yoxdur','No access to the account'],
  'chat.delivered':['Çatdırıldı','Delivered'],
  'chat.imageOpen':['Şəkli aç','Open image'],
  'chat.imageClose':['Bağla','Close'],
  'chat.imageCopy':['Kopyala','Copy'],
  'chat.imageDownload':['Yüklə','Download'],
  'chat.imageOk':['Şəkil kopyalandı','Image copied'],
  'chat.imageHint':['Şəkli saxlamaq üçün barmağınızı basıb saxlayın','Press and hold the image to save it'],
  'chat.imageFail':['Kopyalama alınmadı','Copy failed'],
  // Panel chrome
  'panel.title':['Komanda paneli','Team panel'],
  'role.staff':['İşçi','Staff'],
  'role.seller':['Satıcı','Seller'],
  'lang.label':['Dil','Language'],
  'settings.open':['Tənzimləmələr','Settings'],
  'settings.title':['Profil tənzimləmələri','Profile settings'],
  'settings.firstName':['Göstərilən ad','Display name'],
  'settings.lastName':['Soyad','Last name'],
  'settings.avatar':['Profil şəkli','Profile photo'],
  'settings.avatarHint':['JPG, PNG və ya WEBP, maksimum 2 MB. Müştəri yalnız ad və şəkli görür.','JPG, PNG or WEBP, up to 2 MB. Customers see only your name and photo.'],
  'settings.save':['Saxla','Save'],
  'settings.saved':['Saxlanıldı.','Saved.'],
  'settings.upload':['Şəkli yüklə','Upload photo'],
  'settings.uploaded':['Şəkil yeniləndi.','Photo updated.'],
  'settings.tooLarge':['Şəkil maksimum 2 MB ola bilər.','The photo can be up to 2 MB.'],
  'settings.badType':['Yalnız JPG, PNG və ya WEBP şəkil yükləyin.','Upload a JPG, PNG or WEBP image only.'],
  'common.close':['Bağla','Close'],
  'common.cancel':['Ləğv et','Cancel'],
  'common.send':['Göndər','Send'],
  'common.error':['Əməliyyat alınmadı.','The action failed.'],
  'common.loading':['Yüklənir…','Loading…'],
  'server.waking':['Server oyanır…','Server is waking up…'],
  'server.down':['Server hazırda cavab vermir. Bir az sonra yenidən cəhd edin.','The server is not responding. Please try again shortly.'],
  // Login
  'login.title':['MirPanel · Komanda girişi','MirPanel · Team sign-in'],
  'login.showPassword':['Şifrəni göstər','Show password'],
  'login.hidePassword':['Şifrəni gizlət','Hide password'],
  'login.subtitle':['İşçi və satıcı girişi','Staff and seller sign-in'],
  'login.user':['Ad','Username'],
  'login.password':['Şifrə','Password'],
  'login.submit':['Daxil ol','Sign in'],
  'login.checking':['Yoxlanılır...','Checking...'],
  'login.failed':['Giriş alınmadı.','Sign-in failed.'],
  'login.owner':['Sahib girişi →','Owner sign-in →'],
  // Problem report
  'problem.open':['Problem bildir','Report a problem'],
  'problem.title':['Problem bildir','Report a problem'],
  'problem.hint':['Sifariş ləğv olunmur və pul qaytarılmır. Müştəriyə bildiriş gedir, status “Müştəridən geri dönüş gözlənilir” olur.','The order is not cancelled and no money is refunded. The customer is notified and the status becomes “Waiting for customer”.'],
  'problem.reason':['Səbəb','Reason'],
  'problem.note':['Qeyd','Note'],
  'problem.submit':['Bildir','Report'],
  'problem.sent':['Müştəriyə bildiriş göndərildi','Customer notified'],
  'problem.sending':['Göndərilir…','Sending…'],
  'problem.duplicate':['Bildiriş artıq göndərilib — müştərinin cavabı gözlənilir.','Already sent — waiting for the customer.'],
  'problem.noCustomer':['Status dəyişdi, amma sifariş müştəri hesabına bağlı deyil — bildiriş getmədi.','Status changed, but the order is not linked to a customer account — no notice was sent.'],
  'problem.customerUpdated':['Müştəri məlumatı yenilədi','Customer updated the details'],
  'problem.deliveryLocked':['Müştəri cavab verənə qədər təhvil bağlıdır.','Delivery is locked until the customer answers.'],
  'reason.password':['Şifrəniz yanlışdır','Your password is incorrect'],
  'reason.email':['E-poçt yanlışdır','Email is incorrect'],
  'reason.active':['Premium hələ aktivdir','Premium is still active'],
  'reason.code':['Təsdiq kodu tələb edir','Verification code required'],
  'reason.other':['Digər','Other'],
  'actor.completed':['Tamamladı','Completed by'],
  'actor.reported':['Problem bildirdi','Reported by'],
  'brand.admin':['Admin','Admin'],'brand.staff':['İşçi','Staff'],'brand.seller':['Satıcı','Seller'],
  'problem.ownerNotice':['Problem bildirildi','Problem reported'],
  'status.waiting_customer':['Müştəridən geri dönüş gözlənilir','Waiting for customer response'],
  'status.customer_updated':['Təsdiq gözlənilir','Waiting for confirmation'],
  'status.updatedBadge':['Müştəri məlumatı yenilədi','Customer updated the details'],
  // Support
  'support.templates':['Hazır mesajlar','Quick replies'],
  'support.assistant':['MirPanel köməkçisi','MirPanel assistant']
 };
 // Admin shell phrases the team sees (menus, buttons, statuses, filters, empty states, notices).
 const PHRASES=[
  ['Göndərəndə söhbət sizə keçəcək','Sending assigns the chat to you'],['Cavabı ləğv et','Cancel reply'],['Mesaja cavab ver','Reply to message'],['Emoji seç','Choose emoji'],['Hazır mesajlar','Quick replies'],['İş saatı','Working hours'],['Onlayn','Online'],['Oflayn','Offline'],
  ['Sifarişlər','Orders'],['Canlı dəstək','Live support'],['İstifadəçilər','Users'],['Balans müraciətləri','Balance requests'],['Hazır hesab stoku','Ready account stock'],
  ['Çıxış','Sign out'],['Çıxış et','Sign out'],['Menyu','Menu'],['Axtar','Search'],['Axtarış','Search'],['Yenilə','Refresh'],['Bağla','Close'],['Saxla','Save'],['Ləğv et','Cancel'],['Göndər','Send'],['Təsdiq et','Confirm'],['Rədd et','Reject'],['Bəli','Yes'],['Xeyr','No'],['Geri','Back'],['Növbəti','Next'],['Əvvəlki','Previous'],['Hamısı','All'],['Filtr','Filter'],['Filtrlər','Filters'],['Sıfırla','Reset'],
  ['Gözləyən','Pending'],['Gözləyir','Pending'],['Hazırlanır','Preparing'],['Təhvil gözlənilir','Awaiting delivery'],['Tamamlandı','Completed'],['Tamamlanıb','Completed'],['Ləğv edilib','Cancelled'],['Rədd edilib','Rejected'],
  ['Təhvil et','Deliver'],['Problem bildir','Report a problem'],['Ətraflı','Details'],['Müştəri','Customer'],['Məhsul','Product'],['Paket','Plan'],['Say','Quantity'],['Tarix','Date'],['Status','Status'],['Məbləğ','Amount'],['Ödənilən məbləğ','Amount paid'],
  ['Məlumat gözlənilir','Waiting for customer'],['Təsdiq gözlənilir','Waiting for confirmation'],['Müştəri məlumatı yenilədi','Customer updated the details'],
  ['Sifariş tapılmadı.','No orders found.'],['Gözləyən sifariş yoxdur.','No pending orders.'],['Məlumat yoxdur','No data'],['Yüklənir…','Loading…'],['Yüklənir...','Loading...'],
  ['Mesajınızı yazın...','Write your message...'],['Mesaj yazın...','Write a message...'],['Yazışma seçin','Select a conversation'],['Götür','Take'],['Ötür','Transfer'],['Bağlanıb','Closed'],['Açıq','Open'],
  ['Hazır mesajlar','Quick replies'],['MirPanel köməkçisi','MirPanel assistant'],['Tənzimləmələr','Settings'],
  ['Bildiriş səsini aktiv et','Enable notification sound'],['Səsi sına','Test sound'],['Dəstək işçisi dəvət et','Invite a support worker'],['İşçinin e-poçtu','Worker e-mail'],['İstifadəçinin gözündən bax','View as the user'],['Dəvət linki yarat','Create invite link'],
  ['Son 30 dəqiqədə aktiv','Active in the last 30 minutes'],['Qadağan olunmuş','Banned'],['Ad, e-poçt və üzv ID-si','Name, e-mail or member ID'],['İstifadəçi','User'],['Endirim və qiymətlər','Discounts and prices'],['Xərclənib','Spent'],['Aktivlik qeydə alınmayıb','No activity recorded'],
  ['Admin təsdiqi gözlənilir —','Waiting for admin approval —'],['Admin təsdiqi gözlənilir','Waiting for admin approval'],['Təhvil gözlənilir ·','Awaiting delivery ·'],['Gözləyən sifarişlər','Pending orders'],['Sifariş ID-si','Order ID'],['971 və ya MP-XXXXXX','971 or MP-XXXXXX'],
  ['Bütün məhsullar','All products'],['Bütün müddətlər','All durations'],['Bütün banklar','All banks'],['Bu gün','Today'],['Dünən','Yesterday'],['Cari ay','This month'],['Keçən ay','Last month'],['Son 12 ay','Last 12 months'],['Xüsusi tarix','Custom date'],['Bütün tarixlər','All dates'],['Bütün vaxt','All time'],['Bütün dövr','All time'],
  ['Müddət','Period'],['Sıralama','Sort'],['Ən yeni','Newest'],['Ən köhnə','Oldest'],['Məhsullar','Products'],['Tətbiq et','Apply'],['Status üçün paylaş','Share status'],
  ['Satış stoku —','Sales stock —'],['Satış stoku','Sales stock'],['Satış miqdarı','Sales quantity'],['Satış stokunu saxla','Save sales stock'],['Ödəniş təsdiqlənəndə avtomatik təhvil','Automatic delivery after payment approval'],['Bağlı','Off'],['Açıq','On'],
  ['Hazır hesab bitdikdə də sifariş qəbul et — 15–30 dəqiqə','Accept orders even when ready accounts run out — 15–30 minutes'],['Təhvil seçimini saxla','Save delivery option'],['Müştəriyə təqdim ediləcək hazır mesaj','Ready message for the customer'],['Məlumat və təlimat keçidini əlavə et','Add information and guide link'],['Hazır mesajı saxla','Save ready message'],
  ['Hesabı sil','Delete account'],['Hesabın e-poçtu','Account e-mail'],['Hesabın şifrəsi','Account password'],['+ Yeni hesab əlavə et','+ Add new account'],['Hesabları və təhvil ayarını saxla','Save accounts and delivery setting'],['Məhsullar üzrə hazır stok','Ready stock by product'],['Təmizlə','Clear'],['Bu seçimə uyğun sifariş tapılmadı.','No orders match this selection.'],
  ['Balans və elektron ödənişlər','Balance and electronic payments'],['Göndərilməmiş kart rezervləri','Unsent card reservations'],['Rezervləri yenilə','Refresh reservations'],['Üsul qeydə alınmayıb','Method not recorded'],['Ödəniş əməliyyatları','Payment transactions'],['Çek','Receipt'],['Təsdiqlənəcək məbləğ (₼)','Amount to approve (₼)'],['Təsdiqlə','Approve'],['E-poçt göndərişlərinə nəzarət','E-mail delivery monitor'],['Siyahını yenilə','Refresh list']
,
  // v3: order list / card, users, balance requests, stock, live support (phone + desktop)
  ['Təhvil növbəsi, ödənilmiş yeniləmələr və sifariş tarixçəsi.','Delivery queue, paid renewals and order history.'],['Ödəniş üsulu','Payment method'],['Elektron ödəniş','Electronic payment'],['Ödəniş təsdiqlənib','Payment confirmed'],
  ['Ödənilib — təhvil gözlənilir','Paid — awaiting delivery'],['Ödənilib — stok və təhvil yoxlaması gözlənilir','Paid — stock and delivery check pending'],['Epinby balansı gözlənilir','Waiting for Epinby balance'],['Gözləyir — provayder nəticəsi gözlənilir','Pending — waiting for the provider'],['İcra olunur','Processing'],['Ödənilib','Paid'],['Yoxlanılır','Checking'],
  ['Bu paket hazır hesab tələb edir; uyğun stok və etibarlı rezerv üzrə təhvil gözlənilir.','This plan needs a ready account; delivery waits for matching stock and a valid reservation.'],
  ['Kopyala','Copy'],['Kopyalandı','Copied'],['Ətraflı və əməliyyatlar','Details and actions'],['Onlayn','Online'],['Profilə bax','View profile'],['Profil şəklimi dəyiş','Change my profile photo'],['Tez istifadə olunanlar','Frequently used'],
  ['Səs açıq paneldə işləyir; gizli tabda brauzer məhdudlaşdıra bilər. Bağlı panel və sönülü cihaz üçün ayrıca Push/OS mexanizmi qoşulmayıb.','Sound works while the panel is open; a hidden tab may be limited by the browser. There is no separate push/OS alert for a closed panel or a switched-off device.'],
  ['Bağlantı kəsilib; əvvəlki göstəricilər saxlanır, bərpa gözlənilir.','Connection lost; previous figures are kept, waiting to reconnect.'],['Canlı dəstək · səs','Live support · sound'],
  ['Sifariş statusları','Order statuses'],['Sifariş məhsulları','Order products'],['Sifariş maliyyəsi','Order finances'],['Sifariş səhifələri','Order pages'],['Şəxsi yazışma','Private conversation'],
  ['Bu seçimlər ödəniş təsdiqi deyil. Müddətə görə bağlanmır; yalnız lazım olmayan seçimi bağlayın.','These options are not a payment approval. They do not close by time; close only the option you do not need.'],
  ['Balans artımı','Balance top-up'],['Əl ilə köçürmə — admin təsdiqi','Manual transfer — admin approval'],['Yaradılıb:','Created:'],['Komissiya tarifi qeyd edilməyib','Commission rate not recorded'],['Ödəniş məqsədi','Payment purpose'],['Dövr','Period'],['Tamamlanmış ödəniş sənədi yoxdur','No completed payment document'],['Mədaxil səhifələri','Income pages'],['Məktub vəziyyəti','Letter status'],['Məktub əməliyyatları','Letter actions'],
  ['Müştəri sifarişləri üçün hazır təhvil mətnlərini və satış stokunu idarə edin.','Manage ready delivery texts and sales stock for customer orders.'],['Hazır mesaj məhsulun bütün paketləri üçün istifadə olunur.','The ready message is used for every plan of the product.'],['Seçilmiş paketin hazır hesabları','Ready accounts of the selected plan'],
  ['Boş = limitsiz; 0 = stokda yoxdur; 1–10000 = həmin say qədər stok.','Empty = unlimited; 0 = out of stock; 1–10000 = that much stock.'],['Satış stoku məhsul üzrə ortaqdır.','Sales stock is shared across the product.'],['Seçilmiş paketə aiddir. Mövcud satış limitini və satışın bağlı olmasını dəyişmir.','Applies to the selected plan. Does not change the current sales limit or a closed sale.'],['Bütün paketlər üzrə sifarişə ayrılmamış hazır hesablar.','Ready accounts not reserved for an order, across all plans.'],
  ['Filtrlər','Filters'],['Menyunu bağla','Close menu'],['Balans və mühasibatlıq','Balance and accounting'],['Məhsul idarəetməsi','Product management'],['Sayt məzmunu','Site content'],['Sistem','System'],
  ['Müştəriyə bildiriş göndərildi','Customer notified'],['Göndərilir…','Sending…'],['Təhvil et','Deliver'],['Provayder','Provider'],['Müştəri məlumatları','Customer details'],['Sifariş məlumatları','Order details']
 ];
 // Phrases with a number or a trailing value.
 const PATTERNS=[[/^Hamısı · (\d+)$/,'All · $1'],[/^Alıcılar · (\d+)$/,'Buyers · $1'],[/^Cavabsız · (\d+)$/,'Unanswered · $1'],[/^Oxunmamışlar · (\d+)$/,'Unread · $1'],[/^Yeni müştərilər · (\d+)$/,'New customers · $1'],[/^Sifariş edənlər · (\d+)$/,'Customers with orders · $1'],[/^Təhvil gözlənilir · (\d+)$/,'Awaiting delivery · $1'],[/^Gözləyən sifarişlər (\d+)$/,'Pending orders $1'],[/^Satış stoku — (.+)$/,'Sales stock — $1'],[/^Admin təsdiqi gözlənilir — (.+)$/,'Waiting for admin approval — $1']];
 // v3: counters, paging, labels with numbers (plural-aware).
 const pl=(n,one,many)=>n+' '+(Number(n)===1?one:many);
 PATTERNS.push(
  [/^(\d+) nəticə göstərilir\.?$/,(m,n)=>pl(n,'result','results')+' shown.'],
  [/^Bütün tarixçə üzrə ID axtarışı · (\d+) nəticə göstərilir\.?$/,(m,n)=>'ID search in the full history · '+pl(n,'result','results')+' shown.'],
  [/^Səhifə (\d+) \/ (\d+) · (\d+) sifariş$/,(m,a,b,n)=>'Page '+a+' / '+b+' · '+pl(n,'order','orders')],
  [/^Səhifə (\d+) \/ (\d+)$/,'Page $1 / $2'],[/^Səhifə (\d+) · (\d+)$/,'Page $1 · $2'],
  [/^(·\s*)?(\d+) ədəd qalıb$/,(m,d,n)=>(d||'')+n+' left'],
  [/^Üzv ID-si · (#?\d+)$/,'Member ID · $1'],[/^Son aktivlik · (.+)$/,'Last activity · $1'],[/^Son aktivlik$/,'Last activity'],
  [/^(.+) sifariş nömrəsini kopyala$/,'Copy order number $1'],[/^Sifariş № ?(.+)$/,'Order № $1'],[/^(.+) sifarişini seç$/,'Select order $1'],
  [/^Sifarişlər, (\d+) gözləyən sifariş$/,(m,n)=>'Orders, '+pl(n,'pending order','pending orders')],[/^(.+) — sifarişlər$/,'$1 — orders'],
  [/^Əməliyyat №(\d+)$/,'Transaction №$1'],[/^(\d+) əməliyyat$/,(m,n)=>pl(n,'transaction','transactions')],[/^Tamamlanıb: (.+)$/,'Completed: $1'],[/^Yaradılıb: (.+)$/,'Created: $1'],
  [/^MirPanel-də ödəniş təsdiqi · (.+) \(Bakı vaxtı\)$/,'Payment confirmed in MirPanel · $1 (Baku time)'],[/^(.+) \(Bakı vaxtı\)$/,'$1 (Baku time)'],
  [/^(\d+) ödənilmiş sifariş təhvil gözləyir\.$/,(m,n)=>pl(n,'paid order','paid orders')+' awaiting delivery.'],
  [/^Filtrlər ([▾▴])$/,'Filters $1'],[/^(\d+) aktiv filtr$/,(m,n)=>pl(n,'active filter','active filters')],
  [/^Müştəri məlumatı yenilədi · №(\d*)$/,'Customer updated the details · №$1'],
  [/^Ödənilən məbləğ:? ?(.*)$/,(m,v)=>'Amount paid'+(v?': '+v:'')]
 );
 const STOCK_TEXT=new Map([
  ['Məhsul və paket','Product and plan','پروڈکٹ اور پیکیج','उत्पाद और पैकेज'],
  ['Məhsul','Product','پروڈکٹ','उत्पाद'],['Paket','Plan','پیکیج','पैकेज'],
  ['Satışda:','On sale:','فروخت کے لیے:','बिक्री पर:'],['Hazır hesab:','Ready accounts:','تیار اکاؤنٹس:','तैयार खाते:'],['Satılıb:','Sold:','فروخت شدہ:','बेचे गए:'],
  ['Limitsiz','Unlimited','لامحدود','असीमित'],
  ['Neçə ədəd satılsın?','How many can be sold?','کتنے فروخت کیے جائیں؟','कितनी इकाइयाँ बेची जाएँ?'],
  ['Boş = limitsiz · 0 = satış dayanır','Blank = unlimited · 0 = stop sales','خالی = لامحدود · 0 = فروخت بند','खाली = असीमित · 0 = बिक्री बंद'],
  ['Saxla','Save','محفوظ کریں','सहेजें'],['Bağla','Close','بند کریں','बंद करें'],
  ['Avtomatik təhvil','Automatic delivery','خودکار ترسیل','स्वचालित डिलीवरी'],
  ['Bu ayarı yalnız admin dəyişir','Only an admin can change this setting','صرف ایڈمن یہ ترتیب تبدیل کر سکتا ہے','सिर्फ़ एडमिन यह सेटिंग बदल सकता है'],
  ['Ödəniş təsdiqlənən kimi hazır hesab müştəriyə göndərilir.','Send a ready account as soon as payment is confirmed.','ادائیگی کی تصدیق ہوتے ہی تیار اکاؤنٹ گاہک کو بھیجا جاتا ہے۔','भुगतान की पुष्टि होते ही तैयार खाता ग्राहक को भेजा जाता है।'],
  ['Saxlanılır…','Saving…','محفوظ ہو رہا ہے…','सहेज रहे हैं…'],['✓ saxlandı','✓ Saved','✓ محفوظ ہو گیا','✓ सहेजा गया'],
  ['Təhvil ayarı saxlanılmadı.','Delivery setting could not be saved.','ترسیل کی ترتیب محفوظ نہیں ہو سکی۔','डिलीवरी सेटिंग सहेजी नहीं जा सकी।'],
  ['Müştəriyə göndəriləcək mesaj','Message to send to the customer','گاہک کو بھیجا جانے والا پیغام','ग्राहक को भेजा जाने वाला संदेश'],
  ['bütün paketlər üçün','for all plans','تمام پیکیجز کے لیے','सभी पैकेज के लिए'],
  ['🔗 Təlimat keçidi əlavə et','🔗 Add instructions link','🔗 ہدایات کا لنک شامل کریں','🔗 निर्देश का लिंक जोड़ें'],
  ['Mesajı saxla','Save message','پیغام محفوظ کریں','संदेश सहेजें'],
  ['Hesab əlavə et','Add account','اکاؤنٹ شامل کریں','खाता जोड़ें'],
  ['📋 Çoxlu hesabı birdən yapışdır','📋 Paste multiple accounts','📋 کئی اکاؤنٹس ایک ساتھ پیسٹ کریں','📋 कई खाते एक साथ पेस्ट करें'],
  ['Cədvələ doldur','Fill table','ٹیبل بھریں','तालिका भरें'],['E-poçt','Email','ای میل','ईमेल'],['Şifrə','Password','پاس ورڈ','पासवर्ड'],['Otaq','Room','روم','रूम'],['PIN','PIN','پن','पिन'],
  ['E-poçt, şifrə','Email, password','ای میل، پاس ورڈ','ईमेल, पासवर्ड'],['E-poçt, şifrə, otaq, PIN','Email, password, room, PIN','ای میل، پاس ورڈ، روم، پن','ईमेल, पासवर्ड, रूम, पिन'],
  ['Sil','Delete','حذف کریں','हटाएँ'],['Sətiri sil','Remove row','قطار حذف کریں','पंक्ति हटाएँ'],['+ Sətir əlavə et','+ Add row','+ قطار شامل کریں','+ पंक्ति जोड़ें'],
  ['Bu hesab artıq stokdadır','This account is already in stock','یہ اکاؤنٹ پہلے سے اسٹاک میں ہے','यह खाता पहले से स्टॉक में है'],['Yeni hesab əlavə edilmədi.','No new account was added.','کوئی نیا اکاؤنٹ شامل نہیں ہوا۔','कोई नया खाता नहीं जोड़ा गया।'],['Hesabları stoka əlavə et','Add accounts to stock','اکاؤنٹس اسٹاک میں شامل کریں','खातों को स्टॉक में जोड़ें'],
  ['Stokdakı hesablar','Accounts in stock','اسٹاک میں اکاؤنٹس','स्टॉक में खाते'],
  ['Axtar: e-poçt, sifariş, otaq, PIN','Search: email, order, room, PIN','تلاش: ای میل، آرڈر، روم، پن','खोजें: ईमेल, ऑर्डर, रूम, पिन'],
  ['Hazır və satılmış hesabları axtar','Search ready and sold accounts','تیار اور فروخت شدہ اکاؤنٹس تلاش کریں','तैयार और बेचे गए खाते खोजें'],
  ['Təmizlə','Clear','صاف کریں','साफ़ करें'],['Satışa hazır','Ready for sale','فروخت کے لیے تیار','बिक्री के लिए तैयार'],
  ['Satılan və müştəriyə bağlanan','Sold and assigned','فروخت شدہ اور منسلک','बेचे गए और ग्राहक से जुड़े'],
  ['Satışa hazır olmayan','Not ready for sale','فروخت کے لیے تیار نہیں','बिक्री के लिए तैयार नहीं'],
  ['Satışa hazır hesab yoxdur.','No accounts ready for sale.','فروخت کے لیے کوئی اکاؤنٹ تیار نہیں۔','बिक्री के लिए कोई खाता तैयार नहीं है।'],
  ['Google Sheets sinxronizasiyası','Google Sheets sync','گوگل شیٹس ہم وقت سازی','Google Sheets सिंक'],
  ['Gözləyən sinxronizasiya yoxdur.','No sync pending.','کوئی ہم وقت سازی زیر التوا نہیں۔','कोई सिंक लंबित नहीं है।'],
  ['Redaktə et','Edit','ترمیم کریں','संपादित करें'],['Hesabı yenilə','Update account','اکاؤنٹ اپ ڈیٹ کریں','खाता अपडेट करें'],
  ['İdarə et','Manage','انتظام کریں','प्रबंधित करें'],
  ['Sətirlər cədvələ dolduruldu.','Rows filled into the table.','ٹیبل میں قطاریں بھر دی گئیں۔','तालिका में पंक्तियाँ भर दी गईं।'],
  ['Bir dəfəyə ən çox 20 sətir əlavə edin.','Add at most 20 rows at a time.','ایک بار میں زیادہ سے زیادہ 20 قطاریں شامل کریں۔','एक बार में अधिकतम 20 पंक्तियाँ जोड़ें।']
 ].map(([az,...translations])=>[az,translations]));
 const REGISTRY_TEXT=new Map([
  ['Netflix hesabları','Netflix accounts','نیٹ فلکس اکاؤنٹس','नेटफ्लिक्स खाते'],
  ['Hesab reyestri','Account registry','اکاؤنٹ رجسٹر','खाता रजिस्टर'],
  ['🔄 Hesablar avtomatik yenilənir','🔄 Accounts renew automatically','🔄 اکاؤنٹس خودکار طور پر تجدید ہوتے ہیں','🔄 खाते अपने आप नवीनीकृत होते हैं'],
  ['Netflix hesabını “Hazır hesab stoku”na əlavə edin. Bu Gmail siyahıda varsa, bitmə tarixi avtomatik bu gündən +30 gün olur.','Add the Netflix account to “Ready account stock”. If the Gmail is already listed, its expiry automatically moves to 30 days from today.','نیٹ فلکس اکاؤنٹ تیار اسٹاک میں شامل کریں۔ اگر جی میل پہلے سے درج ہے تو میعاد آج سے 30 دن بعد ہو جائے گی۔','नेटफ्लिक्स खाते को तैयार स्टॉक में जोड़ें। अगर जीमेल पहले से दर्ज है, तो उसकी समाप्ति आज से 30 दिन बाद हो जाएगी।'],
  ['Gmail, müştəri ID və ya ad','Gmail, customer ID or name','جی میل، کسٹمر آئی ڈی یا نام','जीमेल, ग्राहक आईडी या नाम'],
  ['Axtarış','Search','تلاش','खोज'],['Filtr','Filter','فلٹر','फ़िल्टर'],['Hamısı','All','سب','सभी'],
  ['Bitənlər','Expired','میعاد ختم','समाप्त'],['Boş otağı olanlar','With rooms ready for sale','خالی روم والے','खाली कमरे वाले'],
  ['Bitib','Expired','میعاد ختم','समाप्त'],['3 gün içində bitir','Expires within 3 days','3 دن میں ختم','3 दिनों में समाप्त'],
  ['Aktiv hesab','Active accounts','فعال اکاؤنٹس','सक्रिय खाते'],['Boş otaq','Rooms ready for sale','خالی روم','खाली कमरे'],
  ['Bitib · {date}','Expired · {date}','میعاد ختم · {date}','समाप्त · {date}'],
  ['{days} gün qalıb · {date}','{days} days left · {date}','{days} دن باقی · {date}','{days} दिन बाकी · {date}'],
  ['Tarix məlum deyil','Date unknown','تاریخ نامعلوم','तारीख अज्ञात'],
  ['Son yenilənmə: {date} · {actor} (stokdan)','Last renewed: {date} · {actor} (from stock)','آخری تجدید: {date} · {actor} (اسٹاک سے)','अंतिम नवीनीकरण: {date} · {actor} (स्टॉक से)'],
  ['Son yenilənmə: {date} · Admin (əl ilə)','Last renewed: {date} · Admin (manual)'],
  ['Son yenilənmə: {date} · Admin (stok tarixçəsi)','Last renewed: {date} · Admin (stock history)'],
  ['Müştəri ID','Customer ID','کسٹمر آئی ڈی','ग्राहक आईडी'],['Otaq','Room','روم','कमरा'],['PIN','PIN','پن','पिन'],['Müştəri adı','Customer name','کسٹمر کا نام','ग्राहक का नाम'],
  ['Boş — satışda','Available — on sale','خالی — فروخت کے لیے','खाली — बिक्री पर'],['Satışda deyil','Not on sale','فروخت کے لیے نہیں','बिक्री पर नहीं'],
  ['Kopyala','Copy','کاپی کریں','कॉपी करें'],['Kopyalandı','Copied','کاپی ہو گیا','कॉपी हुआ'],['Admin','Admin','ایڈمن','एडमिन'],
  ['Kopyalama alınmadı.','Could not copy.','کاپی نہیں ہو سکی۔','कॉपी नहीं हो सका।'],
  ['Hesab tapılmadı.','No account found.','کوئی اکاؤنٹ نہیں ملا۔','कोई खाता नहीं मिला।'],
  ['Hesab reyestri yüklənmədi. Yenidən cəhd edin.','Account registry could not load. Try again.','اکاؤنٹ رجسٹر لوڈ نہیں ہوا۔ دوبارہ کوشش کریں۔','खाता रजिस्टर लोड नहीं हुआ। फिर कोशिश करें।']
 ].map(([az,...translations])=>[az,translations]));
 const EXTRA=[
  ['Maya dəyəri və qazanc','Cost & profit'],['Netflix hesabları','Netflix accounts'],
  ['Hesabat ayı (Bakı vaxtı)','Report month (Baku time)'],['Bu ay','This month'],['Satış sayı','Sales count'],['Ümumi dövriyyə','Total revenue'],['Maya','Cost'],['Xalis mənfəət','Net profit'],
  ['Məhsul axtarışı','Search products'],['Vəziyyət','Status'],['Kateqoriya','Category'],['Yalnız maya dəyəri qeyd edilməyənlər','Only plans without a cost'],
  ['Plan','Plan'],['Satış qiyməti ($)','Sale price ($)'],['Admin qiyməti yazmayıb','Admin has not set a price'],['Maya dəyəri ($)','Cost ($)'],['Bir satışdan mənfəət','Profit per sale'],['Mənfəət faizi','Profit margin'],['Son yenilənmə','Last updated'],
  ['Yadda saxla','Save'],['Hamısını yadda saxla','Save all'],['Yadda saxlanıldı.','Saved.'],['Aktiv','Active'],['Deaktiv','Inactive'],
  ['Məzənnə yüklənmədi','Exchange rate unavailable'],['USD dəyərini düzgün yazın.','Enter a valid USD amount.'],
  ['⏳ Gözləyən sifarişlər','⏳ Pending orders'],['✓ Bu gün tamamlananlar','✓ Completed today'],['☰ Ümumi sifarişlər','☰ All orders'],['⊗ Ləğv edilənlər','⊗ Cancelled orders'],
  ['Sifariş ID-si','Order ID'],['Bank','Bank'],['Müddət','Period'],['Bütün tarixlər','All dates'],['Cari ay','This month'],['Keçən ay','Last month'],['Sıralama','Sort'],['Ən yeni','Newest'],['Ən köhnə','Oldest'],['Tətbiq et','Apply'],
  ['Dövriyyə','Revenue'],['Mənfəət','Profit'],['Bu günün hesabatı','Today’s report'],['Məhsul və plan üzrə ətraflı hesabat','Report by product and plan'],['Aylıq arxiv','Monthly archive'],['Məlumat yoxdur.','No data.'],['Ay','Month'],['Ləğv edildi','Cancelled'],
  ['Satış qiymətim','My sale price'],['Mayam','My cost'],['Mayanı yazın','Enter your cost'],['Qiymətsiz','Unpriced'],['Ləğv edən qeydə alınmayıb','Cancellation initiator not recorded'],['Səbəb qeydə alınmayıb.','No reason recorded.'],
  ['Bütün məhsullar','All products'],['Bütün planlar','All plans'],['Bütün banklar','All banks'],['Bu seçimə uyğun sifariş tapılmadı.','No orders match these filters.'],
  ['Admin ləğv etdi','Cancelled by admin'],['Müştəri ləğv etdi','Cancelled by customer'],['Sistem ləğv etdi','Cancelled by system'],
  ['Sifariş ID-si kopyalandı.','Order ID copied.'],['Sifariş ID-si kopyalanmadı.','Could not copy order ID.'],
  ['Bütün paketlər üzrə sifarişə ayrılmamış hazır hesablar.','Unassigned ready accounts across all plans.'],['Məhsullar üzrə hazır stok','Ready stock by product'],['Satışa hazır hesab yoxdur.','No accounts ready for sale.'],
  ['Saxlanılır…','Saving…'],['Hazır mesaj saxlanıldı.','Quick reply saved.'],['Satış stoku saxlanıldı.','Sales stock saved.'],['Təhvil ayarı saxlanıldı.','Delivery setting saved.'],
  ['Hesabın e-poçtunu yazın.','Enter the account email.'],['Hesabın şifrəsini yazın.','Enter the account password.'],['PIN 4 rəqəm olmalıdır.','PIN must contain four digits.'],['Hər hesab üçün e-poçt və şifrə yazın.','Enter an email and password for every account.'],
  ['Otaq stoku bazada hələ aktiv deyil.','Room stock is not yet available.'],['Eni dəyiş','Resize'],
  ['Bitmə tarixi','Expiry date'],['Bitmə tarixini saxla','Save expiry date'],['Netflix hesabının bitmə tarixi','Netflix account expiry date'],['Dəyişikliyi saxla','Save changes'],['Hesabı redaktə et','Edit account'],['Müştəriyə bağla','Assign to customer'],
  ['Faylı sil','Remove file'],['Fayl yüklənir','Uploading file'],['Göndərildi','Sent'],['İlkin mesaja keç','Go to original message'],['Əməkdaş qoşuldu','Agent joined'],
  ['E-poçt','Email'],['Soyad','Last name'],['Ad','Name'],['Son yenilənmə','Last updated'],
  ['Gözləyən sifarişlər','Pending orders'],['Bu gün tamamlananlar','Completed today'],['Ümumi sifarişlər','All orders'],['Ləğv edilənlər','Cancelled orders'],
  ['Tamamlanmış sifariş','Completed order'],['Məhsul mayası','Product cost'],['Ödənilən','Paid'],['Mənim mayam','My cost'],['Təxmini mənfəət','Estimated profit'],
  ['Gmail yönləndirmə','Gmail forwarding'],['Gözləyənlər','Pending'],['Paket adı tapılmadı','Plan name not found'],
  ['Şifrəni göstər','Show password'],['Hesabı sil','Remove account'],['Hesab yeniləndi.','Account updated.'],['Seçin…','Select…'],
  ['Əlavə edilmə tarixi məlum deyil','Date added unknown'],['Əlavə edilib:','Added:'],['E-poçtsuz hesablar','Accounts without email'],['Hesab siyahısının səhifələri','Account list pages'],
  ['Satılıb / müştəriyə bağlı','Sold / assigned to a customer'],['Satışa hazır deyil','Not ready for sale'],['Hazır','Ready'],['Hesab','Account'],
  ['Hesabat cavabı natamamdır. Yenidən cəhd edin.','The report response was incomplete. Try again.'],['Yenidən cəhd et','Try again'],
  ['İşçi siyahısı yüklənmədi.','Could not load the staff list.'],
  ['Balans və elektron ödənişlər','Balance and electronic payments'],['Göndərilməmiş kart rezervləri','Unsubmitted card reservations'],
  ['Rezervləri yenilə','Refresh reservations'],['Üsul qeydə alınmayıb','Method not recorded'],['E-poçt göndərişlərinə nəzarət','Email delivery monitor'],['Siyahını yenilə','Refresh list'],
  ['Ödəniş hesabatı yüklənmədi. Köhnə məbləğlər cari nəticə kimi göstərilmir.','The payment report could not load. Previous amounts are not shown as current results.'],
  ['✨ AI köməkçi','✨ AI assistant'],['✨ AI hazırda əlçatan deyil','✨ AI is unavailable'],['Söhbəti bitir','End chat'],['Söhbət siyahısına qayıt','Back to conversations'],
  ['Müştərinin sifarişlərinə bax','View customer orders'],['Qonaq müraciəti: sifariş sahibini hesab girişi təsdiqləmədən sifariş məlumatı açılmır.','Guest conversation: the customer must sign in to access order details.'],
  ['Mesajı kopyala','Copy message'],['Kopyalama alınmadı','Could not copy'],['Söhbəti götür','Take conversation'],['Üzərimə götür','Assign to me']
 ];
 Object.assign(D,{
  'error.forbidden':['Bu bölmə sizə açıq deyil.',"You don't have access to this section."],
  'error.session':['Sessiya bitib. Yenidən daxil olun.','Session expired. Sign in again.'],
  'error.validation':['Daxil etdiyiniz məlumatları yoxlayın.','Check the information you entered.'],
  'error.conflict':['Məlumat dəyişib. Yenidən cəhd edin.','The information changed. Try again.'],
  'error.notFound':['Məlumat tapılmadı.','Not found.'],
  'lang.failed':['Dil hesabda saxlanılmadı. Yenidən cəhd edin.','Language was not saved. Try again.']
  ,'settings.email':['E-poçt','Email']
 });
 for(const [k,az,en] of [
  ['title','Tənzimləmələr','Settings'],['profile','Profil','Profile'],['email','E-poçt bildirişləri','Email notifications'],
  ['alerts','Bildirişlər','Alerts'],['emailCard','E-poçt','Email'],['test','Sınaq göndər','Send test'],
  ['statusLanguage','Vəziyyət və dil','Status & language'],['languageLabel','Dil','Language'],
  ['verifiedBadge','✓ təsdiqlənib','✓ Verified'],['stockAlert','📦 Stok bitib','📦 Out of stock'],
  ['chatAlert','Yeni çat mesajı','New chat message'],['devices','Cihazlar','Devices'],
  ['sounds','Panel səsləri','Panel sounds'],['status','İş vəziyyəti','Work status'],['language','Dil və valyuta','Language & currency'],
  ['security','Təhlükəsizlik','Security'],['close','Bağla','Close'],['firstName','Ad','First name'],['login','Giriş adı','Login'],['role','Rol','Role'],
  ['gmail','Gmail ünvanınız','Your Gmail'],['verify','Saxla və təsdiqlə','Save & verify'],
  ['testEmail','Sınaq məktubu göndər','Send test email'],['newOrder','🛒 Yeni sifariş','🛒 New order'],['stock','📦 Hesab / stok','📦 Account / stock'],
  ['expiry','⏰ Hesabın bitməsi','⏰ Account expiry'],['daily','📊 Gündəlik xülasə','📊 Daily summary'],['threshold','Stok həddi','Stock threshold'],
  ['orderSound','Yeni sifariş səsi','New order sound'],['chatSound','Yeni çat mesajı səsi','New chat message sound'],
  ['online','Onlayn','Online'],['busy','Məşğul','Busy'],['offline','Oflayn','Offline'],['currency','İkinci valyuta','Second currency'],['none','Yoxdur','None'],
  ['currentPassword','Cari şifrə','Current password'],['newPassword','Yeni şifrə','New password'],
  ['changePassword','Şifrəni dəyiş','Change password'],['signout','Digər bütün cihazlardan çıx','Sign out on all other devices'],
  ['verified','Ünvan təsdiqlənib.','Address verified.'],['unverified','Bildirişlər üçün ünvanı təsdiqləyin.','Verify the address before receiving notifications.'],
  ['verificationSent','Təsdiq məktubu göndərildi.','Verification email sent.'],['testSent','Sınaq məktubu göndərildi.','Test email sent.'],['saved','Saxlanıldı.','Saved.'],
  ['TEAM_SETTINGS_FORBIDDEN','Bu ayara girişiniz yoxdur.','You cannot access this setting.'],['TEAM_SETTINGS_INVALID','Dəyərləri yoxlayın.','Check the settings.'],
  ['TEAM_SETTINGS_INVALID_EMAIL','E-poçt ünvanını yoxlayın.','Enter a valid email address.'],
  ['TEAM_SETTINGS_INVALID_PASSWORD','Yeni şifrə 10–200 simvol olmalıdır.','Use a new password of 10–200 characters.'],
  ['TEAM_SETTINGS_WRONG_PASSWORD','Cari şifrə yanlışdır.','The current password is incorrect.'],
  ['TEAM_SETTINGS_VERIFY_INVALID','Təsdiq keçidi yanlışdır, işlədilib və ya müddəti bitib.','The verification link is invalid, used, or expired.'],
  ['TEAM_SETTINGS_NOT_VERIFIED','Əvvəl ünvanı təsdiqləyin.','Verify your email address first.'],
  ['TEAM_SETTINGS_RATE_LIMIT','Cəhd limiti dolub. Sonra yenidən cəhd edin.','Too many attempts. Try again later.'],
  ['TEAM_SETTINGS_MAIL_FAILED','Məktub göndərilmədi.','Could not send the email.'],
  ['TEAM_SETTINGS_UNAVAILABLE','Ayarlar hazırda əlçatan deyil.','Settings are currently unavailable.'],
  ['TEAM_SESSION_REQUIRED','Sessiya bitib. Yenidən daxil olun.','Your session expired. Sign in again.'],
  ['pending','⏳ Gözləyən','⏳ Pending'],['completedToday','✓ Bu gün tamamlanan','✓ Completed today'],['allOrders','☰ Bütün sifarişlər','☰ All orders'],['cancelled','✕ Ləğv edilən','✕ Cancelled'],
  ['awaiting','⏳ Təhvil gözlənilir','⏳ Awaiting delivery'],['delivered','✓ Təhvil verildi','✓ Delivered'],['info','Məlumat gözlənilir','Waiting for customer'],['cancelledBadge','Ləğv edildi','Cancelled'],
  ['sales','Satış','Sales'],['cost','Maya','Cost'],['profit','Mənfəət','Profit'],['by','Təhvil etdi:','by'],['order','sifariş','order'],['orders','sifariş','orders']
 ])D['team.settings.'+k]=[az,en];
 for(const [k,az,en] of [
  ['pending','Gözləyir','Pending'],['today','Bu gün','Delivered today'],['all','Hamısı','All orders'],['cancelled','Ləğv','Cancelled'],
  ['waitingCustomer','Müştəridən geri dönüş gözlənilir','Waiting for customer response'],['search','Sifariş №','Order number'],
  ['allProducts','Bütün məhsullar','All products'],['orderCount','Sifariş sayı','Orders'],['sales','Satış','Sale'],['cost','Maya','Cost'],['profit','Qazanc','Profit'],
  ['customer','Müştəri','Customer'],['time','Vaxt','Time'],['quantity','Miqdar','Quantity'],['remaining','{n} ədəd qalıb','{n} remaining'],['password','Şifrə','Password'],
  ['copy','Kopyala','Copy'],['copied','Kopyalandı.','Copied.'],['copyFailed','Kopyalama alınmadı.','Could not copy.'],
  ['problem','⚠ Problem','⚠ Problem'],['deliver','✓ Təhvil et','✓ Deliver'],['deliverTitle','Təhvil et · № {n}','✓ Deliver · #{n}'],
  ['close','Bağla','Close'],['confirm','✓ Təhvili təsdiqlə','✓ Confirm delivery'],['product','Məhsul','Product'],
  ['deliveryMessage','Müştəriyə gedəcək təhvil mesajı','Message to the customer'],['deliverySuccess','№ {n} təhvil verildi','№ {n} delivered'],
  ['qty','Say {n}','Qty {n}'],['edit','Redaktə et','Edit'],['apply','Tətbiq et','Apply'],
  ['showMessage','▾ Tam mesajı göstər','▾ Show full message'],['hideMessage','▴ Mesajı yığ','▴ Hide full message'],
  ['changedPassword','✎ Dəyişdirildi: {old} → {new} — müştəri yeni şifrəni alacaq.','✎ Changed: {old} → {new} — the customer will get the new password.'],
  ['changedEmail','✎ Dəyişdirildi: {old} → {new} — müştəri yeni e-poçtu alacaq.','✎ Changed: {old} → {new} — the customer will get the new email.'],
  ['invalidCredentials','E-poçt və şifrəni düzgün daxil edin.','Enter a valid email address and a non-empty password.'],
  ['deliveryError','Təhvil təsdiqlənmədi.','Delivery could not be confirmed.'],
  ['stockDelivery','Hazır stokdan otaq ayrılacaq.','A room will be assigned from ready stock.'],['loading','Yüklənir…','Loading…'],
  ['passwordUpdated','Müştəri şifrəni yenilədi','Customer updated the password'],['problemAgain','Yenidən problem bildir','Report again'],['wrongPassword','🔑 Şifrə yanlışdır','Wrong password'],['reportTitle','Problem bildir','Report a problem'],
  ['note','Qeyd (istəyə görə)','Note (optional)'],['cancelAction','Ləğv','Cancel'],['reportSubmit','Bildir','Report']
 ])D['seller.orders.'+k]=[az,en];
 const LANG_KEY='mirpanel.team.lang';
 const codes=['az','en'],languageIndex={en:0,ur:1,hi:2};
 const dict={az:{},en:{},ur:{},hi:{}};for(const [k,[az,en]] of Object.entries(D)){dict.az[k]=az;dict.en[k]=dict.ur[k]=dict.hi[k]=en;}
 Object.assign(dict.ur,{'seller.orders.problemAgain':'دوبارہ مسئلہ رپورٹ کریں','seller.orders.passwordUpdated':'صارف نے پاس ورڈ اپ ڈیٹ کیا'});
 Object.assign(dict.hi,{'seller.orders.problemAgain':'समस्या फिर से रिपोर्ट करें','seller.orders.passwordUpdated':'ग्राहक ने पासवर्ड अपडेट किया'});
 const CHAT={
  actions:['Söhbət əməliyyatları','Conversation actions','گفتگو کے اختیارات','बातचीत के विकल्प'],
  back:['Söhbət siyahısına qayıt','Back to conversations','گفتگو کی فہرست پر واپس','बातचीत सूची पर लौटें'],
  conversation:['Şəxsi yazışma','Private conversation','نجی گفتگو','निजी बातचीत'],
  customer:['Müştəri','Customer','صارف','ग्राहक'],
  mine:['● Sizdə','● Assigned to you','● آپ کے پاس','● आपके पास'],
  other:['● {name}də','● With {name}','● {name} کے پاس','● {name} के पास'],
  assigned:['● Əməkdaşda','● Assigned to an agent','● کسی نمائندے کے پاس','● कर्मचारी के पास'],
  waiting:['Gözləyir','Waiting','منتظر','प्रतीक्षा में'],
  closed:['Bitib','Ended','ختم','समाप्त'],
  orders:['📦 Sifarişlər','📦 Orders','📦 آرڈرز','📦 ऑर्डर'],
  customerOrders:['Müştərinin sifarişləri','Customer orders','صارف کے آرڈرز','ग्राहक के ऑर्डर'],
  ordersHint:['Bütün alışları və təhvil məlumatı','All purchases and delivery information','تمام خریداری اور ترسیل کی معلومات','सभी खरीदारियाँ और डिलीवरी की जानकारी'],
  profile:['Müştəri profili','Customer profile','صارف کا پروفائل','ग्राहक प्रोफ़ाइल'],
  profileHint:['Ad, ID, balans, qeydiyyat tarixi','Name, ID, balance and registration date','نام، آئی ڈی، بیلنس اور رجسٹریشن کی تاریخ','नाम, आईडी, बैलेंस और पंजीकरण की तारीख'],
  transfer:['Başqa əməkdaşa ver','Transfer to another agent','دوسرے نمائندے کو منتقل کریں','दूसरे कर्मचारी को सौंपें'],
  transferHint:['Söhbəti başqa işçiyə keçir','Move this conversation to another agent','گفتگو دوسرے نمائندے کو دیں','बातचीत दूसरे कर्मचारी को दें'],
  pickAgent:['Yazışmanı qəbul edəcək əməkdaşı seçin.','Choose the receiving agent.','وصول کرنے والا نمائندہ منتخب کریں۔','बातचीत लेने वाला कर्मचारी चुनें।'],
  end:['Söhbəti bitir','End conversation','گفتگو ختم کریں','बातचीत समाप्त करें'],
  endHint:['Müştəri yenidən yazanda köhnə yazışma ilə açılır','If the customer messages again, the conversation reopens with its history','صارف دوبارہ لکھے تو گفتگو سابقہ پیغامات سمیت کھلے گی','ग्राहक फिर लिखे तो बातचीत पुराने संदेशों के साथ खुलेगी'],
  endConfirm:['Bu söhbəti bitirmək istəyirsiniz?','End this conversation?','یہ گفتگو ختم کریں؟','यह बातचीत समाप्त करें?'],
  resolve:['✓ Həll edildi','✓ Resolved','✓ حل ہوگیا','✓ हल हो गया'],
  ai:['✨ AI cavab','✨ AI reply','✨ اے آئی جواب','✨ एआई जवाब'],
  cancel:['Ləğv et','Cancel','منسوخ کریں','रद्द करें'],
  deleted:["🚫 Bu mesaj silindi", "🚫 This message was deleted"],
  edited:["düzənləndi", "edited"],
  editing:["✎ Mesajı düzənlə", "✎ Edit message"],
  edit:["Düzənlə", "Edit"],
  delete:["Sil", "Delete"],
  minutesLeft:["{n} dəq qalıb", "{n} min left"],
  editExpired:["Vaxt bitib", "Time expired"],
  deleteConfirm:["Bu mesajı silmək istəyirsiniz?", "Delete this message?"],
  copy:["Kopyala", "Copy"],
  copied:["Kopyalandı", "Copied"],
  copyFailed:["Kopyalama alınmadı", "Could not copy"],
  cancelAction:["Ləğv et", "Cancel"],
  saveEdit:["Dəyişikliyi saxla", "Save edit"],
  messageMenu:["Mesaj menyusu", "Message menu"],
  reactionPeople:["Reaksiya verənlər", "Reactions by"],
  reactionAnonymous:["İstifadəçi", "User"],
  editMinutes:["{n} dəq", "{n} min"],
  newMessage:["Yeni mesaj", "New message"],
  fileType:["Bu fayl formatı dəstəklənmir. JPG, PNG və ya PDF seçin.", "Unsupported file type. Use JPG, PNG or PDF."],
  fileSize:["Fayl 5 MB-dan böyükdür. Daha kiçik fayl seçin.", "This file is larger than 5 MB. Choose a smaller file."],
  imagePreview:["Şəklin önizləməsi", "Image preview"],
  removeFile:["Faylı sil", "Remove file"],
  close:['Bağla','Close','بند کریں','बंद करें'],
  agentReply:['Əməkdaş cavabı','Agent reply','نمائندے کا جواب','कर्मचारी का जवाब'],
  write:['Cavabınızı yazın…','Write your reply…','اپنا جواب لکھیں…','अपना जवाब लिखें…'],
  send:['Cavabı göndər','Send reply','جواب بھیجیں','जवाब भेजें'],
  claimOnSend:['Göndərəndə söhbət sizə keçəcək','Sending assigns the conversation to you','بھیجنے پر گفتگو آپ کو مل جائے گی','भेजने पर बातचीत आपको सौंपी जाएगी'],
  replyUnavailable:['Bu söhbət bağlıdır və ya başqa əməkdaşdadır.','This conversation is closed or assigned to another agent.','گفتگو بند ہے یا دوسرے نمائندے کے پاس ہے۔','बातचीत बंद है या किसी दूसरे कर्मचारी के पास है।'],
  loading:['Yüklənir…','Loading…','لوڈ ہو رہا ہے…','लोड हो रहा है…'],
  loadFailed:['Sifarişlər yüklənmədi.','Orders could not be loaded.','آرڈرز لوڈ نہیں ہو سکے۔','ऑर्डर लोड नहीं हो सके।'],
  retry:['Yenidən cəhd et','Try again','دوبارہ کوشش کریں','फिर कोशिश करें'],
  count:['{n} sifariş','{n} orders','{n} آرڈرز','{n} ऑर्डर'],
  noOrders:['Bu müştərinin sifarişi yoxdur.','This customer has no orders.','اس صارف کا کوئی آرڈر نہیں۔','इस ग्राहक का कोई ऑर्डर नहीं है।'],
  detailDenied:['Yalnız sifariş xülasəsinə baxış icazəniz var.','You can only view order summaries.','آپ صرف آرڈر کا خلاصہ دیکھ سکتے ہیں۔','आप केवल ऑर्डर सारांश देख सकते हैं।'],
  previous:['Əvvəlki','Previous','پچھلا','पिछला'],
  next:['Növbəti','Next','اگلا','अगला'],
  page:['Səhifə {n}','Page {n}','صفحہ {n}','पृष्ठ {n}'],
  backOrders:['← Sifarişlər','← Orders','← آرڈرز','← ऑर्डर'],
  delivered:['✓ Təhvil verildi','✓ Delivered','✓ پہنچا دیا گیا','✓ डिलीवर हुआ'],
  deliveryWaiting:['⏳ Təhvil gözlənilir','⏳ Awaiting delivery','⏳ ترسیل کا انتظار','⏳ डिलीवरी बाकी'],
  partial:['Qismən təhvil verildi','Partially delivered','جزوی ترسیل','आंशिक डिलीवरी'],
  cancelled:['Ləğv edildi','Cancelled','منسوخ','रद्द'],
  card:['Kart','Card','کارڈ','कार्ड'],
  wallet:['Balans','Balance','بیلنس','बैलेंस'],
  paidWallet:['Balansdan ödənilib','Paid from balance','بیلنس سے ادائیگی','बैलेंस से भुगतान'],
  paidMethod:['{method} ilə ödənilib ✓','Paid with {method} ✓','{method} سے ادا کیا گیا ✓','{method} से भुगतान हुआ ✓'],
  maskedCard:['{method} · kart •••• {digits}','{method} · card •••• {digits}','{method} · کارڈ •••• {digits}','{method} · कार्ड •••• {digits}'],
  payment:['Ödəniş','Payment','ادائیگی','भुगतान'],
  paid:['Ödəniş təsdiqlənib','Payment confirmed','ادائیگی کی تصدیق','भुगतान की पुष्टि हुई'],
  unpaid:['Ödəniş təsdiqlənməyib','Payment unconfirmed','ادائیگی کی تصدیق نہیں','भुगतान की पुष्टि नहीं हुई'],
  orderDate:['Sifariş tarixi','Order date','آرڈر کی تاریخ','ऑर्डर की तारीख'],
  deliveryDate:['Təhvil tarixi','Delivery date','ترسیل کی تاریخ','डिलीवरी की तारीख'],
  confirmedDate:['Ödəniş təsdiqi','Payment confirmation','ادائیگی کی تصدیق','भुगतान की पुष्टि'],
  completedDate:['Tamamlanma','Completion','تکمیل','समाप्ति'],
  cancelledDate:['Ləğv / rədd','Cancellation / rejection','منسوخی / رد','रद्द / अस्वीकृत'],
  history:['Ətraflı tarixçə','Detailed history','تفصیلی تاریخچہ','विस्तृत इतिहास'],
  credentials:['🔑 Müştəriyə verilən hesab','🔑 Account delivered to customer','🔑 صارف کو دیا گیا اکاؤنٹ','🔑 ग्राहक को दिया गया खाता'],
  submitted:['Sifariş zamanı təqdim edilən məlumatlar','Details submitted with the order','آرڈر کے ساتھ دی گئی معلومات','ऑर्डर के साथ दी गई जानकारी'],
  cancellation:['Ləğv səbəbi','Cancellation reason','منسوخی کی وجہ','रद्द करने का कारण'],
  noDelivery:['Təhvil qeydi yoxdur.','No delivery record.','ترسیل کا ریکارڈ نہیں۔','डिलीवरी रिकॉर्ड उपलब्ध नहीं है।'],
  unavailable:['Təhvil məlumatı açıla bilmədi.','Delivery details could not be opened.','ترسیل کی تفصیل نہیں کھل سکی۔','डिलीवरी विवरण नहीं खुल सका।'],
  email:['E-poçt','Email','ای میل','ईमेल'],
  password:['Şifrə','Password','پاس ورڈ','पासवर्ड'],
  room:['Otaq adı','Profile name','پروفائل کا نام','प्रोफ़ाइल का नाम'],
  pin:['Otaq kodu (PIN)','Profile PIN','پروفائل پن','प्रोफ़ाइल पिन'],
  code:['Kod','Code','کوڈ','कोड'],
  copy:['Kopyala','Copy','کاپی کریں','कॉपी करें'],
  show:['Göstər','Show','دکھائیں','दिखाएँ'],
  hide:['Gizlət','Hide','چھپائیں','छिपाएँ'],
  instructions:['Təlimatı göstər','Show instructions','ہدایات دکھائیں','निर्देश दिखाएँ'],
  hideInstructions:['Təlimatı gizlət','Hide instructions','ہدایات چھپائیں','निर्देश छिपाएँ'],
  copyAll:['Hamısını kopyala','Copy all','سب کاپی کریں','सब कॉपी करें'],
  copied:['Kopyalandı','Copied','کاپی ہو گیا','कॉपी हो गया'],
  copyFailed:['Kopyalama alınmadı.','Copy failed.','کاپی نہیں ہو سکا۔','कॉपी नहीं हुआ।'],
  ask:['Soruş','Ask','پوچھیں','पूछें'],
  aiPrompt:['Sualınızı yazın','Enter your question','اپنا سوال لکھیں','अपना सवाल लिखें'],
  attachImage:['📎 Şəkil əlavə et','📎 Attach image','📎 تصویر منسلک کریں','📎 तस्वीर जोड़ें'],
  includeImage:['Söhbətdəki şəkli də göndər','Include the conversation image','گفتگو کی تصویر بھی شامل کریں','बातचीत की तस्वीर भी जोड़ें'],
  thinking:['AI düşünür…','Thinking…','سوچ رہا ہے…','सोच रहा है…'],
  reason:['Səbəb','Reason','وجہ','कारण'],
  customerReply:['Müştəriyə cavab','Reply to customer','صارف کو جواب','ग्राहक को जवाब'],
  useReply:['Cavaba qoy','Use in reply','جواب میں استعمال کریں','जवाब में जोड़ें'],
  aiNote:['AI müştəriyə heç nə göndərmir. Cavabı oxuyub özünüz göndərin.','AI sends nothing to the customer. Review the reply and send it yourself.','اے آئی صارف کو کچھ نہیں بھیجتا۔ جواب پڑھ کر خود بھیجیں۔','एआई ग्राहक को कुछ नहीं भेजता। जवाब पढ़कर खुद भेजें।'],
  aiFailed:['AI cavabı alınmadı.','AI reply could not be loaded.','اے آئی جواب نہیں مل سکا۔','एआई जवाब नहीं मिला।'],
  inserted:['Cavab yazı sahəsinə qoyuldu.','Reply inserted into the message field.','جواب پیغام میں شامل کر دیا گیا۔','जवाब संदेश में जोड़ दिया गया।'],
  olderMessages:['Əvvəlki mesajlar','Earlier messages','پرانے پیغامات','पुराने संदेश'],
  olderChat:['Əvvəlki yazışma','Previous conversation','پچھلی گفتگو','पिछली बातचीत'],
  currentChat:['Cari yazışma','Current conversation','موجودہ گفتگو','मौजूदा बातचीत'],
  newMessage:['Yeni mesaj ↓','New message ↓','نیا پیغام ↓','नया संदेश ↓'],
  quantity:['{n} ədəd','Qty {n}','تعداد {n}','मात्रा {n}']
 };
 for(const [key,values] of Object.entries(CHAT))Object.keys(dict).forEach((code,i)=>{dict[code]['chat.'+key]=values[i]??values[1];});
 const toEn=new Map([...PHRASES,...EXTRA,
  ["Satıcılar","Sellers"],
  ["Panel xidmətləri","Panel services"],
  ["API inteqrasiyaları","API integrations"],
  ["İşçi, stok və maaş idarəsi","Staff, stock and payroll"],
  ["Kateqoriyalar","Categories"],
  ["Ayarlar","Settings"],
  ["Yayımla","Publish"],
  ["MirPanel idarə paneli","MirPanel admin panel"],
  ["Sifariş addımları","Order steps"],
  ["Müştəri forması sahələri","Customer form fields"],
  ["Başlanğıc satış sayları","Initial sales counts"],
  ["WhatsApp mesaj ayarları","WhatsApp message settings"],
  ["SEO ayarları","SEO settings"],
  ["Məzmun","Content"],
  ["Oyun məhsulları","Game products"],
  ["Epinby bağlantısı","Epinby connection"],
  ["Təchizatçı sifarişləri","Supplier orders"],
  ["Bütün dəyişikliklər yadda saxlanılıb","All changes saved"],
  ["Əsas kateqoriya","Main category"],
  ["Dəyişiklik","Change"],
  ["Menyu","Menu"],
  ["Son yayım","Last deployment"],
  ["Saytın ümumi göstəriciləri","Site overview"],
  ["Göstəriciləri yenidən yoxla","Refresh metrics"],
  ["Ümumi istifadəçilər","Total users"],
  ["Canlı təsdiq gözlənilir","Waiting for live confirmation"],
  ["Hazır hesab stoku","Ready account stock"],
  ["Müştəridən geri dönüş gözlənilir","Waiting for customer response"],
  ["Qaralama saxla","Save draft"],
  ["Sifarişlər","Orders"],
  ["Bildirişlər","Notifications"],
  ["Komanda çatı","Team chat"],
  ["Komanda istifadəçiləri","Team users"],
  ["İdarə paneli","Dashboard"],
  ["Qeydiyyat tarixi","Registration date"],
  ["Bütün sifarişlər","All orders"],
  ["Ödənişlər","Payments"],
  ["Ləğv edilənlər","Cancelled"],
  ["Yenilənənlər","Renewals"],
  ['Əvəzlənməyib — problemli hesab','Replacement pending — problematic account'],['Əvəzlə','Replace'],
  ['Bu sifariş üçün əvəzləməyə davam edilsin?','Continue replacing the account for this order?'],['Stokda uyğun hesab yoxdur.','No compatible account in stock.'],
  ['Əvəzlənib','Replaced'],['Bu hesab artıq əvəzlənib. Yenə də əvəzləmək istəyirsiniz?','This account has already been replaced. Do you want to replace it again?']
 ]);for(const [az,en] of Object.values(D))toEn.set(az,en);
 for(const [az,[en]] of [...STOCK_TEXT,...REGISTRY_TEXT])toEn.set(az,en);
 // These labels also occur in shared owner and staff templates.
 const SELLER_UI=[
  ['Eni dəyiş','Resize chat'],['İstifadəçilər','Members'],['Geri','Back'],['Menyu','Menu'],
  ['Bu seçimə uyğun sifariş tapılmadı.','No orders match these filters.'],
  ['Bütün paketlər üzrə sifarişə ayrılmamış hazır hesablar.','Unassigned ready accounts across all plans.'],
  ['Tarixçə boşdur.','No transactions yet.'],['Şifrəni göstər','Show password'],['Şifrəni gizlət','Hide password'],
  ['Problemli hesab','Problem account'],['⚠ Problemli hesab','⚠ Problem account'],['Stokdan','From stock'],['📦 Stokdan','📦 From stock'],
  ['Yoxlama tələb olunur','Needs review'],['Satılmayıb','Unsold'],['Satılıb','Sold'],['Müddəti bitib','Expired'],
  ['Otaq adı','Room name'],['Otaq bölgüsü','Room assignments'],['Otaq PIN-i — yalnız bu otaq','Room PIN — this room only'],
  ['Bank təsdiqi gözlənilir','Awaiting bank confirmation'],['Stok tarixi tələb olunur','Stock expiry date required'],
  ['Hesabın bitmə tarixi:','Account expiry:'],['Ödənilmiş müddətin sonu:','Paid through:'],
  ['Bölgünü yenilə','Refresh room assignments'],['Hesabı yenidən yoxla','Check account again'],
  ['Məhsul və paket','Product and plan'],['Hesab əlavə et','Add accounts'],
  ['Hesabları stoka əlavə et','Add to stock'],['Bu hesab artıq stokdadır','This account is already in stock'],
  ['Stokdakı hesablar','Stock accounts'],['Məhsullar üzrə hazır stok','Ready stock by product'],
  ['Bu ayarı yalnız admin dəyişir','Only an administrator can change this setting'],
  ['Çoxlu hesabı birdən yapışdır','Paste accounts in bulk'],['📋 Çoxlu yapışdır:','📋 Bulk paste:'],
  ['e-poçt, şifrə','email, password'],['e-poçt, şifrə, otaq, PIN','email, password, room, PIN'],
  ['— hər sətirdə bir hesab','— one account per line'],['məs. 7.99','e.g. 7.99'],
  ['Hesab satışa hazırdır.','This account is ready to sell.'],['Hesabı hazır etmək mümkün olmadı.','Could not mark the account as ready.'],
  ['Hazır hesab','Ready account'],['Hazır mesaj','Delivery message'],['Hazır mesajı yazın.','Enter the delivery message.'],
  ['Hesab məlumatları','Account details'],['Hesab məlumatları yeniləndi.','Account details updated.'],
  ['Məlumat kopyalandı.','Details copied.'],['Məlumatlar açıla bilmədi.','Could not open the details.'],
  ['Hesabı satışa hazır stokdan silmək istəyirsiniz?','Remove this account from ready stock?'],
  ['Hesab satışa hazır stokdan silindi.','Account removed from ready stock.'],
  ['Hesab müştəriyə bağlandı. Əlavə balans tutulmadı.','Account assigned. No additional charge was made.'],
  ['Saxlanılmadı.','Could not save.'],['Saxlanmadı.','Could not save.'],
  ['Saxlanılmadı. Eyni əməliyyatı yenidən sınayın.','Could not save. Please try the same action again.'],
  ['Paketi seçin','Select a plan'],['Məhsul seçin','Select a product'],['Məhsul adı tapılmadı','Unknown product'],
  ['Məlum deyil','Unknown'],['Boş','Available'],['Seçildi:','Selected:'],['Bitmə:','Expires:'],
  ['Müştəri tapılmadı.','No customer found.'],['Axtarış alınmadı.','Search failed.'],
  ['Axtarış alınmadı. Yenidən cəhd edin.','Search failed. Please try again.'],['Axtarılır…','Searching…'],
  ['Stok yüklənmədi. Yenidən cəhd edin.','Could not load stock. Please try again.'],
  ['⚠ Stok siyahısı yüklənmədi. Son saxlanmış məlumat təhlükəsizdir.','⚠ Could not load stock. Your saved data is safe.'],
  ['↻ Yenidən yüklə','↻ Reload'],['Məlumatları düzəlt','Edit details'],['Otağı / hesabı dəyiş','Replace room or account'],
  ['Dəyişiklikləri saxla','Save changes'],['Dəyişikliyi saxla','Save changes'],['Dəyişməni təsdiqlə','Confirm change'],
  ['Əlavə məlumat','Additional details'],['Boş hesab / otaq axtar','Search available accounts or rooms'],
  ['Uyğun boş stok tapılmadı.','No compatible stock is available.'],['Köhnə hesab / otaq','Previous account or room'],
  ['Satışa qaytarma — yoxlamaya ayır','Set aside for review'],['Satışa qaytar','Return to stock'],
  ['Səbəb — şifrə və PIN yazmayın','Reason — do not enter a password or PIN'],
  ['Ad, e-poçt və ya MirPanel ID-si','Name, email or MirPanel ID'],
  ['Saxlanmış paket tam uyğun deyil. Düzgün paketi seçib yadda saxlayın.','The saved plan no longer matches. Select the correct plan and save.'],
  ['Paket aktiv rezervdədir. Hazırda dəyişiklik etmək mümkün deyil.','This plan has an active reservation. Please try again later.'],
  ['Təhvil və sifariş tarixçəsi qorunur','Delivery and order history is preserved'],
  ['Hazır mesajla saxlanmış hesab','Account saved with a delivery message'],
  ['Hesab əlavə edin və ya təhvil ayarını dəyişin.','Add an account or change the delivery setting.'],
  ['Gözləyən sifarişlərin təhvili arxa planda yenidən yoxlanacaq.','Pending orders will be checked again for delivery.'],
  ['Eyni düymə ilə yenidən cəhd edin. Mətnlər qorunub.','Try again using the same button. Your text was kept.'],
  ['Nəticə təsdiqlənmədi.','Could not confirm the result.'],
  ['Hesab reyestri yüklənmədi. Yenidən cəhd edin.','Could not load the account registry. Please try again.'],
  ['Əlavə əməliyyatlar','More actions'],['Müştəriyə ver','Assign to customer'],['Məlumatı kopyala','Copy account details'],
  ['Hazır et','Mark ready'],['Satış tarixçəsi','Sales history'],['Paylaşılan hesab','Shared account'],
  ['Əvəzləmə','Replacement'],['Təkrar','Repeated'],['→ Əvəzləmə:','→ Replacement:'],['əvəzinə','replacing'],
  ['müştəri','customer'],['satış','sale'],['əvəzləmə','replacement'],['müştəriyə verilib','assigned to customers'],
  ['Bu hesab problemli kimi qeyd olunub və əvəzlənib','This account was flagged and replaced'],
  ['Bu hesab üçün aktiv sifariş tapılmadı.','No active orders were found for this account.'],
  ['Yeni e-poçt','New email'],['Seçilənlərə doldur','Apply to selected orders'],
  ['Stok yoxlanılır…','Checking stock…'],['Hamısına eyni hesab','Use one account for all'],
  ['Hamısını seç','Select all'],['Seç','Select'],['Sifarişi seç','Select order'],
  ['Səbəb (istəyə görə)','Reason (optional)'],['Əvəzləməni göndər','Send replacement'],
  ['Stokda uyğun hesab','Compatible accounts in stock'],['Stokda hazır hesab yoxdur','No ready accounts in stock'],
  ['seçilib','selected'],['Stok məlumatları dolduruldu.','Account details filled from stock.'],
  ['Stok seçimi ləğv edildi. Bu sətir üçün yeni hesabın bütün məlumatlarını daxil edin.','Stock selection released. Enter the replacement account details for this row.'],
  ['sətir dolduruldu. Qalan sətirlər üçün uyğun boş stok tapılmadı.','rows filled. No compatible stock was found for the remaining rows.'],
  ['Rezerv müddəti: 15 dəqiqə','Reservation: 15 minutes'],['Stok rezervinin vaxtı bitib.','The stock reservation expired.'],
  ['sifarişə əvəzləmə göndərildi.','orders received replacements.'],
  ['Hesabın bitməsi','Account expiry'],['Gündəlik xülasə','Daily summary'],['Yeni sifariş','New order'],
  ['Yeni çat mesajı','New chat message'],['Sınaq göndər','Send test'],['Vəziyyət və dil','Status and language'],
  ['✓ təsdiqlənib','✓ Verified'],['Azərbaycanca','Azerbaijani'],['Çat dili','Chat language'],
  ['Sınaq məktubu növbəyə əlavə edildi.','Test email queued.'],['📷 Şəkli dəyiş','📷 Change photo'],
  ['Seçili səbəb','Selected reason'],['Komanda üzvü','Team member'],['Hələ mesaj yazan üzv yoxdur.','No team members have posted yet.'],
  ['Satış qiyməti','Sale price'],['Maya dəyəri','Cost'],['Satış sayı:','Sales:'],['Qiymət yazılmayıb:','Price not set:'],
  ['Əvvəlki səhifə','Previous page'],['Növbəti səhifə','Next page'],['Yenilənmələr əlçatan deyil.','Renewals are unavailable.'],
  ['Bitən məhsullar','Expired products'],['✓ Tamamlandı','✓ Delivered'],['ləğv edildi','cancelled'],['tamamlandı','delivered'],
  ['Şifrə yenilənib','Password updated'],['Tamamladı:','Delivered by:'],['Qiymət təyin edilməyib','Price not set'],
  ['⚠ Şifrə yanlışdır','⚠ Incorrect password'],['✓ Təhvil ver','✓ Deliver'],
  ['Balans artırıldı','Balance topped up'],['Sifariş təhvil','Order delivery'],['Netflix satışı','Netflix sale'],
  ['Düzəliş','Adjustment'],['Ödəniş qəbzi','Payment receipt'],['⬇ Yüklə','⬇ Download'],
  ['Qəbzi açmaq mümkün olmadı.','Could not open the receipt.'],['✕ Bağla','✕ Close'],
  ['📜 Tarixçə','📜 History'],['Tarixçə süzgəci','History filter'],['Artırma','Top-ups'],
  ['Balansdan silinənlər','Debits'],['Növ','Type'],['Təsvir','Description'],['Qəbz','Receipt'],
  ['Admin tərəfindən','By an administrator'],['🧾 Qəbzi aç','🧾 View receipt'],
  ['Bu ay: artırma +','This month: credits +'],['· çıxılan −','· debits −'],
  ['Məlumat alınmadı.','Could not load the information.'],['Əməliyyat saxlanılmadı.','Could not save the changes.']
 ];
 for(const [az,en] of SELLER_UI)toEn.set(az,en);
 const reverse=new Map([...toEn].filter(([az,en])=>az!==en).map(([az,en])=>[en,az]));
 PATTERNS.push(
  [/^\d+ hesabı stoka əlavə et$/,'Add to stock'],
  [/^(\d+) hazır$/,'$1 ready'],[/^Cəmi(?=[:\s])/,'Total'],
  [/^(\d+) hesab artıq stokdadır\.$/,'$1 accounts already in stock.'],
  [/^(\d+) gün qalıb$/,'$1 days left'],
  [/^Bu ay: artırma \+(.*?) · çıxılan −(.*)$/,'This month: credits +$1 · debits −$2'],
  [/^(\d+) qiymətsiz$/,'$1 unpriced'],[/^Qiymətsiz: (\d+)$/,'Unpriced: $1'],[/^Qiymət yazılmayıb: (\d+)$/,'Price not set: $1'],
  [/^(\d+) sifariş · Satış (.*?) · Maya (.*?) · Mənfəət (.*?)(?: · (\d+) qiymətsiz)?$/,(m,n,s,c,p,u)=>n+' '+(n==='1'?'order':'orders')+' · Sales '+s+' · Cost '+c+' · Profit '+p+(u?' · '+u+' unpriced':'')],
  [/^(.*?) · Bu günədək$/,'$1 · Through today'],[/^(\d+) qeyd$/,'$1 records'],[/^(\d+) hesab tapıldı$/,'$1 accounts found'],
  [/^(\d+) hazır hesab saxlanıldı\.$/,'$1 ready accounts saved.']
 );
 window.MirpanelTeamI18n={
  dict,phrases:toEn,languages:codes,
  lang(){
   const team=window.MirpanelTeam;
   if(team?.role==='seller'||team?.role==='staff')return codes.includes(team.lang)?team.lang:team.role==='seller'?'en':'az';
   let unified;try{unified=localStorage.getItem('mp_lang');}catch{}
   if(['az','en'].includes(unified))return window.MirpanelTeam?.lang||unified;
   let local;try{local=localStorage.getItem(LANG_KEY);}catch{}
   const remote=window.MirpanelTeam?.lang;
   if(['ur','hi'].includes(local)||['ur','hi'].includes(remote))return 'en';
   return codes.includes(remote)?remote:codes.includes(local)?local:'az';
  },
  remember(v){try{localStorage.setItem(LANG_KEY,codes.includes(v)?v:'az');}catch{}},
  t(key,lang=this.lang()){
   const locale=dict[lang];
   if(locale&&Object.hasOwn(locale,key))return locale[key];
   return Object.hasOwn(dict.en,key)?dict.en[key]:'Translation unavailable';
  },
  display(value,lang=this.lang()){
   const s=String(value??'');if(lang==='az')return s;
   return s.replace(/(?:öz hesabınızda aktivləşdirilir|activated in your own acco(?:unt)?(?:…|\.\.\.)?)/giu,'activated in your account')
    .replace(/(?:öz hesabınız|your (?:own )?acco(?:unt)?(?:…|\.\.\.)?)/giu,'Your account')
    .replace(/Şəxsi/giu,'Private').replace(/Ümumi/giu,'Shared')
    .replace(/(\d+)\s*(aylıq|ay|illik|il)(?![\p{L}])/giu,(_,n,unit)=>n+' '+(/^a/i.test(unit)?'month':'year')+(Number(n)===1?'':'s'))
    .replace(/hazır hesab/giu,'ready accounts').replace(/hazır yer/giu,'ready slots').replace(/ədəd/giu,'pcs');
  },
  error(message,status,code){
   if(this.lang()==='az')return message||this.t('common.error');
   if(code==='STOCK_DUPLICATE')return this.phrase('Bu hesab artıq stokdadır');
   const key=({TEAM_FORBIDDEN:'error.forbidden',TEAM_SESSION_REQUIRED:'error.session',ADMIN_SESSION_REQUIRED:'error.session'})[code];
   const fallback=({401:'error.session',403:'error.forbidden',404:'error.notFound',409:'error.conflict',422:'error.validation',400:'error.validation',502:'server.down',503:'server.down',504:'server.down'})[status];
   const translated=this.phrase(message||'');
   return key?this.t(key):translated&&translated!==message?translated:this.t(fallback||'common.error');
  },
  date(value,options={day:'numeric',month:'long',year:'numeric'}){
   const lang=this.lang(),date=new Date(value);
   if(!Number.isFinite(+date))return '—';
   return new Intl.DateTimeFormat(lang==='en'?'en-GB':lang,{timeZone:'Asia/Baku',...options}).format(date);
  },
  settings(key){return this.t('team.settings.'+key);},
  sellerOrders(key){return this.t('seller.orders.'+key);},
  money(value,currency='USD'){
   if(value==null)return '—';
   const lang=this.lang(),locale=lang==='en'?'en-US':lang;
   if(currency==='PKR'&&lang==='en')return 'Rs '+new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(value);
   return new Intl.NumberFormat(locale,{style:'currency',currency}).format(value);
  },
  stockCompact(text){
   const compact={
    'Satışda':'On sale','Hazır':'Ready','Satılıb':'Sold','Hazır deyil':'Not ready','(boş = ∞ · 0 = dayanır)':'(blank = ∞ · 0 = stop)',
    'Müştəriyə göndəriləcək mesaj':'Message to customer','bütün paketlər üçün':'for all plans',
    '+ Sətir əlavə et':'+ Add row','Cədvələ doldur':'Fill table','Axtar: e-poçt, sifariş, otaq, PIN':'Search: email, order, room, PIN',
    'Hesab siyahısının səhifələri':'Stock list pages','qeyd':'items','Axtarılır…':'Searching…','İdarə et':'Manage',
    'Paket':'Plan','E-poçt':'Email','Şifrə':'Password','Otaq':'Room','Neçə ədəd satılsın?':'How many can be sold?'
   };
   if(this.lang()!=='az'&&Object.hasOwn(compact,text))return compact[text];
   return this.stock(text);
  },
  stock(text){
   return STOCK_TEXT.has(text)?this.lookup(STOCK_TEXT,text):this.phrase(text);
  },
  registryLanguage(){
   return this.lang();
  },
  lookup(map,key,lang=this.lang()){
   const entry=map.get(key);return lang==='az'||!entry?key:entry[languageIndex[lang]]??entry[0]??key;
  },
  source(text){
   const trimmed=text.trim(),az=reverse.get(trimmed);return az?text.replace(trimmed,az):text;
  },
  registry(key,args={}){
   const value=this.lookup(REGISTRY_TEXT,key);
   return value.replace(/\{(\w+)\}/g,(_,name)=>args[name]??'');
  },
  // Exact-phrase translation of a UI string; unknown strings are returned unchanged.
  phrase(text,lang=this.lang()){
   const s=String(text),trim=s.trim();if(!trim||lang==='az')return s;
   const hit=REGISTRY_TEXT.has(trim)?this.lookup(REGISTRY_TEXT,trim,lang):STOCK_TEXT.has(trim)?this.lookup(STOCK_TEXT,trim,lang):toEn.get(trim);
   if(hit)return s.replace(trim,hit);
   for(const [re,to] of PATTERNS)if(re.test(trim))return s.replace(trim,trim.replace(re,to));
   const count=/^(.+?)(\s*(?:·|:)\s*)(\d+)$/.exec(trim);
   if(count&&toEn.has(count[1]))return s.replace(trim,this.phrase(count[1],lang)+count[2]+count[3]);
   const label=/^(Tamamladı|Problem bildirdi|Bitmə tarixi|Son yenilənmə):\s*(.+)$/.exec(trim);
   if(label)return s.replace(trim,this.phrase(label[1],lang)+': '+label[2]);
   return s;
  }
 };
})();
