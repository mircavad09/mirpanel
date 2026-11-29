# E-poçt axınının cari araşdırması — 29 noyabr 2026

Başlanğıc canlı commit: 1e332776. Nəticələr 14:38–15:05 Bakı vaxtındakı oxuma yoxlamalarına aiddir, inbox zəmanəti deyil.

## Xəritə və sübut

|Axın|Hadisə / davamlı qeyd|Provayder|
|---|---|---|
|6 rəqəmli təsdiq kodu|better-auth endpoint, verification challenge; yeni auth_mail_attempts yalnız metadata saxlayır|Gmail API|
|Şifrə bərpası|better-auth, sinxron send|Gmail API|
|Xoş gəldiniz|verification daxilində mirpanel-welcome davamlı növbəsi|Gmail API|
|Ödəniş təsdiqi|payment_orders trigger → customer_order_mail payment:event|Resend|
|Əl/avtomatik/qismən təhvil|customer_order_deliveries → delivery:event|Resend|
|Balans çek/təsdiq/rədd/admin|wallet_topups trigger və dəyişməz hadisə snapshot|Resend|
|Satıcı dəvəti/işi|seller_mail və sabit event_key|Cari Resend; bir tarixi Gmail qəbulu mövcuddur|

Cari son 7 günlük təsdiqlənmiş sifarişlərdə çatışmayan payment mail işi: **0**. №13630 payment 29.11 14:12:30, delivery 14:12:38 Bakı vaxtında yaranıb, provider çağırışı 0, SEND_MONTHLY_QUOTA. №13629 da eyni vəziyyətdədir. Məktub olmaması sifariş/təhvil hadisəsinin olmaması demək deyil.

14:40 snapshot: 657 queued (179 payment, 215 delivery, 100 topup-approved, 65 topup-received, 40 topup-admin, 8 topup-rejected, 20 cancellation, 30 reminder). 3 uncertain; 51 əvvəlcədən failed. 27 delivery işi payment məktubunun bounce/failure nəticəsinə bağlı saxlanır: bu qoruma alıcıya bloklamanı aşaraq göndərmək üçün söndürülmür. Duplicate provider ID və payment/delivery/cancellation logical duplicate qrupları əvvəlki cari auditdə 0.

accepted_at telemetriyası yeni olduğundan tarixi gündəlik qəbul cəmini ondan uydurmaq olmaz. Növbənin next_at proxy tarixləri 23/24/25 noyabr UTC üzrə müvafiq 202/201/201 qəbul göstərir, bunlar provayderin faktiki gündəlik istifadə sayına bərabər elan edilmir. Köhnə public.payment_email_queue: 2710 pending (2099-a saxlanıb, cəhd 0), 308 failed, 627 sent; 06.11-dən dəyişməyib, due_pending 0. Legacy növbə bu təmirdə açılmır.

## Cari limitin köhnə blokdan fərqi

Bazada davamlı Resend gate SEND_MONTHLY_QUOTA, 01.12 04:00:02 Bakı vaxtına saxlanıb. Lakin girişli **Resend Settings → Usage** paneli 29 noyabr təxminən 14:59-da Pro, 3070/50000, daily unlimited, 10 req/s, renews Dec25 göstərir. Agent plan almır və dəyişmir. Köhnə quota gate plan dəyişikliyini özü aşkar etmirdi. Cari nəzarət sınağı 15:03:36-da Resend tərəfindən qəbul edilib (provider ID proof faylında); inbox hələ ayrıca müşahidə tələb edir.

Gmail 27–29 noyabr Render logları: 91 sending, 91 accepted, bu axtarışda failed 0. OAuth refresh 200; API scope yalnız send olduğundan API ilə mailbox oxunmur. Sonradan girişli Chrome vasitəsilə faktiki göndərən mailboxda son 7 gün üçün 36 nəticə sətri oxundu: 13 delayed, 11 mailbox-full, 12 address-not-found (thread sayı, unikal məktub/sorğu sayı deyil). Bunlar ayrı alıcılara aiddir; heç biri sübutsuz əvvəlki konkret şikayətçiyə aid edilmir. `gmali.com` yanlış yazılışı real delayed kodlarında göründü; indi server düzəliş təklif edir, ünvanı dəyişmir. Birinci şikayət iCloud ünvanı üzrə hesab tapılmadı; ikinci Gmail hesabı 25.11-də təsdiqlənib. Sonrakı konkret şikayət axtarışı brauzer bağlantısı itəndə tamamlanmadı.

## Düzəlişlər

