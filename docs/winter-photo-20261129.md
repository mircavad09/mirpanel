# Desktop qış fonu — 29 noyabr 2026

Yalnız ana səhifə və `/mehsul` kataloqunda, mövcud 1000 px desktop sərhədində işləyir. Sahibin verdiyi `mirpanel-winter-background.png` WebP-yə optimallaşdırılıb (173008 bayt). Orijinal fayllara toxunulmayıb. Şəkil ekran eninə proporsional yerləşdirilir; yanlardan kəsilmir. Mərkəzə yumşaq tünd qat əlavə edilir. Kontentin ölçüləri, bannerlər, məhsullar və ödəniş kodu dəyişdirilmir.

## Tamamlanmayan hissə

Verilmiş `santa-reindeer-transparent.png` tək statik rasterdir. Təbii ayaq qaçışı, baş/qoşqu hərəkəti və əl yelləməsi üçün uyğun, keyfiyyəti təsdiqlənmiş kadrlar və ya rig yoxdur. Bu işdə video yaratma xidməti mövcud deyil. Qüsurlu kəsilmiş əzalar və bütöv şəklin sürüşməsi əvəzedici kimi yayımlanmır. Əvvəlki statik SVG uçuşu söndürülüb. `characterAnimationReady:false` həqiqi vəziyyəti göstərir.

Həqiqi 3 saniyəlik şəffaf animasiya və onun hər 10 saniyədə istiqamət dəyişərək keçidi TAMAMLANMAYIB. Bunun üçün hazır şəffaf animasiya və ya ayrıca oynaq qatları/kadrları olan təsdiqlənmiş material lazımdır. Animasiya videosu adı altında statik video təqdim edilmir.

## Məhdud resurs və təhlükəsizlik

Mobil ilk açılışda modul, CSS və fon yüklənmir. Desktopdan mobilə keçəndə dekor elementi silinir. Sifariş, balans, stok, mesaj, baza və yeni API sorğusu yoxdur. Dekorun `pointer-events:none`, `inert`, `aria-hidden` qorunmaları var. Hərəkət olmadığı üçün modal, reduced-motion və arxa tabda hərəkət yoxdur. CSS gecikmə/xətası zamanı dekor gizli qalır, idarəetmə bloklanmır. Şəkil xətasında sadə tünd fon qalır.

Yerli və canlı yoxlamalar `scripts/test-winter-photo.mjs`, fallback yoxlamaları `scripts/test-winter-fallback.mjs`, menyu regressiyası `scripts/test-desktop-category-menu.mjs` ilə aparılır. Nəticə və screenshots ayrıca outputs/winter-photo-20261129 qovluğunda saxlanır. Yerli fixture-də API-lər izolyasiya edilib; o görüntülər canlı bannerlərin sübutu deyil.
