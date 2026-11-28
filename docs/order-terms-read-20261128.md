# Sifariş şərtlərinin oxunması — 28 noyabr 2026

Başlanğıc main və Render: b4631b22. Ayrıca fix/order-terms-read-recovery budağı; paralel dəstək və əvvəlki baza bərpası dəyişiklikləri saxlanılıb.

## Sübut

- Şəkildə saat 16:44 görünür, tarix sahibə də məlum deyil. Konkret müştəri hadisəsi başqa günün qeydinə bağlanmayıb.
- Xəta cart-entry.js → preparedQuote → POST /api/payments/shop/quote yolundan gəlirdi. Bu, yalnız ictimai şərt oxuması deyil: DB rate limiter, runtime/account, shop_release, tam təzə stok snapshot, fərdi qiymət və balans da oxunurdu. Hər hansı xəta ümumi şərt xətasına çevrilirdi.
- 28 noyabr oxunan server jurnalında /quote üçün təkrarlanan 503 / ECONNRESET var (məsələn, 12:48:39 və 12:50:49 UTC). Sıfırlanmış bağlantının konkret hansı aşağı səviyyəli oxumada olduğunu əvvəlki jurnal ayırmır; şəkillə eyni müştəri olduğunu sübut etmir.
- Cari qonaq Canva quote oxuması 200 JSON, ~0.6–0.9 s ilə real mətn/versiya/sahələr qaytardı. Canva forması açılırdı; tarixi şikayətin hər cəhddə təkrarlanması iddia edilmir.

## Düzəliş

- GET /api/payments/shop/terms yalnız yayımlanmış kataloqdan ictimai şərt və forma sahələrini oxuyur; mövcud termsInfo istehsalçısı və versiya hash-i istifadə olunur. DB, auth, runtime init, stok snapshot, balans, DDL və tranzaksiya işə düşmür.
- 5 saniyəlik server keşi və ortaq in-flight oxuma; 4 saniyə server müddəti; səhvdə köhnə mətnə fallback yoxdur. Açıq tabda draft versiyası dəyişibsə yeni təsdiq üçün refresh=1 keşi keçir. İstifadəçiyə mətn göstərilən versiya draft/checkout-da yenidən yoxlanılır.
- İctimai oxuma üçün məhdud, yaddaşda IP hash limiti var; mövcud origin və bütün alış/auth/rate qorunmaları maliyyə yollarında dəyişməyib. Heç bir qiymət, stok və alış icazəsi şərt keşindən verilmir.
- Brauzerdə 5 saniyəlik metadata keşi və ortaq sorğu; müvəqqəti 500/502/503/504, bağlantı və timeout üçün yalnız bir təkrar, 350 ms fasilə, hər cəhdə 5.5 s limit. 401/403/429 və etibarsız cavab avtomatik təkrarlanmır. Yazma/ödəniş sorğuları təkrarlanmır.
- Redaktə və yenidən alışın stok/paket uyğunluğunu yoxlayan tam quote yolu saxlanılıb. Adi məhsul forması üçün artıq quote tələb olunmur. Boş məcburi şərt yerinə uydurma ümumi mətn göstərilmir.
- Server xətasında təhlükəsiz ORDER_TERMS_* kodu, requestId və müddət jurnala yazılır; məxfi mətn/açar/cookie yazılmır. Sorğu identifikatoru xəta pəncərəsində də görünür.

## İzolə edilmiş yoxlamalar

- 40 server/metadata yoxlaması: 30 paralel oxuma bir mənbə çağırışına birləşir, versiya dəyişməsi və təzələnməsi, köhnə razılığın rəddi, timeout, bərpa, limit, yanlış paket, deaktiv məhsul, eyni nəticə qonaq/giriş cookie-si ilə, DB bağlı olsa da şərtin alınması, quote-un təhlükəsiz rəddi; sifariş/rezerv/fayl yazılması sıfır.
- Chrome/WebKit 320/390/430/1440 px: Canva və çoxpaketli Prime fixture, hər ikisinin 1/6/12 aylıq paketləri, iki alış düyməsi, təkrar klik, forma, mətn daşması, bağlandıqdan sonra sürüşmə, refresh. 401/403/429/500/503/HTML/etibarsız JSON quruluşu, real timeout və bərpa. 442 yoxlama.
- Mövcud prefetch/yenilənən şərt testi: 9 Chrome/WebKit məhsul/ölçü kombinasiyası, gec cavab, paket dəyişməsi, bir pəncərə, köhnə versiyanın rəddi, daxil edilmiş məlumatların saxlanması və eyni draft ID-si.
- Fiziki iPhone yoxlanmayıb. Canlı sınaqda real draft/sifariş/ödəniş/balans/stok/təhvil yaradılmasına icazə verilmir; brauzer qoruyucu marşrutla yalnız şərt/quote/prices/drafts oxumalarına buraxılır.

Canlı yayım və forma açılışının son nəticəsi ayrıca yoxlanmalıdır; bu sənəddə lokal test canlı bərpa kimi təqdim edilmir.
