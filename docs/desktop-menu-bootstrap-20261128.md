# Desktop menyunun başlanması — 28 noyabr 2026

Başlanğıc main 0ad05315, canlı yoxlamada a18f4e34 (növbəti 0ad05315 yayımı hazırlanırdı). Əvvəlki desktop dekoru və paralel admin/dəstək dəyişiklikləri qorunub.

## Sübut və məhdudiyyət

- İlkin ana səhifə HTML-ində desktop-header.js-nin birbaşa qoşulmaması təkbaşına nasazlıq deyil: faktiki yol site-header.js → browser-nav.js?v=abort-compat-1 → desktop-header.js?v=az-addresses-1 → desktop-category-menu.js?v=1 idi.
- Təmiz Chrome canlı yoxlamasında həmin köhnə zəncir bu dəfə işləyirdi: Kateqoriyalar=1, Apps=1, browser error=0. Buna görə istifadəçinin konkret tabında hansı keş cavabının alındığı sübutsuz iddia edilmir.
- Təsdiqlənmiş kod zəifliyi: desktop başlanğıcı bottom-nav skriptindən asılıdır, illərdən/qabaq dəyişikliklərdən qalan versiya ünvanları saxlanıb. Desktop modul boolean flag-i alt menyu import-u bitməzdən əvvəl qoyurdu; rədd edilmiş import catch/retry olunmurdu. Köhnə browser-nav cavabı ilə köhnə başlanğıcın yeni menyu yaratmaması izolə edilmiş real brauzer sınağında təkrarlandı.

## Minimal düzəliş

- site-header.js desktop header-i ayrıca, versiyalı shell asılılığı kimi başladır; artıq browser-nav öz desktop skriptini əlavə etmir.
- Script bir dəfə yüklənir, yalnız ilk yükləmə xətasında bir dəfə 250 ms sonra təkrarlanır. Desktop modul import-u da eyni qaydada iki cəhdlə məhdudlaşdırılır, rədd edilmiş promise açıq buraxılmır.
- MirpanelDesktopHeader versiyalı refresh API-si təkrar icrada yeni observer/menyu yaratmır. Köhnə boolean flag yeni versiyanın başlamasına mane olmur. Köhnə skript sonradan gəlsə əvvəlki flag onun təkrar başlamasını dayandırır.
- Mövcud CSS linki yeni versiyaya çevrilir və shell-persistent saxlanır. Route-ready/route-change/pageshow başlıq vəziyyətini yeniləyir; gec daxil edilmiş başlıq mövcud observer vasitəsilə qurulur.
- Nav-da Kateqoriyalar artıq varsa mount ikinci menyu yaratmır. Mobil desktop paneli əvvəlki media qaydasına əsasən gizli saxlanır; kateqoriya modulu yalnız desktop-da tələb olunur. Alış/qiymət/stok və auth dəyişmir.

## Sınaq

- Mövcud Chrome/WebKit menyu sınağı: 232 yoxlama, 320/390/430/1024/1280/1440/1920 px, panel, Apps, linklər, fokus, dəstək və daşma.
- Yeni bootstrap sınağı: köhnə browser-nav cavabı, əvvəlki boolean flag, gec header, ilk script və ilk module yüklənməsinin rəddi, səhifə yenilənməsi, route-ready, təkrar script icrası və iki menyunun olmaması. Mobil modulu tələb etmir.
- Canlı yoxlama fayl mövcudluğundan ayrıca aparılır: mirpanel.com ana səhifəsi, Kateqoriyalar/Apps panellərinin real DOM məzmunu, rəngli sağ keçidlər, birbaşa giriş, yeniləmə, daxili keçid, geri/irəli. Real maliyyə əməliyyatı yaradılmır.

Canlı WebKit davamı: b7d5e5eb-də birbaşa giriş/refresh və daxili keçidlərdə menyu görünür; geri/irəli sonrası bəzən panel dərhal bağlanırdı. Hadisə izi route-ready-dən sonra BUTTON focusout, aktiv element BODY və hidden=true göstərdi. WebKit-in pointer klikində fokusun əvvəlki Apps düyməsindən body-yə keçməsi gecikmiş header focusout yoxlamasını aktivləşdirirdi. open() daxilində açan düyməyə preventScroll ilə fokus verilir; native klik, klaviatura və Escape davranışı uyğunlaşdırılır. Yeni sınaq əvvəl başqa header keçidini fokuslayıb paneli kliklə açır və aktiv fokusun açan düymədə olduğunu yoxlayır. Köhnə bootstrap müqayisəsi 0ad05315-ə sabitlənib ki yeni HEAD özü baseline kimi istifadə edilməsin.
