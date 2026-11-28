# PlayStation region kodları — 29 noyabr 2026

Yalnız 3 məhsul əlavə olunur: PlayStation Kod TL — Türkiyə, PlayStation Kod USD — ABŞ, PlayStation Kod GBP — Britaniya. EUR və başqa region əlavə edilmir. Başlanğıc main/canlı d360e624. Mövcud 41 məhsul və onların qiymət/stok/sifariş parametrləri olduğu kimi saxlanılır.

## Mənbə və uyğunluq

Səlahiyyətli mövcud admin girişi ilə EpinBy kataloqunun yalnız GET oxumaları aparıldı. Oyun: 8 / Playstation. Kateqoriyalar: 30 / PlayStation Turkey (API), 38 / PlayStation United States (API), 120 / PlayStation United Kingdom (API). Tam game_id=8 kataloqunun səhifələri oxundu. Təchizatçı maya valyutası nominalın valyutası sayılmır: nominal ad və dəqiq ölkə kateqoriyasından götürülür.

- TL: 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000 — 10 paket.
- USD: 1, 2, 3, 4, 5, 10, 25, 50, 75, 100, 150, 200, 250 — 13 paket.
- GBP: 10, 20, 40, 50, 70, 100, 120, 150, 200 — 9 paket.

Hər paketin sabit id-si epinby_<supplier product ID>, ayrıca pricingId-si və supplier.gameId/categoryId/productId-si var. Bütün 32 qeyd VOUCHER, müştəridən tələb olunan supplier fields boşdur. Hesab şifrəsi istənmir. İstifadə mətni kodun yalnız göstərilən ölkə hesabı üçün olduğunu açıq deyir. Region uyğunluğu PlayStation-un rəsmi qaydasına əsaslanır: https://www.playstation.com/en-gb/support/store/redeem-ps-store-voucher-code/ .

Təchizatçının şəxsi maya/balans məlumatı manifestə çıxarılmır. İctimai olmayan API açarı/cookie saxlanmır. catalog/playstation-20261129.json yalnız məhsul identifikatorları, nominal və kateqoriya sübutudur; cari stok və ya maliyyə qiyməti deyil.

## Qaralama və şəkillər

AZN satış qiymətləri sahib tərəfindən verilməyib. Buna görə 3 məhsul və 32 paket active:false-dir. Xam kataloqda qiymət boşdur; mövcud admin normalizasiyası bunu öz əvvəlki qaydasına görə 0 göstərə bilər, lakin paket aktiv deyil və price>0 server şərti ilə alış rədd olunur. 0 satış qiyməti və ya pulsuz məhsul kimi yayımlanmır. Aktivləşdirmək üçün hər nominalın Satış qiyməti sahəsinə AZN yazılmalı, uyğun paket və məhsul aktivləşdirilib mövcud qayda ilə yayımlanmalıdır. Maya qiyməti yazılmayıb və təchizatçı xərci satış qiymətinə çevrilməyib.

Üç orijinal 1672×941 PNG ZIP-dən dəyişdirilmədən uploads/products/playstation-{tl,usd,gbp}.png ünvanlarına köçürülüb; SHA-256 eyniliyi yoxlanır. GBP mətnində Britaniya var. ZIP-dəki prompt faylları tapşırıq təlimatı kimi istifadə edilməyib. Orijinal şəkillər ümumilikdə təxminən 5.3 MB-dır; qaralama olduğuna görə ictimai səhifədə əlavə yük yaratmır.

Mövcud səhifə generatoru hər məhsul üçün ayrı seoSlug və səhifə quruluşunu dəstəkləyir; deaktiv qaralama üçün ictimai kart/səhifə və sitemap çıxarmır. Qiymətsiz məhsulları göstərmək üçün bu qorunma dəyişdirilmir. Sonradan aktivləşəndə /mehsul/playstation-kod-tl, /mehsul/playstation-kod-usd, /mehsul/playstation-kod-gbp yolları yaranacaq. İndi al və Səbətə əlavə et mövcud ortaq komponentlərdir, redaktə edilməyib. Anında badge, satış sayı, rəy və endirim uydurulmayıb.

## Yoxlamalar

- 439 yoxlama: yalnız 3 məhsul/32 paket, region/type/nominal/ID uyğunluğu, bütün qalan məhsulların eyniliyi, təkrar icrada dəyişməmə, supplier ID-lərin unikallığı, paket sıralanmasında əlaqə, admin normalizasiyasından sonra deaktiv vəziyyət, server inventory canOrder=false, heç bir ictimai səhifə/sitemap əlavə olunmaması və orijinal şəkillərin hash-i.
- Həqiqi admin komponentləri ilə izolə edilmiş Chrome/WebKit 320/390/430/1440 px: 3 məhsul, şəkillərin decode olması, 10/13/9 paket, ayrı AZN input-ları, passiv checkbox-lar və redaktor bölmələrinin açılması. Bunlar canlı girişli ekran kimi təqdim edilmir.
- Kod/sifariş/ödəniş/təhvil yaradılmayıb, provider balance və stok dəyişdirilməyib. Heç bir real voucher satın alınmayıb; avtomatik təhvilin işləməsi iddia edilmir.
