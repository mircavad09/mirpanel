# Müştəri çatının görünüşü və göndəriş növbəsi

Başlanğıc main/canlı: 2751233d. Dəyişiklik mövcud supportWidget və müştəri modulundadır; ikinci çat sistemi yaradılmır. Admin görünüşü, mesaj bazası, tarixçə, icazələr, ödəniş, stok və təhvil qaydaları dəyişmir.

Mobil ölçü real site-header, browser-bottom-nav və visualViewport sərhədlərindən hesablanır. Klaviatura ilə görünən sahə dəyişəndə yalnız çat ölçüsü yenilənir. Başlıqda yardım, mövcud səs seçimi, yığma və bağlama qalır; mobil böyütmə gizlənir. WhatsApp mövcud keçidi yardım menyusundadır. Menyuda başlıq düymələrinin 44 px en qaydasının daxili düymələrə keçməsi mətnin daralmasına səbəb olurdu; menyunun düymələri ayrıca tam en alır.

Operatorla danış mövcud mövzu sırasına köçürülüb. Operator qoşulanda həmin sıranın gizlənməsi və qonaq məhdudiyyətləri əvvəlki qaydada qalır. Mesaj istiqamətləri dəyişmir. Ad, avatar, saat və sistem hadisələri yalnız mövcud mesajlardan göstərilir. Müştəri sahəsində çevrilmiş kağız təyyarə əvəzinə düz SVG ox var; paylaşılmış admin composer dəyişmir.

Optimist göndəriş və clientId artıq mövcud idi. Müştəri növbəsində ilk sorğu uğursuz olduqda ikinci mesajın onu keçməsi düzəldilib: növbəti qaralama dərhal yazılır və növbəyə alınır, server sırası isə saxlanır. Retry eyni clientId və fayl snapshot-ından istifadə edir. Köhnə cavab yeni operator vəziyyətini və oxunma cursorunu geri çevirmir. Kəsilmiş SSE online/visibility hadisəsində yenilənir; bu parametr yalnız müştəri modulunda aktivdir. Serverin mövcud unique(thread_id,client_id,sender), transaction və LISTEN qorunmaları saxlanılır.

Sınaqlar real yerli PostgreSQL-də təcrid edilmiş istifadəçilər və hazır supportCustomer/supportStaff funksiyaları ilə işləyir. 320/390/430/1440 Chrome/WebKit, visualViewport klaviatura modeli, menyu, uzun mətn, ardıcıl mesaj, 900 ms süni gecikmə, əvvəlki sorğunun xətası, itmiş təsdiq, gecikmiş köhnə cavab, SSE bərpası, tarixçə oxuyarkən mövqenin qorunması və yeni mesaj göstəricisi yoxlanır. Chrome-da CDP toxunma sürüşdürməsi ayrıca sınaqdır; fiziki cihaz deyil. Görünmə, iki mesajın təsdiqi və operator cavabının görünmə müddətləri ayrıca outputs/customer-chat-20261206/proof.json-da ölçülür.

Canlı yoxlama təzə qonaq sessiyasında yalnız oxuma ilədir; start/send və bütün POST-lar bloklanır. Gələnlər qutusuna, müştəri yazışmasına və ya real mesaj çatdırılmasına dair sınaq iddiası yoxdur. Native səs Chrome-da oscillator səviyyəsində keçir; WebKit sınaq mühitində AudioContext yoxdur. Fiziki dinamik, fiziki klaviatura və real Push çatdırılması təsdiqlənmir.
