# Yığcam admin sifariş detalı

Yalnız ortaq admin sifariş oxuyucusu və təqdimatı genişləndirilib. Söhbət sifariş pəncərəsi və istifadəçi sifariş detalları eyni render modulundan istifadə edir. Status, ödəniş, stok, balans, rezerv və təhvil yazma yolları dəyişməyib.

- Profil adı/soyadı, avatar və müştəri nömrəsi sifariş–istifadəçi əlaqəsi ilə oxunur. Yüklənmiş avatar yalnız mövcud icazəli, no-store sifariş cavabında WebP məlumatı kimi təqdim olunur; başqa müştərinin media ünvanı ictimai açılmır. Şəkil yoxdursa baş hərflər qalır.
- Şəkil və paket məlumatı tarixi checkout snapshot-dan alınır. Cari kataloq keçmiş sifarişi dəyişmir.
- Faktiki status mətn, SVG və yaşıl/qızılı/qırmızı nişanla göstərilir. Ödəniş təsdiqi ayrıca saxlanmış dəyərdən gəlir. Hazırlanan və qismən təhvil verilmiş sifariş tamamlanmış kimi göstərilmir.
- Tək məhsulun cəmi təkrarlanmır. Çoxməhsullu sətirlərin vahid qiyməti, sətir cəmi və ümumi məbləğ ayrıdır. Bir məhsulun miqdarı birdən çoxdursa vahid qiymət də qalır.
- Sifariş/təhvil tarixləri Bakı vaxtında qısa göstərilir. Əlavə mövcud tarixlər açılan tarixçədədir. Ay adları brauzerin Azərbaycan lokalının dəstəyindən asılı deyil.
- Boş müştəri sahələri və mövcud olmayan geri ödəniş blokları göstərilmir. Faktiki təhvil məlumatının maska, göstər/gizlət, kopyala və təhlükəsiz təlimat keçidləri qorunur.

## Yoxlama

Chrome və WebKit 320/390/430/1440: 792 yoxlama. Tamamlanmış, hazırlanan, uğursuz, qismən təhvil verilmiş və çoxməhsullu sifarişlər; avatar/baş hərflər, status, Bakı tarixləri, məbləğ, üfüqi daşma, maska/göstər/kopyala, eyni modal, geri/Escape, fokus və qaralama qorunması. Hamısı sintetik məlumatdır; maliyyə sorğusu yoxdur.

9 əlavə backend yoxlaması: profil/avatar, bloklanmış avatar, snapshot şəkli, yanlış müştəri və icazəsiz işçi rəddi, oxumadan sonra sifarişin dəyişməməsi. Əvvəlki 20 sifariş oxuyucusu, 34 dəstək icazə/filtr və 146 modal brauzer regresiyası da keçib. Mövcud admin istifadəçi sifariş görünüşünün Chrome/WebKit regresiyası keçib.

Canlı yoxlama sahib girişi ilə yalnız oxumadır. Müştəriyə mesaj və real oxunma təsdiqi göndərilmir. Paylaşılan görüntülər yalnız sınaq məlumatlarıdır.
