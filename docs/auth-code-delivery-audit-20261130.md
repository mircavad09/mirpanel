# Təsdiq kodlarının göndəriş auditi — 30 noyabr 2026

## Faktiki vəziyyət

Kodlar Gmail API ilə, mövcud gmail.com göndərənindən çıxır. Resend sifariş/balans bildirişləri üçündür və bu işdə provayderi dəyişdirilməyib. 30.11 21:26 Bakı snapshot-ı: auth_mail_attempts telemetriyasının 29.11-dən mövcud 68 qeydinin hamısı accepted; failed/retry/uncertain həmin snapshot-da 0. Gmail ünvanlarında 54 cəhd, digərlərində 14 var. 18 qəbul edilmiş cəhd hazırda təsdiqlənməmiş hesablara aiddir; bu, çatdırılmama sübutu deyil. 27–30 noyabr log auditində 152 sending və 152 accepted var; bunu telemetriya ilə toplayıb 220 unikal məktub saymaq olmaz.

Gmail token refresh 200, grant gmail.send + OpenID email; mailbox read faktiki 403. Buna görə cari bounce/delay, hesabın qalan göndəriş kvotası, reputasiya və alıcının Authentication-Results nəticələri oxunmayıb. Əvvəlki auditin tarixi bounce qeydləri bugünkü konkret şikayətə aid edilmir. Brauzerdən yoxlama cari URL təhlükəsiz müəyyənləşdirilmədiyi üçün alət tərəfindən dayandırılıb; qoruma aşılmayıb.

DNS yalnız oxunub: gmail.com bir SPF (`redirect=_spf.google.com`), _dmarc.gmail.com mövcuddur. MirPanel send alt domeninin SPF-i, Resend DKIM açarı və _dmarc.mirpanel.com p=none mövcuddur. Bunlar Gmail kod məktubunun SPF/DKIM/DMARC pass nəticəsinin əvəzi deyil. Kod From domeni gmail.com olduğundan MirPanel apex-ə SPF əlavə etmək bu kod axınının düzəlişi deyil; DNS dəyişdirilməyib və əlavə SPF yaradılmayıb.

Rəsmi yoxlama əsası: [Gmail sender guidelines](https://support.google.com/mail/answer/81126), [Gmail API error handling](https://developers.google.com/workspace/gmail/api/guides/handle-errors). Real recipient başlıqları olmadan DKIM imzasının selector-u və alignment/pass nəticəsi uydurulmur. İndiki sübut konkret DNS dəyişikliyinin zəruri olduğunu göstərmir.

## Təkrar yaradılmış tətbiq boşluqları və düzəliş

Əvvəlki kod yolu sinxron HTTP göndərişinə bağlı idi; yalnız hash saxlanırdı, təhlükəsiz rədd edilmiş göndəriş restartdan sonra avtomatik davam etmirdi. Qısa sorğudaxili retry uzun Retry-After üçün kifayət etmirdi. Göndərişin qəbulu sonradan inbox sübutuna çevrilmirdi.

İndi challenge və qısaömürlü AES-256-GCM şifrəli növbə payload-ı eyni tranzaksiyada saxlanır. İstehsal endpoint-i növbə vəziyyətini tez qaytarır; worker ayrıca göndərir. Açıq müvəqqəti rədd cavabları 1/3/7 saniyəlik fasilələrlə, daha böyük Retry-After varsa ona uyğun, maksimum üç təkrarla işlənir. Müddəti keçmiş, ünvanı/kodu əvəzlənmiş və təsdiqlənmiş hesabın işi göndərilmir. Payload terminal nəticədə silinir; metadata kodsuz/alıcı məzmunusuz saxlanır.

Gmail timeout/5xx göndərişi qəbul etmiş ola bilər və Gmail send idempotency açarı vermir. Buna görə bu hallar qeyri-müəyyən saxlanılır, avtomatik təkrar edilmir. Restartdan qalan sending də kor-koranə replay olunmur. Həmin pending kodun mövcud yoxlanması, əvvəl qəbul edilmiş kodun yeni qəbuladək keçərliliyi, 10 dəqiqə expiry, 5 yanlış cəhd və 60 saniyə resend qorunur.

Ekran növbə/retry/accepted/uncertain/failed vəziyyətlərini ayırır, ünvan maskalanır, “E-poçtu düzəlt” və geri sayımlı resend qalır. Polling yalnız status oxuyur, modal bağlananda dayanır, 10 dəqiqə ilə məhduddur; köhnə status yeni ünvanı və yazılan kodu əvəz etmir. Məktubun başlığı “MirPanel təsdiq kodunuz”, böyük kod, 10 dəqiqə qeydi, HTML/plain alternativləri, reklam/şəkil/keçid yoxdur.

## Yoxlamalar və sərhədlər

Lokal PostgreSQL: şifrəli payload, restart, limit/Retry-After, köhnə/expired iş, paralel claim, naməlum send-in təkrarlanmaması, təsdiq və birdəfəlik istifadə. Gmail/iCloud sintetik cəhdləri, ünvan dəyişməsi və başqa hesabın ünvanını mənimsəməmək qorunması. Chrome/WebKit 320/390/430/1440: növbədən avtomatik bərpa, maskalı ünvan, normal ölçü. Sifariş və balans məktublarının regression sınaqları keçib. Real telefon sınağı aparılmayıb.

İcazəli nəzarət Gmail ünvanına iki real məktub: 21:25:00 və 21:26:02 Bakı, Gmail qəbulu 919ms və 861ms. 60s resend limiti, köhnə kodun rəddi və son kodla yalnız lokal hesabın təsdiqi keçdi. İstehsal müştəri hesabı, sifariş, ödəniş, balans və təhvil dəyişdirilməyib. Qəbul provider ID-ləri repo xaricində məxfi olmayan sübut faylında saxlanılır. Alıcının Gələnlər/Spam və mail header nəticəsi ayrıca təsdiq olmadan “çatdırılıb” sayılmır.
