# Müştəri sifariş statusları — 29.11.2026

İş `d629cec2` son main-dən ayrıca `fix/customer-order-status` worktree-də aparılıb. Dəyişiklik yalnız müştərinin `browser-orders.js` görünüşünə, CSS-ə və bu resursların versiya keçidlərinə aiddir. Server, verilənlər bazası statusları, maliyyə, stok, təhvil və səs qaydaları dəyişmir.

Ödənişin server cavabındakı təsdiqi və hər sətirin faktiki `deliveries` sayları əsasında bir başlıq göstərilir: `Hazırlanır` və ya `Tamamlanıb`. Kartın ödəniş üsulundan gələn uzun mətn bu iki vəziyyətin adını əvəz etmir. Qismən təhvilin sayları saxlanılır. Ləğv edilmiş hissəsi olan sifariş ayrıca işarələnir. Ödənilməmiş, uğursuz, ləğv, təhvilin dayandırılması və geri ödəniş vəziyyətləri uğur statusuna çevrilmir. Ödəniş təsdiqi olmadan və ya təhvil qeydləri çatışmadıqda tamamlanma göstərilmir. Qum saatı təkbaşına fırlanır; reduced-motion qorunur.

İzolyasiya edilmiş Chrome və WebKit sınaqları: 320/390/430/1440 px, Birbank/Epoint/Apple Pay/Google Pay/balans/digər, təsdiqsiz ödəniş, administrativ qəbul, qismən və çoxməhsullu təhvil, yanlış `completed` etiketi amma çatışmayan təhvil, uğursuz/ləğv/geri qaytarılmış/held/excess hallar, ilk açılış/yeniləmə/avtomatik yoxlama, kopyalama və təlimat. Heç bir real sifariş, ödəniş və ya API yazısı yaradılmır.

`test-simple-order-status.mjs` yeni halları yoxlayır. `test-preparing-order-icon.mjs` əvvəlki tələbləri yeni qaydaya uyğunlaşdırır: təsdiqsiz və dayandırılmış ödənişdə qum saatı yoxdur; tamamlanmış nümunədə faktiki təhvil qeydi var. `test-account-order-presentation.mjs` 12 və `test-order-cancellation-status.mjs` 22 yoxlama ilə keçir.

Köhnə `test-customer-order-delivery-browser.mjs` hazırda mövcud olmayan “Məlumat və təlimat” adlı düyməni axtardığı üçün həmin hissədə dayanır; bu düymə son main-də artıq “Təlimat” adlanır. Bu fayl dəyişdirilməyib; kopyalama/məlumat/təlimat funksiyaları yeni sınaqda ayrıca təsdiqlənir.

Canlı yoxlama yeni JS/CSS fayllarını domen üzərindən oxuyub yerli commit-lə eyniliyini təsdiqləyir, sonra həmin canlı resurslarla sınaq məlumatlarını göstərir. Ekran görüntüləri sintetikdir; real müştəri hesabına giriş və real sifariş sınağı iddia edilmir. Fiziki telefon yoxlanmayıb.
