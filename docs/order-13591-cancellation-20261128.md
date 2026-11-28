# №13591 — ləğv səbəbi və detal oxunuşu

## Yalnız oxuma ilə təsdiqlənən hadisə

Spotify Premium, 5,49 AZN, Birbank. Sifariş 28 noyabr 2026 18:42:06 Bakı vaxtında yaradılıb. `te024434315` üçün Epoint `get-status` 28 noyabrda yeni yoxlamada da `error / canceled` qaytarıb. Saxlanmış auditdə `order.epoint_status`, `source=verified-provider-status` və sistem icraçısı var; yekun nəticənin tətbiq vaxtı 18:52:38.905-dir. Admin təhvil ləğvi, ödəniş təsdiqi, təhvil, community refund və həmin sifariş UUID-si üzrə wallet ledger qeydi yoxdur.

Rezerv 18:52:07-də bitib, status/release 18:52:09-da qeydə alınıb. Bu hadisə provayderin son nəticəsindən ayrıdır. Rezervin bitməsinin provayder ləğvinə səbəb olduğu, bankın imtina etdiyi və ya müştərinin provayderdə konkret düyməyə basdığı sübut olunmayıb.

## Kök səbəb

Müştəri siyahısı `customerStatus` ilə raw `reviewing` + `epointPayment.providerStatus=error,cancelled=true` vəziyyətini `cancelled` kimi göstərirdi. `/api/payments/my-orders/8eec68ac-d430-446f-9bda-361715b0d1cb/inputs` oxuyucusu isə yalnız raw cancelled/rejected və fulfillment cancellation qəbul edirdi. Əvvəlki oxuyucu ilə həmin canlı qeydin yalnız oxuma reproduksiyası 404 verdi; cari oxuyucu eyni qeydin iki saxlanmış sahəsini uğurla açdı. Başqa istifadəçi hələ də 404 alır. Bu, bank cavabı və ya şifrənin açılma xətası deyil, status filtrlərinin uyğunsuzluğudur.

## Düzəliş

- Detalın uyğunluğu eyni server status proyeksiyasından alınır. Sahiblik yoxlaması dəyişməyib; gözləyən/uğurlu sifarişlər ləğv kimi göstərilmir.
- Səbəb və vaxt ayrıca təhlükəsiz metadata-dır. Köhnə hadisələr üçün yalnız mövcud təsdiqli audit oxunur, keçmiş sifarişə cari vaxt yazılmır. Metadata toplu sorğu ilə yalnız aidiyyəti sifarişlər üçün alınır; runtime DDL yoxdur.
- Müştəriyə ümumi provayder ləğvi, faktiki audit vaxtı və təsdiqlənməmiş ödəniş göstərilir. Xam provayder cavabı, daxili açarlar və giriş məlumatları siyahıya çıxmır. Səbəbsiz köhnə qeydə dəstək fallback-i verilir.
- Gələcək təsdiqli provayder nəticələri səbəb kodu, təhlükəsiz izah, mənbə və vaxtla mövcud snapshot-da saxlanır. Eyni nəticənin təkrarı tarixi yeniləmir. Admin təhvil ləğvinə reasonCode/source əlavə edilir; pul və təhvil davranışı dəyişmir.
- Detal xətası ayrıca retry hissəsində qalır; səbəb, məhsul və məbləğ silinmir.

## Sınaq

21 status/səbəb/icazə yoxlaması; mövcud cancelled inputs/proxy yoxlamaları; Chrome/WebKit 320/390/430/1440-də səbəb, Bakı tarixi, xəta/retry zamanı məlumatın saxlanması, maska, URL təhlükəsizliyi. Epoint purchase 236 və cancellation 62 izolə edilmiş yoxlaması; real provayder alış çağırışı yoxdur. Sahibin yalnız baxış müştəri görünüşünün sifariş/təlimat ssenarisi ayrıca yoxlanır.

Geniş köhnə customer-view sınağında bu işə aid olmayan `codes` fixture-i yüklənmə xətası verdi; həmin sınaq tam keçmiş kimi təqdim edilmir. Sifariş üzrə məhdud ssenari, ayrıca status/icazə və canlı readonly yoxlamalar qəbul üçün istifadə olunur.

Canlı yoxlama normal sahib girişi və mövcud yalnız baxış rejimi ilə edilir; real müştəri sessiyası yaradılmır. Sənədləşmə məqsədli giriş auditi xaricində sifariş, balans, rezerv, stok və təhvil məlumatına sınaq yazılması yoxdur.
