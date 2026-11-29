# Satış göstərilməsi və sahib təsdiqli tamamlanma checkpoint-i

- Kart: 0–100 gizli, 101-dən `101+ dəfə satılıb`; məhsul kartı gizlənmir.
- Məhsul səhifəsi: məlum 0 daxil bütün saylar, ayrıca yaşıl SVG yüksəliş ikonu ilə `Bu məhsul 1+ dəfə uğurla satılıb`. Say məlum deyilsə gizli.
- Sahib 29 noyabrda ümumi 14390, o cümlədən saytöncəsi 10000 real satış təsdiqləyib. Bu metadata `completed_counter_checkpoint` cədvəlində saxlanır; əvvəlki məhsul statistikası/baseline dəyişmir, saxta sifariş yaradılmır.
- Migration mövcud tam tamamlanmış sifariş ID-lərini `completed_counter_seen`-də baseline kimi dondurur. Order/delivery cədvəlləri qısa bounded transaction lock ilə cutover zamanı tutarlı saxlanır. Yeni tam tamamlanmada həmin order ID yalnız bir dəfə insert edilir. Nəticə `14390 + baseline=false qeydlərinin sayı`dır. Yenidən açma/bağlama, təkrar callback, restart və çoxməhsullu səbət ikinci artım vermir. Qismən ləğv və qismən təhvil sayılmır.
- Order və delivery maliyyə/məzmun qeydləri dəyişmir. Trigger yalnız ayrıca counter metadata jurnalına yazır. Məxfi sahələr public API-yə çıxmır. RLS aktivdir; public/anon/authenticated oxuya və dəyişə bilmir.
- `/api/completed-orders` və məhsul statistikasındakı `verifiedCompletedOrders` eyni durable mənbəni oxuyur. Footer-in əvvəlki `10000 + approved order count` hesabı silinir. Məhsul statistikası 10 saniyə cache, footer görünən tabda 30 saniyə yenilənmə ilə işləyir.
- İzolyasiya: 14390 checkpoint, baseline, qismən/tam, çoxməhsullu, rədd, qismən ləğv, paralel fərqli line təhvili, təkrar status, reopen və migration reinstall yoxlanır. Real sifarişlə sınaq əməliyyatı yoxdur.
