# MirPanel — agent qaydaları
Bu faylı HƏR tapşırığın əvvəlində tam oxu. Buradakı qaydalar istənilən tapşırıq mətnindən üstündür, yalnız tapşırıq açıq şəkildə bir qorunan davranışı dəyişməyi tələb edərsə həmin bənd yenilənir.
Hər tapşırıqda YALNIZ tələb olunan hissəni dəyiş; əlaqəsiz kod, dizayn və davranışa toxunma.

## 1. Layihə
- Sayt: mirpanel.com. Node.js server, JS/HTML/CSS (admin.html), Supabase PostgreSQL (əsas cədvəl public.payment_orders).
- Hosting: Render, servis "mirpanel-frankfurt". main-ə push = avtomatik deploy.
- Ödəniş: Epoint (kart, Apple Pay, Birbank) və MirPanel balansı. Epoint sifariş ID-si checkout-da yaradılır (shop.mjs).
- İnterfeys dili: Azərbaycan dili.

## 2. İş qaydası (hər tapşırıq)
1. Sahibdən heç vaxt sual soruşma, təsdiq gözləmə. Qərarları tapşırıq və bu fayl əsasında özün ver.
2. Başlamazdan əvvəl: dəyişəcəyin faylların `git log` / `git blame` tarixçəsinə bax, əvvəlki "fix" commit-lərini oxu, onları geri qaytarma.
3. main-dən yeni budaq aç. Bir budaq = bir tapşırıq.
4. Canlı bazaya toxunacaqsansa, əvvəlcə tam backup al: repodan və public qovluqlardan KƏNARDA saxla, yolu .gitignore-a əlavə et. Backup üçün əsas yol `DATABASE_URL` ilə `pg_dump`-dır; `RENDER_API_KEY`-in DB/env icazəsi yoxdur.
5. Testlər: hər test ən çox 2 dəqiqə; işçi (worker) dövrünü testdə bir dəfə işlət, sonsuz dövr yox. İlişən əmri dayandır və davam et.
6. Bitirmə: PR aç → merge et → Render deploy-unu gözlə → sağlamlıq yoxlaması və yeni JS/CSS versiyasını təsdiqlə. Cloudflare Pages yayımını da təsdiqlə: main-in yayımlanan commit-ində `node scripts/verify-public-release.mjs` işlət. Yarımçıq (draft, merge olunmamış, deploy olunmamış) vəziyyətdə dayanma.
7. Canlıda xəta: `git revert -m 1` ilə geri qaytar, lazım olsa backup-dan bərpa et, səbəbi düzəlt, yenidən deploy et.
8. Admin ekranına giriş alınmasa, vizual yoxlamanı bloklayıcı sayma, hesabatda qeyd et.
9. Hesabat Azərbaycan dilində, qısa: PR, merge commit, deploy statusu, testlər, backup yolu, geri qaytarma olub-olmadığı.

## 3. Merge qaydası
- `npm run test:regression` — HAMISI yaşıl olmalıdır. İstisna yoxdur.
- Digər testlər: main ilə müqayisədə YENİ uğursuz test olmamalıdır. Əvvəldən olan və köhnəlmiş testlər bloklamır (köhnəlmişləri yenilə).

## 4. Dəyişməz qaydalar
- Yalnız additive migrasiya. Heç bir məlumatı silmə.
- API açarlarını, şifrələri koda, git-ə, log-a, hesabata yazma. Yalnız Render env dəyişənlərindən oxu.
- Real müştəriyə test ödənişi, mesaj, e-poçt göndərmə. Testlərdə fixture və imzalanmış saxta Epoint callback-ləri işlət.
- Eyni e-poçt limitsiz əlavə edilə bilər; qoruma stok sətri ID-si üzrədir. İkiqat təhvil yoxdur.
- Tam kart nömrəsi, CVV, token saxlanılmır.
- Supabase-ə `select *` və 15 saniyədən tez avtomatik yeniləmə qadağandır. Təhvil vaxtını yoxlayan server işçisinin məhdud ID sorğusu və istifadəçinin birbaşa əməliyyatı UI yenilənməsi sayılmır.

