// Team panel dictionary (staff / seller only). One file, two languages: every key has az and en.
// The customer site and the owner admin are not translated.
(()=>{
 const D={
  // Support chat v3 (composer, reply, quick replies) and the sidebar settings item
  'settings.nav':['Tənzimləmələr','Settings'],
  'chat.emoji':['Emoji','Emoji'],
  'chat.attach':['Fayl əlavə et','Attach file'],
  'chat.templates':['Hazır mesajlar','Quick replies'],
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
  'problem.hint':['Sifariş ləğv olunmur və pul qaytarılmır. Müştəriyə bildiriş gedir, status “Məlumat gözlənilir” olur.','The order is not cancelled and no money is refunded. The customer is notified and the status becomes “Waiting for customer”.'],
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
  'problem.ownerNotice':['Problem bildirildi','Problem reported'],
  'status.waiting_customer':['Məlumat gözlənilir','Waiting for customer'],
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
  ['Hesabları stoka əlavə et','Add accounts to stock','اکاؤنٹس اسٹاک میں شامل کریں','खातों को स्टॉक में जोड़ें'],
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
  ['Müştəri ID','Customer ID','کسٹمر آئی ڈی','ग्राहक आईडी'],['Otaq','Room','روم','कमरा'],['PIN','PIN','پن','पिन'],['Müştəri adı','Customer name','کسٹمر کا نام','ग्राहक का नाम'],
  ['Boş — satışda','Available — on sale','خالی — فروخت کے لیے','खाली — बिक्री पर'],['Satışda deyil','Not on sale','فروخت کے لیے نہیں','बिक्री पर नहीं'],
  ['Kopyala','Copy','کاپی کریں','कॉपी करें'],['Kopyalandı','Copied','کاپی ہو گیا','कॉपी हुआ'],['Admin','Admin','ایڈمن','एडमिन'],
  ['Kopyalama alınmadı.','Could not copy.','کاپی نہیں ہو سکی۔','कॉपी नहीं हो सका।'],
  ['Hesab tapılmadı.','No account found.','کوئی اکاؤنٹ نہیں ملا۔','कोई खाता नहीं मिला।'],
  ['Hesab reyestri yüklənmədi. Yenidən cəhd edin.','Account registry could not load. Try again.','اکاؤنٹ رجسٹر لوڈ نہیں ہوا۔ دوبارہ کوشش کریں۔','खाता रजिस्टर लोड नहीं हुआ। फिर कोशिश करें।']
 ].map(([az,...translations])=>[az,translations]));
 const LANG_KEY='mirpanel.team.lang';
 const dict={az:{},en:{}};for(const [k,[az,en]] of Object.entries(D)){dict.az[k]=az;dict.en[k]=en;}
 const toEn=new Map(PHRASES);for(const [az,en] of Object.values(D))toEn.set(az,en);
 const toAz=new Map([...toEn].map(([a,e])=>[e,a]));
 window.MirpanelTeamI18n={
  dict,phrases:PHRASES,
  lang(){const v=window.MirpanelTeam?.lang||localStorage.getItem(LANG_KEY);return v==='en'?'en':'az';},
  remember(v){try{localStorage.setItem(LANG_KEY,v==='en'?'en':'az');}catch{}},
  t(key,lang=this.lang()){return dict[lang]?.[key]??dict.az[key]??key;},
  stock(text){
   const team=window.MirpanelTeam,preferred=String(navigator.language||'').split('-')[0];
   const lang=team?.lang==='en'?'en':['hi','ur'].includes(team?.lang)?team.lang:['hi','ur'].includes(preferred)?preferred:this.lang();
   return STOCK_TEXT.get(text)?.[{en:0,ur:1,hi:2}[lang]]??text;
  },
  registryLanguage(){
   const team=window.MirpanelTeam,preferred=String(navigator.language||'').split('-')[0];
   return team?.lang==='en'?'en':['hi','ur'].includes(team?.lang)?team.lang:team&&['hi','ur'].includes(preferred)?preferred:this.lang();
  },
  registry(key,args={}){
   const lang=this.registryLanguage(),value=REGISTRY_TEXT.get(key)?.[{en:0,ur:1,hi:2}[lang]]??key;
   return value.replace(/\{(\w+)\}/g,(_,name)=>args[name]??'');
  },
  // Exact-phrase translation of a UI string; unknown strings are returned unchanged.
  phrase(text,lang=this.lang()){const s=String(text),trim=s.trim();if(!trim)return s;const map=lang==='en'?toEn:toAz,hit=map.get(trim);if(hit)return s.replace(trim,hit);if(lang==='en')for(const [re,to] of PATTERNS)if(re.test(trim))return s.replace(trim,trim.replace(re,to));return s;}
 };
})();
