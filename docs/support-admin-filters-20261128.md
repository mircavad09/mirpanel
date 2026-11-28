# Admin canlı dəstək: üç filtr və sifariş pəncərəsi

Başlanğıc main/canlı: 0abea555. Paralel checkout şərtləri, pool-recovery, SSE, qonaq limiti, səs və oxunma qaydaları qorunub.

- **Hamısı:** müştəri mesajı olan bütün icazəli söhbətlər, bağlanmış tarixçə daxil. Tək bot salamlama ilə açılmış boş pəncərə söhbət kimi sayılmır.
- **Alıcılar:** söhbətə təsdiqlənmiş hesab əlaqəsi ilə bağlı istifadəçinin community_order_owners vasitəsilə ən azı uğurlu məhsul sifarişi var. Approved/completed və ya payment_confirmed hazırlanma halı daxildir; uğursuz/ləğv/vaxtı bitmiş, awaiting_payment və wallet_topups daxil deyil.
- **Cavabsız:** son müştəri mesajının seq-i son əməkdaş mesajından böyükdür. Bot, sistem və read qeydi cavab sayılmır. Köhnə bağlanmış söhbətlər silinmir; mövcud qaydaya uyğun bağlanmadan sonra yeni müraciət ayrıca yaranır və cavabsız görünür.

Saylar və səhifə eyni materialized SQL seçməsindən alınır. Profil və son mesaj metadata-sı toplu gəlir; hər sətrə ayrıca brauzer sifariş sorğusu yoxdur. Yeni DDL/migrasiya yoxdur; runtime-da əvvəlki versiyalı schema hazırlığı saxlanır.

Ad-soyad və avatar mövcud profildən, qonaq adı isə yalnız qonaq söhbətinin identifikatorundan alınır. Sifarişlər modalda ən yenidən köhnəyə 20-lik səhifələrlə açılır. Detala klik eyni modalın içindədir. Çap edilmiş məlumat yox, mövcud adminCustomerOrder oxuyucusu və ortaq renderOrderDetail təqdimatı istifadə olunur.

Sifarişin istifadəçisi brauzerdən alınmır: threadId → icazəli söhbət → təsdiqlənmiş user_id → həmin istifadəçinin sifarişi zənciri yoxlanır. Sahib əvvəlki tam detala baxır. Adi support işçisi yalnız əvvəlki xülasələri görür; məxfi detal 403-dür. Əvvəlcədən verilmiş active/support/credentials icazəsi olan işçi yalnız aktiv ödənilmiş sifarişin təhvil e-poçtu/şifrəsini görür; sifarişdə təqdim edilmiş məxfi sahələr, təlimat, PIN və kart sonluğu verilmir. Baxış əvvəlki staff-credentials auditinə yazılır. İcazə sətri read müddətində SHARE kilidi altında qalır. Heç bir rol avtomatik verilmir.

Modal açıqkən arxadakı yazışma read kimi işarələnmir. X/Escape/kənar klik bağlayır; mətn, seçilmiş fayl, log scroll-u və fokus qorunur. Şifrələr ilkin maskalı, göstər/gizlət və kopyala ayrıca idarələrdir. MirPanel auth şifrəsi, session, OTP və xidmət açarları oxuyucuya qoşulmur.

## İzolə edilmiş yoxlamalar

- 34 backend: alıcı/qeyri-alıcı/topup/uğursuz/ödənilmiş hazırlanma, bot/read/staff/yeni mesaj, köhnə qonaq/closed/yeni thread, profil, sifariş səhifələməsi, başqa hesab və icazəsiz detal, ayrıca credentials icazəsi/revokasiya/audit.
- 146 UI: Chrome/WebKit 320/390/430/1440; üç filtr, avatar, eyni modal, detalın tənbəl yüklənməsi, maska/göstər/kopyala, səhifələmə, boş nəticə/xəta/retry, qaralama/fayl/scroll/fokus və modal arxasında oxunmama.
- 214 mesajlaşma/oxunma/qonaq/reconnect UI regresiyası; 61 dəstək, 29 fayl, 9 SSE, 25 səs/cross-tab.
- Mövcud admin sifariş detallarının 20 backend və Chrome/WebKit browser regresiyası keçirildi. Köhnə test fixture-ində çatışmayan ready-stock schema hazırlığı yalnız yerli testə əlavə edildi.

Görüntülər lokal sınaq məlumatlarıdır, fiziki telefon deyil. Canlı yoxlama normal sahib girişi və yalnız oxuma ilə aparılır; chat action POST-ları, o cümlədən real müştərinin read ACK-i bloklanır. Buna görə canlı oxunma sınağı kimi təqdim edilmir. Real mesaj, sifariş, balans, stok, rol və təhvil sınaq dəyişməsi edilmir.
