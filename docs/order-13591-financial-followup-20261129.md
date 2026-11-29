# №13591 — yeni maliyyə tutuşdurması

29 noyabr 2026 14:12–14:16 Bakı vaxtında canlı baza repeatable-read/read-only tranzaksiyada yenidən oxundu, Epoint statusları ayrıca yalnız get-status ilə yoxlandı. Yeni pul əməliyyatı yaradılmadı.

## Sifariş və cəhdlər

№13591 daxili `8eec68ac-d430-446f-9bda-361715b0d1cb`, 5,49 AZN, `payment_source=epoint`, Birbank. Raw order reviewing qalır, lakin yoxlanmış provider error/canceled əsasında customerStatus cancelled göstərir. Təsdiqlənmiş ödəniş, paid_at, admin fulfillment cancellation, rejected_at, completed_at və təhvil yoxdur.

| Sifariş | Üsul | Epoint əməliyyatı | Yeni yalnız oxuma nəticəsi |
|---|---|---|---|
|13588|Bank kartı|te024434193|error / TIMEOUT|
|13589|Apple Pay|te024434219|new — yekun nəticə yoxdur|
|13590|Bank kartı|te024434291|error / TIMEOUT|
|13591|Birbank|te024434315|error / canceled|

Bu cəhdlər previous_attempt/attempt_family ilə bir-birinə bağlıdır. Hamısında paid_at və payment_confirmed boş/false-dur. №13589-un new nəticəsi uğursuz və ya refund kimi təqdim edilmir. №13591 üçün 28 noyabr 18:52:38.905 Bakı vaxtında sistemin order.epoint_status auditi var: source verified-provider-status, error/canceled. Owner/admin cancellation auditi yoxdur. Provayder daxilində müştəri düyməsi, bank və ya timeout səbəbi ayrıca dəqiqləşdirilməyib.

## Balans və qaytarma

- Sifariş, checkout/cartGroup, cəhd və rezerv ID-ləri ilə wallet ledger, community_refunds, provider finance faktları, wallet intents və təhvil qeydləri əlaqələndirildi.
- №13591 və əlaqəli cəhdlər üçün balans debit/refund, provider refund və təhvil qeydi yoxdur.
- Hesabın bütün balans jurnalı cəmi bir hərəkətdir: 28 noyabr 19:45:28.549 Bakı vaxtında 500 qəpik topup_credit, 0 → 500. Debit yoxdur, son jurnal qalığı/current wallet 500 qəpikdir, chain gap yoxdur. Bu, refund deyil. Ekrandakı köhnə 0,00 təsviri cari balans sübutu kimi istifadə edilmədi.
- Epoint №13591 üzrə uğurlu tutulmanı təsdiqləmir. Bu məlumat bank çıxarışında müvəqqəti hold olmadığını sübut etmir. Bank tutulması iddia edilirsə Epoint-ə yuxarıdakı transaction-larla tutuşdurma lazımdır; kartın məxfi məlumatı/OTP tələb edilmir.
- Banka və ya MirPanel balansına qaytarma yazılmadığına görə pulun hara getdiyi barədə təxmin yoxdur. İndi 5,49 kredit üçün sübut edilmiş debit yoxdur. Maliyyə düzəlişi təklif/icra edilmir.

## Kod və yoxlama

Əvvəlki detal 404 kök səbəbi raw reviewing filtri ilə projected cancelled uyğunsuzluğudur. Cari canlıda sahibin mövcud readonly müştəri görünüşündə inputs 200, səbəb və tarixi göstərir. Bu, müştərinin login sessiyasını yaratmaq və ya qorunmanı aşmaq deyil.

Yeni presentation yalnız SELECT-lə owner-scoped refund sübutunu oxuyur. Wallet refund faktiki ledger ilə təsdiqlənir; provider faktı MirPanel krediti və ya bank hesabına çatma kimi təqdim edilmir. Pending/returned/unresolved ayrıca qalır. Ödənişi təsdiqlənməmiş cəhd üçün başlıq “Ödəniş cəhdi ləğv edilib”, izah “Geri qaytarma qeydi yoxdur. Ödəniş təsdiqlənmədiyindən avtomatik qaytarma yaradılmayıb.” olur. Detal xətası bu məlumatı silmir. Pul, status, rezerv və təhvil yazma mexanizmləri dəyişdirilmir.

İzolə edilmiş yoxlamalar: refund owner ACL/parallel read/no financial writes, wallet vs provider vs pending vs unknown; mövcud 22 cancellation status, 8 audit/inputs və 62 idempotent financial cancellation yoxlaması. Chrome/WebKit 320/390/430/1440-də unpaid/refund izahı, səbəb, tarix, maska, retry və daşma yoxlanır. Çap edilən sübutlarda istifadəçi adı, e-poçt, şifrə və açar yoxdur.