## 5. Yeni xəta düzəldəndə (məcburi)
1. Əvvəlcə tests/regression/ altında xətanı göstərən test yaz və onun QIRMIZI olduğunu gör.
2. Düzəlt, test YAŞIL olsun.
3. Aşağıdakı cədvələ sətir əlavə et.
Bunsuz fix tamamlanmış sayılmır.

## 6. QORUNAN DAVRANIŞLAR (heç vaxt pozma)
| # | Davranış | Əsas fayllar | Qoruyucu test |
|---|----------|--------------|---------------|
| 1 | Əvəzləmədə köhnə hesab admin, müştəri (Sifarişlərim), canlı dəstək və profil panelində GÖRÜNÜR: üstündən xətt + "Köhnə hesab"; yeni hesab "YENİ" ilə yuxarıda. Bütün məhsullar, bütün əvəzləmə tarixçəsi. | problem-stock.mjs, account-orders.mjs, browser-orders.js, support-orders.js | replacement-history.test.mjs |
| 2 | Eyni hazır stok sətri iki müştəriyə verilmir, ikiqat təhvil yoxdur. | ready-stock.mjs, ready-stock-queue.mjs | test-deferred-renewal-cart-postgres.mjs; test-scheduled-renewal-transition-postgres.mjs |
| 3 | Bitmə: son ödənilmiş günün növbəti günü 00:00 Asia/Baku. | renewal-contract.mjs | test-deferred-renewal-cart-postgres.mjs |
| 4 | "Problem bildir"-dən sonra sifariş aşağıda, "Müştəridən geri dönüş gözlənilir", yalnız "Ləğv et / Yenidən problem bildir"; müştəri cavabında bir dəfə yuxarı qalxır; "Müştəri şifrəni yenilədi" kartın yuxarısında; "Status üçün paylaş" yalnız tamamlanmışda. | seller-orders.mjs, team-v2.js, order-info-state.mjs (#104) | test-order-customer-response.mjs |
| 5 | Canlı dəstək Azərbaycan dilində; sifariş sayğacı "reviewing" statusunu da sayır. | support-orders.js, admin-customer-order.mjs (#100) | test-support-customer-workspace.mjs |
| 6 | MirPanel AI-a şəkil, şifrə, başqa müştəri məlumatı, maya dəyəri/mənfəət göndərilmir; açar yoxdursa söhbət operatora gedir. | support-ai-reply.mjs, private-support.mjs (#102) | test-support-ai-reply.mjs; run-postgres.mjs → test-support-ai-postgres.mjs |
| 7 | Epoint sifariş ID-si checkout-da yaradılır. | shop.mjs | test-epoint-cart-return.mjs; test-deferred-renewal-cart-postgres.mjs |
| 8 | Erkən yeniləmə vaxtından əvvəl stok ayırmır; eyni sifariş vaxtı çatanda açılır (#103). | scheduled-renewals.mjs, renewal-hold.sql | run-postgres.mjs → test-deferred-renewal-cart-postgres.mjs |
| 9 | Epoint-dən geri dönüşdə ikinci tutulma baş vermir; gec uğur bir dəfə balansa yazılır (#74). | epoint-reconcile.mjs, epoint-purchase.mjs | run-postgres.mjs → test-epoint-cart-return.mjs |
| 10 | Netflix reyestrinin yenilənməsi müştərinin bitmə tarixini dəyişmir (#46, #58). | netflix-registry.mjs | run-postgres.mjs → test-netflix-registry-renewal.mjs |
| 11 | Ödənilmiş yeniləməyə qalan bitmə xatırlatmaları göndərilmir (#97). | subscription-reminders.mjs, netflix-registry.mjs | run-postgres.mjs → test-scheduled-renewal-transition-postgres.mjs |
| 12 | Əvəz edilmiş stok satılan tarixçədə qalır, təkrar satışa çıxmır (#95, #99). | sold-stock-history.mjs, problem-stock.mjs | run-postgres.mjs → test-problem-stock-postgres.mjs |
| 13 | Epoint RRN və əməliyyat identifikatorları təsdiqlənmiş cavabdan götürülür (#106). | epoint-identifiers.mjs, epoint-result.mjs | run-postgres.mjs → test-epoint-identifiers.mjs |
| 14 | Köhnə qismən ləğvdə yalnız saxlanan Netflix otağı görünür; təmir pul hərəkəti yaratmır (#88, #92). | partial-netflix-repair.mjs, completed-refund-units.mjs | run-postgres.mjs → test-partialview-repair.mjs |
| 15 | Səbət və balansın ilkin HTML-i sessiya məlumatını göstərmir (#105). | cart-page.mjs, functions/sebet.js | run-postgres.mjs → test-wallet-shell.mjs |
| 16 | Hər deploy-dan sonra həm Render, həm Cloudflare Pages (mirpanel.com) yayımı uğurlu olmalıdır və eyni versiyanı verməlidir. | scripts/verify-public-release.mjs, sifarislerim.html, browser-orders.js | public-release.test.mjs; canlıda node scripts/verify-public-release.mjs |
| 17 | Satılıb axtarışında ilkin satış və əvəzləmə tarixçəsi şifrə/PIN olmadan görünür. Stokdan əvəzləmə vaxtı bitən rezervlə qorunur; eyni vahid iki dəfə təhvil verilmir. | sold-stock-history.mjs, problem-stock.mjs, replacement-stock-hold.mjs | replacement-stock.test.mjs; test-problem-stock-postgres.mjs; replacement-stock-mobile.test.mjs |
| 18 | Admin panel mobil uyğundur. Menyu, kartlar və pəncərələr 768 px-dək işləyir. | admin-mobile-v2.css, admin-mobile-v2.js | admin-mobile.test.mjs; admin-mobile-authenticated.test.mjs |
| 19 | Admin mobil dizayn həddləri: 390 px-də tək məhsullu Gözləyən ≤240 px, Tamamlanıb ≤210 px, Ləğv edilmiş ≤160 px; məhsul və icazəli giriş sətri açıq görünür və bir əməliyyat menyusu var. Profil tabları bir sətirdədir; arxa plan yenilənməsi açıq redaktoru sıfırlamır. | admin-mobile-v2.css, admin-mobile-v2.js, admin-wallet-users.js | admin-compact-mobile.test.mjs |
| 20 | Satılıb siyahısı və axtarış eyni sətirdən istifadə edir. Problemli hesab və əvəzləmə zənciri görünür, ikiqat satış yalnız faktiki satışdan sayılır. | sold-stock-history.mjs, ready-stock-browser.js | sold-stock-unified.test.mjs; test-replacement-stock-browser.mjs |
| 21 | Vahid giriş sahib, işçi və satıcı üçün ayrı sessiyaları qoruyur; köhnə komanda giriş ünvanı 301 qaytarır. | server.mjs, team-http.mjs, login.js | unified-login.test.mjs |
| 22 | Ödəniş düyməsi qiymətsiz, bir sətirli və göndərildikdə deaktivdir. | metal-button.css, shop-ui.js | unified-login.test.mjs |
| 23 | Yeniləmə tarixinin hesabında ilk faktiki təhvil əsas götürülür, ziddiyyətdə son ödənilmiş daha gec gün qorunur; təqdim edilən şifrə yalnız sifariş sahibinin ayrıca sorğusunda açılır. | renewal-expiry-evidence.mjs, customer-order-inputs.mjs | renewal-expiry-evidence.test.mjs |
| 24 | Əvvəlki abunəyə aid heç bir məlumatı olmayan yeniləmə Gözləyən bölməsində xəbərdarlıqla göstərilir; saxlanmış və ya mənbəyi məlum olan yeniləmənin qoruması qalır. | renewal-contract.mjs, payment-admin.js | renewal-expiry-evidence.test.mjs |
| 25 | Egress qənaəti: gizli tabda avtomatik oxunuş dayandırılır; stok işçisi limitli proyeksiya, çat siyahısı isə fayl metadatası oxuyur. | visible-poll.js, ready-stock.mjs, egress-stats.mjs | supabase-egress.test.mjs |
| 26 | Müştəri AI-si müştəri açarına üstünlük verir, xam yazışmanı və giriş məlumatını ötürmür, operatora keçiddən sonra susur. | support-ai-reply.mjs, private-support.mjs | customer-support-ai.test.mjs; test-support-ai-postgres.mjs |
| 27 | Eyni paketli hazır hesabda ayrıca bitmə tarixi yoxdursa Stokdan rezerv mümkündür. | problem-stock.mjs, ready-stock.mjs | stock-editor.test.mjs; test-problem-stock-postgres.mjs |
| 28 | Problem sorğusu sifarişin məhsul və hesab seçiminə bağlanır; başqa sifarişin sətri qəbul edilmir. | order-problem-product.mjs, team-v2.mjs | order-problem-product.test.mjs |
| 29 | Ödənişlərim xülasəsində yalnız xaricdən təsdiqlənən məbləğ sayılır; balansla alış siyahıda qalır. | customer-payment-history.mjs, payment-operations.js | payment-cash-summary.test.mjs |
| 30 | Sənədləşdirilən hər qoruyucu .test.mjs testi icra siyahısında bir dəfə qeyd olunur. | run-postgres.mjs, AGENTS.md | guard-registry.test.mjs |
| 31 | Admin balans tarixçəsi və canlı dəstəkdə RRN kopyalanır; uğursuz cəhdin kodu, mesajı və RRN-i göstərilir. | support-orders.js, admin-wallet-users.js, payment-admin.js | epoint-rrn-display.test.mjs; test-epoint-identifiers.mjs |
| 32 | Bildiriş səsləri köhnə və öz mesajlarını təkrarlamır, ödənilməmiş və saxlanılan sifarişlərə çalmır, əlavə periodik sorğu yaratmır. | notification-sounds.js, paid-order-notices.mjs, support-notifications.js | notification-sounds.test.mjs |
| 33 | Hazır stok əməliyyat menyusu 375 və 1280 px-də kəsilmir, mətn bir sətirdə qalır və Escape və kənar kliklə bağlanır. | ready-stock-browser.js, ready-stock-admin.css | replacement-stock-mobile.test.mjs |
| 34 | Endirimli paketdə vaxtı keçmiş reviewing rezervi eyni SKU üzrə hazır əvəzləmə stokunu bloklamır; canlı rezerv qorunur. | problem-stock.mjs | stock-editor.test.mjs; test-problem-stock-postgres.mjs |
| 35 | Müştəri çatı kataloq və sifariş faktlarından cavab verir, operatoru istəyəndə əvvəl detalları alır və ilk əməkdaş cavabına qədər MirPanel AI başlığını saxlayır. | private-support.mjs, support-ai-reply.mjs, private-support-customer.js | customer-support-ai.test.mjs; test-support-ai-postgres.mjs; test-support-ai-browser.mjs |
| 36 | Eyni e-poçt limitsiz əlavə edilə bilər; qoruma stok sətri ID-si üzrədir. Hər yeni sətir ayrı stok vahididir. Paket yoxlaması, sorğu açarı və satıcının məhsul icazəsi qorunur. | ready-stock.mjs, seller-stock.mjs, seller-workspace.mjs, problem-stock.mjs | stock-add-partial.test.mjs; test-problem-stock-postgres.mjs |
| 37 | Operatorun son fəaliyyətindən 30 dəqiqə keçəndə köhnə operator rejimi AI cavabını bloklamır; müştərinin operator seçimi gözləmə rejimində qorunur. | support-ai-recovery.mjs, private-support.mjs, private-support-customer.js | support-ai-recovery.test.mjs; test-support-ai-postgres.mjs |
| 38 | Satıcı paneli hesabın AZ/EN dilini cihazlar arasında saxlayır. Yeni satıcı EN, işçi AZ açılır. EN interfeysində tərcüməsiz idarəetmə mətni görünmür; məhsul və müştəri məlumatı dəyişmir. | team-i18n.js, team-shell.js, team-v2.mjs | seller-english.test.mjs |
| 39 | Müştəri çatında bir qarşılama göstərilir. Operatora keçid faydalı məlumat və ya iki boş cəhddən sonra baş verir. Xülasə əməkdaşa görünür, gözləmə sətri yığcam qalır. | private-support.mjs, support-faq-ui.js, customer-chat.css | customer-chat-intake.test.mjs; test-support-ai-postgres.mjs; test-support-ai-browser.mjs |
| 40 | Tamamlanmış yeniləmə kartı əvvəlki deyil, yeni bitmə tarixini göstərir. Əvvəlki hesabın giriş məlumatı yalnız sifariş sahibinin öz sifariş zənciri üzrə ayrıca sorğudan açıla bilər. | renewal-contract.mjs, subscriptions.mjs, customer-order-inputs.mjs | renewed-subscription-date.test.mjs |
| 41 | Ödənilmiş yeniləmədə problem həmin sifarişə və seçilmiş məhsula bağlanır; sorğu və müştəri cavabı saxlanılan sifarişin hold və açılış vaxtını dəyişmir. | renewal-card.js, team-v2.js, scheduled-renewals.mjs | renewal-problem.test.mjs; test-order-customer-response.mjs |
| 42 | Çoxaylıq plan dayandırılanda yalnız istifadə edilmiş ayların məbləği tanınır və bitmə tarixi Bakı təqviminə görə hesablanır. | order-plan-stop.mjs | order-plan-stop.test.mjs |
| 43 | Müştəri çatında cavab və operator qərarı Claude-dan gəlir. Son mesajlardan yalnız icazəli sözlər və öz sifariş məlumatı göndərilir. Xərc limiti və yazma balonunun mesajla eyni mövqedə qalması qorunur. | support-ai-reply.mjs, private-support.mjs, support-typing.js | customer-chat-model.test.mjs; test-support-ai-postgres.mjs; test-support-ai-browser.mjs |
| 44 | Müştəri AI-si standart olaraq deaktivdir. Yalnız sahib onu aktivləşdirə bilər. Deaktiv rejim operator yazışmasını və bir iş saatı bildirişini saxlayır. Yazma balonunda mətnin sonunda nöqtə yoxdur. | support-ai-reply.mjs, private-support.mjs, support-typing.js | customer-ai-off.test.mjs; test-support-ai-postgres.mjs; test-support-ai-browser.mjs |
| 45 | Tarixi yeniləmənin bitməsi yalnız yoxlanmış backup və dəyişməyən dry-run planından sonra düzəldilir. Köhnə gün-içi bitmədə ödənilmiş gün qorunur; artıq gecəyarısı olan tarix irəli çəkilmir və təkrar icra yazmır. | scripts/renewal-a4.mjs | renewal-a4.test.mjs |
| 46 | Netflix planı 1 aya çevriləndə geri ödəniş həddi 0,10 ₼-dən az fərqlə yuxarı yuvarlaqlanır. Eyni sifariş üçün ikinci balans krediti yaranmır. | netflix-monthly-refund.mjs | netflix-monthly-refund-quote.test.mjs |
| 47 | Cari əvəzləmə də yenidən əvəzlənə bilər. Eyni məhsulda cari e-poçtu uyğun aktiv satışlar birlikdə yoxlanılır, bitmiş satışlar qorunur və boş problemli stok satışdan çıxarılır. | problem-stock.mjs, sold-stock-history.mjs, ready-stock-browser.js | replacement-propagation.test.mjs; test-problem-stock-postgres.mjs |
| 48 | Problem formu yalnız aktiv seçilmiş məhsulu qəbul edir, 1–5 ekran şəkli tələb edir; problem siyahısı həll zamanı səssiz bağlanır, çat AI-a fayl ötürmür. | support-problem-form.mjs, support-problem-ui.js, private-support.mjs | support-problem-form.test.mjs |
| 49 | Admin hazır mesajları heç vaxt avtomatik göndərilmir, yalnız Göndər ilə. Problem formu bir mesajdır; ləğv və boş mətn forma bayrağını silir. | private-support-staff.js, support-chat-ui.js, private-support.mjs | support-problem-compose.test.mjs; support-problem-form.test.mjs |
| 50 | Problemli hesab → Stokdan: uyğun hazır stok varsa tək və çox sifarişi doldurur. Canlı rezerv yalnız öz sayını qoruyur, vaxtı keçmiş rezerv bloklamır və eyni stok ID-si iki sifarişə verilmir. Bu davranışı dəyişən hər PR bu testi keçməlidir. | problem-stock.mjs | stock-editor.test.mjs; test-problem-stock-postgres.mjs |
| 51 | Təhvil verilən hesab ayrıca icazəli sorğuda alınır; sifariş siyahısında açıq şifrə yoxdur, təhvil və əvəzləmə tarixçəsi məhsul üzrə göstərilir. | admin-delivered-accounts.mjs, payment-api.mjs, delivered-account-panel.js | admin-delivered-accounts.test.mjs; test-admin-order-fields-api.mjs |
| 52 | Stok axtarışı: hər sifariş bir kart, aktiv hesab üstdə, köhnələr bağlı. | ready-stock-browser.js, ready-stock-search.mjs | stock-search-chain.test.mjs |
| 53 | Ödəniş düymələri: metal sarı stil; uğurlu səhifədə Kodlarım yoxdur, Sifarişlərimə bax var. | metal-button.css, shop-ui.js, epoint-return.js | payment-gold.test.mjs; unified-login.test.mjs |
| 54 | Canlı dəstək başlığı: yalnız söhbəti faktiki aparan işçinin adı; 5 dəqiqə sükutdan sonra MirPanel dəstək. Müştərinin cavab və menyu ikonları qutusuz, toxunma sahəsi ən azı 28×28 px. | private-support.mjs, private-support-customer.js, customer-chat.css | customer-support-header.test.mjs; test-support-ai-browser.mjs |
| 55 | Problemli hesab modalı cari təhvili icazəli sorğudan oxuyur və şifrəni örtür. Əvəzləmə yalnız nasazlıq təsdiqlənəndə açılır. İşlək hesab qeydini bağlamaq yalnız göndərilməmiş çat qaralaması yaradır. | problem-stock-admin.js, private-support-staff.js, support-problem-form.mjs | problem-account-modal.test.mjs; support-problem-form.test.mjs; admin-delivered-accounts.test.mjs |
| 56 | Komanda çatında satıcı başqa satıcıya şəxsi yaza bilmir. Problem kartı, fayl və şifrə cari məhsul icazəsi ilə qorunur. Müştəriyə ötürmə yalnız qaralama yaradır. Boş tab aktiv dəqiqə sayılmır. | team-chat.mjs, team-chat-problems.mjs, team-activity.mjs | team-task-c.test.mjs |
| 57 | Canlı dəstəkdə AI provayderi söndürülüb, kod saxlanır. Problem təsdiqi bir dəfə bildiriş kartı kimi göstərilir; yönləndirilənlər Problemli tabındadır və seçilmiş hər tab sarı fonda qara mətnlidir. İş saatı və gün bölgüsü Bakı vaxtı ilədir. | private-support.mjs, private-support-staff.js, support-staff-display.js, support-chat-ui.js, private-support.css | support-design-a.test.mjs |
| 58 | Komanda çatının şəkilləri yalnız həmin otağın icazəli üzvlərinə açılır. Komanda siyahısında hesabın yaradılma tarixi gəlir. | team-chat.mjs, team-admin.js | team-task-c.test.mjs |
| 59 | Kompüterdə canlı dəstək: solda siyahı, sağda söhbət. 1024 px-dən kiçik ekranda siyahı və tam ekran söhbət ayrı görünür. | private-support-staff.js, private-support.css | support-design-a.test.mjs |
| 60 | Komanda problem kartında avtomatik mənbə, göndərən və bitmə tarixi görünür. Müştəri şəkilləri yalnız icazəli kartdan açılır. | team-chat.js, team-chat-problems.mjs | team-task-c.test.mjs |
| 61 | Satıcı təhvili heç vaxt köməkçi panel sorğusundan asılı deyil; təhvildə balans +satış, idempotent. | team-seller-finance.js, seller-finance.mjs, seller-balance.mjs | seller-delivery-credit.test.mjs |
| 62 | Mobil (<768): komanda siyahı→söhbət, tək ✕, bir sətirlik məlumat çipləri, Problemli hesab bottom sheet. | team-chat.js, team-chat.css, private-support.css, problem-stock-modal.css | team-mobile-layout.test.mjs |
| 63 | Müştəri problem təsdiq kartı və oxunma işarəsi; komanda çatında rol üzrə AZ/EN, qırmızı oxunmamış say və təkrar olmayan səs. | support-chat-ui.js, private-support.mjs, team-chat.js, team-chat.mjs | chat-notices-g.test.mjs; team-task-c.test.mjs |
| 64 | Məhsullar: yığcam siyahı, sürüşdürmə ilə sıra, mobil ayrı redaktə ekranı və mövcud qaralama/yayım axını. | admin.js, cms-admin.js, admin.css | admin-products-design.test.mjs |
| 65 | Canlı dəstəkdə baxan əməkdaşlar yalnız paneldə görünür. Bir klik seçimi dərhal dəyişir, köhnə cavab yeni söhbətə keçmir və qaralama qalır. | private-support-staff.js, private-support.mjs, support-viewers.mjs | support-viewers.test.mjs |
| 66 | Problemli hesabda eyni hesabın aktiv sifarişləri seçilir. Göndər əməliyyatı hər sifarişə ayrı stok vahidi ayırır və təkrar təhvil vermir. Əvəzlənənlər kilidlidir, bildiriş müştərilərə ayrılıqda gedir. | problem-stock.mjs, problem-stock-admin.js, private-support-staff.js | bulk-replacement.test.mjs; test-problem-stock-postgres.mjs |
| 67 | Canlı dəstək planşetdə menyunu açılan paneldə göstərir; üfüqidə siyahı 280 px, dikdə siyahı və söhbət ayrıdır. Sitat yığcamdır; öz mesajına cavabda “Özü” göstərilir. | private-support-staff.js, private-support.css, support-chat-ui.js, support-chat-next.css | support-design-a.test.mjs |
| 68 | İşçi panelinin oxunmamış kəsmə vaxtı müştərinin oxunma işarəsini dəyişmir; kəsmədən sonrakı mesajlar oxunmamış qalır. | private-support.mjs, private-support.sql | support-unread-cutoff.test.mjs |
| 69 | Canlı dəstəkdə tab dəyişəndə baxış 2 dəqiqəlik müddətini saxlayır. Müştəri profili sağdan, balans tarixçəsi ayrıca açılır. Balansı yalnız sahib dəyişir. | private-support-staff.js, support-profile-panel.js, team-access.mjs, wallet.mjs | support-viewers.test.mjs; support-profile-wallet.test.mjs |
| 70 | Söhbətdə ödəniş kartı bütün sifariş sətirlərini göstərir. Təhvil kartı faktiki sətri və həmin andakı N/M vəziyyətini, əvəzləmə kartı yalnız dəyişən sətirləri göstərir. | order-chat.mjs, problem-stock.mjs, order-chat-cards.js | order-chat-items.test.mjs |
| 71 | Məhsullar siyahısında ad tam görünür, “Hamı alır” yalnız açıq bayraqda çıxır, filtrlər bir sətirdə sürüşür. Şəkil sahəsi fayl adını göstərmir. Mobildə sıra təsdiqi gizlidir və qaralama sayğacı bir sətirdədir. | admin.js, cms-admin.js, admin.css, admin.html | admin-products-design.test.mjs |
| 72 | Problemli hesabda cari kart və passiv əvəzləmə görünür, şifrə modal açıldıqda ayrıca icazəli sorğudan oxunur. Xarab təsdiqindən sonra siyahı telefonda üç, kompüterdə beş sətirlə sürüşür; əl ilə giriş yalnız seçilmiş əsas sifarişə gedir. Əməkdaş səhifəsi modalın JS və CSS fayllarını öz hostunda açır. | problem-stock-admin.js, problem-stock-modal.css, admin-delivered-accounts.mjs | problem-account-modal.test.mjs; bulk-replacement.test.mjs; admin-delivered-accounts.test.mjs |
| 73 | Problemli hesabın alıcı sətrləri 40 px və tək sətirdir. Yalnız siyahı sürüşür. Müştəri çatında iş saatı bildirişi tam enli və SVG ay ikonludur. | problem-stock-admin.js, problem-stock-modal.css, support-chat-ui.js, support-chat-next.css | bulk-replacement.test.mjs; support-urgent-layout.test.mjs |
| 74 | Spotify öz hesab sifarişində iki icazəli satıcıdan yalnız biri atomik götürə və təhvil verə bilir; 30 dəqiqə, müştəri cavabı və pulsuz plan ötürməsi serverdə qorunur. | spotify-two-sellers.mjs, seller-finance.mjs, team-v2.mjs | spotify-two-sellers.test.mjs |
| 75 | İstifadəçi profili 4 kart və sayğaclı tablar göstərir. Balans tarixçəsi Bakı günlərinə bölünür, balans dəyişiklikləri səbəblə və yalnız sahib tərəfindən edilir. Hesab tabı mövcud şifrə sıfırlamasını istifadə edir. | admin-wallet-users.js, admin-user-controls.js, admin-wallet-history.mjs | admin-user-profile-s.test.mjs; support-profile-wallet.test.mjs |
| 76 | Komanda menyusu şifrə/blok dəyişikliklərini sahib sessiyası ilə yazır; silmə yalnız arxivləşdirir. Fəaliyyət jurnalı Bakı gününə görə qruplaşır və texniki ID göstərmir. | team-admin.js, team-store.mjs, owner-team-journal.js | owner-team-page.test.mjs |
| 77 | Sifariş kartında təlimat bağlıdır. Problem seçimi sifarişin faktiki məhsullarına bağlıdır, oxunma vaxtı qeyd olunur, müştəri məlumatı yalnız sahibinə açılır. | team-v2.js, order-info-request.js, browser-orders.js, delivered-account-panel.js | order-problem-presentation.test.mjs |
| 78 | Canlı dəstək şəkilləri məzmundan tanınır, 1600 px və 1 MB-dan kiçik JPEG kimi yüklənir. Təkrar cəhd eyni şəkil və mesaj açarlarını saxlayır. Video və sənəd rədd edilir. | support-image.js, support-chat-ui.js, support-outbox.js, support-media.mjs | support-mobile-images.test.mjs |
| 79 | Dəstəkdə göndəriş söhbət oxunuşundan ayrıdır. Eyni client_id ilə üç avtomatik cəhd, xəta zolağı və səhifə bağlananda keepalive qorunur. | support-outbox.js, private-support-staff.js, private-support-customer.js, private-support.mjs | support-send-reliability.test.mjs |
| 80 | Söhbət başlığında üç SVG çip var. Sifariş çipi telefonda aşağıdan, kompüterdə pəncərə kimi açılır. Bakı tarixləri ilsiz verilir. Şifrə və PIN yalnız icazəli detaldan açıq göstərilir. | private-support-staff.js, support-orders.js, support-staff-display.js, problem-stock-admin.js | support-header-orders-q.test.mjs; team-mobile-layout.test.mjs; problem-account-modal.test.mjs |
| 81 | Problem bildir: uzun məhsul adı mobil və kompüterdə yığcam qalır; köhnə açıq problem yalnız sifariş sahibinə görünür. Yeni pəncərə yeni bildiriş və məktub yaradır, eyni sorğu açarı təkrar göndərmir. | team-v2.js, team-v2.mjs, order-info-request.js, order-delivery.mjs | order-problem-presentation.test.mjs; order-problem-o2.test.mjs |
| 82 | Komanda kartları uzun Gmail, üç məhsul və mənfi balansla 390/768/1280/1920 px-də daşmır; ardıcıl eyni söhbət əməliyyatı Bakı günündə birləşir. | team-admin.js, team-owner.css, owner-team-journal.js | owner-team-fit.test.mjs |
| 83 | Hazır stok: bir alıcıya bir yoxlama üzrə bir məktub; 24 saatlıq məhsul limiti, stok bərpası, restart, paralel proses və uğursuz göndəriş qorunur. | seller-notifications.mjs, team-notify-worker.mjs, seller-notice-email.mjs | stock-alert-digest.test.mjs |
| 84 | Müştəri başlığı, alış lenti və banner kartları yalnız 1024 px-dən görünür; lent 50 təsdiqli alış və qısa ad göstərir, anonimlik seçiminə tabedir. | desktop-header.js, desktop-purchases.js, storefront-purchases.mjs | desktop-sales-header.test.mjs |
| 85 | Müştəri profili bütün panel eninə sığır və Bakı tarixlərini ay adı ilə göstərir. Yalnız sahib təsdiqlə bir dəfə görünən şifrə yarada bilər; bazada yalnız hash, jurnalda yalnız əməliyyat metadatası saxlanır. | admin-wallet-users.js, admin-user-controls.js, admin-customer-password.mjs | admin-user-profile-s.test.mjs; admin-customer-password.test.mjs |
| 86 | Desktop 1440 px shared column, five products, compact sticky header and no public stories at any width. | desktop-header.css, desktop-header.js, index.html | storefront-v2.test.mjs |
| 87 | Ana səhifədə ekran enindən asılı olmayaraq story göstərilmir və story API/media yüklənmir; admin idarəsi saxlanır. Ana səhifə və kataloq 1280 px-dən beş sabit sütun, 1024–1279 px-də dörd sütun göstərir; mobil və oxşar məhsullar dəyişmir. | index.html, home-loading.js, home-sections.css, catalog-card.css | storefront-story-grid.test.mjs |
