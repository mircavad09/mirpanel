# Məhsul sorğusu banneri

İş c40a3a29 əsas versiyasından ayrıca budaqda hazırlanıb. Məhsul/paket, maliyyə və digər paralel dəyişikliklər qorunur.

Yalnız mövcud ikinci `side` banner `9dee16d5-1997-fd66-76af-8924302d354e` normal admin API-si ilə dəyişdirilir. Başqa bannerlərin image/title/order/active/URL/focus müqayisəsi eyni qalmalıdır. Göndərilən PNG olduğu kimi assets/product-request-20261129.png-ə köçürülüb; banner şəkli contain ilə bütöv göstərilir. Sağ alt bannerin yeni ünvanı `/?productRequest=1` pəncərəni açır, maliyyə əməliyyatı etmir.

Formada yalnız məcburi məhsul adı (160 simvol) və istəyə bağlı qeyd (1000 simvol) var. Native dialog, Escape, fokusun qaytarılması, server təsdiqindən sonra bağlanma tətbiq edilib. Sessiya yoxdursa yalnız həmin tabın sessionStorage-də məhdud vaxtlı qaralama saxlanır; girişdən sonra dəqiq icazəli sayt daxili `/?productRequest=1` yoluna qayıdılır. Xarici return URL açılmır. Girişdən sonra avtomatik POST yoxdur. Mətn dəyişmirsə eyni clientId ilə retry edilir; hesab dəyişirsə əvvəlki açar yeni hesaba daşınmır.

Server `support/product-request` üçün giriş tələb edir, göndərənin kimliyini body-dən deyil sessiyadan götürür. Eyni user/clientId üçün transaction və identity lock ilə bir strukturlaşdırılmış `product_request` qeydi, bir mövcud şəxsi dəstək mesajı yaradılır. Yeni cədvəldə məhsul adı, qeyd, thread/message istinadı, vaxt və hash saxlanır. Girişsiz/yanlış sahiblik rədd edilir; RLS və anon/authenticated SQL giriş qadağası qorunur. Qapalı thread-ə təkrar itmiş cavab da ikinci mesaj yaratmır. Yeni həqiqi sorğu mövcud açıq thread-i, yoxdursa yeni şəxsi thread-i istifadə edir.

Müştəri mesajı mövcud `pg_notify mirpanel_support_live` hadisəsinə düşür. Mövcud admin oxunmamış sayğac/səs/bildiriş mexanizmi dəyişdirilmir. Müştərinin söhbəti açması yalnız müştərinin staff cavabları üzrə read cursor-una təsir edə bilər, operatorun müştəri mesajını oxuması kimi qeyd edilmir. Bot yeni məhsul sorğusunu gizlətmir; əməkdaş növbəsinə keçir, təyin edilmiş əməkdaş varsa saxlayır.

İzolə edilmiş testlər:
- 5 paralel eyni sorğu → 1 mesaj/struktur qeydi; server restart və qapalı thread replay; başqa istifadəçi404, qonaq401, boş/uzun mətn400.
- Müştəri/admin baxışı, oxunmamış və notification event; müştərinin read əməliyyatı adminin unread sayını azaltmır.
- Chrome/WebKit 320/390/430/1440: Enter, Escape və fokus, yalnız iki sahə, girişdən sonra bərpa və təsdiqsiz göndəriş olmaması, serverdə commit-dən sonra cavab itkisi və eyni ID retry, söhbətin avtomatik açılması və mesajın görünməsi, daşma olmaması.
- Mövcud şəxsi dəstək61 yoxlaması keçdi. Sınaq sifariş/pul/təhvil və real müştəriyə mesaj yoxdur. Sınaq görüntüləri synthetic-form-* adlanır.

Canlı yayım skripti yalnız bannerin ayarını/şəklini dəyişir, onun əvvəlki metadata/şəklini outputs-da saxlayır. Canlı guest görünüş yoxlaması forma açır/bağlayır; support/product-request POST bloklanır. Canlı real müştəriyə sınaq mesajı göndərilmir; mesaj/admin davranışı izolə edilmiş bazada yoxlanır.

Əlavə köhnə ümumi homepage-banner regression-u cari əsas budağın slider daxili `currentSlide` dəyişənini qlobal gözlədiyi üçün dayanır; bu köhnə test bütöv keçmiş kimi təqdim edilmir. Yeni iki-sessiyalı məhsul sorğusu/browser sınaqları real cari cms-site renderer-i ilə keçir.

İlk canlı yoxlama ümumi page-navigation capture listener-in banner klikini tutduğunu aşkar etdi. Məhsul sorğusu linki mövcud `data-native-navigation` istisnası ilə route dəyişməsindən ayrıldı; route-ready ilə girişdən SPA dönüşündə də forma açılması əlavə edildi. İzolə edilmiş fixture-ə həmin capture maneəsi əlavə olunub və 8 ölçü/brauzer halı yenidən yoxlanıb. Köhnə dəstək browser regression-u cari filtr markup-ı ilə uyğun gəlməyən `data-support-filter=in_progress` gözləntisində dayanır; yeni məhsul sorğusu və mövcud server61 yoxlamaları ayrıca keçib.
