# MirPanel desktop Yeni il dekoru — 28 noyabr 2026

Başlanğıc main/canlı 0abea555 idi. Paralel 68ac9c5c kateqoriya menyusu fast-forward ilə saxlanıldı; ona aid fayllar bu düzəlişdə redaktə olunmur.

- Mövcud, səhifələrdə qoşulmayan snow.js canvas/140 qar dənəsi/sonsuz RAF kodu bir desktop mövsümi modul ilə əvəz olunur. Səbətin əvvəlki dekoruna və bank kartının decorative-backgrounds sisteminə toxunulmur.
- Qarlı şam, isti işıqlar, lövhə və kirşə/marallar üçün SVG-lər bu dəyişiklik üçün sıfırdan hazırlanıb; başqa saytın adı, loqosu, rəsmi və ya üçüncü tərəf resursu yoxdur. Sistem şrifti istifadə olunur; ayrıca font yüklənmir.
- Mövcud ümumi header/səbət desktop sərhədi 1000 px-dir. site-header.js-də kiçik media/route yükləyicisi yalnız ana səhifə və /mehsul kataloqunda snow.js-ni import edir. Təzə mobil səhifədə modul/CSS/şəkil sorğusu və uçuş taymeri yoxdur. Desktop → mobil keçiddə elementlər, müşahidəçi, uçuş və taymer təmizlənir; geri keçiddə bir nüsxə yaradılır.
- Statik dekor məzmunun arxasındadır. 1600 px-dən dar ekranlarda yanlar zəiflədilir; MIRPANEL lövhəsi yalnız 1760 px-dən geniş ekranda, məzmunun sağındakı boşluqda görünür.
- Bir 4 saniyəlik uçuş; 6 saniyə fasilə ilə başlanğıclar təxminən 10 saniyə aralıdır. Sağa/sola və yüngül diaqonal yollar növbələşir; yalnız üfüqi güzgüləmə var. Transform/opacity və Web Animations API istifadə olunur; frame loop və səs yoxdur.
- Görünən dialog, səbət, dəstək və digər modal açıldıqda uçuş və taymer dayanır. Gizli/offscreen mobil menyu maneə sayılmır. Arxa tabda visibilitychange və reduced-motion uçuşu dayandırır. Hidden-tab handler-i izolə edilmiş visibility hadisəsi ilə sınaqdan keçirilib; headless brauzerdə həqiqi tab görünürlüyü fiziki UI kimi təqdim edilmir.
- CSS gecikərkən fixed/hidden ilkin elementlər layout dəyişmir. CSS və ya şəkil alınmadıqda idarələr işləyir; alış axınına fallback və ya server sorğu dövrəsi yoxdur.

## Yoxlamalar

- Chrome/WebKit, 320/390/430 və 1024/1280/1440/1920 px, ana səhifə və kataloq: 408 yoxlama. Mobil dekor sorğusu 0; ən çox bir uçuş/taymer; üç istiqamət/yol; 4 saniyə duration; real native dialog, səbət və dəstək açılışı; resize, route dəyişməsi, reduced-motion, visibility handler-i; daşma yoxdur.
- Şəkil və CSS xətası/gecikməsi: 26 yoxlama. İdarə klikləri işləyir, şaquli axın sabitdir, dekorun izolə edilmiş CLS ölçüsü 0; API sorğusu 0.
- Paralel kateqoriya menyusu regressiyası: 232 yoxlama; menyu, keçid, fokus, dəstək və mobil görünüş qorunur.
- Resurslar: snow.js 4536 B, CSS 1521 B, SVG-lər 3468/1287/2321 B; cəmi 13133 B, gzip cəmi 5240 B (HTTP başlıqları və kiçik header yükləyici əlavəsi xaric). Real şəbəkə sıxılması brauzer/CDN-ə görə fərqlənir.
- Heç bir real sifariş, ödəniş, balans, stok, mesaj və təhvil əməliyyatı yaradılmır. Canlı yayım və fayl/desktop-mobil açılış nəticələri ayrıca təsdiqlənir.

İlkin canlı yoxlama: 6de0fb75 server və bütün 6 dekor/yükləyici faylı uyğun gəldi. Chrome/WebKit-də mobil resurs sorğuları sıfır, səbət/dəstək uçuşu dayandırdı, kateqoriya keçidi işlədi, məhsul/səbət/hesab səhifələrində dekor olmadı. WebKit ilkin üslub yüklənməsində bir dəfə dar ekranda lövhə görünməsi aşkarlandı: CSS sheet obyektinin mövcudluğu əvəzinə stylesheet load hadisəsi gözlənilir. 30 fallback yoxlaması (gec CSS-də dekorun gizliliyi daxil) keçdi. Son resurs cəmi 13195 B, gzip 5258 B. Paralel 053c2faf dəyişiklikləri saxlanılıb.