- İmzalı provider ID bütün customer mail növlərinə bağlanır; əvvəllər parser yalnız payment subject-i tanıyırdı, delivery nəticəsi itirdi. Delivered geriyə delayed edilmir; təkrar webhook göndəriş yaratmır.
- Baza uzun müddət əlçatmaz olsa worker startup 6 cəhddən sonra həmişəlik dayanmaq əvəzinə 60s fasiləli bərpanı davam etdirir. Worker heartbeat owner monitor-da görünür.
- Kod cəhdləri alıcı/kod məzmunu olmadan davamlı metadata ilə izlənir. Köhnə OTP göndərmə növbəsi yaradılmır. Gmail açıq 401 rejection-da bütün transactional növlər tokeni yalnız bir dəfə yeniləyir; unknown/timeout replay edilmir.
- Owner admin → Balans və elektron ödənişlər → E-poçt göndərişlərinə nəzarət: 5 ayrı vəziyyət, təhlükəsiz izah, yalnız ayrıca təsdiqlənmiş və əvvəl qəbul edilməmiş failed iş üçün retry. OTP/bounce/suppressed/uncertain replay yoxdur.
- Köhnə backlog üçün fərdi review qoruması `ORDER_MAIL_HISTORICAL_REVIEW=true` ilə opt-in; istehsalda toplu queue vəziyyəti dəyişikliyi ayrıca sahib təsdiqi tələb edir. Bərpa skripti cari controlled acceptance sübutunu tələb edir, real maliyyə qeydlərinə toxunmur. Təhlükəsizlik yoxlaması təsdiqsiz bulk review/gate bərpasını rədd edib; icra olunmayıb.
- Məktublardakı balans müraciəti nömrəsi artıq cari server nömrələməsindən oxunur. Reply-To mövcud Gmail göndərəninə qayıdır (ayrıca təsdiqlənmiş reply-to verilərsə ondan istifadə olunur).

## Domen

Resend paneli mirpanel.com Verified, DKIM Verified, sending SPF CNAME-lər Verified göstərdi. DNS yalnız oxundu: _dmarc p=none; resend._domainkey açıq açarı mövcuddur; send subdomain SPF mövcuddur. Əsas domendə ikinci SPF əlavə edilmir. Gmail From gmail.com-dur, MirPanel domeni SPF-i kod məktubunun autentifikasiyası kimi təqdim edilmir. Tam recipient Authentication-Results və inbox yerləşməsi ayrıca faktiki sınaqla yoxlanmalıdır.

## Yoxlamalar

Chrome/WebKit 320/390/430/1440 monitor UI; mail-evidence signed webhook/all types/parallel/delayed-order/restart/held backlog/explicit retry; quota daily/monthly/rate gate persistence; auth timeout,429,5xx,401 refresh,late/stale code; confirmation resend/old/new/single-use; welcome restart; manual topup and seller invitation parallel; ready-stock 106 checks. Hamısı izolə edilmiş məlumatdır. Köhnə test gözləntiləri cari route və partial statusla uyğunlaşdırıldı, maliyyə davranışı dəyişdirilmədi.

Nəzarət Gmail sınağı yalnız lokal hesabla 2 real məktub qəbulunu təsdiqlədi: 992ms və 663ms. 60s cooldown duplicate göndərişi blokladı, köhnə kod rədd, yeni kod yalnız lokal hesabı təsdiqlədi. İstehsal hesabı təsdiqlənmədi. Real ödəniş/sifariş/balans/təhvil yaradılmadı.

## İcra və canlı təsdiq

Sahib ayrıca “Bəli, köhnələri yoxlamaya ayır və yeni göndərişi bərpa et” icazəsi verdi. 29.11 **15:08:13 Bakı** vaxtında bir tranzaksiyada 662 queued iş silinmədən fərdi review üçün saxlandı: payment181, delivery215, cancellation20, topup-approved101, topup-received66, topup-admin41, topup-rejected8, reminder30. Köhnə SEND_MONTHLY_QUOTA gate yalnız nəzarət Resend məktubunun cari qəbul sübutundan sonra açıldı. Toplu resend, maliyyə/delivery yazısı yoxdur. Gələcək review qorumasını avtomatik aktivləşdirən env dəyişdirilmədi; bu toplu bərpa birdəfəlik sahib icazəsinə əsaslanır.

Sahibin paralel `f53f851d` vitrin dəyişikliyi merge ilə saxlanıb. Server və Cloudflare uyğunluğu **4e46b7a2** üzrə təsdiqləndi. Girişli real admin → Balans və elektron ödənişlər monitoru göründü; monitor API 200, anon401, canlı admin-shop/mail-monitor faylları mənbə ilə eynidir. Worker 15:10:11.566 və 15:10:21.568-də uğurlu dövr tamamladı, lastErrorAt null. Monitor yekunu: queued0, accepted1703 (welcome daxil), delivered2341, failed788 (662 review daxil), uncertain3. Bunlar ömürlük state saylarıdır, bugünkü məktub sayı deyil.

Gələnlər/Spam yoxlamasını istifadəçi agentin özü etməsini istədi. Mövcud Chrome hesabına getmək cəhdi brauzerin cari URL-ni təhlükəsiz müəyyənləşdirə bilməməsi səbəbilə dayandırıldı. Əlavə giriş qoruması aşılmadı. API Gmail yalnız send, Resend send-only key isə read401 verir. Buna görə 2 Gmail kodu və 1 Resend sınağının **qəbulu sübutdur, alıcı Gələnlər/Spam görünməsi sübut deyil**. Paneldən əvvəl oxunmuş tarixi Delivered nümunələri №13081/13248/13384 üçün mövcuddur, bugünkü sınağa aid edilmir.

Əlavə geniş regression testlərindən köhnə `test-capcut-delivery` statik customerPhone gözləntisi və `test-order-delivery-stability` placeholder ssenarisi cari əsas budaqla uyğun gəlmədi; bu iki yoxlama keçmiş kimi təqdim edilmir. Məktub təmirinin məqsədli testləri, hazır stok106, quota, auth, seller29, topup və Chrome/WebKit monitor yoxlamaları keçdi.
