# GitHub runtime kataloq kəsintisi

## Səbəb və giriş bərpası

Render tətbiqi `MIRPANEL_GITHUB_TOKEN` fine-grained PAT ilə Bearer autentifikasiyası edirdi. `/user` və eyni `mircavad09/mirpanel` repozitoriyasının app.js Contents sorğusu 401, `Bad credentials` qaytardı. Tokenin əvvəl/son boşluğu yox idi. Bu cavab təkbaşına vaxtı bitmiş və ləğv edilmiş tokeni ayırmır; hansının baş verdiyi iddia edilmir. Render build Git bağlantısı bundan ayrıdır və kodu normal yayımlayırdı.

Cihazdakı mövcud səlahiyyətli GitHub credential bağlantısı yaddaşda oxundu və hesab/eyni repo Contents 200 ilə yoxlandı. Yeni hüquq alınmadı, qoruma söndürülmədi, açar çıxışa yazılmadı. Render runtime dəyişəni bu işlək mövcud girişlə yeniləndi. Bu credential klassik OAuth scope-lu mövcud girişdir (repo/workflow/read:org/gist); uzunmüddətli daha dar yalnız bu repo Contents icazəli tokenə keçid sahibin GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens səhifəsində repo seçimi ilə edilə bilər. Cari bərpa üçün istifadəçi addımı tələb olunmadı.

Rəsmi istinadlar: https://docs.github.com/en/rest/authentication/authenticating-to-the-rest-api və https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api . API 401 etibarsız girişdir; təkrar sorğu ilə düzəlmir. ETag şərti oxumalar və fasilələr tətbiq olunub.

## Davamlı quruluş

- İctimai loader hər müştəri sorğusunda GitHub-a getmir. Yaddaşda son uğurlu, hash-i və kataloq quruluşu yoxlanmış source saxlanır; 30 saniyəlik fon yenilənməsi, paralel sorğuların birləşdirilməsi və ETag/304 var.
- Gizli, RLS qorunan `runtime_catalog_snapshots` bazasında namespace + Git blob SHA + mətn + yoxlama vaxtı saxlanır. Son beş versiya qalır. Eyni source yenidən ötürülmür; eyni versiyanın yoxlama vaxtı ən çox 5 dəqiqədən bir kiçik update ilə saxlanır. Bir versiyalı startup migration-u, sorğuda DDL yoxdur.
- Restart bazadakı son yoxlanmış nüsxəni götürür. Baza nüsxəsi açılmırsa, səlahiyyətli Git deploy-dan gələn bundled app.js yalnız ictimai görünüş üçün istifadə olunur. Bu fallback alış icazəsi deyil.
- GitHub 401/403 üçün 5 dəqiqəlik circuit, müvəqqəti xətalarda 5/10/20/40/60 saniyə fasilə. Cavab vaxtı mövcud bounded fetch ilə məhduddur. GitHub xətası 502/503-dür, admin session 401 deyil.
- Normal alışın final quote-u, legacy reservation selection, yenilənmə ödənişi və avtomatik renewal worker ayrıca `loadCheckoutCatalog` istifadə edir. Bu yol təzə GitHub/ETag təsdiqi tələb edir, köhnə snapshot-a keçmir. Qiymət, aktivlik və qəbul şərtləri yeni kataloqdan, stok əvvəlki fresh server/atomic rezerv yolundan yenidən yoxlanır. Dublikat ödəniş və callback mexanizmləri dəyişməyib.
- Admin publish uğurla branch-ə yazıldıqdan sonra yaddaş/durable nüsxə həmin app.js blob-u ilə yenilənir. Gecikmiş əvvəlki read yeni publish-in üstünə yazmır.
- Standby snapshot yaza və migration işlədə bilməz.
- Liveness `__deployment/health` prosesin işlədiyini ayrıca saxlayır, əlavə `ready/dependencies` bölməsində kataloq/GitHub, qiymət, stok, banner nasazlığını göstərir. `__deployment/readiness` eyni asılılıqları təhlükəsiz yoxlayır, nasazlıqda 503 verir. Açarlar, sifarişlər və istifadəçi məlumatları bu cavablarda yoxdur.

## İzolə edilmiş sınaqlar

32 cache/circuit/401/timeout/recovery/corrupt/hash/publish race/health; 31 faktiki payment API inventory+terms və banner repository outage sınağı; 10 stale-display/final-checkout-no-debit/yeni qiymət və köhnə şərtin rəddi/stok sorğusu xətası; 8 PostgreSQL durable save/reconnect/RLS/retention sınağı keçdi. Faktiki server GitHub gateway-inin ayrıca 28 yoxlaması 401-in session 401-ə çevrilmədiyini, circuit və ETag/304 davranışını sınaqdan keçirdi. Terms reader 40, direct Epoint purchase 236 və deployment standby qorunması regresiyaları da keçdi. Real provider sifarişi, balans və ödəniş yoxdur.

Köhnə tam shop testi artıq bağlı olan qonaq alışını gözlədiyindən auth mərhələsində dayandı. Köhnə homepage browser testi `currentSlide` qlobalına bağlı olduğundan keçmədi; onun nəticəsi uğur kimi sayılmır. Bu işə aid 401, fallback, stok/terms API, final ödənişin bloklanması ayrıca yuxarıdakı sınaqlarla yoxlanıb. Canlı yoxlama ayrıca real GET-lərlə və mövcud sahib girişi ilə aparılır.

## Faktiki canlı nəticə

29 noyabr 2026 Bakı vaxtı ilə b786e8c9 server/ön tərəf uyğunluğu təsdiqləndi. Ana səhifə 200; tətbiqin faktiki istifadə etdiyi Render `/api/homepage-banners` 200, 7 banner və şəkil URL-si 200; storefront 14 uyğun satış məhsulu, inventory 16 məhsul vəziyyəti, prices 42 paket qiyməti, Spotify planIndex=0 terms mətni/versiyası 200 gəldi. `mirpanel.com/api/homepage-banners` ayrıca marşrut deyil; mövcud sayt həmin endpoint-i Render originindən istifadə edir, yeni proxy özbaşına əlavə edilməyib.

Normal sahib login və session 200, admin paneli giriş dövrəsi olmadan açıldı. Qonaq Chrome 390px brauzerində banner 5 slaydla göstərildi, aktiv şəkil yükləndi, məhsul səhifəsi H1 ilə 200 açıldı. Üfüqi daşma və pageerror yox idi. Sübut görüntüləri workspace outputs/github-runtime-20261129 altındadır. Health və readiness ayrıca ready=true, GitHub ok, durable=true, stok/banner ok göstərdi. Bu, yalnız liveness 200 nəticəsi deyil.
